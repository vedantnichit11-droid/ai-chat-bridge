import { parseTasks, parseRequest, leftover, fileType, isType, asksForFiles, wantsSeveral, MAX_TASKS } from './lib/text.js';
import { timeFit } from './lib/dates.js';
import { findChats, passages } from './lib/find.js';
import { BridgeError, closeTabs } from './lib/tabs.js';
import { geminiSource, chatgptSource, claudeSource, geminiFile } from './lib/sources.js';

const NAMES = { gemini: 'Gemini', chatgpt: 'ChatGPT', claude: 'Claude' };
const direct = { chatgpt: chatgptSource, claude: claudeSource };
const MAX_SHOWN = 3;
const TOTAL = 8000; // most characters of old chats handed over at once
const MAX_ACCOUNTS = 6;
const MAX_FILES = 10; // the most Gemini accepts in one message

// Browsers slow down timers in background tabs to about one a second. Timers here are not slowed.
chrome.runtime.onMessage.addListener((msg, _, respond) => {
  if (msg.type !== 'sleep') return false;
  setTimeout(() => respond(true), Math.min(msg.ms, 5000));
  return true;
});

// Show new people what to do. Updates do not open it again.
chrome.runtime.onInstalled.addListener(({ reason }) => {
  if (reason === 'install') chrome.tabs.create({ url: 'welcome.html' });
});

// Only one Gemini search runs at a time, so two chats asking at once do not double the load.
let geminiQueue = Promise.resolve();
let geminiWaiting = 0;
function oneAtATime(job, status, work) {
  if (geminiWaiting++) status('Waiting for another Gemini search to finish…');
  const mine = geminiQueue.then(() => {
    if (job.cancelled) throw new BridgeError('cancelled', 'Cancelled.');
    return work();
  });
  geminiQueue = mine.catch(() => {}).then(() => { geminiWaiting--; });
  return mine;
}

/** Sends the files you ticked to the page that asked, one part at a time. They are never written to disk. */
function sendFiles(port) {
  const job = { cancelled: false, tabs: new Set() };
  let ready = null; // the page has stored the last part
  port.onDisconnect.addListener(() => { job.cancelled = true; ready?.(); closeTabs(job); });
  const send = (msg) => { if (!job.cancelled) port.postMessage(msg); };
  port.onMessage.addListener(async (msg) => {
    if (msg.next) { ready?.(); return; }
    const sources = {}; // one tab for all files from the same site
    for (const [i, file] of msg.files.slice(0, MAX_FILES).entries()) {
      if (job.cancelled) break;
      try {
        const onPart = (data) => new Promise((resolve) => {
          ready = resolve;
          if (job.cancelled) resolve(); // nobody is left to answer
          else send({ type: 'part', i, data });
        });
        const type = file.from === 'gemini' ? await geminiFile(job, file, onPart) : await (sources[file.from] ??= (direct[file.from] || chatgptSource)(job)).file(file, onPart);
        send({ type: 'file', i, mime: type });
      } catch (e) {
        send({ type: 'failed', i, text: e.message, code: e.code || 'unexpected' });
      }
    }
    send({ type: 'end' });
    await closeTabs(job);
  });
}

