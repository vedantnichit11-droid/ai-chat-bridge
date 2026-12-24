// Unusual requests and things going wrong. Runs background.js against a fake browser where Gemini and
// ChatGPT answer directly.
import { createHash } from 'node:crypto';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { asksTaste, matchedWords, placeIn, parseTasks, parseRequest, fileType, isType, asksForFiles, asksForCode, wantsSeveral, amountOf, aboutTime, resultType } from '../lib/text.js';
import { takeDates, timeFit } from '../lib/dates.js';
import { pick, shares, codeFiles, toExchanges } from '../lib/find.js';
import { codeIn } from '../lib/code.js';
import '../sites/gemini-files.js';

const DAY = 86400000;
const listeners = {};
const on = (name) => ({ addListener: (f) => { listeners[name] = f; } });
let site; // { method: (...args) => value }, for the site being asked
const always = { recent: async () => [], layout: () => [], library: () => ({ files: [], next: null }) }; // every site script has these. Without an answer, the search waits for them
let calls = [];
let home;
globalThis.chrome = {
  storage: { local: { get: async () => ({ accounts: { 1: { name: 'Asha', email: 'asha@example.com' } } }) }, session: { get: async () => ({}), set: async () => {} } },
  runtime: { onInstalled: on('installed'), onConnect: on('connect'), onMessage: { addListener: (f) => { (listeners.messages ??= []).push(f); } } },
  tabs: {
    query: async ({ url }) => { home = [url].flat()[0].replace('*', ''); return [{ id: 1, status: 'complete' }]; },
    get: async () => ({ id: 1, status: 'complete', url: home }),
    create: async () => { throw new Error('no page should be opened'); },
    remove: async () => {},
  },
  scripting: { executeScript: async ({ args }) => {
    if (!args) return [{}];
    const [, method, a] = args;
    calls.push([method, ...a]);
    try { return [{ result: { ok: true, value: await (site[method] || always[method])(...a) } }]; } catch (e) { return [{ result: { ok: false, code: e.code, error: e.message } }]; }
  } },
};
await import('../background.js');
await import('../sites/guide.js');
const realTimeout = globalThis.setTimeout;
const wait = (ms) => new Promise((r) => { realTimeout(r, ms); });
globalThis.setTimeout = (f, ms, ...a) => realTimeout(f, ms > 100 && ms <= 3000 ? 1 : ms, ...a); // skip the polite pauses

function open(name) {
  const l = {};
  const port = { name, sent: [], onMessage: { addListener: (f) => { l.message = f; } }, onDisconnect: { addListener: (f) => { l.disconnect = f; } },
    postMessage: (m) => { port.sent.push(m); port.got?.(m); }, say: (m) => l.message(m), leave: () => l.disconnect() };
  listeners.connect(port);
  return port;
}
const ask = (request, { source = 'gemini', ...more } = {}) => new Promise((resolve) => {
  calls = [];
  const port = open('search');
  port.got = (m) => { if (m.type !== 'status') resolve(m); };
  port.say({ asks: [{ source, request }], account: '0', ...more });
});
const error = (code, message = code) => { throw Object.assign(new Error(message), { code }); };
const id = (n) => `abcdef${String(n).padStart(6, '0')}`;
const chat = (n, title, day, more = {}) => ({ id: id(n), title, url: `https://gemini.google.com/app/${id(n)}`, snippet: '', used: day * DAY, ...more });
const page = (n, text, more = {}) => ({ url: `https://gemini.google.com/app/${n}`, turns: [{ role: 'You', text }], next: null, ...more });
const count = (method) => calls.filter(([m]) => m === method).length;

