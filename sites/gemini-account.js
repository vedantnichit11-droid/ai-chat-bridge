// Reads which Google account a Gemini page belongs to. Used on gemini.google.com and in the popup.
// Returns { name, email }, or null if the page does not say.
globalThis.__acbAccount = (doc, html = '') => {
  const EMAIL = /[^\s()<>:"'\\]+@[^\s()<>"'\\]+\.[^\s()<>"'\\]+/;
  // The profile picture is labelled, for example, "Google Account: Asha Rao (asha@example.com)".
  for (const el of doc.querySelectorAll('a[href*="accounts.google.com"][aria-label], [aria-label*="Google Account"]')) {
    const label = el.getAttribute('aria-label');
    const email = label.match(EMAIL)?.[0];
    if (email) return { name: label.slice(0, label.indexOf(email)).replace(/^[^:：]*[:：]/, '').replace(/[\s(]+$/, '').trim(), email };
  }
  const email = html.match(/"oPEP7c":"([^"]+@[^"]+)"/)?.[1]; // the signed-in address in the page's own data
  return email ? { name: '', email } : null;
};
