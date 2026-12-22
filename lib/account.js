// Google numbers the accounts signed in to one Chrome profile: 0 is the default, then /u/1/, /u/2/...

/** Points a Gemini address at the given account. */
export function withAccount(url, account) {
  const u = new URL(url);
  const path = u.pathname.replace(/^\/u\/\d+(?=\/|$)/, '') || '/';
  u.pathname = account > 0 ? `/u/${account}${path}` : path;
  return u.href;
}

/** False if Google moved us to a different account, which means this one is not signed in. */
export const isAccountPath = (path, account) => account === 0 || path.startsWith(`/u/${account}/`);

export const isSearchPath = (path) => /^(\/u\/\d+)?\/search/.test(path);
