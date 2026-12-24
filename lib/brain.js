// Runs the small language model in lib/model.bin. It gets the words of a message and gives each one a label (see understand.js).
// A transformer with about a million numbers, stored in 2 bits each. It needs no graphics card, and nothing leaves the computer.
const PIECES = 14; // most pieces of one word
const TOP = 16384;
const MOST = 90; // words at once
const NEAR = 16; // words further apart than this all count as equally far

function hash(s) { // FNV-1a
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return ((h ^ (h >>> 15)) >>> 0) % TOP;
}
/** A word is read as the word itself and all its groups of three letters, so there is no word list and typos are fine. */
function pieces(word) {
  const w = word.toLowerCase();
  const out = [hash(`=${w}`)];
  const b = `^${w}$`;
  if (w[0] !== '<') for (let i = 0; i + 3 <= b.length; i++) out.push(hash(b.slice(i, i + 3)));
  return out.slice(0, PIECES);
}
/** A number with 16 bits. */
function half(h) {
  const e = (h >> 10) & 31;
  const f = h & 1023;
  const v = e ? (1 + f / 1024) * 2 ** (e - 15) : f * 2 ** -24;
  return h & 0x8000 ? -v : v;
}

/** Reads the model file: a description, then all tables. The small ones have 16 bits for a number, the others 2, 4 or 8 and a scale for each row. */
export function load(buffer) {
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);
  const start = view.getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(bytes.subarray(4, 4 + start)));
  const p = {};
  let at = 4 + start;
  for (const [name, shape, bits] of head.parts) {
    const n = shape.reduce((a, b) => a * b, 1);
    const out = new Float32Array(n);
    if (bits === 16) {
      for (let i = 0; i < n; i++) out[i] = half(view.getUint16(at + 2 * i, true));
      at += 2 * n;
    } else {
      const [rows, cols] = shape;
      const from = at + 2 * rows;
      const per = 8 / bits;
      const mask = (1 << bits) - 1;
      const zero = bits === 4 ? 8 : 1;
      for (let r = 0, i = 0; r < rows; r++) {
        const scale = half(view.getUint16(at + 2 * r, true));
        for (let c = 0; c < cols; c++, i++) out[i] = (bits === 8 ? view.getInt8(from + i) : ((bytes[from + Math.floor(i / per)] >> ((i % per) * bits)) & mask) - zero) * scale;
      }
      at = from + Math.ceil(n / per);
    }
    p[name] = out;
  }
  if (at !== buffer.byteLength) throw new Error('The model file is damaged.');
  return { ...head, p };
}

function linear(x, t, w, b, nIn, nOut) {
  const y = new Float32Array(t * nOut);
  for (let i = 0; i < t; i++) {
    for (let o = 0; o < nOut; o++) {
      let s = b[o];
      for (let k = 0, a = i * nIn, c = o * nIn; k < nIn; k++) s += x[a + k] * w[c + k];
      y[i * nOut + o] = s;
    }
  }
  return y;
}
function norm(x, t, d, g, b) {
  const y = new Float32Array(t * d);
  for (let i = 0; i < t; i++) {
    let mean = 0;
    for (let k = 0; k < d; k++) mean += x[i * d + k];
    mean /= d;
    let v = 0;
    for (let k = 0; k < d; k++) v += (x[i * d + k] - mean) ** 2;
    const s = 1 / Math.sqrt(v / d + 1e-5);
    for (let k = 0; k < d; k++) y[i * d + k] = (x[i * d + k] - mean) * s * g[k] + b[k];
  }
  return y;
}
/** Each word looks at all the others and takes something from those that matter to it. */
function attention(h, t, d, heads, near) {
  const q = d / heads;
  const out = new Float32Array(t * d);
  const a = new Float32Array(t);
  for (let c = 0; c < heads; c++) {
    for (let i = 0; i < t; i++) {
      const from = i * 3 * d + c * q;
      let top = -Infinity;
      for (let j = 0; j < t; j++) {
        const to = j * 3 * d + d + c * q;
        let s = 0;
        for (let k = 0; k < q; k++) s += h[from + k] * h[to + k];
        a[j] = s / Math.sqrt(q) + near[c * (2 * NEAR + 1) + Math.max(-NEAR, Math.min(NEAR, j - i)) + NEAR];
        top = Math.max(top, a[j]);
      }
      let sum = 0;
      for (let j = 0; j < t; j++) sum += (a[j] = Math.exp(a[j] - top));
      for (let j = 0; j < t; j++) {
        const s = a[j] / sum;
        const v = j * 3 * d + 2 * d + c * q;
        for (let k = 0; k < q; k++) out[i * d + c * q + k] += s * h[v + k];
      }
    }
  }
  return out;
}

