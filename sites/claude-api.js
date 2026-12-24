// Searches and reads your Claude chats using the same requests claude.ai makes for its own search box.
// It runs inside a claude.ai tab with your existing login. No login details are read, saved or sent anywhere else.
// These requests are not an official API, so Anthropic can change them at any time.
// Worked out with the notes of ai-chat-exporter, claude-graft and parlai (see the README).
(() => {
  if (globalThis.__acbClaude) return;

  const fail = (code, message) => Object.assign(new Error(message), { code });
  const STOP = new Set(['login', 'rate_limit', 'blocked']);
  let workspace = null; // { at, id }
  let newSearch = true;
  let lastChat = null; // the last chat that was read, so that its files need no second request

  async function get(path, init = {}) {
    const res = await fetch(path, { credentials: 'include', signal: AbortSignal.timeout(20000), ...init });
    if (res.ok) return res;
    if (res.status === 429) throw fail('rate_limit', 'Claude is limiting searches right now. Wait a few minutes and try again.');
    if (res.status === 401 || res.status === 403) {
      workspace = null;
      const text = await res.text().catch(() => '');
      if (!text.trim().startsWith('{')) throw fail('blocked', 'Claude wants to check that you are human. Open claude.ai yourself, answer it, and wait a while before searching again.');
      if (res.status === 401 || /session|authoriz|log ?in/i.test(text)) throw fail('login', 'You are not logged in to Claude in this browser.');
    }
    throw fail(`http_${res.status}`, `Claude refused the request (error ${res.status}).`);
  }
  const getJson = async (path, init) => (await get(path, { headers: { Accept: 'application/json', ...(init?.body ? { 'Content-Type': 'application/json' } : {}) }, ...init })).json();

  /** Your account can have several workspaces, for example your own and your company's. Uses the one you have open in Claude. */
  async function org() {
    if (workspace && Date.now() - workspace.at < 60000) return workspace.id;
    const list = await getJson('/api/organizations');
    if (!Array.isArray(list)) throw new Error('unknown list of workspaces');
    const usable = list.filter((o) => o?.uuid && (!Array.isArray(o.capabilities) || o.capabilities.includes('chat')));
    const active = document.cookie.match(/(?:^|;\s*)lastActiveOrg=([\w-]+)/)?.[1];
    const chosen = usable.find((o) => o.uuid === active) || usable[0];
    if (!chosen) throw fail('login', 'You are not logged in to Claude in this browser.');
    workspace = { at: Date.now(), id: chosen.uuid };
    return chosen.uuid;
  }
  const base = async () => `/api/organizations/${encodeURIComponent(await org())}`;

  const toMs = (time) => Date.parse(time) || undefined;
  const toChat = (c, snippet = '') => (c?.uuid && !c.is_temporary ? { id: c.uuid, title: c.name || '', snippet: snippet.slice(0, 2000),
    url: `https://claude.ai/chat/${c.uuid}`, made: toMs(c.created_at), used: toMs(c.updated_at), ...(c.has_assistant_outputs ? { outputs: true } : {}) } : null);

  async function newestSearch(query) {
    const { data } = await getJson(`${await base()}/conversation/search/v2`, { method: 'POST', body: JSON.stringify({ n: 25, query, target_snippet_size: 100 }) });
    if (!Array.isArray(data)) throw new Error('search: unknown list');
    return data.map((r) => toChat(r?.conversation, r?.matched_snippet?.text)).filter(Boolean);
  }

  async function olderSearch(query) {
    let data = await getJson(`${await base()}/conversation/search?query=${encodeURIComponent(query)}&n=25`);
    if (typeof data === 'string') data = JSON.parse(data);
    if (!Array.isArray(data?.chunks)) throw new Error('search: unknown list');
    const chats = new Map();
    for (const { extras, text = '' } of data.chunks) { // several parts of the same chat can match
      const id = extras?.conversation_uuid;
      const old = chats.get(id);
      if (old) old.snippet = `${old.snippet}\n${text}`.slice(0, 2000);
      else if (id) chats.set(id, toChat({ uuid: id, name: extras.conversation_title }, text));
    }
    return [...chats.values()];
  }

  /** Part of the list of chats, last used first. */
  async function page(limit, offset) {
    let data;
    try {
      data = await getJson(`${await base()}/chat_conversations_v2?limit=${limit}&offset=${offset}&consistency=eventual`);
    } catch (e) {
      if (STOP.has(e.code)) throw e;
      data = await getJson(`${await base()}/chat_conversations?limit=${limit}&offset=${offset}`);
    }
    const items = Array.isArray(data) ? data : data?.data;
    if (!Array.isArray(items)) throw new Error('unknown list');
    const more = Array.isArray(data) ? items.length === limit : !!data.has_more;
    return { chats: items.map((c) => toChat(c)).filter(Boolean), next: more && items.length ? offset + items.length : null };
  }

  // ---- Reading a chat ----
  async function load(id) {
    const chat = await getJson(`${await base()}/chat_conversations/${encodeURIComponent(id)}?tree=True&rendering_mode=messages&render_all_tools=true`);
    if (!Array.isArray(chat?.chat_messages)) throw new Error('unknown chat');
    lastChat = { id, chat };
    return chat;
  }

  /** The messages of the version of the chat you last saw, oldest first. */
  function branch(chat) {
    const byId = new Map(chat.chat_messages.map((m) => [m.uuid, m]));
    const messages = [];
    const seen = new Set();
    for (let at = byId.get(chat.current_leaf_message_uuid); at && !seen.has(at); at = byId.get(at.parent_message_uuid)) {
      seen.add(at);
      messages.unshift(at);
    }
    return messages.length ? messages : chat.chat_messages;
  }

  const blocksOf = (m) => (Array.isArray(m.content) ? m.content.filter(Boolean) : []);
  const baseName = (path) => path.split('/').pop();
  const ENDINGS = { 'text/html': 'html', 'text/markdown': 'md', 'image/svg+xml': 'svg', 'application/vnd.ant.react': 'jsx', 'application/vnd.ant.mermaid': 'mmd' };
  const LANGUAGES = { python: 'py', javascript: 'js', typescript: 'ts', jsx: 'jsx', tsx: 'tsx', html: 'html', css: 'css', json: 'json', java: 'java', c: 'c', cpp: 'cpp', csharp: 'cs', go: 'go', rust: 'rs',
    ruby: 'rb', php: 'php', sql: 'sql', bash: 'sh', shell: 'sh', yaml: 'yaml', markdown: 'md', kotlin: 'kt', swift: 'swift' };
  function artifactName({ title, type, language }) {
    const name = (title || 'artifact').replace(/[\\/:*?"<>|\s]+/g, ' ').trim().slice(0, 80) || 'artifact';
    return /\.[a-z]\w{0,5}$/i.test(name) ? name : `${name}.${ENDINGS[type] || LANGUAGES[String(language).toLowerCase()] || 'txt'}`;
  }

  /**
   * The text files Claude wrote in this chat, made again from its own "create" and "edit" steps.
   * Returns a Map: path, or "artifact:" and its id -> { text, name, at }. `at` is the message that changed it last.
   */
  function written(messages) {
    const made = new Map();
    const failed = new Set(messages.flatMap(blocksOf).filter((b) => b.type === 'tool_result' && b.is_error).map((b) => b.tool_use_id));
    messages.forEach((m, at) => blocksOf(m).forEach((b) => {
      if (b.type !== 'tool_use' || !b.input || failed.has(b.id)) return;
      const i = b.input;
      const old = b.name === 'artifacts';
      const key = old ? `artifact:${i.id}` : i.path ?? i.file_path;
      if (typeof key !== 'string') return;
      const text = i.file_text ?? i.content;
      const before = made.get(key);
      const whole = old ? /^(create|rewrite)$/.test(i.command) : /^(create_file|write)$/i.test(b.name);
      if (whole && typeof text === 'string') {
        made.set(key, { text, at, name: old ? (i.title || !before ? artifactName(i) : before.name) : baseName(key) });
      } else if (old ? i.command === 'update' : /^(str_replace|edit)$/i.test(b.name)) {
        const from = i.old_str ?? i.old_string;
        const to = i.new_str ?? i.new_string ?? '';
        if (!before) return;
        if (!from || !before.text.includes(from)) made.delete(key); // a step is missing, so do not hand over a wrong version
        else made.set(key, { ...before, at, text: i.replace_all ? before.text.replaceAll(from, () => to) : before.text.replace(from, () => to) });
      }
    }));
    return made;
  }

  const PLAIN = /\.(txt|md|csv|tsv|json|xml|html?|css|jsx?|tsx?|py|java|c|cpp|h|cs|go|rs|rb|php|sql|sh|ya?ml|log|ini|toml)$/i;
  const attachmentName = (a) => (PLAIN.test(a.file_name) ? a.file_name : `${a.file_name}.txt`); // Claude only kept the text

  /** Records of files in what a tool gave back, wherever they are: { file_path, name } or { file_uuid, path }. */
  function handedOver(value, depth = 0) {
    if (!value || typeof value !== 'object' || depth > 8) return [];
    const own = typeof value.file_path === 'string' && value.file_path.startsWith('/') && value.type === 'local_resource';
    if (own || typeof value.file_uuid === 'string') return [value];
    return Object.values(value).flatMap((v) => handedOver(v, depth + 1));
  }

  /** Every file in the chat, once, at the message that showed it last: ones you uploaded, and ones Claude handed over. */
  function filesOf(messages, made, chat) {
    const files = new Map();
    const add = (key, at, file) => {
      const old = files.get(key)?.file;
      files.delete(key);
      files.set(key, { at, file: { from: 'claude', chat, ...old, ...file } });
    };
    const addPath = (path, at, more = {}) => add(path, at, { path, name: baseName(path), ...(made.has(path) ? { made: path } : {}), ...more });
    messages.forEach((m, at) => {
      for (const f of [...(m.files || []), ...(m.files_v2 || [])]) {
        const id = f?.file_uuid || f?.uuid;
        if (id) add(id, at, { id, name: f.file_name || 'file', size: f.size_bytes, upload: true, ...(f.path ? { path: f.path } : {}), ...(f.file_kind === 'image' ? { picture: true } : {}) });
      }
      for (const a of m.attachments || []) if (a?.id && a.file_name && a.extracted_content) add(a.id, at, { attachment: a.id, name: attachmentName(a), size: a.extracted_content.length });
      for (const b of blocksOf(m)) {
        if (b.type === 'tool_use' && b.name === 'present_files') for (const p of b.input?.filepaths || []) if (typeof p === 'string') addPath(p, at);
        if (b.type === 'tool_use' && b.name === 'Artifact') { // a page Claude published from a file it wrote
          const path = Object.values(b.input || {}).find((v) => typeof v === 'string' && (made.has(v) || /^\/\S+\.\w{1,6}$/.test(v)));
          if (path) addPath(path, at);
        }
        if (b.type === 'tool_result') handedOver(b).forEach((d) => {
          if (d.file_uuid) add(d.path || d.file_path || d.file_uuid, at, { id: d.file_uuid, name: d.file_name || baseName(d.path || d.file_path || d.name || 'file') });
          else addPath(d.file_path, at);
        });
      }
    });
    for (const [key, { name, at, text }] of made) if (key.startsWith('artifact:')) add(key, at, { made: key, name, size: text.length, ...(/^\s*<(!doctype|html)\b/i.test(text) && !/<\/html>/i.test(text) ? { open: true } : {}) }); // open: it breaks off
    // Two different files can have the same name.
    const names = new Map();
    for (const { file } of files.values()) {
      const n = (names.get(file.name) || 0) + 1;
      names.set(file.name, n);
      if (n > 1) file.name = file.name.replace(/(\.\w+)?$/, (end) => ` (${n})${end}`);
    }
    return [...files.values()];
  }

  const KEEP = 3000; // characters of a document to show with the message, so that it can be searched and quoted
  const short = (text) => (text.length > KEEP ? `${text.slice(0, KEEP)}…` : text);

  function toTurns(chat, id) {
    const messages = branch(chat);
    const made = written(messages);
    const files = filesOf(messages, made, id);
    return messages.map((m, at) => {
      if (m.sender !== 'human' && m.sender !== 'assistant') return null;
      const blocks = blocksOf(m);
      const said = blocks.filter((b) => b.type === 'text' && b.text).map((b) => b.text).join('\n') || (blocks.length ? '' : m.text || '');
      const pasted = (m.attachments || []).filter((a) => a?.extracted_content).map((a) => (a.file_name ? '' : short(a.extracted_content)));
      const mine = files.filter((f) => f.at === at).map((f) => f.file);
      const names = mine.map((f) => {
        const text = f.attachment ? m.attachments.find((a) => a.id === f.attachment)?.extracted_content : made.get(f.made)?.text;
        return `[file: ${f.name}]${text ? `\n${short(text)}` : ''}`;
      });
      const text = [said.replace(/<\/?ant(Artifact|Thinking)[^>]*>/g, '').trim(), ...pasted, ...names].filter(Boolean).join('\n');
      return text ? { role: m.sender === 'human' ? 'You' : 'Claude', text, ...(mine.length ? { files: mine } : {}) } : null;
    }).filter(Boolean);
  }

  // ---- Downloading a file you chose. It is held in this page's memory and handed over in parts. ----
  const MAX_FILE = 100 * 1024 * 1024;
  const PART = 3 * 1024 * 1024;
  const held = new Map();
  const TYPES = { zip: 'application/zip', pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml',
    html: 'text/html', css: 'text/css', js: 'text/javascript', json: 'application/json', md: 'text/markdown', txt: 'text/plain', csv: 'text/csv',
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' };
  const typeOf = (name) => TYPES[name.match(/\.(\w+)$/)?.[1].toLowerCase()] || '';

  async function download(path) {
    const res = await get(path, { signal: AbortSignal.timeout(110000) });
    if (Number(res.headers.get('content-length')) > MAX_FILE) throw fail('file_big', 'This file is over 100 MB.');
    const blob = await res.blob();
    if (blob.size > MAX_FILE) throw fail('file_big', 'This file is over 100 MB.');
    if (!blob.size) throw new Error('empty file');
    return blob;
  }

  /** The places a file can be, best first. Each gives a blob or throws. */
  async function* places({ chat, id, path, name, upload, picture, made, attachment, small }) {
    const root = await base();
    const workspaceId = await org();
    if (small && picture) yield () => download(`/api/${encodeURIComponent(workspaceId)}/files/${encodeURIComponent(id)}/thumbnail`);
    const sandbox = (p) => download(`${root}/conversations/${encodeURIComponent(chat)}/wiggle/download-file?path=${encodeURIComponent(p)}`);
    if (path) yield () => sandbox(path);
    if (id) yield () => download(`${root}/files/${encodeURIComponent(id)}/contents`);
    if (upload) yield async () => { // some uploads are only in the chat's own folder, under a slightly different name
      const plain = (s = '') => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
      const { files_metadata: list = [] } = await getJson(`${root}/conversations/${encodeURIComponent(chat)}/wiggle/list-files?prefix=`);
      const found = list.find((f) => f.custom_metadata?.filename === name) || list.find((f) => f.path && plain(baseName(f.path)) === plain(name));
      if (!found?.path) throw new Error('not in the chat');
      return sandbox(found.path);
    };
    if (picture) yield () => download(`/api/${encodeURIComponent(workspaceId)}/files/${encodeURIComponent(id)}/preview`);
    if (made || attachment) yield async () => {
      const messages = branch(lastChat?.id === chat ? lastChat.chat : await load(chat));
      const text = made ? written(messages).get(made)?.text : messages.flatMap((m) => m.attachments || []).find((a) => a.id === attachment)?.extracted_content;
      if (!text) throw new Error('not in the chat');
      return new Blob([text], { type: typeOf(name) || 'text/plain' });
    };
  }

  const api = {
    async search(query) {
      if (newSearch) {
        try {
          return await newestSearch(query);
        } catch (e) {
          if (STOP.has(e.code)) throw e;
          newSearch = false;
        }
      }
      return olderSearch(query);
    },
    async recent() {
      return (await page(30, 0)).chats.sort((a, b) => (b.used || 0) - (a.used || 0)); // in case starred chats come first
    },
    list: (from) => page(50, from || 0),
    async read(id) {
      const chat = await load(id);
      const tools = [...new Set(branch(chat).flatMap(blocksOf).filter((b) => b.type === 'tool_use').map((b) => b.name))];
      return { url: `https://claude.ai/chat/${id}`, turns: toTurns(chat, id), made: toMs(chat.created_at), used: toMs(chat.updated_at),
        folder: tools.length > 0, // it may have a folder with files
        // For the diagnostic report. Only names of Claude's own tools, because others can say which services you use.
        steps: tools.filter((t) => /^(bash_tool|bash|create_file|write|present_files|senduserfile|artifacts?|str_replace|edit|view|read)$/i.test(t)).join(' ') };
    },
    /** Files in the chat's own folder that are not in `known` (a list of paths). Newer chats have no such folder, which gives an error. */
    async folder(id, known) {
      const { files_metadata: list } = await getJson(`${await base()}/conversations/${encodeURIComponent(id)}/wiggle/list-files?prefix=`);
      return (Array.isArray(list) ? list : []).filter((f) => typeof f?.path === 'string' && !known.includes(f.path)).slice(0, 50)
        .map((f) => ({ from: 'claude', chat: id, path: f.path, name: f.custom_metadata?.filename || baseName(f.path), size: f.size }));
    },

    async fileOpen(file) {
      let why = '';
      for await (const place of places(file)) {
        try {
          const blob = await place();
          const key = crypto.randomUUID();
          held.set(key, blob);
          const type = blob.type.split(';')[0];
          return { key, parts: Math.ceil(blob.size / PART), type: !type || type === 'application/octet-stream' ? typeOf(file.name) || type : type };
        } catch (e) {
          if (STOP.has(e.code) || e.code === 'file_big') throw e;
          why = e.message;
        }
      }
      throw fail('file_gone', `Claude no longer has this file, or it could not be downloaded (${why}).`);
    },
    async filePart(key, n) {
      const reader = new FileReader();
      const done = new Promise((ok, no) => { reader.onload = ok; reader.onerror = () => no(fail('file_failed', 'The file could not be read.')); });
      reader.readAsDataURL(held.get(key).slice(n * PART, (n + 1) * PART));
      await done;
      return reader.result.slice(reader.result.indexOf(',') + 1);
    },
    fileClose(key) { held.delete(key); },
  };

  // Every failure needs a code, otherwise it would be tried again until time runs out.
  globalThis.__acbClaude = Object.fromEntries(Object.entries(api).map(([name, fn]) => [name, async (...args) => {
    try {
      return await fn(...args);
    } catch (e) {
      throw typeof e.code === 'string' ? e : fail('failed', `Claude did not answer as expected (${e.message}).`);
    }
  }]));
})();
