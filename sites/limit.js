// When an assistant stops because your limit there is used up: notices it, reads when it is back, and which assistant you want to go on.
// It only reads what the page says. It never gets around a limit: you go on in another app, with your own account there.
globalThis.__acbLimit ??= (() => {
  const APP = 'chat ?gpt|gpt|gemini|claude';
  const siteOf = (word) => ({ g: /^gem/i.test(word) ? 'gemini' : 'chatgpt', c: /^cl/i.test(word) ? 'claude' : 'chatgpt' }[word[0].toLowerCase()]);

  // ---- What the page says ----
  // You can still go on: a warning, a smaller model, or an answer that only needs a click on Continue.
  const SOFT = /\b(?:approaching|close to|nearing|almost|another model|smaller model|different model|switch(?:ed|ing)? to|(?:responses|we) will use|continue (?:with|using)|\d+\s?% (?:of|used)|[1-9]\d*\s(?:more\s|free\s)*(?:messages?|prompts?|requests?|uses)\s+(?:left|remaining|until)|(?:response|output|tool[- ]use|turn)\b[^.!?]{0,30}\b(?:limit|length)|limit for this (?:turn|response))\b/i;
  const NOT_YET = String.raw`(?<!\b(?:when|if|once|after|until|unless|before|as soon as)\s)`;
  const OUT = new RegExp([
    `${NOT_YET}\\byou(?:['’]ve| have|['’]re| are)?\\s+(?:now\\s+)?(?:hit|reached|used up|used all|exceeded|at)\\s+(?:your|the|our|all)\\b[^.!?\\n]{0,60}?\\b(?:limits?|quota|messages|usage)\\b`,
    String.raw`\b(?:usage|messages?|session|weekly|daily|hourly|plan|free|\d+-hour|image|generation)\s+limit\s+(?:has been\s+|was\s+|is\s+)?(?:reached|hit|exceeded|used up)\b`,
    String.raw`^\W*limit reached\b`,
    `${NOT_YET}\\b(?:you(?:['’]re| are)\\s+)?out of (?:free )?(?:messages|usage|prompts)\\b`,
    String.raw`\b(?:no|0|zero)\s(?:more\s|free\s)*(?:messages|prompts)\s+(?:left|remaining)\b`,
  ].join('|'), 'i');
  const FULL = /\b(?:maximum|max) (?:length|size) for this (?:conversation|chat)|\b(?:conversation|chat) (?:has |is )?(?:reached|hit|exceeded|exceeds|at) (?:its|the) (?:maximum|max|length)|\b(?:conversation|chat) is too long\b/i;
  const PICTURES = /\b(?:image|picture|photo)s?\b/i;
  const PART = /\b(?:uploads?|attachments?|voice|deep research|data analysis|videos?|canvas|agent|connectors?|projects?|memory|api)\b/i; // only one of its tools

  /** What a notice on the page means: { what: 'all' | 'pictures' | 'chat', until, sure }, or null if you can go on there. */
  function limitIn(text, now = Date.now()) {
    text = text.replace(/\s+/g, ' ').trim();
    if (text.length > 500) return null;
    if (FULL.test(text)) return { what: 'chat' };
    if (SOFT.test(text) || !OUT.test(text)) return null;
    if (PART.test(text)) return null;
    const until = resetIn(text, now);
    // Without a time: these limits mostly come back after five hours, the weekly ones later. Then he looks again.
    return { what: PICTURES.test(text) ? 'pictures' : 'all', until: until || now + (/\bweek/i.test(text) ? 24 : 5) * 3600000, sure: !!until };
  }

  const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
  const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  const IN = /\bin\s+(?:about\s+)?(?=\d)(?:(\d+)\s*d(?:ays?)?\b)?(?:\s|,|and)*(?:(\d+)\s*h(?:(?:ou)?rs?)?\b)?(?:\s|,|and)*(?:(\d+)\s*m(?:in(?:ute)?s?)?\b)?/i;
  const DAY = `today|tomorrow|(?:${DAYS.join('|')})[a-z]*|(?:${MONTHS.join('|')})[a-z]*\\.?\\s+\\d{1,2}|\\d{1,2}\\s+(?:${MONTHS.join('|')})[a-z]*`;
  const AT = new RegExp(`\\b(?:until|till|resets?|refresh(?:es)?|after|back|again|available)\\b[^.!?\\d]{0,20}?(?:\\b(${DAY})\\b,?\\s*)?(?:at\\s+)?(?:(\\d{1,2})(?:[:.](\\d\\d))?\\s*([ap])\\.?\\s?m\\b|(\\d{1,2}):(\\d\\d))`, 'i');
  const ON = new RegExp(`\\b(?:until|till|resets?|refresh(?:es)?|after|back|again|available)\\b(?:\\s+on)?\\s+(${DAY})\\b`, 'i');
  /** When it is back, in milliseconds, or 0. */
  function resetIn(text, now) {
    const [, d, h, m] = text.match(IN) || [];
    if (d || h || m) return now + ((Number(d || 0) * 24 + Number(h || 0)) * 60 + Number(m || 0)) * 60000;
    const at = text.match(AT);
    const day = (at?.[1] || (!at && text.match(ON)?.[1]) || '').toLowerCase();
    if (!at && !day) return 0;
    const time = new Date(now);
    const hour = at ? (at[4] ? (Number(at[2]) % 12) + (/p/i.test(at[4]) ? 12 : 0) : Number(at[5])) : 0;
    time.setHours(hour, at ? Number((at[4] ? at[3] : at[6]) || 0) : 0, 0, 0);
    const month = MONTHS.findIndex((x) => day.replace(/^\d+\s+/, '').startsWith(x));
    const date = Number(day.match(/\d+/)?.[0]);
    if (day === 'tomorrow') time.setDate(time.getDate() + 1);
    else if (month >= 0 && date) {
      time.setMonth(month, date);
      if (time < now) time.setFullYear(time.getFullYear() + 1);
    } else if (day && day !== 'today') {
      time.setDate(time.getDate() + ((DAYS.indexOf(day.slice(0, 3)) - time.getDay() + 7) % 7));
      if (time <= now) time.setDate(time.getDate() + 7);
    } else if (time <= now) time.setDate(time.getDate() + 1); // "until 2 AM", in the evening
    return time - now < 32 * 86400000 ? time.getTime() : 0;
  }
  /** " until 5:00 PM", or nothing if the page did not say. */
  function until(limit, now = Date.now()) {
    if (!limit?.sure) return '';
    const time = new Date(limit.until);
    const days = Math.round((new Date(time).setHours(0, 0, 0, 0) - new Date(now).setHours(0, 0, 0, 0)) / 86400000);
    return ` until ${days === 1 ? 'tomorrow ' : days > 1 ? `${time.toLocaleDateString('en', days < 7 ? { weekday: 'long' } : { month: 'long', day: 'numeric' })}, ` : ''}${time.toLocaleTimeString('en', { hour: 'numeric', minute: '2-digit' })}`;
  }

  /**
   * Looks for such a notice on the page. The messages themselves are left out, because a chat can be about limits.
   * Only an answer that is nothing but the notice counts: some sites write it there.
   */
  function look({ user, reply }) {
    const chat = `${user}, ${reply}`;
    const skip = `${chat}, nav, aside, bard-sidenav, [role="navigation"], script, style, noscript, pre, textarea, h1, [contenteditable]`;
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, { acceptNode: (n) => (n.nodeType === 1
      ? n.matches(skip) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_SKIP
      : /limit|messages|prompts|quota|usage|length|too long/i.test(n.data) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP) });
    for (let node = walker.nextNode(), n = 0; node && n < 60; node = walker.nextNode(), n++) {
      // The sentence can be in several parts, so take the box around it.
      let el = node.parentElement;
      for (let up = el.parentElement, i = 0; up && i < 5 && up !== document.body && up.textContent.length <= 260 && !up.querySelector(chat); up = up.parentElement, i++) el = up;
      const found = (el.getClientRects().length > 0 || getComputedStyle(el).display === 'contents') && limitIn(el.textContent);
      if (found) return found;
    }
    const [asked, answer] = [user, reply].map((s) => [...document.querySelectorAll(s)].at(-1));
    const newest = answer && (!asked || asked.compareDocumentPosition(answer) & Node.DOCUMENT_POSITION_FOLLOWING);
    return newest && !answer.querySelector('pre') && answer.textContent.trim().length <= 400 ? limitIn(answer.textContent) : null;
  }

  // ---- What you said should happen then: "…if you hit the limit, hand over to Gemini" ----
  const OVER = '(?:hits?|reach(?:es|ed)?|runs?\\s+out|ran\\s+out|run\\s+out|out|over|up|finish(?:es|ed)?|ends?|ended|expires?|expired|stops?|stopped|exceed(?:s|ed)?|cross(?:es|ed)?|used|gone|exhausted|khatam|khatm)';
  const USED = '(?:limits?|(?<!design\\s)tokens?|quota|usage|messages|credits?)';
  const RUNS_OUT = `(?:${USED}\\b[^,.!?\\n]{0,25}?\\b${OVER}|${OVER}\\b[^,.!?\\n]{0,25}?\\b${USED}|plans?\\s+(?:\\w+\\s+){0,2}?(?:runs?\\s+out|ran\\s+out|over|up|ends?|ended|expires?|expired|khatam)`
    + `|(?:you|u|${APP})\\s+(?:(?:suddenly|just|ever|have to|get|got|are|r)\\s+)*(?:stop(?:s|ped)?|stuck|cut off|can(?:not|['’]?t| not)\\s+(?:finish|complete|continue|go on)))`;
  const WHEN = new RegExp(`\\b(?:if|when|once|whenever|in\\s?case|after|agar|jab)\\b(?![^,.!?\\n]{0,30}\\b(?:users?|visitors?|customers?|people|players?|someone|they|he|she)\\b)[^,.!?\\n]{0,45}?\\b${RUNS_OUT}\\b`, 'i');
  const GO_ON = new RegExp(`\\b(?:(?:you|then|please|also)\\s+(?:can\\s+|should\\s+)?)*(?:hand|let|give|pass|send|switch|continue|use|ask|transfer|move|go|have|finish)\\w*\\b(?=[^.!?\\n]*\\b(?:${APP})\\b)`, 'gi');
  const NAMES = new RegExp(`\\b(${APP})\\b`, 'gi');
  const namesIn = (text) => [...new Set([...text.matchAll(NAMES)].map((m) => siteOf(m[1])))];

  /** { sites: the ones you want to go on, the first one first, rest: your message without that part }. */
  function backup(said) {
    const text = said.replace(/\bhand\s*-?\s*over\b/gi, 'hand over');
    const when = !/^\W*(?:what|why|how|who|which|does|do|did|is|are|explain|tell me)\b/i.test(text) && text.match(WHEN); // a question about limits is no wish
    if (!when) return { sites: [], rest: said };
    const from = when.index;
    const to = from + when[0].length;
    const after = text.slice(to).match(/^[^.!?\n]*/)[0];
    let sites = namesIn(after);
    let cut = from;
    if (!sites.length) { // "hand over to Gemini if the limit runs out"
      const start = Math.max(0, ...['.', '!', '?', '\n'].map((c) => text.lastIndexOf(c, from - 1) + 1));
      const before = text.slice(start, from);
      const verb = [...before.matchAll(GO_ON)].at(-1);
      const list = verb && before.slice(verb.index).match(new RegExp(`\\b(?:${APP})\\b(?:\\s*(?:,|\\bor\\b|\\band\\b|\\bthen\\b)\\s*(?:then\\s+)?(?:to\\s+)?(?:${APP})\\b)*(?=[^,;]{0,40}$)`, 'i'));
      if (list) {
        sites = namesIn(list[0]);
        cut = start + verb.index;
      }
    }
    if (!sites.length) return { sites, rest: said };
    const first = text.slice(0, cut).replace(/(?:[\s,;(]|\b(?:and|but|then|also|so|or))+$/i, '');
    const rest = `${first}${text.slice(to + after.length).replace(/^[.!?]+/, (end) => (/[.!?]$/.test(first) || !first ? '' : end))}`.trim();
    return { sites, rest: rest || said };
  }

  return { limitIn, until, look, backup };
})();
