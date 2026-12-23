// Runs sites/bridge.js in a hidden browser and uses the box in the corner: choosing files and searching again.
import test from 'node:test';
import assert from 'node:assert/strict';
import { runPage } from './browser.js';

test('choosing between ZIP files from different chats', async () => {
  const r = await runPage(new URL('./pick.html', import.meta.url).href);
  assert.equal(r.error, undefined);
  assert.deepEqual(r.first.map((t) => [t.text.split(' ')[0], t.on, t.hidden]),
    [['portfolio-ultimate.zip', true, false], ['simple_college_website.zip', false, false], ['notes.pdf', false, true]], 'only the best match starts ticked');
  assert.match(r.first[1].text, /from “Simple college website”, 2026-12-23/);
  assert.match(r.textFirst, /PORTFOLIO TEXT/);
  assert.doesNotMatch(r.textFirst, /COLLEGE TEXT/, 'chats you did not pick are not sent');
  assert.ok(r.textFirst.length < 3500, 'short, because the file is what matters');
  assert.equal(r.button, 'Attach 1 and fill in');
  assert.match(r.textSecond, /COLLEGE TEXT/);
  assert.doesNotMatch(r.textSecond, /PORTFOLIO TEXT|weak match/);
  assert.deepEqual(r.asked, ['simple_college_website.zip']);
  assert.deepEqual(r.both, [true, false, false], 'a weak match is never ticked by itself');
  assert.equal(r.again, 'college website', 'your own words');
  assert.equal(r.example[0], 0, 'an example is not searched by itself');
  assert.match(r.example[1], /Search your ChatGPT chats for “budget app”\?/);
  assert.equal(r.real, 1);
  assert.equal(r.leaked, 0, 'typing in the box does not reach the page');
});
