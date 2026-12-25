// Code the assistant wrote in its answer instead of as a file: finds it and gives it a file name.

// What a code block is called -> how such files end.
const LANG = { html: 'html', htm: 'html', css: 'css', scss: 'scss', sass: 'sass', less: 'less', js: 'js', javascript: 'js', mjs: 'mjs', cjs: 'cjs', jsx: 'jsx', ts: 'ts', typescript: 'ts', tsx: 'tsx',
  vue: 'vue', svelte: 'svelte', python: 'py', python3: 'py', py: 'py', java: 'java', kotlin: 'kt', kt: 'kt', swift: 'swift', c: 'c', cpp: 'cpp', 'c++': 'cpp', csharp: 'cs', 'c#': 'cs', cs: 'cs', php: 'php',
  ruby: 'rb', rb: 'rb', go: 'go', golang: 'go', rust: 'rs', rs: 'rs', sql: 'sql', dart: 'dart', r: 'r', csv: 'csv', svg: 'svg',
  xml: 'xml', json: 'json', yaml: 'yml', yml: 'yml', markdown: 'md', md: 'md', bash: 'sh', sh: 'sh', shell: 'sh', powershell: 'ps1', ps1: 'ps1', txt: 'txt', dockerfile: 'dockerfile', makefile: 'makefile' };
const ONLY_NAMED = new Set(['xml', 'json', 'yml', 'md', 'sh', 'ps1', 'txt']); // mostly examples and commands, so only if the answer names the file
const USUAL = { html: 'index.html', css: 'style.css', js: 'script.js', jsx: 'App.jsx', tsx: 'App.tsx', dockerfile: 'Dockerfile', makefile: 'Makefile' };

const ENDS = [...new Set([...Object.values(LANG), 'htm', 'yaml', 'h', 'hpp'])].sort((a, b) => b.length - a.length).join('|');
const NAME = `((?:[\\w@-]+/)*[\\w@.-]+\\.(?:${ENDS}))(?![\\w/])`;
const NAMES = new RegExp(`(?<![\\w./@-])${NAME}`, 'gi');
const LIBRARY = /^(node|next|nuxt|vue|react|express|three|d3|chart|p5|alpine|discord|angular|ember|backbone|moment|socket\.io)\.js$/i; // "in Node.js" is not a file name
const SAVE = new RegExp(`\\b(?:save|name|call|copy|paste|put|store)\\b[^\\n]{0,60}?(?<![\\w./@-])${NAME}`, 'i');
const FIRST_LINE = new RegExp(`^\\s*(?:/\\*+|//+|<!--|#+|--)\\s*(?:file(?:name)?\\s*:\\s*)?${NAME}\\s*(?:\\*/|-->)?\\s*(?:\\n|$)`, 'i');

const JAVA = /^[ \t]*public\s+(?:(?:final|abstract|sealed|static|strictfp)\s+)*(?:class|interface|enum|record)\s+(\w+)/m; // a Java file has to be called like its class

const endOf = (name) => name.toLowerCase().match(/\.(\w+)$/)?.[1] || '';
/** Kinds that people mix: a "javascript" block can be App.jsx. */
const kin = (end) => (/^([mc]?jsx?|tsx?)$/.test(end) ? 'js' : /^(css|scss|sass|less)$/.test(end) ? 'css' : /^(c|cpp|h|hpp)$/.test(end) ? 'c' : { htm: 'html', yaml: 'yml' }[end] || end);
const namesIn = (text) => [...text.matchAll(NAMES)].map((m) => m[1]).filter((n) => !LIBRARY.test(n));

