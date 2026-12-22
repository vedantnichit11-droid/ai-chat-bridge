// Runs sites/bridge.js in a hidden browser against a made-up page.
// It checks our logic. It does not prove that the real ChatGPT page looks like this.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runPage } from './browser.js';

test('the setup texts are the ones the page script knows', () => {
  const page = readFileSync(new URL('../welcome.html', import.meta.url), 'utf8');
  for (const name of ['Gemini', 'ChatGPT']) assert.ok(page.includes(`I have a browser extension that can search my ${name} chats`));
});

for (const layout of ['old', 'new', 'gemini']) test(`search command on the page, ${layout} layout`, async () => {
  const r = await runPage(new URL(`./chatgpt.html#${layout}`, import.meta.url).href);
  assert.equal(r.error, undefined);
  assert.equal(r.afterOldChat, 0, 'old commands in history do not run by themselves');
  assert.equal(r.offered, true, 'old commands get a Search button');
  assert.equal(r.afterLongReply, 0, 'long replies that mention the command are ignored');
  assert.equal(r.afterSetup, 0, 'saving the setup text does not start a search');
  assert.equal(r.request.request, 'king of karts glitch');
  assert.equal(r.request.account, 'all');
  assert.equal(r.request.source, layout === 'gemini' ? 'chatgpt' : 'gemini');
  assert.equal(r.draftKept, 'my draft');
  assert.equal(r.sentWithDraft, 0);
  assert.match(r.sent[0], /COD glitch/);
  assert.ok(!r.sent[0].includes('[['), 'old chat text cannot trigger a search');
  assert.deepEqual(r.all, ['king of karts glitch', 'glitch', 'a', 'b | b2'], 'a search at the end of a long follow-up runs, and two at once are kept');
  assert.equal(r.total, 4, 'stops after three searches in a row');
});
