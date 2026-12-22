// Runs background.js against a fake browser: two Gemini accounts and one ChatGPT account.
import test from 'node:test';
import assert from 'node:assert/strict';
import { passages, toExchanges } from '../lib/find.js';
import { withAccount, isAccountPath, isSearchPath } from '../lib/account.js';

const HOST = 'https://gemini.google.com';
const tabs = new Map();
let nextId = 1;
let current; // address of the tab the script is running in
let connect;
let calls = [];
let chatText = {};
let blocked = false;
let mostTabs = 0;
const accountNow = () => Number(new URL(current).pathname.match(/^\/u\/(\d+)/)?.[1] || 0);
const gem = (id, title) => ({ id, title, url: `${HOST}/app/${id}` });
let geminiSearch = () => [];
let geminiRecent = () => [];

const session = {};
globalThis.chrome = {
  storage: { local: { get: async () => ({}) }, session: { get: async () => ({ ...session }), set: async (o) => { Object.assign(session, o); } } },
  runtime: { onInstalled: { addListener() {} }, onConnect: { addListener: (f) => { connect = f; } }, onMessage: { addListener() {} } },
  tabs: {
    create: async () => { tabs.set(nextId, 'about:blank'); mostTabs = Math.max(mostTabs, tabs.size); return { id: nextId++ }; },
    update: async (id, { url }) => {
      const n = Number(new URL(url).pathname.match(/^\/u\/(\d+)/)?.[1] || 0);
      tabs.set(id, n > 1 ? `${HOST}/app` : url); // Google falls back to the default account
    },
    get: async (id) => { if (!tabs.has(id)) throw new Error('gone'); return { status: 'complete', url: tabs.get(id) }; },
    remove: async (id) => { tabs.delete(id); },
    query: async () => [],
  },
  scripting: {
    executeScript: async ({ target, func, args, injectImmediately }) => {
      assert.ok(injectImmediately, 'must not wait for the whole page to load');
      current = tabs.get(target.tabId);
      return [{ result: func ? await func(...args) : undefined }];
    },
  },
};
globalThis.__acbGemini = {
  ready: () => ({ loggedOut: false }),
  path: () => new URL(current).pathname,
  recent: () => ({ main: geminiRecent(), sidebar: [], rows: [] }),
  search: (q) => { if (blocked) throw Object.assign(new Error('check'), { code: 'blocked' }); calls.push(q); return { status: 'ok', chats: geminiSearch(q, accountNow()), rows: [] }; },
  readChat: () => {
    const id = current.split('/').at(-1);
    calls.push(`read ${id}`);
    const t = chatText[id] || 'nothing here';
    return { url: current, turns: Array.isArray(t) ? t : [{ role: 'You', text: t }] };
  },
  loadOlder: () => { calls.push('older'); return 1; },
  report: () => ({}),
};
await import('../background.js');

const run = (message) => new Promise((resolve) => {
  if (!message.keep) { calls = []; delete session.reads; }
  let onMessage;
  connect({
    name: 'search',
    onDisconnect: { addListener() {} },
    onMessage: { addListener: (f) => { onMessage = f; } },
    postMessage: (m) => { if (m.type !== 'status') resolve(m); },
  });
  onMessage({ source: 'gemini', account: '0', ...message });
});

test('addresses', () => {
  assert.equal(withAccount(`${HOST}/app/abc`, 0), `${HOST}/app/abc`);
  assert.equal(withAccount(`${HOST}/u/1/app/abc`, 2), `${HOST}/u/2/app/abc`);
  assert.equal(isAccountPath('/u/10/search', 1), false);
  assert.equal(isSearchPath('/u/1/search'), true);
  assert.equal(isSearchPath('/u/1/app/abc'), false);
});

test('stops early when a chat clearly matches', async () => {
  geminiSearch = () => [gem('aaaaaaaaaaaa', 'Budget app')];
  chatText = { aaaaaaaaaaaa: 'plan for the budget app' };
  const r = await run({ request: 'budget app' });
  assert.equal(r.type, 'done', r.text);
  assert.equal(r.chats[0].title, 'Budget app');
  assert.deepEqual(calls, ['budget app', 'read aaaaaaaaaaaa']);
});

