// Downloads one of your own Gemini files, or a picture from a ChatGPT answer, and hands it over in parts. It is held in memory only.
// Used by the extension itself, and inside a Gemini tab as a backup if Google wants the page's login.
globalThis.__acbDownload ??= (() => {
  const Files = globalThis.__acbFiles;
  const HOST = /(^|\.)(usercontent\.google|googleusercontent)\.com$|^lh3\.google\.com$/; // where Google keeps uploaded files
  const WEB = /^images\.openai\.com$/; // where ChatGPT keeps its copies of pictures from the web
  const fail = (code, message) => Object.assign(new Error(message), { code });

  async function get(address, picture, host = HOST, wait = 50000) {
    let url = new URL(address);
    for (let hop = 0; hop < 5; hop++) {
      if (url.protocol !== 'https:' || !host.test(url.hostname)) throw new Error('unexpected address');
      const res = await fetch(url, { credentials: host === WEB ? 'omit' : 'include', signal: AbortSignal.timeout(wait) });
      if (!res.ok) throw new Error(`error ${res.status}`);
      const blob = await Files.blobOf(res);
      if (!picture || blob.type.startsWith('image/')) return blob;
      // Google sometimes answers with the address of the picture instead of the picture.
      const next = blob.size < 5000 && (await blob.text()).trim();
      if (!/^https:\/\/\S+$/.test(next)) throw new Error('not a picture');
      url = new URL(next);
    }
    throw new Error('too many steps');
  }

  const isOurs = (e) => typeof e.code === 'string'; // a timeout also has a code, but a number
  /** `small`: for a preview, so a small version is enough and it is not worth a long wait. */
  async function geminiBlob({ url, name, account = 0, picture = false, small = false }) {
    const tries = [];
    if (picture) tries.push(`${url.replace(/=[swh]\d+[^/?]*(?=$|\?)/, '')}=s${small ? 160 : 0}`); // 0 is full size
    if (account) tries.push(`${url}${url.includes('?') ? '&' : '?'}authuser=${account}`);
    tries.push(url);
    const why = [];
    for (const t of tries) {
      try {
        const blob = await get(t, picture, HOST, small ? 15000 : undefined);
        // A web page instead of the file means Google wants a login.
        if (blob.type.startsWith('text/html') && !/\.html?$/i.test(name)) throw new Error('login page');
        return blob;
      } catch (e) {
        if (isOurs(e)) throw e;
        why.push(e.message);
      }
    }
    throw fail('file_failed', `Google did not hand over the file (${[...new Set(why)].join(', ')}).`);
  }

  return {
    async pictureOpen(address) {
      try {
        return Files.hold(await get(address, true, WEB));
      } catch (e) {
        throw isOurs(e) ? e : fail('file_failed', `The picture could not be downloaded (${e.message}). It may have expired.`);
      }
    },
    fileOpen: async (file) => Files.hold(await geminiBlob(file)),
    filePart: Files.part,
    fileClose: Files.close,
    /** A small copy for the box, as base64. */
    filePreview: async (file) => Files.small(await (file.web ? get(file.thumb || file.web, true, WEB, 15000) : geminiBlob({ ...file, small: true }))),
  };
})();
