// Runs sites/bridge.js in a hidden browser: you ask in one chat, go to another, and click Send there.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { runPage } from './browser.js';

test('results go to the chat that asked, also after you left it', async () => {
  // The page needs the scripts as text, so that it can start them again, as after loading a page.
  const read = (name) => readFileSync(new URL(name, import.meta.url), 'utf8');
  const code = JSON.stringify(`${read('../sites/team.js')}\n${read('../sites/bridge.js')}\n${read('../sites/claude.js')}`).replaceAll('</', '<\\/');
  const folder = mkdtempSync(join(tmpdir(), 'acb-back-'));
  let r;
  try {
    writeFileSync(join(folder, 'back.html'), read('./back.html').replace('<script src="back-code.js"></script>', () => `<script>window.bridgeCode = ${code};</script>`));
    r = await runPage(pathToFileURL(join(folder, 'back.html')).href);
  } finally { rmSync(folder, { recursive: true, force: true }); }
  assert.equal(r.error, undefined);
  assert.deepEqual(r.sent.map(([path]) => path), ['/chat/aa']);
  assert.match(r.sent[0][1], /^Results from my ChatGPT chats/);
  assert.deepEqual([r.loads, r.nowAt], [2, '/chat/aa']);
  assert.deepEqual(r.files, ['/chat/aa', [['index.html']]], 'files are fetched for the chat that asked');
  assert.deepEqual(r.fresh, ['/chat/cc'], 'also if that chat was new and had no address yet');
  assert.deepEqual(r.draft, ['/chat/bb', 'my draft', true]);
  assert.deepEqual(r.again, [['/chat/aa'], 'last one']);
  assert.deepEqual(r.auto, ['/chat/bb', true]);
  assert.match(r.asked, /Use these to answer what I asked: “find my notes from chatgpt”/);
  assert.deepEqual(r.hand, [true, false, true], 'work is never handed over from the wrong chat');
  assert.deepEqual(r.slow, [[['/chat/aa', true]]], 'a page that is slow is not written to before the chat is there');
});
