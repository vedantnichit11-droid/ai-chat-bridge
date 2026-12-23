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
  const CODE = /\[\[\s*next\s+(chat ?gpt|gemini|claude)\s*[:：]\s*([^\]\n]{0,400}?)\s*\]\]/gi;
  const COPIED = /^(what (it|they|\w+) should do|their part|task|\.{3}|…)?\.?$/i; // from the instructions, not a real task
  const MAX_STEPS = 12;

  const DO = 'do|does|make|makes|write|writes|create|creates|build|builds|handle|handles|design|designs|add|adds|code|codes|style|styles|fix|fixes|finish|finishes|improve|improves|test|tests|check|checks|review|reviews|take|takes|work|works|start|starts|continue|continues';
  const TOLD = /\b(let|have|ask|get|make|tell|want)\s*$/i; // "let Claude…"
  const DOES = new RegExp(`^\\s*(?:[:=]|->|→|(?:to|can|should|will|must|also)\\s+(?:${DO}|some)\\b|(?:${DO})\\b|\\s[-–—]\\s)`, 'i'); // "…Claude does"
  // "An app where you can ask Claude to do tasks" is about what the app does.
  const TALK = /\b(?:(?:where|that|which|so(?=\s+(?:that|you|users?|people|i|we)\b))\s+(?:(?:that|you|users?|people|they|it|i|we|can|could|will|may)\s+)*|(?:lets?|allows?|helps?|allowing|letting)\s+(?:\w+\s+){1,2}?(?:to\s+)?|(?:app|extension|bot|tool|script|program|website|site|page|button|way|api|code|plugin)\s+to\s+)(?:let|have|ask|get|make|tell|want)\s*$/i;
  const BY = /(?:^|[,;.:\n]|\band\b)\s*((?:(?!by\b)[\w./+#-]+\s+){1,4}?)by\s+(you|chat ?gpt|gpt|gemini|claude?)\b/gi; // "html by you, css by Claude"
  const SPLIT = /\b(?:split|divide|share)\s+(?:up\s+)?(?:the\s+|this\s+)?(?:work|tasks?|parts?|it)\b|\b(?:together|as a team) with\b/i;
  const GIVEN = /\b(?:give|hand|pass|leave|assign)\s+((?:\S+\s+){1,6}?)(?:over\s+)?(?:to|for)\s*$/i; // "leave the CSS to Claude"
  const NOT_TOLD = /\b(from|for|where|if|in|that|which|what|by|did|does|of|like)\s*$/i; // "the CSS that Claude made"
  const YOU = new RegExp(`(?<asked>\\b(?:can|could|would|will)\\s+)?\\b(?:you|u)(?:\\s*[:=]|\\s+(?:can\\s+|should\\s+|will\\s+)?(?:${DO})\\b)\\s*(?:on\\s+)?([^.,;!?\\n]*?)(?=\\s*(?:[.,;!?\\n]|\\b(?:and|then|let|while)\\b|$))`, 'gi');
  const NEXT = new RegExp(`[.;!?](?=\\s|$)|\\n|,?\\s+(?:and|then|while|till|until|after|when)\\s+(?:then\\s+)?(?:you|i|we|it|finally|bring|put|combine|send|give|will|zip|at)\\b|,?\\s*\\b(?:you|u|i)\\s+(?:can\\s+|will\\s+)?(?:${DO})\\b`, 'i');
  const CREATE = /\b(create|crate|make|build|write|design|develop|code|program|work|do)\b/i;
  const VAGUE = /^(?:(?:some|the|a|an|few|more|other|of|its|his|her|their|own)\b\s*)*(?:stuff|things?|work|parts?|tasks?|bits?|it|something)?$/i;

  /** "to do the CSS, and let" -> "the CSS". Empty if you did not really say what. */
  function taskIn(text) {
    text = text.replace(/\s+\d+[.)]\s*$/, ''); // the number of the next one in a list
    let t = text.slice(0, text.search(NEXT) >= 0 ? text.search(NEXT) : undefined).replace(/^\s*(?:[:=]|->|→|[-–—]\s)\s*/, '').trim();
    for (let before = ''; before !== t;) {
      before = t;
      t = t.replace(/^(?:to|do|does|can|should|will|must|also|makes?|writes?|creates?|builds?|handles?|works? on|takes?(?: care of)?)\b\s*/i, '')
        .replace(/(?:[\s,]+|\b(?:and|then|let|have|ask|get|make|tell|want|while|finally|so|also|give|to)\b)$/i, '');
    }
    return VAGUE.test(t) ? '' : t.slice(0, 300);
  }

  /** Who does what, if your message says so: { mine, steps: [{ site, task }] }, or null. `here` is the assistant you are talking to. */
  function plan(said, here) {
    const text = said.replace(/^\s*you said:?\s*/i, '').replace(CODE, ' ').trim();
    if (text.length > 6000 || MARK.test(text) || /^\W*(how|why|what|when|which|who|where|did|does|is|are|was|were)\b/i.test(text) || !CREATE.test(text)) return null;
    const names = [...text.matchAll(APP)].map((m) => ({ site: siteOf(m[1]), from: m.index, to: m.index + m[0].length }));
    const steps = [];
    const by = [...text.matchAll(BY)].map((m) => ({ site: /^you$/i.test(m[2]) ? here : siteOf(m[2]), task: taskIn(m[1]) }));
    if (by.length > 1 && by.some((s) => s.site !== here)) {
      return { mine: by.find((s) => s.site === here)?.task || '', steps: merge(by.filter((s) => s.site !== here)) };
    }
    const you = [...text.matchAll(YOU)];
    const yours = you.find((m) => !m.groups.asked) || you[0]; // "can you make a shop, you do the HTML"
    let clear = !!yours;
    let mine = yours ? taskIn(yours[2]) : '';
    names.forEach(({ site, from, to }, i) => {
      const before = text.slice(i ? names[i - 1].to : 0, from);
      const after = text.slice(to, names[i + 1]?.from);
      const given = before.match(GIVEN);
      if (TALK.test(before)) return;
      const told = TOLD.test(before) && (/\blet\s*$/i.test(before) || DOES.test(after));
      const does = !NOT_TOLD.test(before) && DOES.test(after);
      const listed = (steps.length > 0 || clear) && /(?:\band|,|\bthen)\s*$/i.test(before) && /^\s*(?:the|some|all)\b/i.test(after);
      if (!given && !told && !does && !listed) return;
      const task = given ? taskIn(given[1]) : taskIn(after);
      if (site === here) { clear = true; mine ||= task; return; }
      if (told || (given && /\b(leave|assign|hand)\b/i.test(given[0]))) clear = true;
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
  function follow({ steps, at }, list) {
    const done = steps.slice(0, at + 1).map((s) => ({ ...s }));
    const rest = steps.slice(at + 1).map((s) => ({ ...s }));
    let from = 0;
    for (const { site, task } of list) {
      if (site === (rest[from - 1] || done.at(-1)).site) continue; // to itself
      const i = rest.findIndex((s, n) => n >= from && s.site === site);
      if (i >= 0) {
        if (task) rest[i].task = task;
        from = i + 1;
      } else if (done.length + rest.length < MAX_STEPS) {
        const end = rest.findIndex((s) => s.last);
        from = end < 0 ? rest.length : end;
        rest.splice(from++, 0, { site, task });
      }
    }
    if (rest.length && !rest.at(-1).last) { // the one that put it together wants more to be done, so it does that again afterwards
      delete done.at(-1).last;
      rest.push({ site: steps[0].site, last: true });
    }
    const next = merge(rest);
    if (next[0]?.site === done.at(-1).site) next.shift(); // nobody is given work by itself
    return [...done, ...next];
  }

  /** "ChatGPT ✓ → Claude → Gemini → ChatGPT". `at` is the step that is going on. */
  const line = ({ steps, at }) => steps.map((s, i) => `${NAME[s.site]}${i < at ? ' ✓' : i === at ? ' …' : ''}`).join(' → ');

  // Break up any [[ ]], so an old text can never look like a search command.
  const safe = (s) => String(s).replace(/\[(?=\[)/g, '[ ');
  const short = (s, n) => (s.length > n ? `${s.slice(0, n)}…` : s);

  /** The message for the assistant whose turn it is. */
  function compose({ goal, steps, at, files = [], note = '' }) {
    const step = steps[at];
    const before = steps.slice(0, at);
    const by = NAME[before.at(-1)?.site] || 'The assistant before you';
    const first = NAME[steps[0].site];
    const next = steps[at + 1];
    return [
      'I am building something with several AI assistants, one after another. Everything you need is in this message, so do not search my other chats.',
      `This is what I asked for at the start${/\b(you|your|u)\b/i.test(goal) && steps[0].site !== step.site ? ` (“you” means ${first} there)` : ''}: “${safe(short(goal, 1500))}”`,
      before.length ? `Done so far: ${before.map((s) => `${NAME[s.site]}${s.task ? ` (${safe(s.task)})` : ''}`).join(', ')}.` : '',
      step.last ? `Your part now: put everything together. Check that all parts fit, fix what does not, and give me the complete result.${step.task ? ` ${by} adds: “${safe(step.task)}”` : ''}`
        : `Your part now: ${step.task ? safe(step.task) : 'the most useful next part. Decide what that is from what is already there'}.`,
      step.last ? '' : 'Do only this part. Keep the names, ids and classes that are already used, and give complete files, not only the changes.',
      next ? `When your part is done, end your answer with this line, so that my browser extension can pass the work on. Change the words after the colon to what ${NAME[next.site]} has to know:\n[[next ${next.site}: ${safe(next.last ? 'put everything together' : next.task || 'the next part').replace(/[\]\n]/g, ' ')}]]` : '',
      files.length ? `Attached files so far: ${files.map((f) => `${safe(f.name)}${NAME[f.by] ? ` (from ${NAME[f.by]})` : ''}`).join(', ')}` : '',
      note ? `What ${by} said last, for reference:\n[start]\n${safe(note).replace(/\[(?=(?:start|end)\])/gi, '[ ')}\n[end]` : '',
    ].filter(Boolean).join('\n');
  }

  return { plan, codes, follow, line, compose, MARK, NAME };
})();
