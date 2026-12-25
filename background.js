import { parseTasks, parseRequest, leftover, fileType, isType, isKind, fileFit, asksForFiles, asksForCode, wantsSeveral, amountOf, resultType, withoutType, topicWords, aboutTime, placeIn, asksTaste, isTaste, withTaste, MAX_TASKS } from './lib/text.js';
import { timeFit } from './lib/dates.js';
import { findChats, pick, shares } from './lib/find.js';
import { writeLog } from './lib/log.js';
import { belonging, worthShowing, worthCutting } from './lib/trash.js';
import { BridgeError, closeTabs, share } from './lib/tabs.js';
import { geminiSource, chatgptSource, claudeSource, geminiFile, webPicture, health } from './lib/sources.js';
import { listen as listenForTeam } from './lib/team.js';
import { listen as listenForOcti } from './lib/understand.js';

const NAMES = { gemini: 'Gemini', chatgpt: 'ChatGPT', claude: 'Claude' };
const direct = { chatgpt: chatgptSource, claude: claudeSource };
const MAX_SHOWN = 3;
const ONE = /\b(?:latest|newest|last|most recent|previous|earliest|oldest|first)\s+(?:(?:gemini|chat ?gpt|claude)\s+)?(?:chat|conversation|convo)\b/i; // "the latest chat", not "chats"
const TOTAL = 16000; // most characters of old chats put in one message. What does not fit can be attached as a file
const SHORT = 2500; // the same, if you send files: those matter more
const MAX_FULL = 2000000; // most characters of one chat in such a file
const WHOLE = /\b(whole|entire|complete|full)\s+(\w+\s+)?(text|chat|conversation|thing|essay|story|document|doc|article|script|code|answer|reply|message|notes?)\b|\ball of it\b|\bword for word\b/i;
const MAX_ACCOUNTS = 10; // the most Google lets you sign in to at once
const MAX_FILES = 10; // the most Gemini accepts in one message
const MAX_PREVIEW = 20 * 1024 * 1024; // larger pictures are not loaded just to show them small
const AT_ONCE = { web: 4, gemini: 3 }; // pictures loaded at the same time. The other sites get two

// Browsers slow down timers in background tabs to about one a second. Timers here are not slowed.
chrome.runtime.onMessage.addListener((msg, _, respond) => {
  if (msg.type !== 'sleep') return false;
  setTimeout(() => respond(true), Math.min(msg.ms, 5000));
  return true;
});

// You went to another chat before sending. While the page goes back, the results wait here for that tab.
// This is memory only: it is never written to disk, and is thrown away after a minute or once it is used.
chrome.runtime.onMessage.addListener((msg, sender, respond) => {
  if (msg.type !== 'keep' && msg.type !== 'take') return false;
  const key = `kept${sender.tab.id}`;
  (async () => {
    if (msg.type === 'keep') {
      await chrome.storage.session.set({ [key]: { ...msg.results, at: Date.now() } });
      return true;
    }
    const { [key]: kept } = await chrome.storage.session.get(key);
    if (kept) await chrome.storage.session.remove(key);
    return kept && Date.now() - kept.at < 60000 ? kept : null;
  })().then(respond, () => respond(null));
  return true;
});

listenForTeam(); // handing work from one assistant to the next
listenForOcti(); // understanding "Mr Octi, …"

/** Runs in pages that were open before the extension was installed or updated. The extension cannot work there until they are loaded again. */
function askToRefresh(news) {
  if (document.getElementById('acb-refresh')) return;
  const box = document.createElement('div');
  box.id = 'acb-refresh';
  box.setAttribute('role', 'status');
  box.style.cssText = 'position:fixed;z-index:2147483647;top:16px;right:16px;max-width:280px;padding:12px 14px;background:#f5eedc;color:#111;border:2px solid #111;box-shadow:4px 4px 0 #ff4b1f;font:14px/1.45 monospace';
  const go = document.createElement('button');
  go.textContent = 'Refresh';
  go.style.cssText = 'display:block;margin-top:10px;padding:6px 12px;background:#ffc043;color:#111;border:2px solid #111;font:bold 13px monospace;cursor:pointer';
  go.addEventListener('click', () => location.reload());
  box.append(`${news} He can’t work on this page until you refresh it.`, go);
  document.documentElement.append(box);
}

