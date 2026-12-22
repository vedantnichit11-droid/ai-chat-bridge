// Decides what to search for, which chats to open, and which ones answer the question best.
//
// Fast first, thorough if needed: it stops once a chat clearly matches and no similar chat is
// waiting to be checked. If nothing matches it tries more searches, then your recent chats.
import { matchedWords, isStrong, isClear, excerpt } from './text.js';

const FATAL = new Set(['cancelled', 'login', 'no_account', 'rate_limit', 'blocked']);
// Messages this extension wrote itself. They would only repeat old results.
const OWN = /^\s*(Results from my (Gemini|ChatGPT) chats for|\[\[\s*(gemini|chatgpt)\s*:)/i;
const COMMAND = /^\s*\[\[\s*(gemini|chatgpt)\s*:/i;
const MAX_SIMILAR = 3; // how many near-identical chats to compare before answering

/** Groups messages into exchanges: what you asked and the replies to it. Leaves out this extension's own searches. */
export const toExchanges = (turns, latest = false) => (latest ? withoutPastes(turns) : toGroups(turns)).map(toText);

/** For "latest", a chat that used this extension still counts. Only the search codes and pasted old chats are left out. */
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

/** Files in a chat: ones from the exchanges that match best come first, then the newest. */
export function filesIn(turns, words, latest = false) {
  return (latest ? withoutPastes(turns) : toGroups(turns)).flatMap((g, i) => {
    const files = g.flatMap((t) => t.files || []);
    const score = files.length ? matchedWords(toText(g), words).length : 0;
    return files.map((file) => ({ file, score, i }));
  }).sort((a, b) => b.score - a.score || b.i - a.i).map((f) => f.file);
}

/**
 * The most useful parts of a chat in at most `size` characters: the best matching exchange,
 * other good ones, then what came right after, since follow-ups often do not repeat the topic.
 */
export function passages(exchanges, words, size) {
  const all = exchanges.join('\n\n');
  if (all.length <= size) return all;
  if (!words.length) return all.slice(-size); // your latest work is at the end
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
 * source: { recent(), search(query, worker), read(chat, enough, worker), each(items, fn) }
 * source.limits: { batch, searches, reads } keeps the number of requests per question small.
 * search() returns a list of { id, title, url, snippet }, or null if the site did not respond.
 * Returns { chats, others }: chats that were read, best first, and other likely ones that were not.
 */
export async function findChats(parsed, source, { status, log, limits = {} }) {
  const { words, phrases, singles } = parsed;
  const found = new Map();
  const done = new Map();
  const left = { ...source.limits, ...limits };
  const keyOf = (c) => c.id || c.title;
  let responded = false;
  let lastError = null;
  let unreadable = 0; // chats that opened but showed no messages

  const add = (chat, points) => {
    const key = keyOf(chat);
    const old = found.get(key);
    const entry = old || { ...chat, points: 0, order: found.size };
    if ((chat.snippet || '').length > (entry.snippet || '').length) entry.snippet = chat.snippet;
    entry.points += points;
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
  const clearOnes = () => results().filter((c) => c.clear);
  const strong = () => results().some((c) => c.strong);
  const promise = (c, weight) => 2 * sum(c.hints, weight) + c.points;

  /** Stop when a chat clearly matches, unless this one looks just as promising. */
  function settled(chat, weight) {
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
      left.reads--;
      done.set(keyOf(chat), null);
      const together = (exchanges) => exchanges.map((e) => matchedWords(`${chat.title}\n${e}`, words))
        .reduce((a, b) => (b.length > a.length ? b : a), []);
      const enough = (turns) => !words.length || isClear(together(toExchanges(turns)), words);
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
      const latest = parsed.mode === 'recent';
      const exchanges = toExchanges(page.turns, latest);
      if (!exchanges.length) return;
      const matched = matchedWords(`${chat.title}\n${exchanges.join('\n')}`, words);
      const near = together(exchanges);
      done.set(keyOf(chat), {
        title: chat.title || page.turns.find((t) => t.role === 'You' && !OWN.test(t.text))?.text.split('\n')[0].slice(0, 80) || '(untitled)',
        url: page.url,
        order: chat.order,
        hints: chat.hints,
        exchanges,
        files: [...filesIn(page.turns, words, latest),
          ...[...(page.files || [])].sort((a, b) => matchedWords(b.name, words).length - matchedWords(a.name, words).length)],
        matched,
        together: near,
        inTitle: matchedWords(chat.title, words),
        clear: isClear(near, words),
        strong: isStrong(matched, words),
      });
    });
  }

  const finish = () => (stopIfUnreadable(1), {
    chats: results().filter((c) => c.matched.length),
    others: [...found.values()].filter((c) => c.url && !done.get(keyOf(c)) && isStrong(c.hints, words))
      .sort((a, b) => b.points - a.points || a.order - b.order).slice(0, 5).map(({ title, url }) => ({ title, url })),
  });

  if (parsed.mode === 'recent') {
    status('Opening your latest chats…');
    const list = (await source.recent()).slice(0, 3);
    list.forEach((c) => add(c, 0));
    await read(3);
    stopIfUnreadable(1);
    // Keep the site's order, newest first.
    return {
      chats: list.map((c) => done.get(keyOf(c))).filter(Boolean),
      others: list.filter((c) => c.url && !done.get(keyOf(c))).map(({ title, url }) => ({ title: `${title || 'untitled chat'} (could not be read)`, url })),
    };
  }

  // One small batch at a time, so most questions need only a search or two.
  for (let i = 0; i < phrases.length && left.searches > 0; i += left.batch) {
    await search(phrases.slice(i, i + left.batch));
    await read(MAX_SIMILAR, true);
    if (clearOnes().length) return finish();
  }
  await read(3);
  if (strong()) return finish();

  await search(singles);
  await read(2);
  if (strong() || !left.reads) return finish();

  status('Looking inside your recent chats…');
  try {
    (await source.recent()).slice(0, 30).forEach((c) => { if (!found.has(keyOf(c))) add(c, 0); });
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
