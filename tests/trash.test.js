// Trash management: how much of the pasted old chats does not belong to the question, and is the answer always still there?
//   node tests/trash.test.js show      lists every question with what was wrong
import test from 'node:test';
import assert from 'node:assert/strict';
import { CHATS, KNOWN, HIDDEN } from './old-chats.js';
import { matchedWords, fileType, isType } from '../lib/text.js';
import { belonging, worthShowing, worthCutting, PASTED } from '../lib/trash.js';

const url = (id) => `https://gemini.google.com/app/${id}`;
const chats = CHATS.map(([id, title, day, talk]) => ({ id, title, url: url(id), used: Date.parse(day) + 40000000, talk,
  turns: talk.flatMap(([you, ai, { files = [], mine = [] } = {}]) => [{ role: 'You', text: you, files: mine.map((name) => ({ name, url: `https://x/${id}/${name}` })) },
    { role: 'Gemini', text: ai, files: files.map((name) => ({ name, url: `https://x/${id}/${name}` })) }]) }));
const listed = ({ id, title, url, used }, snippet = '') => ({ id, title, url, used, snippet });
const newest = [...chats].sort((a, b) => b.used - a.used);

/** Like the search of the apps: chats that have at least half of the words, the best first. */
function search(query) {
  const words = query.toLowerCase().split(/\s+/);
  return chats.map((c) => {
    const hits = c.turns.map((t) => ({ t, n: matchedWords(t.text, words).length })).sort((a, b) => b.n - a.n);
    return { c, n: matchedWords(`${c.title}\n${c.turns.map((t) => t.text).join('\n')}`, words).length + matchedWords(c.title, words).length, snippet: hits[0].n ? hits[0].t.text.slice(0, 200) : '' };
  }).filter((x) => x.n >= words.length / 2).sort((a, b) => b.n - a.n || b.c.used - a.c.used).slice(0, 10).map((x) => listed(x.c, x.snippet));
}
let until = Infinity; // for a list that ends earlier
const site = { search, recent: () => newest.filter((c) => c.used <= until).slice(0, 30).map((c) => listed(c)), list: () => ({ chats: newest.map((c) => listed(c)), next: null }), layout: () => [],
  read: (id) => { const c = chats.find((x) => x.id === id); return { url: c.url, turns: c.turns, next: null, used: c.used }; } };

let connect;
globalThis.chrome = {
  storage: { local: { get: async () => ({}) }, session: { get: async () => ({}), set: async () => {} } },
  runtime: { onInstalled: { addListener() {} }, onConnect: { addListener: (f) => { connect = f; } }, onMessage: { addListener() {} } },
  tabs: { query: async () => [{ id: 1, status: 'complete' }], get: async () => ({ id: 1, status: 'complete', url: 'https://gemini.google.com/app' }), create: async () => ({ id: 1 }), remove: async () => {} },
  scripting: { executeScript: async ({ args }) => [{ result: args && { ok: true, value: site[args[1]](...args[2]) } }] },
};
const later = globalThis.setTimeout;
globalThis.setTimeout = (f, ms, ...a) => later(f, ms > 100 && ms <= 3000 ? 1 : ms, ...a); // skip the polite pauses
await import('../background.js');

const ask = ({ ask: request, message = request, skip }) => new Promise((resolve, reject) => {
  let say;
  connect({ name: 'search', onDisconnect: { addListener() {} }, onMessage: { addListener: (f) => { say = f; } },
    postMessage: (m) => { if (m.type === 'error') reject(new Error(`${request}: ${m.text}`)); else if (m.type === 'done') resolve(m); } });
  say({ asks: [{ source: 'gemini', request }], account: '0', message, skip });
});

