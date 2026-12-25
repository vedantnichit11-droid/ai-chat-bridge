// The places that can be searched. All give lib/find.js the same four functions.
import { BridgeError, openTab, closeTabs, go, call, share, sleep } from './tabs.js';
import '../sites/files.js';
import '../sites/download.js';
import { isKind, isType } from './text.js';
import { timeFit } from './dates.js';
import { codeIn } from './code.js';
import { withAccount, isAccountPath, isSearchPath } from './account.js';

// Keep Gemini light: one request or page at a time, and only a few per question.
// Raising these makes Google more likely to ask you to prove you are human.
const GEMINI_LIMITS = { batch: 1, searches: 4, reads: 5 };
const CHATGPT_LIMITS = { batch: 2, searches: 8, reads: 10 };
const CLAUDE_LIMITS = { batch: 1, searches: 4, reads: 6 }; // one at a time, like Gemini

const GEMINI = { name: 'Gemini', home: 'https://gemini.google.com/', file: ['sites/gemini-files.js', 'sites/gemini.js'], global: '__acbGemini' };
const GEMINI_API = { ...GEMINI, file: ['sites/gemini-files.js', 'sites/gemini-api.js'], global: '__acbGeminiApi', start: 'https://gemini.google.com/app' };
const GEMINI_FILES = { ...GEMINI, file: ['sites/files.js', 'sites/download.js'], global: '__acbDownload' };
const CHATGPT = { name: 'ChatGPT', home: 'https://chatgpt.com/', file: ['sites/files.js', 'sites/chatgpt-api.js'], global: '__acbChatGPT' };
const CLAUDE = { name: 'Claude', home: 'https://claude.ai/', file: ['sites/files.js', 'sites/claude-api.js'], global: '__acbClaude', start: 'https://claude.ai/new' };

// Gemini chats read in the last few minutes, so a follow-up question does not load them again.
// This is kept in memory only: it is never written to disk and is gone when the browser closes.
const KEEP_MS = 5 * 60000;
const KEEP_CHATS = 8;
const recentReads = {
  async all() {
    const { reads = [] } = await chrome.storage.session.get('reads');
    return reads.filter((r) => Date.now() - r.at < KEEP_MS);
  },
  async get(key) {
    return (await this.all()).find((r) => r.key === key)?.page;
  },
  async put(key, page) {
    const reads = (await this.all()).filter((r) => r.key !== key);
    await chrome.storage.session.set({ reads: [{ key, at: Date.now(), page }, ...reads].slice(0, KEEP_CHATS) }).catch(() => {});
  },
};

// Finding your earliest chat means going through the whole list, because none of the sites can sort it that way.
const GEMINI_LIST = { pages: 10, pause: 500, retry: 3000 }; // Gemini's list stops working after about 1000 chats
const CHATGPT_LIST = { pages: 30, pause: 200, retry: 1500 };
const CLAUDE_LIST = { pages: 20, pause: 500, retry: 3000 }; // 50 chats a page

/** Goes through the list of chats, newest first. With `since`, it stops at chats last used before that. Returns { chats, complete }. */
async function wholeList(getPage, { pages, pause, retry }, status, since = 0) {
  const all = new Map();
  let next = null;
  for (let n = 0; n < pages; n++) {
    let page;
    try {
      page = await getPage(next).catch(async (e) => {
        if (!n || STOP.has(e.code)) throw e;
        await sleep(retry); // deep pages sometimes fail once
        return getPage(next);
      });
    } catch (e) {
      if (!n || STOP.has(e.code)) throw e;
      return { chats: [...all.values()], complete: false };
    }
    const before = all.size;
    page.chats.forEach((c) => all.set(c.id, c));
    // Pinned chats come first whatever their age, so look at the last one of the page.
    if (!page.next || page.chats.at(-1)?.used < since) return { chats: [...all.values()], complete: true };
    if (all.size === before) break; // the same page again
    next = page.next;
    status(`Looking through your list of chats… ${all.size} checked`);
    await sleep(pause);
  }
  return { chats: [...all.values()], complete: false };
}

