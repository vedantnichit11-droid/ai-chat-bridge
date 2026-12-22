const $ = (id) => document.getElementById(id);

async function copy(button, text) {
  const label = button.textContent;
  await navigator.clipboard.writeText(text);
  button.textContent = 'Copied';
  setTimeout(() => { button.textContent = label; }, 1500);
}

// Only these two settings are saved, never chats.
const saved = await chrome.storage.local.get(['account', 'autoSend']);
$('account').value = saved.account || '0';
$('autoSend').checked = !!saved.autoSend;
$('account').addEventListener('change', () => chrome.storage.local.set({ account: $('account').value }));
$('autoSend').addEventListener('change', () => chrome.storage.local.set({ autoSend: $('autoSend').checked }));

for (const button of document.querySelectorAll('[data-copy]')) {
  button.addEventListener('click', () => copy(button, $(button.dataset.copy).content.textContent));
}

let report = null;
$('report').addEventListener('click', () => copy($('report'), JSON.stringify(report, null, 2)));
$('check').addEventListener('click', async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!/^https:\/\/(chatgpt|gemini\.google)\.com\//.test(tab?.url || '')) {
    $('result').textContent = 'Open a ChatGPT or Gemini chat first, then click this again.';
    return;
  }
  report = await chrome.tabs.sendMessage(tab.id, { type: 'check' }).catch(() => null);
  $('report').hidden = !report;
  if (!report) {
    $('result').textContent = 'The extension is not running on this page. Refresh the page, then check again.';
    return;
  }
  const mark = (ok, text) => `${ok ? '✓' : '✗'} ${text}`;
  $('result').textContent = [mark(true, `running on ${report.site}`), mark(report.replies, 'replies'),
    mark(report.userMessages, 'your messages'), mark(report.messageBox, 'message box'),
    mark(report.commandSeen, 'search command in the newest reply')].join(' · ');
});
