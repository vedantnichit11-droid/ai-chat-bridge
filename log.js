// The page with your own log. lib/log.js writes it.
const $ = (id) => document.getElementById(id);
const KIND = { octi: 'You told Mr Octi', search: 'Search', handover: 'Handover' };
const CHAT = /https:\/\/(?:gemini\.google\.com|chatgpt\.com|claude\.ai)\/\S*/;
let log = [];

const when = (at) => new Date(at).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', second: '2-digit' });
const head = (e) => `${KIND[e.kind] || e.kind}${e.where ? ` in ${e.where}` : ''} · ${when(e.at)}${e.seconds === undefined ? '' : ` · ${e.seconds}s`}`;

function add(parent, name, text = '', className = '') {
  const el = document.createElement(name);
  el.textContent = text;
  el.className = className;
  parent.append(el);
  return el;
}

function show() {
  $('none').hidden = log.length > 0;
  $('copy').disabled = $('empty').disabled = !log.length;
  $('log').replaceChildren(...log.toReversed().map((e) => {
    const row = document.createElement('li');
    add(row, 'span', head(e), 'tag');
    if (e.said) add(row, 'q', e.said);
    const list = add(row, 'ul');
    for (const line of e.lines) {
      const [link] = line.match(CHAT) || [];
      const item = add(list, 'li', link ? line.replace(link, '') : line);
      if (link) Object.assign(add(item, 'a', 'open'), { href: link, target: '_blank', rel: 'noreferrer' });
    }
    return row;
  }));
}

async function load() {
  const saved = await chrome.storage.local.get(['log', 'keepLog']);
  log = saved.log || [];
  $('keep').checked = saved.keepLog !== false;
  show();
}

$('copy').addEventListener('click', async () => {
  await navigator.clipboard.writeText(log.toReversed().map((e) => [head(e), ...(e.said ? [`“${e.said}”`] : []), ...e.lines.map((l) => `- ${l}`)].join('\n')).join('\n\n'));
  $('copy').textContent = 'Copied';
  setTimeout(() => { $('copy').textContent = 'Copy log'; }, 1500);
});
$('empty').addEventListener('click', () => chrome.storage.local.remove('log'));
$('keep').addEventListener('change', () => chrome.storage.local.set({ keepLog: $('keep').checked }));
chrome.storage.onChanged.addListener(load); // new entries appear by themselves
await load();
