// Pure text helpers. No browser APIs, so they can be tested in Node.
const FILLER = new Set(`a an the my me i im am is are was were be do did does can could would you please
find search look looking show get give tell open fetch for about of on in at to from with and or that this
it its what whats which where when who how we our chat chats conversation conversations message messages
gemini chatgpt claude talked discussed said had have has info information thing things
made make making directly want wanted know remember wrote asked ask something stuff like just also then so
there if by as up some any one once time times`.split(/\s+/));
const RECENT = /\b(latest|recent|recently|newest|last|currently)\b/i;
// The sites cannot search by date, so these are taken as "recent" and not searched for.
const WHEN = /\b(yesterday|today|tonight|(last|this|past) (few )?(day|night|week|weekend|month|year)s?|(\d+|a|few) (day|week|month)s? ago)\b/gi;
const RECENT_FILLER = new Set(['latest', 'recent', 'recently', 'newest', 'last', 'currently',
  'working', 'worked', 'work', 'doing', 'project']);

/** Turns a request into { mode: 'search' | 'recent' | 'empty', query, words, phrases, singles }. */
export function parseRequest(raw) {
  const clean = joinUnits(raw.replace(/@gemini\b/gi, ' ').replace(/[’']/g, '')).trim();
  const quoted = clean.match(/["“]([^"”]+)["”]/)?.[1].trim();
  if (quoted) {
    const useful = tokens(quoted).filter((w) => !isFiller(w));
    const words = useful.length ? useful : tokens(quoted);
    const more = queries(quoted, words); // backups in case the exact phrase is not found
    return { mode: 'search', query: quoted, words, phrases: [...new Set([quoted, ...more.phrases])], singles: more.singles };
  }
  const text = clean.replace(WHEN, ' ');
  const recent = text !== clean || RECENT.test(text);
  let words = tokens(text).filter((w) => !isFiller(w));
  if (recent && words.every((w) => RECENT_FILLER.has(w))) words = [];
  // "my last budget chat" means recent, but "The Last of Us" is a name.
  words = words.filter((w) => !['latest', 'recent', 'recently', 'newest', 'currently'].includes(w)
    && (w !== 'last' || /\blast of\b/i.test(text)));
  if (words.length) return { mode: 'search', query: words.join(' '), words, ...queries(text, words) };
  return { mode: recent ? 'recent' : 'empty', query: '', words: [], phrases: [], singles: [] };
}

/** Several things can be asked at once: "c++ pdf | end screen glitch". At most three. */
export function parseTasks(raw) {
  const parts = /["“]/.test(raw) ? [raw] : raw.split(/\s*[|;\n]\s*/).filter((p) => p.trim());
  const tasks = parts.slice(0, 3).map((p) => ({ ...parseRequest(p), topic: p.trim() }));
  const useful = tasks.filter((t) => t.mode !== 'empty');
  return useful.length ? useful : [parseRequest(raw)];
}

/**
 * Two topics are sometimes written as one search. If the best chat has none of the words at the start
 * or end of the request, those words were probably about something else. Returns them, or null.
 */
export function leftover(words, matched) {
  const missing = (w) => !matched.includes(w);
  let start = 0;
  while (start < words.length && missing(words[start])) start++;
  let end = words.length;
  while (end > start && missing(words[end - 1])) end--;
  const [a, b] = [words.slice(0, start), words.slice(end)];
  const rest = a.length >= b.length ? a : b;
  return rest.length >= 2 && rest.length < words.length ? rest : null;
}

/** "20 b" and "6 gb" mean the same as "20b" and "6gb". */
function joinUnits(text) {
  return text.replace(/(\d) +(b|m|k|gb|mb|tb)\b/gi, '$1$2');
}

/** Also catches filler words with two letters swapped, such as "abotu". */
function isFiller(word) {
  if (FILLER.has(word)) return true;
  if (word.length < 5) return false;
  return [...word].some((_, i) => i > 0
    && FILLER.has(word.slice(0, i - 1) + word[i] + word[i - 1] + word.slice(i + 1)));
}

// Chinese, Japanese and Thai are written without spaces, so the browser has to find the words.
const NO_SPACES = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}]/u;
const segmenter = new Intl.Segmenter(undefined, { granularity: 'word' });

const split = (text) => (text.toLowerCase().match(/[\p{L}\p{M}\p{N}][\p{L}\p{M}\p{N}+#.-]*/gu) || [])
  .flatMap((w) => (NO_SPACES.test(w) ? [...segmenter.segment(w)].filter((s) => s.isWordLike).map((s) => s.segment) : [w.replace(/[.-]+$/, '')]));
const tokens = (text) => [...new Set(split(text))];

/** Short searches to try: neighbouring words such as "king of karts", then single words as a backup. */
function queries(text, words) {
  const all = split(text);
  const phrases = words.length <= 6 ? [words.join(' ')] : [];
  for (let i = 0; i < all.length; i++) {
    if (!words.includes(all[i])) continue;
    const next = words.includes(all[i + 1]) ? i + 1 : words.includes(all[i + 2]) ? i + 2 : 0;
    if (next) phrases.push(all.slice(i, next + 1).join(' '));
  }
  const singles = [...words].sort((a, b) => b.length - a.length).slice(0, 4);
  return { phrases: [...new Set(phrases)].slice(0, 7), singles: singles.filter((w) => !phrases.includes(w)) };
}

/** True if the words differ by one added, missing, changed or swapped letter. */
function oneTypo(a, b) {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  const rest = (x, y) => a.slice(i + x) === b.slice(i + y);
  return rest(1, 1) || rest(1, 0) || rest(0, 1)
    || (a[i] === b[i + 1] && a[i + 1] === b[i] && rest(2, 2));
}

/** Which of `words` appear in `text`, allowing word endings and small typos. */
export function matchedWords(text, words) {
  const whole = tokens(joinUnits(text));
  // "gpt-oss-20b" also counts as "gpt", "oss" and "20b".
  const have = [...new Set(whole.flatMap((t) => (/[-.]/.test(t) ? [t, ...t.split(/[-.]+/)] : [t])))].filter(Boolean);
  const low = text.toLowerCase();
  const present = (w) => (/[^\x00-\x7f]/.test(w) && low.includes(w)) || have.some((t) => t === w
    // Numbers must match exactly: 13900 and 14900 are different things, not a typo.
    || (!/\d/.test(w + t) && ((w.length >= 4 && t.startsWith(w))
      || (t.length >= 4 && w.startsWith(t) && w.length - t.length <= 2)
      || (w.length >= 5 && oneTypo(w, t)))));
  return words.filter((w) => present(w) || (/[-.]/.test(w) && w.split(/[-.]+/).filter(Boolean).every(present)));
}

/** Enough of the words are present to call it a real match. */
export const isStrong = (matched, words) => matched.length >= (words.length <= 2 ? words.length : Math.ceil(words.length / 2));

/** So many of the words are present that there is no need to look further. */
export const isClear = (matched, words) => matched.length >= (words.length <= 2 ? words.length : Math.ceil(words.length * 0.7));

/** Returns up to `max` characters, starting near the part with the most matching words. */
export function excerpt(text, words, max = 600) {
  if (text.length <= max) return text;
  const low = text.toLowerCase();
  let best = 0;
  let bestScore = 0;
  for (const word of words) {
    for (let at = low.indexOf(word); at !== -1; at = low.indexOf(word, at + word.length)) {
      const start = Math.max(0, Math.min(at - Math.floor(max / 4), text.length - max));
      const part = low.slice(start, start + max);
      const score = words.filter((w) => part.includes(w)).length;
      if (score > bestScore) {
        bestScore = score;
        best = start;
      }
    }
  }
  return (best ? '…' : '') + text.slice(best, best + max).trim() + (best + max < text.length ? '…' : '');
}
