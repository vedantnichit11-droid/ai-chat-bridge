// Searches and reads your ChatGPT chats using the same requests chatgpt.com makes for its own search box.
// It runs inside a chatgpt.com tab with your existing login. The login token stays in this page:
// it is never saved, logged, or sent anywhere except chatgpt.com.
// These requests are not an official API, so OpenAI can change them at any time.
(() => {
  if (globalThis.__acbChatGPT) return;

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

  const toChat = (item) => {
    const id = item.conversation_id || item.id;
    return { id, title: item.title || '', snippet: item.snippet || '', url: `https://chatgpt.com/c/${id}` };
  };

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
      for (const [, path] of typeof p === 'string' ? p.matchAll(/\(sandbox:(\/mnt\/data\/[^)\n]+)\)/g) : []) {
        files.set(path, { chat, message: message.id, path, name: decodeURIComponent(path.split('/').pop()) });
      }
    }
    return [...files.values()];
  }

  function toTurn(message, chat) {
    const role = message?.author?.role;
    if (!role || message.metadata?.is_visually_hidden_from_conversation) return null;
    const files = filesOf(message, chat);
    const names = files.map((f) => `[file: ${f.name}]`).join('\n');
    // Pictures ChatGPT made are in a tool message.
    if (role === 'tool' && files.length) return { role: 'ChatGPT', text: names, files };
    if (role !== 'user' && role !== 'assistant') return null;
    if (message.recipient && message.recipient !== 'all') return null; // messages to tools
    const { parts, text } = message.content || {};
    const body = (Array.isArray(parts) ? parts.filter((p) => typeof p === 'string').join('\n') : text || '').trim();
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
    return Array.isArray(messages) ? messages.map((m) => toTurn(m, id)).filter(Boolean) : [];
  }

  // ---- Downloading a file you chose. It is held in this page's memory and handed over in parts. ----
  const MAX_FILE = 100 * 1024 * 1024; // the most Gemini accepts
  const PART = 3 * 1024 * 1024;
  const held = new Map();

  async function fileAddress({ chat, id, message, path }) {
    const c = encodeURIComponent(chat);
    const tries = path
      ? [`/conversation/${c}/interpreter/download?message_id=${encodeURIComponent(message)}&sandbox_path=${encodeURIComponent(path)}`]
      : [`/files/download/${encodeURIComponent(id)}?conversation_id=${c}`, `/conversation/${c}/attachment/${encodeURIComponent(id)}/download`];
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

  globalThis.__acbChatGPT = {
    async fileOpen(file) {
      const url = await fileAddress(file);
      if (url.protocol !== 'https:') throw fail('file_blocked', 'ChatGPT gave an unexpected address for this file.');
      let blob;
      try {
        const res = await fetch(url, { signal: AbortSignal.timeout(110000) }); // no login token: the address is enough
        if (!res.ok) throw new Error(`error ${res.status}`);
        if (Number(res.headers.get('content-length')) > MAX_FILE) throw fail('file_big', 'This file is over 100 MB, which is more than Gemini accepts.');
        blob = await res.blob();
      } catch (e) {
        throw e.code === 'file_big' ? e : fail('file_failed', `The file could not be downloaded (${e.message}).`);
      }
      if (blob.size > MAX_FILE) throw fail('file_big', 'This file is over 100 MB, which is more than Gemini accepts.');
      const key = crypto.randomUUID();
      held.set(key, blob);
      return { key, parts: Math.ceil(blob.size / PART), type: blob.type.split(';')[0] };
    },
    async filePart(key, n) {
      const reader = new FileReader();
      const done = new Promise((ok, no) => { reader.onload = ok; reader.onerror = () => no(fail('file_failed', 'The file could not be read.')); });
      reader.readAsDataURL(held.get(key).slice(n * PART, (n + 1) * PART));
      await done;
      return reader.result.slice(reader.result.indexOf(',') + 1);
    },
    fileClose(key) { held.delete(key); },
    async search(query) {
      const { items } = await get(`/conversations/search?query=${encodeURIComponent(query)}`);
      return (items || []).filter((i) => i.conversation_id || i.id).map(toChat);
    },
    async recent() {
      const { items } = await get('/conversations?offset=0&limit=28&order=updated&is_archived=false');
      return (items || []).map(toChat);
    },
    async read(id) {
      const path = encodeURIComponent(id);
      let turns = toTurns(await get(`/conversation/${path}`), id);
      if (!turns.length) turns = toTurns(await get(`/conversations/${path}?num_turns=100`), id);
      return { url: `https://chatgpt.com/c/${id}`, turns };
    },
  };
})();
