// Runs Mr Octi's setup, test and check in a hidden browser, on a made-up page of each app.
import test from 'node:test';
import assert from 'node:assert/strict';
import { runPage } from './browser.js';

test('a click on Mr Octi: three questions, the guide and "Is it working?", and nothing about an app you don’t use', async () => {
  const r = await runPage(`${new URL('./guide.html', import.meta.url).href}?simple`);
  assert.deepEqual(r, { buttons: 5, last: ['Is ChatGPT working?', 'primary'], other: 0, empty: false, finish: ['Continue in Claude', 'Not now'] });
});

test('a new page that shows another message box first', async () => {
  const r = await runPage(`${new URL('./guide.html', import.meta.url).href}?slow`);
  assert.deepEqual(r, { question: 'What was I working on recently in Gemini?' });
});
import '../sites/guide.js';

const { NAME, HOME, VERSION, needs, states, plan } = globalThis.__acbGuide;

for (const app of ['chatgpt', 'gemini', 'claude']) test(`Mr Octi sets up ${app}`, async () => {
  const r = await runPage(new URL(`./guide.html#${app}`, import.meta.url).href);
  const other = app === 'chatgpt' ? 'gemini' : 'chatgpt';
  const next = app === 'chatgpt' ? 'gemini' : 'chatgpt';
  assert.equal(r.error, undefined);
  assert.deepEqual(r.hello, [true, false, true, 'Mr Octi', 0], 'the risks are mentioned, nothing has to be set up, and nothing is searched');
  assert.deepEqual(r.example, [`Mr Octi, get my latest ${NAME[other]} chat`, false], 'an example goes into the message box');
  assert.deepEqual(r.tour, [['2 of 4: Get files and pictures', 3, 'primary', true], ['3 of 4: Let them work together', 3, 'primary', true], ['4 of 4: If something is wrong', 4, null, false]], 'the guide goes on after you tried something');
  assert.deepEqual([r.after, r.again], [[false, 0], '1 of 4: Find an old chat'], 'and it can be read again');
  assert.deepEqual(r.fine, [false, ''], 'without the setup nothing is wrong');
  assert.equal(r.filled, true, 'the right instructions');
  if (app === 'chatgpt') assert.equal(r.notSent, 0, 'you press Send');
  else assert.deepEqual([r.steps, r.resumes], [app === 'gemini' ? 4 : 3, 'paste'], 'the steps come back if the settings load the page again');
  assert.deepEqual(r.saved, ['saved', true]);
  assert.equal(r.question, `What was I working on recently in ${NAME[other]}?`);
  assert.equal(r.early, false, 'he waits for the whole answer');
  assert.deepEqual(r.failed, ['failed', 3, 'puzzled']);
  assert.deepEqual(r.works, ['works', 'happy', 0, true], 'it works, and he searches only if you want');
  assert.deepEqual(r.search, [[other, 'latest']]);
  assert.deepEqual(r.check, [4, false, 1]);
  assert.equal(r.next, `Next: ${NAME[next]}`);
  assert.deepEqual(r.opened, [HOME[next], next, 'start', false]);
  assert.match(r.broken, /can’t read your .* chats: Slow down/);
  assert.equal(r.draft, 'my draft');
  assert.deepEqual(r.other, [true, false]);
});

test('he says hello once, and never asks again to set up an app', async () => {
  assert.deepEqual(await runPage(`${new URL('./guide.html', import.meta.url).href}?known`), { open: false });
});

test('what he remembers', async () => {
  const saved = { setupDone: ['login', 'chatgpt'], setup: { gemini: { state: 'works', v: VERSION.gemini - 1 }, claude: { state: 'skipped' } } };
  globalThis.chrome = { storage: { local: { get: async () => saved, set: async (v) => Object.assign(saved, v) } } };
  const all = await states();
  assert.deepEqual(all.chatgpt, { state: 'saved', v: 1 }, 'ticked on the setup page of an older version');
  assert.deepEqual([needs(undefined, 'chatgpt'), needs(all.chatgpt, 'chatgpt'), needs(all.gemini, 'gemini'), needs(all.claude, 'claude'), needs({ state: 'failed', v: 99 }, 'claude'), needs({ state: 'works', v: VERSION.claude }, 'claude')], [true, true, true, false, true, false], 'older instructions have to be replaced');
  await plan('claude', 'test');
  assert.deepEqual([saved.guide.site, saved.guide.step], ['claude', 'test']);
});
