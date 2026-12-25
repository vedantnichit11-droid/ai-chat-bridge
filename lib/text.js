// Pure text helpers. No browser APIs, so they can be tested in Node.
import { takeDates } from './dates.js';

const FILLER = new Set(`a an the my me i im am is are was were be do did does can could would you please
find search look looking show get give tell open fetch for about of on in at to from with and or that this
it its what whats which where when who how we our chat chats conversation conversations message messages
gemini chatgpt claude talked discussed said had have has info information thing things
made make making directly want wanted know remember wrote asked ask something stuff like just also then so
there if by as up some any one once time times`.split(/\s+/));
const RECENT = /\b(latest|recent|recently|newest|last|currently)\b/i;
const RECENT_FILLER = new Set(['latest', 'recent', 'recently', 'newest', 'last', 'currently',
  'working', 'worked', 'work', 'doing', 'project', 'ever', 'very', 'used', 'using', 'use', 'started', 'start',
  'code', 'update', 'updates', 'status', 'progress', 'stopped', 'continue', 'question', 'questions', 'answer', 'answers', 'reply', 'response']);
const OLDEST = /\b(earliest|oldest)\b/i;
// "My first chat" is about time, but "first aid" and "first world war" are topics.
const FIRST = /\b(my|very) first\b(?! (aid|world|class|person|name|grade|year|day)\b)|\bfirst (ever )?(chat|conversation|message|time|thing|question)s?\b/i;
// "latest 5" or "5 oldest". A number after other words ("iphone 15") is part of the topic.
const NUMBERS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
const ORDER_WORD = 'latest|last|newest|recent|most recent|earliest|oldest|first';
const NUMBER = `\\d{1,2}|${Object.keys(NUMBERS).join('|')}`;
const COUNTS = [
  new RegExp(`\\b(?<word>${ORDER_WORD}) (?<n>${NUMBER})(?= (?:gemini |chatgpt |claude )?(?:chats?|conversations?|ones|things|topics|messages)\\b)`, 'i'),
  new RegExp(`^(?<word>latest|newest|earliest|oldest) (?<n>${NUMBER})\\b`, 'i'),
  new RegExp(`^(?<word>${ORDER_WORD}) (?<n>${NUMBER})$`, 'i'), // "first 90 days" and "last 3 body problem" are topics
  new RegExp(`(?<=^|\\b(?:my|the|me) )(?<n>${NUMBER}) (?<word>${ORDER_WORD})\\b`, 'i'),
];
const MAX_COUNT = 5;

/** Takes the number of chats you asked for out of the request. Returns { text, count }. */
function takeCount(text) {
  for (const pattern of COUNTS) {
    const { word, n } = text.match(pattern)?.groups || {};
    if (!word) continue;
    const count = Math.min(NUMBERS[n.toLowerCase()] ?? Number(n), MAX_COUNT);
    return { text: text.replace(pattern, word), count: count || undefined };
  }
  return { text };
}

// "portfolio but not the one with the zip". Only clear wording: "code not working" is a topic.
const NOT = /(?<![\s,])[\s,]*\b(?:but not|and not|except(?: for)?|excluding|not (?=(?:the|my|about) ))\s*([^,.;!?]+?)(?=\s+(?:and|then)\b|[,.;!?]|$)/i;

/** Takes out what you do not want. Returns { text, exclude }. */
function takeNot(text) {
  const m = text.match(NOT);
  const exclude = m ? tokens(m[1]).filter((w) => !isFiller(w)) : [];
  const rest = m ? text.replace(NOT, ' ').replace(/\s+/g, ' ').trim() : text;
  return exclude.length && tokens(rest).some((w) => !isFiller(w)) ? { text: rest, exclude } : { text, exclude: [] };
}

// "The last question of the ACM assignment" is a place in that chat. It does not mean your newest chat.
const PLACE = /\b(last|latest|final|newest|most recent|first)\s+(?:(?:\d{1,2}|one|two|three|few|couple of)\s+)?((?:(?!(?:of|in|from|about|on|with|and|the|my|chats?|conversations?|nights?|weeks?|months?|years?|days?|time|aid|world|class|person)\b)[\w-]+\s+){0,3}?)(?:questions?|problems?|answers?|messages?|repl(?:y|ies)|responses?|exercises?|parts?|steps?|tasks?|sums?|solutions?)\b/i;

