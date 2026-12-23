// Downloads one of your own Gemini files, or a picture from a ChatGPT answer, and hands it over in parts. It is held in memory only.
// Used by the extension itself, and inside a Gemini tab as a backup if Google wants the page's login.
globalThis.__acbDownload ??= (() => {
  const MAX_FILE = 100 * 1024 * 1024;
  const PART = 3 * 1024 * 1024;
  const HOST = /(^|\.)(usercontent\.google|googleusercontent)\.com$|^lh3\.google\.com$/; // where Google keeps uploaded files
  const WEB = /^images\.openai\.com$/; // where ChatGPT keeps its copies of pictures from the web
  const held = new Map();
  const fail = (code, message) => Object.assign(new Error(message), { code });

  async function get(address, picture, host = HOST) {
    let url = new URL(address);
    for (let hop = 0; hop < 5; hop++) {
      if (url.protocol !== 'https:' || !host.test(url.hostname)) throw new Error('unexpected address');
      const res = await fetch(url, { credentials: host === WEB ? 'omit' : 'include', signal: AbortSignal.timeout(50000) });
      if (!res.ok) throw new Error(`error ${res.status}`);
      if (Number(res.headers.get('content-length')) > MAX_FILE) throw fail('file_big', 'This file is over 100 MB.');
      const blob = await res.blob();
      if (blob.size > MAX_FILE) throw fail('file_big', 'This file is over 100 MB.');
      if (!blob.size) throw new Error('empty file');
      if (!picture || blob.type.startsWith('image/')) return blob;
      // Google sometimes answers with the address of the picture instead of the picture.
      const next = blob.size < 5000 && (await blob.text()).trim();
      if (!/^https:\/\/\S+$/.test(next)) throw new Error('not a picture');
      url = new URL(next);
    }
    throw new Error('too many steps');
  }

  function hold(blob) {
    const key = crypto.randomUUID();
    held.set(key, blob);
    return { key, parts: Math.ceil(blob.size / PART), type: blob.type.split(';')[0] };
  }

  return {
    async pictureOpen(address) {
      try {
        return hold(await get(address, true, WEB));
      } catch (e) {
        throw e.code ? e : fail('file_failed', `The picture could not be downloaded (${e.message}). It may have expired.`);
      }
    },
    /** Makes a small copy of a picture for the box, from its parts. Returns it as base64. */
    async shrink(parts, type) {
      const bytes = parts.map((p) => Uint8Array.from(atob(p), (c) => c.charCodeAt(0)));
      const image = await createImageBitmap(new Blob(bytes, { type }));
      const scale = Math.min(1, 240 / Math.max(image.width, image.height));
      const canvas = new OffscreenCanvas(Math.max(1, Math.round(image.width * scale)), Math.max(1, Math.round(image.height * scale)));
      canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
      image.close();
      const small = new Uint8Array(await (await canvas.convertToBlob({ type: 'image/webp', quality: 0.75 })).arrayBuffer());
      return btoa(Array.from(small, (b) => String.fromCharCode(b)).join(''));
    },
    /** `small`: for a preview, so a small version is enough. */
    async fileOpen({ url, name, account = 0, picture = false, small = false }) {
      const tries = [];
      if (picture) tries.push(`${url.replace(/=[swh]\d+[^/?]*(?=$|\?)/, '')}=s${small ? 256 : 0}`); // 0 is full size
      if (account) tries.push(`${url}${url.includes('?') ? '&' : '?'}authuser=${account}`);
      tries.push(url);
      const why = [];
      for (const t of tries) {
        try {
          const blob = await get(t, picture);
          // A web page instead of the file means Google wants a login.
          if (blob.type.startsWith('text/html') && !/\.html?$/i.test(name)) throw new Error('login page');
          return hold(blob);
        } catch (e) {
          if (e.code) throw e;
          why.push(e.message);
        }
      }
      throw fail('file_failed', `Google did not hand over the file (${[...new Set(why)].join(', ')}).`);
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
})();
