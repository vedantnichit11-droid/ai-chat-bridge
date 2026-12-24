// Runs sites/claude-api.js against made-up replies in the form claude.ai uses, then whole searches with background.js.
// It checks our logic. It does not prove that the real Claude still answers like this.
import test from 'node:test';
import assert from 'node:assert/strict';

let replies; // (path, init) => value, or { status, body }
let asked = [];
globalThis.document = { cookie: 'x=1; lastActiveOrg=org-mine; y=2' };
globalThis.FileReader = class {
  readAsDataURL(blob) { blob.arrayBuffer().then((b) => { this.result = `data:;base64,${Buffer.from(b).toString('base64')}`; this.onload(); }); }
};
globalThis.fetch = async (path, init = {}) => {
  asked.push([path, init.method || 'GET', init.body]);
  const r = path === '/api/organizations' && !replies.organizations ? [{ uuid: 'org-api', capabilities: ['api'] }, { uuid: 'org-work', capabilities: ['chat'] }, { uuid: 'org-mine', capabilities: ['chat', 'claude_pro'] }] : replies(path, init);
  if (r === undefined) return new Response('{"error":"not found"}', { status: 404 });
  if (r?.status) return new Response(r.body ?? '{}', { status: r.status });
  return new Response(typeof r === 'string' ? r : JSON.stringify(r), { headers: { 'content-type': 'application/octet-stream' } });
};
await import('../sites/files.js');
await import('../sites/claude-api.js');
const api = globalThis.__acbClaude;
const textOf = async (file) => {
  const { key, parts, type } = await api.fileOpen(file);
  let out = '';
  for (let n = 0; n < parts; n++) out += Buffer.from(await api.filePart(key, n), 'base64');
  api.fileClose(key);
  return [out, type];
};
const text = (t) => ({ type: 'text', text: t });
const use = (name, input, id = `${name}-${Math.random()}`) => ({ type: 'tool_use', id, name, input });
let made = 0;
const chatOf = (...messages) => {
  const list = messages.map((m, i) => ({ uuid: `m${i}`, parent_message_uuid: i ? `m${i - 1}` : 'root', sender: i % 2 ? 'assistant' : 'human', ...m }));
  return { uuid: `c${++made}`, name: 'Portfolio', created_at: '2026-03-01T10:00:00Z', updated_at: '2026-04-01T10:00:00Z', current_leaf_message_uuid: list.at(-1).uuid, chat_messages: list };
};
const read = async (chat) => { replies = (path) => (path.includes('/chat_conversations/') ? chat : undefined); return api.read(chat.uuid); };

test('search: the workspace you have open, the new search first, and the old one if that is gone', async () => {
  replies = (path) => (path.endsWith('/conversation/search/v2') ? { data: [{ conversation: { uuid: 'c1', name: 'Budget app', created_at: '2026-01-01T00:00:00Z', updated_at: '2026-02-01T00:00:00Z' }, matched_snippet: { text: 'the budget' } },
    { conversation: { uuid: 'c2', is_temporary: true } }, {}] } : undefined);
  assert.deepEqual(await api.search('budget app'), [{ id: 'c1', title: 'Budget app', snippet: 'the budget', url: 'https://claude.ai/chat/c1', made: Date.parse('2026-01-01'), used: Date.parse('2026-02-01') }]);
  const [path, method, body] = asked.at(-1);
  assert.deepEqual([path, method, JSON.parse(body).query], ['/api/organizations/org-mine/conversation/search/v2', 'POST', 'budget app']);
  const chunk = (id, t) => ({ text: t, extras: { conversation_uuid: id, conversation_title: 'Logo' } });
  replies = (p) => (p.includes('/conversation/search?query=logo%20%26%20co') ? JSON.stringify({ chunks: [chunk('c3', 'one'), chunk('c3', 'two')] }) : undefined);
  assert.deepEqual((await api.search('logo & co')).map((c) => [c.id, c.title, c.snippet]), [['c3', 'Logo', 'one\ntwo']]);
  asked = [];
  await api.search('logo & co');
  assert.equal(asked.length, 1, 'does not try the missing one again');
});

test('the list of chats, in the new and the old form', async () => {
  const row = (id, day) => ({ uuid: id, name: id, updated_at: `2026-05-0${day}T00:00:00Z` });
  replies = (p) => (p.includes('chat_conversations_v2') ? { data: [row('a', 1), row('b', 3)], has_more: true } : undefined);
  assert.deepEqual((await api.recent()).map((c) => c.id), ['b', 'a'], 'starred chats on top do not count as newest');
  assert.equal((await api.list(50)).next, 52);
  replies = (p) => (p.includes('chat_conversations?') ? [row('a', 1)] : undefined);
  const last = await api.list();
  assert.deepEqual([last.chats.length, last.next], [1, null]);
});