// New people meet Mr Octi in ChatGPT, see sites/guide.js. Updates open nothing.
chrome.runtime.onInstalled.addListener(({ reason }) => {
  if (reason === 'install' || reason === 'update') {
    // Only a note: refreshing by itself could lose what you were typing.
    chrome.tabs.query({ url: ['https://chatgpt.com/*', 'https://gemini.google.com/*', 'https://claude.ai/*'] })
      .then((tabs) => tabs.forEach((t) => chrome.scripting.executeScript({ target: { tabId: t.id }, func: askToRefresh, args: [reason === 'install' ? 'Mr Octi is here.' : 'Mr Octi was updated.'] }).catch(() => {}))).catch(() => {});
  }
  if (reason === 'install') chrome.tabs.create({ url: 'https://chatgpt.com/' });
});

// "Is it working?" Mr Octi asks if your chats in this tab can be read. The chats themselves are not passed on.
chrome.runtime.onMessage.addListener((msg, sender, respond) => {
  if (msg.type !== 'health' || !NAMES[msg.site]) return false;
  health(msg.site, sender.tab).then(() => respond({ ok: true }), (e) => respond({ ok: false, error: e.message }));
  return true;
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

/** `sources` keeps one tab for all files from the same site. */
const sourceOf = (job, sources, { from }) => sources[from] ??= (direct[from] || chatgptSource)(job);

/** Gets one file in parts. Returns its type. */
function handOver(job, sources, file, onPart) {
  if (file.web) return webPicture(file, onPart);
  if (file.from === 'gemini') return geminiFile(job, file, onPart);
  return sourceOf(job, sources, file).file(file, onPart);
}

/** Small copies of pictures for the box, a few at a time from each site. If one cannot be shown, the box keeps its name. */
function sendPreviews(port) {
  const job = { cancelled: false, tabs: new Set() };
  port.onDisconnect.addListener(() => { job.cancelled = true; closeTabs(job); });
  const send = (msg) => { if (!job.cancelled) port.postMessage(msg); };
  port.onMessage.addListener(async ({ files }) => {
    const sources = {};
    const list = files.slice(0, MAX_FILES).map((file, i) => ({ file, i, site: file.web ? 'web' : file.from })).filter(({ file }) => !(file.size > MAX_PREVIEW));
    await Promise.all([...new Set(list.map((x) => x.site))].map((site) => {
      let stop = false; // the site wants a break, and a preview is only an extra
      return share(list.filter((x) => x.site === site), Array(AT_ONCE[site] || 2).fill(0), async ({ file, i }) => {
        if (job.cancelled || stop) return;
        try {
          const data = await (file.web || site === 'gemini' ? globalThis.__acbDownload : sourceOf(job, sources, file)).filePreview(file);
          send({ type: 'preview', i, data });
        } catch (e) { stop ||= STOP.has(e.code); }
      });
    }));
    send({ type: 'end' });
    await closeTabs(job);
  });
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
        const type = await handOver(job, sources, file, onPart);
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
  if (port.name === 'previews') { sendPreviews(port); return; }
  if (port.name !== 'search') return;
  const job = { cancelled: false, tabs: new Set(), page: null };
  const send = (msg) => { if (!job.cancelled) port.postMessage(msg); };
  port.onDisconnect.addListener(() => {
    job.cancelled = true;
    closeTabs(job);
  });
  port.onMessage.addListener(async ({ asks, account, message, skip }) => {
    const trace = []; // what was done, in plain words, for your own log
    const inLog = (lines) => writeLog(port.sender?.tab, { kind: 'search', said: message || words, seconds: Math.round((Date.now() - started) / 1000), lines: [`Looking for: ${asks.map((a) => `“${a.request}” in ${NAMES[a.source]}`).join(', ')}${type ? ` (${type})` : ''}`, ...trace, ...lines] });
    job.skip = skip; // the chat you are in: you do not mean that one
    const started = Date.now();
    const several = asks.length > 1; // more than one assistant
    const words = asks.map((a) => a.request).join(' | ');
    const wanted = asksForFiles(words, message); // you asked about a file
    const type = wanted ? fileType(words, message) : '';
    const code = !wanted && asksForCode(message); // then files with code are ticked, if there are any
    const files = type || wanted;
    const searches = []; // counts only, never search words
    const report = () => ({ source: asks.map((a) => a.source).join('+'), account: asks.some((a) => a.source === 'gemini') ? account : undefined, seconds: Math.round((Date.now() - started) / 1000), searches, route: job.route, page: job.page, files: job.files, type: type || undefined, layout: job.layout?.slice(0, 12) });
    /** Everything asked of one assistant. */
    async function searchIn({ source, request }) {
      // "Get my website and zip it": the ZIP does not exist yet, so do not look for one.
      const parsed = parseTasks(request.split(/\s*[|\n]\s*/).map((r) => withoutType(r, resultType(message)) || r).join(' | '));
      const tasks = parsed.map((t) => ({ ...(wanted ? aboutTime(t, type) : t), type, place: t.place || placeIn(message), one: !t.count && !type && !t.range && (ONE.test(message) || ONE.test(request)) }))
        .map((t) => (!wanted && (asksTaste(message) || t.words.some(isTaste)) ? withTaste(t) : t));
      if (tasks[0].mode === 'empty') throw new BridgeError('empty', 'There were no words to search for.');
      const options = { status: (text) => send({ type: 'status', text: several ? `${NAMES[source]}: ${text}` : text }), log: searches, trace, total: Math.floor(TOTAL / asks.length), whole: WHOLE.test(message) };
      const result = direct[source]
        ? await findAll(tasks, options, (task, opts) => findChats(task, besides(job, direct[source](job, files || code)), opts), type)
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
      const all = several ? together(results) : results[0];
      inLog([...all.chats.map((c, i) => `${i ? 'Also found' : 'Found'}: “${c.title}”${c.strong ? '' : ' (not sure)'}${c.files.some((f) => f.fits) ? `, with ${c.files.filter((f) => f.fits).map((f) => f.name).join(', ')}` : ''} ${c.url}`),
        ...(all.chats.length ? [] : ['Found nothing']), ...(all.others.length ? [`Could also be: ${all.others.map((o) => `“${o.title}”`).join(', ')}`] : [])]);
      send({ type: 'done', ...all, failed: [...failed, ...results.flatMap((r) => r.failed)], tasks: undefined,
        wanted, code, several: wantsSeveral(words, message, type), amount: amountOf(words, message, type), fileType: type, report: report() });
    } catch (e) {
      const code = e.code || 'unexpected';
      if (code !== 'cancelled') inLog([`Did not work: ${e.message}`]);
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
const pickFiles = (files = [], type = '', keep = null) => files.map((f) => ({ ...f, fits: isKind(f, type), ...(keep && f.turn !== undefined && !keep.has(f.turn) ? { maybe: true } : {}) }))
  .sort((a, b) => b.fits - a.fits || !!a.maybe - !!b.maybe).slice(0, MAX_FILES);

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
  const topic = topicWords(task.words, type);
  const rest = !many && !stopped && task.mode === 'search' && !/["“]/.test(task.topic || '') && shown[0]?.strong && leftover(task.words, [...shown[0].matched, ...(shown[0].files.some((f) => isKind(f, type)) ? task.words.filter((w) => !topic.includes(w)) : [])]);
  if (rest && rest.some((w) => topic.includes(w) && !/^\d+$/.test(w))) { // "1 pdf upload" is no topic: that would find any PDF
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
  const texts = shown.map((c) => c.exchanges.join('\n\n'));
  const sizes = sizesOf(texts.map((t) => t.length), options.total || TOTAL, many || task.count > 1 || !!task.range);
  return {
    chats: shown.map((c, i) => ({ title: c.title, url: c.url, strong: c.strong, topic: c.topic, made: c.made, used: c.used, files: pickFiles(c.files, type, c.keep), gone: missingFiles(c, type), ...textOf(c, texts[i], sizes[i], options.whole) })),
    missing,
    failed,
    notes: [...notes],
    others: more,
  };
}

/** Names of files that cannot be downloaded. Gemini also lists headings such as "2. style.css". Files that were found, or that you did not ask for, are left out. */
function missingFiles({ gone = [], files = [] }, type) {
  const names = [...new Set(gone.map((name) => name.replace(/^\d+[.)]\s*/, '')))];
  return names.filter((name) => !files.some((f) => f.name.toLowerCase() === name.toLowerCase()) && (!type || isType(name, type)));
}

/** The best match comes first and gets most of the room, so chats that only may fit do not push it out. equal: you asked for several. */
function sizesOf(lengths, total, equal) {
  if (equal || lengths.length < 2) return shares(lengths, total);
  const rest = shares(lengths.slice(1), Math.max(total - lengths[0], Math.floor(total * 0.25)));
  return [Math.min(lengths[0], total - rest.reduce((a, b) => a + b, 0)), ...rest];
}

/**
 * The text of a chat for the message. If it does not all fit, also `full` for a file. cut: that file is probably needed.
 * short: less text, for a message with files. Not if you asked for a certain place in the chat, because then you want to read it.
 */
function textOf(chat, all, size, whole) {
  const c = { ...chat, keep: !whole && worthCutting(chat.exchanges, chat.keep) ? chat.keep : null };
  const { text: excerpt, cut } = pick(c.exchanges, c.words, size, c);
  const short = excerpt.length > SHORT && !c.place ? pick(c.exchanges, c.words, SHORT, c).text : undefined;
  if (all.length <= size && !c.keep) return { excerpt, short };
  return { excerpt, short, full: all.slice(0, MAX_FULL), cut: whole || cut, older: c.older || all.length > MAX_FULL };
}

const TIME = {
  oldest: (a, b) => (a.made ?? a.used ?? Infinity) - (b.made ?? b.used ?? Infinity) || 0,
  newest: (a, b) => (b.used ?? b.made ?? 0) - (a.used ?? a.made ?? 0),
};

/** Strong matches if there are any, otherwise the best weak ones. "My first budget chat" also puts them in order of time. */
function choose(chats, parsed, max) {
  let best = chats;
  const topic = topicWords(parsed.words, parsed.type);
  const fit = (c) => (parsed.type ? fileFit(c, topic, parsed.type) : 0);
  const hasKind = (c) => c.files.some((f) => isKind(f, parsed.type));
  const surest = Math.max(0, ...chats.filter((c) => c.strong).map(fit));
  if (parsed.mode === 'search') {
    const kept = chats.filter((c) => !c.unwanted);
    const sorted = [...(kept.length ? kept : chats)].sort((a, b) => b.score - a.score);
    const hasType = (c) => !!c.files?.some((f) => isKind(f, parsed.type));
    let strong = sorted.filter((c) => c.strong);
    if (parsed.range) { // chats from the time you named, or else those that could be
      const fit = Math.max(...strong.map((c) => timeFit(c, parsed.range)));
      strong = strong.filter((c) => timeFit(c, parsed.range) === fit);
    }
    if (parsed.order) {
      const clear = strong.filter((c) => c.clear);
      strong = (clear.length ? clear : strong).sort(TIME[parsed.order]);
    }
    if (parsed.type) strong.sort((a, b) => fit(b) - fit(a)); // the chat with the ZIP first, if it is the ZIP you mean
    best = strong.length ? strong : sorted;
    // The best match, then every other chat with a ZIP, in case that is the one you meant. Only then chats without one.
    if (parsed.type) best = [...new Set([...strong.slice(0, 1), ...strong.filter(hasType), ...sorted.filter(hasType), ...best])];
  }
  const fromStart = parsed.mode === 'oldest';
  if (parsed.mode === 'search' && !parsed.count && !parsed.range) {
    const worth = worthShowing(best, topic);
    best = best.filter((c) => worth.includes(c) || (parsed.type && (surest === 3 ? fit(c) >= 2 : hasKind(c)))); // your PDF may be in a chat that says little about it, unless one has exactly that name
    if (parsed.order && !parsed.type) max = 1; // "the latest quote" is one chat. The others are named
  }
  /** "My latest HTML file": there is no topic to compare with, but what belongs to it is where such files are. */
  const withFile = (c) => { const at = new Set(c.files.filter((f) => f.turn !== undefined && isKind(f, parsed.type)).map((f) => f.turn)); return at.size ? at : null; };
  const keepOf = (c) => (parsed.place ? null : parsed.mode === 'search' ? belonging(c.exchanges, topic, c.title) : parsed.type ? withFile(c) : null);
  return best.slice(0, max).map((c) => ({ ...c, words: parsed.words, fromStart, place: parsed.place, keep: keepOf(c) }));
}

/** Names of other chats that look right, so the assistant can ask which one you meant. */
function others(found, shown) {
  const more = [...found.chats.filter((c) => c.strong && !c.unwanted), ...found.others];
  return more.filter((c) => !isShown(shown, c)).slice(0, 5).map(({ title, url }) => ({ title, url }));
}

/** The same source without the chat you are in. */
function besides({ skip }, source) {
  if (!skip) return source;
  const drop = (list) => list && list.filter((c) => idOf(c.url) !== skip);
  const all = {};
  for (const name of ['search', 'recent', 'newest']) if (source[name]) all[name] = async (...a) => drop(await source[name](...a));
  for (const name of ['oldest', 'dated']) if (source[name]) all[name] = async (...a) => { const r = await source[name](...a); return { ...r, chats: drop(r.chats) }; };
  return { ...source, ...all };
}

/** `account` is a number (0 = default) or 'all'. */
async function searchGemini(parsed, account, job, options, files) {
  const { accounts = {} } = await chrome.storage.local.get('accounts');
  if (account !== 'all') return findChats(parsed, besides(job, geminiSource(job, Number(account) || 0, files)), options);
  const lists = []; // the chats of each account
  const more = [];
  const failed = [];
  const notes = new Set();
  let firstError;
  let stopped = false;
  let fine = false; // the direct way has worked
  let unused; // an account that never opened Gemini has nothing to search
  for (let n = 0; n < MAX_ACCOUNTS; n++) {
    const name = accounts[n]?.name || accounts[n]?.email || `Account ${n + 1}`;
    try {
      const status = (text) => options.status(`${name}: ${text}`);
      const found = await findChats(parsed, besides(job, geminiSource(job, n, files)), { ...options, status });
      lists.push(found.chats);
      more.push(...found.others);
      if (found.note) notes.add(found.note);
    } catch (e) {
      if (e.code === 'cancelled') throw e;
      if (e.code === 'no_account') break; // that was the last signed-in account
      if (e.code === 'no_gemini') { unused ??= e; continue; }
      firstError ??= e;
      stopped = e.code === 'blocked' || e.code === 'rate_limit'; // Google wants a break, so leave the other accounts alone too
      // Only the number: this text goes to the other assistant, which does not need your name or email.
      failed.push({ what: `Gemini account ${n + 1}${stopped ? ' and any after it' : ''}`, why: e.message });
      if (stopped) break;
    }
    // One tab is enough for all accounts. Only the slow way opens pages for each.
    if (job.usePages) {
      await closeTabs(job);
      if (fine) job.usePages = false; // it was only this account
    } else fine = true;
  }
  if (!lists.some((l) => l.length) && stopped) throw firstError;
  if (!lists.length && (firstError || unused)) throw firstError || unused;
  let chats = lists.flat();
  if (parsed.mode !== 'search') {
    // Mix the accounts by time. Without times, take turns so that every account is shown.
    if (chats.every((c) => c.made || c.used)) chats.sort(TIME[parsed.mode === 'oldest' ? 'oldest' : 'newest']);
    else chats = lists.flatMap((l) => l.map((c, i) => ({ c, i }))).sort((a, b) => a.i - b.i).map((x) => x.c);
  }
  return { chats, others: more, failed, stopped, note: [...notes].join(' ') };
}
