// Runs sites/buddy.js in a hidden browser: its moods, dragging it, and switching it off.
import test from 'node:test';
import assert from 'node:assert/strict';
import { runPage } from './browser.js';

for (const [day, hat] of [['2026-07-01', ''], ['2026-12-25', 'santa'], ['2027-01-01', 'party']]) test(`the buddy on ${day}`, async () => {
  const r = await runPage(`${new URL('./buddy.html', import.meta.url).href}?${day}`);
  assert.equal(r.error, undefined);
  assert.deepEqual([r.hat, r.different, r.onlyKnownColors], [hat, 18, true]);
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
  assert.deepEqual([r.yawns, r.looks, r.passing, r.petted, r.held, r.dropped, r.bored], [true, 3, 'idle', true, true, true, true]);
  assert.equal(r.working, 'search', 'petting does not interrupt its work');
  assert.equal(r.off, false);
  assert.deepEqual(r.on, [true, [24, 12]]);
});
