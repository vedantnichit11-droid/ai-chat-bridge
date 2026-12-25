// "Mr Octi, get my logo from Gemini and let Claude write the slogan": turns a message into what he has to do.
// The model (brain.js) labels each word, and this puts the labels together. Labels:
//   y: part of the AI you are in. a, b, ab: tasks of the first and second other AI, and of both. t: what to look for.
//   On the name of an AI: S look there, H it gets this chat, W it does a part, L it goes on if the limit runs out, R back to this one at the end.
import '../sites/names.js';
import { load, readAll } from './brain.js';
import { fileType } from './text.js';
import { writeLog, NAME } from './log.js';

const { sites, called } = globalThis.__acbNames;
const ALL = ['chatgpt', 'gemini', 'claude'];
const WORD = /[a-z0-9_+#]+(?:[.'’][a-z0-9_+#]+)*|->|→|\n|[^\sa-z0-9]/gi; // as in the training
// Words that say nothing by themselves
const EMPTY = /^(?:(?:a|an|the|this|that|these|those|it|its|them|all|of|my|your|our|me|you|i|we|chats?|conversations?|everything|whole|part|work|job|some|things?|something|stuff|here|there|now|please|pls|rest)\b[\s.,!?'’]*)*$/i;
// "What did I do in Gemini yesterday?" has nothing to look for, but a time.
const TIME = /\b(?:yesterday|today|(?:last|this|past)\s+(?:night|week|weekend|month|year)|(?:\d+|a|two|three|few)\s+(?:days?|weeks?|months?)\s+ago|(?:very\s+)?first|earliest|oldest)\b/i;
// "A summary of my latest [Gemini chat]": you named the chat, so the words before it are not to look for. A kind of file is: "the PDF from my last chat".
const THAT_CHAT = /^(.+?)\s+(?:from|of|in|on|about)\s+((?:my|the|our)\s+(?:very\s+)?(latest|last|newest|most recent|first|earliest|oldest))$/i;
const COMES_ALONG = /^(?:(?:the|this|that|all|of|my|your|our|whole|and|code|files?|answers?|texts?|results?|project|website|output)\b[\s.,!]*)*$/i;

/** The words as the model knows them. Names become <a>, <b> (in the order they come), <h> for the AI you are in, and <o> for Mr Octi. */
function wordsOf(text, here) {
  const words = [];
  const order = [];
  const put = (from, to) => { for (const m of text.slice(from, to).matchAll(WORD)) words.push({ w: m[0], from: from + m.index, to: from + m.index + m[0].length }); };
  const him = called(text);
  let at = 0;
  if (him) { put(0, him.from); words.push({ w: '<o>', ...him }); at = him.to; }
  for (const { site, from, to } of sites(text)) {
    if (from < at) continue;
    put(at, from);
    at = to;
    if (site !== here && !order.includes(site)) order.push(site);
    words.push({ w: site === here ? '<h>' : ['<a>', '<b>'][order.indexOf(site)], site, from, to });
  }
  put(at, text.length);
  return { words, order, him: !!him };
}

function ofThatChat(query) {
  const [, what, chat, order] = query.match(THAT_CHAT) || [];
  if (!what) return query;
  const kind = what.split(' ').at(-1);
  return fileType(kind) ? `the ${order} ${kind}` : chat;
}

/** What to look for, and where: [{ word, query }]. */
function searches(text, here, him, topics, places) {
  const found = topics.filter((t) => !EMPTY.test(t.text));
  if (!places.length) { // no AI was named, so look in both. Only if you asked him
    if (!him || !found.length) return [];
    places = ALL.filter((s) => s !== here).map((site) => ({ site }));
  }
  const names = [...new Set(places.map((p) => p.site))];
  // "The photo from Gemini and the text from Claude" are two different things. "The photo and the text from Gemini and Claude" are not.
  const row = [...found, ...places].sort((a, b) => a.i - b.i);
  const pairs = names.length > 1 && found.length === names.length && row.length === 2 * names.length && row.every((x, i) => !i || !!x.site !== !!row[i - 1].site);
  const query = (list) => ofThatChat(list.map((t, i) => `${!i ? '' : t.more ? ' ' : ' | '}${t.text.replace(/[\s|[\]]+/g, ' ').trim().slice(0, 100)}`).join('')) || text.match(TIME)?.[0] || 'latest';
  return names.map((word) => ({ word, query: query(pairs ? [found[places.findIndex((p) => p.site === word)]] : found) }));
}

/**
 * Reads a message to Mr Octi. "Get the logo from Gemini" while you are in Gemini means your other chats there. The model learned that the name
 * of the AI you are in is no place to search, so then it reads the message once more as if you were in another one.
 */
export function understand(model, text, here) {
  const { named, ...found } = reading(model, text, here);
  const names = new Set(sites(text).map((s) => s.site));
  const outside = ALL.find((s) => s !== here && !names.has(s));
  if (!names.has(here) || !outside || !called(text)) return found;
  const { named: places, ...other } = reading(model, text, outside);
  if (!places.includes(here)) return found;
  const own = other.steps.filter((s) => s.site === here).map((s) => s.task);
  return { ...other, steps: other.steps.filter((s) => s.site !== here), mine: [other.mine, ...own].filter(Boolean).join(' ') };
}

/**
 * { asks: what to search, anywhere: you did not say where, steps: who does what next, now: this chat goes over right away, mine: the part of the AI you are in,
 *   backup: who goes on if the limit runs out, sure: 0 to 1, named: the AIs you named as a place to search }
 */
function reading(model, text, here) {
  const { words, order, him } = wordsOf(text, here);
  const labels = readAll(model, words.map((x) => x.w));
  const places = []; // the names with a role
  const spans = []; // words next to each other with the same label
  let sure = 1;
  words.forEach(({ w, site, from, to }, i) => {
    const [label, p] = labels[i];
    const back = label === 'R' && (site === here || /^(?:you|u)$/i.test(w));
    if (back || (site && site !== here && /^[WHSL]$/.test(label))) {
      places.push({ site: back ? here : site, role: label, i });
      sure = Math.min(sure, p);
    }
    if (!/^(?:y|a|b|ab|t)$/.test(label)) return;
    const open = spans.at(-1);
    // It can miss a word or two in the middle of what to look for.
    const gap = words.slice((open?.end ?? 0) + 1, i);
    const goesOn = open?.label === label && (!gap.length || (label === 't' && gap.length < 3 && !gap.some((x) => x.site || /^(?:and|or|[^a-z0-9])$/i.test(x.w))));
    if (goesOn) { Object.assign(open, { end: i, to }); return; }
    // more: "the PDF from my Claude chat about biology" is one thing, "the PDF from Claude and the logo" are two.
    spans.push({ label, i, end: i, from, to, more: !gap.some((x) => /^(?:and|or|also|[,;.!?\n])$/i.test(x.w)) });
  });
  for (const s of spans) s.text = text.slice(s.from, s.to);
  const part = (...names) => spans.filter((s) => names.includes(s.label)).map((s) => s.text).join(' ').replace(/\s+/g, ' ').slice(0, 300);
  const over = places.some((p) => p.role === 'H');
  const mine = part('y');
  const steps = [];
  for (const { site, role } of places) {
    if (role === 'R') steps.push({ site, last: true });
    if (!/^[WH]$/.test(role) || steps.some((s) => s.site === site && !s.last)) continue;
    const task = part(order.indexOf(site) ? 'b' : 'a', 'ab');
    steps.push({ site, task: EMPTY.test(task) || (over && COMES_ALONG.test(task)) ? '' : task });
  }
  if (steps.every((s) => s.last)) steps.length = 0;
  const look = places.filter((p) => p.role === 'S');
  const asks = searches(text, here, him, spans.filter((s) => s.label === 't'), look);
  return {
    asks, anywhere: asks.length > 0 && !look.length, steps, now: over && !mine, mine,
    backup: [...new Set(places.filter((p) => p.role === 'L').map((p) => p.site))], sure, named: look.map((p) => p.site),
  };
}

let brain; // loaded when it is needed for the first time
function theBrain() {
  brain ??= fetch(chrome.runtime.getURL('lib/model.bin')).then((r) => r.arrayBuffer()).then(load);
  brain.catch(() => { brain = undefined; });
  return brain;
}
/** What was understood, for your own log. */
function inWords(found) {
  if (!found) return ['Not clear, or meant for the AI itself'];
  const { asks, steps, now, mine, backup } = found;
  const out = [...asks.map((a) => `Search ${NAME[a.word]} for “${a.query}”`), ...(mine ? [`First, here: “${mine}”`] : []),
    ...steps.map((s) => `${now ? 'Right away' : 'Then'}: ${NAME[s.site]}${s.task ? ` does “${s.task}”` : ' takes over'}`), ...(backup.length ? [`If a limit comes: ${backup.map((b) => NAME[b] || b).join(', ')}`] : [])];
  return out.length ? out : ['Not clear, or meant for the AI itself'];
}

/** Answers the pages (sites/octi.js). If the model does not work, the answer is null and the message goes to the AI as usual. */
export function listen() {
  chrome.runtime.onMessage.addListener((msg, sender, respond) => {
    if (msg.type !== 'understand' || !ALL.includes(msg.here)) return false;
    theBrain().then((model) => understand(model, String(msg.text), msg.here)).then((found) => {
      if (msg.named) writeLog(sender?.tab, { kind: 'octi', said: msg.text, lines: inWords(found) }); // only what you said to Mr Octi, never your other messages
      respond(found);
    }).catch(() => respond(null));
    return true;
  });
}
