// Remember the name of the account this page belongs to, so the popup can show it.
(async () => {
  for (let i = 0; i < 15; i++) {
    const account = globalThis.__acbAccount(document);
    if (account) {
      const slot = location.pathname.match(/^\/u\/(\d+)\//)?.[1] || '0';
      const { accounts = {} } = await chrome.storage.local.get('accounts');
      const old = accounts[slot];
      if (old?.email !== account.email || old?.name !== account.name) {
        await chrome.storage.local.set({ accounts: { ...accounts, [slot]: account } });
      }
      return;
    }
    await new Promise((r) => setTimeout(r, 2000));
  }
})().catch(() => {}); // the extension was updated while this page was open

// Lets Gemini search your ChatGPT and Claude chats. If gemini.google.com is redesigned, fix SEL.
globalThis.__acbBridge({
  here: 'Gemini',
  others: { chatgpt: 'ChatGPT', claude: 'Claude' },
  inChat: /\/app\/[0-9a-f]+/i,
  SEL: {
    // The old page, then the new one that Google is giving to more and more people.
    reply: 'model-response message-content, [data-test-id="model-response"] [data-model-response-turn-id]',
    user: 'user-query, [data-test-id="user-query"] [data-testid="user-prompt-content"]',
    line: 'main p, main code', // used only if no reply is found
    composer: 'rich-textarea [contenteditable="true"], .ql-editor[contenteditable="true"], [data-test-id="prompt-input"][role="textbox"], [data-test-id="prompt-input"][contenteditable="true"]',
    send: 'button.send-button:not(.stop), button[data-test-id="send-button"], button[aria-label^="Send"]',
  },
});