const NEVER = Number.MAX_SAFE_INTEGER;
const byAge = (time) => (a, b) => (time(a) ?? NEVER) - (time(b) ?? NEVER);
const inTime = (list, range) => list.chats.filter((c) => timeFit(c, range) === 2);
const partly = (list) => (list.complete ? '' : ` Only the ${list.chats.length} most recently used chats could be checked, so there may be older ones.`);

/**
 * Runs a site script in a tab of that site you already have open. Nothing in that tab changes.
 * If there is none, it opens one in the background.
 */
function siteTab(job, site) {
  const tabs = job.siteTabs ??= {}; // shared by all searches of one question
  const broken = job.brokenTabs ??= new Set(); // your own tabs that show an error page

  async function getTab() {
    const open = (await chrome.tabs.query({ url: `${site.home}*` })).find((t) => t.status === 'complete' && !t.discarded && !t.frozen && !broken.has(t.id));
    if (open) return { id: open.id };
    const tab = await openTab(job);
    await go(job, tab, site.start || site.home);
    return tab;
  }

  async function run(wait, method, ...args) {
    const using = tabs[site.global] ??= getTab();
    try {
      return await call(job, await using, site, method, args, wait);
    } catch (e) {
      const { id } = await using;
      if (e.code === 'no_page' && !job.tabs.has(id)) broken.add(id);
      else if (e.code !== 'tab_closed') throw e;
      if (tabs[site.global] === using) tabs[site.global] = getTab(); // you closed that tab, or it is broken, so carry on in another one
      return call(job, await tabs[site.global], site, method, args, wait);
    }
  }
  /** For tidying up: also works after you clicked Cancel. */
  run.last = async (method, ...args) => call({ cancelled: false }, await tabs[site.global], site, method, args, 3000);
  return run;
}

const STOP = new Set(['cancelled', 'login', 'no_account', 'rate_limit', 'blocked', 'no_page', 'no_gemini']);

/**
 * Asks Gemini directly, which is fast and opens no chats. If that stops working, it reads the pages instead.
 * wantFiles: true if you asked about files, or a kind such as 'ZIP' if you named one.
 */
