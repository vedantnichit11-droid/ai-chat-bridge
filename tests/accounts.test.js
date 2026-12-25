// Runs background.js against a fake browser: two Gemini accounts and one ChatGPT account.
import test from 'node:test';
import assert from 'node:assert/strict';
import { pick, toExchanges, filesIn } from '../lib/find.js';
import { webPicture } from '../lib/sources.js';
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
let brokenPages = 0; // so many times a page shows an error instead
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
    reload: async (id) => { calls.push(`reload ${id}`); brokenPages--; },
    get: async (id) => { if (!tabs.has(id)) throw new Error('gone'); return { status: 'complete', url: tabs.get(id) }; },
    remove: async (id) => { tabs.delete(id); },
    query: async () => [],
  },
  scripting: {
    executeScript: async ({ target, func, args, injectImmediately }) => {
      assert.ok(injectImmediately, 'must not wait for the whole page to load');
      current = tabs.get(target.tabId);
      if (brokenPages > 0) throw new Error('Frame with ID 0 is showing error page');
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
  files: () => ({ files: [], gone: [], note: '' }),
};
// Most tests here are about reading the pages, so the direct way fails unless a test sets it.
let direct = null;
const viaApi = (name) => async (...args) => {
  if (!direct?.[name]) throw Object.assign(new Error('changed'), { code: 'direct_failed' });
  return direct[name](...args);
};
globalThis.__acbGeminiApi = { search: viaApi('search'), recent: viaApi('recent'), list: viaApi('list'), read: viaApi('read'), layout: () => [] };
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
  onMessage({ asks: [{ source: message.source || 'gemini', request: message.request }], account: '0', ...message });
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
  const text = pick(toExchanges(turns), ['gpt', 'oss', '20b', 'settings'], 3000).text;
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

test('ChatGPT code in <CodeBlock> tags is a normal code block', async () => {
  const old = globalThis.fetch;
  const page = '<!DOCTYPE html>\n<html>\n<h1>Apples</h1>\n</html>';
  const marks = '```';
  const answers = [`Here it is:\n\n<CodeBlock language="html" editable>\n${page}\n</CodeBlock>\n\nOpen it.`, `${marks}jsx\n<CodeBlock language="html">\nx\n</CodeBlock>\n${marks}`, `<CodeBlock language="html">\n${page.slice(0, 30)}`];
  let n = 0;
  globalThis.fetch = async (url) => ({ ok: true, status: 200, json: async () => (String(url).includes('session') ? { accessToken: 't' }
    : { current_node: 'b', mapping: { a: { parent: null, message: { id: 'a', author: { role: 'user' }, content: { parts: ['what does <CodeBlock language="css">x</CodeBlock> do'] } } }, b: { parent: 'a', message: { id: 'b', author: { role: 'assistant' }, content: { parts: [answers[n]] } } } } }) });
  try {
    const texts = [];
    for (; n < answers.length; n++) texts.push((await globalThis.__acbChatGPT.read(`cb${n}`)).turns.map((t) => t.text));
    assert.equal(texts[0][1], `Here it is:\n\n${marks}html\n${page}\n${marks}\n\nOpen it.`);
    assert.equal(texts[1][1], answers[1], 'code that is about such a tag stays as it is');
    assert.equal(texts[2][1], `${marks}html\n${page.slice(0, 30).trim()}`, 'it broke off');
  } finally { globalThis.fetch = old; }
});

test('ChatGPT files: uploads, made pictures and code tool files are found', async () => {
  const old = globalThis.fetch;
  const asked = [];
  const msg = (id, parent, role, parts, metadata = {}) => [id, { parent, message: { id, author: { role }, content: { parts }, metadata } }];
  globalThis.fetch = async (url, init) => {
    asked.push([String(url), init?.headers]);
    const reply = (body) => ({ ok: true, status: 200, json: async () => body });
    if (String(url) === '/api/auth/session') return reply({ accessToken: 't' });
    if (String(url).includes('/files/download/file_up1')) return reply({ download_url: 'https://files.example/x?sig=1' });
    if (String(url).startsWith('https://files.example/')) return new Response(new Blob(['abc'], { type: 'image/png' }));
    if (String(url).startsWith('/backend-api/conversation/c9')) return reply({ current_node: 'd', mapping: Object.fromEntries([
      msg('a', null, 'user', [{ content_type: 'image_asset_pointer', asset_pointer: 'sediment://file_up1' }, 'this is from doomsday'], { attachments: [{ id: 'file_up1', name: 'doom.png', size: 3 }] }),
      msg('b', 'a', 'tool', [{ content_type: 'image_asset_pointer', asset_pointer: 'file-service://file-made2' }]),
      msg('c', 'b', 'user', ['make a zip']),
      msg('d', 'c', 'assistant', ['[Download](sandbox:/mnt/data/my%20app.zip)'])]) });
    return { ok: false, status: 404 };
  };
  try {
    const { turns } = await globalThis.__acbChatGPT.read('c9');
    const files = filesIn(turns, ['doomsday']);
    assert.deepEqual(files.map((f) => f.name), ['doom.png', 'picture', 'my app.zip'], 'files next to the matching words come first');
    assert.match(turns[0].text, /this is from doomsday\n\[file: doom.png\]/);
    assert.equal((await globalThis.__acbChatGPT.fileOpen(files[0])).type, 'image/png');
    assert.equal(asked.find(([u]) => u.startsWith('https://files.example/'))[1], undefined, 'the login token never leaves chatgpt.com');
    await assert.rejects(globalThis.__acbChatGPT.fileOpen(files[1]), { code: 'file_gone' });
  } finally { globalThis.fetch = old; }
});

test('ChatGPT: a file that an answer quotes from, and your library', async () => {
  const old = globalThis.fetch;
  const asked = [];
  const pdf = { type: 'file', id: 'file_acm00000001', name: 'ACM Assignment 1.pdf', source: 'my_files' };
  const say = (id, parent, text, metadata) => [id, { parent, message: { id, author: { role: 'assistant' }, metadata, content: { parts: [text] } } }];
  globalThis.fetch = async (url) => {
    asked.push(String(url));
    const reply = (body) => ({ ok: true, status: 200, json: async () => body });
    if (String(url) === '/api/auth/session') return reply({ accessToken: 't' });
    if (String(url).startsWith('/backend-api/files/library/nodes')) return reply({ items: [{ kind: 'file', file_id: pdf.id, name: pdf.name, file_size_bytes: 5, origination_thread_id: 'c3' }, { kind: 'directory', id: 'libdir_1', name: 'Images' }, null], cursor: 'n 2' });
    if (String(url) === `/backend-api/files/${pdf.id}/download`) return reply({ download_url: 'https://files.example/a' });
    if (String(url).startsWith('https://files.example/')) return new Response(new Blob(['abc'], { type: 'application/pdf' }));
    if (String(url).startsWith('/backend-api/conversation/c5') && !String(url).includes('attachment')) return reply({ current_node: 'b', mapping: Object.fromEntries([
      say('a', null, 'It explicitly includes integration. <FileCite ref="turn2file2"/>', { content_references: [pdf, { type: 'webpage', id: 'x', title: 'site.com' }] }),
      say('b', 'a', 'Again.', { content_references_by_file: { x: [pdf] } })]) });
    return { ok: false, status: 404 };
  };
  try {
    const { turns } = await globalThis.__acbChatGPT.read('c5');
    assert.deepEqual(turns.map((t) => [t.text, (t.files || []).map((f) => f.name)]), [['It explicitly includes integration.', [pdf.name]], ['Again.', []]]);
    assert.equal((await globalThis.__acbChatGPT.fileOpen(turns[0].files[0])).type, 'application/pdf');
    const page = await globalThis.__acbChatGPT.library();
    assert.deepEqual(page, { files: [{ id: pdf.id, name: pdf.name, size: 5, chat: 'c3' }], next: 'n 2' });
    await globalThis.__acbChatGPT.library(page.next);
    assert.equal(asked.at(-1), '/backend-api/files/library/nodes?cursor=n%202');
    asked.length = 0;
    await globalThis.__acbChatGPT.fileOpen({ id: pdf.id, chat: '' });
    assert.ok(!asked.some((u) => /conversation/.test(u)), 'a file without a chat');
  } finally { globalThis.fetch = old; }
});

test('ChatGPT: pictures from the web in an answer', async () => {
  const old = globalThis.fetch;
  const at = (id, purpose) => `https://images.openai.com/static/${id}?purpose=${purpose}`;
  const say = (id, parent, text, metadata) => [id, { parent, message: { id, author: { role: 'assistant' }, metadata, content: { parts: [text] } } }];
  const shared = '🧬 Cells <AsyncImage query="plant cell: diagram" aspectRatio="5:4"/> end <Cite refs={["turn1search0"]}/>\n`<AsyncImage query="code"/>`';
  const from = [...shared.slice(0, shared.indexOf('<'))].length; // counted in whole characters, so the emoji is one
  const fetched = [];
  globalThis.fetch = async (url, init) => {
    if (String(url).startsWith('https://')) {
      fetched.push([String(url), init.credentials]);
      return String(url).includes('gone') ? { ok: false, status: 404 } : new Response(new Blob(['abc'], { type: 'image/webp' }));
    }
    return { ok: true, status: 200, json: async () => (String(url) === '/api/auth/session' ? { accessToken: 't' } : { current_node: 'c', mapping: Object.fromEntries([
      say('a', null, shared, { genui_components: [{ type: 'cite', safe_urls: [{ url: at('no', 'inline') }] }, { type: 'async_image', start_index: from, end_index: from + '<AsyncImage query="plant cell: diagram" aspectRatio="5:4"/>'.length,
        safe_urls: [{ url: 'https://site.example/page' }, { url: at('small', 'inline') }, { url: at('big', 'fullsize') }] }] }),
      say('b', 'a', 'One <AsyncImage query="heart"/> two <AsyncImageGroup queries={["lungs"]}/>', { model_dil_v2: { appData: { opGenui: { componentResults: {
        x: { state: { images: [{ content_url: at('heart', 'x') }, { content_url: at('heart2', 'x') }] } }, y: { state: { images: [{ content_url: at('l1', 'x') }, { thumbnail_url: at('l2', 'x') }, { content_url: 'https://evil.example/x.png' }] } } } } } } }),
      say('c', 'b', 'Old \ue200image_group\ue201', { content_references: [{ matched_text: '\ue200image_group\ue201', images: [{ image_result: { title: 'A kidney', content_url: at('gone', 'x') } }] }, { type: 'webpage' }] })]) }) };
  };
  try {
    const { turns } = await globalThis.__acbChatGPT.read('c7');
    assert.deepEqual(turns.map((t) => t.text), ['🧬 Cells [picture: plant cell diagram] end \n`<AsyncImage query="code"/>`', 'One [picture: heart] two [pictures]', 'Old [pictures: A kidney]']);
    assert.deepEqual(turns.map((t) => (t.files || []).map((f) => [f.name, f.web])), [[['picture of plant cell diagram', at('big', 'fullsize')]],
      [['picture of heart', at('heart', 'x')], ['picture', at('l1', 'x')], ['picture', at('l2', 'x')]], [['picture of A kidney', at('gone', 'x')]]]);
    globalThis.FileReader = class { // Node has none
      async readAsDataURL(blob) { this.result = `data:;base64,${Buffer.from(await blob.arrayBuffer()).toString('base64')}`; this.onload(); }
    };
    const parts = [];
    assert.equal(await webPicture(turns[0].files[0], async (p) => { parts.push(p); }), 'image/webp');
    assert.equal(atob(parts.join('')), 'abc');
    await assert.rejects(webPicture(turns[2].files[0], async () => {}), { code: 'file_failed' });
    await assert.rejects(webPicture({ web: 'https://evil.example/x.png' }, async () => {}), { code: 'file_failed' });
    assert.equal(turns[0].files[0].thumb, at('small', 'inline'), 'the preview uses the small one');
    assert.deepEqual(fetched, [[at('big', 'fullsize'), 'omit'], [at('gone', 'x'), 'omit']], 'only from the picture server, and without your login');
  } finally { globalThis.fetch = old; delete globalThis.FileReader; }
});

test('ChatGPT: a long text written in canvas is part of the chat', async () => {
  const old = globalThis.fetch;
  const tool = (id, parent, recipient, content) => [id, { parent, message: { id, recipient, author: { role: 'assistant' }, metadata: {}, content } }];
  const code = (value) => ({ content_type: 'code', language: 'json', text: JSON.stringify(value) });
  globalThis.fetch = async (url) => ({ ok: true, status: 200, json: async () => (String(url) === '/api/auth/session' ? { accessToken: 't' } : { current_node: 'e', mapping: Object.fromEntries([
    tool('a', null, 'canmore.create_textdoc', code({ name: 'dragon_story', type: 'document', content: 'Once upon a time' })),
    tool('b', 'a', 'canmore.update_textdoc', code({ updates: [{ pattern: '.*', multiple: false, replacement: 'A better start' }] })),
    tool('c', 'b', 'canmore.comment_textdoc', code({ comments: [] })),
    tool('d', 'c', 'canmore.create_textdoc', { content_type: 'code', text: '{"name": "broken' }),
    tool('e', 'd', 'web', code({ content: 'a search' }))]) }) });
  try {
    const { turns } = await globalThis.__acbChatGPT.read('c8');
    assert.deepEqual(turns.map((t) => t.text), ['[canvas: dragon_story]\nOnce upon a time', '[changed in canvas]\nA better start']);
  } finally { globalThis.fetch = old; }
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

test('the latest chat is one where this extension was used: still shown', async () => {
  geminiRecent = () => [gem('bbbbbbbbbbb1', 'Doomsday image'), gem('bbbbbbbbbbb2', ''), gem('bbbbbbbbbbb3', 'Older chat')];
  chatText = {
    bbbbbbbbbbb1: [{ role: 'You', text: 'get the doomsday image from chatgpt' }, { role: 'Gemini', text: '[[chatgpt: doomsday image]]' },
      { role: 'You', text: 'Results from my ChatGPT chats for “doomsday image”\nlong old text' }, { role: 'Gemini', text: 'Here is the link to it.' }],
    bbbbbbbbbbb2: [],
    bbbbbbbbbbb3: 'an older question',
  };
  const r = await run({ request: 'latest' });
  assert.equal(r.chats[0].title, 'Doomsday image');
  assert.match(r.chats[0].excerpt, /get the doomsday image[^]*Here is the link to it/);
  assert.doesNotMatch(r.chats[0].excerpt, /long old text|\[\[/);
  assert.equal(r.chats.length, 2);
  assert.equal(r.others.length, 1, 'a newer chat that could not be read is mentioned');
});

test('asks Gemini directly, without opening any chat', async () => {
  const file = { from: 'gemini', name: 'Budget.pdf', url: 'https://contribution.usercontent.google.com/download' };
  const asked = [];
  direct = {
    search: async (q, account) => { asked.push(`search ${account}`); return [gem('aaaaaaaaaaaa', 'Money')]; },
    read: async (id, account, next) => {
      asked.push(`read ${next}`);
      return next ? { url: 'u', turns: [{ role: 'You', text: 'budget app plan', files: [file] }], next: null } : { url: 'u', turns: [{ role: 'You', text: 'thanks' }], next: 'older' };
    },
  };
  try {
    const r = await run({ request: 'budget app', account: '1', files: true });
    assert.deepEqual(asked, ['search 1', 'read undefined', 'read older'], 'older messages only when needed');
    assert.deepEqual(calls, [], 'no page was used');
    assert.equal(r.chats[0].files[0].name, 'Budget.pdf');
    assert.equal(r.report.route, 'direct');
    direct.read = null; // Google changed something halfway
    chatText = { aaaaaaaaaaaa: 'budget app plan' };
    const later = await run({ request: 'budget app' });
    assert.equal(later.chats[0].title, 'Money');
    assert.match(later.report.route, /^pages, because: changed/);
    direct.search = async () => { throw Object.assign(new Error('slow down'), { code: 'rate_limit' }); };
    const limited = await run({ request: 'budget app' });
    assert.equal(limited.code, 'rate_limit');
    assert.deepEqual(calls, [], 'a limit is respected, not worked around');
  } finally { direct = null; }
});

const glitch = { id: 'aaaaaaaaaaaa', title: 'Call of Duty Instant Win Glitch' };
const book = { id: 'bbbbbbbbbbbb', title: 'Minimalist Test Output' };
const twoTopics = (asked) => ({
  recent: async () => [],
  // Like Gemini: a search with words from both topics finds only one of them.
  search: async (q) => { asked.push(q); return /glitch|screen|end/.test(q) ? [gem(glitch.id, glitch.title)] : /c\+\+|pdf/.test(q) ? [gem(book.id, book.title)] : []; },
  read: async (id) => ({ url: `${HOST}/app/${id}`, next: null, turns: id === glitch.id
    ? [{ role: 'You', text: 'is there a glitch that shows the end credits screen' }]
    : [{ role: 'You', text: 'what is this in 1 line\n[file: Scott_Meyers_Effective_Modern_C++.pdf]', files: [{ name: 'Scott_Meyers_Effective_Modern_C++.pdf' }] }, { role: 'Gemini', text: 'A guide.' }] }),
});

test('two things squashed into one search: both are found', async () => {
  const asked = [];
  direct = twoTopics(asked);
  try {
    const r = await run({ request: 'C++ PDF COD end screen glitch', files: true });
    assert.deepEqual(r.chats.map((c) => c.title), [glitch.title, book.title]);
    assert.equal(r.chats[1].strong, true, 'the name of the file counts');
    assert.equal(r.chats[1].files.length, 1);
    assert.equal(r.chats[1].topic, 'c++ pdf');
    assert.ok(asked.length <= 6, 'still only a few requests');
  } finally { direct = null; }
});

test('two searches in one reply: both run, and a missing one is named', async () => {
  direct = twoTopics([]);
  try {
    const r = await run({ request: 'C++ PDF | end screen glitch | purple kayak' });
    assert.deepEqual(r.chats.map((c) => c.topic), ['C++ PDF', 'end screen glitch']);
    assert.deepEqual(r.missing, ['purple kayak']);
    const one = await run({ request: 'end screen glitch' });
    assert.equal(one.chats.length, 1);
    assert.equal(one.chats[0].topic, undefined);
  } finally { direct = null; }
});

/** A Gemini account where some chats were deleted, but the search still finds them. */
function withDeleted({ found, turns, all = Object.keys(turns), complete = true }) {
  const asked = [];
  return { asked,
    search: async () => found,
    recent: async () => all.map((id) => gem(id, found.find((c) => c.id === id)?.title || 'Other')),
    list: async () => { asked.push('list'); return { chats: all.map((id) => gem(id, '')), next: complete ? null : 'more' }; },
    read: async (id) => {
      asked.push(id);
      if (!turns[id]) throw Object.assign(new Error('deleted'), { code: 'gone' });
      return { url: `${HOST}/app/${id}`, next: null, turns: turns[id] };
    } };
}
const [REAL, GONE1, GONE2, GONE3, SPIDER] = ['6b2490b8e69f', '9e5093b7c0b7', '2aeb7f61fb3b', '546dac31c6f3', 'aa76520f5785'];
const spiderTurns = [{ role: 'You', text: 'do you where this is from?\n[file: picture]', files: [{ name: 'picture.png', url: 'https://lh3.googleusercontent.com/x', picture: true }] },
  { role: 'Gemini', text: 'Recent Reddit posts discuss it alongside Avengers: Doomsday / Secret Wars speculation.' }];

test('deleted chats that Gemini still finds do not hide the right one', async () => {
  const snippet = 'discuss it alongside Avengers: Doomsday / Secret Wars';
  for (const withSnippet of [true, false]) {
    direct = withDeleted({
      found: [{ ...gem(REAL, 'Doomsday Photo Retrieval'), snippet: 'that one old doomsday photo' }, gem(GONE1, 'Doomsday Movie Leak'), gem(GONE2, 'Doomsday Image Retrieval'),
        gem(GONE3, 'Doomsday Image Retrieval'), { ...gem(SPIDER, 'Spider-Man Image Origin'), snippet: withSnippet ? snippet : '' }],
      turns: { [REAL]: [{ role: 'You', text: 'yo gemini can you get me that one old doomsday photo from chatgpt' }, { role: 'Gemini', text: '[[chatgpt: doomsday photo]]' }], [SPIDER]: spiderTurns },
    });
    mostTabs = 0;
    try {
      const r = await run({ request: 'the doomsday image', files: true });
      assert.equal(r.type, 'done', r.text);
      const spider = r.chats.find((c) => c.title === 'Spider-Man Image Origin');
      assert.ok(spider?.strong, JSON.stringify(r.chats.map((c) => c.title)));
      assert.equal(spider.files[0].name, 'picture.png');
      assert.ok(r.others.every((c) => c.title === 'Doomsday Photo Retrieval'), 'deleted chats are not offered');
      assert.ok(direct.asked.length <= 5, `no more requests than before: ${direct.asked}`);
      assert.ok(mostTabs <= 1, 'does not start opening pages');
      if (withSnippet) assert.deepEqual(direct.asked.slice(0, 2), [REAL, SPIDER], 'chats with the words inside go first');
    } finally { direct = null; }
  }
});

test('all accounts, however many: one tab is enough, and one that fails does not slow down the rest', async () => {
  const slow = [];
  direct = {
    search: async (q, n) => {
      if (n > 7) throw Object.assign(new Error('not signed in'), { code: 'no_account' });
      if (n === 1) { slow.push(n); throw Object.assign(new Error('odd reply'), { code: 'direct_failed' }); }
      return [gem(`eeeeeeeeee1${n}`, `Kayak ${n}`)];
    },
    recent: async () => [], list: async () => ({ chats: [], next: null }),
    read: async (id) => ({ url: `${HOST}/app/${id}`, next: null, turns: [{ role: 'You', text: 'the purple kayak' }] }),
  };
  geminiSearch = () => [];
  const first = nextId;
  try {
    const r = await run({ request: 'purple kayak', account: 'all' });
    assert.equal(r.type, 'done', r.text);
    assert.equal(r.chats.length + r.others.length >= 7, true, JSON.stringify([r.chats.length, r.others.length, r.failed]));
    assert.deepEqual(slow, [1], 'the last accounts are searched too, the fast way');
    assert.ok(nextId - first <= 3, `${nextId - first} tabs were opened for eight accounts`);
  } finally { direct = null; }
});

test('all accounts: those that never used Gemini are skipped without a word', async () => {
  const asked = [];
  direct = {
    search: async (q, n) => { asked.push(n); if (n > 7) throw Object.assign(new Error('not signed in'), { code: 'no_account' }); return n === 7 ? [gem('eeeeeeeeee17', 'Kayak')] : []; },
    recent: async (n) => { if (n === 3) throw Object.assign(new Error('never used'), { code: 'no_gemini' }); return []; },
    read: async (id) => ({ url: `${HOST}/app/${id}`, next: null, turns: [{ role: 'You', text: 'the purple kayak' }] }),
  };
  const first = nextId;
  try {
    const r = await run({ request: 'purple kayak', account: 'all' });
    assert.deepEqual([r.chats.map((c) => c.title), r.failed], [['Kayak'], []], r.text);
    assert.ok(asked.includes(4) && asked.includes(7));
    assert.equal(nextId - first, 1, 'one tab for all of them');
  } finally { direct = null; }
});

test('a tab that shows an error page is loaded again', async () => {
  direct = withDeleted({ found: [gem(REAL, 'Kayak')], turns: { [REAL]: [{ role: 'You', text: 'the purple kayak' }] } });
  brokenPages = 1;
  try {
    const r = await run({ request: 'purple kayak' });
    assert.equal(r.chats?.[0].title, 'Kayak', r.text);
    assert.equal(calls.filter((c) => c.startsWith('reload')).length, 1);
    brokenPages = 99;
    const began = Date.now();
    const bad = await run({ request: 'purple kayak' });
    assert.equal(bad.code, 'no_page');
    assert.match(bad.text, /internet connection/);
    assert.ok(Date.now() - began < 10000, 'does not wait in front of it');
  } finally { direct = null; brokenPages = 0; }
});

test('many deleted chats: never more requests than allowed', async () => {
  for (const n of [4, 5, 6, 9]) {
    const ids = Array.from({ length: n }, (_, i) => `dddddddddd${10 + i}`);
    direct = withDeleted({ found: ids.map((id) => gem(id, 'Doomsday movie')), turns: { [REAL]: [{ role: 'You', text: 'hello' }] }, complete: false });
    try {
      const r = await run({ request: 'doomsday' });
      assert.equal(r.type, 'done', r.text);
      assert.ok(direct.asked.length <= 5, `${n}: ${direct.asked.length}`);
    } finally { direct = null; }
  }
});

test('if only deleted chats fit, it says so', async () => {
  for (const complete of [true, false]) {
    direct = withDeleted({ found: [gem(GONE1, 'Doomsday Movie Leak'), gem(GONE2, 'Doomsday Image Retrieval')], turns: { [REAL]: [{ role: 'You', text: 'hello' }] }, complete });
    try {
      const r = await run({ request: 'doomsday' });
      assert.equal(r.type, 'done', r.text);
      assert.deepEqual([r.chats.length, r.others.length], [0, 0]);
      assert.match(r.notes.join(' '), /they were deleted/);
      assert.ok(direct.asked.length <= 5, String(direct.asked));
    } finally { direct = null; }
  }
});

test('a chat that is still in your list is not called deleted: its page is tried', async () => {
  direct = withDeleted({ found: [gem(GONE1, 'Doomsday Movie Leak')], turns: {}, all: [GONE1] });
  geminiSearch = () => [gem(GONE1, 'Doomsday Movie Leak')];
  chatText = { [GONE1]: 'where is the doomsday movie leak from' };
  try {
    const r = await run({ request: 'doomsday' });
    assert.equal(r.chats[0]?.title, 'Doomsday Movie Leak', r.text);
    assert.ok(calls.includes(`read ${GONE1}`));
  } finally { direct = null; }
});

test('every tab that was opened is closed', async () => {
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(tabs.size, 0);
});
