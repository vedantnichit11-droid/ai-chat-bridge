// Runs sites/buddy.js in a hidden browser: its moods, dragging it, and switching it off.
import test from 'node:test';
import assert from 'node:assert/strict';
import { runPage } from './browser.js';

test('the buddy', async () => {
  const r = await runPage(new URL('./buddy.html', import.meta.url).href);
  assert.equal(r.error, undefined);
  assert.deepEqual([r.different, r.onlyKnownColors], [10, true]);
  assert.deepEqual(r.arms, [[0, 0, 0], [0, 1, 0], [1, 0, 1]], 'an extra arm in the color of each app it works with');
  assert.equal(r.grows, true);
  assert.deepEqual(r.colors, [['gemini'], ['gemini'], []], 'it keeps the color until it is done');
  assert.equal(r.inside, true, 'nothing is cut off at the edges');
  assert.deepEqual(r.start, [true, 12], 'where you left it, at the nearest corner');
  assert.deepEqual([r.first, r.calm], [true, true], 'says hi first');
  assert.ok(r.busy, 'a click does not interrupt it while it shows a search');
  assert.ok(r.hello, 'a click says hi');
  assert.deepEqual(r.moved, [[24, 12], { buddyAt: { x: 0, y: 0 } }, false], 'dragging is not a click');
  assert.deepEqual(r.spots, [[0.5, 0], [1, 0], [1, 0.5], [1, 1], [0.5, 1], [0, 1], [0, 0.5], [0.5, 1], [0, 0]]);
  assert.deepEqual(r.arrived, [24, 12]);
  assert.ok(r.returned);
  assert.ok(r.happy, 'a happy moment is not cut short');
  assert.deepEqual([r.stillAwake, r.asleep, r.awake], [true, true, true]);
  assert.equal(r.off, false);
  assert.deepEqual(r.on, [true, [24, 12]]);
});
