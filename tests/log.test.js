// Your own log: what goes in, and what stays out.
import test from 'node:test';
import assert from 'node:assert/strict';
import { writeLog } from '../lib/log.js';

let kept = {};
globalThis.chrome = { storage: { local: { get: async () => structuredClone(kept), set: async (o) => { Object.assign(kept, structuredClone(o)); } } }, runtime: { getManifest: () => ({ version: '1' }) } };
const tab = { url: 'https://gemini.google.com/u/1/app/abc' };

test('keeps the last 100 entries, in order, also if they come at once', async () => {
  kept = {};
  await Promise.all(Array.from({ length: 105 }, (_, i) => writeLog(tab, { kind: 'search', said: `question ${i}`, lines: ['Found nothing'], seconds: 2 })));
  assert.deepEqual([kept.log.length, kept.log[0].said, kept.log.at(-1).said, kept.log[0].where], [100, 'question 5', 'question 104', 'Gemini']);
});

test('long texts are cut, and an account address stays out', async () => {
  kept = {};
  await writeLog(tab, { kind: 'octi', said: 'x'.repeat(5000), lines: Array(60).fill('y'.repeat(900)) });
  const [e] = kept.log;
  assert.ok(e.said.length === 300 && e.lines.length === 40 && e.lines[0].length === 400);
  assert.doesNotMatch(JSON.stringify(e), /google\.com/);
});

test('nothing is written if it is turned off or the window is private', async () => {
  kept = { keepLog: false };
  await writeLog(tab, { kind: 'octi', said: 'a' });
  kept.keepLog = true;
  await writeLog({ ...tab, incognito: true }, { kind: 'octi', said: 'b' });
  assert.equal(kept.log, undefined);
});

test('a full or broken storage does not stop your question', async () => {
  const { get } = chrome.storage.local;
  chrome.storage.local.get = async () => { throw new Error('full'); };
  await writeLog(tab, { kind: 'octi', said: 'a' });
  chrome.storage.local.get = get;
  kept = {};
  await writeLog(tab, { kind: 'octi', said: 'c' });
  assert.equal(kept.log.length, 1);
});
