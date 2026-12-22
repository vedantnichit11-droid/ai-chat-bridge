// Opens a local test page in a hidden browser with an empty temporary profile and returns its result.
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const program = process.env.CHROME || [
  'C:/Program Files/BraveSoftware/Brave-Browser/Application/brave.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
].find((path) => existsSync(path));

// Makes timers and Date.now() in the test page run 10 times faster.
const FAST_CLOCK = `(() => {
  const { setTimeout: later, setInterval: every } = window;
  const now = Date.now.bind(Date);
  const start = now();
  window.setTimeout = (f, ms = 0, ...a) => later(f, ms / 10, ...a);
  window.setInterval = (f, ms = 0, ...a) => every(f, ms / 10, ...a);
  Date.now = () => start + (now() - start) * 10;
})()`;

/** Waits for the page to write JSON into #out. Page timers run fast, so this takes seconds. */
export async function runPage(url, limit = 25000, fast = true) {
  const profile = mkdtempSync(join(tmpdir(), 'acb-'));
  const child = spawn(program, ['--headless=new', '--no-first-run', '--remote-debugging-pipe',
    `--user-data-dir=${profile}`, 'about:blank'], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] });
  const closed = new Promise((resolve) => { child.once('exit', resolve); });
  const waiting = new Map();
  let id = 0;
  let buffer = '';
  child.stdio[3].on('error', () => {});
  child.stdio[4].on('data', (data) => {
    buffer += data;
    const parts = buffer.split('\0');
    buffer = parts.pop();
    for (const part of parts) {
      const m = JSON.parse(part);
      const w = waiting.get(m.id);
      if (!w) continue;
      waiting.delete(m.id);
      if (m.error) w.reject(new Error(m.error.message)); else w.resolve(m.result);
    }
  });
  const send = (method, params = {}, sessionId = undefined) => new Promise((resolve, reject) => {
    waiting.set(++id, { resolve, reject });
    child.stdio[3].write(`${JSON.stringify({ id, method, params, sessionId })}\0`);
  });
  const work = async () => {
    const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
    await send('Page.enable', {}, sessionId);
    if (fast) await send('Page.addScriptToEvaluateOnNewDocument', { source: FAST_CLOCK }, sessionId);
    await send('Page.navigate', { url }, sessionId);
    for (;;) {
      const { result } = await send('Runtime.evaluate',
        { expression: "document.getElementById('out')?.textContent || 'PENDING'" }, sessionId);
      if (result.value !== 'PENDING') return JSON.parse(result.value);
      await new Promise((r) => setTimeout(r, 100));
    }
  };
  let timer;
  try {
    return await Promise.race([work(),
      new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('The test page did not finish.')), limit); })]);
  } finally {
    clearTimeout(timer);
    send('Browser.close').catch(() => {});
    await Promise.race([closed, new Promise((r) => setTimeout(r, 3000))]);
    child.kill();
    try { rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); } catch { /* still held */ }
  }
}