test('a chat that is only about pasted old chats still has the answer', async () => {
  const answer = 'Q1 (i) The RREF of A is the identity matrix. '.repeat(12);
  const pasted = (n, said = answer) => page(n, '', { turns: [{ role: 'You', text: 'solve my acm assignment' }, { role: 'Gemini', text: '[[chatgpt: acm assignment]]' },
    { role: 'You', text: 'Results from my ChatGPT chats for “acm assignment”\nPASTED OLD TEXT' }, { role: 'Gemini', text: said }] });
  const old = chat(1, 'Old ACM assignment answers', 5);
  site = { search: async () => [old], read: async (n) => pasted(n) };
  let r = await ask('acm assignment');
  assert.deepEqual([r.chats.map((c) => [c.title, c.strong]), r.others], [[['Old ACM assignment answers', true]], []]);
  assert.match(r.chats[0].excerpt, /solve my acm assignment[^]*The RREF of A/);
  assert.doesNotMatch(r.chats[0].excerpt, /PASTED OLD TEXT|\[\[/);
  // The original goes first, and the copy is only mentioned.
  site = { search: async () => [old, chat(2, 'ACM assignment questions', 4)], read: async (n) => (n === id(1) ? pasted(n) : page(n, 'the acm assignment: Q1 reduce the matrices')) };
  r = await ask('acm assignment');
  assert.deepEqual([r.chats.map((c) => c.title), r.others.map((c) => c.title)], [['ACM assignment questions'], ['Old ACM assignment answers']]);
  // An answer that says nothing was found is not worth showing.
  site = { search: async () => [old], read: async (n) => pasted(n, 'I found nothing about that.') };
  assert.deepEqual((await ask('acm assignment')).chats, []);
  // A chat that did not open is not "nothing found".
  site = { search: async () => [old, chat(3, 'my acm notes', 3)], read: async (n) => (n === id(1) ? page(n, '', { turns: [] }) : page(n, 'something about acm')) };
  r = await ask('acm assignment', { source: 'chatgpt' }); // Gemini would try its pages first
  assert.equal(r.type, 'done', JSON.stringify(r));
  assert.deepEqual(r.others.map((c) => c.title), ['Old ACM assignment answers (could not be read)']);
});

test('ways to ask for the earliest and latest chats', () => {
  const same = (list, expected) => list.forEach((q) => {
    const [t] = parseTasks(q);
    assert.deepEqual([t.mode, t.query, t.order, t.count], expected, q);
  });
  same(['earliest', 'EARLIEST chat', 'my first chat', 'first', 'very first conversation', 'earlist chat', 'oldest chats ever',
    'what was the first thing i ever asked gemini', 'when did i first use gemini'], ['oldest', '', undefined, undefined]);
  same(['oldest 5 chats', 'earliest 5', '5 oldest chats', 'earliest five', 'oldest 40'], ['oldest', '', undefined, 5]);
  same(['latest 2', 'last two chats', 'my 2 latest chats'], ['recent', '', undefined, 2]);
  same(['latest', '  latest   chat ', 'latest 0', 'what did i ask in the last 3 days'], ['recent', '', undefined, undefined]);
  same(['my first budget chat', 'oldest budget chat'], ['search', 'budget', 'oldest', undefined]);
  same(['my latest budget chat'], ['search', 'budget', 'newest', undefined]);
  same(['latest 4 budget app'], ['search', 'budget app', 'newest', 4]);
});

test('words like first, last and numbers can also be the topic', () => {
  for (const [q, query] of [['first aid kit', 'first aid kit'], ['my first aid chat', 'first aid'], ['first world war essay', 'first world war essay'],
    ['the last of us walkthrough', 'last us walkthrough'], ['harry potter first 5 books', 'harry potter first 5 books'], ['coldest city', 'coldest city'], ['"first chat" notes', 'first chat']]) {
    assert.deepEqual([parseRequest(q).query, parseRequest(q).order], [query, undefined], q);
  }
  assert.equal(parseRequest('latest iphone 15').query, 'iphone 15');
});

test('first and last chat are two questions', () => {
  assert.deepEqual(parseTasks('my first and last chat').map((t) => t.mode), ['oldest', 'recent']);
  assert.deepEqual(parseTasks('earliest | latest').map((t) => t.mode), ['oldest', 'recent']);
});

test('the setup texts: short enough, and every example in them works', () => {
  for (const [name, word] of [['chatgpt', 'gemini'], ['gemini', 'chatgpt'], ['claude', 'chatgpt']]) {
    const text = globalThis.__acbGuide.TEXT[name];
    assert.ok(text.length < 2300, `${name} is ${text.length} long`);
    assert.doesNotMatch(text, /[<>&]/);
    if (name === 'gemini') { // Gemini refuses the long one
      assert.equal(createHash('sha256').update(text).digest('hex').slice(0, 16), 'f568ca60d6f20454', 'Gemini accepted exactly this text. Any change has to be tried in its settings first');
      const modes = [...text.matchAll(/\[\[chatgpt: ([^\]]+)\]\]/g)].map((m) => parseRequest(m[1]));
      assert.deepEqual(modes.map((e) => [e.mode, e.query]), [['search', 'key words'], ['recent', ''], ['oldest', ''], ['recent', ''], ['search', 'budget app'], ['search', 'budget app'], ['search', 'portfolio']]);
      continue;
    }
    const examples = [...text.matchAll(new RegExp(`\\[\\[${word}: ([^\\]]+)\\]\\]`, 'g'))].map((m) => parseRequest(m[1]));
    assert.deepEqual(examples.map((e) => [e.mode, e.query, e.order, e.count]), [['search', 'key words', undefined, undefined], ['recent', '', undefined, undefined],
      ['oldest', '', undefined, undefined], ['recent', '', undefined, 5], ['search', 'budget app', 'oldest', undefined], ['search', 'budget app', 'newest', undefined],
      ['recent', '', undefined, undefined], ['search', 'budget app', 'newest', undefined], ['search', 'portfolio', undefined, undefined]]);
    assert.deepEqual([examples[6].range.label, examples[7].range.label, examples[8].exclude], ['yesterday', 'march', ['react']]);
  }
});

test('earliest Gemini chat: goes through every page, oldest first, and shows how it began', async () => {
  const long = Array.from({ length: 40 }, (_, i) => ({ role: 'You', text: `message ${i} ${'x'.repeat(400)}` }));
  site = {
    list: async (account, from) => (from ? { chats: [chat(3, 'Middle', 50), chat(4, 'Very first', 10), chat(5, 'No date', NaN, { used: undefined })], next: null }
      : { chats: [chat(1, 'Pinned but old', 20), chat(2, 'Newest', 99)], next: 'p2' }),
    read: async (n, account, from) => (n === id(4) ? (from ? page(n, 'hello for the first time', { made: 5 * DAY }) : { ...page(n, ''), turns: long, next: 'older' }) : page(n, 'hi')),
  };
  const r = await ask('earliest');
  assert.equal(r.type, 'done', r.text);
  assert.deepEqual(r.chats.map((c) => c.title), ['Very first', 'Pinned but old', 'Middle']);
  assert.match(r.chats[0].excerpt, /^You: hello for the first time/);
  assert.equal(r.chats[0].made, 5 * DAY);
  assert.match(r.notes[0], /last used/);
  assert.doesNotMatch(r.notes[0], /Only the/);
  assert.equal((await ask('earliest 1')).chats.length, 1);
});

test('a very long Gemini list: stops in time and says it is not complete', async () => {
  let n = 0;
  site = { list: async () => ({ chats: [chat(++n, `Chat ${n}`, 1000 - n)], next: `p${n}` }), read: async (c) => page(c, 'hi') };
  const r = await ask('earliest');
  assert.equal(count('list'), 10);
  assert.match(r.notes[0], /Only the 10 most recently used/);
  // A deep page that keeps failing: tried twice, then what was found is used.
  site.list = async (_, from) => (from ? error('direct_failed') : { chats: [chat(1, 'A', 3)], next: 'p' });
  const partial = await ask('earliest');
  assert.equal(count('list'), 3);
  assert.match(partial.notes[0], /Only the 1 most/);
  // The same page again and again.
  site.list = async () => ({ chats: [chat(1, 'A', 3)], next: 'same' });
  assert.equal((await ask('earliest')).chats.length, 1);
  assert.equal(count('list'), 2);
});

test('earliest: a rate limit is respected, and a broken list is an error, not a wrong answer', async () => {
  site = { list: async (_, from) => (from ? error('rate_limit') : { chats: [chat(1, 'A', 3)], next: 'p' }), read: async (n) => page(n, 'hi') };
  assert.equal((await ask('earliest')).code, 'rate_limit');
  assert.equal(count('list'), 2, 'not tried again');
  site.list = async () => error('direct_failed');
  assert.equal((await ask('earliest')).code, 'no_oldest');
  site.list = async () => ({ chats: [], next: null });
  assert.deepEqual((await ask('earliest')).chats, [], 'a new account with no chats');
});

test('earliest ChatGPT chat is by start date, even if it was used again today', async () => {
  const first = Array.from({ length: 100 }, (_, i) => chat(i, `Chat ${i}`, 500 - i, { made: (400 - i) * DAY }));
  first[0].made = DAY; // the oldest one is on top, because it was used last
  site = { list: async (from) => (from ? { chats: [chat(200, 'Last page', 2, { made: 2 * DAY })], next: null } : { chats: first, next: 100 }), read: async (n) => page(n, 'hi') };
  const r = await ask('earliest', { source: 'chatgpt' });
  assert.deepEqual(r.chats.map((c) => c.title).slice(0, 2), ['Chat 0', 'Last page']);
  assert.match(r.notes[0], /projects/);
});

test('first and newest chat about a topic', async () => {
  const days = { 1: 30, 2: 10, 3: 90 };
  site = { search: async () => [1, 2, 3].map((n) => chat(n, `Budget app ${n}`, 0, { used: undefined })), read: async (n) => page(n, 'budget app', { used: days[Number(n.slice(6))] * DAY }) };
  assert.equal((await ask('my first budget app chat')).chats[0].title, 'Budget app 2');
  assert.equal((await ask('latest budget app')).chats[0].title, 'Budget app 3');
  assert.equal((await ask('latest 1 budget app')).chats.length, 1);
});

test('all accounts: latest and earliest are mixed by time, not only from the first account', async () => {
  const mine = [[chat(1, 'A new', 90), chat(2, 'A old', 80), chat(3, 'A older', 70)], [chat(4, 'B newest', 95), chat(5, 'B oldest', 5)]];
  const only = (n) => mine[n] || error('no_account');
  site = { recent: async (n) => only(n), list: async (n) => ({ chats: [...only(n)], next: null }), read: async (n) => page(n, 'hi') };
  assert.deepEqual((await ask('latest', { account: 'all' })).chats.map((c) => c.title), ['B newest', 'A new', 'A old']);
  assert.equal((await ask('earliest', { account: 'all' })).chats[0].title, 'B oldest');
});

test('all accounts: a rate limit stops everything, and what was found is kept with a warning', async () => {
  site = { search: async () => error('rate_limit', 'slow down') };
  assert.equal((await ask('budget app', { account: 'all' })).code, 'rate_limit');
  assert.equal(count('search'), 1, 'the other accounts are left alone');
  site = { search: async (q, n) => (n ? error('blocked', 'are you human') : [chat(1, 'Budget app', 1)]), read: async (n) => page(n, 'budget app') };
  const r = await ask('budget app | kitchen logo', { account: 'all' });
  assert.deepEqual(r.chats.map((c) => c.title), ['Budget app']);
  assert.equal(count('search'), 2);
  assert.deepEqual(r.failed.map((f) => f.why), ['are you human', 'are you human']);
  assert.deepEqual(r.missing, [], 'never called "nothing found"');
  assert.doesNotMatch(JSON.stringify(r), /asha/i, 'your name and email are not passed on');
});

test('two topics: a blocked one is reported as failed, not as missing', async () => {
  site = { search: async (q) => (/budget/.test(q) ? [chat(1, 'Budget app', 1)] : error('rate_limit', 'slow down')), read: async (n) => page(n, 'budget app') };
  const r = await ask('budget app | kitchen logo | purple kayak');
  assert.deepEqual(r.missing, []);
  assert.deepEqual(r.failed, [{ what: 'kitchen logo', why: 'slow down' }, { what: 'purple kayak', why: 'slow down' }]);
});

test('a chat that is shown is not also listed as "not included" for another account', async () => {
  site = { search: async () => [chat(1, 'Budget app logo', 1)], read: async (n) => page(n, 'budget app logo', { url: `https://gemini.google.com/u/1/app/${n}` }) };
  const r = await ask('budget app | logo', { account: '1' });
  assert.equal(r.chats.length, 1);
  assert.deepEqual(r.others, []);
});

test('Cancel while a file is moving frees it, whenever you click', async () => {
  for (const when of ['waiting', 'reading']) {
    calls = [];
    const port = open('files');
    site = { fileOpen: async () => ({ key: 'k', parts: 3, type: 'x/y' }), fileClose: async () => {},
      filePart: async () => { if (when === 'reading') port.leave(); return 'data'; } };
    if (when === 'waiting') port.got = (m) => { if (m.type === 'part') port.leave(); };
    port.say({ files: [{ id: 'f', chat: 'c', name: 'a.pdf' }] });
    await wait(200);
    assert.deepEqual(calls.at(-1), ['fileClose', 'k'], when);
    assert.equal(count('filePart'), 1);
  }
});

test('ChatGPT file links with unusual names', async () => {
  const old = globalThis.fetch;
  let text;
  let broken = false;
  globalThis.fetch = async (url) => {
    if (broken) throw new TypeError('Failed to fetch');
    return { ok: true, status: 200, json: async () => (String(url).includes('session') ? { accessToken: 't' }
      : { create_time: 100, update_time: 200, messages: [{ id: 'm', author: { role: 'assistant' }, content: { parts: [text] } }] }) };
  };
  await import('../sites/chatgpt-api.js');
  try {
    for (const [link, path] of [['(sandbox:/mnt/data/a.pdf)', 'a.pdf'], ['(sandbox:/mnt/data/100% done.pdf)', '100% done.pdf'], ['(sandbox:/mnt/data/report (1).pdf)', 'report (1).pdf'],
      ['(sandbox:/mnt/data/my%20app.zip)', 'my app.zip'], ['(sandbox:/mnt/data/odd(name.pdf)', 'odd(name.pdf'], ['("sandbox:/mnt/data/x.pdf")', 'x.pdf'], ['(sandbox:/mnt/data/日本.csv)', '日本.csv']]) {
      text = `[Download]${link} and (more)`;
      const r = await globalThis.__acbChatGPT.read('c');
      assert.deepEqual(r.turns[0].files?.map((f) => [f.path, f.name]), [[`/mnt/data/${path}`, path]], link);
      assert.deepEqual([r.made, r.used], [100000, 200000]);
    }
    text = '<row align="center" gap={2}>\n  <icon name="file-zip" size="2xl"/>\n  Hello\n</row>\n`<row>`';
    assert.equal((await globalThis.__acbChatGPT.read('c')).turns[0].text, 'Hello\n\n`<row>`');
    text = 'two: [a](sandbox:/mnt/data/a.pdf) [b](sandbox:/mnt/data/b (2).pdf)';
    assert.equal((await globalThis.__acbChatGPT.read('c')).turns[0].files.length, 2);
    broken = true;
    await assert.rejects(globalThis.__acbChatGPT.read('c'), { code: 'failed' }, 'has a code, so it is not repeated for 30 seconds');
  } finally { globalThis.fetch = old; }
});

test('Gemini files with the same name are all kept, the same file only once', () => {
  const files = new Map();
  const at = (n) => `https://contribution.usercontent.google.com/download?id=${n}`;
  globalThis.__acbCollect([['image.png', at(1)], ['image.png', at(2)], ['image.png', at(2)], ['image.png', at(3)]], files, 0);
  assert.deepEqual([...files.values()].map((f) => f.name), ['image.png', 'image (2).png', 'image (3).png']);
});

// The layout of Gemini's real data: [null, kind, name, picture, removed, token, null, [thumbnail, download, viewer], ...]
const madeUp = (name, link = true) => [null, 3, name, null, link ? null : [3, null, 'x'], 't', null,
  link ? ['', `https://contribution.usercontent.google.com/download?c=${name.length}${name}&opi=1`, ''] : null, 1, [5, 0], null, 'application/zip'];

test('files Gemini made are found: inside objects, in links in the text, and removed ones are named', () => {
  const files = new Map();
  globalThis.__acbCollect([[{ 8: [[madeUp('portfolio.zip')]], 59: { 2: [madeUp('index.html')] } }], madeUp('old.zip', false), madeUp('thought_signature_1.pb'),
    'Done: [site.zip](https://contribution.usercontent.google.com/download?c=9&amp;filename=my%20site.zip&amp;opi=1).'], files, 0);
  assert.deepEqual([...files.values()].map((f) => f.name), ['portfolio.zip', 'index.html', 'my site.zip']);
  assert.ok([...files.values()].every((f) => !f.picture && !f.url.includes('&amp;')));
  assert.deepEqual([...files.gone], ['old.zip']);
});

test('the ZIP is offered first, also when there are many other files or it is in an older message', async () => {
  const parts = Array.from({ length: 14 }, (_, i) => ({ name: `part${i}.html` }));
  const zip = { name: 'site.zip' };
  const said = (text, files) => ({ role: 'Gemini', text, files });
  site = { search: async () => [chat(1, 'Portfolio website template', 1)], read: async (n) => ({ ...page(n, 'portfolio website'), turns: [{ role: 'You', text: 'portfolio website in separate files' }, said('Here', [...parts, zip])], gone: ['x.zip'] }) };
  site.layout = () => ['layout'];
  site.recent = async () => [];
  for (const request of ['portfolio website zip', 'portfolio website']) {
    const r = await ask(request, { files: true, message: 'get the zip and add images' });
    assert.equal(r.fileType, 'ZIP');
    assert.deepEqual(r.chats[0].files.map((f) => f.fits), [true, ...Array(9).fill(false)]);
    assert.equal(r.report.layout, undefined, 'only when the file is missing');
    assert.equal(r.chats[0].files[0].name, 'site.zip', request);
    assert.equal(r.chats[0].files.length, 10);
    assert.deepEqual(r.chats[0].gone, ['x.zip']);
    assert.match(r.report.files[0], /15 files \[html zip\], 1 without a link/);
  }
  site.read = async (n, account, from) => ({ ...page(n, ''), turns: [{ role: 'You', text: 'portfolio website' }, said('Here', from ? [zip] : parts)], next: from ? null : 'older' });
  assert.equal((await ask('portfolio website zip', { files: true })).chats[0].files[0].name, 'site.zip');
  assert.equal(count('read'), 2);
  await ask('portfolio website', { files: true });
  assert.equal(count('read'), 1, 'older messages are not loaded without a reason');
  assert.deepEqual((await ask('portfolio website pdf', { files: true })).report.layout, ['layout'], 'a missing file explains itself');
});

test('keeps looking when the best chat has no ZIP, and puts the chat that has one first', async () => {
  const files = { 1: [], 2: [{ name: 'site.zip' }] };
  site = { search: async (q) => (q === 'portfolio website zip' ? [chat(1, 'Portfolio website zip ideas', 1)] : [chat(1, 'Portfolio website zip ideas', 1), chat(2, 'Portfolio website', 2)]),
    read: async (n) => ({ ...page(n, ''), turns: [{ role: 'You', text: 'portfolio website', files: files[Number(n.slice(6))] }] }), recent: async () => [], layout: () => [] };
  const r = await ask('portfolio website zip', { files: true });
  assert.deepEqual(r.chats.map((c) => c.title), ['Portfolio website', 'Portfolio website zip ideas']);
  assert.equal(r.chats[0].files[0].fits, true);
  assert.equal(r.report.account, '0');
  await ask('portfolio website');
  assert.equal(count('search'), 1, 'without a question for files, the first clear match is enough');
});

test('a ZIP whose chat uses other words is offered too, and the best match stays first', async () => {
  // The real case: "simple portfolio zip", but the chat you meant is about a college website.
  const texts = { 1: 'portfolio zip simple', 2: 'a very simple website for college', 3: 'pasta recipe', 4: 'holiday' };
  const files = { 1: 'portfolio-ultimate.zip', 2: 'simple_college_website.zip', 3: 'pasta.pdf', 4: 'trip.zip' };
  const list = [2, 3, 4].map((n) => chat(n, ['', '', 'College site', 'Dinner', 'Trip'][n], 90 - n));
  site = { search: async () => [chat(1, 'Download Portfolio Zip', 5)], recent: async () => list,
    read: async (n) => { const k = Number(n.slice(6)); return { ...page(n, ''), turns: [{ role: 'You', text: `${texts[k]}\n[file: ${files[k]}]`, files: [{ name: files[k] }] }] }; } };
  for (const source of ['chatgpt', 'gemini']) {
    const r = await ask('simple portfolio zip', { source, files: true });
    assert.deepEqual(r.chats.map((c) => c.files[0].name), ['portfolio-ultimate.zip', 'simple_college_website.zip', 'trip.zip'], source);
    assert.ok(count('read') <= 5, 'inside the limit for one question');
  }
  site.recent = async () => error('rate_limit');
  assert.equal((await ask('simple portfolio zip', { files: true })).chats.length, 1, 'what was found is kept');
  site.recent = async () => assert.fail('only for questions about a kind of file');
  assert.equal((await ask('simple portfolio')).chats.length, 1);
});

test('"get the original pdf": the file you uploaded, not a PDF from another subject', async () => {
  // The real case: the COA chat has "1", "pdf" and "uploaded", which is three of the five words.
  const acm = 'can you give questions from the acm assignment i had uploaded';
  const coa = 'teach me module 1 of coa, I uploaded the notes';
  const upload = (n, name, more = {}) => ({ id: `file_0000000${n}`, name, size: 9, chat: '', ...more });
  const base = { search: async () => [chat(1, 'Teach COA Module 1', 9), chat(2, 'ACM Assignment Questions', 8)], recent: async () => [],
    read: async (n) => (n === id(1) ? { ...page(n, coa), turns: [{ role: 'You', text: `${coa}\n[file: COA_Unit_1_Notes.pdf]`, files: [{ id: 'coa', name: 'COA_Unit_1_Notes.pdf' }] }] } : page(n, acm)) };
  const get = async (files, request = 'ACM Assignment 1 pdf upload') => {
    site = { ...base, library: typeof files === 'function' ? files : async () => ({ files, next: null }) };
    const r = await ask(request, { source: 'chatgpt', message: 'can you also get the pdf? like the original pdf?' });
    assert.equal(r.type, 'done', r.text);
    assert.ok(count('read') + count('library') <= 10 && count('search') <= 8, 'inside the limit for one question');
    return r;
  };
  const pdfs = (r) => r.chats.map((c) => [c.title, c.strong, c.files.filter((f) => f.fits).map((f) => [f.name, !!f.maybe])]);
  const found = await get([upload(1, 'COA_Unit_1_Notes.pdf'), upload(2, 'ACM_Assignment1 (2).pdf'), upload(3, 'ACM Assignment.docx')]);
  assert.deepEqual(pdfs(found), [['ACM Assignment Questions', true, [['ACM_Assignment1 (2).pdf', false]]]]);
  assert.equal(count('library'), 1);
  // Its name says nothing, but it was uploaded in that chat.
  assert.deepEqual(pdfs(await get([upload(1, 'scan.pdf', { chat: id(2) }), upload(2, 'other.pdf')]))[0], ['ACM Assignment Questions', true, [['scan.pdf', false]]]);
  // Two that fit as well: you choose.
  assert.deepEqual(pdfs(await get([upload(1, 'ACM unit 2.pdf'), upload(2, 'ACM unit 3.pdf')]))[0][2], [['ACM unit 2.pdf', true], ['ACM unit 3.pdf', true]]);
  // Not there, or the library does not answer: the COA file is not called a match.
  for (const files of [[], async () => error('http_404'), async () => error('rate_limit')]) {
    const r = await get(files);
    assert.deepEqual(pdfs(r)[0], ['ACM Assignment Questions', true, []]);
    assert.ok(r.chats.slice(1).every((c) => !c.strong));
  }
  // A chat that does not say "1" either.
  const plain = await get([], 'ACM Assignment 7 pdf upload');
  assert.ok(plain.chats.slice(1).every((c) => !c.strong));
  // On the second page of the library.
  const paged = await get(async (from) => (from ? { files: [upload(5, 'acm-assignment-1.pdf')], next: null } : { files: [upload(1, 'x.pdf')], next: 'p2' }));
  assert.equal(pdfs(paged)[0][2][0][0], 'acm-assignment-1.pdf');
  // No chat about it at all.
  base.search = async () => [];
  const alone = await get([upload(2, 'Physics lab manual.pdf')], 'physics lab manual pdf');
  assert.deepEqual(pdfs(alone)[0], ['Files I uploaded', true, [['Physics lab manual.pdf', false]]]);
});

test('which kind of file you asked for', () => {
  for (const [query, message, type] of [['portfolio website zip', 'get the zip from gemini, add images and a pdf', 'ZIP'], ['portfolio website', 'get the zip and add some images', 'ZIP'],
    ['portfolio website', 'make it lively with images', ''], ['logo image', '', 'picture'], ['budget excel', '', 'spreadsheet'], ['notes', 'the pdf or the zip', ''], ['zipper jacket', '', ''], ['excel formula help', '', ''],
    ['google docs setup', '', ''], ['resume doc', '', 'Word'], ['portfolio', 'my portfolio but not the one with the zip', '']]) {
    assert.equal(fileType(query, message), type, query);
  }
  assert.ok(isType('A.ZIP', 'ZIP') && isType('picture', 'picture') && isType('picture of a cell', 'picture') && isType('image (2).png', 'picture'));
  assert.ok(!isType('zip.html', 'ZIP') && !isType('a.pdf', ''));
});

test('more layouts: folders in names, JSON inside a text, and entries without a number', () => {
  const link = (n) => `https://contribution.usercontent.google.com/download?c=${n}`;
  const files = new Map();
  globalThis.__acbCollect([JSON.stringify({ files: [['portfolio_template/index.html', 'text/html', link(1)]] }),
    [null, 3, 'portfolio_template/styles.css', null, null, 't', null, ['', link(2), '']], ['x', 'app/site.zip', 'application/zip'], [1, 'application/vnd.google-apps.document']], files, 0);
  assert.deepEqual([...files.values()].map((f) => f.name), ['index.html', 'styles.css']);
  assert.deepEqual([...files.gone], ['site.zip']);
});

test('the layout report shows where files are, but no names, texts or ids', () => {
  const secret = [[['c_SECRETID', 'my SECRET diary'], { 8: [['SECRET/site.zip', 'application/zip', 'TOKENSECRET', 7, 'https://files.example.google.com/SECRET123/x?SECRETless=1&id=SECRET']] },
    JSON.stringify([['SECRET.html', 1]]), 'see [x](sandbox:/mnt/SECRET)']];
  const out = globalThis.__acbLayout(secret).join('\n');
  assert.match(out, /\.0\.1\.8\.0\.0: .*<name>\.zip.*application\/zip.*text 11.*url files\.example\.google\.com\/…\?/);
  assert.match(out, /~json/);
  assert.match(out, /with sandbox:/);
  assert.doesNotMatch(out.replaceAll('SECRETless', ''), /SECRET|diary/);
  const busy = [Array.from({ length: 30 }, (_, i) => [`https://site${i}.example/`, i]), ['a.zip', 1]];
  assert.match(globalThis.__acbLayout(busy)[0], /<name>\.zip/, 'files come before ordinary links');
  assert.match(globalThis.__acbLayout([['nothing SECRET']])[0], /^no names or addresses: \[\["text 14"\]\]$/);
});

const NOW = new Date(2026, 11, 23, 15); // a Wednesday
test('times in a request', () => {
  const day = (ms) => new Date(ms).toLocaleDateString('en-CA');
  for (const [q, from, to, text] of [['yesterday', '2026-12-22', '2026-12-23', ''], ['last week', '2026-12-14', '2026-12-21', ''], ['budget from last month', '2026-11-01', '2026-12-01', 'budget'],
    ['budget app from march', '2026-03-01', '2026-04-01', 'budget app'], ['in may', '2026-05-01', '2026-06-01', ''], ['budget march 2025', '2025-03-01', '2025-04-01', 'budget'],
    ['5th of december logo', undefined], ['logo from 5th of december', '2026-12-05', '2026-12-06', 'logo'], ['since november', '2026-11-01', '2026-12-24', ''], ['2026-12-05', '2026-12-05', '2026-12-06', ''],
    ['last friday', '2026-12-18', '2026-12-19', ''], ['2 weeks ago', '2026-12-06', '2026-12-13', ''],
    // These are topics.
    ['march madness bracket', undefined], ['september 11 attacks', undefined], ['black friday', undefined], ['what may happen', undefined], ['cyberpunk 2077', undefined], ['2026-13-40', undefined]]) {
    const r = takeDates(q, NOW);
    assert.deepEqual([r.range && day(r.range.from), r.range && day(r.range.to), r.text], [from, to, text ?? q], q);
  }
  const range = { from: 10, to: 20 };
  assert.deepEqual([{ made: 12, used: 50 }, { made: 5, used: 25 }, { used: 25 }, {}, { used: 5 }, { made: 30, used: 40 }].map((c) => timeFit(c, range)), [2, 2, 1, 1, 0, 0]);
});

test('chats from a time: the list is read only as far back as needed', async () => {
  const at = (days) => (Date.now() - days * DAY) / DAY;
  const lists = { gemini: (account, from) => from, chatgpt: (from) => from };
  for (const source of ['gemini', 'chatgpt']) {
    site = { read: async (n) => page(n, 'hi'), list: async (...a) => {
      const from = lists[source](...a);
      if (from === 'p3') assert.fail('went too far back');
      return from ? { chats: [chat(4, 'Three days', at(3)), chat(5, 'A month', at(31))], next: 'p3' } : { chats: [chat(1, 'Pinned', at(400)), chat(2, 'Now', at(0)), chat(3, 'Two days', at(2))], next: 'p2' };
    } };
    const r = await ask('what did i do 2 days ago', { source });
    assert.deepEqual(r.chats.map((c) => c.title), ['Two days'], source);
    assert.equal(r.notes.length, 1);
  }
  site.list = async () => ({ chats: [chat(1, 'Old', at(400))], next: null });
  assert.deepEqual((await ask('yesterday')).chats, []);
  site.list = async () => error('direct_failed');
  assert.equal((await ask('yesterday')).code, 'no_dates');
});

test('a topic with a time: chats from then win, and it says so if there are none', async () => {
  const at = (days) => (Date.now() - days * DAY) / DAY;
  const list = [chat(1, 'Budget app new', at(0)), chat(2, 'Budget app then', at(2))];
  site = { search: async () => [{ ...list[0], used: undefined }, { ...list[1], used: undefined }], list: async () => ({ chats: list, next: null }), read: async (n) => page(n, 'budget app') };
  const r = await ask('budget app 2 days ago');
  assert.deepEqual([r.chats.map((c) => c.title), r.notes], [['Budget app then'], []]);
  list.pop();
  site.search = async () => list;
  const none = await ask('budget app 2 days ago');
  assert.equal(none.chats[0].title, 'Budget app new');
  assert.match(none.notes[0], /could not confirm/);
  site.list = async () => error('direct_failed');
  assert.equal((await ask('budget app 2 days ago')).chats.length, 1, 'searches without dates');
});

test('"not the one with the zip" and "not the react one"', async () => {
  const files = { 1: ['site.zip'], 2: ['notes.pdf'] };
  const titles = { 1: 'Portfolio in React', 2: 'Portfolio plain' };
  site = { search: async () => [1, 2].map((n) => chat(n, titles[n], n)), recent: async () => [], layout: () => [],
    read: async (n) => { const k = Number(n.slice(6)); return { ...page(n, ''), turns: [{ role: 'You', text: 'portfolio', files: files[k].map((name) => ({ name })) }] }; } };
  for (const q of ['portfolio but not the one with the zip', 'portfolio, not the react one']) {
    const r = await ask(q);
    assert.deepEqual([r.chats.map((c) => c.title), r.others, r.wanted, r.notes], [['Portfolio plain'], [], false, []], q);
  }
  titles[2] = 'Portfolio with React too';
  assert.match((await ask('portfolio but not the react one')).notes[0], /do not mean/, 'still shown, with a warning');
  assert.deepEqual(parseRequest('code not working').exclude, []);
});

test('a fourth topic is not skipped silently', async () => {
  site = { search: async (q) => [chat(q.length, `${q} chat`, 1)], read: async (n) => page(n, 'budget logo recipe') };
  const r = await ask('budget | logo | recipe | kayak | tent');
  assert.deepEqual(r.failed.map((f) => f.what), ['kayak, tent']);
  assert.match(r.failed[0].why, /Only 3/);
});

test('a chat that fits the second topic well is not called a weak match', async () => {
  site = { search: async () => [chat(1, 'Kitchen', 1)], recent: async () => [], read: async (n) => page(n, 'kitchen logo and one budget') };
  const r = await ask('budget app plan chart | kitchen logo');
  assert.equal(r.chats.length, 1);
  assert.equal(r.chats[0].strong, true);
});

test('the latest ZIP about a topic is the newest chat that has a ZIP', async () => {
  const zips = { 1: [], 2: [{ name: 'a.zip' }], 3: [{ name: 'b.zip' }] };
  site = { search: async () => [1, 2, 3].map((n) => chat(n, `Portfolio zip ${n}`, 100 - n)), recent: async () => [], layout: () => [],
    read: async (n) => ({ ...page(n, ''), turns: [{ role: 'You', text: 'portfolio zip', files: zips[Number(n.slice(6))] }] }) };
  const r = await ask('latest portfolio zip');
  assert.equal(r.chats[0].title, 'Portfolio zip 2');
});

test('"and zip it" is what you want back, not what to look for', () => {
  const REAL = 'can you get the latest website from chatgpt and make the ui btter and zip it and give it to me'; // what a user typed
  for (const [message, result] of [[REAL, 'ZIP'], ['get my notes from gemini and turn them into a pdf', 'PDF'], ['improve the site and give it to me as a zip', 'ZIP'], ['take the budget from claude and make a new excel file', 'spreadsheet'],
    ['get the html files and zip them', 'ZIP'], ['get my notes from gemini as a pdf', 'PDF'], ['get the notes in the pdf', ''], ['zip everything', 'ZIP'], ['get the portfolio zip from gemini', ''], ['get the zip from gemini, make the ui better and zip it again', ''], ['get the zip from gemini, add info and images', ''],
    ['get me the zip claude gave me', ''], ['send me the biology pdf from chatgpt', ''], ['', '']]) assert.equal(resultType(message), result, message);
  assert.deepEqual([fileType('latest college website zip', REAL), asksForFiles('latest college website zip', REAL), asksForFiles('latest website', REAL)], ['', true, true]);
  assert.equal(asksForFiles('biology notes pdf', 'get my biology notes and turn them into a pdf'), false);
  assert.equal(fileType('website zip', 'get the zip and zip it again'), 'ZIP');
});

test('the html file from the latest chat', async () => {
  const REAL = 'can u import the html file from my latest chatgpt chat'; // what a user typed
  assert.deepEqual([fileType('latest html file'), fileType('html file latest', REAL), fileType('html css help'), isType('a.HTM', 'HTML')], ['HTML', 'HTML', '', true]);
  const web = '<!DOCTYPE html>\n<html><body>Hi</body></html>';
  const reply = (text, ...files) => [{ role: 'You', text: 'a page please' }, { role: 'ChatGPT', text, files }];
  let turns = { 1: reply('no file'), 2: reply('here', { name: 'site.html' }) };
  const searched = [];
  site = { search: async (q) => { searched.push(q); return []; }, recent: async () => [chat(1, 'New', 9), chat(2, 'Older', 8), chat(3, 'Oldest', 7)], read: async (n) => ({ ...page(n, 'x'), ...(turns[Number(n.slice(6))] ? { turns: turns[Number(n.slice(6))] } : {}) }) };
  for (const q of ['latest html file', 'html file latest', 'latest html', 'latest file']) {
    const r = await ask(q, { source: 'chatgpt', message: REAL });
    assert.deepEqual(r.chats.filter((c) => c.files.length).map((c) => [c.title, c.files[0].name]), [['Older', 'site.html']], q);
  }
  assert.deepEqual(searched, [], 'opens the newest chats instead of searching for "html file"');
  // Only written in the answer: it becomes a file.
  turns = { 1: reply(`Old one:\n\`\`\`html\n<html>old</html>\n\`\`\`\nNew:\n\`\`\`html\n${web}\n\`\`\`\nEnjoy`) };
  const r = await ask('latest html file', { source: 'chatgpt', message: REAL });
  assert.deepEqual(r.chats.map((c) => [c.title, c.files[0].name, c.files[0].text, c.files[0].fits]), [['New', 'index.html', web, true]]);
  assert.equal(codeFiles([{ role: 'ChatGPT', text: `[canvas: page]\n${web}` }], [])[0].text, web);
  assert.deepEqual(codeFiles([{ role: 'You', text: `\`\`\`html\n${web}\n\`\`\`` }, { role: 'ChatGPT', text: '```html\n<b>bit</b>\n```' }], []), [], 'not what you pasted, and not a small piece');
});

const css = (color, n = 12) => Array.from({ length: n }, (_, i) => `.${color}-${i} { color: ${color}; }`).join('\n');
const block = (language, text) => `\`\`\`${language}\n${text}\n\`\`\``;

test('code written in an answer gets a file name', () => {
  const names = (text) => codeIn(text).map((f) => f.name);
  const long = css('red');
  assert.deepEqual(codeIn(`Here:\n${block('css', long)}\nSave this as main.css in the same folder as your index.html.`), [{ name: 'main.css', text: long }], 'named after the code');
  assert.deepEqual(names(`### 1. \`index.html\`\n${block('html', `<!DOCTYPE html>\n<html></html>`)}\n### 2. css/theme.css\n${block('css', long)}\n**app.js**\n${block('javascript', long)}`), ['index.html', 'theme.css', 'app.js'], 'named before the code');
  assert.deepEqual(names(`${block('css title="a.css"', long)}\n${block('js', `// src/b.js\n${long}`)}\n${block('', `/* c.css */\n${long}`)}`), ['a.css', 'b.js', 'c.css'], 'named inside');
  assert.deepEqual(names(`${block('css', long)}\n${block('python', long)}\n${block('jsx', long)}`), ['style.css', 'code.py', 'App.jsx'], 'not named');
  assert.deepEqual(names(`With Node.js you can do this:\n${block('js', long)}\nCreate style.css and link it from index.html:\n${block('css', long)}`), ['script.js', 'style.css']);
  assert.deepEqual(names(`Your folder with index.html:\n${block('', 'site/\n├── index.html\n├── style.css\n├── script.js\n└── img/\n    └── a.png')}\n${block('bash', long)}\n${block('css', '.a { color: red; }')}\n${block('json', long)}`), [], 'a folder tree, commands and small examples are not files');
  assert.deepEqual(names(`${block('json', long).replace('json', 'json package.json')}`), ['package.json']);
  assert.deepEqual(names(`Base:\n${block('css', long)}\nPhones:\n${block('css', css('blue'))}\nAll of it again:\n${block('css', `${long}\n.b { top: 0; }`)}`), ['style.css', 'style-2.css', 'style.css'], 'two parts, and a new version');
  assert.equal(codeIn(`1. Do this:\n   \`\`\`css\n${long.replace(/^/gm, '   ')}\n   \`\`\``)[0].text, long, 'inside a list');
  assert.equal(codeIn(`\`\`\`css\n${long}`)[0].text, long, 'the answer was cut off');
  assert.equal(codeIn(`\`\`\`\`md notes.md\n${long}\n${block('css', 'x')}\n\`\`\`\``)[0].text, `${long}\n${block('css', 'x')}`, 'code inside code');
});

test('several versions of a file, and several files with the same name', () => {
  const say = (text, files) => ({ role: 'Gemini', text, files });
  const you = (text) => ({ role: 'You', text });
  const list = (turns, words = [], real = []) => codeFiles(turns, words, false, real).map((f) => [f.name, f.text, f.old ? 'old' : f.other ? 'other' : '']);
  const first = css('red', 40);
  const second = `${first}\n.new { top: 1px; }`;
  assert.deepEqual(list([you('dmart css'), say(block('css', first)), you('add new'), say(block('css', second))]), [['style.css', second, ''], ['style.css', first, 'old']]);
  const bit = css('red', 9);
  assert.deepEqual(list([you('dmart css'), say(block('css', first)), you('only the change'), say(block('css', bit))]), [['style.css', first, ''], ['style.css', bit, 'old']], 'a few changed lines are not the whole file');
  const other = css('blue', 30);
  const two = [you('dmart css'), say(block('css', first)), you('calculator css'), say(block('css', other))];
  assert.deepEqual(list(two, ['dmart']), [['style.css', first, ''], ['style.css', other, 'other']], 'the one you asked about');
  assert.deepEqual(list(two), [['style.css', other, ''], ['style.css', first, 'other']], 'otherwise the newest');
  assert.deepEqual(list(two, [], [{ name: 'main.css', turn: 0 }]), [['style.css', other, '']], 'a real file replaces the text it came with, not newer text');
  assert.deepEqual(list(two, [], [{ name: 'x.css', mine: true, turn: 1 }]).length, 2, 'a file you uploaded does not');
});

test('the CSS Gemini wrote with a page from ChatGPT is found', async () => {
  const REAL = 'can you get the css file from gemini and combine it with the html file'; // what a user typed
  assert.deepEqual([fileType('DMart website CSS file', REAL), fileType('html and css files dmart'), fileType('dmart website', REAL), fileType('style.css dmart'), fileType('python script budget'), fileType('make a div red css'), fileType('css grid help'), fileType('nodejs setup', 'node.js help from claude'), fileType('app.js calculator')],
    ['CSS', '', '', 'CSS', 'Python', '', '', '', 'JavaScript']);
  for (const q of ['latest code', 'latest update', 'latest']) assert.equal(parseRequest(q).mode, 'recent', q);
  assert.deepEqual(parseRequest('latest website code').words, ['website', 'code']);
  assert.equal(asksForFiles('html and css files dmart'), true);
  assert.equal(resultType('get my dmart page from chatgpt and make a css file for it'), 'CSS');
  const dmart = css('red', 40);
  const turns = [{ role: 'You', text: 'make a calculator' }, { role: 'Gemini', text: `1. index.html\n${block('html', '<!DOCTYPE html>\n<html>calculator</html>')}\n2. style.css\n${block('css', css('blue', 20))}` },
    { role: 'You', text: 'make a css file for my DMart website from chatgpt' }, { role: 'Gemini', text: '[[chatgpt: DMart website]]' },
    { role: 'You', text: 'Results from my ChatGPT chats for “DMart website”\nOLD PASTE' }, { role: 'Gemini', text: `Here is the style.css:\n${block('css', dmart)}\nSave this as style.css.` },
    { role: 'You', text: 'thanks' }, { role: 'Gemini', text: '[[chatgpt: something else]]' }, { role: 'You', text: 'Results from my ChatGPT chats for “something else”' }, { role: 'Gemini', text: 'only repeats it' }];
  site = { search: async () => [chat(1, 'JavaScript Calculator Web App Design', 1)], read: async (n) => ({ ...page(n, ''), turns, gone: ['1. index.html', '2. style.css', 'style.css', 'extra.css', '3. script.js'] }) };
  const r = await ask('DMart website CSS file', { message: REAL });
  assert.equal(r.fileType, 'CSS');
  assert.deepEqual(r.chats[0].files.map((f) => [f.name, f.fits, f.text === dmart, !!f.other]), [['style.css', true, true, false], ['style.css', true, false, true], ['index.html', false, false, false]]);
  assert.deepEqual(r.chats[0].gone, ['extra.css'], 'not the ones that were found, or other kinds');
  assert.match(r.chats[0].excerpt, /make a css file for my DMart website/);
  assert.doesNotMatch(r.chats[0].excerpt, /OLD PASTE|only repeats it|\[\[/);
  assert.equal(toExchanges(turns).length, 3, 'the question and the answer that made something stay');
});

test('many ways to ask for a new ZIP, and for one that exists', () => {
  const REAL = 'can bundle everything up and fix the bugs and finally make zip for the bulletin board website take the files from gemini'; // what a user typed
  for (const m of [REAL, 'take the files from gemini and make zip', 'make zip file of my site from gemini', 'get everything from gemini and give me zip', 'zip my portfolio website from gemini', 'zip up the bulletin board website from gemini',
    'get the files from gemini then zip', 'create zip with all the files', 'get the site from gemini and finally send me a zip']) {
    assert.deepEqual([resultType(m), fileType('bulletin board website', m), asksForFiles('bulletin board website', m)], ['ZIP', '', true], m);
  }
  for (const m of ['get the zip from gemini', 'get my portfolio zip from gemini', 'find the zip claude made', 'make the zip from gemini better', 'open gemini and give me the zip from my site', 'get the latest zip my website from gemini', 'go to gemini and give me a zip from there']) {
    assert.deepEqual([resultType(m), fileType('bulletin board website', m)], ['', 'ZIP'], m);
  }
  assert.equal(resultType('make pdf from my gemini notes'), 'PDF');
  assert.equal(resultType('get my site from gemini and make images bigger'), '');
});

test('"3 random images" are pictures from any chat, not a search for the word "random"', async () => {
  const kind = (q, m) => { const type = fileType(q, m); const t = aboutTime(parseTasks(q)[0], type); return [t.mode, t.any || false, t.words.join(' '), amountOf(q, m, type)?.n ?? 0]; };
  for (const [q, want] of Object.entries({ '3 random images': ['recent', true, '', 3], 'some images': ['recent', true, '', 3], 'a random image': ['recent', true, '', 1], 'a couple of images': ['recent', true, '', 2],
    'all the images': ['recent', true, '', 0], 'my last 3 images': ['recent', false, '', 3], '2 random pdfs': ['recent', true, '', 2], 'latest image': ['recent', false, '', 0], '5 photos from yesterday': ['recent', false, '', 5],
    'random photos of cats': ['search', false, 'photos cats', 3], '3 images of cats': ['search', false, 'images cats', 3], 'the doomsday image': ['search', false, 'doomsday image', 0],
    'iphone 15 photos': ['search', false, 'iphone 15 photos', 0], 'random forest pdf': ['search', false, 'random forest pdf', 0] })) assert.deepEqual(kind(q), want, q);
  assert.deepEqual(amountOf('random images', 'can you get me 5 random images from gemini', 'picture'), { n: 5, random: true });
  assert.equal(amountOf('logo image', 'get the logo image from gemini and make 3 images', 'picture'), null, 'those are for later');

  const picture = (n) => ({ name: 'picture', url: `https://lh3.googleusercontent.com/${n}`, picture: true });
  const read = [];
  site = { search: async () => { throw new Error('nothing to search for'); }, recent: async () => [chat(1, 'Maths help', 9), chat(2, 'Poem', 8), chat(3, 'Shop', 7), chat(4, 'Essay', 6), chat(5, 'Recipe', 5), chat(6, 'Cricket Image Generation', 4), chat(7, 'Logo picture', 3)],
    read: async (n) => { read.push(n); return page(n, 'hello', n === id(6) || n === id(7) ? { turns: [{ role: 'You', text: 'draw', files: [] }, { role: 'Gemini', text: 'here', files: [picture(n), picture(`${n}b`)] }] } : {}); } };
  const r = await ask('3 random images', { message: 'mr octi can you get me 3 random images from gemini' });
  assert.equal(r.type, 'done', r.text);
  assert.deepEqual(r.chats.map((c) => [c.title, c.files.length]), [['Cricket Image Generation', 2], ['Logo picture', 2]]);
  assert.deepEqual([r.amount, r.fileType, r.several], [{ n: 3, random: true }, 'picture', true]);
  assert.ok(read.length <= 5, 'no more chats than before');
});

test('ChatGPT and Claude: chats that were deleted do not end the search', async () => {
  for (const source of ['chatgpt', 'claude']) {
    site = { search: async () => [1, 2, 3].map((n) => chat(n, 'Doomsday movie', 5)),
      read: async (n) => (n === id(3) ? page(n, 'the doomsday movie comes out in december') : error('http_404')) };
    const r = await ask('doomsday movie', { source });
    assert.equal(r.type, 'done', r.text);
    assert.deepEqual([r.chats.map((c) => c.strong), r.others], [[true], []], source);
  }
});

test('small pictures for the box: made small where they are, several at a time, and one that fails is skipped', async () => {
  const asked = [];
  let now = 0;
  let most = 0;
  const preview = async (f) => {
    asked.push(f.id);
    most = Math.max(most, ++now);
    await new Promise((r) => setTimeout(r, 20));
    now--;
    if (f.id === 'gone') error('file_gone');
    if (f.id.startsWith('limit')) error('rate_limit');
    return `small ${f.id}`;
  };
  site = { filePreview: preview };
  const { filePreview } = globalThis.__acbDownload;
  globalThis.__acbDownload.filePreview = preview;
  const get = (...files) => new Promise((resolve) => {
    const port = open('previews');
    port.got = (m) => { if (m.type === 'end') resolve(Object.fromEntries(port.sent.slice(0, -1).map((p) => [p.i, p.data]))); };
    port.say({ files: files.map((f) => ({ from: 'chatgpt', ...f })) });
  });
  try {
    assert.deepEqual(await get({ id: 'a' }, { id: 'gone' }, { id: 'huge', size: 5e7 }, { id: 'b' }), { 0: 'small a', 3: 'small b' });
    assert.deepEqual(asked, ['a', 'gone', 'b'], 'very large pictures are not loaded');
    assert.equal(most, 2, 'two at a time from ChatGPT');
    asked.length = 0;
    assert.deepEqual(await get({ id: 'limit1' }, { id: 'limit2' }, { id: 'c' }, { id: 'd', from: 'gemini' }, { id: 'e', web: 'https://images.openai.com/x' }), { 3: 'small d', 4: 'small e' });
    assert.ok(!asked.includes('c'), 'a limit stops that site, and only that one');
  } finally { globalThis.__acbDownload.filePreview = filePreview; }
});

test('a Gemini picture: the small version is asked for, and after a timeout the next address is tried', async () => {
  const { filePreview } = globalThis.__acbDownload;
  const [oldFetch, oldSmall] = [globalThis.fetch, globalThis.__acbFiles.small];
  const asked = [];
  globalThis.__acbFiles.small = async (blob) => `${blob.type} ${blob.size}`;
  globalThis.fetch = async (url) => {
    asked.push(String(url));
    if (asked.length === 1) throw new DOMException('signal timed out', 'TimeoutError'); // its code is a number
    return new Response('abc', { headers: { 'content-type': 'image/png' } });
  };
  try {
    const url = 'https://lh3.googleusercontent.com/gg/abc=s1024-rj';
    assert.equal(await filePreview({ url, name: 'picture', picture: true }), 'image/png 3');
    assert.deepEqual(asked, ['https://lh3.googleusercontent.com/gg/abc=s160', url]);
  } finally { globalThis.fetch = oldFetch; globalThis.__acbFiles.small = oldSmall; }
});

test('working on a website needs its files, also if you do not say "file"', async () => {
  const REAL = 'make the CSS of the portfolio website which chatgpt created'; // what a user typed
  for (const yes of [REAL, 'can you fix my budget app from gemini', 'get the landing page from claude', 'continue the game we made in chatgpt']) assert.ok(asksForCode(yes), yes);
  for (const no of ['what did we decide about the website?', 'how does my app work', 'get my biology notes', 'when did I make the website', '']) assert.ok(!asksForCode(no), no);
  site = { search: async () => [chat(1, 'Portfolio website', 5)], recent: async () => [], read: async (n) => ({ ...page(n, 'portfolio website'), turns: [{ role: 'ChatGPT', text: 'portfolio website', files: [{ name: 'index.html' }] }] }) };
  const r = await ask('portfolio website', { source: 'chatgpt', message: REAL });
  assert.deepEqual([r.wanted, r.code, r.chats[0].files[0].name], [false, true, 'index.html']);
});

test('the real case: three new files, an old ZIP in the same chat, and a chat the search does not know yet', async () => {
  const f = (name) => ({ name });
  const said = (text, ...files) => [{ role: 'You', text: 'a simple college website' }, { role: 'ChatGPT', text, files }];
  const turns = { 1: said('zip', f('simple_college_website.zip')), 2: [...said('zip', f('simple-college-website.zip')), ...said('separate', f('index.html'), f('style.css'), f('script.js'))] };
  const searched = [];
  site = { search: async (q) => { searched.push(q); return [chat(1, 'Simple College Website', 50)]; }, recent: async () => [chat(2, 'Build Simple Website', 90), chat(3, 'Pasta', 95)],
    read: async (n) => ({ ...page(n, ''), turns: turns[Number(n.slice(6))] || assert.fail('not about this') }) };
  const r = await ask('latest college website zip', { source: 'chatgpt', message: 'can you get the latest website from chatgpt and make the ui btter and zip it and give it to me' });
  assert.deepEqual([r.fileType, r.wanted, r.chats[0].title], ['', true, 'Build Simple Website']);
  assert.ok(searched.every((q) => !/zip/.test(q)));
  assert.deepEqual(r.chats[0].files.map((x) => [x.name, x.turn, x.mine]).sort(), [['index.html', 1, false], ['script.js', 1, false], ['simple-college-website.zip', 0, false], ['style.css', 1, false]]);
});

test('"latest" looks inside newer chats, within the limits, and keeps what it has if the site wants a break', async () => {
  const list = [2, 3, 4, 5, 6, 7, 8].map((n) => chat(n, `Website ${n}`, 50 + n));
  let read = async (n) => page(n, 'college website', { used: undefined });
  site = { search: async () => [chat(1, 'College website', 50)], recent: async () => list, read: (n) => read(n) };
  assert.equal((await ask('latest college website')).chats[0].title, 'Website 8');
  assert.ok(count('read') <= 5 && count('search') + count('recent') <= 4, JSON.stringify(calls.map(([m]) => m)));
  read = async (n) => (n === id(1) ? page(n, 'college website') : error('rate_limit', 'slow down'));
  const r = await ask('latest college website');
  assert.deepEqual([r.type, r.chats[0].title, count('read')], ['done', 'College website', 2]);
  site.recent = async () => error('broken');
  assert.equal((await ask('latest college website')).report.route, 'direct', 'a failed extra does not switch to the slow way');
});

test('a very long text is not cut off without a way to get all of it', async () => {
  assert.deepEqual([shares([100, 9000, 200], 3000), shares([9000, 9000], 3000), shares([5], 3000)], [[100, 2700, 200], [1500, 1500], [5]]);
  const essay = (n) => `dragon story ${'word '.repeat(n)}THE END`;
  const story = (n, more = []) => [{ role: 'You', text: 'write a dragon story' }, { role: 'ChatGPT', text: essay(n) }, ...more];
  const small = [{ role: 'You', text: 'dragon story idea' }];
  let long = 2500;
  site = { search: async () => [chat(1, 'Dragon story', 5), chat(2, 'Dragon story idea', 4), chat(3, 'Dragon story title', 3)],
    read: async (n) => ({ ...page(n, ''), turns: n === id(1) ? story(long) : small }) };
  const main = (r) => r.chats.find((c) => c.title === 'Dragon story');
  let c = main(await ask('dragon story', { source: 'chatgpt' }));
  assert.ok(c.excerpt.endsWith('THE END') && !c.full, 'a text of 12,500 characters fits, also next to other chats');
  long = 30000;
  c = main(await ask('dragon story', { source: 'chatgpt' }));
  assert.ok(c.excerpt.length <= 16000 && c.cut && c.full.endsWith('THE END') && c.full.length > 150000);
  // Many short messages: nothing you need is cut, so the file is only offered, unless you ask for the whole chat.
  site.read = async (n) => ({ ...page(n, ''), turns: n === id(1) ? [...Array.from({ length: 60 }, () => ({ role: 'You', text: 'other '.repeat(80) })), ...story(20)] : small });
  c = main(await ask('dragon story', { source: 'chatgpt' }));
  assert.deepEqual([c.cut, c.full.length > 20000], [false, true]);
  assert.equal(main(await ask('dragon story', { source: 'chatgpt', message: 'get the whole chat about my dragon story' })).cut, true);
});

test('the last question of a very long chat arrives whole, from the right place', async () => {
  // A user got half a formula: "\\frac{\\partial…"
  const q = (n) => [{ role: 'You', text: n === 1 ? 'here is my ACM assignment, solve question 1' : `now question ${n}` },
    { role: 'ChatGPT', text: `Answer ${n}.\n\n${'Some explanation of this step.\n\n'.repeat(90)}2. Chain rule\n\n\\[\n\\frac{\\partial L}{\\partial w} = ${n}\n\\]\n\nEND ${n}` }];
  let turns = Array.from({ length: 30 }, (_, i) => q(i + 1)).flat();
  site = { search: async () => [chat(1, 'ACM assignment', 5), chat(2, 'ACM assignment ideas', 9), chat(3, 'ACM assignment rules', 8)], read: async (n) => ({ ...page(n, ''), turns: n === id(1) ? turns : [{ role: 'You', text: `acm assignment ${'notes. '.repeat(3000)}` }] }) };
  const get = async (m, request) => (await ask(request, { source: 'chatgpt', message: m })).chats.find((c) => c.title === 'ACM assignment');
  const whole = (text) => { // every formula and answer that starts also ends
    assert.equal(text.split('\\[').length, text.split('\\]').length);
    assert.equal((text.match(/Answer \d/g) || []).length, (text.match(/END \d/g) || []).length);
  };
  const m = 'get me the last question of from the acm assignment';
  for (const request of ['acm assignment last question', 'acm assignment', 'last question acm assignment']) {
    const c = await get(m, request);
    assert.ok(c, request);
    assert.match(c.excerpt, /now question 30[^]*= 30\n\\\]\n\nEND 30$/, request);
    assert.match(c.excerpt, /here is my ACM assignment/, 'and where the assignment was explained');
    assert.deepEqual([c.cut, c.short, c.excerpt.length <= 16000], [false, undefined, true]);
    whole(c.excerpt);
  }
  const first = await get('what was the first question of my acm assignment', 'acm assignment first question');
  assert.match(first.excerpt, /^You: here is my ACM assignment[^]*END 1/);
  const other = await get('explain my acm assignment', 'acm assignment');
  whole(other.excerpt);
  assert.ok(other.short.length <= 2500 && other.short.length > 500);
  // One answer that is too long by itself: cut after a paragraph, and the whole chat is offered as a file.
  turns = [...q(1), { role: 'You', text: 'now question 2' }, { role: 'ChatGPT', text: 'Step.\n\n\\[\nx = \\frac{1}{2}\n\\]\n\n'.repeat(1500) }];
  const long = await get(m, 'acm assignment last question');
  assert.equal(long.cut, true);
  assert.match(long.excerpt, /now question 2/);
  assert.match(long.excerpt, /\[…\][^]*\\\]\s*$/, 'the end of it');
  // One answer to the whole assignment, and a question by its number.
  const all = Array.from({ length: 20 }, (_, i) => `## Question ${i + 1}\n\nAnswer ${i + 1}. ${'Some explanation here.\n\n'.repeat(90)}END ${i + 1}`).join('\n\n');
  turns = [{ role: 'You', text: 'solve my ACM assignment, all questions' }, { role: 'ChatGPT', text: all }];
  assert.match((await get(m, 'acm assignment last question')).excerpt, /^You: solve my ACM assignment[^]*\[…\][^]*Answer 20\. [^]*END 20$/);
  for (const [text, request] of [['get question 15 of my acm assignment', 'acm assignment question 15'], ['get the 15th question from the acm assignment', 'acm assignment'], ['q15 of acm assignment', 'acm assignment q15']]) {
    const { excerpt } = await get(text, request);
    assert.match(excerpt, /^You: solve my ACM[^]*Question 15\n[^]*END 15/, text);
    assert.ok(excerpt.length <= 16000);
  }
  turns = Array.from({ length: 30 }, (_, i) => q(i + 1)).flat();
  const nth = await get('get question 22 of my acm assignment', 'acm assignment question 22');
  assert.match(nth.excerpt, /now question 22[^]*END 22/);
  assert.doesNotMatch(nth.excerpt, /END (21|23|30)/, 'and not the others');
  whole(long.excerpt);
});

test('what someone likes: "loves" is the same, "something like this" is not', async () => {
  // A user asked what a friend likes. The chat said "loves", and chats with "like" in them came back instead, with their pictures.
  for (const m of ['what does vedant like', 'what vedant likes', 'whats vedants favorite fruit', 'tell me the things vedant loves']) assert.ok(asksTaste(m), m);
  for (const m of ['what does the app look like', 'make a website like apple', 'get the logo from chatgpt', 'what did we do yesterday']) assert.ok(!asksTaste(m), m);
  const has = (text) => matchedWords(text, ['vedant', 'likes']).length;
  assert.deepEqual([has('vedant loves apple'), has('vedant really like apples'), has('A poster for Vedant, something like this'), has('My favourite, says Vedant')], [2, 2, 1, 2]);
  assert.deepEqual(parseRequest('what does the app look like').words.includes('likes'), false);

  const wrong = Array.from({ length: 8 }, (_, i) => chat(i + 10, `Poster ${i}`, 50 + i, { snippet: 'Vedant, something like this' }));
  const text = { [id(1)]: 'vedant loves apple\nhe is my firend' };
  const long = `A poster for Vedant, something like this. ${'More about the poster. '.repeat(60)}I would love to help.`;
  const read = async (n) => page(n, text[n] || long);
  const right = chat(1, 'Apple question', 90);
  for (const [name, search, recent] of [['the site finds it', async (q) => (/loves|^vedant$/.test(q) ? [...wrong, right] : wrong), []], ['it is too new for the search', async () => wrong, [right, ...wrong]]]) {
    site = { search, recent: async () => recent, read };
    for (const source of ['chatgpt', 'claude', 'gemini']) for (const [request, message] of [['vedant likes', 'what vedant likes in chatgpt'], ['vedant', 'what does vedant like, check chatgpt'], ['vedant favorite things', 'find what vedant likes']]) {
      if (request.includes('things') && source !== 'chatgpt') continue;
      const r = await ask(request, { source, message });
      if (name === 'the site finds it' && source !== 'chatgpt' && r.chats[0].title !== right.title) { assert.ok(!r.chats[0].strong); continue; } // it may read only a few
      assert.deepEqual([r.chats[0].title, r.chats[0].strong], [right.title, true], `${name}, ${source}: ${request}`);
      assert.match(r.chats[0].excerpt, /loves apple/);
    }
  }
  // Nobody said it: it does not pretend to know.
  site = { search: async () => wrong, recent: async () => wrong, read };
  assert.ok((await ask('vedant likes', { source: 'chatgpt', message: 'what does vedant like' })).chats.every((c) => !c.strong));
});

test('Mr Octi: new people meet him in ChatGPT, and he can check whether your chats can be read', async () => {
  const opened = [];
  const notes = [];
  const { create } = chrome.tabs;
  const { executeScript } = chrome.scripting;
  chrome.tabs.create = async ({ url }) => { opened.push(url); };
  chrome.scripting.executeScript = async ({ args }) => { notes.push(args?.[0]); };
  listeners.installed({ reason: 'update', previousVersion: '0.22.0' });
  listeners.installed({ reason: 'install' });
  await wait(20);
  Object.assign(chrome.tabs, { create });
  Object.assign(chrome.scripting, { executeScript });
  assert.deepEqual(notes, ['Mr Octi was updated.', 'Mr Octi is here.'], 'pages that were already open');
  assert.deepEqual(opened, ['https://chatgpt.com/']);
  const health = (which) => new Promise((resolve) => { listeners.messages.forEach((f) => f({ type: 'health', site: which }, { tab: { id: 1, url: 'https://gemini.google.com/u/2/app' } }, resolve)); });
  for (const which of ['chatgpt', 'gemini', 'claude']) {
    const { get } = chrome.tabs;
    chrome.tabs.get = async () => ({ id: 1, status: 'complete', url: { chatgpt: 'https://chatgpt.com/', gemini: 'https://gemini.google.com/app', claude: 'https://claude.ai/new' }[which] });
    site = { recent: async () => [] };
    assert.deepEqual(await health(which), { ok: true }, which);
    if (which === 'gemini') assert.deepEqual(calls.at(-1), ['recent', 2], 'the account of that tab');
    site = { recent: async () => { throw Object.assign(new Error('Log in first.'), { code: 'login' }); } };
    assert.deepEqual(await health(which), { ok: false, error: 'Log in first.' }, which);
    chrome.tabs.get = get;
  }
});

test('a place in a chat is not a time', () => {
  const p = (t) => { const r = parseRequest(t); return [r.mode, r.words.join(' '), r.order, r.place]; };
  assert.deepEqual(p('last question of the acm assignment'), ['search', 'acm assignment', undefined, 'last']);
  assert.deepEqual(p('last acm question'), ['search', 'acm', undefined, 'last']);
  assert.deepEqual(p('last 3 messages of my budget chat'), ['search', 'budget', undefined, 'last']);
  assert.deepEqual(p('second question of acm assignment'), ['search', 'acm assignment', undefined, '2']);
  assert.deepEqual(p('iphone 15 problems'), ['search', 'iphone 15 problems', undefined, '']);
  assert.deepEqual(p('last acm assignment question'), ['search', 'acm assignment', undefined, 'last']);
  assert.deepEqual(p('latest chat about calculus problem'), ['search', 'calculus problem', 'newest', '']);
  assert.equal(p('first year physics question')[3], '');
  assert.equal(placeIn('answer my last question using the notes from gemini'), '');
  assert.equal(placeIn('answer the last question of my acm chat'), 'last');
  assert.deepEqual(p('last question'), ['recent', '', undefined, 'last']);
  assert.deepEqual(p('last question of my latest budget chat'), ['search', 'budget', 'newest', 'last']);
  assert.deepEqual(p('my latest budget chat'), ['search', 'budget', 'newest', '']);
  assert.deepEqual(p('the last of us part 2').slice(0, 1).concat(p('the last of us part 2')[3]), ['search', '']);
  assert.deepEqual([placeIn('answer my last question'), placeIn('get the last question i asked claude'), placeIn('what did we do last week')], ['', 'last', '']);
});

test('long texts are cut quickly, also when they are one line or all code', () => {
  for (const text of ['acm'.repeat(300000), `\`\`\`js\n${'const acm = 1;\n'.repeat(60000)}\`\`\``, 'an acm $$ x $$ thing. '.repeat(40000)]) {
    const at = Date.now();
    const { length } = pick([text], ['acm'], 16000).text;
    assert.ok(length <= 16000 && length > 10000, `${length}`);
    assert.ok(Date.now() - at < 5000, `${Date.now() - at} ms`);
  }
});

test('results wait in memory for the tab that goes back, once', async () => {
  const kept = {};
  const old = chrome.storage.session;
  chrome.storage.session = { set: async (o) => { Object.assign(kept, o); }, get: async (k) => ({ [k]: kept[k] }), remove: async (k) => { delete kept[k]; } };
  const tell = (msg, tab) => new Promise((resolve) => { if (!listeners.messages.some((f) => f(msg, { tab: { id: tab } }, resolve))) resolve('nobody'); });
  try {
    assert.equal(await tell({ type: 'keep', results: { path: '/c/1', text: 'hello', files: [] } }, 5), true);
    assert.equal(await tell({ type: 'take' }, 6), null, 'not for another tab');
    assert.equal((await tell({ type: 'take' }, 5)).text, 'hello');
    assert.equal(await tell({ type: 'take' }, 5), null);
    await tell({ type: 'keep', results: { path: '/c/1', text: 'late' } }, 5);
    kept.kept5.at -= 61000;
    assert.equal(await tell({ type: 'take' }, 5), null, 'too old');
    assert.deepEqual(kept, {});
  } finally { chrome.storage.session = old; }
});

test('when more than one file is meant', () => {
  for (const [message, several] of [['get both zips', true], ['all my zip files', true], ['get all of them', true], ['get the zip, add images and fix all bugs', false], ['get the zip and add some images', false], ['zip please, make every page nicer', false]]) {
    assert.equal(wantsSeveral('portfolio', message, 'ZIP'), several, message);
  }
  assert.equal(wantsSeveral('logo images', '', 'picture'), true);
  assert.ok(asksForFiles('portfolio', 'send me the files') && !asksForFiles('excel formula help'));
});

test('text from the start or the end stays inside the limit', () => {
  const list = ['A'.repeat(300), 'Z'.repeat(300)];
  assert.match(pick(list, [], 100, { fromStart: true }).text, /^A{99}…$/);
  assert.match(pick(list, [], 100).text, /^…Z{99}$/);
});
