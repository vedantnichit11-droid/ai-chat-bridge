// Decides what to search for, which chats to open, and which ones answer the question best.
//
// Fast first, thorough if needed: it stops once a chat clearly matches and no similar chat is
// waiting to be checked. If nothing matches it tries more searches, then your recent chats.
import { matchedWords, isStrong, isClear, excerpt, isType, fileType } from './text.js';
import { timeFit } from './dates.js';

const FATAL = new Set(['cancelled', 'login', 'no_account', 'rate_limit', 'blocked']);
// Messages this extension wrote itself. They would only repeat old results.
const OWN = /^\s*(Results from my (Gemini|ChatGPT|Claude)( and (Gemini|ChatGPT|Claude))? chats for|\[\[\s*(gemini|chatgpt|claude)\s*[:：])/i;
const COMMAND = /^\s*\[\[\s*(gemini|chatgpt|claude)\s*[:：]/i;
const MAX_RECENT_FILES = 4; // newest chats to check for other files of the kind you asked for
const MAX_SIMILAR = 3; // how many near-identical chats to compare before answering

/** Groups messages into exchanges: what you asked and the replies to it. Leaves out this extension's own searches. */
export const toExchanges = (turns, latest = false) => (latest ? withoutPastes(turns) : toGroups(turns)).map(toText);

/** For "latest" and "earliest", a chat that used this extension still counts. Only the search codes and pasted old chats are left out. */
function withoutPastes(turns) {
  return group(turns.filter((t) => !COMMAND.test(t.text))
    .map((t) => (OWN.test(t.text) ? { ...t, text: '(old chats were added here by the search extension)' } : t)));
}

const toText = (group) => group.map((t) => `${t.role}: ${t.text}`).join('\n\n');

const toGroups = (turns) => group(turns).filter((g) => !g.some((t) => OWN.test(t.text)));

function group(turns) {
  const groups = [];
  for (const turn of turns) {
    if (turn.role === 'You' || !groups.length) groups.push([]);
    groups.at(-1).push(turn);
  }
  return groups;
}

/** How well a file's own name fits the request. "zip" fits every .zip file. */
const nameScore = (file, words) => matchedWords(file.name, words).length + (words.includes(file.name.toLowerCase().match(/\.(\w+)$/)?.[1]) ? 10 : 0);

/** Files in a chat: ones whose name or type you asked for, then ones from the exchanges that match best, then the newest. */
export function filesIn(turns, words, latest = false) {
  return (latest ? withoutPastes(turns) : toGroups(turns)).flatMap((g, i) => {
    const files = g.flatMap((t) => t.files || []);
    const score = files.length ? matchedWords(toText(g), words).length : 0;
    return files.map((file) => ({ file, score, i, name: nameScore(file, words) }));
  }).sort((a, b) => b.name - a.name || b.score - a.score || b.i - a.i).map((f) => f.file);
}

/**
 * The most useful parts of a chat in at most `size` characters: the best matching exchange,
 * other good ones, then what came right after, since follow-ups often do not repeat the topic.
 */
export function passages(exchanges, words, size, fromStart = false) {
  const all = exchanges.join('\n\n');
  if (all.length <= size) return all;
  if (!words.length) return fromStart ? `${all.slice(0, size - 1)}…` : `…${all.slice(1 - size)}`; // your latest work is at the end
  const scored = exchanges.map((text, i) => ({ i, text, score: matchedWords(text, words).length }));
  const ranked = [...scored].sort((a, b) => b.score - a.score || b.i - a.i);
  const best = ranked[0];
  const order = [...new Set([...ranked.filter((e) => e.score && e.score >= best.score * 0.75).slice(0, 3),
    ...scored.slice(best.i + 1), ...ranked.filter((e) => e.score)])];
  const chosen = [];
  let room = size;
  for (const e of order) {
    if (room < 200) break;
    // Leave some space for other parts instead of filling it all with one long answer.
    const share = e === best && order.length > 1 ? Math.floor(size * 0.65) : room;
    const text = excerpt(e.text, words, Math.min(share, room) - 10);
    chosen.push({ i: e.i, text });
    room -= text.length + 10;
  }
  return chosen.sort((a, b) => a.i - b.i)
    .map((e, n) => (n && e.i !== chosen[n - 1].i + 1 ? `[…]\n\n${e.text}` : e.text)).join('\n\n');
}

/**
 * source: { recent(), oldest(status), dated(range, status), search(query, worker), read(chat, enough, worker), each(items, fn) }
 * oldest() and dated() return { chats, note }: the note says what could not be checked.
 * source.limits: { batch, searches, reads } keeps the number of requests per question small.
 * search() returns a list of { id, title, url, snippet }, or null if the site did not respond.
 * Chats may have `made` and `used`: when they were started and last used, in milliseconds.
 * Returns { chats, others, note }: chats that were read, best first, and other likely ones that were not.
 */
export async function findChats(parsed, source, { status, log, limits = {} }) {
  const { words, phrases, singles } = parsed;
  const found = new Map();
  const done = new Map();
  const left = { ...source.limits, ...limits };
  const keyOf = (c) => c.id || c.title;
  let responded = false;
  let lastError = null;
  const fromStart = parsed.mode === 'oldest' || parsed.order === 'oldest'; // the start of each chat matters
  let unreadable = 0; // chats that opened but showed no messages

  const add = (chat, points) => {
    const key = keyOf(chat);
    const old = found.get(key);
    const entry = old || { ...chat, points: 0, order: found.size };
    if ((chat.snippet || '').length > (entry.snippet || '').length) entry.snippet = chat.snippet;
    entry.points += points;
    entry.made ??= chat.made;
    entry.used ??= chat.used;
    entry.hints = matchedWords(`${entry.title}\n${entry.snippet || ''}`, words);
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
      if (!hits) return;
      responded = true;
      // A search that matches only a few chats says more than one that matches many.
      hits.forEach((c) => add(c, 1 + 3 / hits.length));
    });
  }

  const results = () => {
    const weight = weights();
    for (const c of done.values()) {
      // Words found together in one exchange count most. A long chat can contain every word by accident.
      if (c) c.score = sum(c.together, weight) + 0.35 * sum(c.matched, weight) + 0.5 * sum(c.inTitle, weight);
    }
    return [...done.values()].filter(Boolean).sort((a, b) => b.score - a.score || a.order - b.order);
  };
  // If you asked for a ZIP, a chat without one is not the answer yet, so keep looking.
  const hasType = (c) => !parsed.type || c.files.some((f) => isType(f.name, parsed.type));
  const fits = (c) => hasType(c) && !c.unwanted && timeFit(c, parsed.range) === 2;
  const clearOnes = () => results().filter((c) => c.clear && fits(c));
  const strong = () => results().some((c) => c.strong && fits(c));
  // If you named a time, chats from then go first.
  const promise = (c, weight) => 2 * sum(c.hints, weight) + c.points + (parsed.range ? 3 * timeFit(c, parsed.range) : 0);

  /** You said "but not the react one" or "not the one with the zip". Looks at the title, the files and how the chat began. */
  function isUnwanted(title, files, start) {
    const { exclude = [] } = parsed;
    if (!exclude.length) return false;
    const type = fileType(exclude.join(' '));
    if (type) return files.some((f) => isType(f.name, type));
    return matchedWords(`${title}\n${files.map((f) => f.name).join('\n')}\n${start}`, exclude).length === exclude.length;
  }

  /** Stop when a chat clearly matches, unless this one looks just as promising. */
  function settled(chat, weight) {
    if (parsed.order) return false; // the first or last one is only known after comparing them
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

  /** Opens the best unread chats. With `likely`, only those that already look right from the list. */
  async function read(limit, likely = false) {
    stopIfUnreadable();
    const weight = weights();
    const next = [...found.values()]
      .filter((c) => !done.has(keyOf(c)) && (!likely || isStrong(c.hints, words)))
      .sort((a, b) => promise(b, weight) - promise(a, weight) || a.order - b.order)
      .slice(0, Math.min(limit, left.reads));
    if (!next.length) return;
    status(`Checking ${next.length} chat${next.length > 1 ? 's' : ''}…`);
    await source.each(next, async (chat, worker) => {
      stopIfUnreadable(); // do not keep opening chats that cannot be read
      if (words.length && settled(chat, weight)) return;
      await open(chat, worker);
    });
  }

  /** Reads one chat and notes how well it fits. */
  async function open(chat, worker) {
      left.reads--;
      done.set(keyOf(chat), null);
      const together = (exchanges) => exchanges.map((e) => matchedWords(`${chat.title}\n${e}`, words))
        .reduce((a, b) => (b.length > a.length ? b : a), []);
      const enough = (turns) => !fromStart && (!words.length || isClear(together(toExchanges(turns)), words));
      let page;
      try {
        page = await source.read(chat, enough, worker);
      } catch (e) {
        if (FATAL.has(e.code)) throw e;
        lastError = e;
        unreadable++;
        log.push({ readFailed: e.code || 'unexpected' }); // one unreadable chat should not end the search
        return;
      }
      if (!page.turns.length) { unreadable++; log.push({ readFailed: 'no messages' }); }
      const latest = parsed.mode !== 'search';
      const exchanges = toExchanges(page.turns, latest);
      if (!exchanges.length) return;
      const matched = matchedWords(`${chat.title}\n${exchanges.join('\n')}`, words);
      const near = together(exchanges);
      const files = [...filesIn(page.turns, words, latest),
        ...[...(page.files || [])].sort((a, b) => nameScore(b, words) - nameScore(a, words))];
      done.set(keyOf(chat), {
        title: chat.title || page.turns.find((t) => t.role === 'You' && !OWN.test(t.text))?.text.split('\n')[0].slice(0, 80) || '(untitled)',
        url: page.url,
        order: chat.order,
        made: page.made ?? chat.made,
        used: page.used ?? chat.used,
        hints: chat.hints,
        exchanges,
        files,
        unwanted: isUnwanted(chat.title, files, exchanges[0]),
        gone: page.gone || [],
        matched,
        together: near,
        inTitle: matchedWords(chat.title, words),
        clear: isClear(near, words),
        strong: isStrong(matched, words),
      });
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
      const next = (await source.recent()).filter((c) => !done.has(keyOf(c))).slice(0, Math.min(MAX_RECENT_FILES, left.reads));
      next.forEach((c) => { if (!found.has(keyOf(c))) add(c, 0); });
      await source.each(next.map((c) => found.get(keyOf(c))), open);
    } catch (e) {
      if (e.code === 'cancelled') throw e; // otherwise keep what was already found
    }
    unreadable = before; // these were only extra
  }

  const finish = async () => (await addRecentFiles(), stopIfUnreadable(1), {
    chats: results().filter((c) => c.matched.length || (parsed.type && hasType(c))),
    others: [...found.values()].filter((c) => c.url && !done.get(keyOf(c)) && isStrong(c.hints, words))
      .sort((a, b) => b.points - a.points || a.order - b.order).slice(0, 5).map(({ title, url }) => ({ title, url })),
  });

  if (parsed.mode !== 'search') {
    const { range } = parsed;
    status(range ? `Looking for chats from “${range.label}”…` : fromStart ? 'Looking for your earliest chats…' : 'Opening your latest chats…');
    const { chats: all, note } = range ? await source.dated(range, status) : fromStart ? await source.oldest(status) : { chats: await source.recent() };
    if (range) {
      const inside = (t) => (t >= range.from && t < range.to ? t : undefined);
      const time = (c) => inside(c.used) ?? inside(c.made) ?? range.from; // chats that were only going on at that time go last
      all.sort((a, b) => (fromStart ? (a.made ?? a.used) - (b.made ?? b.used) : time(b) - time(a)));
    }
    const list = all.slice(0, Math.min(parsed.count || 3, left.reads));
    list.forEach((c) => add(c, 0));
    await read(list.length);
    stopIfUnreadable(1);
    // Keep the order of the list.
    return {
      note,
      chats: list.map((c) => done.get(keyOf(c))).filter(Boolean),
      others: [...list.filter((c) => c.url && !done.get(keyOf(c))).map(({ title, url }) => ({ title: `${title || 'untitled chat'} (could not be read)`, url })),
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

  // One small batch at a time, so most questions need only a search or two.
  for (let i = 0; i < phrases.length && left.searches > 0; i += left.batch) {
    await search(phrases.slice(i, i + left.batch));
    await read(parsed.order === 'oldest' ? left.reads : MAX_SIMILAR, true);
    if (clearOnes().length) return finish();
  }
  await read(3);
  if (strong()) return finish();

  await search(singles);
  await read(2);
  if (strong() || !left.reads) return finish();

  status('Looking inside your recent chats…');
  try {
    const recent = (await source.recent()).slice(0, 30);
    log.push({ recentChats: recent.length });
    recent.forEach((c) => { if (!found.has(keyOf(c))) add(c, 0); });
  } catch (e) {
    if (FATAL.has(e.code)) throw e;
    lastError = e;
  }
  await read(6);
  if (!results().length && !responded) {
    throw lastError || Object.assign(new Error('The search did not respond. The site may have changed its layout.'), { code: 'layout' });
  }
  return finish();
}
