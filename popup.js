const $ = (id) => document.getElementById(id);

async function copy(button, text) {
  const label = button.textContent;
  await navigator.clipboard.writeText(text);
  button.textContent = 'Copied';
  setTimeout(() => { button.textContent = label; }, 1500);
}

// Saved: these settings, the names of your Google accounts and your own log (lib/log.js). Never the text of chats.
const saved = await chrome.storage.local.get(['account', 'accountEmail', 'accounts', 'accountsAt', 'autoSend', 'buddy']);
let accounts = saved.accounts || {};
$('autoSend').checked = !!saved.autoSend;
$('buddy').checked = saved.buddy !== false;

function showAccounts() {
  const slots = Object.keys(accounts).sort((a, b) => a - b);
  const byEmail = slots.find((n) => saved.accountEmail && accounts[n].email === saved.accountEmail);
  const chosen = byEmail || saved.account || '0';
  const option = (value, name, detail = '') => {
    const o = new Option(name, value, false, value === chosen);
    if (detail) {
      const small = document.createElement('small');
      small.textContent = detail;
      o.append(' ', small);
    }
    return o;
  };
  const list = slots.map((n) => (accounts[n].name ? option(n, accounts[n].name, accounts[n].email) : option(n, accounts[n].email)));
  if (!accounts[0]) list.unshift(option('0', 'Default account'));
  if (chosen !== 'all' && chosen !== '0' && !accounts[chosen]) list.push(option(chosen, `Account ${Number(chosen) + 1}`, 'not found'));
  if (list.length > 1 || chosen === 'all') list.push(option('all', 'All accounts', 'slower'));
  const face = $('account').querySelector('button'); // the closed menu; older browsers leave it out
  $('account').replaceChildren(...(face ? [face] : []), ...list);
  document.body.style.setProperty('--accounts', list.length);
}

/** Asks Gemini who is signed in: one small page request per account, no tabs. */
async function scan() {
  await chrome.storage.local.set({ accountsAt: Date.now() }); // even if it fails, do not ask again on every click
  $('accountNote').textContent = 'Finding your accounts…';
  const found = {};
  for (let n = 0; n < 10; n++) { // the most Google lets you sign in to at once
    const url = `https://gemini.google.com/${n ? `u/${n}/` : ''}app`;
    let res;
    let html;
    try {
      res = await fetch(url, { credentials: 'include', signal: AbortSignal.timeout(10000) });
      html = await res.text();
    } catch { // no connection, so keep what we knew about the rest
      if (n) for (const [slot, a] of Object.entries(accounts)) if (Number(slot) >= n) found[slot] = a;
      break;
    }
    // Google sends you elsewhere if there is no such account.
    if (!res.ok || (n && !new URL(res.url).pathname.startsWith(`/u/${n}/`))) break;
    const account = globalThis.__acbAccount(new DOMParser().parseFromString(html, 'text/html'), html);
    if (!account || Object.values(found).some((a) => a.email === account.email)) break;
    // The full page also shows the name. Keep it if we have seen it before.
    const known = Object.values(accounts).find((a) => a.email === account.email);
    found[n] = { name: account.name || known?.name || '', email: account.email };
  }
  if (Object.keys(found).length) {
    accounts = found;
    await chrome.storage.local.set({ accounts });
    $('accountNote').textContent = '';
  } else {
    $('accountNote').textContent = Object.keys(accounts).length ? 'Could not refresh the list.'
      : 'Could not read your account names. Open Gemini once with each account and they will appear here.';
  }
  showAccounts();
}

showAccounts();
$('account').addEventListener('change', () => {
  saved.account = $('account').value;
  saved.accountEmail = accounts[saved.account]?.email || '';
  chrome.storage.local.set({ account: saved.account, accountEmail: saved.accountEmail });
});
$('rescan').addEventListener('click', scan);
$('log').addEventListener('click', async () => { await chrome.tabs.create({ url: chrome.runtime.getURL('log.html') }); window.close(); });
$('autoSend').addEventListener('change', () => chrome.storage.local.set({ autoSend: $('autoSend').checked }));

$('buddy').addEventListener('change', () => chrome.storage.local.set({ buddy: $('buddy').checked }));

// Mr Octi does the rest on the page of that app, see sites/guide.js.
const Guide = globalThis.__acbGuide;
const NEXT = { works: ['Check', 'check'], saved: ['Test it', 'test'] };
async function showApps() {
  const all = await Guide.states();
  $('apps').replaceChildren(...Guide.ORDER.map((site) => {
    const state = all[site];
    const [label, step] = (!Guide.needs(state, site) && NEXT[state.state]) || ['Set up', 'start'];
    const row = document.createElement('li');
    const name = document.createElement('span');
    const small = document.createElement('small');
    small.textContent = Guide.say(state);
    name.append(`${Guide.SIGN[state?.state] || '–'} ${Guide.NAME[site]}`, small);
    const go = document.createElement('button');
    go.textContent = label;
    go.setAttribute('aria-label', `${label}: ${Guide.NAME[site]}`);
    if (step === 'test' || state?.state === 'failed') go.className = 'primary';
    go.addEventListener('click', async () => {
      await Guide.plan(site, step);
      await chrome.tabs.create({ url: Guide.HOME[site] });
      window.close();
    });
    row.append(name, go);
    return row;
  }));
}
await showApps();

let report = null;
$('report').addEventListener('click', () => copy($('report'), JSON.stringify(report, null, 2)));
$('check').addEventListener('click', async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!/^https:\/\/(chatgpt\.com|gemini\.google\.com|claude\.ai)\//.test(tab?.url || '')) {
    $('result').textContent = 'Open a ChatGPT, Gemini or Claude chat first, then click this again.';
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
    mark(report.userMessages, 'your messages'), mark(report.messageBox || report.otherBox, 'message box'),
    mark(report.commandSeen, 'search command in the newest reply')].join(' · ');
});

if (Date.now() - (saved.accountsAt || 0) > 24 * 3600000) await scan();