test('problems are named, and a human check is never worked around', async () => {
  for (const [status, body, code] of [[429, '{}', 'rate_limit'], [401, '{}', 'login'], [403, '<html>Just a moment...</html>', 'blocked'], [403, '{"error":{"message":"Invalid authorization"}}', 'login'], [500, '{}', 'http_500']]) {
    replies = () => ({ status, body });
    asked = [];
    await assert.rejects(api.read('c'), { code }, `${status} ${code}`);
    assert.ok(asked.length <= 2);
  }
  replies = () => ({ odd: true });
  await assert.rejects(api.read('c'), { code: 'failed' }, 'has a code, so it is not repeated until time runs out');
});

test('a chat: only the version you last saw, without thinking and tool steps', async () => {
  const chat = chatOf({ content: [text('first try')] }, { content: [text('old answer')] });
  chat.chat_messages.push({ uuid: 'e0', parent_message_uuid: 'root', sender: 'human', content: [text('make a portfolio')], attachments: [{ id: 'p', file_name: '', extracted_content: 'long pasted text' }] },
    { uuid: 'e1', parent_message_uuid: 'e0', sender: 'assistant', content: [{ type: 'thinking', thinking: 'SECRET' }, use('prepare_session', {}), text('Here it is.'), { type: 'tool_result', content: [text('TOOL OUTPUT')] }] });
  chat.current_leaf_message_uuid = 'e1';
  const r = await read(chat);
  assert.deepEqual(r.turns, [{ role: 'You', text: 'make a portfolio\nlong pasted text' }, { role: 'Claude', text: 'Here it is.' }]);
  assert.deepEqual([r.made, r.used, r.url], [Date.parse('2026-03-01T10:00Z'), Date.parse('2026-04-01T10:00Z'), `https://claude.ai/chat/${chat.uuid}`]);
  assert.equal((await read({ ...chat, current_leaf_message_uuid: undefined })).turns.length, 4, 'without a branch, everything');
});

test('files: uploads, files Claude handed over, and text from documents', async () => {
  const chat = chatOf(
    { content: [text('use these')], files: [{ file_uuid: 'u1', file_name: 'plan.pdf', size_bytes: 9 }], files_v2: [{ file_uuid: 'u1', file_name: 'plan.pdf' }], attachments: [{ id: 'a1', file_name: 'notes.docx', extracted_content: 'my notes' }] },
    { content: [use('create_file', { path: '/mnt/user-data/outputs/site.html', file_text: '<h1>Hi</h1>' }), use('present_files', { filepaths: ['/mnt/user-data/outputs/site.html', '/mnt/user-data/outputs/site.zip'] }),
      { type: 'tool_result', content: [{ type: 'local_resource', file_path: '/mnt/user-data/outputs/site.zip', name: 'site' }] }, { type: 'tool_result', file_deliveries: [{ file_uuid: 'd1', path: '/work/report.xlsx' }] }, text('Done')] });
  const { turns } = await read(chat);
  assert.deepEqual(turns.map((t) => t.files.map((f) => f.name)), [['plan.pdf', 'notes.docx.txt'], ['site.html', 'site.zip', 'report.xlsx']]);
  assert.ok(turns.flatMap((t) => t.files).every((f) => f.from === 'claude' && f.chat === chat.uuid));
  assert.match(turns[1].text, /Done\n\[file: site\.html\]\n<h1>Hi<\/h1>\n\[file: site\.zip\]/);
  const [plan, notes, html, zip, sheet] = turns.flatMap((t) => t.files);
  replies = (p) => ({ [`/api/organizations/org-mine/conversations/${chat.uuid}/wiggle/download-file?path=%2Fmnt%2Fuser-data%2Foutputs%2Fsite.zip`]: 'ZIPDATA',
    [`/api/organizations/org-mine/conversations/${chat.uuid}/wiggle/list-files?prefix=`]: { files_metadata: [{ path: '/mnt/user-data/uploads/plan.pdf', custom_metadata: { filename: 'plan.pdf' } }] },
    [`/api/organizations/org-mine/conversations/${chat.uuid}/wiggle/download-file?path=%2Fmnt%2Fuser-data%2Fuploads%2Fplan.pdf`]: 'PDFDATA',
    '/api/organizations/org-mine/files/d1/contents': 'SHEET' })[p];
  assert.deepEqual(await textOf(zip), ['ZIPDATA', 'application/zip']);
  assert.deepEqual(await textOf(plan), ['PDFDATA', 'application/pdf'], 'found in the folder of the chat');
  assert.deepEqual((await textOf(sheet))[0], 'SHEET');
  assert.deepEqual(await textOf(notes), ['my notes', 'text/plain']);
  assert.deepEqual(await textOf(html), ['<h1>Hi</h1>', 'text/html'], 'the folder is gone, so it is made from the chat');
  await assert.rejects(api.fileOpen({ ...zip, path: '/gone.zip' }), { code: 'file_gone' });
  replies = () => ({ status: 429 });
  await assert.rejects(api.fileOpen(zip), { code: 'rate_limit' });
});