/** What is wrong with one answer: { missing, trash, size, lost, extra }. trash and size are numbers of characters. */
export async function check(q) {
  const { chats: shown } = await ask(q);
  const own = new Set([...q.want, ...q.also || []]);
  const textOf = (name) => { const [id, n] = name.split(' '); return chats.find((c) => c.id === id).talk[n]; };
  const by = (c) => c.url.split('/').at(-1);
  let trash = 0; let size = 0;
  const from = {};
  for (const c of shown) {
    const { id, talk } = chats.find((x) => x.id === by(c));
    for (const line of c.excerpt.split(/\n+/)) {
      const part = line.replace(/^(You|Gemini): /, '').replace(/^…|…$/g, '').trim();
      if (part.length < 3) continue;
      const places = talk.map((e, i) => (`${e[0]}\n${e[1]}`.includes(part.slice(0, 60)) ? `${id} ${i}` : '')).filter(Boolean);
      size += part.length;
      if (!places.some((p) => own.has(p))) { trash += part.length; from[places[0] || `${id} ?`] = (from[places[0] || `${id} ?`] || 0) + part.length; }
    }
  }
  const all = shown.map((c) => c.excerpt).join('\n');
  const files = shown.flatMap((c) => c.files);
  const names = files.map((f) => f.name);
  return { missing: q.want.filter((w) => !all.includes(textOf(w)[1].split('\n')[0].slice(0, 40))), trash, size, from,
    lost: (q.files || []).filter((f) => !names.includes(f)), extra: q.files ? files.filter((f) => !f.maybe && !q.files.includes(f.name) && ![...own].some((o) => Object.values(chats.find((c) => c.id === o.split(' ')[0]).talk[o.split(' ')[1]][2] || {}).flat().includes(f.name))).map((f) => f.name) : [] }; // `maybe`: shown, but not ticked
}

export async function measure(list, show) {
  const sum = { questions: list.length, missing: 0, lost: 0, extra: 0, trash: 0, size: 0 };
  let share = 0;
  for (const q of list) {
    const r = await check(q);
    sum.missing += r.missing.length; sum.lost += r.lost.length; sum.extra += r.extra.length; sum.trash += r.trash; sum.size += r.size;
    share += r.trash / (r.size || 1);
    if (show) console.log(`${r.missing.length || r.lost.length ? 'WRONG' : r.trash > r.size * 0.1 || r.extra.length ? 'trash' : 'ok   '} ${q.ask}: ${Math.round((100 * r.trash) / (r.size || 1))}% of ${r.size}${r.missing.length ? `, MISSING ${r.missing}` : ''}${r.lost.length ? `, FILE GONE ${r.lost}` : ''}${r.extra.length ? `, extra files ${r.extra}` : ''}  ${Object.entries(r.from).map(([k, n]) => `${k}:${n}`).join(', ')}`);
  }
  return { ...sum, average: Math.round((100 * share) / list.length), percent: Math.round((100 * sum.trash) / sum.size) };
}

