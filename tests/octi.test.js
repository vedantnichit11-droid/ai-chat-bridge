// "Mr Octi, …": his name (sites/names.js), the small model (lib/brain.js, lib/understand.js), and what he does on the page (sites/octi.js, octi.html).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runPage } from './browser.js';
import { load, read } from '../lib/brain.js';
import { understand, listen } from '../lib/understand.js';
import { parseTasks } from '../lib/text.js';

const { called, sites } = globalThis.__acbNames;
const file = readFileSync(new URL('../lib/model.bin', import.meta.url));
const buffer = file.buffer.slice(file.byteOffset, file.byteOffset + file.length);
const model = load(buffer);
const get = (text, here = 'chatgpt') => understand(model, text, here);

test('his name at the start, also with typos', () => {
  for (const t of ['mr octi get my logo', 'mtr octi can you get me 3 random images', 'mrt octi hi', 'my octi get it', 'm octi hi', 'Mr. Octi, hello', 'MR OCTI SEND THIS', 'mt octi can you', 'mr otci get', 'octi find it', 'hey mr octi', 'ok so mr octi listen', 'mister octopus, help', 'mr rocky get my file', 'octopus, get my file']) assert.ok(called(t), t);
  for (const t of ['octopus facts for kids', 'octet rule explained', 'okta login setup', 'the otto engine', 'my octet rule notes', 'the octave of a note', 'octa-core phones', 'october plans', 'who is mr octi', 'write a story about mr octi', 'mr smith wrote to me', 'make a site', '']) assert.equal(called(t), null, t);
  assert.deepEqual(called('hey mr octi, go'), { from: 4, to: 11 });
});

test('typos of his name: any wrong, missing, extra or swapped letter', () => {
  const { called } = globalThis.__acbNames;
  const typos = (w) => [...new Set([...'abcdefghijklmnopqrstuvwxyz'].flatMap((c) => [...`${w} `].flatMap((_, i) => [w.slice(0, i) + c + w.slice(i), w.slice(0, i) + c + w.slice(i + 1)]))
    .concat([...w].flatMap((_, i) => [w.slice(0, i) + w.slice(i + 1), w.slice(0, i) + (w[i + 1] || '') + w[i] + w.slice(i + 2)])))].filter(Boolean);
  const missed = [...typos('mr').map((m) => `${m} octi`), ...typos('octi').map((o) => `mr ${o}`), 'mrocti', 'mister octy'].filter((t) => !called(`${t} get my logo from gemini`));
  assert.deepEqual(missed, []);
  for (const t of ['my oct 5 plans', 'my october trip', 'my octopus teacher review', 'or optic fibre', 'is octi working', 'what does octi mean', 'her octet', 'me other idea']) assert.equal(called(t), null, t);
});
test('the names of the AIs, also with typos, but not of models and people', () => {
  const of = (t) => sites(t).map((s) => s.site).join();
  assert.equal(of('chatgpt, chat gpt, gpt, chatgtp, gemni, gemini, claud and claude'), 'chatgpt,chatgpt,chatgpt,chatgpt,gemini,gemini,claude,claude');
  assert.equal(of('GPT-4 and gpt models, a clause, Claudia and geminishop'), '');
});

test('what the model understands', () => {
  const none = { asks: [], anywhere: false, steps: [], now: false, mine: '', backup: [] };
  const is = (text, want, here) => { const { sure, ...got } = get(text, here); assert.ok(sure > 0 && sure <= 1); assert.deepEqual(got, { ...none, ...want }, text); };
  // The same sentences are used on the page in octi.html.
  const page = readFileSync(new URL('./octi.html', import.meta.url), 'utf8');
  const found = Function(`return {${page.match(/const FOUND = \{([^]*?)\n\};/)[1]}}`)();
  assert.equal(Object.keys(found).length, 14);
  for (const [text, want] of Object.entries(found)) is(text, want);
  is('mr octi send this chat to chatgpt sorry i mean claude', { steps: [{ site: 'claude', task: '' }], now: true }, 'gemini');
  is('mr octi get the pdf from my claude chat about biology', { asks: [{ word: 'claude', query: 'the pdf biology' }] });
  is('Mr Octi, what did I do in Gemini yesterday?', { asks: [{ word: 'gemini', query: 'yesterday' }] });
  // Said in a loose way, by numbers, with a job for the other AI, and with a question to look for
  is('mr octi time for claude to shine', { steps: [{ site: 'claude', task: '' }], now: true });
  is('mr octi write an essay about apple in claude', { steps: [{ site: 'claude', task: 'write an essay about apple' }], now: true });
  is('mr octi get the acm assignment from gemini. solve 3 questions here, 3 in claude and 1 in gemini', { asks: [{ word: 'gemini', query: 'the acm assignment' }], steps: [{ site: 'claude', task: '3' }, { site: 'gemini', task: '1' }], mine: 'solve 3 questions' });
  is('mr octi find out what sam likes to eat and write a menu', { asks: [{ word: 'gemini', query: 'what sam likes to eat' }, { word: 'claude', query: 'what sam likes to eat' }], anywhere: true, mine: 'write a menu' });
  // "My latest chat" is that chat, whatever you want from it.
  for (const what of ['a summary of', 'the todo list from', 'a short update from']) is(`mr octi give me ${what} my latest gemini chat`, { asks: [{ word: 'gemini', query: 'my latest' }] });
  is('mr octi get the picture from the latest gemini chat', { asks: [{ word: 'gemini', query: 'the latest picture' }] });
  // The name of the AI you are in: your other chats there.
  is('mr octi get me the latest chat from gemini', { asks: [{ word: 'gemini', query: 'the latest' }] }, 'gemini');
  is('mr octi get my logo from gemini and send it to claude', { asks: [{ word: 'gemini', query: 'my logo' }], steps: [{ site: 'claude', task: '' }], now: true }, 'gemini');
  is('mr octi get the pdf from claude and chatgpt', { asks: [{ word: 'claude', query: 'the pdf' }, { word: 'chatgpt', query: 'the pdf' }] }, 'chatgpt');
  is('mr octi make a site, gemini does the html and claude the css', { steps: [{ site: 'claude', task: 'the css' }], mine: 'the html' }, 'gemini');
  is('mr octi do the html and let claude do the css', { steps: [{ site: 'claude', task: 'the css' }], mine: 'the html' });
  for (const quiet of ['write a poem about the sea', 'which one is better, claude or gemini', 'how do i cancel my gemini subscription', 'mr octi hello']) is(quiet, {});
});

