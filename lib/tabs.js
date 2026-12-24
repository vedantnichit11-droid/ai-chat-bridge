// Opening, steering and closing the background tabs a search uses.
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export class BridgeError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

const checkCancelled = (job) => {
  if (job.cancelled) throw new BridgeError('cancelled', 'Cancelled.');
};

/** Opens a background tab that belongs to this job. */
export async function openTab(job) {
  checkCancelled(job);
  const { id } = await chrome.tabs.create({ url: 'about:blank', active: false });
  job.tabs.add(id);
  if (job.cancelled) await closeTabs(job);
  checkCancelled(job);
  return { id, ready: false };
}

/** Closes only the tabs this job opened. */
export async function closeTabs(job) {
  const ids = [...job.tabs];
  job.tabs.clear();
  await Promise.all(ids.map((id) => chrome.tabs.remove(id).catch(() => {})));
}

/** Sends a tab to an address and waits until the old page is gone (not until everything has loaded). */
export async function go(job, tab, url) {
  checkCancelled(job);
  await chrome.tabs.update(tab.id, { url });
  let loading = false;
  for (let i = 0; i < 300; i++) {
    checkCancelled(job);
    const t = await chrome.tabs.get(tab.id).catch(() => null);
    if (!t) throw new BridgeError('tab_closed', 'A search tab was closed before the search finished.');
    loading ||= t.status === 'loading' && !t.pendingUrl;
    if (!t.pendingUrl && (loading || t.url === url)) return;
    if (t.status === 'complete' && i > 10) return;
    await sleep(50);
  }
}

/** Gives up waiting at `end`. The browser itself can wait forever for a page that never finishes loading. */
function before(end, promise) {
  let timer;
  const late = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error('the page did not answer')), Math.max(0, end - Date.now()));
  });
  return Promise.race([promise, late]).finally(() => clearTimeout(timer));
}

/** Runs one method of a site script in a tab, retrying while the page is still starting. */
export async function call(job, tab, site, method, args = [], wait = 25000) {
  const end = Date.now() + wait;
  let lastError;
  let reloads = 0;
  while (Date.now() < end) {
    checkCancelled(job);
    const t = await chrome.tabs.get(tab.id).catch(() => null);
    if (!t) throw new BridgeError('tab_closed', 'A search tab was closed before the search finished.');
    if (t.url?.startsWith(site.home)) {
      let result;
      try {
        const target = { tabId: tab.id };
        // Start right away: by default the browser first waits for the whole page, which may never finish.
        await before(end, chrome.scripting.executeScript({ target, injectImmediately: true, files: [site.file].flat() }));
        [{ result }] = await before(end, chrome.scripting.executeScript({
          target,
          injectImmediately: true,
          args: [site.global, method, args],
          func: async (name, m, a) => {
            try {
              return { ok: true, value: await globalThis[name][m](...a) };
            } catch (e) {
              return { ok: false, code: e.code, error: String(e.message || e) };
            }
          },
        }));
      } catch (e) {
        lastError = e.message; // usually: the page changed underneath us
        if (/showing error page/i.test(e.message)) { // it could not be loaded, and waiting does not help
          if (!job.tabs?.has(tab.id) || reloads++ >= 2) throw new BridgeError('no_page', `A ${site.name} page could not be loaded. Check your internet connection and try again.`);
          await sleep(1000);
          await chrome.tabs.reload(tab.id).catch(() => {});
        }
      }
      if (result?.ok) return result.value;
      if (result?.code) throw new BridgeError(result.code, result.error);
      lastError = result?.error || lastError;
    } else if (t.status === 'complete' && t.url !== 'about:blank') {
      throw new BridgeError('login', `${site.name} sent the search to another page. Open ${site.home} yourself. `
        + 'If it asks you to log in or prove you are human, do that and wait a while before searching again.');
    }
    await sleep(150);
  }
  throw new BridgeError('timeout', `${site.name} took too long to respond.${lastError ? ` (${lastError})` : ''}`);
}

/** Runs fn(item, worker) for every item, one at a time per worker. Throws only after all have stopped. */
export async function share(items, workers, fn) {
  const queue = [...items];
  const results = await Promise.allSettled(workers.slice(0, Math.max(1, items.length)).map(async (worker) => {
    while (queue.length) await fn(queue.shift(), worker);
  }));
  const failed = results.find((r) => r.status === 'rejected');
  if (failed) throw failed.reason;
}
