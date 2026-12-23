// Finds files in the chat data Gemini sends. Used by gemini-api.js and gemini.js.
globalThis.__acbCollect ??= (() => {
  const NAME = /^(?!(application|text|image|audio|video)\/)[^\\:?&=\n]{1,200}\.\w{1,8}$/; // may have folders in front
  const MIME = /^(application|text|image|audio|video)\/[\w.+-]+$/;
  const base = (name) => name.trim().split('/').pop();
  /** Some parts are JSON written inside a text. */
  function parsed(text) {
    if (!/^\s*[[{]/.test(text) || text.length > 2e6) return null;
    try { return JSON.parse(text); } catch { return null; }
  }
  const INTERNAL = /^thought_signature|\.pb$/i;

  /** Finds files in Gemini's chat data, both uploaded and made by Gemini: a list holding a Google file address, often next to its name. */
  // Files Gemini made itself can sit inside objects ({"8": [...]}), so look in those too, not only in lists.
  // files.gone gets the names of files that Gemini lists without an address.
  function collect(node, files, account, outerName = '') {
    if (typeof node === 'string') {
      const inner = parsed(node);
      if (inner) collect(inner, files, account); else fromText(node, files, account);
      return;
    }
    if (!node || typeof node !== 'object') return;
    const values = Object.values(node);
    // One file: [null, kind, name, picture address, ..., [thumbnail, download, viewer], ...]
    const usual = typeof node[1] === 'number' && typeof node[2] === 'string' && NAME.test(node[2].trim());
    const isFile = usual || (values.some((x) => typeof x === 'string' && MIME.test(x)) && values.some((x) => typeof x === 'string' && NAME.test(x.trim())));
    if (isFile) {
      outerName = base(usual ? node[2] : values.find((x) => typeof x === 'string' && NAME.test(x.trim())));
      if (!INTERNAL.test(outerName) && !/usercontent\.(google\.)?com/.test(JSON.stringify(node))) (files.gone ??= new Set()).add(outerName);
    }
    const words = values.filter((x) => typeof x === 'string');
    const links = words.filter((w) => /^https:\/\/[\w.-]*(usercontent\.google|googleusercontent)\.com\/\S+$/.test(w));
    if (links.length) {
      const url = links.find((l) => l.includes('/download')) || links[0];
      const picture = !url.includes('/download');
      const named = words.find((w) => NAME.test(w.trim())) || new URL(url).searchParams.get('filename') || outerName;
      const sized = typeof node[1] === 'number' && typeof node[2] === 'number'; // a picture with its width and height
      const name = (named && base(named)) || (picture ? 'picture' : 'file');
      if ((!picture || named || sized) && !INTERNAL.test(name) && !files.has(url)) files.set(url, { from: 'gemini', url, name: unused(name, files), picture, account });
    }
    for (const x of values) if (!links.includes(x)) collect(x, files, account, Array.isArray(x) || isFile ? outerName : '');
  }

  /** Download links written in the text of an answer. */
  function fromText(text, files, account) {
    if (!text.includes('contribution.usercontent.google.com/download')) return;
    for (const [link] of text.matchAll(/https:\/\/contribution\.usercontent\.google\.com\/download\?[^\s()"'<>\\\]]+/g)) {
      const url = link.replaceAll('&amp;', '&');
      const name = new URL(url).searchParams.get('filename') || 'file';
      if (!INTERNAL.test(name) && !files.has(url)) files.set(url, { from: 'gemini', url, name: unused(name, files), picture: false, account });
    }
  }

  /** Pasted screenshots are often all called "image.png", so number the later ones: "image (2).png". */
  function unused(name, files) {
    const taken = new Set([...files.values()].map((f) => f.name));
    if (name === 'picture' || !taken.has(name)) return name;
    const [, start, end] = name.match(/^(.*?)(\.\w{1,8})?$/);
    let n = 2;
    while (taken.has(`${start} (${n})${end || ''}`)) n++;
    return `${start} (${n})${end || ''}`;
  }

  return collect;
})();

/**
 * For the diagnostic report, when no file was found: where file names and addresses are in the data.
 * Shows the structure only. Names, texts and ids are replaced: "<name>.zip", "text 120".
 */
globalThis.__acbLayout ??= (data) => {
  const FILE = /\.(zip|html?|css|js|md|py|txt|json|csv|pdf|docx?|xlsx?|pptx?|png|jpe?g|svg)$/i;
  const mask = (x, depth) => {
    if (typeof x === 'string') {
      if (/^https?:\/\/\S+$/.test(x)) {
        try {
          const u = new URL(x);
          const first = u.pathname.split('/')[1];
          return `url ${u.host}/${/^[a-z_-]{1,20}$/i.test(first) ? first : '…'}?${[...u.searchParams.keys()].join('&')}`;
        } catch { return 'url'; }
      }
      if (/^(application|text|image|audio|video)\/[\w.+-]+$/.test(x)) return x;
      if (x.length < 200 && FILE.test(x)) return `<name>${x.match(FILE)[0]}`;
      return `text ${x.length}`;
    }
    if (typeof x === 'number') return x < 100 ? x : 'number';
    if (!x || typeof x !== 'object') return x;
    if (!depth) return Array.isArray(x) ? `list ${x.length}` : `object ${Object.keys(x).slice(0, 10).map((k) => (/^\w{1,20}$/.test(k) ? k : '…'))}`;
    if (Array.isArray(x)) return x.slice(0, 30).map((y) => mask(y, depth - 1));
    return Object.fromEntries(Object.entries(x).slice(0, 30).map(([k, y]) => [/^\w{1,20}$/.test(k) ? k : '…', mask(y, depth - 1)]));
  };
  const hits = [];
  const seen = new Set();
  (function walk(node, path, parents) {
    if (hits.length >= 60) return;
    if (typeof node === 'string') {
      let inner = null;
      if (/^\s*[[{]/.test(node)) try { inner = JSON.parse(node); } catch { /* plain text */ }
      if (inner && typeof inner === 'object') { walk(inner, `${path}~json`, []); return; }
      const link = /^https?:\/\/\S+$/.test(node);
      if (!link && !(node.length < 200 && FILE.test(node))) {
        if (/usercontent|\/download|sandbox:/.test(node)) hits.push(`${path}: text ${node.length} with ${[...new Set(node.match(/usercontent|\/download|sandbox:/g))]}`);
        return;
      }
      const shape = JSON.stringify(mask(parents.at(-2) ?? parents.at(-1) ?? node, 2)).slice(0, 900);
      if (seen.has(shape)) return;
      seen.add(shape);
      hits.push(`${path}: ${shape}`);
      return;
    }
    if (node && typeof node === 'object') for (const [k, x] of Object.entries(node)) walk(x, `${path}.${/^\w{1,20}$/.test(k) ? k : '…'}`, [...parents, node]);
  })(data, '', []);
  if (!hits.length) hits.push(`no names or addresses: ${JSON.stringify(mask(data, 5)).slice(0, 3000)}`);
  const first = (h) => (/<name>/.test(h) ? 0 : /usercontent|download/.test(h) ? 1 : 2); // ordinary web links last
  return hits.sort((a, b) => first(a) - first(b)).slice(0, 12);
};
