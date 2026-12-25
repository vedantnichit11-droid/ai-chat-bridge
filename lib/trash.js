// Trash management: leaves out what does not belong to your question.
//
// Two ideas that work in other search tools: stop where the scores suddenly drop instead of always showing three chats (Weaviate's
// "autocut"), and drop the parts of a text that do not fit the question (the "Provence" models do that). Here it is done by comparing
// words, so there is no list of topics to maintain. Nothing gets lost: chats that are left out are named, and a shortened one can be
// attached in full.
import { matchedWords } from './text.js';

const SMALL = new Set(`a an the i me my mine you your we us our he she him her his they them their it its is are am was were be been do does did done has have had
can could will would should shall may might must to of in on at by for from with without about into over under and or but not no yes if then than so as that this these those
there here what which who whom when where why how all any some each every more most much many few less very too also just only even still again now ok okay please pls thanks thank
hi hello get got give make made want need know tell show let like good great well new one two use used using go going see say says said`.split(/\s+/));
/** Words that point back to what was said before: "make it shorter", "another one", "still the same". */
const BACK = /\b(it|its|this|that|these|those|them|they|he|she|same|again|another|others?|more|less|else|instead|continue|next|previous|above|back|shorter|longer|better)\b/i;
const ALIKE = 0.15; // an exchange belongs to the topic if this share of its words was also used there. In real chats 81% of the next messages have that, and 14% of those about something else
const DROP = 0.62; // a chat this much worse than the best one is left out
const WORTH = 400; // characters: less than this is not worth a gap in the text

/** Stands where old chats were pasted (lib/find.js). The answer to them belongs to the question before. */
export const PASTED = '(old chats were added here by the search extension)';
export const wordsOf = (text) => (text.toLowerCase().match(/[\p{L}\p{N}][\p{L}\p{M}\p{N}]+/gu) || []).filter((w) => w.length > 2 && !SMALL.has(w)).map((w) => (w.length > 4 ? w.replace(/(?<!s)s$/, '') : w));
/** What you wrote in an exchange, without the answer. */
const yours = (exchange) => (/^You: /.test(exchange) ? exchange.slice(5).split(/\n\n(?:ChatGPT|Gemini|Claude): /)[0] : '');

/** Compares texts by their words: which share of the words in text i is in `topic`. A word that is in every text says little about any of them. */
export function compare(texts) {
  const uses = texts.map((e) => { const n = new Map(); for (const w of wordsOf(e)) n.set(w, Math.min(3, (n.get(w) || 0) + 1)); return n; });
  const count = new Map();
  for (const u of uses) for (const w of u.keys()) count.set(w, (count.get(w) || 0) + 1);
  const weight = (w) => Math.log(1 + texts.length / (count.get(w) || 1));
  const share = (i, topic) => {
    let all = 0; let same = 0;
    for (const [w, n] of uses[i]) { all += n * weight(w); if (topic.has(w)) same += n * weight(w); }
    return all ? same / all : 0;
  };
  return { uses, alike: (i, topic) => share(i, topic) >= ALIKE };
}

/** How well an exchange fits: the words of the question that are in it. Your own words count more than an answer that names something in passing. */
const fit = (exchange, words) => matchedWords(exchange, words).length + 0.6 * matchedWords(yours(exchange), words).length;

/**
 * Which exchanges of a chat belong to the question: a Set of their numbers, or null if all of them do (or it is not clear).
 * Kept are the ones that fit, and others about the same thing. Follow-ups such as "make it shorter" stay with the one before them.
 */
export function belonging(exchanges, words, title = '') {
  if (exchanges.length < 2 || !words.length) return null;
  const scores = exchanges.map((e) => fit(e, words));
  const best = Math.max(...scores);
  if (!best) return null; // only the title fits
  const { uses, alike } = compare(exchanges);
  const keep = new Set(scores.flatMap((s, i) => (s >= best * 0.6 ? [i] : [])));
  const topic = new Set([...wordsOf(title), ...[...keep].flatMap((i) => [...uses[i].keys()])]);
  /** It says too little by itself: it is about whatever came before. */
  const followsUp = (i) => { const own = yours(exchanges[i]); if (i && own.startsWith(PASTED)) return true; const n = new Set(wordsOf(own)).size; return i > 0 && (n < 2 || (n < 4 && BACK.test(own))); };
  for (const i of [...keep]) for (let k = i; k > 0 && followsUp(k); k--) keep.add(k - 1); // what "it" is
  exchanges.forEach((_, i) => {
    if (keep.has(i)) return;
    if (followsUp(i) ? keep.has(i - 1) : alike(i, topic)) keep.add(i);
  });
  return keep.size < exchanges.length ? keep : null;
}

/** Is so much left out that it is worth a gap in the text? */
export const worthCutting = (exchanges, keep) => !!keep && exchanges.reduce((n, e, i) => n + (keep.has(i) ? 0 : e.length), 0) >= WORTH;

/** How much a whole chat is about the question, from 0 to 2: is it in the title, in your messages, or only somewhere in an answer? */
export function about(chat, words) {
  if (!words.length) return 0;
  const best = Math.max(0, ...chat.exchanges.map((e) => fit(e, words) / 1.6));
  return (best + matchedWords(chat.title, words).length) / words.length;
}

/** The chats that are worth showing, in the same order: it stops where they suddenly fit much worse. */
export function worthShowing(chats, words) {
  const scores = chats.map((c) => about(c, words));
  const best = Math.max(...scores);
  return best ? chats.filter((_, i) => scores[i] >= best * DROP) : chats;
}