test('keeps going until it finds a deep match', async () => {
  // The first searches lead to wrong chats. Only a later one reaches the right chat.
  geminiSearch = (q) => (q === 'end credits' ? [gem('dddddddddddd', 'Weekend stuff')] : [gem('cccccccccccc', 'Phone call')]);
  chatText = { cccccccccccc: 'call me', dddddddddddd: 'the glitch made king of karts end the game and show the credits' };
  const r = await run({ request: 'the gltich to end king of karts and show the end credits and finish the game' });
  assert.equal(r.chats[0].title, 'Weekend stuff');
  assert.equal(r.chats[0].strong, true);
});

test('looks inside recent chats when search finds nothing', async () => {
  geminiSearch = () => [];
  geminiRecent = () => [gem('eeeeeeeeeeee', 'Random'), gem('ffffffffffff', 'Other')];
  chatText = { ffffffffffff: 'about the purple kayak' };
  const r = await run({ request: 'purple kayak' });
  assert.deepEqual(r.chats.map((c) => c.title), ['Other']);
  const none = await run({ request: 'zxqv banana' });
  assert.deepEqual(none.chats, []);
});

test('stays light on Gemini and stops when Google asks for a check', async () => {
  geminiSearch = (q) => Array.from({ length: 8 }, (_, i) => gem(`abcdef${q.length}0000${i}`, 'Unrelated'));
  geminiRecent = () => Array.from({ length: 20 }, (_, i) => gem(`fedcba0000${10 + i}`, 'Unrelated'));
  await run({ request: 'purple kayak rental lake summer trip' });
  assert.ok(calls.filter((c) => !c.startsWith('read ') && c !== 'older').length <= 4);
  assert.ok(calls.filter((c) => c.startsWith('read ')).length <= 5);
  assert.equal(mostTabs, 1);
  blocked = true;
  const r = await run({ request: 'purple kayak', account: 'all' });
  blocked = false;
  assert.equal(r.code, 'blocked');
  geminiRecent = () => [];
});

test('many similar chats: compares them, prefers words used together, names the rest', async () => {
  const ids = ['1', '2', '3', '4', '5', '6'].map((n) => `abcabcabca0${n}`);
  geminiSearch = () => ids.map((id, i) => gem(id, `Budget app ${i + 1}`));
  const filler = Array.from({ length: 6 }, () => ({ role: 'You', text: 'something else' }));
  chatText = Object.fromEntries(ids.map((id) => [id, 'budget app ideas']));
  // The first chat has every word, but in unrelated places. The second has them together.
  chatText[ids[0]] = [{ role: 'You', text: 'budget app colours' }, ...filler, { role: 'You', text: 'export my photos' }, ...filler, { role: 'You', text: 'what is csv' }];
  chatText[ids[1]] = 'budget app: how do I export to csv';
  const r = await run({ request: 'budget app export csv' });
  assert.equal(r.chats[0].title, 'Budget app 2');
  assert.ok(r.others.length >= 1);
  assert.ok(calls.filter((c) => c.startsWith('read ')).length <= 5);
});

test('a follow-up question reuses chats that were just read', async () => {
  geminiSearch = () => [gem('aaaaaaaaaaaa', 'Budget app')];
  chatText = { aaaaaaaaaaaa: 'plan for the budget app' };
  await run({ request: 'budget app' });
  await run({ request: 'budget plan', keep: true });
  assert.equal(calls.filter((c) => c.startsWith('read ')).length, 1);
});

test('two Gemini searches wait for each other', async () => {
  mostTabs = 0;
  const [a, b] = await Promise.all([run({ request: 'budget app' }), run({ request: 'budget app' })]);
  assert.equal(a.type + b.type, 'donedone');
  assert.equal(mostTabs, 1);
});