export function geminiSource(job, account, wantFiles = false) {
  // The file can be in an older part of the chat than the words that matched.
  const hasFile = (turns) => !wantFiles || turns.some((t) => t.files?.some((f) => wantFiles === true || isKind(f, wantFiles))
    || (wantFiles !== true && t.role !== 'You' && codeIn(t.text).some((f) => isType(f.name, wantFiles))));
  const run = siteTab(job, GEMINI_API);
  const pages = geminiPages(job, account, wantFiles);
  let list;
  /** The ids of all your chats, asked for once. Null if that is not known: Gemini gives 100 at a time. */
  const listed = () => list ??= run(25000, 'list', account).then((p) => (p.next ? null : new Set(p.chats.map((c) => c.id))))
    .catch((e) => { if (STOP.has(e.code)) throw e; return null; });

  async function attempt(work, otherwise) {
    if (!job.usePages) {
      try {
        const result = await work();
        job.route = 'direct';
        return result;
      } catch (e) {
        if (STOP.has(e.code) || e.code === 'gone') throw e;
        job.usePages = true;
        job.route = `pages, because: ${e.message}`.slice(0, 200); // for the diagnostic report
        await closeTabs(job);
      }
    }
    return otherwise();
  }

  return {
    limits: GEMINI_LIMITS,
    ranked: true, // its search puts the best match first
    /** Your library. Only an extra, so it may fail. */
    documents: async () => (job.usePages ? [] : run(8000, 'documents', account)),
    each: (items, fn) => share(items, [1], fn),
    listed,
    search: (query) => attempt(() => run(25000, 'search', query, account), () => pages.search(query)),
    recent: () => attempt(() => run(25000, 'recent', account), () => pages.recent()),
    newest: async () => (job.usePages ? [] : run(4000, 'recent', account)), // not worth a long wait or opening pages
    oldest: (status) => attempt(async () => {
      const list = await wholeList((from) => run(25000, 'list', account, from), GEMINI_LIST, status);
      return {
        chats: list.chats.sort(byAge((c) => c.used)),
        note: `Gemini only says when a chat was last used, so these are the chats left unused the longest. An older chat that was used again later may be missing.${partly(list)}`,
      };
    }, () => { throw new BridgeError('no_oldest', 'Gemini’s list of all chats is not available right now, so I cannot find the earliest one. Try again later, or search for a word from that chat.'); }),
    async dated(range, status) {
      let list;
      try {
        if (job.usePages) throw new Error('only the pages work');
        list = await wholeList((from) => run(25000, 'list', account, from), GEMINI_LIST, status, range.from);
      } catch (e) {
        if (STOP.has(e.code)) throw e;
        throw new BridgeError('no_dates', 'Gemini’s list of chats by date is not available right now. Try again later, or search for a word from that chat.');
      }
      const later = range.to < Date.now() ? 'Gemini only says when a chat was last used, so a chat from that time that was used again later may be missing.' : '';
      return { chats: inTime(list, range), note: `${later}${partly(list)}`.trim() };
    },
    read: (chat, enough) => attempt(async () => {
      let page = await run(25000, 'read', chat.id, account).catch(async (e) => {
        // If it is still in your list it was not deleted, so try its page.
        throw e.code === 'gone' && (await list)?.has(chat.id) ? new Error('not found, but still in the list') : e;
      });
      const docs = (turns) => turns.flatMap((t) => t.files || []).filter((f) => f.text).length;
      for (let n = 1; n < 3 && page.next && !(enough(page.turns) && hasFile(page.turns) && docs(page.turns) >= (chat.docs || 0)); n++) {
        const older = await run(25000, 'read', chat.id, account, page.next);
        page = { ...page, turns: [...older.turns, ...page.turns], next: older.next, made: older.made, gone: [...page.gone || [], ...older.gone || []] };
      }
      if (!page.turns.length) throw new Error('no messages in the reply');
      if (wantFiles) { // for the diagnostic report: how many files and which types, no names
        const files = page.turns.flatMap((t) => t.files || []);
        const types = [...new Set(files.map((f) => f.name.match(/\.(\w{1,8})$/)?.[1].toLowerCase() || 'no type'))].join(' ');
        (job.files ??= []).push(`${files.length} files${types && ` [${types}]`}, ${page.gone?.length || 0} without a link (direct, ${page.turns.length} messages${page.next ? ', more not loaded' : ''})`);
        if (!hasFile(page.turns)) (job.layout ??= []).push(...await run(5000, 'layout').catch((e) => [`layout: ${e.message}`]));
      }
      return page;
    }, () => pages.read(chat, enough)),
  };
}

