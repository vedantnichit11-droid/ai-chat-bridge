// Your own log: what you asked, what was done and which chats were found. The page log.html shows it.
// It stays in this browser and is never sent anywhere. It has your questions and the names of chats and files, but no text from chats.
// You can empty it or turn it off there, and private windows are left out.

const MOST = 100; // entries. The oldest ones go first
const cut = (text, n) => { const t = String(text).replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };

export const NAME = { chatgpt: 'ChatGPT', gemini: 'Gemini', claude: 'Claude' };
const SITE = { 'chatgpt.com': 'ChatGPT', 'gemini.google.com': 'Gemini', 'claude.ai': 'Claude' };

let last = Promise.resolve(); // one at a time, so that no entry gets lost
/** entry: { kind: 'octi' | 'search' | 'handover', said: your words, lines: what was done, seconds } */
export function writeLog(tab, { kind, said = '', lines = [], seconds }) {
  if (tab?.incognito) return last;
  last = last.then(async () => {
    const { log = [], keepLog } = await chrome.storage.local.get(['log', 'keepLog']);
    if (keepLog === false) return;
    let where = '';
    try { where = SITE[new URL(tab.url).host] || ''; } catch { /* not known */ }
    const entry = { at: Date.now(), kind, where, said: cut(said, 300), lines: lines.slice(0, 40).map((l) => cut(l, 400)), ...(seconds === undefined ? {} : { seconds }), version: chrome.runtime.getManifest?.().version };
    await chrome.storage.local.set({ log: [...log, entry].slice(-MOST) });
  }).catch(() => {}); // a log that cannot be written should never stop your question
  return last;
}
