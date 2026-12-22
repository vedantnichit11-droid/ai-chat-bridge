// Lets Gemini search your ChatGPT chats. If gemini.google.com is redesigned, fix SEL.
globalThis.__acbBridge({
  here: 'Gemini',
  there: 'ChatGPT',
  command: 'chatgpt',
  inChat: /\/app\/[0-9a-f]+/i,
  SEL: {
    reply: 'model-response message-content',
    user: 'user-query',
    line: 'main p, main code', // used only if no reply is found
    composer: 'rich-textarea [contenteditable="true"], .ql-editor[contenteditable="true"]',
    send: 'button.send-button:not(.stop), button[aria-label^="Send"]',
  },
});