/** The slower way: opens Gemini's own search page and chats in one background tab. */
function geminiPages(job, account, wantFiles) {
  const run = (tab, method, args, wait) => call(job, tab, GEMINI, method, args, wait);
  let tab = null;
  let fresh = false; // "latest" must never show an old copy

  async function openSearch() {
    tab ??= await openTab(job);
    const missing = () => new BridgeError('no_account',
      `Account ${account + 1} is not signed in to Gemini in this browser profile.`);
    tab.ready = false;
    await go(job, tab, withAccount(`${GEMINI.home}search`, account));
    let page;
    try {
      page = await run(tab, 'ready', [15000], 30000);
    } catch (e) {
      throw e.code === 'login' && account > 0 ? missing() : e;
    }
    if (!isAccountPath(await run(tab, 'path'), account)) throw missing();
    if (page.loggedOut) {
      throw account > 0 ? missing() : new BridgeError('login', 'You are not logged in to Gemini in this browser.');
    }
    tab.ready = true;
  }

  async function search(query) {
    if (!tab?.ready) await openSearch();
    const r = await run(tab, 'search', [query, 7000]);
    if (r.status !== 'ok') {
      job.page = await run(tab, 'report'); // structure only, for the diagnostic report
      return null;
    }
    // Rows without a chat id are found again by repeating the search and clicking the title.
    return r.chats.length ? r.chats : r.rows.map((title) => ({ title, query }));
  }

  return {
    search,

    async recent() {
      fresh = true;
      await openSearch();
      const r = await run(tab, 'recent');
      const all = new Map([...r.main, ...r.sidebar].map((c) => [c.id, c]));
      return all.size ? [...all.values()] : r.rows.map((title) => ({ title, query: '' }));
    },

    async read(chat, enough) {
      const key = `${account}:${chat.id}`;
      const kept = chat.id && !fresh && await recentReads.get(key);
      if (kept && enough(kept.turns) && (kept.files || !wantFiles)) return kept;
      tab ??= await openTab(job);
      if (chat.url) {
        tab.ready = false;
        await go(job, tab, withAccount(chat.url, account));
      } else {
        await openSearch();
        if (chat.query) await search(chat.query);
        tab.ready = false;
        if (!await run(tab, 'clickRow', [chat.title])) throw new BridgeError('row_gone', 'The chat left the list.');
        for (let i = 0; i < 40 && isSearchPath(await run(tab, 'path')); i++) await sleep(150);
      }
      let page = await run(tab, 'readChat', [12000, chat.id || ''], 20000);
      // Older messages load only when you scroll up, which is slow, so do it only if needed.
      if (!enough(page.turns)) {
        const count = await run(tab, 'loadOlder', [12000], 20000);
        if (count > page.turns.length) page = await run(tab, 'readChat', [12000, chat.id || ''], 20000);
      }
      if (!page.turns.length) job.page = await run(tab, 'report'); // structure only, for the diagnostic report
      if (wantFiles && chat.id && page.turns.length) {
        // The page keeps these for its own requests. They are only handed back to the same Gemini page.
        const keys = await chrome.scripting.executeScript({ target: { tabId: tab.id }, world: 'MAIN', injectImmediately: true,
          func: () => { const { SNlM0e, cfb2h, FdrFJe } = window.WIZ_global_data || {}; return { SNlM0e, cfb2h, FdrFJe }; } })
          .then(([r]) => r.result || {}, () => ({}));
        const r = await run(tab, 'files', [chat.id, account, keys], 40000).catch((e) => ({ files: [], note: `${e.code || 'failed'} ${e.message}`.slice(0, 200) }));
        page.files = r.files;
        page.gone = r.gone;
        (job.files ??= []).push(`${r.files.length} files (${r.note})`); // counts only, for the diagnostic report
      }
      if (chat.id && page.turns.length) await recentReads.put(key, page);
      return page;
    },
  };
}

/** Hands over a picture from the web in a ChatGPT answer. Its address is public, so no login is sent. */
export async function webPicture({ web }, onPart) {
  const { pictureOpen, filePart, fileClose } = globalThis.__acbDownload;
  const { key, parts, type } = await pictureOpen(web);
  try {
    for (let n = 0; n < parts; n++) await onPart(await filePart(key, n));
  } finally { fileClose(key); }
  return type;
}

/**
 * Hands over one Gemini file in parts. Tries directly first, then inside a Gemini tab with the page's own login.
 */
export async function geminiFile(job, file, onPart) {
  const direct = (method, ...args) => globalThis.__acbDownload[method](...args);
  let run = direct;
  let opened;
  try {
    opened = await direct('fileOpen', file);
  } catch (e) {
    if (e.code === 'file_big') throw e;
    const tab = await openTab(job);
    await go(job, tab, withAccount(`${GEMINI.home}app`, file.account));
    run = (method, ...args) => call(job, tab, GEMINI_FILES, method, args, 170000);
    opened = await run('fileOpen', file);
  }
  try {
    for (let n = 0; n < opened.parts; n++) await onPart(await run('filePart', opened.key, n));
  } finally {
    await Promise.resolve(run('fileClose', opened.key)).catch(() => {});
    if (run !== direct) await closeTabs(job);
  }
  return opened.type;
}

