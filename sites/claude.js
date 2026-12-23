// Lets Claude search your ChatGPT and Gemini chats. If claude.ai is redesigned, fix SEL.
globalThis.__acbBridge({
  here: 'Claude',
  others: { chatgpt: 'ChatGPT', gemini: 'Gemini' },
  inChat: /\/chat\/[0-9a-f-]+/i,
  SEL: {
    reply: '.font-claude-response, .font-claude-message, [data-testid="assistant-message"]',
    user: '[data-testid="user-message"]',
    line: 'main p, main code', // used only if no reply is found
    composer: '[data-testid="chat-input"], div.ProseMirror[contenteditable="true"]',
    send: 'button[aria-label="Send message"], button[data-testid="chat-input-send"], button[data-testid="send-button"], fieldset button[aria-label^="Send"]',
  },
});
