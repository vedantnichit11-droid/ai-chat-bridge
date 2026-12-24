// Runs sites/gemini-api.js against made-up replies in the layout of Gemini's real ones.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import '../sites/gemini-files.js';

const code = readFileSync(new URL('../sites/gemini-api.js', import.meta.url), 'utf8');

const reply = (name, data) => `)]}'\n\n99\n${JSON.stringify([['wrb.fr', name, JSON.stringify(data)]])}\n5\n[["e"]]`;
const turn = (question, answer, time, extra = null) => [['c_1', 'r_1'], null, [[question, 0, null, extra], 1],
  [[['rc_old', ['an older version']], ['rc_new', [answer]]], null, null, 'rc_new'], [time, 0]];
let asked = [];
let answer; // (url, init) => [status, text, final address]
globalThis.fetch = async (url, init = {}) => {
  const u = new URL(url);
  const body = init.body && new URLSearchParams(init.body);
  asked.push({ path: u.pathname, host: u.host, name: u.searchParams.get('rpcids'), token: body?.get('at') });
  const [status, text, final] = u.pathname.endsWith('/app') && !init.body && !answer.app
    ? [200, '<script>x={"SNlM0e":"tok","cfb2h":"b"}</script>'] : (answer.app || answer)(u, body);
  return { status, ok: status === 200, url: final || url, text: async () => text };
};
function load() {
  delete globalThis.__acbGeminiApi;
  (0, eval)(code);
  asked = [];
  return globalThis.__acbGeminiApi;
}
const found = (list) => JSON.stringify([{ data: { viewer: { rpcs: { searchHistory: list && { historySnippets: list } } } } }]);
const ID = 'cccccccccccc3333';

test('search uses one request and needs no page', async () => {
  const api = await load();
  answer = () => [200, found([{ conversation: { conversationId: `c_${ID}`, title: 'Budget' }, snippets: [{ text: 'plan the app' }] }])];
  assert.deepEqual(await api.search('budget', 0), [{ id: ID, title: 'Budget', url: `https://gemini.google.com/app/${ID}`, snippet: 'plan the app' }]);
  assert.equal(asked.length, 1);
  answer = () => [200, found(null)];
  assert.deepEqual(await api.search('nothing', 0), []);
});

test('search falls back to the older request, and remembers', async () => {
  const api = await load();
  answer = (u) => (u.pathname.includes('graphql') ? [200, '[{"errors":[{}]}]'] : [200, reply('unqWSc', [[[[`c_${ID}`, 'Budget'], null, [[1, 'plan']]]]])]);
  assert.equal((await api.search('budget', 1))[0].snippet, 'plan');
  await api.search('budget', 1);
  assert.equal(asked.filter((a) => a.path.includes('graphql')).length, 1);
  assert.ok(asked.every((a) => a.host === 'gemini.google.com' && a.path.startsWith('/u/1/')), 'the right account, and only Gemini');
});

test('latest chats are sorted by time, not by pin', async () => {
  const api = await load();
  const row = (id, title, pinned, time) => [`c_${id}`, title, pinned, null, null, [time, 0]];
  answer = () => [200, reply('MaZiqc', [null, 'more', [row('aaaaaaaaaaaa1111', 'Old pinned', true, 5), row(ID, 'Newest', null, 9)]])];
  assert.deepEqual((await api.recent(0)).map((c) => c.title), ['Newest', 'Old pinned']);
});

test('an account without chats, and one that never opened Gemini', async () => {
  const api = await load();
  answer = () => [200, reply('MaZiqc', [])];
  assert.deepEqual([await api.recent(0), await api.list(0)], [[], { chats: [], next: null }]);
  answer = () => [200, `)]}'\n\n${JSON.stringify([['wrb.fr', 'MaZiqc', null, null, null, [9, null, []]]])}`];
  await assert.rejects(api.recent(0), { code: 'no_gemini' });
  await assert.rejects(api.list(0), { code: 'no_gemini' });
});