if (process.argv[2] === 'show') {
  console.log(await measure(KNOWN, true));
  console.log('hidden, only the numbers:', await measure(HIDDEN, process.argv[3] === 'all'));
} else {
  test('what belongs together in a chat', () => {
    const long = (text) => `${text} `.repeat(30);
    const talk = [`You: solve my acm assignment\n\nGemini: ${long('matrix pivot row equation')}`, `You: explain it again\n\nGemini: ${long('simpler words this time')}`,
      `You: what should i cook tonight\n\nGemini: ${long('rice lentils onion butter')}`, `You: make it spicy\n\nGemini: ${long('chilli pepper')}`, `You: is the pivot row in the matrix wrong\n\nGemini: ${long('matrix pivot row')}`];
    const keep = belonging(talk, ['acm', 'assignment'], 'Homework');
    assert.deepEqual([...keep].sort(), [0, 1, 4], '"it" stays with what came before, dinner goes');
    assert.equal(worthCutting(talk, keep), true);
    assert.equal(belonging([talk[0]], ['acm'], ''), null);
    assert.equal(belonging(talk, ['robot'], 'Robot'), null, 'only the title fits, so nobody can tell');
    assert.equal(belonging(talk, [], ''), null);
    // "Do it": the question before it is needed too. An answer to pasted old chats belongs to the question before.
    assert.deepEqual([...belonging(['You: weather in pune\n\nGemini: sunny', 'You: a poem about bees\n\nGemini: which kind?', 'You: that one\n\nGemini: the honey hive hums'], ['honey'], '')].sort(), [1, 2]);
    assert.equal(belonging(['You: find my bee essay', `You: ${PASTED}\n\nGemini: here is another text`], ['bee', 'essay'], ''), null);
    assert.equal(worthCutting(['You: bees', 'You: ok'], new Set([0])), false, 'a few words are not worth a gap');
  });

  test('chats: it stops where they suddenly fit much worse', () => {
    const c = (title, ...exchanges) => ({ title, exchanges });
    const [own, passing, other] = [c('Resume', 'You: improve my resume\n\nGemini: done'), c('Interview', 'You: common questions\n\nGemini: walk me through your resume'), c('Resume for Meera', 'You: a resume for meera\n\nGemini: done')];
    assert.deepEqual(worthShowing([own, passing, other], ['resume']), [own, other]);
    assert.deepEqual(worthShowing([passing], ['resume']), [passing], 'the best one always stays');
  });

  test('the chats that are left out are named, and a shortened one can be attached in full', async () => {
    const resume = await ask({ ask: 'resume' });
    assert.deepEqual([resume.chats.map((c) => c.title), resume.others.map((c) => c.title).includes('HR interview questions')], [['Resume for internship'], true]);
    const [acm] = (await ask({ ask: 'acm assignment' })).chats;
    assert.doesNotMatch(acm.excerpt, /dal rice|custard/);
    assert.match(acm.excerpt, /\[…\]$|\[…\]|RREF/);
    assert.match(acm.full, /RREF of A[^]*dal rice[^]*custard/);
    assert.equal(acm.cut, false, 'nothing you need is missing, so the file does not start ticked');
    const [whole] = (await ask({ ask: 'acm assignment', message: 'get me the whole chat about the acm assignment' })).chats;
    assert.match(whole.excerpt, /custard/, 'you asked for all of it');
  });

  test('files of one project stay together, and pictures of something else are not ticked', async () => {
    const files = async (q) => (await ask(q)).chats.flatMap((c) => c.files.map((f) => [f.name, !!f.maybe]));
    assert.deepEqual((await files({ ask: 'doomsday image', message: 'get me the doomsday image from gemini' })).sort(), [['cat_wallpaper.png', true], ['mountain.png', true], ['spider_dark.png', false], ['spider_doomsday.png', false]]);
    assert.ok((await files({ ask: 'bakery website files', message: 'get my bakery website files from gemini' })).every(([, maybe]) => !maybe));
    assert.deepEqual([fileType('java file of the bank account'), fileType('javascript file of the bank account'), isType('Bank.java', 'Java'), isType('bank.js', 'Java')], ['Java', 'JavaScript', true, false]);
  });

  test('a file without a topic: only the parts of the chat where such a file is', async () => {
    until = Date.parse('2026-12-19'); // the bakery is among the newest ones
    const { chats: [c] } = await ask({ ask: 'the html file the file', message: 'work on the html file from gemini and add a picture in the file' });
    until = Infinity;
    assert.equal(c.title, 'Bakery Website');
    assert.match(c.excerpt, /make a bakery website/);
    assert.doesNotMatch(c.excerpt, /my dog|Bruno/);
    assert.match(c.full, /Bruno/, 'the rest can still be attached');
    assert.deepEqual(c.files.filter((f) => f.fits && !f.maybe).map((f) => f.name), ['index.html']);
  });

  test('"the latest chat" is one chat, and not the one you are in', async () => {
    const titles = async (message, skip) => (await ask({ ask: 'the latest', message, skip })).chats.map((c) => c.title);
    assert.deepEqual(await titles('get me the latest chat from gemini'), ['A line about the sea']);
    assert.deepEqual(await titles('get me the latest chat from gemini', 'trust'), ['Running a model at home']);
    assert.equal((await titles('get me my latest chats from gemini')).length, 3);
    assert.deepEqual(await titles('what is my oldest gemini chat'), ['A line about the sea'], 'the search words decide: "the latest"');
    assert.deepEqual((await ask({ ask: 'quote', skip: 'trust' })).chats.filter((c) => c.title === 'A line about the sea'), []);
  });

  for (const [name, list, limit] of // before this was managed: 58% and 22%
     [['known', KNOWN, 25], ['hidden', HIDDEN, 12]]) {
    test(`old chats: the answer is always there, with little else (${name} questions)`, async () => {
      const r = await measure(list);
      assert.deepEqual([r.missing, r.lost], [0, 0]);
      assert.ok(r.percent <= limit, `${r.percent}% does not belong there`);
    });
  }
}