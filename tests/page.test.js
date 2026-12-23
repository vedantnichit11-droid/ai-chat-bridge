// Runs sites/gemini.js in a hidden browser against a made-up page.
// It checks our logic. It does not prove that the real Gemini page looks like this.
import test from 'node:test';
import assert from 'node:assert/strict';
import { runPage } from './browser.js';

test('Gemini page reader', async () => {
  const r = await runPage(new URL('./page.html', import.meta.url).href);
  assert.equal(r.error, undefined);
  assert.deepEqual(r.ready, { loggedOut: false, hasInput: true });
  assert.equal(r.recent.main[0].title, 'Default recent');
  assert.equal(r.recent.sidebar[0].title, 'Sidebar chat');
  assert.equal(r.dead.status, 'unchanged');
  assert.equal(r.budget.status, 'ok');
  assert.deepEqual(r.budget.chats.map((c) => c.title), ['Budget app', 'Second']);
  assert.equal(r.budget.chats[1].url, 'https://gemini.google.com/app/dddddddddddd4444');
  assert.deepEqual(r.rows.rows, ['Row title']);
  assert.equal(r.clicked, true);
  assert.equal(r.nothing.status, 'ok');
  assert.equal(r.nothing.chats.length, 0);
  assert.deepEqual(r.chat.turns, [
    { role: 'You', text: 'Plan a budget\napp' },
    { role: 'Gemini', text: 'Use React.\nOne\n```css\na {\n\n  color:  red;\n}\n```' },
  ]);
  assert.equal(r.older, 4);
  assert.deepEqual(r.account, { name: 'Test User', email: 'test@example.com' });
  assert.deepEqual(r.accountFromData, { name: '', email: 'second@example.com' });
  assert.equal(r.noAccount, null);
  assert.deepEqual(r.files, [['Biology notes.pdf', false, 'https://contribution.usercontent.google.com/download?c=x&filename=Biology%20notes.pdf'], ['picture', true, 'https://lh3.googleusercontent.com/gg/abc']]);
  assert.match(r.filesAsked[0], /^\/_\/BardChatUi\/data\/batchexecute\?rpcids=hNvQHb/, 'the token goes only to Gemini');
  assert.ok(!JSON.stringify(r.report).includes('@'));
  assert.ok(!JSON.stringify(r.report).includes('Sidebar chat'));
});