/** For each word: [label, how sure from 0 to 1]. Only the first 90 words are read. */
export function read({ p, width: d, heads, layers, labels, table }, words) {
  const t = Math.min(words.length, MOST);
  if (!t) return [];
  const e = p.emb.length / table;
  let x = new Float32Array(t * e);
  for (let i = 0; i < t; i++) {
    const list = pieces(words[i]);
    for (const n of list) for (let k = 0, row = (n % table) * e; k < e; k++) x[i * e + k] += p.emb[row + k];
    for (let k = 0; k < e; k++) x[i * e + k] /= Math.sqrt(list.length);
  }
  x = linear(x, t, p['inp.weight'], p['inp.bias'], e, d);
  const add = (y) => { for (let i = 0; i < x.length; i++) x[i] += y[i]; };
  for (let l = 0; l < layers; l++) {
    const w = (n) => p[`blocks.${l}.${n}`];
    const h = linear(norm(x, t, d, w('n1.weight'), w('n1.bias')), t, w('qkv.weight'), w('qkv.bias'), d, 3 * d);
    add(linear(attention(h, t, d, heads, w('near')), t, w('out.weight'), w('out.bias'), d, d));
    const inner = w('up.bias').length;
    const u = linear(norm(x, t, d, w('n2.weight'), w('n2.bias')), t, w('up.weight'), w('up.bias'), d, inner);
    for (let i = 0; i < u.length; i++) if (u[i] < 0) u[i] = 0;
    add(linear(u, t, w('down.weight'), w('down.bias'), inner, d));
  }
  const n = labels.length;
  const y = linear(norm(x, t, d, p['norm.weight'], p['norm.bias']), t, p['head.weight'], p['head.bias'], d, n);
  return Array.from({ length: t }, (_, i) => {
    const row = y.subarray(i * n, i * n + n);
    let best = 0;
    for (let k = 1; k < n; k++) if (row[k] > row[best]) best = k;
    let sum = 0;
    for (let k = 0; k < n; k++) sum += Math.exp(row[k] - row[best]);
    return [labels[best], 1 / sum];
  });
}

/** Where a part may begin or end: after a line, a sentence, or else a comma. */
function cutAt(words, i, step, far) {
  for (const stop of [/^\n$/, /^[.?!]$/, /^[,;:]$/]) {
    for (let k = 0; k <= far; k++) {
      const j = i + step * k;
      if (j <= 0 || j >= words.length) return Math.max(0, Math.min(words.length, j));
      if (stop.test(words[j - 1])) return j;
    }
  }
  return i;
}
const AROUND = 32; // words before and after a name that it should see at least
const PARTS = 12; // with more parts than this it is a text about AIs, and not a job for them
/** Of a long message only the parts around the names are read: [from, to] of each. */
function parts(words) {
  if (words.length <= MOST) return [[0, words.length]];
  const out = [];
  words.forEach((w, i) => {
    if (!/^<[abo]>$/.test(w)) return;
    const from = cutAt(words, Math.max(0, i - AROUND), 1, 14);
    const to = cutAt(words, Math.min(words.length, i + 1 + AROUND), -1, 14);
    const last = out.at(-1);
    if (last && from < last[1] && to - last[0] <= MOST) last[1] = Math.max(last[1], to);
    else out.push([last ? Math.min(i, Math.max(from, last[1])) : from, Math.max(to, i + 1)]);
  });
  return out;
}

const TURN = { '<a>': '<b>', '<b>': '<a>', a: 'b', b: 'a' };
/** The same for a message of any length. Words that were not read get O. */
export function readAll(model, words) {
  const out = words.map(() => ['O', 1]);
  const list = parts(words);
  if (list.length > PARTS) return out;
  for (const [from, to] of list) {
    // In each part <a> has to be the first AI that is named, as in the training.
    const some = words.slice(from, to);
    const turned = some.find((w) => w === '<a>' || w === '<b>') === '<b>';
    read(model, turned ? some.map((w) => TURN[w] || w) : some).forEach(([label, sure], i) => { out[from + i] = [(turned && TURN[label]) || label, sure]; });
  }
  return out;
}
