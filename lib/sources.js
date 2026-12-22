// The places that can be searched. Both give lib/find.js the same four functions.
import { BridgeError, openTab, closeTabs, go, call, share, sleep } from './tabs.js';
import { withAccount, isAccountPath, isSearchPath } from './account.js';

// Gemini is driven through its pages, so keep this light: one tab and only a few page loads per question.
// Raising these makes Google more likely to ask you to prove you are human.
const GEMINI_LIMITS = { batch: 1, searches: 4, reads: 5 };
const CHATGPT_LIMITS = { batch: 2, searches: 8, reads: 10 };

const GEMINI = { name: 'Gemini', home: 'https://gemini.google.com/', file: 'sites/gemini.js', global: '__acbGemini' };
const CHATGPT = { name: 'ChatGPT', home: 'https://chatgpt.com/', file: 'sites/chatgpt-api.js', global: '__acbChatGPT' };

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

/** Gemini has no search we can call directly, so this drives its search page in background tabs. */
export function geminiSource(job, account) {
  const run = (tab, method, args, wait) => call(job, tab, GEMINI, method, args, wait);
  let tab = null;
  let fresh = false; // "latest" must never show an old copy

  async function each(items, fn) {
    tab ??= await openTab(job);
    await share(items, [tab], fn);
  }

  async function openSearch(tab) {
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

  async function search(query, tab) {
    if (!tab.ready) await openSearch(tab);
    const r = await run(tab, 'search', [query, 7000]);
    if (r.status !== 'ok') {
      job.page = await run(tab, 'report'); // structure only, for the diagnostic report
      return null;
    }
    // Rows without a chat id are found again by repeating the search and clicking the title.
    return r.chats.length ? r.chats : r.rows.map((title) => ({ title, query }));
  }

  return {
    limits: GEMINI_LIMITS,
    each,
    search,

    async recent() {
      fresh = true;
      let list = [];
      await each(['recent'], async (_, tab) => {
        await openSearch(tab);
        const r = await run(tab, 'recent');
        const all = new Map([...r.main, ...r.sidebar].map((c) => [c.id, c]));
        list = all.size ? [...all.values()] : r.rows.map((title) => ({ title, query: '' }));
      });
      return list;
    },

    async read(chat, enough, tab) {
      const key = `${account}:${chat.id}`;
      const kept = chat.id && !fresh && await recentReads.get(key);
      if (kept && enough(kept.turns)) return kept;
      if (chat.url) {
        tab.ready = false;
        await go(job, tab, withAccount(chat.url, account));
      } else {
        await openSearch(tab);
        if (chat.query) await search(chat.query, tab);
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
      if (chat.id && page.turns.length) await recentReads.put(key, page);
      return page;
    },
  };
}

/** ChatGPT's own site has a search for the full text of your chats, so no pages need to be opened. */
export function chatgptSource(job) {
  let ready = null;

  async function getTab() {
    // An open ChatGPT tab can be used as it is; nothing in it changes.
    const open = (await chrome.tabs.query({ url: `${CHATGPT.home}*` })).find((t) => t.status === 'complete' && !t.discarded);
    if (open) return { id: open.id };
    const tab = await openTab(job);
    await go(job, tab, CHATGPT.home);
    return tab;
  }

  async function run(method, ...args) {
    const using = ready ??= getTab();
    try {
      return await call(job, await using, CHATGPT, method, args, 30000);
    } catch (e) {
      if (e.code !== 'tab_closed') throw e;
      if (ready === using) ready = getTab(); // you closed that tab, so carry on in another one
      return call(job, await ready, CHATGPT, method, args, 30000);
    }
  }

  const each = (items, fn) => share(items, [1, 2], fn);

  return {
    limits: CHATGPT_LIMITS,
    each,
    search: (query) => run('search', query),
    recent: () => run('recent'),
    read: (chat) => run('read', chat.id),
  };
}

export { closeTabs };
