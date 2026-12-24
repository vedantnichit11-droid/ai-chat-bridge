// Building something with several assistants, one after another: "You do the HTML, let Claude do the CSS and Gemini the JavaScript."
// This reads that plan from your message and writes the message for the next assistant. bridge.js shows it, lib/team.js moves the files.
// Nothing is ever sent by itself: every message waits in the message box until you press Enter.
globalThis.__acbTeam ??= (() => {
  const NAME = { chatgpt: 'ChatGPT', gemini: 'Gemini', claude: 'Claude' };
  const SITE = [['chatgpt', /^(chat ?)?gpt$/i], ['gemini', /^gemini$/i], ['claude', /^claude?$/i]];
  const siteOf = (word) => SITE.find(([, r]) => r.test(word))[0];
  const APP = /\b(chat ?gpt|gpt|gemini|claude?)\b/gi;
  const MARK = /I am building something with several AI assistants, one after another\./; // starts the messages written here

  // How an assistant says that its part is done and who is next: [[next claude: write the CSS for index.html]]
  const CODE = /\[\[\s*next\s+(chat ?gpt|gpt|gemini|claude)\s*[:：]\s*((?:[^\]\n]|\](?!\])){0,400}?)\s*\]\]/gi;
  const COPIED = /^(what (it|they|\w+) should do|their part|(the )?task|\.{3}|…)?\.?$/i; // from the instructions, not a real task
  const MAX_STEPS = 12;

  const DO = 'do|does|make|makes|write|writes|create|creates|build|builds|handle|handles|design|designs|add|adds|code|codes|style|styles|fix|fixes|finish|finishes|improve|improves|test|tests|check|checks|review|reviews|take|takes|work|works|start|starts|continue|continues|combine|combines|merge|merges|puts? (?:it|everything|all|them)';
  const TOLD = /\b(let|have|ask|get|make|tell|want)\s*$/i; // "let Claude…"
  const DUTY = '(?:will|should|shall|must|gonna|(?:(?:is|are)\\s+)?(?:going\\s+to|gonna)|(?:has|have|needs?)\\s+to)'; // "Gemini shall do the CSS"
  const DOES = new RegExp(`^(?:\\s*['’]ll\\s+(?:${DO})\\b|\\s*(?:[:=]|->|→|(?:to|can|also|${DUTY})\\s+(?:${DO}|some)\\b|(?:${DO})\\b|\\s[-–—]\\s))`, 'i'); // "…Claude does"
  // "An app where you can ask Claude to do tasks" is about what the app does.
  const TALK = /\b(?:(?:where|that|which|so(?=\s+(?:that|you|users?|people|i|we)\b))\s+(?:(?:that|you|users?|people|they|it|i|we|can|could|will|may)\s+)*|(?:lets?|allows?|helps?|allowing|letting)\s+(?:\w+\s+){1,2}?(?:to\s+)?|(?:app|extension|bot|tool|script|program|website|site|page|button|way|api|code|plugin)\s+to\s+)(?:let|have|ask|get|make|tell|want)\s*$/i;
  const BY = /(?:^|[,;.:\n]|\band\b)\s*((?:(?!by\b)[\w./+#-]+\s+){1,4}?)by\s+(you|chat ?gpt|gpt|gemini|claude?)\b/gi; // "html by you, css by Claude"
  const SPLIT = /\b(?:split|divide|share)\s+(?:up\s+)?(?:the\s+|this\s+)?(?:work|tasks?|parts?|it)\b|\b(?:together|as a team) with\b/i;
  const GIVEN = /\b(?:(?:give|leave|assign)\s+((?:\S+\s+){1,6}?)|hand\s+((?:\S+\s+){0,6}?)|(?:,|\band|\bthen)\s+(?:then\s+)?(?:pass|send|transfer|forward)\s+((?:\S+\s+){1,6}?))(?:(?:over|on)\s+)?(?:to|for)\s*$/i; // "leave the CSS to Claude"
  const DONE_BY = /(?:^|[,;.\n]|\band\b)\s*((?:[^\s,;.]+\s+){1,4}?)(?:will|should|shall|must|can)\s+be\s+\w+\s+by\s*$/i; // "the CSS will be done by Claude"
  const HANDOVER = /(?<!\b(?:a|an|the|this|my|our|about)\s+)\bhand(?:s|ing)?\s*-?\s*(?:over|off)\b/gi; // also written as one word: "handover the CSS to Claude"
  const FEATURE = /\b(?:apps?|bot|tool|script|program|extension|button|form|website|site|page|code|function)\s+(?:to|that|which|where)\b[^.;\n]*$/i; // what the app should do, not who makes it
  const TALE = /\b(?:story|poem|post|essay|article|joke|tweet|song)\b/i;
  const ALSO = /^\s*(?:,|and\b|&)\s*((?:\S+\s+){1,6}?)(?:to|for)\s*$/i; // "…to Claude and the JS to Gemini"
  const REFUSED = /\b(?:don[’']?t|do not|never|(?<!\bwhy )not)\s+(?:(?!(?:and|then|but|so)\b)[^\s,.;:!?]+\s+){0,6}$/i; // "but don't hand it over to Claude"
  const NOT_TOLD = /\b(from|for|where|if|in|that|which|what|by|did|does|of|like)\s*$/i; // "the CSS that Claude made"
  const YOU = new RegExp(`(?<asked>\\b(?:can|could|would|will)\\s+)?\\b(?:you|u)(?:\\s*[:=]|\\s+(?:(?:can|${DUTY})\\s+)?(?:${DO})\\b)\\s*(?:on\\s+)?([^.,;!?\\n]*?)(?=\\s*(?:[.,;!?\\n]|\\b(?:and|then|let|while)\\b|$))`, 'gi');
  const NEXT = new RegExp(`[.;!?]+(?=\\s|$)|\\n|,?\\s+(?:and|then|while|till|until|after|when)\\s+(?:then\\s+)?(?:you|i|we|it|finally|bring|put|combine|send|give|will|zip|at|(?:hand|pass)\\s+(?:it|this|that|them|everything|all))\\b|,?\\s*\\b(?:you|u|i)\\s+(?:(?:can|${DUTY})\\s+)?(?:${DO})\\b`, 'i');
  const CREATE = /\b(create|crate|make|build|write|design|develop|code|program|work|do|draw|generate|sketch|paint)\b/i;
  const VAGUE = /^(?:(?:some|the|a|an|few|more|other|of|its|his|her|their|own)\b\s*)*(?:stuff|things?|work|parts?|tasks?|bits?|it|something)?$/i;

  /** "Hand over your code": that is what goes along, and not what the next one should do. */
  const MADE = /^(?:(?:all\s+(?:of\s+)?)?your\b.*|(?:(?:all|of|the|this|that|whole|full|complete|finished|final)\s+)*(?:code|files?|results?|output|project))$/i;
  const DUTIES = new RegExp(`^(?:['’]ll|${DUTY})\\b\\s*`, 'i');

  /** "to do the CSS, and let" -> "the CSS". Empty if you did not really say what. */
  function taskIn(text) {
    text = text.replace(/\s+(?:using|with|via|through)\s+(?:the\s+|my\s+)?(?:browser\s+)?extension\b[^]*$/i, '').replace(/^\s*(?:over|off)\s+/i, '').replace(/\s+\d+[.)]\s*$/, ''); // the number of the next one in a list
    let t = text.slice(0, text.search(NEXT) >= 0 ? text.search(NEXT) : undefined).replace(/^\s*(?:[:=]|->|→|[-–—]\s)\s*/, '').trim();
    for (let before = ''; before !== t;) {
      before = t;
      t = t.replace(DUTIES, '').replace(/^(?:to|do|does|can|should|will|must|also|makes?|writes?|creates?|builds?|handles?|works? on|takes?(?: care of)?)\b\s*/i, '')
        .replace(/(?:[\s,]+|\b(?:and|then|let|have|ask|get|make|tell|want|while|finally|so|also|give|to)\b)$/i, '');
    }
    return VAGUE.test(t) ? '' : t.slice(0, 300);
  }

  // "Hand over the essay work to Gemini", "give this to Claude to check it", "ye Gemini ko de do". Only this one step: it does not come back.
  const HANDS = /^\W*(?:(?:ok(?:ay)?|now|please|pls|plz|so|then|and|just|to|can you|could you|i want (?:you )?to|use the extension (?:to|and))[\s,]+)*(?:hand|give|pass|send|transfer|forward|share|move)\b/i;
  const HAND_TO = new RegExp(`${HANDS.source}(.{0,200}?)\\s*\\b(?:to|with)\\s+(chat ?gpt|gpt|gemini|claude?)\\b([^]*)$`, 'i');
  const HAND_KO = /^(.{0,150}?)\b(chat ?gpt|gpt|gemini|claude?)\s+ko\b([^]{0,150})$/i;
  const KO_DO = /\b(?:de\s*do|dedo|de|dena|do|bhej\w*|hand\s*over|transfer|pass|send|share)\b/gi;
  // The work ends at the last assistant you name. It only comes back if you say so: "…then back to ChatGPT", "…and you combine it".
  const HERE = { chatgpt: 'chat ?gpt|gpt', gemini: 'gemini', claude: 'claude?' };
  const ITSELF = '(?<!\\b(?:it|which|that|they|users?|people|form|site|page|app|button)\\s+(?:should|can|will|must|could|to)\\s+)'; // "it should send mails to you" is what the thing does
  const backTo = (here) => new RegExp(`\\bback\\s+(?:in)?to\\s+(?:you|u|here|this chat|${HERE[here]})\\b|\\b(?:bring|give|hand|pass|send)\\s+(?:it|everything|all|them)\\s+(?:all\\s+)?back\\b`
    + `|${ITSELF}\\b(?:give|hand|pass|send|return)\\s+(?:\\S+\\s+){0,4}?to\\s+(?:you|u|${HERE[here]})\\b|\\b(?:you|u|${HERE[here]})\\s+(?:(?:can|should|will|then|finally)\\s+)*(?:combines?|merges?|assembles?|bundles?|zips?|puts?\\s+(?:it|everything|all|them))\\b`, 'i');
  const ARROW = /\s*(?:-+>|=+>|→|(?<=\w\s?)>(?=\s?\w)|(?<=\b(?:gpt|gemini|claude?)\s?),?\s+then\s+(?=(?:chat ?gpt|gpt|gemini|claude?)\b))\s*/i;
  const BETTER = /\b(?:compar\w*|rank\w*|better|faster|smarter|speed|vs)\b|\b(?:is|are|how|why|that)\s+(?:chat ?gpt|gpt|gemini|claude?)\s*>|\bshows?\b[^.\n]*>/i; // "a chart that shows Claude > Gemini"
  /** "ChatGPT -> Gemini -> Claude": in this order. */
  function chain(text, here) {
    if (!/[-=]>|→/.test(text) && BETTER.test(text)) return null;
    const parts = text.split(ARROW).map((part, i) => {
      const all = [...part.matchAll(APP)];
      const m = i ? all[0] : all.at(-1);
      const after = m ? part.slice(m.index + m[0].length) : '';
      return m && { site: siteOf(m[1]), task: /^\W*(?:please\s+)?(?:create|make|build|write|design)\s+(?:me|a|an|the|my)\b/i.test(after) ? '' : taskIn(after) };
    });
    if (parts.length < 2 || parts.includes(undefined)) return null;
    const mine = parts[0].site === here ? parts.shift().task : '';
    const steps = merge(parts);
    if (steps.at(-1)?.site === here && steps.length > 1) steps.at(-1).last = true;
    return steps.some((s) => s.site !== here) ? { mine, steps } : null;
  }
  const TOOL = /\b(?:(?:by|with|via|through|and)\s+)?(?:us(?:e|ing)\s+)?(?:the\s+|my\s+|your\s+)?(?:browser\s+)?extension\b(?:\s+(?:use|se)\b)?(?:\s+kar\w*)?/gi;
  const THIS = /^(?:(?:the|this|that|it|its|all|of|these|those|everything|whole|chat|conversation|work|ye|yeh|yah|is|isko|ise|wo|woh|usko|sab|sara|kaam|bhi|ab|aur|kar|karke|karo|please|pls|now)\b[\s.,!]*)*$/i;
  const OTHER = /^\s*(?:api|sdk|models?|cli|pro|flash|code|users?|customers?)\b/i; // "Gemini API" is not the assistant
  function handOff(text, here) {
    if (text.length > 400) return null;
    text = text.replace(TOOL, ' ').replace(/\s+/g, ' ').trim();
    if (new Set([...text.matchAll(APP)].map((m) => siteOf(m[1]))).size !== 1) return null; // for more than one, see plan()
    const clean = (s) => { const t = s.replace(/^\s*(?:over|off)\b/i, '').replace(/\b(?:over|off)\s*$/i, '').replace(/^[\s,.:!?-]+|[\s,.:!?-]+$/g, ''); return THIS.test(t) ? '' : t; };
    let task;
    let app;
    const to = text.match(HAND_TO);
    const ko = !to && !/\b(?:create|make|build|write|design|banao|bana|likho)\b/i.test(text.match(HAND_KO)?.[1]) && text.match(HAND_KO); // "make the HTML and…" is a plan
    if (to) {
      const [, thing, name, rest] = to;
      const goal = rest.match(/^[\s,]*(?:to|and|so(?:\s+that)?(?:\s+(?:it|he|she)\s+can)?|for|then)\s+(?:(?:ask|tell|let)\s+(?:it|him|her)\s+(?:to\s+)?)?(.+)/i);
      if (OTHER.test(rest) || !(goal || /^\s*(?:$|[.,;:!?-]|(?:the|this|that|it|now|please|pls)\b)/i.test(rest))) return null; // "Claude Monet"
      app = name;
      const [what, how] = [clean(thing), clean(goal ? goal[1] : rest)].map((s, i) => (!i && MADE.test(s) ? '' : s));
      task = what && how ? `${what}: ${how}` : what || how;
    } else if (ko && !OTHER.test(ko[3]) && new RegExp(KO_DO.source, 'i').test(ko[1] + ko[3])) {
      app = ko[2];
      task = [ko[1], ko[3]].map((s) => clean(s.replace(KO_DO, ' ').replace(/\s+/g, ' '))).filter(Boolean).join(' ');
    } else return null;
    const site = siteOf(app);
    return site === here ? null : { mine: '', only: true, steps: [{ site, task: task.slice(0, 300), only: true }] };
  }

  /** Who does what, if your message says so: { mine, steps: [{ site, task }] }, or null. `here` is the assistant you are talking to. */
  function plan(said, here) {
    let text = said.replace(/^\s*you said:?\s*/i, '').replace(CODE, ' ').replace(HANDOVER, 'hand').trim();
    if (text.length > 6000 || MARK.test(text) || /^\W*(how|why|what|when|which|who|where|did|does|is|are|was|were)\b/i.test(text)) return null;
    const hand = handOff(text, here);
    if (hand) return hand;
    if (!CREATE.test(text) && !HANDS.test(text)) return null;
    const row = chain(text, here);
    if (row) return row;
    const others = [...text.matchAll(APP)].filter((m) => siteOf(m[1]) !== here).at(-1);
    const end = others ? others.index + others[0].length : 0;
    const back = others ? text.slice(end).match(backTo(here)) : null;
    if (back) {
      const found = plan(`${text.slice(0, end + back.index).replace(/(?:[\s,;]|\b(?:and|then|finally|it|at the end|come|go))+$/i, '')}.`, here);
      return found && { mine: found.mine, steps: [...found.steps.map(({ only, ...s }) => s), { site: here, last: true }] };
    }
    const names = [...text.matchAll(APP)].map((m) => ({ site: siteOf(m[1]), from: m.index, to: m.index + m[0].length }));
    const steps = [];
    const by = [...text.matchAll(BY)].map((m) => ({ site: /^you$/i.test(m[2]) ? here : siteOf(m[2]), task: taskIn(m[1]) }));
    if (by.length > 1 && by.some((s) => s.site !== here)) {
      return { mine: by.find((s) => s.site === here)?.task || '', steps: merge(by.filter((s) => s.site !== here)) };
    }
    // "html you, css claude", "HTML: you, CSS: Claude", and "1. you html 2. claude css"
    const toPart = (who, what) => ({ site: /^you$/i.test(who) ? here : siteOf(who), task: taskIn(what) });
    const pairs = [...text.matchAll(/(?:^|[,;.:\n]|\band\b)\s*(?:[-*•]\s+)?([\w./+#-]+)(?:\s+|\s*:\s*|\s+[-–—]\s+)(you|chat ?gpt|gpt|gemini|claude?)\s*(?=[,;.\n]|$|\band\b)/gi)].map((m) => toPart(m[2], m[1]));
    const numbered = [...text.matchAll(/(?:^|\s)\d[.)]\s+(you|chat ?gpt|gpt|gemini|claude?)\b([^]*?)(?=\s\d[.)]\s|\n|$)/gi)].map((m) => toPart(m[1], m[2]));
    for (const parts of [pairs, numbered]) {
      if (parts.length > 1 && parts.some((s) => s.site === here) && parts.some((s) => s.site !== here)) return { mine: parts.find((s) => s.site === here).task, steps: merge(parts.filter((s) => s.site !== here)) };
    }
    const you = [...text.matchAll(YOU)];
    const yours = you.find((m) => !m.groups.asked) || you[0]; // "can you make a shop, you do the HTML"
    let clear = !!yours;
    let mine = yours ? taskIn(yours[2]).replace(/^.*\b(?:create|make|build|write|code|do)\s+(?=\S)/i, '') : ''; // "a website for Sam create the HTML" -> "the HTML"
    let gave = false; // the one before was given something
    names.forEach(({ site, from, to }, i) => {
      const before = text.slice(i ? names[i - 1].to : 0, from);
      const after = text.slice(to, names[i + 1]?.from);
      // "…and css Claude ko do"
      const ko = /^\s+ko\b/i.test(after) && new RegExp(KO_DO.source, 'i').test(after) && [0, before.split(/\baur\b|\band\b|[,.;\n]/i).at(-1)];
      const said = ko || before.match(GIVEN) || before.match(DONE_BY) || (gave && before.match(ALSO));
      const given = said && !OTHER.test(after) && !FEATURE.test(before.slice(0, said.index)) && said; // "hand your code to Gemini", but not "write code to give text to Gemini"
      gave = !!given;
      if (TALK.test(before) || REFUSED.test(before) || (TALE.test(text) && /^\s*can\b/i.test(after))) { gave = false; return; } // "a tweet: ChatGPT can do math"
      const told = TOLD.test(before) && (/\blet\s*$/i.test(before) || DOES.test(after));
      const does = !NOT_TOLD.test(before) && DOES.test(after);
      const listed = (steps.length > 0 || clear) && /(?:\band|,|\bthen)\s*$/i.test(before) && /^\s*(?:the|some|all)\b/i.test(after);
      if (!given && !told && !does && !listed) return;
      // "…then pass it to Claude for the CSS"
      const goal = given && /^\s*(?:to|for)\s/i.test(after) ? taskIn(after.replace(/^\s*for\b/i, '')) : ''; // "…the picture to Gemini to add a person"
      const thing = given ? taskIn(given.slice(1).find(Boolean) || '') : '';
      const task = given ? [MADE.test(thing) ? '' : thing, goal].filter(Boolean).join(': ') : taskIn(after);
      if (site === here) { clear = true; mine ||= task; return; }
      if (told || (given && !/\b(?:where|that|which|about|how)\b[^,.;\n]*$/i.test(before)) || (DUTIES.test(after.trim()) && !TALE.test(text))) clear = true;
      steps.push({ site, task });
    });
    if (!steps.length && SPLIT.test(text)) { // you leave it to them
      const all = [...new Set(names.filter((n) => !/\b(from|like|about)\s*$/i.test(text.slice(0, n.from))).map((n) => n.site))].filter((s) => s !== here);
      return all.length ? { mine, steps: all.map((site) => ({ site, task: '' })) } : null;
    }
    return steps.length && (clear || steps.length > 1) ? { mine, steps: merge(steps).slice(0, 6) } : null;
  }

  /** Two parts in a row for the same assistant are one message. */
  function merge(steps) {
    const out = [];
    for (const s of steps) {
      const prev = out.at(-1);
      if (prev?.site !== s.site) { out.push({ ...s }); continue; }
      prev.task = [prev.task, s.task].filter(Boolean).join(' and ');
      if (s.last) prev.last = true;
    }
    return out;
  }

  /** The codes at the end of an answer: [{ site, task }]. A code in the middle of a long text is only talk about it. */
  function codes(text) {
    const all = [...text.trim().matchAll(CODE)];
    const end = all.length ? all.at(-1).index + all.at(-1)[0].length : 0;
    if (!all.length || text.trim().length - end > 200) return [];
    return all.slice(-5).map((m) => ({ site: siteOf(m[1]), task: COPIED.test(m[2]) ? '' : m[2].slice(0, 300) }));
  }

  /** The steps after an answer with such codes. The order you gave stays. The codes say what to do, and can add an assistant you did not name. */
  function follow({ steps, at, fixed }, list) {
    const done = steps.slice(0, at + 1).map((s) => ({ ...s }));
    const rest = steps.slice(at + 1).map((s) => ({ ...s }));
    let from = 0;
    for (const { site, task } of list) {
      if (site === (rest[from - 1] || done.at(-1)).site) continue; // to itself
      const i = rest.findIndex((s, n) => n >= from && s.site === site);
      if (i >= 0) {
        if (task) rest[i].task = task;
        from = i + 1;
      } else if (!fixed && done.length + rest.length < MAX_STEPS) { // fixed: you said who does it, so nobody is added and it ends where you said
        const end = rest.findIndex((s) => s.last);
        from = end < 0 ? rest.length : end;
        rest.splice(from++, 0, { site, task });
      }
    }
    if (rest.length) delete done.at(-1).last; // the one that put it together wants more to be done
    const next = merge(rest);
    if (next[0]?.site === done.at(-1).site) next.shift(); // nobody is given work by itself
    return [...done, ...next];
  }

  /** The assistant whose turn it is stopped in the middle: `site` finishes its part, and then the plan goes on. */
  function rescue({ steps, at }, site, why) {
    const { task, last } = steps[at];
    return [...steps.slice(0, at), { ...steps[at], stopped: why }, ...merge([{ site, task, rescue: why, ...(last ? { last } : {}) }, ...steps.slice(at + 1)])];
  }
  /** It could not even start, so `site` gets this step instead. */
  const instead = ({ steps, at }, site) => [...steps.slice(0, at), ...merge([{ ...steps[at], site }, ...steps.slice(at + 1)])];

  /** "ChatGPT ✓ → Claude → Gemini → ChatGPT". `at` is the step that is going on. */
  const line = ({ steps, at }) => steps.map((s, i) => `${NAME[s.site]}${i < at ? (s.stopped ? ' (stopped)' : ' ✓') : i === at ? ' …' : ''}`).join(' → ');

  // Break up any [[ ]], so an old text can never look like a search command.
  const safe = (s) => String(s).replace(/\[(?=\[)/g, '[ ');
  const short = (s, n) => (s.length > n ? `${s.slice(0, n)}…` : s);

  const isPicture = (f) => !!(f.picture || f.web) || /^picture\b|\.(png|jpe?g|webp|gif|bmp|avif)$/i.test(f.name);
  /** The message for the assistant whose turn it is. there: files that this chat already has, so they are not attached again. */
  const WHY = { all: 'but my usage limit there ran out before it was finished', pictures: 'but it cannot make more pictures for now', chat: 'but that chat got too long' };
  function compose({ goal, steps, at, files = [], there = [], note = '', tail = '', more = [] }) {
    const pictures = files.length > 0 && files.every(isPicture);
    const step = steps[at];
    if (step.fresh) return goal; // nothing was done yet, so it is simply your message
    const saved = step.rescue; // the one before stopped in the middle
    const cut = files.filter((f) => f.cut);
    const before = steps.slice(0, at);
    const by = NAME[before.at(-1)?.site] || 'The assistant before you';
    const first = NAME[steps[0].site];
    const next = steps[at + 1];
    const end = !next && !step.only && !step.last; // does its part, and puts everything together
    return [
      'I am building something with several AI assistants, one after another. Everything you need is in this message, so do not search my other chats.',
      saved ? `${by} was working on this, ${WHY[saved] || 'but it was not finished'}. You go on from there. I asked: “${safe(short(goal, 6000))}”`
        : step.only ? `I worked on this with ${by}, and now I hand it over to you. I asked: “${safe(short(goal, 1500))}”` : `This is what I asked for at the start${/\b(you|your|u)\b/i.test(goal) && steps[0].site !== step.site ? ` (“you” means ${first} there)` : ''}: “${safe(short(goal, 1500))}”`,
      before.length && !step.only && !(saved && before.length < 2) ? `Done so far: ${before.map((s) => `${NAME[s.site]}${s.task ? ` (${safe(s.task)})` : ''}${s.stopped ? ', not finished' : ''}`).join('; ')}.` : '',
      saved ? 'First look at the attached files and the last messages: what is done, and what is still missing? Keep what is there and do not start again.' : '',
      step.last && pictures && !saved ? `Your part now: the last check. ${by} made the attached ${files.length > 1 ? 'pictures. If they are' : 'picture. If it is'} what I asked for, do not make or change any picture: say in one sentence that ${files.length > 1 ? 'they are' : 'it is'} finished. Only if something I asked for is missing, change the attached picture${files.length > 1 ? 's' : ''}.${step.task && !/^put everything together$/i.test(step.task) ? ` ${by} adds: “${safe(step.task)}”` : ''}`
        : step.last ? `Your part now: put everything together. Check that all parts fit, fix what does not, and give me the complete result.${step.task ? ` ${by} adds: “${safe(step.task)}”` : ''}`
        : saved ? `Your part now: go on exactly where it stopped, and finish ${step.task ? `this: ${safe(step.task)}` : 'everything I asked for'}.`
        : `Your part now: ${step.task ? safe(step.task) : step.only ? 'go on with this work from where it stopped' : 'the most useful next part. Decide what that is from what is already there'}.`,
      step.last || step.only || (saved && pictures) ? '' : pictures ? `Do only this part, and keep everything else in the picture as it is.${end ? ' You are the last one, so give me the finished picture.' : ''}`
        : `${end ? '' : 'Do only this part. '}Keep the names, ids and classes that are already used, and give complete files, not only the changes.${end ? ' You are the last one: after your part, put everything together, check that all parts fit, fix what does not, and give me the complete result with all files.' : ''}`,
      end || step.last ? 'The work ends with you, so do not add a line that passes it on.' : '',
      next ? `When your part is done, end your answer with this line, so that my browser extension can pass the work on. Change the words after the colon to what ${NAME[next.site]} has to know:\n[[next ${next.site}: ${safe(next.last ? 'put everything together' : next.task || 'the next part').replace(/[\]\n]/g, ' ')}]]` : '',
      files.length ? `Attached files so far: ${files.map((f) => `${safe(f.name)}${NAME[f.by] ? ` (from ${NAME[f.by]})` : ''}`).join(', ')}` : '',
      cut.length ? `${cut.map((f) => safe(f.name)).join(', ')} ${cut.length > 1 ? 'break' : 'breaks'} off in the middle. Give me the complete ${cut.length > 1 ? 'files' : 'file'}.` : '',
      more.length ? `These files did not fit into this message, so ask me if you need them: ${more.map(safe).join(', ')}` : '',
      there.length ? `Already in this chat: ${there.map((f) => safe(f.name)).join(', ')}` : '',
      tail ? `The answer of ${by} broke off here:\n[start]\n${safe(tail).replace(/\[(?=(?:start|end)\])/gi, '[ ')}\n[end]` : '',
      note ? `${step.only || saved ? `The last messages of my chat with ${by}` : `What ${by} said last`}, for reference:\n[start]\n${safe(note).replace(/\[(?=(?:start|end)\])/gi, '[ ')}\n[end]` : '',
    ].filter(Boolean).join('\n');
  }

  return { plan, codes, follow, rescue, instead, line, compose, isPicture, MARK, NAME };
})();