// "Question 5 of the assignment", "q5", "the 5th question", "the second question".
const ORDINALS = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth'];
const NUMBERED = new RegExp(`\\b(?:question|problem|exercise|q)\\s*(?:no\\.?|number|#)?\\s*(\\d{1,3})\\b|\\b(?:(\\d{1,3})(?:st|nd|rd|th)|(${ORDINALS.slice(1).join('|')}))\\s+(?:question|problem|exercise)\\b`, 'i');

/** Takes such a place out of a request. Returns { text, place: 'last', 'first', a number such as '5', or '' }. If nothing else is left, the text stays as it was. */
function takePlace(text) {
  const n = text.match(NUMBERED);
  const m = n || text.match(PLACE);
  if (!m) return { text, place: '' };
  const rest = text.replace(m[0], ` ${(!n && m[2]) || ''} `).replace(/\s+/g, ' ').trim();
  return { text: tokens(rest).some((w) => !isFiller(w) && !RECENT_FILLER.has(w)) ? rest : text, place: n ? String(Number(n[1] || n[2]) || ORDINALS.indexOf(n[3].toLowerCase()) + 1) : /^first$/i.test(m[1]) ? 'first' : 'last' };
}

/** The same for your own message. "Answer my last question" alone is about the chat you are in. */
export function placeIn(message = '') {
  const kind = NUMBERED.test(message) ? NUMBERED : PLACE;
  const at = message.search(kind);
  if (at < 0 || !/\b(from|in|of|on|about|asked)\b/i.test(message.slice(at))) return '';
  // "Answer my last question using the notes from Gemini": the question is in the chat you are in.
  if (/\b(answer|solve)\s+(my\s+|this\s+|the\s+)?$/i.test(message.slice(0, at)) && !/^\s*(from|in|of|on|about)\b/i.test(message.slice(at).replace(kind, ''))) return '';
  return takePlace(message).place;
}