chrome.runtime.onConnect.addListener((port) => {
  if (port.name === 'files') { sendFiles(port); return; }
  if (port.name !== 'search') return;
  const job = { cancelled: false, tabs: new Set(), page: null };
  const send = (msg) => { if (!job.cancelled) port.postMessage(msg); };
  port.onDisconnect.addListener(() => {
    job.cancelled = true;
    closeTabs(job);
  });
  port.onMessage.addListener(async ({ asks, account, message }) => {
    const started = Date.now();
    const several = asks.length > 1; // more than one assistant
    const words = asks.map((a) => a.request).join(' | ');
    const wanted = asksForFiles(words, message); // you asked about a file
    const type = wanted ? fileType(words, message) : '';
    const files = type || wanted;
    const searches = []; // counts only, never search words
    const report = () => ({ source: asks.map((a) => a.source).join('+'), account: asks.some((a) => a.source === 'gemini') ? account : undefined, seconds: Math.round((Date.now() - started) / 1000), searches, route: job.route, page: job.page, files: job.files, type: type || undefined, layout: job.layout?.slice(0, 12) });
    /** Everything asked of one assistant. */
    async function searchIn({ source, request }) {
      const parsed = parseTasks(request);
      const tasks = parsed.map((t) => ({ ...t, type }));
      if (tasks[0].mode === 'empty') throw new BridgeError('empty', 'There were no words to search for.');
      const options = { status: (text) => send({ type: 'status', text: several ? `${NAMES[source]}: ${text}` : text }), log: searches, total: Math.floor(TOTAL / asks.length) };
      const result = direct[source]
        ? await findAll(tasks, options, (task, opts) => findChats(task, direct[source](job), opts), type)
        : await oneAtATime(job, options.status, () => findAll(tasks, options, async (task, opts) => {
          if (job.usePages) await closeTabs(job); // each search opens its own page
          return searchGemini(task, account, job, opts, files);
        }, type));
      if (parsed.skipped.length) result.failed.push({ what: parsed.skipped.join(', '), why: `Only ${MAX_TASKS} things fit in one search. Ask for this one separately.` });
      for (const c of result.chats) c.files = c.files.map((f) => ({ ...f, from: source }));
      return { ...result, site: NAMES[source], tasks };
    }
    try {
      const results = [];
      const failed = [];
      let firstError;
      for (const ask of asks) {
        try {
          results.push(await searchIn(ask));
        } catch (e) {
          if (!several || e.code === 'cancelled') throw e;
          firstError ??= e; // the other assistant may still have it
          failed.push({ what: `my ${NAMES[ask.source]} chats`, why: e.message });
        }
        await closeTabs(job);
      }
      if (!results.length) throw firstError;
      send({ type: 'done', ...(several ? together(results) : results[0]), failed: [...failed, ...results.flatMap((r) => r.failed)], tasks: undefined,
        wanted, several: wantsSeveral(words, message, type), fileType: type, report: report() });
    } catch (e) {
      const code = e.code || 'unexpected';
      send({ type: 'error', code, text: e.message, report: { ...report(), code } });
    } finally {
      await closeTabs(job);
    }
  });
});

/** Puts the results from several assistants in one list: good matches first, taking turns. */
function together(results) {
  const all = (pick) => results.flatMap((r) => pick(r));
  return {
    chats: all((r) => r.chats.map((c, i) => ({ c: { ...c, site: r.site }, i }))).sort((a, b) => b.c.strong - a.c.strong || a.i - b.i).map((x) => x.c),
    missing: all((r) => (r.chats.length ? r.missing : r.tasks.map((t) => t.topic || t.mode)).map((m) => `${m} in ${r.site}`)),
    notes: all((r) => r.notes.map((n) => `${r.site}: ${n}`)),
    others: all((r) => r.others.map((o) => ({ ...o, title: `${o.title} (${r.site})` }))).slice(0, 5),
  };
}

const STOP = new Set(['blocked', 'rate_limit', 'login', 'no_account']);
const FEWER = { searches: 3, reads: 3 }; // per topic, when there are several

/** At most ten, so the kind you asked for ('ZIP') goes first. */
const pickFiles = (files = [], type = '') => files.map((f) => ({ ...f, fits: isType(f.name, type) }))
  .sort((a, b) => b.fits - a.fits).slice(0, MAX_FILES);

