// Decides what to search for, which chats to open, and which ones answer the question best.
//
// Fast first, thorough if needed: it stops once a chat clearly matches and no similar chat is
// waiting to be checked. If nothing matches it tries more searches, then your recent chats.
import { isTaste, matchedWords, isStrong, isClear, excerpt, ending, isType, isKind, fileFit, nameWords, fileType, withoutType, topicWords } from './text.js';
import { timeFit } from './dates.js';
import { codeIn, asFiles, isCut, goOn, GO_ON } from './code.js';
import { PASTED } from './trash.js';

const FATAL = new Set(['cancelled', 'login', 'no_account', 'rate_limit', 'blocked', 'no_page', 'no_gemini']);
// Messages this extension wrote itself. They would only repeat old results.
const OWN = /^\s*(Results from my (Gemini|ChatGPT|Claude)( and (Gemini|ChatGPT|Claude))? chats for|\[\[\s*(gemini|chatgpt|claude)\s*[:：])/i;
const COMMAND = /^\s*\[\[\s*(gemini|chatgpt|claude)\s*[:：]/i;
const MAX_RECENT_FILES = 4; // newest chats to check for other files of the kind you asked for
const MAX_SIMILAR = 3; // how many near-identical chats to compare before answering

/** Groups messages into exchanges: what you asked and the replies to it. Leaves out this extension's own searches. */
export const toExchanges = (turns, latest = false) => groupsOf(turns, latest).map(toText);

/** For "latest" and "earliest", a chat that used this extension still counts. Only the search codes and pasted old chats are left out. */
export const groupsOf = (turns, latest) => (latest ? group(withoutPastes(turns)) : toGroups(turns));

const withoutPastes = (turns) => turns.filter((t) => !COMMAND.test(t.text))
  .map((t) => (OWN.test(t.text) ? { ...t, text: PASTED } : t));

const toText = (group) => group.map((t) => `${t.role}: ${t.text}`).join('\n\n');

/** An answer to pasted old chats mostly repeats them. But if the assistant made something with them, such as a CSS file, that is new. */
function toGroups(turns) {
  const kept = [];
  let next = false; // the exchange after this one used this extension and is kept
  for (const g of group(turns).reverse()) {
    const own = g.some((t) => OWN.test(t.text));
    const made = own && g.some((t) => t.role !== 'You' && (t.files?.length || codeIn(t.text).length));
    const asked = own && next && g.some((t) => COMMAND.test(t.text)); // your question, before the search code
    if (!own || made || asked) kept.unshift(own ? withoutPastes(g) : g);
    next = made || asked;
  }
  return kept.filter((g) => g.length);
}

function group(turns) {
  const groups = [];
  for (const turn of turns) {
    if (turn.role === 'You' || !groups.length) groups.push([]);
    groups.at(-1).push(turn);
  }
  return groups;
}

/** Code the assistant wrote in its answers or in canvas instead of as a file. `real`: the files this chat has. */
export function codeFiles(turns, words, latest = false, real = []) {
  let cut = null; // code that broke off in the answer before
  return asFiles(groupsOf(turns, latest).flatMap((g, turn) => {
    const [first = '', ...others] = g.filter((t) => t.role !== 'You').map((t) => t.text);
    const more = cut && GO_ON.test(g.find((t) => t.role === 'You')?.text.trim() || '') ? goOn(cut.text, first) : null;
    const code = [...(more ? [{ name: cut.name, text: more.text, ...(more.open ? { open: true } : {}) }] : []), ...[more ? more.rest : first, ...others].flatMap(codeIn)];
    const score = code.length ? Math.max(matchedWords(toText(g), words).length, more ? cut.score : 0) : 0;
    cut = code.length && isCut(code.at(-1)) ? { ...code.at(-1), score } : null;
    return code.map((c) => ({ ...c, turn, score }));
  }), real);
}

/** Everything in a chat that can be handed over as a file. */
export function chatFiles(page, words, latest = false) {
  const files = [...filesIn(page.turns, words, latest),
    ...[...(page.files || [])].sort((a, b) => nameScore(b, words) - nameScore(a, words))];
  return [...files, ...codeFiles(page.turns, words, latest, files.filter((f) => !f.as))];
}

/** The newest answer in a chat. */
export const lastAnswer = (turns) => turns.slice(turns.findLastIndex((t) => t.role === 'You') + 1).map((t) => t.text).join('\n\n');

/** The most words that are said together: in one short message, or in one line of a longer one. */
function closest(turns, words) {
  let best = [];
  let left = 3000; // lines to look at
  for (const { text } of turns) {
    if (best.length === words.length || left <= 0) break;
    if (text.length > 400 && matchedWords(text, words).length <= best.length) continue;
    for (const line of text.length > 400 ? text.split(/\n+|(?<=[.!?])\s+/) : [text]) {
      if (left-- <= 0) break;
      const found = matchedWords(line, words);
      if (found.length > best.length) best = found;
    }
  }
  return best;
}

/** How well a file's own name fits the request. "zip" fits every .zip file. */
const nameScore = (file, words) => matchedWords(file.name, words).length + (words.includes(file.name.toLowerCase().match(/\.(\w+)$/)?.[1]) ? 10 : 0);

/** Files in a chat: ones whose name or type you asked for, then ones from the exchanges that match best, then the newest. */
export function filesIn(turns, words, latest = false) {
  return groupsOf(turns, latest).flatMap((g, i) => {
    const files = g.flatMap((t) => (t.files || []).map((f) => ({ ...f, turn: i, mine: t.role === 'You' || !!f.cited })));
    const score = files.length ? matchedWords(toText(g), words).length : 0;
    return files.map((file) => ({ file, score, i, name: nameScore(file, words) }));
  }).sort((a, b) => b.name - a.name || b.score - a.score || b.i - a.i).map((f) => f.file);
}

/** Where "question 5" starts in a text, or -1. sure: not only a list with a "5." in it. */
function placeOf(text, n, sure = false) {
  const at = text.search(new RegExp(`\\b(?:question|problem|exercise|q)\\W{0,4}(?:no\\.?\\s*|number\\s*)?${n}\\b`, 'i'));
  return at >= 0 || sure ? at : text.search(new RegExp(`^[ \\t#*]*${n}[.)]\\s`, 'm'));
}

/** The exchanges of a long chat that you most likely need, the most important first. */
function byUse(exchanges, words, fromStart, place) {
  const all = exchanges.map((_, i) => i);
  const scores = exchanges.map((text) => matchedWords(text, words).length);
  const ranked = [...all].sort((a, b) => scores[b] - scores[a] || b - a);
  const matching = all.filter((i) => words.length && scores[i]);
  // "The last question": the end of the chat, the last time the topic was named (you may have gone on with something else), and where it was explained.
  if (place === 'last') return [all.at(-1), ...matching.slice(-1), all.at(-2), all.at(-3), ranked[0]].filter((i) => i !== undefined);
  if (place === 'first') return [matching[0] ?? 0, 0, (matching[0] ?? 0) + 1, ranked[0]].filter((i) => i in exchanges);
  if (/^\d/.test(place)) {
    const asked = (i) => placeOf(exchanges[i].split(/\n\n(?:ChatGPT|Gemini|Claude): /)[0], place, true) >= 0; // you asked for it there
    const sure = all.filter((i) => placeOf(exchanges[i], place, true) >= 0);
    const hits = (sure.length ? sure : all.filter((i) => placeOf(exchanges[i], place) >= 0)).sort((a, b) => asked(b) - asked(a) || scores[b] - scores[a] || b - a);
    if (hits.length) return [...hits.slice(0, 3), ranked[0]];
  }
  if (!words.length) return fromStart ? all : all.reverse(); // your latest work is at the end
  // The best match, other good ones, then what came right after, since follow-ups often do not repeat the topic.
  return [...ranked.filter((i) => scores[i] && scores[i] >= scores[ranked[0]] * 0.75).slice(0, 3), ...all.slice(ranked[0] + 1), ...ranked.filter((i) => scores[i])];
}

/**
 * The most useful parts of a chat in at most `size` characters: { text, cut }. Exchanges are left out whole, not cut in the middle.
 * Only one that is too long by itself is cut. Then `cut` is true, because you probably need the rest of it too.
 * keep: the numbers of the exchanges that belong to the question (lib/trash.js). The others are left out, also if there is room.
 */
export function pick(exchanges, words, size, { fromStart = false, place = '', keep = null } = {}) {
  const all = exchanges.join('\n\n');
  if (all.length <= size && !keep) return { text: all, cut: false };
  const order = [...new Set([...byUse(exchanges, words, fromStart, place), ...(keep || [])])].filter((i) => !keep || keep.has(i));
  if (!order.length) order.push(exchanges.length - 1);
  // One answer to all questions: how it starts, and then the place you want.
  const placed = (text, max) => {
    const at = /^\d/.test(place) ? placeOf(text, place) : 0;
    if (place === 'first' || at < 0 || (place !== 'last' && at < max * 0.5)) return excerpt(text, [], max - 1);
    const start = excerpt(text, [], Math.floor(max * 0.12));
    const room = max - start.length - 12;
    return `${start}\n\n[…]\n\n${place === 'last' ? ending(text, room) : excerpt(text.slice(at), [], room)}`;
  };
  const part = (i, max) => (place ? placed(exchanges[i], max) : !words.length && !fromStart && !place ? ending(exchanges[i], max - 1) : excerpt(exchanges[i], words, max - (words.length ? 2 : 1)));
  const chosen = new Map();
  let room = size;
  let cut = null; // the one that is too long, and the characters it got
  order.forEach((i, n) => {
    const text = exchanges[i];
    const gap = n ? 10 : 0; // for the empty lines and […]
    if (text.length + gap <= room) {
      chosen.set(i, text);
      room -= text.length + gap;
    } else if (!cut && (!n || room > size / 2)) {
      cut = { i, max: Math.floor((room - gap) * 0.65) }; // it gets what the others leave
      chosen.set(i, '');
      room -= cut.max + gap;
    }
  });
  if (cut) chosen.set(cut.i, part(cut.i, cut.max + room));
  const text = [...chosen].sort(([a], [b]) => a - b)
    .map(([i, t], n, list) => (n && i !== list[n - 1][0] + 1 ? `[…]\n\n${t}` : t)).join('\n\n');
  return { text, cut: !!cut };
}

/** Divides `total` characters between texts: short ones take only what they need, and long ones get the rest. */
export function shares(lengths, total) {
  const sizes = [];
  const order = lengths.map((length, i) => ({ length, i })).sort((a, b) => a.length - b.length);
  order.forEach(({ length, i }, n) => {
    sizes[i] = Math.min(length, Math.floor(total / (order.length - n)));
    total -= sizes[i];
  });
  return sizes;
}

/**
 * source: { recent(), newest(), oldest(status), dated(range, status), search(query, worker), read(chat, enough, worker), each(items, fn) }
 * newest() is like recent(), but only an extra: it may fail or return nothing.
 * oldest() and dated() return { chats, note }: the note says what could not be checked.
 * library(from), only for ChatGPT: { files: [{ id, name, size, chat }], next }, the files you uploaded in any chat.
 * listed(), only for Gemini: the ids of all your chats, or null. Its search also finds deleted chats, and then read() fails with the code 'gone'.
 * documents(), only for Gemini: what is in your library, as { id: the chat, title, type, used }. ranked: search() gives the best match first.
 * trace: a list that gets what was done in plain words, for your own log (lib/log.js).
 * source.limits: { batch, searches, reads } keeps the number of requests per question small.
 * search() returns a list of { id, title, url, snippet }, or null if the site did not respond.
 * Chats may have `made` and `used`: when they were started and last used, in milliseconds, and `outputs`: the assistant made files there.
 * Returns { chats, others, note }: chats that were read, best first, and other likely ones that were not.
 */
export async function findChats(parsed, source, { status, log, trace = [], limits = {} }) {
  const words = topicWords(parsed.words, parsed.type);
  const plain = (list) => [...new Set(list.map((q) => topicWords(withoutType(q, parsed.type).split(' '), parsed.type).join(' ')).filter(Boolean))];
  const phrases = plain(parsed.phrases).length ? plain(parsed.phrases) : parsed.phrases;
  const singles = plain(parsed.singles).filter((w) => !phrases.includes(w));
  const found = new Map();
  const done = new Map();
  const left = { ...source.limits, ...limits };
  const keyOf = (c) => c.id || c.title;
  let responded = false;
  let lastError = null;
  const fromStart = parsed.mode === 'oldest' || parsed.order === 'oldest'; // the start of each chat matters
  const needStart = fromStart || (!!parsed.place && parsed.place !== 'last');
  let unreadable = 0; // chats that opened but showed no messages
  const failed = new Set(); // the same, by name
  const deleted = new Set(); // chats you deleted that the site's search still finds
  let listed; // the ids of all your chats, asked for once a deleted one turns up. Null if that is not known
  const doubtful = (c) => deleted.has(keyOf(c)) || !!(listed && c.id && !listed.has(c.id)); // not in your list, so probably deleted too

  const add = (chat, points, place) => {
    const key = keyOf(chat);
    const old = found.get(key);
    const entry = old || { ...chat, points: 0, order: found.size };
    if ((chat.snippet || '').length > (entry.snippet || '').length) entry.snippet = chat.snippet;
    entry.title ||= chat.title;
    entry.points += points;
    if (place) entry.place = Math.min(place, entry.place || Infinity);
    entry.made ??= chat.made;
    entry.used ??= chat.used;
    entry.outputs ||= chat.outputs;
    entry.hints = matchedWords(`${entry.title}\n${entry.snippet || ''}\n${(entry.named || []).join('\n')}`, words);
    found.set(key, entry);
  };

  /** Words that only some of the found chats contain say more than words they all share. */
  function weights() {
    const chats = [...found.values()];
    return new Map(words.map((w) => {
      const having = chats.filter((c) => c.hints.includes(w) || done.get(keyOf(c))?.matched.includes(w)).length;
      return [w, 1 + Math.log((chats.length + 1) / (having + 1))];
    }));
  }
  const sum = (list, weight) => list.reduce((n, w) => n + weight.get(w), 0);

  async function search(queries) {
    queries = queries.slice(0, left.searches);
    if (!queries.length) return;
    left.searches -= queries.length;
    status(`Searching for ${queries.map((q) => `“${q}”`).join(', ')}…`);
    await source.each(queries, async (q, worker) => {
      let hits = null;
      try {
        hits = await source.search(q, worker);
      } catch (e) {
        if (FATAL.has(e.code)) throw e;
        lastError = e; // one failed request should not end the search
      }
      log.push({ words: q.split(' ').length, hits: hits ? hits.length : 'no response' });
      trace.push(`Searched for “${q}”: ${hits ? `${hits.length} chats` : 'no answer'}`);
      if (!hits) return;
      responded = true;
      // A search that matches only a few chats says more than one that matches many. The site knows more about its chats than we do, so its first ones count more.
      hits.forEach((c, i) => add(c, 1 + 3 / hits.length + (source.ranked && c.snippet ? 2 / (i + 1) : 0), source.ranked && c.snippet ? i + 1 : 0)); // without a snippet only the title fits
    });
  }

  const results = () => {
    const weight = weights();
    for (const c of done.values()) {
      // Words found together in one exchange count most. A long chat can contain every word by accident.
      // Last comes how high the site itself put it. Two opinions are better than one: search engines mix them too ("hybrid search").
      if (c) c.score = (sum(c.together, weight) + 0.35 * sum(c.matched, weight) + 0.5 * sum(c.inTitle, weight) + 0.5 * sum(c.close, weight) + (c.place ? 0.2 * sum(words, weight) / c.place : 0)) * (c.copy ? 0.5 : 1);
    }
    return [...done.values()].filter(Boolean).sort((a, b) => b.score - a.score || a.order - b.order);
  };
  // If you asked for a ZIP, a chat without one is not the answer yet, so keep looking.
  const hasType = (c) => !parsed.type || c.files.some((f) => isKind(f, parsed.type));
  const fits = (c) => (!parsed.type || fileFit(c, words, parsed.type) > 0) && !c.unwanted && timeFit(c, parsed.range) === 2;
  const clearOnes = () => results().filter((c) => c.clear && fits(c));
  const strong = () => results().some((c) => c.strong && fits(c));
  // If you named a time, chats from then go first.
  const promise = (c, weight) => 2 * sum(c.hints, weight) + c.points + (parsed.range ? 3 * timeFit(c, parsed.range) : 0)
    + (parsed.type && c.outputs ? 2 : 0); // the assistant made a file or document in this chat

  /** You said "but not the react one" or "not the one with the zip". Looks at the title, the files and how the chat began. */
  function isUnwanted(title, files, start) {
    const { exclude = [] } = parsed;
    if (!exclude.length) return false;
    const type = fileType(exclude.join(' '));
    if (type) return files.some((f) => isKind(f, type));
    return matchedWords(`${title}\n${files.map((f) => f.name).join('\n')}\n${start}`, exclude).length === exclude.length;
  }

  /** Stop when a chat clearly matches, unless this one looks just as promising. */
  function settled(chat, weight) {
    if (parsed.order || chat.named) return false; // the first or last one is only known after comparing them, and a document with that name is worth a look
    const clear = clearOnes();
    if (!clear.length) return false;
    return clear.length >= MAX_SIMILAR || sum(chat.hints, weight) < Math.max(...clear.map((c) => sum(c.hints, weight)));
  }

  /** Say so when chats open but cannot be read. "Nothing found" would be wrong. */
  function stopIfUnreadable(limit = 2) {
    if (unreadable >= limit && !results().length) {
      throw Object.assign(new Error('Found chats, but could not read the messages in them. The page may be loading slowly or have a new layout. '
        + 'Try again, and if it keeps happening, click Copy report.'), { code: 'unreadable' });
    }
  }

  /**
   * Opens the best unread chats. With `likely`, only those that already look right from the list. With `newest`, the newest ones.
   * With `last`, also those that were probably deleted.
   */
  async function read(limit, likely = false, newest = false, last = false) {
    if (limit < 1) return;
    stopIfUnreadable();
    const weight = weights();
    const next = [...found.values()]
      .filter((c) => !done.has(keyOf(c)) && (last || !doubtful(c)) && (!likely || c.named || isStrong(c.hints, words)))
      .sort((a, b) => (newest ? !!b.recent - !!a.recent : 0) || promise(b, weight) - promise(a, weight)
        || !!b.snippet - !!a.snippet || a.order - b.order) // a snippet: the words are in the chat, not only in its title
      .slice(0, Math.min(limit, left.reads));
    if (!next.length) return;
    status(`Checking ${next.length} chat${next.length > 1 ? 's' : ''}…`);
    const before = deleted.size;
    let skipped = 0;
    await source.each(next, async (chat, worker) => {
      stopIfUnreadable(); // do not keep opening chats that cannot be read
      if (words.length && settled(chat, weight)) return;
      if (!last && doubtful(chat)) { skipped++; return; }
      await open(chat, worker);
    });
    if (deleted.size > before) await read(deleted.size - before + skipped, likely, newest, last); // others in their place
  }

  /** Reads one chat and notes how well it fits. */
  async function open(chat, worker) {
    left.reads--;
    done.set(keyOf(chat), null);
    const together = (exchanges) => exchanges.map((e) => matchedWords(`${chat.title}\n${e}`, words))
      .reduce((a, b) => (b.length > a.length ? b : a), []);
    const enough = (turns) => !needStart && (!words.length || isClear(together(toExchanges(turns)), words));
    let page;
    try {
      page = await source.read(chat, enough, worker);
    } catch (e) {
      if (FATAL.has(e.code)) throw e;
      if (e.code === 'gone') {
        if (listed === undefined && source.listed && left.reads > 0) {
          left.reads--; // counts as reading a chat
          listed = await source.listed();
          if (listed?.has(chat.id) && left.reads > 0) { await open(chat, worker); return; } // it exists, so there is another way
        }
        if (!listed?.has(chat.id)) {
          deleted.add(keyOf(chat));
          log.push({ readFailed: 'deleted' });
          return;
        }
      }
      lastError = e;
      unreadable++;
      failed.add(keyOf(chat));
      log.push({ readFailed: e.code || 'unexpected' }); // one unreadable chat should not end the search
      return;
    }
    if (!page.turns.length) { unreadable++; failed.add(keyOf(chat)); log.push({ readFailed: 'no messages' }); }
    const latest = parsed.mode !== 'search';
    let exchanges = toExchanges(page.turns, latest);
    // Everything here was asked with pasted old chats. If the title fits, its answers may still be what you want.
    const copy = !exchanges.length && words.length > 0 && isStrong(matchedWords(chat.title, words), words)
      && page.turns.some((t) => t.role !== 'You' && !COMMAND.test(t.text) && t.text.length > 300);
    if (copy) exchanges = toExchanges(page.turns, true);
    if (!exchanges.length) return;
    const matched = matchedWords(`${chat.title}\n${exchanges.join('\n')}`, words);
    const near = together(exchanges);
    const files = chatFiles(page, parsed.words, latest);
    const close = words.length > 1 ? closest(page.turns.filter((t) => !OWN.test(t.text)), words) : matched;
    // A name and "loves" somewhere in a long chat do not say what that person loves.
    const said = !words.some(isTaste) || close.length === words.length;
    done.set(keyOf(chat), {
      title: chat.title || page.turns.find((t) => t.role === 'You' && !OWN.test(t.text))?.text.split('\n')[0].slice(0, 80) || '(untitled)',
      url: page.url,
      order: chat.order,
      place: found.get(keyOf(chat))?.place,
      made: page.made ?? chat.made,
      used: page.used ?? chat.used,
      hints: chat.hints,
      exchanges,
      files,
      unwanted: isUnwanted(chat.title, files, exchanges[0]),
      gone: page.gone || [],
      older: !!page.next, // the oldest messages were not loaded
      matched,
      together: near,
      close,
      inTitle: matchedWords(chat.title, words),
      copy,
      clear: said && !copy && isClear(near, words),
      strong: said && isStrong(matched, words),
    });
    trace.push(`Read “${chat.title || 'untitled'}”: ${matched.length ? `it has ${matched.join(', ')}` : 'none of the words'}${files.length ? `; files: ${files.slice(0, 4).map((f) => f.name).join(', ')}${files.length > 4 ? ` and ${files.length - 4} more` : ''}` : ''}`);
  }

  /** A PDF that Gemini made is in your library, with a title and the chat it is from. That says more than words in a long chat. */
  async function lookAtDocuments() {
    if (parsed.type !== 'PDF' || !source.documents || left.searches < 2) return [];
    left.searches--; // counts as a search, so the site gets no more requests than before
    let list = [];
    try {
      list = (await source.documents()).filter((d) => d.type === parsed.type);
    } catch (e) {
      if (FATAL.has(e.code)) throw e; // otherwise search without it
    }
    log.push({ documents: list.length });
    trace.push(`Looked in your library: ${list.length} PDFs`);
    return list;
  }

  /** Chats with a document whose title fits go first. */
  async function addDocuments() {
    const list = await lookAtDocuments();
    for (const id of new Set(list.map((d) => d.id))) {
      const own = list.filter((d) => d.id === id).map((d) => ({ ...d, n: matchedWords(d.title, words).length })).filter((d) => d.n);
      if (!own.length) continue;
      const best = Math.max(...own.map((d) => d.n));
      add({ id, title: '', url: `https://gemini.google.com/app/${id}`, used: own[0].used, outputs: true, named: own.map((d) => d.title), docs: list.filter((d) => d.id === id).length }, 4 * best / words.length);
    }
  }

  /**
   * You may call a file something its chat never says, so also look for that kind of file in your newest chats.
   * They are offered next to the best match. Uses only what is left of the limit for this question.
   */
  async function addRecentFiles() {
    if (!parsed.type || left.reads < 1) return;
    const before = unreadable;
    try {
      status(`Checking your newest chats for other ${parsed.type} files…`);
      const next = (await source.recent()).filter((c) => !done.has(keyOf(c))).sort((a, b) => !!b.outputs - !!a.outputs).slice(0, Math.min(MAX_RECENT_FILES, left.reads));
      next.forEach((c) => { if (!found.has(keyOf(c))) add(c, 0); });
      await source.each(next.map((c) => found.get(keyOf(c))), open);
    } catch (e) {
      if (e.code === 'cancelled') throw e; // otherwise keep what was already found
    }
    unreadable = before; // these were only extra
  }

  /**
   * "My latest website": a newer chat whose title says only part of it may still be the one, so look inside before answering.
   * A chat from a few minutes ago may not be in the site's search yet, so this also goes through the newest chats.
   */
  async function readNewer() {
    if (parsed.order !== 'newest' || parsed.range || left.reads < 1) return;
    const good = results().filter((c) => c.strong && fits(c));
    const clear = good.filter((c) => c.clear);
    if (!good.length) return;
    const newest = Math.max(...(clear.length ? clear : good).map((c) => c.used ?? 0));
    status('Checking newer chats…');
    const extra = async (work) => {
      try {
        await work();
      } catch (e) {
        if (e.code === 'cancelled') throw e;
        if (FATAL.has(e.code)) left.reads = 0; // the site wants a break: keep what was found and ask for nothing more
      }
    };
    await extra(async () => (await source.newest()).slice(0, 30).forEach((c) => { if (matchedWords(c.title, words).length) add(c, 0); }));
    const next = [...found.values()].filter((c) => !done.has(keyOf(c)) && c.hints.length && c.used > newest)
      .sort((a, b) => b.used - a.used).slice(0, Math.min(MAX_SIMILAR, left.reads));
    if (next.length) await extra(() => source.each(next, open));
  }

  let uploads = null; // the files in your library, once they were asked for
  /** Uploads that may be the file you mean, best first. sure: the name fits, or it was uploaded in the chat that fits. */
  function fittingUploads() {
    const chats = results().filter((c) => c.strong && !c.unwanted);
    const list = (uploads || []).filter((f) => isType(f.name, parsed.type) && !isUnwanted(f.name, [], '')).map((f) => {
      const matched = matchedWords(nameWords(f.name), words);
      const own = !!f.chat && chats.some((c) => c.url?.endsWith(`/${f.chat}`));
      return { f, own, matched, n: matched.length + (own ? words.length : 0), named: matched.some((w) => !/^\d+$/.test(w)) };
    }).filter((x) => x.own || x.named).sort((a, b) => b.n - a.n);
    const top = list.filter((x) => x.n === list[0].n);
    return { top: top.slice(0, 4), sure: top.length === 1 && (top[0].own || isStrong(top[0].matched, words)), chat: chats[0] };
  }

  /** A file you uploaded in another chat can still be used in this one. It is then only in your library. True if it is there. */
  async function lookInLibrary() {
    if (uploads || !source.library || !parsed.type || !words.length || parsed.range || parsed.order) return false;
    uploads = [];
    let next;
    try {
      for (let n = 0; n < 3 && left.reads > 2 && (!n || next); n++) { // counts as reading a chat, so the site gets no more requests than before
        left.reads--;
        status('Looking through the files you uploaded…');
        const page = await source.library(next);
        uploads.push(...page.files);
        next = page.next;
        if (fittingUploads().sure) break;
      }
    } catch (e) {
      if (e.code === 'cancelled' || (FATAL.has(e.code) && !results().length)) throw e;
      if (FATAL.has(e.code)) left.reads = left.searches = 0; // the site wants a break: keep what was found
      log.push({ library: e.code || 'unexpected' });
      return false;
    }
    log.push({ library: uploads.length, fits: fittingUploads().top.length });
    return fittingUploads().sure;
  }

  /** Puts them with the best chat. If no chat fits, they are shown by themselves. */
  function addUploads() {
    const { top, sure, chat } = fittingUploads();
    if (!top.length || (!chat && !sure) || chat?.files.some((f) => isKind(f, parsed.type))) return;
    const files = top.map(({ f }) => ({ ...f, chat: f.chat || '', uploaded: true, mine: true, ...(sure ? {} : { maybe: true }) }));
    if (chat) { chat.files = [...files, ...chat.files]; return; }
    const { matched } = top[0];
    done.set('library', { title: 'Files I uploaded', url: 'https://chatgpt.com/library', order: -1, hints: [], exchanges: [files.map((f) => `You: [file: ${f.name}]`).join('\n')], files, gone: [],
      matched, together: matched, close: matched, inTitle: [], clear: true, strong: true });
  }

  const finish = async () => {
    await readNewer();
    if (!fittingUploads().sure) await addRecentFiles();
    stopIfUnreadable(1);
    addUploads();
    const original = results().some((c) => c.strong && !c.copy && !c.unwanted); // then the copies are only mentioned
    const shows = (c) => c && !(original && c.copy);
    return {
      note: deleted.size && !results().some((c) => c.strong) ? 'The search also found chats that would fit, but they were deleted, so I cannot open them.' : undefined,
      chats: results().filter((c) => shows(c) && (c.matched.length || (parsed.type && hasType(c)))),
      others: [...found.values()].filter((c) => c.url && !doubtful(c) && !shows(done.get(keyOf(c))) && isStrong(c.hints, words))
        .sort((a, b) => b.points - a.points || a.order - b.order).slice(0, 5).map((c) => ({ title: failed.has(keyOf(c)) ? `${c.title} (could not be read)` : c.title, url: c.url })),
    };
  };

  if (parsed.mode !== 'search') {
    const { range } = parsed;
    status(range ? `Looking for chats from “${range.label}”…` : fromStart ? 'Looking for your earliest chats…' : 'Opening your latest chats…');
    const { chats: all, note } = range ? await source.dated(range, status) : fromStart ? await source.oldest(status) : { chats: await source.recent() };
    if (range) {
      const inside = (t) => (t >= range.from && t < range.to ? t : undefined);
      const time = (c) => inside(c.used) ?? inside(c.made) ?? range.from; // chats that were only going on at that time go last
      all.sort((a, b) => (fromStart ? (a.made ?? a.used) - (b.made ?? b.used) : time(b) - time(a)));
    }
    // "My latest zip": always the newest chat, then ones where files were made, then the next newest.
    const forFile = parsed.type && parsed.mode === 'recent' && !range;
    // If any file of that kind will do, a title such as "Logo image" is worth a look before the newest chat.
    const newestDocument = forFile && (await lookAtDocuments()).sort((a, b) => (b.used || 0) - (a.used || 0))[0]?.id; // only that one: a file you sent may be newer than the rest
    const likely = (c) => c.outputs || c.id === newestDocument || (parsed.any && fileType(c.title || '') === parsed.type);
    const first = forFile ? [...new Set([...all.slice(0, parsed.any ? 0 : 1), ...all.slice(0, 30).filter(likely), ...all])] : all;
    const list = first.slice(0, Math.min(parsed.count || (forFile ? 5 : 3), left.reads)).sort((a, b) => all.indexOf(a) - all.indexOf(b));
    list.forEach((c) => add(c, 0));
    if (parsed.one) { // the next one only if this one cannot be read
      for (let n = 0; n < list.length && ![...done.values()].some(Boolean); n++) await read(1);
    } else await read(list.length);
    stopIfUnreadable(1);
    // Keep the order of the list.
    const opened = list.map((c) => done.get(keyOf(c))).filter(Boolean);
    const having = forFile ? opened.filter(hasType) : [];
    return {
      note,
      chats: having.length ? having : opened.slice(0, forFile ? parsed.count || 3 : undefined),
      others: [...list.filter((c) => c.url && !done.get(keyOf(c)) && (!parsed.one || done.has(keyOf(c)))).map(({ title, url }) => ({ title: `${title || 'untitled chat'} (could not be read)`, url })),
        ...(range ? all.slice(list.length, list.length + 5).map(({ title, url }) => ({ title: title || 'untitled chat', url })) : [])],
    };
  }

  if (parsed.range) {
    try {
      const { chats } = await source.dated(parsed.range, status);
      chats.slice(0, 50).forEach((c) => add(c, 0));
      log.push({ fromThatTime: chats.length });
    } catch (e) {
      if (FATAL.has(e.code)) throw e; // otherwise search without dates
    }
  }

  // Looking at the newest chats (readNewer) counts as a search, so the site gets no more requests than for other questions.
  if (parsed.order === 'newest' && !parsed.range && left.searches > 1) left.searches--;

  await addDocuments();
  // One small batch at a time, so most questions need only a search or two.
  for (let i = 0; i < phrases.length && left.searches > 0; i += left.batch) {
    await search(phrases.slice(i, i + left.batch));
    await read(parsed.order === 'oldest' ? left.reads : MAX_SIMILAR, true);
    if (clearOnes().length || await lookInLibrary()) return finish();
  }
  await read(3);
  if (strong()) return finish();

  await search(singles);
  await read(Math.min(2, left.reads - 2)); // two are kept for your newest chats: a new one may not be in the site's search yet
  if (strong() || !left.reads) return finish();

  status('Looking inside your recent chats…');
  try {
    const recent = (await source.recent()).slice(0, 30);
    log.push({ recentChats: recent.length });
    recent.forEach((c, i) => { if (!found.has(keyOf(c))) add(c, 0); found.get(keyOf(c)).recent = i < 5 && !parsed.type; }); // a file is more likely where files were made
  } catch (e) {
    if (FATAL.has(e.code)) throw e;
    lastError = e;
  }
  await read(2, false, true);
  if (!strong()) await read(4, false, false, true);
  if (!results().length && !responded) {
    throw lastError || Object.assign(new Error('The search did not respond. The site may have changed its layout.'), { code: 'layout' });
  }
  return finish();
}
