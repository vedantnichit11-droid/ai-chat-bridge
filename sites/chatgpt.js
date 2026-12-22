// Lets ChatGPT search your Gemini chats. If chatgpt.com is redesigned, fix SEL.
globalThis.__acbBridge({
  here: 'ChatGPT',
  there: 'Gemini',
  command: 'gemini',
  inChat: /\/c\//,
  SEL: {
    // Newest layout first, older ones kept as a backup.
    reply: '[data-markdown-text-style="assistant-message"], [data-message-author-role="assistant"], [data-turn="assistant"]',
    user: '[data-user-message-bubble], [data-message-author-role="user"], [data-turn="user"]',
    line: 'main p, main code, main pre', // used only if no reply is found
    composer: '#prompt-textarea, [data-composer-markdown][contenteditable="true"], '
      + '[data-composer-surface-variant] [contenteditable="true"], [data-composer-surface-variant] textarea',
    send: 'button[data-testid="send-button"], [data-composer-surface-variant] button[aria-label^="Send"]',
  },
});
