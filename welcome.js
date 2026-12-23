// The setup page. It opens after installing, and from the popup.
const text = (id) => document.getElementById(id).content.textContent;
const open = (url) => chrome.tabs.create({ url });

async function copy(button, words) {
  const label = button.textContent;
  const ok = await navigator.clipboard.writeText(words).then(() => true, () => false);
  button.textContent = ok ? 'Copied' : 'Could not copy';
  setTimeout(() => { button.textContent = label; }, 1500);
  return ok;
}

for (const b of document.querySelectorAll('[data-open]')) b.addEventListener('click', () => open(b.dataset.open));
for (const b of document.querySelectorAll('[data-copy]')) b.addEventListener('click', () => copy(b, text(b.dataset.copy)));

// Leaves a note for sites/bridge.js, which picks it up once when the page opens.
const SETUPS = {
  chatgpt: { site: 'ChatGPT', kind: 'message', text: text('forChatGPT'), url: 'https://chatgpt.com/',
    next: 'The setup text is ready. Press Send. When ChatGPT replies “Saved”, go back to the setup page.' },
  gemini: { site: 'Gemini', kind: 'settings', text: text('forGemini'), url: 'https://gemini.google.com/app',
    steps: ['Open Settings (bottom left).', 'Click Personal context, or Personal Intelligence.',
      'Under “Instructions for Gemini”, click + Add.', 'Paste the text and save. Then go back to the setup page.'] },
  claude: { site: 'Claude', kind: 'settings', text: text('forClaude'), url: 'https://claude.ai/new',
    steps: ['Click your initials (bottom left), then Settings.', 'Click Your Claude. Some people see Account or Profile.',
      'Paste the text in the Instructions box and save.', 'Then go back to the setup page.'] },
  try: { site: 'ChatGPT', kind: 'message', text: text('forTry'), url: 'https://chatgpt.com/',
    next: 'Your question is ready. Press Send, then watch this corner.' },
};
for (const b of document.querySelectorAll('[data-setup]')) b.addEventListener('click', async () => {
  const { url, ...note } = SETUPS[b.dataset.setup];
  if (note.kind === 'settings') note.copied = await copy(b, note.text);
  await chrome.storage.local.set({ setupNote: { ...note, at: Date.now() } });
  open(url);
});

// Which steps you ticked.
const boxes = [...document.querySelectorAll('.done input')];
const { setupDone = [] } = await chrome.storage.local.get('setupDone');
function showProgress() {
  const n = boxes.filter((b) => b.checked).length;
  document.getElementById('progress').textContent = n === boxes.length ? 'All done! You can close this page.' : `${n} of ${boxes.length} steps done`;
}
for (const box of boxes) {
  box.checked = setupDone.includes(box.value);
  box.addEventListener('change', () => {
    chrome.storage.local.set({ setupDone: boxes.filter((b) => b.checked).map((b) => b.value) });
    showProgress();
  });
}
showProgress();