/** Code blocks in one answer that are long enough to be a file: a list of { name, text }. */
export function codeIn(answer) {
  answer = answer.replace(/\r\n/g, '\n');
  // Canvas texts have no code marks around them.
  const canvas = answer.match(/^\[canvas: ([^\n]*)\]\n(\s*<(?:!doctype|html)\b[^]*)/i);
  if (canvas) return [{ name: baseName(namesIn(canvas[1]).find((n) => kin(endOf(n)) === 'html') || 'index.html'), text: canvas[2] }];
  const found = [];
  const blocks = [...answer.matchAll(/(?<=^|\n)([ \t]*)(`{3,}(?!`)|~{3,}(?!~))([^\n`]*)\n([^]*?)(?:\n[ \t]*\2[`~]*[ \t]*(?=\n|$)|$)/g)];
  blocks.forEach((m, i) => {
    const [, indent, , info] = m;
    const text = indent ? m[4].split('\n').map((l) => (l.startsWith(indent) ? l.slice(indent.length) : l)).join('\n') : m[4];
    const before = answer.slice(i ? blocks[i - 1].index + blocks[i - 1][0].length : 0, m.index).split('\n').filter((l) => l.trim()).slice(-2);
    const after = answer.slice(m.index + m[0].length, blocks[i + 1]?.index).trim().slice(0, 250);
    let end = LANG[info.trim().toLowerCase().match(/^[\w+#]+/)?.[0]];
    if (!end && /^\s*<(!doctype html|html)\b/i.test(text)) end = 'html';
    const fits = (name) => name && !LIBRARY.test(name) && (!end || kin(endOf(name)) === kin(end));
    // Without a language, only a line that is nothing but the name counts: a folder tree also comes after a line with names in it.
    const title = before.at(-1)?.replace(/^[\s#*_`>\d.)-]+|[\s*_`:]+$/g, '') || '';
    const name = [...namesIn(info), text.match(FIRST_LINE)?.[1], ...(end ? before.flatMap(namesIn).reverse() : namesIn(title).filter((n) => n === title)), end && after.match(SAVE)?.[1], end === 'java' && text.match(JAVA)?.[1].concat('.java')].find(fits);
    if (!name && (!end || ONLY_NAMED.has(end))) return;
    const lines = text.split('\n').filter((l) => l.trim()).length;
    const page = /<(!doctype|html|body)\b/i.test(text);
    const kind = name ? kin(endOf(name)) : kin(end);
    // A few lines are an example or a change, not the file.
    if (kind === 'html' ? !page && !(name && lines >= 8) : name ? lines < 5 && text.length < 200 : lines < 8 || text.length < 120) return;
    let own = name ? baseName(name) : USUAL[end] || `code.${end}`;
    // Two different parts without a name in one answer belong together, so both are kept. A second page replaces the first.
    const same = found.filter((f) => f.usual === own);
    if (!name && kind !== 'html' && same.length && !same.some((f) => isVersion(f.text, text))) own = own.replace('.', `-${same.length + 1}.`);
    const open = !/(?:`{3,}|~{3,})[ \t]*$/.test(m[0]); // the answer ends in the middle of it
    found.push({ name: own, text, open, usual: name ? '' : USUAL[end] || `code.${end}` });
  });
  return found.map(({ name, text, open }) => ({ name, text, ...(open ? { open } : {}) }));
}

/** Code that breaks off: its last lines are missing. */
export function isCut({ name, text = '', open }) {
  if (open) return true;
  const kind = kin(endOf(name));
  if (kind === 'html') return /<(!doctype|html)\b/i.test(text) && !/<\/html>/i.test(text);
  if (!['js', 'css', 'json', 'java', 'c', 'cs', 'php', 'go', 'rs', 'kt', 'swift', 'dart'].includes(kind)) return false;
  const bare = text.replace(/\/\*[^]*?\*\/|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|(?<!:)\/\/[^\n]*/g, '');
  return bare.split('{').length > bare.split('}').length;
}

/** "Continue": your message after an answer that stopped in the middle of its code. */
export const GO_ON = /^\W*(?:(?:please|pls|plz|ok(?:ay)?|yes|ya|now|can you|just)\W+)*(?:continue|cont|go on|carry on|keep going|resume|finish|complete (?:it|the (?:code|file|rest))|(?:give|send|write|show)(?: me)? the (?:rest|remaining)|the rest|rest of|remaining|next part|more)\b[^\n]{0,80}$/i;

/** The code that broke off, with the rest from the next answer: { text, open, rest: what else that answer says }. Null if it starts again. */
export function goOn(text, answer) {
  answer = answer.replace(/\r\n/g, '\n');
  const m = answer.match(/(?<=^|\n)[ \t]*(`{3,}(?!`)|~{3,}(?!~))[^\n`]*\n([^]*?)(\n[ \t]*\1[`~]*[ \t]*(?=\n|$)|$)/);
  if (!m || m.index > 400) return null;
  const more = m[2];
  if (/^\s*<(!doctype|html)\b/i.test(more) || (more.length > text.length * 0.6 && isVersion(text, more))) return null;
  const done = (t) => ({ text: t, open: !m[3], rest: answer.slice(0, m.index) + answer.slice(m.index + m[0].length) });
  // It often repeats the last lines, or writes the line again in which it stopped.
  for (let n = Math.min(3000, more.length, text.length); n >= 12; n--) if (text.endsWith(more.slice(0, n))) return done(text + more.slice(n));
  const start = text.lastIndexOf('\n') + 1;
  const half = text.slice(start).trim();
  if (half && more.split('\n', 1)[0].trim().startsWith(half)) return done(text.slice(0, start) + more);
  return done(`${text}\n${more}`);
}

const baseName = (path) => path.split('/').at(-1);
/** The lines of a file, without those that every web page has: a bare tag such as <head>, or <meta charset>. */
const linesOf = (text) => {
  const all = text.split('\n').map((l) => l.trim()).filter((l) => l.length > 3);
  const own = all.filter((l) => !/^(?:<\/?!?[\w-]+(?:\s+(?:html|lang="[^"]*"))?\s*>\s*)+$|^<meta\s+(?:charset|name="viewport")/i.test(l));
  return new Set(own.length ? own : all);
};
/** Two versions of one file share most of their lines. Two projects can both have a style.css. */
export function isVersion(a, b) {
  const [x, y] = [linesOf(a), linesOf(b)].sort((p, q) => p.size - q.size);
  return x.size > 0 && [...x].filter((l) => y.has(l)).length >= x.size / 2;
}

/**
 * The code written in a chat, as files. `written` is a list of { name, text, turn, score } in the order of the chat, `real` are the chat's
 * real files. Of files with the same name, the best one is first. old: an earlier version of it. other: a different file with that name.
 */
export function asFiles(written, real) {
  // A file you can download is better than the same code in the text, unless the text is newer.
  const kept = written.filter((w) => !real.some((r) => (r.mine ? r.name.toLowerCase() === w.name.toLowerCase() && r.turn > w.turn
    : kin(endOf(r.name)) === kin(endOf(w.name)) && (r.turn === undefined || r.turn >= w.turn))));
  const files = [];
  for (const key of new Set(kept.map((w) => w.name.toLowerCase()))) {
    const same = kept.filter((w) => w.name.toLowerCase() === key).reverse(); // newest first
    const isBit = (w, list) => list.some((o) => o.text.length > w.text.length * 3); // only the lines to change
    const groups = [];
    for (const w of same) {
      const group = groups.find((g) => g.some((o) => isVersion(o.text, w.text)));
      if (group) group.push(w); else groups.push([w]);
    }
    const ranked = groups.map((g) => {
      const head = g.find((w) => !isBit(w, g));
      return { head, rest: g.filter((w) => w !== head), score: Math.max(...g.map((w) => w.score)), bit: isBit(head, same) };
    }).sort((a, b) => b.score - a.score || a.bit - b.bit); // otherwise the newest stays first
    files.push(...ranked.flatMap(({ head, rest }, i) => [i ? { ...head, other: true } : head, ...rest.map((w) => ({ ...w, old: true }))]).slice(0, 3));
  }
  const last = (f) => (f.old || f.other ? 1 : 0);
  return files.sort((a, b) => last(a) - last(b) || b.turn - a.turn)
    .map(({ score, ...f }) => ({ ...f, size: f.text.length, mine: false }));
}
