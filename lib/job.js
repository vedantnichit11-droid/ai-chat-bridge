// What belongs to the work that is handed over. One chat often has several jobs in it: a page, then a program, then a form.
//
// It works like a bundler such as webpack, which starts at one file and follows its links, so whatever nothing points to stays out.
// Here the start is the message that began this job, and the links are what people use to point back: "make it blue", "my bakery site",
// the name of a file, a page that uses an older stylesheet, a new version of an older file. "Create a page" points to nothing: it is new.
import { groupsOf, codeFiles } from './find.js';
import { codeIn, isVersion } from './code.js';
import { matchedWords } from './text.js';
import { wordsOf, compare } from './trash.js';

const POINTS = /\b(?:it|its|them|these|those|this(?!\s+(?:chat|conversation)\b)|same|again|previous|above|earlier|existing|current|another|continue)\b/i;
const NEW = /\b(?:an?|some|new)\s+[\p{L}\p{N}]/iu; // "write a poem and improve it": it is the poem
const KNOWN = /\b(?:the|my|our|this|that|these|those)\s+((?:[\p{L}\p{N}.+#_-]+\s+){0,2}[\p{L}\p{N}.+#_-]+)/giu; // "the css", "my bakery site"
const ALL = /\b(?:(?:this|the|whole|entire|full)\s+(?:chat|conversation)|everything|all)\b/i; // "send this chat to Claude"
const WRITES = /\b(?:(?:re)?writ(?:e|ing)|make|create|compose|draft|translate|summari[sz]e|design|generate|plan|draw|build)\b/i; // the result can also be a text
const FENCE = /(`{3,})[^\n]*\n[^]*?(?:\n[ \t]*\1|$)/g;

const said = (group) => group.find((t) => t.role === 'You')?.text || '';
const textOf = (group) => group.map((t) => t.text).join('\n');
const prose = (group) => textOf(group).replace(FENCE, '');
const codeOf = (group) => group.filter((t) => t.role !== 'You').flatMap((t) => codeIn(t.text));
const namesOf = (group) => [...group.flatMap((t) => (t.files || []).map((f) => f.name)), ...codeOf(group).map((f) => f.name)];
const makes = (group) => namesOf(group).length > 0;
/** Something was made here, so it can be what "it" means. A question or "thanks" in between is not. */
const works = (group) => makes(group) || WRITES.test(said(group));
const letters = (text) => text.replace(/\s+/g, '');

/** "Make it blue": is this about something from before? */
function pointsBack(own) {
  const at = own.search(POINTS);
  return at >= 0 && new Set(wordsOf(own)).size < 6 && !NEW.test(own.slice(0, at));
}
/** The words for things it takes for granted: "add a menu to my bakery site" -> bakery, site. */
const known = (own) => [...own.matchAll(KNOWN)].flatMap((m) => wordsOf(m[1]).filter((w) => !own.slice(0, m.index).toLowerCase().includes(w)));

/** The names that code gives to its parts: classes, ids and functions. */
const partsOf = (code) => new Set([...code.matchAll(/(?:^|[\s,}])[.#]([a-z][\w-]{2,})(?=[^{};]*\{)|\b(?:function|class|def|const|let)\s+(\w{3,})/gim)].map((m) => m[1] || m[2]));

/** Does what is already kept need something from this older exchange? */
function needs(kept, older) {
  const have = new Set(kept.flatMap(namesOf).map((n) => n.toLowerCase()));
  const spoken = kept.map(prose).join('\n').toLowerCase();
  const code = kept.flatMap(codeOf);
  const all = code.map((f) => f.text).join('\n');
  const old = codeOf(older);
  if (old.some((o) => code.some((c) => isVersion(o.text, c.text)))) return true; // an earlier version of a file from this job
  return namesOf(older).some((name) => {
    const n = name.toLowerCase();
    if (have.has(n) || n === 'picture') return false;
    if (spoken.includes(n)) return true;
    // <link href="style.css">: every project has one, so it also has to be the one this page was made for.
    if (!all.toLowerCase().includes(n)) return false;
    const text = old.find((f) => f.name === name)?.text;
    return !text || [...partsOf(text)].filter((p) => new RegExp(`\\b${p}\\b`).test(all)).length >= 2;
  });
}

/**
 * The part of a chat that belongs to a job: { turns, left }. left: files from the rest of the chat.
 * start: the beginning of the message that started it, without spaces. mine: what this assistant had to do. Without it, you
 * handed over what was already there ("give this to Claude"), so it is about the work before. asked: how you said that, if it is
 * not in the chat, because Mr Octi took care of it.
 */
export function jobIn(turns, { start = '', mine = '', asked = '' } = {}) {
  const groups = groupsOf(turns, true);
  if (asked) groups.push([{ role: 'You', text: asked }]);
  const same = (g) => { const text = letters(said(g)).slice(0, 200); return !!start && !!text && (text.startsWith(start) || start.startsWith(text)); };
  let first = asked ? groups.length - 1 : groups.findLastIndex(same);
  if (first < 0) first = groups.findLastIndex((g) => said(g));
  if (first <= 0) return { turns, left: [] };
  const own = mine || said(groups[first]).split('\n\n(Do only your own part')[0];
  if (!mine && ALL.test(own)) return { turns, left: [] };
  const keep = new Set(groups.map((_, i) => i).filter((i) => i >= first));
  const { uses, alike } = compare(groups.map(prose));

  // What does the message point to?
  const words = known(own);
  const scores = groups.slice(0, first).map((g) => matchedWords(`${said(g)}\n${namesOf(g).join('\n')}`, words).length);
  const best = Math.max(0, ...scores);
  if (best) keep.add(scores.lastIndexOf(best));
  else if (mine ? pointsBack(own) : !groups.slice(first).some(makes) || pointsBack(own)) {
    const last = groups.slice(0, first).findLastIndex(works);
    keep.add(last < 0 ? first - 1 : last);
  }
  // Then follow the links from there, until nothing new comes.
  for (let size = 0; size !== keep.size;) {
    size = keep.size;
    for (let i = first - 1; i >= 0; i--) {
      if (keep.has(i)) continue;
      const kept = [...keep].map((k) => groups[k]);
      // What "it" was, and what you asked for "it" afterwards.
      const next = (keep.has(i + 1) && i + 1 < first && pointsBack(said(groups[i + 1]))) || (keep.has(i - 1) && pointsBack(said(groups[i])));
      // Handing over the work so far, without saying which: everything about the same thing. One word is not enough, such as "write".
      const about = new Set([...keep].filter((k) => k < first || makes(groups[k])).flatMap((k) => [...uses[k].keys()]));
      const topic = !mine && !best && [...uses[i].keys()].filter((w) => about.has(w)).length > 1 && alike(i, about);
      if (next || topic || needs(kept, groups[i])) keep.add(i);
    }
  }
  if (keep.size === groups.length) return { turns, left: [] };
  const rest = groups.filter((_, i) => !keep.has(i)).flat();
  const inJob = new Set(groups.filter((_, i) => keep.has(i)).flatMap(namesOf).map((n) => n.toLowerCase()));
  const left = [...rest.flatMap((t) => (t.files || []).filter((f) => !f.web && !f.cited)), ...codeFiles(rest, [], true).filter((f) => !f.old && !f.other)];
  return { turns: groups.filter((_, i) => keep.has(i) && !(asked && i === first)).flat(), left: left.filter((f, i) => !inJob.has(f.name.toLowerCase()) && left.findIndex((x) => x.name === f.name) === i) };
}
