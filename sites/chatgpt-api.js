// Searches and reads your ChatGPT chats using the same requests chatgpt.com makes for its own search box.
// It runs inside a chatgpt.com tab with your existing login. The login token stays in this page:
// it is never saved, logged, or sent anywhere except chatgpt.com.
// These requests are not an official API, so OpenAI can change them at any time.
(() => {
  if (globalThis.__acbChatGPT) return;

  const Files = globalThis.__acbFiles;
  const fail = (code, message) => Object.assign(new Error(message), { code });
  let login = null;

  async function getLogin() {
    if (login && Date.now() - login.at < 60000) return login;
    const res = await fetch('/api/auth/session', { credentials: 'include', signal: AbortSignal.timeout(15000) });
    const session = res.ok ? await res.json() : null;
    if (!session?.accessToken) throw fail('login', 'You are not logged in to ChatGPT in this browser.');
    login = { at: Date.now(), token: session.accessToken, account: session.account?.id };
    return login;
  }

  async function get(path) {
    const { token, account } = await getLogin();
    const headers = { Authorization: `Bearer ${token}` };
    if (account) headers['ChatGPT-Account-Id'] = account;
    const res = await fetch(`/backend-api${path}`, { headers, credentials: 'include', signal: AbortSignal.timeout(15000) });
    if (res.ok) return res.json();
    if (res.status === 401) {
      login = null;
      throw fail('login', 'Your ChatGPT login has expired. Refresh ChatGPT and try again.');
    }
    if (res.status === 429) throw fail('rate_limit', 'ChatGPT is limiting searches right now. Wait a minute and try again.');
    throw fail(`http_${res.status}`, `ChatGPT refused the search (error ${res.status}).`);
  }

  /** Lists give dates as text, chats give seconds. */
  const toMs = (time) => (typeof time === 'number' ? time * 1000 : Date.parse(time)) || undefined;

  const toChat = (item) => {
    const id = item.conversation_id || item.id;
    return { id, title: item.title || '', snippet: item.snippet || '', url: `https://chatgpt.com/c/${id}`, made: toMs(item.create_time), used: toMs(item.update_time) };
  };

  // A link to a file ChatGPT's code tool made: (sandbox:/mnt/data/report (1).pdf), or in quotes on a button.
  const SANDBOX = /\(<?sandbox:(\/mnt\/data\/(?:[^()\n>]|\([^()\n]*\))+)>?\)|\(sandbox:(\/mnt\/data\/[^)\n]+)\)|["']sandbox:(\/mnt\/data\/[^"'\n]+)["']/g;
  function decode(path) {
    try { return decodeURIComponent(path); } catch { return path; } // a name with a real % in it, such as "100%.pdf"
  }

  const FILE_ID = /^file[-_][\w-]{8,}$/;
  /** Files an answer quotes from. You may have uploaded them in another chat, so they are not attached to this one. */
  function citedFiles({ author, metadata = {} }, chat) {
    const found = new Map();
    const look = (value, depth) => {
      if (!value || typeof value !== 'object' || depth > 8) return;
      const [id, name] = [value.file_id ?? value.id, value.name ?? value.file_name ?? value.title];
      if (FILE_ID.test(id) && /\.\w{1,8}$/.test(name)) found.set(id, { chat, id, name, size: value.size ?? value.file_size_bytes, cited: true });
      Object.values(value).forEach((v) => look(v, depth + 1));
    };
    if (author?.role === 'assistant') look({ ...metadata, attachments: null }, 0);
    return [...found.values()];
  }

  /** Pictures and files in a message: ones you uploaded, and ones ChatGPT made. */
  function filesOf(message, chat) {
    const files = new Map();
    for (const a of message.metadata?.attachments || []) {
      if (a.id) files.set(a.id, { chat, id: a.id, name: a.name || 'file', size: a.size });
    }
    const { parts } = message.content || {};
    for (const p of Array.isArray(parts) ? parts : []) {
      const id = p?.content_type === 'image_asset_pointer' && String(p.asset_pointer).match(/file[-_][\w-]+/)?.[0];
      if (id && !files.has(id)) files.set(id, { chat, id, name: 'picture', size: p.size_bytes });
      // Files made by ChatGPT's code tool appear as links in its reply.
      for (const [, a, b, c] of typeof p === 'string' ? p.matchAll(SANDBOX) : []) {
        const path = decode((a || b || c).replace(/\\([()_])/g, '$1'));
        files.set(path, { chat, message: message.id, path, name: path.split('/').pop() });
      }
    }
    return [...files.values(), ...citedFiles(message, chat).filter((f) => !files.has(f.id)), ...webPictures(message).map((p) => ({ chat, ...p }))];
  }

  // Pictures from the web in an answer. The text only has <AsyncImage query="red panda"/>, the addresses are next to it.
  const PICTURE_TAG = /<AsyncImage(?:Group)?\b[^<>]*>/gi;
  const PICTURE_HOST = /^https:\/\/images\.openai\.com\//; // ChatGPT's own copies. The websites themselves are never contacted
  const subject = (tag = '') => {
    const [, a, b] = tag.match(/\b(?:query|alt|caption)=(?:"([^"]*)"|'([^']*)')/i) || [];
    return (a || b || '').replace(/[\\/:*?"<>|.[\]\s]+/g, ' ').trim().slice(0, 60).trim();
  };
  const pictureOf = (image) => image?.image_result ?? image ?? {};
  const addressOf = (image) => [image?.content_url, image?.thumbnail_url].find((u) => PICTURE_HOST.test(u || ''));

  const thumbOf = (image) => (PICTURE_HOST.test(image?.thumbnail_url || '') ? image.thumbnail_url : undefined);

  function webPictures({ content, metadata = {} }) {
    const found = new Map(); // address -> { label, thumb }
    const text = (Array.isArray(content?.parts) ? content.parts : []).filter((p) => typeof p === 'string').join('\n');
    const add = (urls, tag, { label = subject(tag), thumbs = [] } = {}) => { // thumbs: smaller copies, in the same order
      const list = [...new Set(urls)];
      // A single picture comes in several sizes, a group is several pictures.
      (/^<AsyncImageGroup/i.test(tag) ? list : list.slice(0, 1)).forEach((u) => { if (!found.has(u)) found.set(u, { label, thumb: thumbs[urls.indexOf(u)] }); });
    };
    const parts = (Array.isArray(metadata.genui_components) ? metadata.genui_components : []).filter((c) => /^async_?image/i.test(c?.type || ''));
    for (const c of parts) {
      const urls = (Array.isArray(c.safe_urls) ? c.safe_urls : []).map((u) => u?.url ?? u).filter((u) => typeof u === 'string' && PICTURE_HOST.test(u));
      const [full, inline] = ['fullsize', 'inline'].map((s) => urls.filter((u) => u.includes(`purpose=${s}`)));
      const sizes = [full, inline, urls].find((l) => l.length) || [];
      const tag = [text.slice(c.start_index, c.end_index), [...text].slice(c.start_index, c.end_index).join('')].find((t) => /^<AsyncImage/i.test(t));
      add(sizes, tag || (/group/i.test(c.type) ? '<AsyncImageGroup' : ''), { thumbs: full.length === inline.length ? inline : [] });
    }
    if (!parts.length) { // your own chats: one result for each tag, in the same order
      const results = Object.values(metadata.model_dil_v2?.appData?.opGenui?.componentResults || {}).filter((r) => Array.isArray(r?.state?.images));
      const tags = text.match(PICTURE_TAG) || [];
      results.forEach((r, i) => {
        const images = r.state.images.filter(addressOf);
        add(images.map(addressOf), tags.length === results.length ? tags[i] : '', { thumbs: images.map(thumbOf) });
      });
    }
    for (const ref of Array.isArray(metadata.content_references) ? metadata.content_references : []) { // older answers
      for (const image of Array.isArray(ref?.images) ? ref.images.map(pictureOf) : []) {
        const url = addressOf(image);
        if (url) add([url], '', { label: subject(`alt='${String(image.title || '').replace(/'/g, '’')}'`), thumbs: [thumbOf(image)] });
      }
    }
    return [...found].slice(0, 8).map(([web, { label, thumb }]) => ({ web, ...(thumb ? { thumb } : {}), name: label ? `picture of ${label}` : 'picture' }));
  }

  /** Older answers have a code in the text where the pictures were. */
  const nameOldPictures = (text, refs) => (Array.isArray(refs) ? refs : []).reduce((t, ref) => {
    if (!ref?.matched_text || !Array.isArray(ref.images)) return t;
    const titles = ref.images.map((i) => pictureOf(i).title).filter(Boolean).slice(0, 8);
    return t.replaceAll(ref.matched_text, () => (titles.length ? `[pictures: ${titles.join('; ')}]` : '[pictures]'));
  }, text);

  /** ChatGPT lays out some answers with its own tags, such as <row> and <icon/>. Code is left as it is. */
  const untag = (text) => text.split(/(```[^]*?(?:```|$)|`[^`\n]*`)/).map((part, i) => (i % 2 ? part
    : part.replace(PICTURE_TAG, (tag) => (subject(tag) ? `[picture: ${subject(tag)}]` : '[pictures]'))
      .replace(/<\/?(?:row|col|box|icon|text|Cite|FileCite|badge|divider|grid|grid-item|flow|flow-item|card|carousel|WritingBlock)(?:\s[^<>\n]*)?\/?>/g, '').replace(/&#x20;/g, ' '))).join('').replace(/\n{3,}/g, '\n\n').trim();

  /** Some answers have their code in <CodeBlock language="html" editable> … </CodeBlock>. Makes normal code blocks of those. */
  const asBlocks = (text) => text.replace(/(?<=^|\n)[ \t]*(`{3,}(?!`)|~{3,}(?!~))[^]*?(?:\n[ \t]*\1|$)|<CodeBlock\b([^>\n]*)>\n?([^]*?)(?:\n?[ \t]*<\/CodeBlock>|$)/g, (all, fence, about, code) => {
    if (fence) return all; // code that is about such a tag
    const marks = '`'.repeat(Math.max(3, ...[...code.matchAll(/`{3,}/g)].map((m) => m[0].length + 1)));
    const get = (name) => about.match(new RegExp(`\\b${name}=["'{]*([\\w+#./-]+)`))?.[1] || '';
    return `${marks}${[get('language') || get('lang'), get('filename') || get('title')].filter(Boolean).join(' ')}\n${code}${all.trimEnd().endsWith('</CodeBlock>') ? `\n${marks}` : ''}`;
  });

  /** A long text ChatGPT wrote in canvas, or its changes to one. It is sent to a tool as JSON, not as a normal reply. */
  function canvasText({ recipient, content }) {
    if (!/^canmore\.(create|update)_textdoc$/.test(recipient)) return '';
    try {
      const { name, type = '', content: text, updates } = JSON.parse(content.text ?? content.parts.join(''));
      const [, language] = String(type).match(/^code\/([\w+#-]+)$/) || [];
      if (typeof text === 'string' && language) return `[canvas: ${name || 'document'}]\n\`\`\`\`${language === 'react' ? 'jsx' : language}\n${text}\n\`\`\`\``;
      if (typeof text === 'string') return `[canvas: ${name || 'document'}]\n${text}`;
      const changes = (Array.isArray(updates) ? updates : []).map((u) => u.replacement).filter((r) => typeof r === 'string' && r.trim());
      return changes.length ? `[changed in canvas]\n${changes.join('\n')}` : '';
    } catch { return ''; }
  }

  function toTurn(message, chat) {
    const role = message?.author?.role;
    if (!role || message.metadata?.is_visually_hidden_from_conversation) return null;
    const files = filesOf(message, chat);
    const names = files.filter((f) => !f.web && !f.cited).map((f) => `[file: ${f.name}]`).join('\n');
    // Pictures ChatGPT made are in a tool message.
    if (role === 'tool' && files.length) return { role: 'ChatGPT', text: names, files };
    if (role !== 'user' && role !== 'assistant') return null;
    if (message.recipient && message.recipient !== 'all') { // messages to tools. Only a text written in canvas is part of the chat
      const written = canvasText(message);
      return written ? { role: 'ChatGPT', text: written } : null;
    }
    const { parts, text } = message.content || {};
    const said = (Array.isArray(parts) ? parts.filter((p) => typeof p === 'string').join('\n') : text || '').trim();
    const body = untag(nameOldPictures(role === 'assistant' ? asBlocks(said) : said, message.metadata?.content_references));
    const all = [body, names].filter(Boolean).join('\n');
    return all ? { role: role === 'user' ? 'You' : 'ChatGPT', text: all, ...(files.length ? { files } : {}) } : null;
  }

  /** The messages of the version of the chat you last saw, oldest first. */
  function toTurns(chat, id) {
    let messages = chat.messages;
    if (chat.mapping) {
      messages = [];
      const seen = new Set();
      for (let at = chat.current_node; at && chat.mapping[at] && !seen.has(at); at = chat.mapping[at].parent) {
        seen.add(at);
        messages.unshift(chat.mapping[at].message);
      }
    }
    const turns = Array.isArray(messages) ? messages.map((m) => toTurn(m, id)).filter(Boolean) : [];
    // A file that several answers quote from is still one file.
    const seen = new Set(turns.flatMap((t) => t.files || []).filter((f) => !f.cited).map((f) => f.id));
    for (const t of turns) if (t.files) t.files = t.files.filter((f) => !f.cited || (!seen.has(f.id) && seen.add(f.id)));
    return turns;
  }

  // ---- Downloading a file you chose. It is held in this page's memory and handed over in parts. ----
  async function fileAddress({ chat, id, message, path }) {
    const c = encodeURIComponent(chat);
    const tries = path
      ? [`/conversation/${c}/interpreter/download?message_id=${encodeURIComponent(message)}&sandbox_path=${encodeURIComponent(path)}`]
      : [...(chat ? [`/files/download/${encodeURIComponent(id)}?conversation_id=${c}`, `/conversation/${c}/attachment/${encodeURIComponent(id)}/download`] : [`/files/download/${encodeURIComponent(id)}`]),
        `/files/${encodeURIComponent(id)}/download`];
    for (const t of tries) {
      try {
        const { download_url: url } = await get(t);
        if (url) return new URL(url, 'https://chatgpt.com');
      } catch (e) {
        if (e.code === 'login' || e.code === 'rate_limit') throw e;
      }
    }
    throw fail('file_gone', 'ChatGPT no longer has this file, or it has expired.');
  }

  async function download(file) {
    const url = await fileAddress(file);
    if (url.protocol !== 'https:') throw fail('file_blocked', 'ChatGPT gave an unexpected address for this file.');
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(file.small ? 30000 : 110000) }); // no login token: the address is enough
      if (!res.ok) throw new Error(`error ${res.status}`);
      return await Files.blobOf(res);
    } catch (e) {
      throw e.code === 'file_big' ? e : fail('file_failed', `The file could not be downloaded (${e.message}).`);
    }
  }

  const api = {
    fileOpen: async (file) => Files.hold(await download(file)),
    filePart: Files.part,
    fileClose: Files.close,
    /** A small copy of a picture for the box, as base64. */
    filePreview: async (file) => Files.small(await download({ ...file, small: true })),
    async search(query) {
      const { items } = await get(`/conversations/search?query=${encodeURIComponent(query)}`);
      return (items || []).filter((i) => i.conversation_id || i.id).map(toChat);
    },
    async recent() {
      const { items } = await get('/conversations?offset=0&limit=28&order=updated&is_archived=false');
      return (items || []).map(toChat);
    },
    /** The files you uploaded, in any chat. ChatGPT shows them under "Library". */
    async library(from) {
      const { items, cursor, next_cursor: next = cursor } = await get(`/files/library/nodes${from ? `?cursor=${encodeURIComponent(from)}` : ''}`);
      if (!Array.isArray(items)) throw new Error('unknown list');
      return { files: items.filter((f) => FILE_ID.test(f?.file_id) && (f.name || f.file_name))
        .map((f) => ({ id: f.file_id, name: f.name || f.file_name, size: f.file_size_bytes ?? f.size, chat: f.origination_thread_id || '' })), next: next || null };
    },
    /** One page of all your chats, to find the oldest. `total` in the reply is not the real number, so go on until a page is not full. */
    async list(from) {
      const start = from || 0;
      const { items } = await get(`/conversations?offset=${start}&limit=100&order=updated&is_archived=false`);
      if (!Array.isArray(items)) throw new Error('unknown list');
      return { chats: items.map(toChat), next: items.length < 100 ? null : start + 100 };
    },
    async read(id) {
      const path = encodeURIComponent(id);
      const chat = await get(`/conversation/${path}`);
      let turns = toTurns(chat, id);
      if (!turns.length) turns = toTurns(await get(`/conversations/${path}?num_turns=100`), id);
      return { url: `https://chatgpt.com/c/${id}`, turns, made: toMs(chat.create_time), used: toMs(chat.update_time) };
    },
  };

  // Every failure needs a code, otherwise it would be tried again until time runs out.
  globalThis.__acbChatGPT = Object.fromEntries(Object.entries(api).map(([name, fn]) => [name, async (...args) => {
    try {
      return await fn(...args);
    } catch (e) {
      throw typeof e.code === 'string' ? e : fail('failed', `ChatGPT did not answer as expected (${e.message}).`);
    }
  }]));
})();
