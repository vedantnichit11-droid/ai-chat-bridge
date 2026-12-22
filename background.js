import { parseTasks, parseRequest, leftover } from './lib/text.js';
import { findChats, passages } from './lib/find.js';
import { BridgeError, closeTabs } from './lib/tabs.js';
import { geminiSource, chatgptSource, geminiFile } from './lib/sources.js';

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
    const source = chatgptSource(job);
    for (const [i, file] of msg.files.slice(0, MAX_FILES).entries()) {
      if (job.cancelled) break;
      try {
        const onPart = (data) => new Promise((resolve) => { ready = resolve; send({ type: 'part', i, data }); });
        const type = file.from === 'gemini' ? await geminiFile(job, file, onPart) : await source.file(file, onPart);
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
  port.onMessage.addListener(async ({ source, request, account, files }) => {
    const started = Date.now();
    const searches = []; // counts only, never search words
    const report = () => ({ source, seconds: Math.round((Date.now() - started) / 1000), searches, route: job.route, page: job.page, files: job.files });
    try {
      const tasks = parseTasks(request);
      if (tasks[0].mode === 'empty') throw new BridgeError('empty', 'There were no words to search for.');
      const options = { status: (text) => send({ type: 'status', text }), log: searches };
      const result = source === 'chatgpt'
        ? await findAll(tasks, options, (task, opts) => findChats(task, chatgptSource(job), opts))
        : await oneAtATime(job, options.status, () => findAll(tasks, options, async (task, opts) => {
          if (job.usePages) await closeTabs(job); // each search opens its own page
          return searchGemini(task, account, job, opts, files);
        }));
      send({ type: 'done', ...result, report: report() });
    } catch (e) {
      const code = e.code || 'unexpected';
      send({ type: 'error', code, text: e.message, report: { ...report(), code } });
    } finally {
      await closeTabs(job);
    }
  });
});

const STOP = new Set(['blocked', 'rate_limit', 'login', 'no_account']);
const FEWER = { searches: 3, reads: 3 }; // per topic, when there are several

/** Searches for each thing you asked about. Returns { chats, missing, others } ready to show. */
async function findAll(tasks, options, find) {
  const many = tasks.length > 1;
  const shown = [];
  const missing = [];
  let more = [];
  let firstError;
  const add = (chats, topic) => {
    for (const c of chats) {
      const same = shown.find((s) => s.url === c.url);
      if (same) same.topic = `${same.topic}, ${topic}`;
      else shown.push({ ...c, topic });
    }
  };
  for (const task of tasks) {
    let chats = [];
    try {
      const found = await find(task, many ? { ...options, limits: FEWER } : options);
      chats = choose(found.chats, task, many ? 2 : MAX_SHOWN);
      more.push(...(task.mode === 'recent' ? found.others : others(found, chats)));
    } catch (e) {
      if (!many || e.code === 'cancelled') throw e;
      firstError ??= e;
      if (STOP.has(e.code)) { missing.push(...tasks.slice(tasks.indexOf(task)).map((t) => t.topic)); break; }
    }
    if (many && !chats.length) missing.push(task.topic);
    add(chats, many ? task.topic : undefined);
  }
  if (!shown.length && firstError) throw firstError;

  const [task] = tasks;
  const rest = !many && task.mode === 'search' && !/["“]/.test(task.topic || '') && shown[0]?.strong && leftover(task.words, shown[0].matched);
  if (rest) {
    const second = parseRequest(rest.join(' '));
    try {
      const found = second.mode === 'search' && await find(second, { ...options, limits: { searches: 2, reads: 3 } });
      const extra = found ? choose(found.chats, second, 1).filter((c) => c.strong && !shown.some((s) => s.url === c.url)) : [];
      if (extra.length) {
        shown.forEach((c) => { c.topic = task.words.filter((w) => !rest.includes(w)).join(' '); });
        add(extra, extra[0].matched.join(' '));
      }
    } catch (e) {
      if (e.code === 'cancelled') throw e; // otherwise keep what was already found
    }
  }

  more = more.filter((c) => !shown.some((s) => s.url === c.url)).slice(0, 5);
  const size = Math.floor(TOTAL / Math.max(1, shown.length));
  return {
    chats: shown.map((c) => ({ title: c.title, url: c.url, strong: c.strong, topic: c.topic, files: (c.files || []).slice(0, MAX_FILES), excerpt: passages(c.exchanges, c.words, size) })),
    missing,
    others: more,
  };
}

/** Strong matches if there are any, otherwise the best weak ones. */
function choose(chats, parsed, max) {
  let best = chats;
  if (parsed.mode !== 'recent') {
    const sorted = [...chats].sort((a, b) => b.score - a.score);
    const strong = sorted.filter((c) => c.strong);
    best = strong.length ? strong : sorted;
  }
  return best.slice(0, max).map((c) => ({ ...c, words: parsed.words }));
}

/** Names of other chats that look right, so the assistant can ask which one you meant. */
function others(found, shown) {
  const more = [...found.chats.filter((c) => c.strong), ...found.others];
  return more.filter((c) => !shown.some((s) => s.url === c.url)).slice(0, 5).map(({ title, url }) => ({ title, url }));
}

/** `account` is a number (0 = default) or 'all'. */
async function searchGemini(parsed, account, job, options, files) {
  const { accounts = {} } = await chrome.storage.local.get('accounts');
  if (account !== 'all') return findChats(parsed, geminiSource(job, Number(account) || 0, files), options);
  const chats = [];
  const more = [];
  let firstError;
  let finished = 0;
  for (let n = 0; n < MAX_ACCOUNTS; n++) {
    try {
      const status = (text) => options.status(`${accounts[n]?.name || accounts[n]?.email || `Account ${n + 1}`}: ${text}`);
      const found = await findChats(parsed, geminiSource(job, n, files), { ...options, status });
      chats.push(...found.chats);
      more.push(...found.others);
      finished++;
    } catch (e) {
      if (e.code === 'cancelled' || e.code === 'blocked') throw e;
      if (e.code === 'no_account') break; // that was the last signed-in account
      firstError ??= e;
    }
    await closeTabs(job);
  }
  if (!finished && firstError) throw firstError;
  return { chats, others: more };
}