// "What Vedant likes": the chat may say that he loves something, or that it is his favorite.
const TASTE = /^(likes|loves|enjoys|prefers|favou?rites?|hobby|hobbies)$/;
const SAID = /^(likes|liked|loves?|loved|enjoys?|enjoyed|prefers?|preferred|adores?|adored|favou?rites?|hobby|hobbies|obsessed)$/;
const DOES_LIKE = /\b(?:does|do|did)\s+((?:(?!(?:look|sound|feel|seem|work|taste|smell)\b)[\p{L}\p{N}'’-]+\s+){1,3}?)(?:like|love|enjoy|prefer)\b/iu;
export const isTaste = (word) => TASTE.test(word);

/** True if your message asks what someone likes. The assistant may search for only the name. */
export function asksTaste(message = '') {
  return DOES_LIKE.test(message) || /\b(what|which|whats|who|things?|stuff)\b(\W+[\p{L}\p{N}]+){1,4}?\W+(likes|loves|enjoys|prefers)\b/iu.test(message)
    || /\b(what|whats|who|which)\b(\W+[\p{L}\p{N}]+){1,4}?\W+(favou?rites?|hobby|hobbies)\b/iu.test(message);
}

/** The same request, but it also looks for what someone likes. */
export function withTaste(parsed) {
  const names = parsed.words.filter((w) => !isTaste(w));
  if (parsed.mode !== 'search' || !names.length || names.length > 3) return parsed;
  const words = names.length < parsed.words.length ? parsed.words : [...names, 'likes'];
  const name = names.join(' ');
  return { ...parsed, words, phrases: [...new Set([...parsed.phrases, `${name} loves`, `${name} likes`])].slice(0, 3), singles: names.filter((w) => w !== name) };
}

/**
 * Turns a request into { mode: 'search' | 'recent' | 'oldest' | 'empty', query, words, phrases, singles }.
 * order: 'newest' or 'oldest', if you asked for that chat about a topic. count: how many chats you asked for.
 * range: the time you named, see dates.js. exclude: words the chat should not be about. place: the part of the chat you want, see takePlace.
 */
export function parseRequest(raw, now = new Date()) {
  const clean = joinUnits(raw.replace(DOES_LIKE, (all, who) => (tokens(who).some((w) => !isFiller(w)) ? `${who}likes` : all)).replace(/@(gemini|chatgpt|claude)\b/gi, ' ').replace(/[’']/g, '').replace(/\s+/g, ' ').trim()
    .replace(/(?<!\p{L})\p{L}{7,9}(?!\p{L})/gu, (w) => (oneTypo(w.toLowerCase(), 'earliest') ? 'earliest' : w)));
  const quoted = clean.match(/["“]([^"”]+)["”]/)?.[1].trim();
  if (quoted) {
    const rest = takeDates(clean.replace(/["“][^"”]+["”]/, ' ').replace(/\s+/g, ' ').trim(), now);
    const useful = tokens(quoted).filter((w) => !isFiller(w));
    const words = useful.length ? useful : tokens(quoted);
    const more = queries(quoted, words); // backups in case the exact phrase is not found
    return { mode: 'search', query: quoted, words, phrases: [...new Set([quoted, ...more.phrases])], singles: more.singles, range: rest.range, exclude: [] };
  }
  const { text: undated, range } = takeDates(clean, now);
  const { text: wanted, exclude } = takeNot(undated);
  const { text: placed, place } = takePlace(wanted);
  const { text, count } = takeCount(placed);
  let words = tokens(text).filter((w) => !isFiller(w));
  const isFirst = FIRST.test(text) || (words.includes('first') && words.every((w) => w === 'first' || RECENT_FILLER.has(w)));
  const oldest = isFirst || OLDEST.test(text);
  const recent = !oldest && (!!range || RECENT.test(text));
  if (oldest) words = words.filter((w) => !['earliest', 'oldest', 'ever', 'very'].includes(w) && !(isFirst && w === 'first'));
  if ((recent || oldest) && words.every((w) => RECENT_FILLER.has(w))) words = [];
  // "my last budget chat" means recent, but "The Last of Us" is a name.
  words = words.filter((w) => !['latest', 'recent', 'recently', 'newest', 'currently'].includes(w)
    && (w !== 'last' || /\blast of\b/i.test(text)));
  const order = oldest ? 'oldest' : recent && !words.includes('last') ? 'newest' : undefined;
  if (words.length) return { mode: 'search', query: words.join(' '), words, order, count, range, exclude, place, ...queries(text, words) };
  return { mode: oldest ? 'oldest' : recent ? 'recent' : 'empty', query: '', words: [], phrases: [], singles: [], count, range, place };
}

// What people call a kind of file, and how such files end. "My budget excel" is a file, but "excel formula help" is a topic.
const LIBRARIES = 'node|next|nuxt|vue|react|express|three|d3|chart|p5|discord|angular'; // Node.js is not a file
const code = (names, ends) => new RegExp(`\\b(${names}) (?:file|code|script)s?\\b|\\b(${names})(?=\\s+from\\b)|(?<!\\b(?:${LIBRARIES}))\\.(${ends})\\b`, 'i');
const TYPES = [
  ['ZIP', /\b(zip|zipped|rar)s?\b/i, /\.(zip|rar|7z|tar|t?gz)$/i],
  ['PDF', /\bpdfs?\b/i, /\.pdf$/i],
  ['HTML', /\bhtml (file|page|document)s?\b|\bhtml(?=\s*$|\s+from\b)|\.html?\b/i, /\.html?$/i],
  ['CSS', new RegExp(`${code('css', 'css|scss').source}|\\bstyle ?sheets?\\b`, 'i'), /\.(css|scss|sass|less)$/i],
  ['JavaScript', code('js|javascript', 'js|jsx'), /\.([mc]?jsx?|tsx?)$/i],
  ['Java', code('java', 'java'), /\.java$/i],
  ['Python', code('python|py', 'py'), /\.(py|ipynb)$/i],
  ['Word', /\b(docx|word (file|doc|document)|(?<!google )docs?(?=\s*$|\s+from\b))s?\b/i, /\.docx?$/i],
  ['spreadsheet', /\b(csv|xlsx?|spreadsheet|excel (file|sheet|document)|excel(?=\s*$|\s+from\b))s?\b/i, /\.(csv|tsv|xlsx?)$/i],
  ['PowerPoint', /\b(pptx?|slides|powerpoint (file|presentation)s?|powerpoint(?=\s*$|\s+from\b))\b/i, /\.pptx?$/i],
  ['picture', /\b(image|picture|photo|pic|screenshot|png|jpe?g)s?\b/i, /(\.(png|jpe?g|webp|gif|svg|bmp|heic)|^picture( \(\d+\)| of .+)?)$/i],
];

const CHANGE = 'make|create|generate|build|turn|convert|export|save|pack|package|compress|bundle|put|wrap|give|send|return|deliver|download';
/**
 * Takes out a kind of file that you want to get at the end: "and zip it", "give it to me as a pdf", "make a new zip".
 * "Get the zip from Gemini" stays, because that file has to be found.
 */
function withoutResult(text, type) {
  const kind = `(?:${TYPES.find(([t]) => t === type)[1].source.replace(/\((?!\?)/g, '(?:')})`;
  const rules = [
    `\\b(?:${CHANGE})\\b[^.?!\\n]{0,60}?\\b(?:as|into|to|in)\\s+(?:an?\\s+|one\\s+|single\\s+|new\\s+)*${kind}`,
    `\\b(?:get|want|need|have|import)\\b[^.?!\\n]{0,60}?\\bas\\s+(?:an?\\s+|one\\s+|single\\s+)*${kind}`,
    `\\b(?:make|create|generate|build)\\s+(?:me\\s+)?(?:an?|one|another|new)\\s+(?:\\w+\\s+){0,2}?${kind}`,
    `\\b(?:new|updated|final|finished|improved)\\s+${kind}`,
    // "Finally make zip for the website", "get the files and give me zip". "Make the zip better" is about one that exists.
    ...(type === 'picture' ? [] : [`\\b(?:make|create|generate|build|prepare)\\s+(?:me\\s+)?${kind}`,
      `\\b(?:and|then|finally)\\s+(?:\\w+\\s+)?(?:give|send|return|deliver)\\s+(?:me\\s+)?(?:an?\\s+)?${kind}(?!\\s+(?:from|in|that|which)\\b)`]),
    ...(type === 'ZIP' ? ['(?<!\\b(?:the|my|a|an|that|this|latest|last|newest|old)\\s+)\\bzip\\s+(?:up\\s+)?(?:the|my|our|all|every)\\s+(?:\\w+\\s+){0,3}?(?:files?|folder|site|website|project|app|code|pages?)\\b', '\\b(?:then|finally)\\s+zip(?=\\s*[.!?]*\\s*$)', '(?<!\\b(?:the|my|a|an|that|this|latest|last|newest|old)\\s+)\\b(?:re)?zip\\s+(?:it|them|this|that|these|those|everything|all|up|(?:the|my)\\s+(?:files|folder|site|website|project|app|code|result))\\b'] : []),
  ];
  return rules.reduce((t, rule) => t.replace(new RegExp(rule, 'gi'), ' '), text);
}

/** The kind of file you only want as the result, or ''. The assistant often adds that word to its search by mistake. */
export function resultType(message = '') {
  return TYPES.filter(([type, words]) => words.test(message) && !words.test(withoutResult(message, type))).map(([type]) => type)[0] || '';
}

const CODE_PAIR = /\b(html|css|js|javascript)\W+(?:(?:and|the)\s+)*(?!\1)(html|css|js|javascript)\b/i;
/**
 * The kind of file you asked for, or ''. The search words decide. Your own message is only used if they name none,
 * and then only if it names one kind: "get the site and add images" is not a question for pictures.
 */
export function fileType(query, message = '') {
  if (CODE_PAIR.test(query)) return ''; // "the html and css files" are different kinds
  const result = resultType(message);
  const named = (text) => TYPES.filter(([type, words]) => type !== result && words.test(takeNot(text).text)).map(([type]) => type);
  const [first] = named(query);
  if (first) return first;
  const inMessage = named(message).filter((t) => t !== 'picture');
  return inMessage.length === 1 ? inMessage[0] : '';
}

const FILE_WORDS = /\b(images?|pictures?|photos?|pics?|screenshots?|files?|zips?|zipped|pdfs?|docx?|documents?|attachments?|uploads?|csv|xlsx?|spreadsheets?|sheets?|pptx?|slides?|videos?)\b/i;
/** True if you asked about a file, in the search words or in your own message. */
export function asksForFiles(query, message = '') {
  const result = resultType(message);
  if (result === 'ZIP' || fileType(query, message)) return true; // zipping something needs its files
  const rest = [withoutType(query, result), result ? withoutResult(message, result) : message];
  return rest.some((text) => FILE_WORDS.test(takeNot(text).text));
}

const CODE_WORDS = /\b(websites?|web ?(site|page|app)s?|landing pages?|portfolio|html|css|js|javascript|code|scripts?|apps?|games?|programs?)\b/i;
const WORK = /\b(make|create|build|write|add|fix|improve|change|update|edit|finish|complete|continue|redesign|restyle|style|design|convert|debug|refactor|get|import|bring|take|give|send)\b/i;
/** True if you want to work on a website or program: "make the CSS of the portfolio website". Its files are then needed, though you did not say "file". */
export function asksForCode(message = '') {
  const { text } = takeNot(message);
  return CODE_WORDS.test(text) && WORK.test(text) && !/^\W*(what|when|why|who|where|which|did|do|does|how|is|are|was|were)\b/i.test(text);
}

/**
 * True if you asked for more than one file of this kind: "both zips", "all my zip files".
 * "Get the zip, add images and fix all bugs" is still one ZIP.
 */
export function wantsSeveral(query, message, type) {
  const words = TYPES.find(([t]) => t === type)?.[1];
  if (!words) return false;
  return [query, message].some((text = '') => (text.toLowerCase().match(/\b(zips|rars|pdfs|csvs|spreadsheets|pictures|images|photos|pics|screenshots|docs|word (files|documents)|powerpoints|presentations)\b/g) || []).some((w) => words.test(w))
    || (text.match(/\b(all|both|every|each)( of)?( the| my| those| these)?( \w+){0,2}? (\w+ )?(files?|zips?|pdfs?|pictures?|images?|photos?|docs?|sheets?|ones|them)\b/gi) || [])
      .some((m) => words.test(m) || (/^(all|both|every|each)( of)?( the| my| those| these)? (files?|ones|them)$/i.test(m) && !/^each/i.test(m))));
}

/** "portfolio zip" -> "portfolio". Chats with a ZIP rarely say "zip", so the sites are searched for the rest. */
export function withoutType(text, type) {
  const words = TYPES.find(([t]) => t === type)?.[1];
  return words ? text.replace(new RegExp(words.source, 'gi'), ' ').replace(/\b(files?|folder)\b/gi, ' ').replace(/\s+/g, ' ').trim() : text;
}

const GENERIC = /^(upload(s|ed)?|attach(ed|ments?)?|original|files?|documents?)$/i;
/** "acm assignment pdf upload" -> acm, assignment. Every chat with some PDF has the other words, so they do not say which chat you mean. */
export function topicWords(words, type) {
  const topic = type ? words.filter((w) => !GENERIC.test(w) && withoutType(w, type)) : words;
  return topic.length ? topic : words;
}

// "3 random images", "some images", "all my images": how many, not what they show.
const AMOUNT = `(?:${NUMBER}|random(?:ly)?|some|any|few|couple|several|various|different|all|every|each)`;
// In "iPhone 15 photos" the number belongs to the name before it.
const BEFORE = '(?<=^\\s*|\\b(?:the|my|me|a|an|of|last|latest|newest|recent|first|get|give|show|find|bring|send|fetch|want|need)\\s+)';
/**
 * "latest html file" and "3 random images" are about your newest chats, not about these words. Returns that request, or the task as it was.
 * any: files of that kind from any chat will do.
 */
export function aboutTime(task, type) {
  if (task.mode !== 'search' || /["“]/.test(task.topic || '"')) return task;
  const rest = withoutType(task.topic, type).replace(/\b(files?|attachments?|uploads?|documents?)\b/gi, ' ');
  const bare = parseRequest(rest);
  // "The last 3 images" can be in more or fewer than 3 chats.
  if (bare.mode === 'recent' || bare.mode === 'oldest') return { ...bare, topic: task.topic, count: type && !/\bchats?\b/i.test(task.topic) ? undefined : bare.count };
  if (!type) return task;
  const loose = parseRequest(rest.replace(new RegExp(`\\b${AMOUNT}\\b`, 'gi'), ' '));
  if (loose.mode !== 'search') return { ...loose, topic: task.topic, ...(loose.mode === 'empty' ? { mode: 'recent', any: true } : {}) };
  // "3 random images of cats": the cats are the topic. In "random forest PDF" the word belongs to it.
  const kind = TYPES.find(([t]) => t === type)[1].source;
  const topic = task.topic.replace(new RegExp(`${BEFORE}(?:${AMOUNT}\\s+)+(?:of\\s+)?(?:(?:the|my)\\s+)?(?=${kind})`, 'gi'), '');
  return topic === task.topic ? task : { ...task, ...parseRequest(topic), topic: task.topic };
}

/** "3 random images": { n: 3, random: true }. "A random image" is one, "a couple of images" two, and "some images" three. Null if you did not say how many. */
export function amountOf(query, message = '', type = '') {
  const kind = TYPES.find(([t]) => t === type)?.[1].source;
  if (!kind) return null;
  const between = '(?:(?:random|other|different|of|my|the|latest|last|newest|recent|good|nice|cool)\\s+){0,3}';
  const before = (words, rest = between) => new RegExp(`${BEFORE}(${words})\\s+${rest}(?=${kind})`, 'i');
  const several = wantsSeveral(query, '', type);
  const said = query.match(before(NUMBER)) || (!several && query.match(before('a|an|any', 'random\\s+')))
    // The assistant may leave the number out of its search.
    || message.match(new RegExp(`\\b(?:get|give|show|bring|fetch|send|find|want|need)\\s+(?:me\\s+)?(${NUMBER})\\s+${between}(?=${kind})`, 'i'))
    || (several && query.match(before('couple|some|few|several|various|random')));
  if (!said) return null;
  const [all, word] = said;
  const n = NUMBERS[word.toLowerCase()] ?? (Number(word) || { couple: 2 }[word.toLowerCase()] || (several ? 3 : 1));
  return { n, random: /\brandom\b/i.test(`${query} ${all}`) };
}

export const isType = (name, type) => !!TYPES.find(([t]) => t === type)?.[2].test(name);

/** The same for a file from a chat. as: what the site calls it, if its name says something else. A PDF in Gemini's library is a web page inside. */
export const isKind = (file, type) => file.as === type || isType(file.name, type);

/** "ACM_Assignment1 (2).pdf" -> also "ACM Assignment 1", so that its words can be compared. */
export const nameWords = (name) => {
  const bare = name.replace(/\s*\(\d+\)(?=\.\w+$)/, '');
  return `${bare}\n${bare.replace(/\.\w+$/, '').replace(/_/g, ' ').replace(/(\p{Ll})(?=\p{Lu})|(\p{L})(?=\d)|(\d)(?=\p{L})/gu, '$& ')}`;
};

/**
 * How surely this chat has the file you mean. From 2 up: its name says so, and 3 if it has all of the words. 1: it was used where the topic came up.
 * 0: no such file, or one that only happens to be in the chat. An exam chat that names the topic once can have a syllabus PDF.
 */
export function fileFit(chat, words, type) {
  const said = (f) => (f.turn === undefined ? '' : chat.exchanges?.[f.turn] || '');
  return Math.max(0, ...(chat.files || []).filter((f) => isKind(f, type)).map((f) => {
    const named = matchedWords(nameWords(f.name), words).length;
    if (named) return 2 + named / words.length;
    return f.turn === undefined || !words.length || matchedWords(`${chat.title}\n${said(f)}`, words).length ? 1 : 0;
  }));
}

export const MAX_TASKS = 3;

/**
 * Several things can be asked at once: "c++ pdf | end screen glitch". At most three are searched.
 * The names of the others are in `skipped`, so that you can be told.
 */
export function parseTasks(raw) {
  // Do not split inside quotes.
  let parts = (raw.match(/(?:"[^"|\n]*"|“[^”|\n]*”|[^|;\n])+/g) || []).filter((p) => p.trim());
  // "my first and last chat" is two questions.
  if (parts.length === 1 && /\b(first|earliest|oldest)\b/i.test(raw) && /\b(last|latest|newest)\b/i.test(raw)
    && parseRequest(raw.replace(/\b(first|last|latest|newest)\b/gi, 'earliest')).mode === 'oldest') parts = ['earliest', 'latest'];
  const useful = parts.map((p) => ({ ...parseRequest(p), topic: p.trim() })).filter((t) => t.mode !== 'empty');
  const tasks = useful.length ? useful.slice(0, MAX_TASKS) : [parseRequest(raw)];
  return Object.assign(tasks, { skipped: useful.slice(MAX_TASKS).map((t) => t.topic) });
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
  // "Something like this" says nothing about what someone likes, but "I like" and "Vedant like" do.
  const taste = () => have.some((t) => SAID.test(t)) || [...low.matchAll(/([\p{L}\p{N}]+)\s+(?:really\s+|also\s+)?like\b/gu)].some(([, who]) => /^(i|we|he|she|they)$/.test(who) || words.includes(who));
  const said = (w) => (TASTE.test(w) ? taste() : present(w));
  const present = (w) => (/[^\x00-\x7f]/.test(w) && low.includes(w)) || have.some((t) => t === w
    // Numbers must match exactly: 13900 and 14900 are different things, not a typo.
    || (!/\d/.test(w + t) && ((w.length >= 4 && t.startsWith(w))
      || (t.length >= 4 && w.startsWith(t) && w.length - t.length <= 2)
      || (w.length >= 5 && oneTypo(w, t)))));
  return words.filter((w) => said(w) || (/[-.]/.test(w) && w.split(/[-.]+/).filter(Boolean).every(present)));
}

/** Enough of the words are present to call it a real match. */
export const isStrong = (matched, words) => matched.length >= (words.length <= 2 ? words.length : Math.ceil(words.length / 2));

/** So many of the words are present that there is no need to look further. */
export const isClear = (matched, words) => matched.length >= (words.length <= 2 ? words.length : Math.ceil(words.length * 0.7));

/** Where blocks of code and formulas start and end, up to a position. The last one may still be open. */
function blocksIn(text, to) {
  const blocks = [];
  let open = null;
  for (const m of text.slice(0, to).matchAll(/^[ \t]*```|\$\$|\\[[\]()]/gm)) {
    const mark = m[0].trim();
    if (open) {
      if (mark !== open.end) continue;
      blocks.push([open.at, m.index + m[0].length]);
      open = null;
    } else if (mark !== '\\]' && mark !== '\\)') open = { at: m.index, end: { '\\[': '\\]', '\\(': '\\)' }[mark] || mark };
  }
  if (open) blocks.push([open.at, Infinity]);
  return blocks;
}

/** A good place to cut between two positions: after a paragraph, a line or a sentence, not in the middle of a formula. */
function cutAt(text, from, to, latest) {
  const part = text.slice(from, to);
  const blocks = blocksIn(text, to).filter(([, end]) => end > from);
  const inBlock = (at) => blocks.some(([a, b]) => at > a && at < b);
  for (const [r, anywhere] of [[/\n\s*\n/g], [/\n/g], [/[.!?]\s/g], [/\n/g, true], [/\s/g, true]]) {
    const places = [...part.matchAll(r)].map((m) => from + m.index + m[0].length);
    const at = (latest ? places.reverse() : places).find((p) => anywhere || !inBlock(p));
    if (at !== undefined) return at;
  }
  return latest ? to : from;
}

/** The end of a text, in at most `max` characters. */
export function ending(text, max) {
  if (text.length <= max) return text;
  const from = text.length - max;
  return `…${text.slice(cutAt(text, from, from + Math.floor(max * 0.3), false))}`;
}

/** Returns up to `max` characters, starting near the part with the most matching words. */
export function excerpt(text, words, max = 600) {
  if (text.length <= max) return text;
  const low = text.toLowerCase();
  let best = 0;
  let bestScore = 0;
  for (const word of words) {
    let next = 0; // places close together give almost the same part
    for (let at = low.indexOf(word); at !== -1; at = low.indexOf(word, at + word.length)) {
      if (at < next) continue;
      next = at + Math.floor(max / 16);
      const start = Math.max(0, Math.min(at - Math.floor(max / 4), text.length - max));
      const part = low.slice(start, start + max);
      const score = words.filter((w) => part.includes(w)).length;
      if (score > bestScore) {
        bestScore = score;
        best = start;
      }
    }
  }
  const end = best + max < text.length ? cutAt(text, best + Math.floor(max * 0.7), best + max, true) : text.length;
  if (best) best = cutAt(text, best, best + Math.floor(max / 5), false);
  return (best ? '…' : '') + text.slice(best, end).trim() + (end < text.length ? '…' : '');
}