/** The same chat can have two addresses: with and without the account number. */
const idOf = (url = '') => url.split(/[?#]/)[0].split('/').at(-1);
const isShown = (shown, c) => shown.some((s) => idOf(s.url) === idOf(c.url));

/**
 * Searches for each thing you asked about. Returns { chats, missing, failed, notes, others } ready to show.
 * missing: searched, but nothing was found. failed: could not be searched, with the reason.
 */
async function findAll(tasks, options, find, type) {
  const many = tasks.length > 1;
  const shown = [];
  const missing = [];
  const failed = [];
  const notes = new Set();
  let stopped = false;
  let more = [];
  let firstError;
  const add = (chats, topic) => {
    for (const c of chats) {
      const same = shown.find((s) => idOf(s.url) === idOf(c.url));
      if (same) Object.assign(same, { topic: `${same.topic}, ${topic}`, strong: same.strong || c.strong, words: [...new Set([...same.words, ...c.words])] });
      else shown.push({ ...c, topic });
    }
  };
  for (const [n, task] of tasks.entries()) {
    let chats = [];
    try {
      const found = await find(task, many ? { ...options, limits: FEWER } : options);
      chats = choose(found.chats, task, Math.min(task.count || (task.type ? 5 : MAX_SHOWN), many ? 2 : 5));
      more.push(...(task.mode === 'search' ? others(found, chats) : found.others));
      if (found.note) notes.add(found.note);
      if (task.mode === 'search' && chats.length) {
        if (task.range && !chats.some((c) => timeFit(c, task.range) === 2)) notes.add('I could not confirm that any of these chats is from the time I asked about.');
        if (chats.every((c) => c.unwanted)) notes.add('Every match looks like the one I said I do not mean.');
      }
      failed.push(...found.failed || []);
      stopped = !!found.stopped;
      if (stopped) failed.push(...tasks.slice(n + 1).map((t) => ({ what: t.topic, why: found.failed.at(-1).why })));
    } catch (e) {
      if (!many || e.code === 'cancelled') throw e;
      firstError ??= e;
      stopped = STOP.has(e.code);
      failed.push(...tasks.slice(n, stopped ? undefined : n + 1).map((t) => ({ what: t.topic, why: e.message })));
      if (stopped) break;
      continue;
    }
    if (many && !chats.length) missing.push(task.topic);
    add(chats, many ? task.topic : undefined);
    if (stopped) break;
  }
  if (!shown.length && firstError) throw firstError;

  const [task] = tasks;
  const rest = !many && !stopped && task.mode === 'search' && !/["“]/.test(task.topic || '') && shown[0]?.strong && leftover(task.words, shown[0].matched);
  if (rest) {
    const second = { ...parseRequest(rest.join(' ')), range: task.range, exclude: task.exclude };
    try {
      const found = second.mode === 'search' && await find(second, { ...options, limits: { searches: 2, reads: 3 } });
      const extra = found ? choose(found.chats, second, 1).filter((c) => c.strong && !isShown(shown.filter((s) => s.strong), c)) : [];
      if (extra.length) {
        const weak = shown.findIndex((s) => idOf(s.url) === idOf(extra[0].url)); // it was only listed for its file
        if (weak >= 0) shown.splice(weak, 1);
        shown.forEach((c) => { c.topic = task.words.filter((w) => !rest.includes(w)).join(' '); });
        add(extra, extra[0].matched.join(' '));
      }
    } catch (e) {
      if (e.code === 'cancelled') throw e; // otherwise keep what was already found
    }
  }

  more = more.filter((c, i) => !isShown(shown, c) && more.findIndex((m) => idOf(m.url) === idOf(c.url)) === i).slice(0, 5);
  const size = Math.floor((options.total || TOTAL) / Math.max(1, shown.length));
  return {
    chats: shown.map((c) => ({ title: c.title, url: c.url, strong: c.strong, topic: c.topic, made: c.made, used: c.used, files: pickFiles(c.files, type), gone: c.gone || [], excerpt: passages(c.exchanges, c.words, size, c.fromStart) })),
    missing,
    failed,
    notes: [...notes],
    others: more,
  };
}

const TIME = {
  oldest: (a, b) => (a.made ?? a.used ?? Infinity) - (b.made ?? b.used ?? Infinity) || 0,
  newest: (a, b) => (b.used ?? b.made ?? 0) - (a.used ?? a.made ?? 0),
};

/** Strong matches if there are any, otherwise the best weak ones. "My first budget chat" also puts them in order of time. */
function choose(chats, parsed, max) {
  let best = chats;
  if (parsed.mode === 'search') {
    const kept = chats.filter((c) => !c.unwanted);
    const sorted = [...(kept.length ? kept : chats)].sort((a, b) => b.score - a.score);
    const hasType = (c) => !!c.files?.some((f) => isType(f.name, parsed.type));
    let strong = sorted.filter((c) => c.strong);
    if (parsed.range) { // chats from the time you named, or else those that could be
      const fit = Math.max(...strong.map((c) => timeFit(c, parsed.range)));
      strong = strong.filter((c) => timeFit(c, parsed.range) === fit);
    }
    if (parsed.order) {
      const clear = strong.filter((c) => c.clear);
      strong = (clear.length ? clear : strong).sort(TIME[parsed.order]);
    }
    strong.sort((a, b) => hasType(b) - hasType(a)); // the chat with the ZIP first
    best = strong.length ? strong : sorted;
    if (parsed.type) best = [...new Set([...best, ...sorted.filter(hasType)])]; // other ZIPs, in case the best match is not the one you meant
  }
  const fromStart = parsed.mode === 'oldest';
  return best.slice(0, max).map((c) => ({ ...c, words: parsed.words, fromStart }));
}

/** Names of other chats that look right, so the assistant can ask which one you meant. */
function others(found, shown) {
  const more = [...found.chats.filter((c) => c.strong && !c.unwanted), ...found.others];
  return more.filter((c) => !isShown(shown, c)).slice(0, 5).map(({ title, url }) => ({ title, url }));
}

/** `account` is a number (0 = default) or 'all'. */
async function searchGemini(parsed, account, job, options, files) {
  const { accounts = {} } = await chrome.storage.local.get('accounts');
  if (account !== 'all') return findChats(parsed, geminiSource(job, Number(account) || 0, files), options);
  const lists = []; // the chats of each account
  const more = [];
  const failed = [];
  const notes = new Set();
  let firstError;
  let stopped = false;
  for (let n = 0; n < MAX_ACCOUNTS; n++) {
    const name = accounts[n]?.name || accounts[n]?.email || `Account ${n + 1}`;
    try {
      const status = (text) => options.status(`${name}: ${text}`);
      const found = await findChats(parsed, geminiSource(job, n, files), { ...options, status });
      lists.push(found.chats);
      more.push(...found.others);
      if (found.note) notes.add(found.note);
    } catch (e) {
      if (e.code === 'cancelled') throw e;
      if (e.code === 'no_account') break; // that was the last signed-in account
      firstError ??= e;
      stopped = e.code === 'blocked' || e.code === 'rate_limit'; // Google wants a break, so leave the other accounts alone too
      // Only the number: this text goes to the other assistant, which does not need your name or email.
      failed.push({ what: `Gemini account ${n + 1}${stopped ? ' and any after it' : ''}`, why: e.message });
      if (stopped) break;
    }
    await closeTabs(job);
  }
  if (!lists.some((l) => l.length) && stopped) throw firstError;
  if (!lists.length && firstError) throw firstError;
  let chats = lists.flat();
  if (parsed.mode !== 'search') {
    // Mix the accounts by time. Without times, take turns so that every account is shown.
    if (chats.every((c) => c.made || c.used)) chats.sort(TIME[parsed.mode === 'oldest' ? 'oldest' : 'newest']);
    else chats = lists.flatMap((l) => l.map((c, i) => ({ c, i }))).sort((a, b) => a.i - b.i).map((x) => x.c);
  }
  return { chats, others: more, failed, stopped, note: [...notes].join(' ') };
}