test('he understands his own suggestions', () => {
  const page = readFileSync(new URL('../sites/bridge.js', import.meta.url), 'utf8');
  const prompts = Function(`return [${page.match(/const PROMPTS = \[([^]*?)\n {2}\];/)[1]}]`)();
  assert.equal(prompts.length, 10);
  for (const [, prompt] of prompts) {
    for (const [here, word, app] of [['chatgpt', 'gemini', 'Gemini'], ['claude', 'chatgpt', 'ChatGPT'], ['gemini', 'claude', 'Claude']]) {
      const text = `${prompt(app)}${/about $/.test(prompt(app)) ? 'the budget app' : ''}`;
      const { asks, steps, backup } = get(text, here);
      assert.deepEqual([asks.map((a) => a.word), steps, backup], [[word], [], []], text);
      const [{ mode, words, range }] = parseTasks(asks[0].query);
      if (/about $/.test(prompt(app))) assert.deepEqual(words, ['budget', 'app']);
      else assert.ok(mode === 'recent' || words.join() === 'files', `${text}: ${asks[0].query}`);
      assert.equal(!!range, /yesterday/.test(text));
    }
  }
});

test('messages of any length, and strange ones', () => {
  const long = 'The weather was nice and we went for a walk along the river. '.repeat(120);
  assert.deepEqual(get(`mr octi can you forward this chat to claude\n\n${long}`).steps, [{ site: 'claude', task: '' }]);
  assert.deepEqual(get(`${long}\n\n${long}`).steps, []);
  assert.deepEqual(get(`${'claude and gemini. '.repeat(400)}`).steps, [], 'a text about AIs');
  for (const odd of ['', ' ', '🔥🔥', 'mr octi', 'mr octi 你好 claude', '\n\n\n', 'a'.repeat(5000)]) assert.ok(get(odd), odd.slice(0, 10));
  assert.deepEqual(read(model, []), []);
  assert.throws(() => load(buffer.slice(0, -5)), 'a file that breaks off');
});

test('he answers the pages, and says null if the model does not work', async () => {
  let hear;
  let works = false;
  let loaded = 0;
  globalThis.chrome = { runtime: { getURL: (p) => p, onMessage: { addListener(f) { hear = f; } } } };
  globalThis.fetch = async () => { loaded++; if (!works) throw new Error('no file'); return { arrayBuffer: async () => buffer }; };
  listen();
  const ask = (msg) => new Promise((r) => { if (!hear(msg, {}, r)) r('not for him'); });
  assert.equal(await ask({ type: 'health' }), 'not for him');
  assert.equal(await ask({ type: 'understand', here: 'bing', text: 'x' }), 'not for him');
  const msg = { type: 'understand', here: 'chatgpt', text: 'mr octi can you forward this chat to claude' };
  assert.equal(await ask(msg), null);
  works = true;
  assert.equal((await ask(msg)).now, true, 'it tries again');
  await ask(msg);
  assert.equal(loaded, 2, 'the model is loaded only once');
});

// ---- The page ----
const page = async (scene) => { const r = await runPage(`${new URL('./octi.html', import.meta.url).href}#${scene}`, 40000); assert.equal(r.error, undefined); return r; };

test('the page: he searches, and the AI only gets the results', async () => {
  const r = await page('search');
  assert.deepEqual(r.search, [0, 1, [{ source: 'gemini', request: 'my logo' }], 'get my logo from gemini', 'mr octi get my logo from gemini', 'Searching your Gemini chats for “my logo”…']);
  assert.deepEqual(r.results, [1, 'Results from my Gemini chats for “my logo”', true, '']);
  assert.deepEqual(r.after, ['', 0], 'that was all');
  assert.match(r.chain[0], /Next and last, Claude does:/);
  assert.equal(r.chain[1], 'write a slogan');
  assert.deepEqual(r.own, [[{ source: 'chatgpt', request: 'my logo' }], 'octi.html', 'Searching your ChatGPT chats for “my logo”…'], 'the AI you are in, without this chat');
});

