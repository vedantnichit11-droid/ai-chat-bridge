// Searches and reads your Gemini chats using the same requests gemini.google.com makes for its own pages,
// so no chat has to be opened. It runs inside a gemini.google.com tab with your existing login.
// The page token stays in this tab's memory: it is never saved, logged, or sent anywhere except gemini.google.com.
// These requests are not an official API, so Google can change them at any time. If one fails,
// lib/sources.js goes back to reading the pages (sites/gemini.js).
(() => {
  if (globalThis.__acbGeminiApi) return;

  // Name of the search in Gemini's own code (from github.com/nikolaylosev/ai-chat-exporter, MIT).
  const SEARCH = '2/K8E27Heba8OSmgPWZSroaOwNyMHTHlBpkN2LKwYd1+w=';
  const LIBRARY = '2/RIXyYDN+e29IXdUv5dSoTlrlCqPtWXcNWiRITYwkUmU=';
  const KEEP_MS = 10 * 60000;
  const ORIGIN = 'https://gemini.google.com';
  const pages = new Map(); // account number -> page token
  let lastRead = []; // the replies of the last chat, only for layout()
  let newSearch = true;
  let count = 100000;

  const fail = (code, message) => Object.assign(new Error(message), { code });
  const prefixOf = (account) => (account > 0 ? `/u/${account}` : '');

  async function get(path, init = {}) {
    const res = await fetch(ORIGIN + path, { credentials: 'include', signal: AbortSignal.timeout(12000), ...init });
    if (res.status === 429) throw fail('rate_limit', 'Gemini is limiting searches right now. Wait a while and try again.');
    return res;
  }

  async function open(account) {
    const known = pages.get(account);
    if (known && Date.now() - known.at < KEEP_MS) return known;
    const res = await get(`${prefixOf(account)}/app`);
    if (account > 0 && res.url && !new URL(res.url).pathname.startsWith(`/u/${account}/`)) {
      throw fail('no_account', `Account ${account + 1} is not signed in to Gemini in this browser profile.`);
    }
    const html = res.ok ? await res.text() : '';
    const value = (name) => html.match(new RegExp(`"${name}"\\s*:\\s*"([^"]+)"`))?.[1];
    const page = { at: Date.now(), token: value('SNlM0e'), build: value('cfb2h'), session: value('FdrFJe') };
    if (!page.token) throw new Error(`no page token (${res.status})`);
    pages.set(account, page);
    return page;
  }

  /** One request in the form Gemini's pages use. Returns its data. */
  async function ask(account, name, args, path, again = true) {
    const page = await open(account);
    const query = new URLSearchParams({ rpcids: name, 'source-path': prefixOf(account) + path, rt: 'c', _reqid: String(count += 100000) });
    if (page.build) query.set('bl', page.build);
    if (page.session) query.set('f.sid', page.session);
    const res = await get(`${prefixOf(account)}/_/BardChatUi/data/batchexecute?${query}`, {
      method: 'POST',
      headers: { 'X-Same-Domain': '1' },
      body: new URLSearchParams({ 'f.req': JSON.stringify([[[name, JSON.stringify(args), null, 'generic']]]), at: page.token }),
    });
    if ([400, 401, 403].includes(res.status) && again) { // the token may be old
      pages.delete(account);
      return ask(account, name, args, path, false);
    }
    if (!res.ok) throw new Error(`${name}: error ${res.status}`);
    for (const line of (await res.text()).split('\n')) {
      if (!line.startsWith('[')) continue;
      let rows;
      try { rows = JSON.parse(line); } catch { continue; }
      const row = rows.find((r) => r?.[0] === 'wrb.fr' && r[1] === name);
      if (typeof row?.[2] === 'string') return JSON.parse(row[2]);
      if (row) throw Object.assign(new Error(`${name}: no data (${row[5]?.[0] ?? 'no reason'})`), { empty: !row[5], reason: row[5]?.[0] });
    }
    throw new Error(`${name}: unknown reply`);
  }

  function toChat(id, title, snippet = '') {
    const plain = String(id).replace(/^c_/, '');
    if (!/^[0-9a-f]{10,}$/i.test(plain)) return null;
    return { id: plain, title: typeof title === 'string' ? title.trim().slice(0, 150) : '', url: `${ORIGIN}/app/${plain}`, snippet: snippet.slice(0, 2000) };
  }

  /** One of the questions Gemini's own pages ask. Its name changes when Google changes the page. */
  async function look(name, variables, account) {
    const params = new URLSearchParams({ query_signature: name, variables: JSON.stringify(variables) });
    const res = await get(`${prefixOf(account)}/_/BardChatUi/graphql/schemas/GEMINI_WEB_GRAPHQL/executeQuery?${params}`);
    if (!res.ok) throw new Error(`search: error ${res.status}`);
    return [JSON.parse((await res.text()).replace(/^\)\]\}'\s*/, ''))].flat()[0]?.data?.viewer;
  }

  async function newestSearch(query, account) {
    const viewer = await look(SEARCH, { excludeMonothreadTaskConversations: false, includeEnterpriseStatus: true, query, queryEmpty: false, searchHistoryPageSize: 50 }, account);
    const rpcs = viewer?.rpcs;
    if (!rpcs || !('searchHistory' in rpcs)) throw new Error('search: unknown reply');
    if (rpcs.searchHistory === null) return []; // nothing found
    if (!Array.isArray(rpcs.searchHistory.historySnippets)) throw new Error('search: unknown list');
    return rpcs.searchHistory.historySnippets.map((h) => toChat(h.conversation?.conversationId, h.conversation?.title,
      (h.snippets || []).map((s) => s?.text || '').join('\n'))).filter(Boolean);
  }

  async function olderSearch(query, account) {
    const data = await ask(account, 'unqWSc', [query], '/search');
    if (!Array.isArray(data)) throw new Error('unqWSc: unknown list');
    return (Array.isArray(data[0]) ? data[0] : []).map((r) => toChat(r?.[0]?.[0], r?.[0]?.[1],
      (Array.isArray(r?.[2]) ? r[2] : []).map((s) => (typeof s?.[1] === 'string' ? s[1] : '')).join('\n'))).filter(Boolean);
  }

  /** Gemini marks up some answers with its own tags. Keep their words. Code is left as it is. */
  const ATTR = '(?:\\s+\\w+="[^"]*")*\\s*';
  const tag = (names, end = '') => new RegExp(`<${end}(?:${names})${ATTR}/?>`, 'g');
  const attr = (t, name) => t.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1] || '';
  const untag = (text) => text.split(/(```[^]*?(?:```|$)|`[^`\n]*`)/).map((part, i) => (i % 2 ? part : part
    .replace(new RegExp(`<Expansion${ATTR}>([^]*?)</Expansion>`, 'g'), (t, body) => `${attr(t, 'term')} (${body.trim()})`)
    .replace(tag('Image'), (t) => `(picture: ${attr(t, 'alt') || attr(t, 'caption') || 'no description'})`)
    .replace(tag('FollowUp|\\w*Elicitation'), '') // suggested next questions
    .replace(tag('Step'), (t) => attr(t, 'title') + (attr(t, 'subtitle') ? ` (${attr(t, 'subtitle')})` : ''))
    .replace(tag('Steps|ElicitationsGroup'), '')
    .replace(tag('Step|Steps|ElicitationsGroup|\\w*Elicitation|FollowUp', '/'), ''))).join('');

  const clean = (text) => untag(text)
    .replace(/https?:\/\/googleusercontent\.com\/\S+/g, '(picture)') // a placeholder, not a real address
    .replace(/\[cite(_start|:[^\]]*)\]/g, '')
    .replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();

  const CHIP = /https?:\/\/googleusercontent\.com\/immersive_entry_chip\/(\d+)\S*/g;
  const PDF = 26; // the number Gemini gives to a PDF
  const PAGE = /^\s*<(?:!doctype|html)\b/i;
  /** The web page of a document that Gemini made. */
  const pageIn = (d) => (Array.isArray(d) && typeof d[4] !== 'string' ? d.find((x) => Array.isArray(x) && PAGE.test(x[2]))?.[2] : undefined);
  /** What Gemini wrote in Canvas, the panel next to the chat. An answer only has a link to it. */
  function canvases(answer) {
    return (Array.isArray(answer?.[30]) ? answer[30] : []).map((d) => {
      if (typeof d?.[4] !== 'string' || !d[4].trim()) return '';
      const [title, name] = [d[2], d[9]].map((x) => (typeof x === 'string' ? x.trim() : ''));
      const code = d[4].match(/^\s*(`{3,})([^\n]*)\n([^]*?)\n?\1?\s*$/);
      if (!code) return `[canvas: ${title || name || 'document'}]\n${d[4].trim()}`;
      const marks = code[3].includes('```') ? '`````' : '```';
      return `**${name || title || 'Canvas'}**\n${marks}${code[2]}\n${code[3]}\n${marks}`;
    });
  }
  /** The answer as text, with each Canvas where its link is. */
  function answerText(answer) {
    const pages = canvases(answer);
    const text = typeof answer?.[1]?.[0] === 'string' ? answer[1][0] : '';
    const used = new Set();
    const out = clean(text.replace(CHIP, (link, n) => (pages[n] ? `\u0001${n}\u0001` : pageIn(answer[30]?.[n]) ? '' : link))).replace(/\u0001(\d+)\u0001/g, (_, n) => { used.add(Number(n)); return `\n${pages[n]}\n`; });
    return [out, ...pages.filter((page, i) => page && !used.has(i))].join('\n\n').replace(/^\n+|\n+$/g, '');
  }

  /** Documents Gemini made, such as a PDF in your library. It keeps them as web pages, and makes the PDF only when you download it. */
  function documents(answer) {
    return (Array.isArray(answer?.[30]) ? answer[30] : []).flatMap((d) => {
      const text = pageIn(d);
      if (!text) return []; // for example a Canvas with its text
      const title = [d[2], d[9]].find((x) => typeof x === 'string' && x.trim())?.trim().replace(/\.html?$/i, '') || 'document';
      return [{ from: 'gemini', name: `${title.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').slice(0, 120).trim()}.html`, ...(d[10] === PDF ? { as: 'PDF' } : {}), text, size: text.length }];
    });
  }
  const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
  /** What you can read on a web page. */
  const readable = (page) => page.replace(/<!--[^]*?-->|<(style|script|svg|head)\b[^]*?<\/\1>/gi, ' ').replace(/<\/(?:p|div|h\d|li|tr|section)>|<br\b[^>]*>/gi, '\n').replace(/<\/t[dh]>/gi, ' | ').replace(/<[^>]+>/g, '')
    .replace(/&(\w+);/g, (all, n) => NAMED[n] ?? all).replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Math.min(Number(n), 0x10ffff))).replace(/[ \t]+/g, ' ').replace(/ ?\n\s*/g, '\n').trim();

  const toList = (rows) => rows.map((r) => {
    const chat = toChat(r?.[0], r?.[1]);
    return chat && { ...chat, used: toMs(r?.[5]?.[0]) };
  }).filter(Boolean);
  const LIST_FILTER = [null, null, 1, null, null, null, null, null, null, 1];
  /** Part of the list of chats. An account without chats gives an empty reply, and one that never opened Gemini an error with the number 9. */
  const listOf = async (account, size, from = null) => {
    const data = await ask(account, 'MaZiqc', [size, from, LIST_FILTER], '/app').catch((e) => { throw e.reason === 9 && !from ? fail('no_gemini', 'This Google account has not used Gemini yet.') : e; });
    return Array.isArray(data) && !data.length ? [null, null, []] : data;
  };
  const toMs = (seconds) => (typeof seconds === 'number' && seconds > 0 ? seconds * 1000 : undefined);

  const api = {
    async search(query, account) {
      if (newSearch) {
        try {
          return await newestSearch(query, account);
        } catch (e) {
          if (e.code === 'rate_limit') throw e;
          newSearch = false;
        }
      }
      return olderSearch(query, account);
    },

    /** The documents in your library: { id: the chat it was made in, title, type, used }. */
    async documents(account) {
      const edges = (await look(LIBRARY, { documentsPreviewCount: 50 }, account))?.documents?.edges;
      if (!Array.isArray(edges)) throw new Error('library: unknown list');
      return edges.map(({ node } = {}) => ({ id: String(node?.responseIdentifier?.conversationId || '').replace(/^c_/, ''), title: String(node?.title || '').slice(0, 200),
        type: /PDF/.test(node?.artifactType) ? 'PDF' : '', used: Date.parse(node?.lastUpdateTimestamp) || undefined })).filter((d) => d.id && d.title);
    },

    /** Your latest chats, newest first. Gemini puts pinned chats on top, so sort by time. */
    async recent(account) {
      const data = await listOf(account, 30);
      if (!Array.isArray(data?.[2])) throw new Error('MaZiqc: unknown list');
      return toList(data[2]).sort((a, b) => (b.used || 0) - (a.used || 0));
    },

    /** One page of all your chats, to find the oldest. 100 is the most Gemini gives at once, so this needs the fewest requests. */
    async list(account, from = null) {
      let data;
      try {
        data = await listOf(account, 100, from);
      } catch (e) {
        if (from && e.empty) return { chats: [], next: null }; // Gemini's way of saying that was the last page
        throw e;
      }
      if (!Array.isArray(data?.[2]) && !from) throw new Error('MaZiqc: unknown list');
      return { chats: toList(data?.[2] || []), next: typeof data?.[1] === 'string' && data[1] ? data[1] : null };
    },

    /** How Gemini wrote down the last chat, without its text. For the report when a file was not found. */
    layout() {
      const out = globalThis.__acbLayout(lastRead);
      lastRead = [];
      return out;
    },

    /** Ten exchanges of a chat in reading order. `next` gets the ten before them. */
    async read(id, account, from = null) {
      const data = await ask(account, 'hNvQHb', [`c_${id}`, 10, from, 1, [1], [4], null, 1], `/app/${id}`).catch((e) => {
        // 5 is Google's number for "not found". Its search still lists chats you deleted.
        throw e.reason === 5 && !from ? fail('gone', 'This chat was deleted.') : e;
      });
      if (!Array.isArray(data?.[0])) throw new Error('hNvQHb: unknown list');
      lastRead = from ? [...lastRead, data[0]] : [data[0]];
      const files = new Map();
      const exchanges = data[0].map((t) => {
        const found = (part) => {
          const before = files.size;
          globalThis.__acbCollect(part, files, account);
          return [...files.values()].slice(before);
        };
        const mine = found(t?.[2]); // what you sent
        const made = found(t); // everything else: what Gemini made
        // The names help to find the chat, and tell the other assistant what was sent.
        const withNames = (text, list) => [text, ...list.map((f) => `[file: ${f.name}]`)].filter(Boolean).join('\n');
        const asked = t?.[2]?.[0]?.[0];
        const answers = Array.isArray(t?.[3]?.[0]) ? t[3][0] : [];
        const shown = answers.find((a) => a?.[0] === t[3][3]) || answers[0]; // the version you picked
        const question = withNames(typeof asked === 'string' ? clean(asked) : '', mine);
        const docs = documents(shown);
        const said = withNames([answerText(shown), ...docs.map((d) => `[document: ${d.name.replace(/\.html$/, '')}]\n${readable(d.text)}`)].join('\n\n').trim(), [...made, ...docs]);
        const turns = [];
        if (question) turns.push({ role: 'You', text: question, files: mine });
        if (said) turns.push({ role: 'Gemini', text: said, files: [...made, ...docs] });
        return turns;
      });
      const next = typeof data[1] === 'string' && data[1] ? data[1] : null;
      const names = new Set([...files.values()].map((f) => f.name));
      return { url: `${ORIGIN}${prefixOf(account)}/app/${id}`, turns: exchanges.reverse().flat(), next,
        gone: [...files.gone || []].filter((name) => !names.has(name)), // listed, but no longer offered for download
        used: from ? undefined : toMs(data[0][0]?.[4]?.[0]),
        made: next ? undefined : toMs(data[0].at(-1)?.[4]?.[0]) }; // only known once the first message is loaded
    },
  };

  // Every failure needs a code, otherwise it would be tried again until time runs out.
  globalThis.__acbGeminiApi = Object.fromEntries(Object.entries(api).map(([name, fn]) => [name, async (...args) => {
    try {
      return await fn(...args);
    } catch (e) {
      throw typeof e.code === 'string' ? e : fail('direct_failed', e.message);
    }
  }]));
})();