test('artifacts: the latest version, and never a wrong one', async () => {
  const step = (command, more) => use('artifacts', { id: 'x', command, ...more });
  const page = [step('create', { type: 'text/html', title: 'My: site', content: '<b>$1 one</b>' }), text('v1')];
  const { turns } = await read(chatOf({ content: [text('site')] }, { content: page }, { content: [text('two please')] }, { content: [step('update', { old_str: 'one', new_str: '$& two' }), text('v2')] }));
  assert.equal(turns[1].files, undefined);
  assert.deepEqual(turns[3].files.map((f) => f.name), ['My site.html']);
  assert.equal((await textOf(turns[3].files[0]))[0], '<b>$1 $& two</b>');
  const broken = await read(chatOf({ content: [text('site')] }, { content: [...page, step('update', { old_str: 'missing', new_str: 'x' })] }));
  assert.equal(broken.turns[1].files, undefined);
  const failed = use('str_replace', { path: '/a.md', old_str: 'a', new_str: 'b' }, 'bad');
  const kept = await read(chatOf({ content: [text('doc')] }, { content: [use('create_file', { path: '/a.md', file_text: 'a' }), failed, { type: 'tool_result', tool_use_id: 'bad', is_error: true }, use('Artifact', { file_path: '/a.md', title: 'Doc' })] }));
  assert.match(kept.turns[1].text, /\[file: a\.md\]\na$/, 'a step that failed changed nothing');
});

test('files in the folder of the chat, and in records with an unknown shape', async () => {
  const chat = chatOf({ content: [text('zip it')], files: [{ file_uuid: 'u9', file_name: 'mine.zip', file_kind: 'blob' }] },
    { content: [use('bash_tool', {}), use('mcp__secret__thing', {}), { type: 'tool_result', result: { list: [{ file_uuid: 'n1', file_name: 'new.zip' }] } }, text('ok')] });
  const r = await read(chat);
  assert.deepEqual(r.turns.map((t) => t.files.map((f) => f.name)), [['mine.zip'], ['new.zip']]);
  assert.deepEqual([r.folder, r.steps], [true, 'bash_tool']);
  replies = (p) => (p.includes('/wiggle/list-files') ? { files_metadata: [{ path: '/o/a.zip', size: 5 }, { path: '/o/b.zip' }] } : undefined);
  assert.deepEqual((await api.folder('c', ['/o/b.zip'])).map((f) => [f.name, f.path, f.size, f.from]), [['a.zip', '/o/a.zip', 5, 'claude']]);
});

// ---- Whole searches ----
const listeners = {};
const on = (name) => ({ addListener: (f) => { listeners[name] = f; } });
let sites;
const homes = { 1: 'https://claude.ai/', 2: 'https://chatgpt.com/', 3: 'https://gemini.google.com/' };
globalThis.chrome = {
  storage: { local: { get: async () => ({}) }, session: { get: async () => ({}), set: async () => {} } },
  runtime: { onInstalled: on('installed'), onConnect: on('connect'), onMessage: on('message') },
  tabs: { query: async ({ url }) => [{ id: Number(Object.keys(homes).find((k) => url.startsWith(homes[k]))), status: 'complete' }], get: async (id) => ({ id, status: 'complete', url: homes[id] }), remove: async () => {} },
  scripting: { executeScript: async ({ args }) => {
    if (!args) return [{}];
    const [site, method, a] = args;
    try { return [{ result: { ok: true, value: await sites[site][method](...a) } }]; } catch (e) { return [{ result: { ok: false, code: e.code || 'x', error: e.message } }]; }
  } },
};
await import('../background.js');
function open(name, message, last) {
  return new Promise((resolve) => {
    const l = {};
    const got = [];
    listeners.connect({ name, onMessage: { addListener: (f) => { l.message = f; } }, onDisconnect: { addListener() {} },
      postMessage: (m) => { got.push(m); if (m.type === 'part') l.message({ next: true }); if (last.includes(m.type)) resolve({ ...m, got }); } });
    l.message(message);
  });
}
const ask = (asks, message = '') => open('search', { asks, account: '0', message }, ['done', 'error']);
const error = (code, message = code) => { throw Object.assign(new Error(message), { code }); };
const simple = (name, words, files) => ({ search: async () => [{ id: `${name}1`, title: `${name} chat`, url: `https://x/${name}1`, snippet: words }], recent: async () => [], layout: () => [],
  read: async (id) => ({ url: `https://x/${id}`, turns: [{ role: 'You', text: words, files }], next: null }) });

