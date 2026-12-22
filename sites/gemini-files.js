// Finds files in the chat data Gemini sends. Used by gemini-api.js and gemini.js.
globalThis.__acbCollect ??= (() => {
  /** Finds uploaded files in Gemini's chat data: a list holding a Google file address, often next to its name. */
  function collect(node, files, account) {
    if (!Array.isArray(node)) return;
    const words = node.filter((x) => typeof x === 'string');
    const links = words.filter((w) => /^https:\/\/[\w.-]*(usercontent\.google|googleusercontent)\.com\/\S+$/.test(w));
    if (links.length) {
      const url = links.find((l) => l.includes('/download')) || links[0];
      const picture = !url.includes('/download');
      const named = words.find((w) => /^[^/\\:?&=\n]{1,200}\.\w{1,8}$/.test(w.trim())) || new URL(url).searchParams.get('filename');
      const sized = typeof node[1] === 'number' && typeof node[2] === 'number'; // a picture with its width and height
      const name = named?.trim() || (picture ? 'picture' : 'file');
      const key = named ? name : url;
      if ((!picture || named || sized) && !/^thought_signature|\.pb$/i.test(name) && !files.has(key)) files.set(key, { from: 'gemini', url, name, picture, account });
    }
    for (const x of node) collect(x, files, account);
  }

  return collect;
})();
