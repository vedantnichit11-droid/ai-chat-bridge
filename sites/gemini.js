// Everything that depends on Gemini's page layout lives here.
// Injected only into the tab the extension opens. If Google redesigns the site, fix SEL.
(() => {
  if (globalThis.__acbGemini) return;

  const SEL = {
    sidebar: 'bard-sidenav, side-navigation-v2, side-navigation-content, conversations-list, mat-sidenav, nav',
    // Only real <input> elements: the prompt box is not one, so we can never send a prompt by accident.
    searchInput: ['search-page input', 'input[type="search"]', 'input[placeholder*="search" i]',
      'input[aria-label*="search" i]', 'main input[type="text"]', 'main input:not([type])'],
    // Result rows that carry no chat id; these are opened by clicking.
    searchRow: 'search-snippet, search-result, [data-test-id*="search-result"]',
    userTurn: 'user-query, [data-test-id="user-query"]', // the old page, then the new one
    modelTurn: 'model-response, [data-test-id="model-response"]',
    userText: '.query-text, user-query-content, [data-testid="user-prompt-content"]',
    modelText: 'message-content, .markdown, [data-model-response-turn-id]',
    hidden: '.cdk-visually-hidden, .visually-hidden, .screen-reader-only, .sr-only, button, mat-icon, script, style, svg',
  };
  const BLOCK = /^(P|DIV|LI|UL|OL|H[1-6]|PRE|TR|TABLE|BLOCKQUOTE|BR|SECTION)$/;
  // Browsers slow down timers in background tabs, so ask the extension to do the waiting.
  async function sleep(ms) {
    if (document.hidden && globalThis.chrome?.runtime?.id) {
      try {
        await chrome.runtime.sendMessage({ type: 'sleep', ms });
        return;
      } catch { /* fall back to a normal timer */ }
    }
    await new Promise((r) => setTimeout(r, ms));
  }

  function textOf(el) {
    let out = '';
    const codes = []; // code keeps its spaces and lines, and gets marks around it like in the direct way
    (function walk(node) {
      if (node.nodeType === 3) { out += node.data; return; }
      if (node.nodeType !== 1 || node.matches(SEL.hidden)) return;
      if (node.matches('code-block, pre')) {
        const code = node.querySelector('pre code, code, pre') || node;
        const label = node.querySelector('.code-block-decoration');
        const language = (label ? textOf(label) : '').match(/^[\w+#]+/)?.[0].toLowerCase() || '';
        out += `\n\0${codes.push(`\`\`\`${language}\n${code.textContent.trimEnd()}\n\`\`\``) - 1}\0\n`;
        return;
      }
      const block = BLOCK.test(node.tagName);
      if (block) out += '\n';
      node.childNodes.forEach(walk);
      if (block) out += '\n';
    })(el);
    return out.replace(/[ \t\u00a0]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{2,}/g, '\n').trim().replace(/\0(\d+)\0/g, (_, i) => codes[i]);
  }

  /** The visible text of the open chat, for when Gemini has renamed its message elements. */
  function plainText() {
    const main = document.querySelector('main, [role="main"], chat-window');
    if (!main) return '';
    const copy = main.cloneNode(true);
    copy.querySelectorAll(`${SEL.sidebar}, input, textarea, [contenteditable], rich-textarea`).forEach((el) => el.remove());
    return textOf(copy);
  }

  const inSidebar = (el) => !!el.closest(SEL.sidebar);
  /** Lines of text in a list item. Icons are written as words such as "chat_bubble", so leave those out. */
  function linesOf(el) {
    const icon = /^[a-z]+(_[a-z0-9]+)+$/;
    // A title and its preview can be side by side with nothing between them, so read each piece of text on its own line.
    const pieces = [];
    const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) {
      const { parentElement: p, data } = walk.currentNode;
      if (!data.trim() || p.closest(SEL.hidden)) continue;
      const box = p.closest('b, mark, strong, em')?.parentElement || p; // highlighted search words stay in their line
      if (pieces.at(-1)?.box === box) pieces.at(-1).text += data;
      else pieces.push({ box, text: data });
    }
    const lines = pieces.map((x) => x.text.replace(/\s+/g, ' ').trim()).join('\n').replace(/^chat_bubble(_outline)?\b\s*/, '').split('\n');
    while (lines.length > 1 && icon.test(lines[0])) lines.shift();
    return lines;
  }
  const titleOf = (el) => linesOf(el)[0].slice(0, 150);

  function idOf(el) {
    const href = el.getAttribute('href') || '';
    const link = href.match(/\/(?:app|gem\/[^/?#]+)\/([0-9a-f]{10,})/i);
    if (link) return { id: link[1], url: new URL(href, 'https://gemini.google.com').href };
    const log = (el.getAttribute('jslog') || '').match(/\bc_([0-9a-f]{10,})/i);
    return log ? { id: log[1], url: 'https://gemini.google.com/app/' + log[1] } : null;
  }

  function chats(sidebar) {
    const found = new Map();
    for (const el of document.querySelectorAll('a[href*="/app/"], a[href*="/gem/"], [jslog*="c_"]')) {
      if (inSidebar(el) !== sidebar) continue;
      const hit = idOf(el);
      if (!hit) continue;
      const title = titleOf(el);
      // The search page shows a line of the chat under its title. It helps to pick the right one.
      const snippet = linesOf(el).slice(1).join(' ').slice(0, 400);
      if (!found.has(hit.id) || (!found.get(hit.id).title && title)) found.set(hit.id, { ...hit, title, snippet });
    }
    return [...found.values()];
  }

  const rows = () => [...document.querySelectorAll(SEL.searchRow)].filter((el) => !inSidebar(el));

  function searchInput() {
    for (const s of SEL.searchInput) {
      const el = [...document.querySelectorAll(s)].find((e) => !e.disabled && !e.readOnly);
      if (el) return el;
    }
    return null;
  }

  function loggedOut() {
    return document.readyState !== 'loading' && !!document.querySelector('a[href*="accounts.google.com/ServiceLogin"]') && !chats(true).length;
  }

  /** Google's "unusual traffic" page. We stop here; only you should answer it. */
  function stopIfBlocked() {
    if (document.querySelector('#captcha-form, iframe[src*="/recaptcha/"][src*="bframe"]:not([style*="hidden"])')
      || /unusual traffic/i.test(document.title + (document.querySelector('main, user-query') ? '' : document.body?.textContent.slice(0, 3000)))) {
      throw Object.assign(new Error('Google wants to check that you are human. Open Gemini yourself, finish the check, and wait a while before searching again.'), { code: 'blocked' });
    }
  }

  const signature = () => JSON.stringify([chats(false).map((c) => c.id), rows().map(textOf)]);

  const api = {
    /** Waits until the search page is usable. */
    async ready(ms) {
      const end = Date.now() + ms;
      stopIfBlocked();
      while (Date.now() < end && !searchInput() && !loggedOut()) await sleep(100);
      // Let the default list of recent chats settle, so it is not mistaken for results.
      let before = '';
      let same = 0;
      for (let i = 0; i < 15 && searchInput() && same < 3; i++) {
        await sleep(120);
        const now = signature();
        same = now === before && (chats(false).length || rows().length) ? same + 1 : 0;
        before = now;
      }
      if (!searchInput()) stopIfBlocked();
      return { loggedOut: loggedOut(), hasInput: !!searchInput() };
    },

    /** status: 'ok' (list reacted), 'unchanged' (cannot trust the list) or 'no-input'. */
    async search(query, ms) {
      const input = searchInput();
      if (!input) return { status: 'no-input', chats: [], rows: [] };
      const before = signature();
      input.focus();
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, query);
      input.dispatchEvent(new InputEvent('input', { bubbles: true, data: query, inputType: 'insertText' }));
      const start = Date.now();
      let last = before;
      let stableSince = start;
      let pressedEnter = false;
      while (Date.now() - start < ms) {
        await sleep(120);
        const now = signature();
        if (now !== last) { last = now; stableSince = Date.now(); }
        const empty = !chats(false).length && !rows().length;
        // An empty list may just be loading, so give it longer.
        if (now !== before && Date.now() - stableSince > (empty ? 2500 : 700)) break;
        if (!pressedEnter && now === before && Date.now() - start > ms / 2) {
          pressedEnter = true;
          for (const type of ['keydown', 'keyup']) {
            input.dispatchEvent(new KeyboardEvent(type, { key: 'Enter', code: 'Enter', keyCode: 13, bubbles: true }));
          }
        }
      }
      return { status: last === before ? 'unchanged' : 'ok', chats: chats(false), rows: rows().map(titleOf) };
    },

    clickRow(title) {
      const row = rows().find((el) => titleOf(el) === title);
      if (!row) return false;
      (row.querySelector('a, [role="button"], [role="option"], [tabindex]') || row).click();
      return true;
    },

    /** Recent chats: the search page's own list if there is one, plus the sidebar. */
    recent: () => ({ main: chats(false), sidebar: chats(true), rows: rows().map(titleOf) }),

    /** Reads the messages Gemini has loaded in the open chat. */
    async readChat(ms, id = '') {
      const start = Date.now();
      const end = start + ms;
      let last = -1;
      let stable = 0;
      let turns = [];
      while (Date.now() < end && stable < 3) {
        await sleep(200);
        if (id && !location.pathname.includes(id)) throw new Error('chat not open yet');
        turns = [...document.querySelectorAll(`${SEL.userTurn}, ${SEL.modelTurn}`)].map((el) => {
          const user = el.matches(SEL.userTurn);
          const body = el.querySelector(user ? SEL.userText : SEL.modelText) || el;
          return { role: user ? 'You' : 'Gemini', text: textOf(body) };
        }).filter((t) => t.text);
        if (!turns.length && Date.now() - start > ms / 2) {
          const text = plainText();
          if (text.length > 40) turns = [{ role: 'Chat', text }];
        }
        const size = turns.reduce((n, t) => n + t.text.length, 0);
        stable = size > 0 && size === last ? stable + 1 : 0;
        last = size;
      }
      return { url: location.href, turns };
    },

    /**
     * Files in a chat, newest first. Gemini's page does not show their addresses, so this makes the same
     * request the page makes to load the chat. The page's token stays here and goes only to gemini.google.com.
     */
    async files(id, account, keys = {}) {
      const scripts = [...document.scripts].map((s) => s.textContent).join('\n');
      const value = (name) => keys[name] || scripts.match(new RegExp(`"?${name}"?\\s*:\\s*"([^"]+)"`))?.[1];
      const [at, bl, sid] = ['SNlM0e', 'cfb2h', 'FdrFJe'].map(value);
      const prefix = location.pathname.match(/^\/u\/\d+/)?.[0] || '';
      const files = new Map();
      const steps = [at ? 'token' : 'no token']; // what happened, without any chat text
      let from = null;
      let limit = 10;
      for (let n = 0; n < 4 && !files.size; n++) { // 10 messages at a time
        const query = new URLSearchParams({ rpcids: 'hNvQHb', 'source-path': location.pathname, rt: 'c', _reqid: String(100000 + n) });
        if (bl) query.set('bl', bl);
        if (sid) query.set('f.sid', sid);
        const ask = JSON.stringify([[['hNvQHb', JSON.stringify([`c_${id}`, limit, from, 1, [1], [4], null, 1]), null, 'generic']]]);
        const res = await fetch(`${prefix}/_/BardChatUi/data/batchexecute?${query}`, { method: 'POST', credentials: 'include',
          headers: { 'X-Same-Domain': '1' }, body: new URLSearchParams({ 'f.req': ask, ...(at ? { at } : {}) }), signal: AbortSignal.timeout(15000) })
          .catch((e) => ({ status: e.name }));
        const text = res.ok ? await res.text() : '';
        let data = null;
        for (const line of text.split('\n')) {
          if (!line.startsWith('[')) continue;
          try { data ??= JSON.parse(line).find((x) => x[0] === 'wrb.fr' && x[1] === 'hNvQHb' && x[2])?.[2]; } catch { /* not a complete line */ }
        }
        const links = (data?.match(/usercontent\.google\.com|googleusercontent\.com|drive\.google\.com/g) || []).length;
        steps.push(`reply ${res.status}, ${text.length} long, ${data ? `chat data, ${links} Google links` : 'no chat data'}`);
        if (!data) {
          if (limit === null || res.status === 429) break;
          limit = null; // Gemini's page also asks this way
          continue;
        }
        try {
          data = JSON.parse(data);
          globalThis.__acbCollect(data, files, account);
        } catch { steps.push('unknown data'); break; } // an error would be tried again and again
        from = typeof data[1] === 'string' ? data[1] : null;
        if (!from) break;
      }
      const names = new Set([...files.values()].map((f) => f.name));
      return { files: [...files.values()], gone: [...files.gone || []].filter((name) => !names.has(name)), note: steps.join('; ') };
    },

    /** Scrolls up until no older messages appear. Returns how many messages are loaded. */
    async loadOlder(ms) {
      const end = Date.now() + ms;
      const turns = () => document.querySelectorAll(`${SEL.userTurn}, ${SEL.modelTurn}`);
      const scrolls = (el) => el.scrollHeight > el.clientHeight + 5 && /auto|scroll/.test(getComputedStyle(el).overflowY);
      let quiet = 0;
      while (Date.now() < end && quiet < 3) {
        const before = turns().length;
        let box = turns()[0]?.parentElement;
        while (box && !scrolls(box)) box = box.parentElement;
        if (!box) break;
        if (box.scrollTop === 0) box.scrollTop = 50; // moving away and back triggers loading again
        box.scrollTop = 0;
        box.dispatchEvent(new Event('scroll')); // background tabs may not send this themselves
        await sleep(600);
        quiet = turns().length > before ? 0 : quiet + 1;
      }
      return turns().length;
    },

    path: () => location.pathname,

    /** Page structure only: counts and attribute names, never chat text or ids. */
    report() {
      const count = (list) => list.reduce((o, k) => { o[k] = (o[k] || 0) + 1; return o; }, {});
      const all = [...document.querySelectorAll('*')];
      return {
        path: location.pathname.replace(/[0-9a-f]{10,}/gi, '<id>'),
        language: document.documentElement.lang,
        loggedOut: loggedOut(),
        inputs: [...document.querySelectorAll('input')].map((e) => ({
          type: e.type, placeholder: e.placeholder, label: e.getAttribute('aria-label'), sidebar: inSidebar(e),
        })),
        chatsInMain: chats(false).length,
        chatsInSidebar: chats(true).length,
        rows: rows().length,
        customElements: count(all.map((e) => e.tagName.toLowerCase()).filter((t) => t.includes('-'))),
        testIds: count(all.map((e) => e.getAttribute('data-test-id')).filter(Boolean)),
        mainRoles: count(all.filter((e) => !inSidebar(e) && e.getAttribute('role'))
          .map((e) => `${e.tagName.toLowerCase()}[${e.getAttribute('role')}].${[...e.classList].join('.')}`)),
      };
    },
  };
  globalThis.__acbGemini = api;
})();