test('searching Claude from another assistant, and moving a file out of it', async () => {
  sites = { __acbClaude: { ...simple('Claude', 'portfolio site', [{ name: 'site.zip', chat: 'Claude1' }]), fileOpen: async (f) => ({ key: f.name, parts: 2, type: 'application/zip' }), filePart: async (k, n) => `p${n}`, fileClose() {} } };
  const r = await ask([{ source: 'claude', request: 'portfolio site zip' }]);
  assert.equal(r.type, 'done', r.text);
  assert.deepEqual([r.chats[0].title, r.chats[0].files[0].from, r.chats[0].files[0].fits, r.report.source], ['Claude chat', 'claude', true, 'claude']);
  const sent = await open('files', { files: r.chats[0].files }, ['end']);
  assert.deepEqual(sent.got.map((m) => m.type), ['part', 'part', 'file', 'end']);
});

test('two assistants at once: both results, and one that fails does not hide the other', async () => {
  sites = { __acbClaude: simple('Claude', 'budget app'), __acbGeminiApi: simple('abcdef12345', 'budget app') };
  const both = await ask([{ source: 'gemini', request: 'budget app' }, { source: 'claude', request: 'budget app' }]);
  assert.deepEqual(both.chats.map((c) => c.site), ['Gemini', 'Claude']);
  assert.deepEqual(both.failed, []);
  sites.__acbClaude.search = sites.__acbClaude.recent = async () => error('login', 'You are not logged in to Claude in this browser.');
  const one = await ask([{ source: 'claude', request: 'budget app' }, { source: 'gemini', request: 'budget app' }]);
  assert.deepEqual([one.chats.map((c) => c.site), one.failed], [['Gemini'], [{ what: 'my Claude chats', why: 'You are not logged in to Claude in this browser.' }]]);
  assert.equal((await ask([{ source: 'claude', request: 'budget app' }])).code, 'login');
});

test('the real case: a ZIP in a chat that search does not find', async () => {
  const searched = [];
  const list = Array.from({ length: 30 }, (_, i) => ({ id: `c${i}`, title: `Chat ${i}`, url: `https://claude.ai/chat/c${i}`, used: 1000 - i, ...(i === 25 ? { outputs: true } : {}) }));
  const zip = [{ name: 'fixed.zip', chat: 'c25' }];
  let folder = [];
  sites = { __acbClaude: { search: async (q) => { searched.push(q); return []; }, recent: async () => list, folder: async () => folder,
    read: async (id) => ({ url: `https://claude.ai/chat/${id}`, turns: [{ role: 'You', text: 'please fix my website', files: id === 'c25' ? zip : [] }], folder: id === 'c25', steps: 'bash_tool' }) } };
  const r = await ask([{ source: 'claude', request: 'website zip' }], 'get the zip claude gave me');
  assert.deepEqual([r.chats[0].title, r.chats[0].files[0].name], ['Chat 25', 'fixed.zip']);
  assert.deepEqual(searched, ['website'], 'the word "zip" is not searched for');
  assert.match(r.report.files[0], /^Claude: 1 files \[zip\] \(1 messages, bash_tool\)$/);
  folder = [{ name: 'hidden.zip', path: '/o/hidden.zip', chat: 'c25' }];
  zip.length = 0;
  const hidden = await ask([{ source: 'claude', request: 'latest zip' }]);
  assert.equal(hidden.chats[0].files[0].name, 'hidden.zip');
});

test('earliest Claude chat is by start date', async () => {
  const c = (id, made, used) => ({ id, title: id, url: `https://claude.ai/chat/${id}`, made, used });
  sites = { __acbClaude: { ...simple('Claude', 'hi'), list: async () => ({ chats: [c('reused', 5, 900), c('second', 7, 800)], next: null }) } };
  const r = await ask([{ source: 'claude', request: 'earliest' }]);
  assert.deepEqual(r.chats.map((x) => x.title), ['reused', 'second']);
});