/** ChatGPT's and Claude's own sites have a search for the full text of your chats, so no pages need to be opened. */
export const chatgptSource = (job, wantFiles) => directSource(job, CHATGPT, { wantFiles, limits: CHATGPT_LIMITS, pages: CHATGPT_LIST, workers: [1, 2],
  unchecked: 'Archived chats and chats inside projects were not checked.' });
export const claudeSource = (job, wantFiles) => directSource(job, CLAUDE, { wantFiles, limits: CLAUDE_LIMITS, pages: CLAUDE_LIST, workers: [1],
  unchecked: 'Archived chats may be missing.' });

function directSource(job, site, { wantFiles, limits, pages, workers, unchecked }) {
  const runFor = siteTab(job, site);
  const run = (method, ...args) => runFor(30000, method, ...args);
  run.last = runFor.last;
  const each = (items, fn) => share(items, workers, fn);

  return {
    limits,
    each,
    search: (query) => run('search', query),
    recent: () => run('recent'),
    newest: () => runFor(4000, 'recent'),
    library: site === CHATGPT ? (from) => run('library', from) : undefined,
    async oldest(status) {
      const list = await wholeList((from) => run('list', from), pages, status);
      return { chats: list.chats.sort(byAge((c) => c.made ?? c.used)), note: `${unchecked}${partly(list)}` };
    },
    async dated(range, status) {
      const list = await wholeList((from) => run('list', from), pages, status, range.from);
      return { chats: inTime(list, range), note: `${unchecked}${partly(list)}` };
    },
    async read(chat) {
      const page = await run('read', chat.id).catch((e) => { throw e.code === 'http_404' ? new BridgeError('gone', 'This chat was deleted.') : e; });
      if (!wantFiles) return page;
      const all = () => [...page.turns.flatMap((t) => t.files || []), ...page.files || []];
      const missing = () => !all().some((f) => wantFiles === true || isKind(f, wantFiles));
      // Claude can leave files in the chat's own folder without showing them.
      if (page.folder && missing()) page.files = await run('folder', chat.id, all().map((f) => f.path).filter(Boolean)).catch((e) => { if (STOP.has(e.code)) throw e; return []; });
      const types = [...new Set(all().map((f) => f.name.match(/\.(\w{1,8})$/)?.[1].toLowerCase() || 'no type'))].join(' ');
      // For the diagnostic report: how many files and which types, no names.
      (job.files ??= []).push(`${site.name}: ${all().length} files${types && ` [${types}]`} (${page.turns.length} messages${page.steps ? `, ${page.steps}` : ''})`);
      return page;
    },

    /** A small copy of a picture, made inside a tab of that site. */
    filePreview: (file) => runFor(40000, 'filePreview', file),

    /** Downloads one file inside a tab of that site and hands it over in parts. */
    async file(file, onPart) {
      const { key, parts, type } = await runFor(120000, 'fileOpen', file);
      try {
        for (let n = 0; n < parts; n++) await onPart(await run('filePart', key, n));
      } finally {
        await run.last('fileClose', key).catch(() => {});
      }
      return type;
    },
  };
}

/** One small request in the tab you are looking at: can it read your chats there? Opens nothing. */
export async function health(site, tab) {
  const account = Number(tab.url?.match(/\/u\/(\d+)/)?.[1]) || 0;
  const [api, args] = { chatgpt: [CHATGPT, []], claude: [CLAUDE, []], gemini: [GEMINI_API, [account]] }[site];
  await call({ cancelled: false }, { id: tab.id }, api, 'recent', args, 15000);
}