test('the page: he hands this chat over, or lets the AI do its part first', async () => {
  const r = await page('give');
  assert.deepEqual(r.task, ['write a poem about cats', [{ site: 'chatgpt', task: '' }, { site: 'claude', task: '', fresh: true }], true, '', 0]);
  assert.deepEqual([/still empty/.test(r.empty[0]), r.empty[1]], [true, 1]);
  assert.deepEqual(r.give, ['write an essay about bees', [{ site: 'chatgpt', task: '' }, { site: 'claude', task: '', only: true }], true, '', 0]);
  assert.equal(r.quiet, '', 'he does not offer it again');
  assert.match(r.own[0], /^make a bakery website\. You do the HTML, Claude the CSS\.\s*\(Do only your own part now: the HTML\. After that comes Claude, so leave the other parts out\.\)$/);
  assert.match(r.own[1], /Press Enter/);
  assert.equal(r.own[2], 0, 'nothing is sent by itself');
  assert.deepEqual(r.sent, [1, '', 'make a bakery website. You do the HTML, Claude the CSS.', [{ site: 'chatgpt', task: 'the HTML' }, { site: 'claude', task: 'the CSS' }]]);
  assert.match(r.offer[0], /ChatGPT is done\. Next and last, Claude does:/);
  assert.deepEqual(r.offer.slice(1), ['the CSS', ['Hand over to Claude', 'Not now']]);
  assert.equal(r.other, 0, 'another chat has no plan');
});

test('the page: he answers, asks if it is not clear, and passes on what is not for him', async () => {
  const r = await page('talk');
  assert.match(r.hello[0], /^Hi! Start a message with my name/);
  assert.deepEqual(r.hello.slice(1), ['', 0]);
  assert.deepEqual(r.backup, ['Okay! If your ChatGPT limit runs out, I’ll offer to go on in Claude.', '', 0]);
  assert.deepEqual(r.unsure, ['I’m not sure what you mean. Should I…', ['Hand this chat to Claude', 'Search Claude', 'Send it to ChatGPT', 'Close'], 0]);
  assert.deepEqual(r.chosen, [[{ site: 'chatgpt', task: '' }, { site: 'claude', task: '', only: true }], '']);
  assert.match(r.dont[0], /^Okay, I won’t/);
  assert.equal(r.dont[1], 0);
  assert.deepEqual(r.look, ['friend arjun', 'arjun loves eat', 'decide logo']);
  assert.deepEqual(r.lookText, ['Should I look in your Gemini and Claude chats? I will look for:', ['Search Gemini and Claude', 'Send it to ChatGPT', 'Close'], 0]);
  assert.deepEqual(r.looks, [[{ source: 'gemini', request: 'decide logo' }, { source: 'claude', request: 'decide logo' }], 'what did we decide about the logo?']);
  assert.deepEqual(r.anywhere, ['Should I look in your Gemini and Claude chats? I will look for:', 'my old bee essay', 0,
    [{ source: 'gemini', request: 'my old bee essay' }, { source: 'claude', request: 'my old bee essay' }]], 'no AI was named, so he asks before he searches');
  assert.equal(r.forAi, 3, 'these are for ChatGPT');
  assert.deepEqual(r.passed, [['mr octi write a poem about the sea'], '', ''], 'once');
  assert.deepEqual(r.broken, [2, 0, ''], 'without the model the AI gets the message');
});

test('the page: without his name he asks first, and stops asking after three times no', async () => {
  const r = await page('unnamed');
  assert.match(r.over[0], /Shall I hand this over to Claude\?/);
  assert.equal(r.over[1], 1);
  assert.deepEqual(r.searches, [[{ source: 'claude', request: 'bee essay' }], 'Searching your Claude chats for “bee essay”…']);
  assert.match(r.look[0], /ChatGPT did not search your Gemini chats\. Should I\?.*Tip:/);
  assert.deepEqual(r.look.slice(1), ['my old bee essay', 1]);
  assert.deepEqual(r.yes, [[{ source: 'gemini', request: 'my old bee essay' }], 0], 'a yes, and he may ask again');
  assert.deepEqual(r.goes, [1, 1], 'the AI gets the message right away');
  for (const n of [0, 1, 2]) assert.match(r.asked[n], /Shall I hand this over to Claude\?.*Tip: Start a message with “Mr Octi”/);
  assert.equal(r.asked[3], '');
  assert.deepEqual(r.no, [3, 3]);
  assert.deepEqual(r.plain, ['octopus facts for kids', 0]);
});

test('the page: Gemini’s new message box gets all lines', async () => {
  const r = await page('gemini');
  assert.deepEqual([r.own[0], r.own[1]], [2, 0]);
  assert.match(r.own[2], /Press Enter/);
});
