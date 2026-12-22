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

  function toTurn(message) {
    const role = message?.author?.role;
    if (role !== 'user' && role !== 'assistant') return null;
    if (message.metadata?.is_visually_hidden_from_conversation) return null;
    if (message.recipient && message.recipient !== 'all') return null; // messages to tools
    const { parts, text } = message.content || {};
    const body = (Array.isArray(parts) ? parts.filter((p) => typeof p === 'string').join('\n') : text || '').trim();
    return body ? { role: role === 'user' ? 'You' : 'ChatGPT', text: body } : null;
  }

  /** The messages of the version of the chat you last saw, oldest first. */
  function toTurns(chat) {
    let messages = chat.messages;
    if (chat.mapping) {
      messages = [];
      const seen = new Set();
      for (let id = chat.current_node; id && chat.mapping[id] && !seen.has(id); id = chat.mapping[id].parent) {
        seen.add(id);
        messages.unshift(chat.mapping[id].message);
      }
    }
    return Array.isArray(messages) ? messages.map(toTurn).filter(Boolean) : [];
  }

  globalThis.__acbChatGPT = {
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
      let turns = toTurns(await get(`/conversation/${path}`));
      if (!turns.length) turns = toTurns(await get(`/conversations/${path}?num_turns=100`));
      return { url: `https://chatgpt.com/c/${id}`, turns };
    },
  };
})();
