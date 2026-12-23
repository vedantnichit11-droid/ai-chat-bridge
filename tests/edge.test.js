// Unusual requests and things going wrong. Runs background.js against a fake browser where Gemini and
// ChatGPT answer directly.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseTasks, parseRequest, fileType, isType, asksForFiles, wantsSeveral } from '../lib/text.js';
import { takeDates, timeFit } from '../lib/dates.js';
import { passages } from '../lib/find.js';
import '../sites/gemini-files.js';

const DAY = 86400000;
const listeners = {};
const on = (name) => ({ addListener: (f) => { listeners[name] = f; } });
let site; // { method: (...args) => value }, for the site being asked
let calls = [];
let home;
globalThis.chrome = {
  storage: { local: { get: async () => ({ accounts: { 1: { name: 'Asha', email: 'asha@example.com' } } }) }, session: { get: async () => ({}), set: async () => {} } },
  runtime: { onInstalled: on('installed'), onConnect: on('connect'), onMessage: on('message') },
  tabs: {
    query: async ({ url }) => { home = url.replace('*', ''); return [{ id: 1, status: 'complete' }]; },
    get: async () => ({ id: 1, status: 'complete', url: home }),
    create: async () => { throw new Error('no page should be opened'); },
    remove: async () => {},
  },
  scripting: { executeScript: async ({ args }) => {
    if (!args) return [{}];
    const [, method, a] = args;
    calls.push([method, ...a]);
    try { return [{ result: { ok: true, value: await site[method](...a) } }]; } catch (e) { return [{ result: { ok: false, code: e.code, error: e.message } }]; }
  } },
};
await import('../background.js');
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
  const html = readFileSync(new URL('../welcome.html', import.meta.url), 'utf8');
  for (const [name, word] of [['forChatGPT', 'gemini'], ['forGemini', 'chatgpt'], ['forClaude', 'chatgpt']]) {
    const text = html.match(new RegExp(`<template id="${name}">([^]*?)</template>`))[1];
    assert.ok(text.length < 1700, `${name} is ${text.length} long`);
    assert.doesNotMatch(text, /[<>&]/);
    if (name === 'forGemini') { // Gemini refuses the long one
      assert.ok(text.length < 800, `${text.length} long`);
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

test('which kind of file you asked for', () => {
  for (const [query, message, type] of [['portfolio website zip', 'get the zip from gemini, add images and a pdf', 'ZIP'], ['portfolio website', 'get the zip and add some images', 'ZIP'],
    ['portfolio website', 'make it lively with images', ''], ['logo image', '', 'picture'], ['budget excel', '', 'spreadsheet'], ['notes', 'the pdf or the zip', ''], ['zipper jacket', '', ''], ['excel formula help', '', ''],
    ['google docs setup', '', ''], ['resume doc', '', 'Word'], ['portfolio', 'my portfolio but not the one with the zip', '']]) {
    assert.equal(fileType(query, message), type, query);
  }
  assert.ok(isType('A.ZIP', 'ZIP') && isType('picture', 'picture') && isType('image (2).png', 'picture'));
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

test('when more than one file is meant', () => {
  for (const [message, several] of [['get both zips', true], ['all my zip files', true], ['get all of them', true], ['get the zip, add images and fix all bugs', false], ['get the zip and add some images', false], ['zip please, make every page nicer', false]]) {
    assert.equal(wantsSeveral('portfolio', message, 'ZIP'), several, message);
  }
  assert.equal(wantsSeveral('logo images', '', 'picture'), true);
  assert.ok(asksForFiles('portfolio', 'send me the files') && !asksForFiles('excel formula help'));
});

test('text from the start or the end stays inside the limit', () => {
  const list = ['A'.repeat(300), 'Z'.repeat(300)];
  assert.match(passages(list, [], 100, true), /^A{99}…$/);
  assert.match(passages(list, [], 100), /^…Z{99}$/);
});
