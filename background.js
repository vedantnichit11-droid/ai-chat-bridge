import { parseRequest } from './lib/text.js';
import { findChats, passages } from './lib/find.js';
import { BridgeError, closeTabs } from './lib/tabs.js';
import { geminiSource, chatgptSource } from './lib/sources.js';

const MAX_SHOWN = 3;
const TOTAL = 8000; // most characters of old chats handed over at once
const MAX_ACCOUNTS = 6;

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

chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== 'search') return;
  const job = { cancelled: false, tabs: new Set(), page: null };
  const send = (msg) => { if (!job.cancelled) port.postMessage(msg); };
  port.onDisconnect.addListener(() => {
    job.cancelled = true;
    closeTabs(job);
  });
  port.onMessage.addListener(async ({ source, request, account }) => {
    const started = Date.now();
    const searches = []; // counts only, never search words
    const report = () => ({ source, seconds: Math.round((Date.now() - started) / 1000), searches, page: job.page });
    try {
      const parsed = parseRequest(request);
      if (parsed.mode === 'empty') throw new BridgeError('empty', 'There were no words to search for.');
      const options = { status: (text) => send({ type: 'status', text }), log: searches };
      const found = source === 'chatgpt'
        ? await findChats(parsed, chatgptSource(job), options)
        : await oneAtATime(job, options.status, () => searchGemini(parsed, account, job, options));
      const chats = pick(found.chats, parsed);
      send({ type: 'done', chats, others: parsed.mode === 'recent' ? [] : others(found, chats), report: report() });
    } catch (e) {
      const code = e.code || 'unexpected';
      send({ type: 'error', code, text: e.message, report: { ...report(), code } });
    } finally {
      await closeTabs(job);
    }
  });
});

/** Strong matches if there are any, otherwise the best weak ones, cut to the most useful parts. */
function pick(chats, parsed) {
  let shown = chats;
  if (parsed.mode !== 'recent') {
    const sorted = [...chats].sort((a, b) => b.score - a.score);
    const strong = sorted.filter((c) => c.strong);
    shown = strong.length ? strong : sorted;
  }
  shown = shown.slice(0, MAX_SHOWN);
  const size = Math.floor(TOTAL / Math.max(1, shown.length));
  return shown.map((c) => ({ title: c.title, url: c.url, strong: c.strong, excerpt: passages(c.exchanges, parsed.words, size) }));
}

/** Names of other chats that look right, so the assistant can ask which one you meant. */
function others(found, shown) {
  const more = [...found.chats.filter((c) => c.strong), ...found.others];
  return more.filter((c) => !shown.some((s) => s.url === c.url)).slice(0, 5).map(({ title, url }) => ({ title, url }));
}

/** `account` is a number (0 = default) or 'all'. */
async function searchGemini(parsed, account, job, options) {
  const { accounts = {} } = await chrome.storage.local.get('accounts');
  if (account !== 'all') return findChats(parsed, geminiSource(job, Number(account) || 0), options);
  const chats = [];
  const more = [];
  let firstError;
  let finished = 0;
  for (let n = 0; n < MAX_ACCOUNTS; n++) {
    try {
      const status = (text) => options.status(`${accounts[n]?.name || accounts[n]?.email || `Account ${n + 1}`}: ${text}`);
      const found = await findChats(parsed, geminiSource(job, n), { ...options, status });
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