test('goes through the list of all chats page by page', async () => {
  const api = await load();
  answer = () => [200, reply('MaZiqc', [null, 'more', [[`c_${ID}`, 'A', null, null, null, [7, 0]], ['broken'], null]])];
  assert.deepEqual(await api.list(0), { chats: [{ id: ID, title: 'A', url: `https://gemini.google.com/app/${ID}`, snippet: '', used: 7000 }], next: 'more' });
  answer = () => [200, `)]}'\n\n${JSON.stringify([['wrb.fr', 'MaZiqc', null, null, null, null]])}`];
  assert.deepEqual(await api.list(0, 'more'), { chats: [], next: null }, 'no data means the end');
  answer = () => [200, `)]}'\n\n${JSON.stringify([['wrb.fr', 'MaZiqc', null, null, null, [13]]])}`];
  await assert.rejects(api.list(0, 'more'), { code: 'direct_failed' }, 'an error is not the end');
});

test('reads messages in order, with files and the picked answer', async () => {
  const api = await load();
  const file = [[null, 'Biology notes.pdf', ['https://contribution.usercontent.google.com/download?c=x&filename=Biology%20notes.pdf']]];
  answer = () => [200, reply('hNvQHb', [[turn('and cats?', 'Meow[cite: 1].\nhttp://googleusercontent.com/image_generation_content/0', 9), turn('', 'It is about cells.', 5, file)], 'older'])];
  const page = await api.read(ID, 0);
  assert.deepEqual(page.turns.map((t) => `${t.role}: ${t.text}`), ['You: [file: Biology notes.pdf]', 'Gemini: It is about cells.', 'You: and cats?', 'Gemini: Meow.\n(picture)']);
  assert.equal(page.turns[0].files[0].name, 'Biology notes.pdf');
  assert.equal(page.next, 'older');
  assert.match((await api.layout())[0], /<name>\.pdf/);
  assert.deepEqual([page.made, page.used], [undefined, 9000], 'the start is not known until the first message is loaded');
});

test('Gemini\'s formatting tags are turned into plain text, but code is left alone', async () => {
  const api = await load();
  const text = 'Uses <Expansion term="id Tech 3">The engine.</Expansion> here.\n<Steps>\n<Step subtitle="1 min" title="Set it">\nGo to **Options** -> **System**.\n</Step>\n</Steps>\n'
    + '<Image alt="A map" src="x/1"/>\n```jsx\n<Button size="big">Hi</Button>\n```\n<StyleElicitation />\n<ElicitationsGroup message="Stuck?">\n<Elicitation label="A" query="B > C?"/>\n</ElicitationsGroup>\n<FollowUp label="x" query="y"/>\nvector<Foo> v;';
  answer = () => [200, reply('hNvQHb', [[turn('q', text, 1)], null])];
  const out = (await api.read(ID, 0)).turns[1].text;
  assert.equal(out, 'Uses id Tech 3 (The engine.) here.\n\nSet it (1 min)\nGo to **Options** -> **System**.\n\n(picture: A map)\n```jsx\n<Button size="big">Hi</Button>\n```\n\nvector<Foo> v;');
});

test('a deleted chat is told apart from other failures', async () => {
  const api = await load();
  const error = (n) => [200, `)]}'\n\n${JSON.stringify([['wrb.fr', 'hNvQHb', null, null, null, [n, null, [['type.googleapis.com/x', [1167, null, 'Couldn\'t load conversation. (1167)']]]]]])}`];
  answer = () => error(5);
  await assert.rejects(api.read(ID, 0), { code: 'gone' });
  await assert.rejects(api.read(ID, 0, 'older'), { code: 'direct_failed' }, 'older messages missing does not mean deleted');
  answer = () => error(13);
  await assert.rejects(api.read(ID, 0), { code: 'direct_failed' });
});

test('an old token is renewed once, and failures have a code', async () => {
  const api = await load();
  answer = () => [400, ''];
  await assert.rejects(api.read(ID, 0), { code: 'direct_failed' });
  assert.equal(asked.filter((a) => a.name).length, 2);
  answer = () => [429, ''];
  await assert.rejects(api.recent(0), { code: 'rate_limit' });
  await assert.rejects(api.search('x', 0), { code: 'rate_limit' });
});

test('an account that is not signed in is noticed', async () => {
  const api = await load();
  answer = { app: () => [200, '{"SNlM0e":"tok"}', 'https://gemini.google.com/app'] };
  await assert.rejects(api.recent(3), { code: 'no_account' });
});
