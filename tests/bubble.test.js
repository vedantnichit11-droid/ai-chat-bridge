// Runs sites/buddy.js and sites/bridge.js together in a hidden browser: the speech bubble, and ready-made questions.
import test from 'node:test';
import assert from 'node:assert/strict';
import { runPage } from './browser.js';

test('the octopus and its speech bubble', async () => {
  const r = await runPage(new URL('./bubble.html', import.meta.url).href);
  const good = 'true,true,true';
  assert.equal(r.error, undefined);
  assert.deepEqual(r.menu, [['ChatGPT', 'Claude'], 3, good, null], 'three questions, and nothing to type');
  assert.deepEqual(r.closed, [false, false], 'a second click closes it');
  assert.deepEqual([r.opened40, r.repeats, r.kinds], [true, 0, 10], 'it opens every time, never with one from last time, and all of them come up');
  assert.equal(r.together, true);
  assert.equal(r.sameAfterApp, true, 'choosing another app keeps the questions');
  assert.deepEqual(r.back, [true, true, 3], 'Back shows them again');
  assert.deepEqual(r.chosen, [['ChatGPT', ''], ['Claude', 'primary']]);
  assert.deepEqual(r.prompt, ['Get the files from my latest Claude chat.', false, 0, 0], 'only filled in: you press Send');
  assert.equal(r.draft[0], 'Get the files from my latest Claude chat.', 'what you typed is never changed');
  assert.match(r.draft[1], /already has text/);
  assert.match(r.find, /^Find my Claude chat about\s?$/);
  assert.deepEqual(r.tucked, [false, 'search'], 'news does not bring it back');
  assert.deepEqual([r.untucked[0], r.untucked[1].startsWith('Reading 2 of 4')], [true, true], 'a click does');
  assert.deepEqual(r.results, [true, true, 'found'], 'and so do results');
  assert.deepEqual(r.fits, Array(7).fill(good), 'on the screen, beside the octopus, pointing at it');
  assert.equal(r.opened, good);
  assert.deepEqual(r.small, [true, true, true, true, true], 'small, it scrolls, and its buttons stay in view');
  assert.deepEqual(r.css, [['style.css (1 KB) — code from the chat', true, false], ['style.css (1 KB) — code from the chat (older version)', false, false],
    ['style.css (1 KB) — code from the chat (another file with this name)', false, false], ['index.html (1 KB) — code from the chat', false, true]]);
  assert.equal(r.ready, 'Attach 1 and fill in');
  assert.deepEqual([r.code, r.realFirst], [[true, false, false, true], [true, false]]);
  assert.deepEqual(r.sent, [1, true, false, 'happy']);
  assert.deepEqual(r.noZip, [[[true, false], [true, false], [false, false], [true, false]], 'No ZIP file there. The files in that chat:', true, true]);
  assert.deepEqual(r.noPdf, [Array(4).fill([false, false]), 'No PDF file there. The files in that chat:', true, true]);
  assert.equal(r.asked[0], 'what was my budget in chatgpt');
  assert.match(r.asked[1], /answer my last question/);
  assert.deepEqual(r.asked[2], Array(4).fill([false, true]), 'code is not pushed on you for other questions');
  assert.match(r.title, /^Found/);
  assert.deepEqual(r.unasked, ['I am not sure (2s). The closest I found: Poster', [true], true]);
  assert.match(r.drawn[0], /did not search your ChatGPT chats/);
  assert.equal(r.drawn[1], 'image dog');
  assert.match(r.poor[0], /^I am not sure[^]*Respiratory[^]*found no picture file/);
  assert.doesNotMatch(r.poor[0], /send me the report|Details:/);
  assert.deepEqual(r.poor[1], [['Send to Gemini', ''], ['Don’t send', 'primary']]);
  assert.deepEqual(r.off, [true, '', 20, 100, 0], 'a plain box in the corner');
  assert.deepEqual(r.on, [true, 'bubble', good]);
});
