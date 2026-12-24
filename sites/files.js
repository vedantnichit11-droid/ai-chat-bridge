// What all sites need to hand over a file: it is held in the memory of the page it came from and goes out in parts.
// Also makes the small copies of pictures for Mr Octi's box, right where the picture is, so that the big one never has to travel.
globalThis.__acbFiles ??= (() => {
  const MAX_FILE = 100 * 1024 * 1024; // the most Gemini accepts
  const PART = 3 * 1024 * 1024;
  const SMALL = 160; // pixels. The box shows them about 80 wide
  const held = new Map();
  const fail = (code, message) => Object.assign(new Error(message), { code });

  async function toText(blob) {
    const reader = new FileReader();
    const done = new Promise((ok, no) => { reader.onload = ok; reader.onerror = () => no(fail('file_failed', 'The file could not be read.')); });
    reader.readAsDataURL(blob);
    await done;
    return reader.result.slice(reader.result.indexOf(',') + 1);
  }

  return {
    /** The file in a reply, if it is not too big. */
    async blobOf(res) {
      const big = (size) => { if (size > MAX_FILE) throw fail('file_big', 'This file is over 100 MB, which is too big to attach.'); };
      big(Number(res.headers.get('content-length')));
      const blob = await res.blob();
      big(blob.size);
      if (!blob.size) throw new Error('empty file');
      return blob;
    },
    hold(blob, type = blob.type.split(';')[0]) {
      const key = crypto.randomUUID();
      held.set(key, blob);
      return { key, parts: Math.ceil(blob.size / PART), type };
    },
    part: (key, n) => toText(held.get(key).slice(n * PART, (n + 1) * PART)),
    close(key) { held.delete(key); },

    /** A small copy of a picture, as base64. */
    async small(blob) {
      const image = await createImageBitmap(blob);
      const scale = Math.min(1, SMALL / Math.max(image.width, image.height));
      const canvas = new OffscreenCanvas(Math.max(1, Math.round(image.width * scale)), Math.max(1, Math.round(image.height * scale)));
      const pen = canvas.getContext('2d');
      pen.imageSmoothingQuality = 'medium';
      pen.drawImage(image, 0, 0, canvas.width, canvas.height);
      image.close();
      return toText(await canvas.convertToBlob({ type: 'image/webp', quality: 0.6 }));
    },
  };
})();