test('keeps the follow-up answer and leaves out this extension’s own searches', () => {
  const long = 'gpt-oss-20b settings explained. '.repeat(200);
  const turns = [
    { role: 'You', text: 'find my gpt oss 20b settings' }, { role: 'Gemini', text: '[[chatgpt: gpt oss 20b settings]]' },
    { role: 'You', text: 'Results from my ChatGPT chats for “x”' }, { role: 'Gemini', text: 'old copied answer' },
    { role: 'You', text: 'how to run gpt-oss-20b' }, { role: 'Gemini', text: long },
    { role: 'You', text: 'just list what to put, no yap' }, { role: 'Gemini', text: 'Context Length: 4096' },
  ];
  const text = passages(toExchanges(turns), ['gpt', 'oss', '20b', 'settings'], 3000);
  assert.ok(text.length <= 3000);
  assert.match(text, /Context Length: 4096/);
  assert.doesNotMatch(text, /old copied answer|\[\[chatgpt/);
});

test('second account, all accounts, missing account', async () => {
  geminiSearch = (_, n) => [n ? gem('bbbbbbbbbbbb', 'Budget app two') : gem('aaaaaaaaaaaa', 'Budget app')];
  chatText = {};
  const second = await run({ request: 'budget app', account: '1' });
  assert.deepEqual(second.chats.map((c) => c.url), [`${HOST}/u/1/app/bbbbbbbbbbbb`]);
  const all = await run({ request: 'budget app', account: 'all' });
  assert.equal(all.chats.length, 2);
  const missing = await run({ request: 'budget app', account: '3' });
  assert.equal(missing.code, 'no_account');
});

test('Gemini searching ChatGPT', async () => {
  const json = (body, status = 200) => ({ ok: status === 200, status, json: async () => body });
  const say = (role, text, extra = {}) => ({ author: { role }, content: { parts: [text] }, ...extra });
  const sent = [];
  let loggedIn = true;
  globalThis.fetch = async (path, options) => {
    sent.push([path, options.headers?.Authorization]);
    if (path === '/api/auth/session') return json(loggedIn ? { accessToken: 'secret-token', account: { id: 'acc' } } : {});
    if (path.startsWith('/backend-api/conversations/search')) return json({ items: [{ conversation_id: 'c1', title: 'Trip ideas', snippet: 'purple kayak' }] });
    if (path.startsWith('/backend-api/conversation/c1')) {
      return json({ current_node: 'd', mapping: {
        a: { message: say('system', 'hidden') },
        b: { parent: 'a', message: say('user', 'where can I rent a purple kayak') },
        x: { parent: 'a', message: say('user', 'an edited version you left behind') },
        t: { parent: 'b', message: say('assistant', 'tool call', { recipient: 'web' }) },
        c: { parent: 't', message: say('assistant', 'At the lake.') },
        d: { parent: 'c', message: say('user', 'Results from my Gemini chats for “kayak” old paste') },
      } });
    }
    return json({}, 404);
  };
  await import('../sites/chatgpt-api.js');
  const r = await run({ source: 'chatgpt', request: 'purple kayak' });
  assert.equal(r.type, 'done', r.text);
  assert.equal(r.chats[0].url, 'https://chatgpt.com/c/c1');
  assert.equal(r.chats[0].excerpt, 'You: where can I rent a purple kayak\n\nChatGPT: At the lake.');
  assert.ok(sent.every(([path]) => path.startsWith('/')), 'requests go only to chatgpt.com');
  assert.ok(!JSON.stringify(r).includes('secret-token'));
});

test('ChatGPT: one failed request does not end the search', async () => {
  const works = globalThis.fetch;
  let first = true;
  globalThis.fetch = async (path, options) => {
    if (first && path.includes('/conversations/search')) { first = false; return { ok: false, status: 500 }; }
    return works(path, options);
  };
  const r = await run({ source: 'chatgpt', request: 'purple kayak rent' });
  assert.equal(r.type, 'done', r.text);
  assert.equal(r.chats[0].title, 'Trip ideas');
});

test('chats that open but cannot be read give an error, not "nothing found"', async () => {
  geminiSearch = () => [gem('aaaaaaaaaaa1', 'Budget app'), gem('aaaaaaaaaaa2', 'Budget app two'), gem('aaaaaaaaaaa3', 'Budget app three')];
  chatText = { aaaaaaaaaaa1: [], aaaaaaaaaaa2: [], aaaaaaaaaaa3: [] };
  const bad = await run({ request: 'budget app' });
  assert.equal(bad.type, 'error');
  assert.equal(bad.code, 'unreadable');
  chatText.aaaaaaaaaaa2 = 'budget app: a builder';
  const good = await run({ request: 'budget app' });
  assert.equal(good.type, 'done');
  assert.ok(good.chats[0].excerpt.includes('a builder'));
});

test('every tab that was opened is closed', async () => {
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(tabs.size, 0);
});
