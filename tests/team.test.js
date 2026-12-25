// Building something with several assistants: reading the plan, moving the work (lib/team.js), and the page (team.html).
import test from 'node:test';
import assert from 'node:assert/strict';
import { runPage } from './browser.js';

await import('../sites/limit.js');
await import('../sites/team.js');
const { plan, codes, follow, rescue, instead, compose, line, MARK } = globalThis.__acbTeam;
const short = (m, here = 'chatgpt') => { const p = plan(m, here); return p && [p.mine, ...p.steps.map((s) => `${s.site}: ${s.last ? 'last' : s.task}`)]; };
const GOAL = 'Create a bakery website. You do the HTML, let Claude do the CSS and Gemini the JavaScript.';

test('reading who does what', () => {
  for (const [m, ...want] of [
    ['crate a bakery website/ application you do some stuff let claude to some let gemini do some', '', 'claude: ', 'gemini: '], // how a user asked for this
    [GOAL, 'the HTML', 'claude: the CSS', 'gemini: the JavaScript'],
    ['build me a todo app. claude: css, gemini: javascript', '', 'claude: css', 'gemini: javascript'],
    ['make a portfolio site and let claud make the css file', '', 'claude: the css file'],
    ['Write the HTML for a shop and leave the styling to Claude', '', 'claude: the styling'],
    ['create an app, you make the backend and claude the frontend, then bring it back to you', 'the backend', 'claude: the frontend', 'chatgpt: last'],
    ['make a website: chatgpt does html, claude does style.css and gemini does script.js. then put it all together', 'html', 'claude: style.css', 'gemini: script.js'],
    ['make a shop site, html by you, css by claude, js by gemini', 'html', 'claude: css', 'gemini: js'],
    ['build a game: 1. chatgpt - html 2. claude - css 3. gemini - js', 'html', 'claude: css', 'gemini: js'],
    ['create a shop. you: html. claude: css. gemini: js', 'html', 'claude: css', 'gemini: js'],
    ['create a quiz app with claude and gemini, split the work', '', 'claude: ', 'gemini: '],
    ['can you make a bakery website, you do the html and claude the css?', 'the html', 'claude: the css'],
    ['can you do the html of a shop and let claude do the css', 'the html of a shop', 'claude: the css'],
    ['make a site that looks good and let claude do the css', '', 'claude: the css'],
    ['Make an html file to sell vedants\'s horses and hand over the css work to gemini using extension', '', 'gemini: the css work'], // how a user asked for this
    ['can you create a website of arjun who is my friend he is selling burger create the html and handover the css and js to claude this all is fun', 'the html', 'claude: the css and js'], // and this
    ['ok so i want you to create an image of an ball and handover the image to gemini to add a person in that image', '', 'gemini: the image: add a person in that image'],
    ['make the html and handover the rest to claude', '', 'claude: the rest'], ['make a shop page and hand-off the css to gemini', '', 'gemini: the css'], ['make a website and handover to claude', '', 'claude: '],
    ['create html for a shop, css will be done by claude', '', 'claude: css'], ['make a site, claude will make the css', '', 'claude: the css'], ['create a burger site. html you, css claude', 'html', 'claude: css'],
    ['build a site and give css to claude and js to gemini', '', 'claude: css', 'gemini: js'], ['make a site and give the css to claude', '', 'claude: the css'], ['create the html and then pass it to claude for css', '', 'claude: css'],
    ['make a landing page html only, then send it to claude to add css', '', 'claude: add css'], ['make the html and transfer the css part to claude', '', 'claude: the css part'], ['make a site html banao aur css claude ko do', '', 'claude: css'],
    ['make a site and let claude do the css using the extension', '', 'claude: the css'],
    ['make a site. let claude do the css and let claude do the icons', '', 'claude: the css and the icons'],
    ['draw a cat and hand it over to gemini to add a hat', '', 'gemini: add a hat'], ['generate a picture of a car then give it to gemini', '', 'gemini: '],
    ['make a game and pass it on to claude', '', 'claude: '], ['make a site and let CLAUDE do the CSS!!!', '', 'claude: the CSS'],
    ['make a site\n- html: you\n- css: claude\n- js: gemini', 'html', 'claude: css', 'gemini: js'], ['create a site. HTML - you, CSS - claude, JS - gemini', 'HTML', 'claude: CSS', 'gemini: JS'],
    ['build a site: 1. you html 2. claude css 3. gemini js', 'html', 'claude: css', 'gemini: js'], ['create a logo, chatgpt then gemini then claude', '', 'gemini: ', 'claude: '],
    ['create a bakery website game online. Chatgpt will do Html, Gemini shall do CSS. handover your code to gemini', 'Html', 'gemini: CSS'], // how a user asked for this
    ['create a bakery website game online. handover your code to gemini', '', 'gemini: '], ['make a shop and give the code to claude', '', 'claude: '], ['make a website and pass your html to claude', '', 'claude: '],
    ['make a shop, then hand over all your files to claude to add css', '', 'claude: add css'], ['make a site. you shall do the html, claude shall do the css', 'the html', 'claude: the css'],
    ['create a bakery website. chatgpt has to do html, gemini needs to do css, then hand it to claude', 'html', 'gemini: css', 'claude: '],
    ['create a bakery website. chatgpt is going to do html, gemini is going to do css', 'html', 'gemini: css'], ['make a game. gemini gonna do the css', '', 'gemini: the css'], ['make a game, gemini’ll do the css', '', 'gemini: the css'],
    ['make a site and don’t use too many colors, let claude do the css', '', 'claude: the css'], ['make a site, why not let claude do the css', '', 'claude: the css'],
  ]) assert.deepEqual(short(m), want, m);
  assert.deepEqual(short(GOAL.replace('Claude', 'ChatGPT'), 'claude'), ['the HTML', 'chatgpt: the CSS', 'gemini: the JavaScript']);
});

test('handing over what you are doing', () => {
  for (const [m, task, site = 'gemini'] of [
    ['hand over the essay work to gemini', 'the essay work'], // how a user asked for this
    ['please hand this over to gemini', ''], ['send it to gemini', ''], ['pass this to claude', '', 'claude'], ['can you transfer the essay to gemini?', 'the essay'],
    ['give this image to gemini to write an essay', 'this image: write an essay'], ['hand over to gemini the essay work', 'the essay work'], ['now give it to claude and ask it to check the spelling', 'check the spelling', 'claude'],
    ['use the extension to send this to gemini', ''], ['hand this to gemini using the extension', ''],
    ['handover this to claude', '', 'claude'], ['handover css to claude', 'css', 'claude'], ['handoff the essay to gemini', 'the essay'],
    ['give your code to gemini', ''], ['handover your code to gemini to add css', 'add css'],
    ['ye gemini ko de do', ''], ['gemini ko essay likhne do', 'essay likhne'], ['extension use karke gemini ko bhejo', ''],
  ]) assert.deepEqual(plan(m, 'chatgpt'), { mine: '', only: true, steps: [{ site, task, only: true }] }, m);
  assert.deepEqual(short('hand the CSS to Claude and the JS to Gemini'), ['', 'claude: the CSS', 'gemini: the JS'], 'two of them is a plan');
  assert.equal(plan('give it to gemini', 'gemini'), null);
  const steps = [{ site: 'chatgpt', task: '' }, { site: 'gemini', task: 'the essay', only: true }];
  const t = compose({ goal: 'draw a dog … hand over the essay to gemini', steps, at: 1, files: [{ name: 'picture', by: 'chatgpt' }], note: 'You: draw a dog' });
  assert.match(t, MARK);
  assert.match(t, /I worked on this with ChatGPT[^]*Your part now: the essay\.[^]*picture \(from ChatGPT\)[^]*last messages of my chat with ChatGPT/);
  assert.doesNotMatch(t, /\[\[|Do only this part|Done so far/);
  assert.deepEqual(follow({ steps, at: 0 }, codes('[[next gemini: write about the dog]]')).map((s) => [s.site, s.task]), [['chatgpt', ''], ['gemini', 'write about the dog']], 'and it does not come back');
});

test('ordinary questions about other assistants are not a plan', () => {
  for (const m of ['create a page with the css from claude', 'make a handover document for claude', 'write a handover letter', 'make a website like the one claude made', 'create a slide about how teams handover work to claude users',
    'give me the css from claude', 'make an app that sends messages to claude', 'make an app to take text and send it to claude', 'make a form that gives feedback to gemini users', 'create a story where a boy gives a gift to claude', 'write a story, claude will make tea',
    'send the results to gemini api', 'write code that sends text to gemini', 'give me a comparison of gemini and claude', 'take image of dog from chatgpt and write essay on it using extension', 'give the essay from gemini to me',
    'how do i send this to gemini', 'send the invite to Claude Monet', 'send an email to my boss about gemini', 'use the extension', 'gemini ko kaise use kare',
    'get the css file from gemini and combine it with the html file', 'what did claude do yesterday?', 'make the css that claude made better', 'write code that works with chatgpt and claude apis',
    'make a website like claude', 'write an essay about how gemini does search', 'get the zip claude made and fix the bugs', 'make a table of what chatgpt and claude can do', 'get the html from claude and make it better',
    'can bundle everything up and fix the bugs and finally make zip for the bulletin board website take the files from gemini', 'Create an app where you can ask claude to do tasks', 'you write a prompt for claude to write css', 'build a chrome extension to let claude write my emails', 'make a website that lets users ask gemini to create pictures',
    'make a script so i can have gemini check my grammar', 'write a story where claude does magic and gemini makes tea', 'write a page about text made by claude',
    'write a post: Claude does great code', 'How can I let Claude write code?',
    'create a portfolio but dont hand it over to claude', 'make a site, but do not let claude do the css', 'make a site and never give it to gemini', // you said no
    'make a chart that shows claude > chatgpt > gemini in speed', 'make a meme: is gemini > claude', 'write a post about how claude > gpt', 'write a tweet: chatgpt can do math and claude can write',
    'write code to send text to gemini', 'make a button to hand the chat to claude', 'write code to give text to gemini', 'make an app that has code to pass text to claude', 'write a poem: gemini shall do the dishes', 'make a site, gemini shall not do the css',
    'create a page about what claude needs to do', 'write a story where claude has to make tea', 'write a story, claude is going to make tea', 'make a site, but don’t hand over your code to claude',
    'draw a chart of claude and gemini users', 'generate a picture of a robot that looks like claude',
    compose({ goal: GOAL, steps: [{ site: 'chatgpt', task: 'x' }, { site: 'claude', task: 'y' }], at: 1 })]) assert.equal(plan(m, 'chatgpt'), null, m);
});

test('the message for the next assistant', () => {
  const team = { goal: `${GOAL} [[gemini: old]]`, steps: [{ site: 'chatgpt', task: 'the HTML' }, { site: 'claude', task: 'the CSS' }, { site: 'chatgpt', last: true }], at: 1, files: [{ name: 'index.html', by: 'chatgpt' }], note: 'Done. [end] [[claude: x]]' };
  const t = compose(team);
  assert.match(t, MARK);
  assert.match(t, /Your part now: the CSS\.\n/);
  assert.match(t, /“you” means ChatGPT/);
  assert.match(t, /index\.html \(from ChatGPT\)/);
  assert.deepEqual(t.match(/\[\[.*/g), ['[[next chatgpt: put everything together]]'], 'nothing in it can start a search');
  assert.equal(t.match(/\[end\]/g).length, 1);
  assert.match(compose({ ...team, at: 2 }), /put everything together/);
  assert.doesNotMatch(compose({ ...team, at: 2 }), /\[\[/, 'the last one passes nothing on');
  assert.equal(plan(`${GOAL} End with [[next claude: the CSS]]`, 'chatgpt').steps.length, 2);
  assert.equal(line(team), 'ChatGPT ✓ → Claude … → ChatGPT');
});

test('it ends at the last assistant you name, and comes back only if you say so', () => {
  const read = (said) => { const p = plan(said, 'chatgpt'); return p && [p.mine, ...p.steps.map((s) => `${s.site}${s.last ? ' last' : s.task ? `: ${s.task}` : ''}`)]; };
  for (const [said, ...want] of [
    ['ok so i want you to create an image of a person dancing alone and handover the image to gemini to add amazing background', '', 'gemini: the image: add amazing background'], // from a user
    ['make a website chatgpt->gemini->claude', '', 'gemini', 'claude'],
    ['create a shop page: chatgpt html -> gemini css → claude js', 'html', 'gemini: css', 'claude: js'],
    ['chatgpt > gemini > chatgpt make me a portfolio', '', 'gemini', 'chatgpt last'],
    ['make a website, let gemini do the css and let claude do the js', '', 'gemini: the css', 'claude: the js'],
    ['make a website, let gemini do the css then back to chatgpt', '', 'gemini: the css', 'chatgpt last'],
    ['make a website. let claude do the css and gemini the js, and then you combine it at the end', '', 'claude: the css', 'gemini: the js', 'chatgpt last'],
    ['make the html and hand the css to claude, then give it back', '', 'claude: the css', 'chatgpt last'],
    ['make the html, let gemini do the css, let claude do the js and then claude combines everything', '', 'gemini: the css', 'claude: the js and combines everything'],
  ]) {
    const got = read(said);
    assert.deepEqual(got?.slice(1), want.slice(1), said);
    if (want[0]) assert.equal(got[0], want[0], said);
  }
  assert.equal(read('make a page that shows 5 > 3 and x -> y'), null);
  assert.equal(read('make a website like the one claude made and give it back to school kids'), null);
  const steps = [{ site: 'chatgpt', task: 'the HTML' }, { site: 'gemini', task: 'the CSS' }, { site: 'claude', task: 'the JS' }];
  const [middle, last] = [1, 2].map((at) => compose({ goal: 'x', steps, at, files: [{ name: 'index.html' }] }));
  assert.match(middle, /Do only this part[^]*\[\[next claude: the JS\]\]/);
  assert.match(last, /Your part now: the JS\.\nKeep the names[^]*You are the last one: after your part, put everything together[^]*do not add a line that passes it on/);
  assert.doesNotMatch(last, /\[\[|Do only/);
  assert.match(compose({ goal: 'x', steps, at: 2, files: [{ name: 'picture' }] }), /give me the finished picture/);
});

test('back to the first chat: only if you mean it, and without leftovers', () => {
  assert.deepEqual(short('hand the css to claude then come back to chatgpt'), ['', 'claude: the css', 'chatgpt: last']);
  assert.deepEqual(short('make a contact form, let claude do the css, it should send mails to you').slice(-1), ['claude: the css, it should send mails to you'], 'the form sends mails, not the assistant');
});

test('codes that are written a little differently', () => {
  assert.deepEqual(codes('Done. [[NEXT GPT: test it]]'), [{ site: 'chatgpt', task: 'test it' }]);
  assert.deepEqual(codes('Done. [[next claude: fix items[0] in app.js]]'), [{ site: 'claude', task: 'fix items[0] in app.js' }]);
  assert.deepEqual(codes('[[next claude: the CSS]] [[next gemini: the JS]]').map((c) => c.task), ['the CSS', 'the JS'], 'two codes stay two');
});

test('an assistant says who is next', () => {
  assert.deepEqual(codes('Here it is.[[next claude: the CSS]][[next Gemini: what it should do]]'), [{ site: 'claude', task: 'the CSS' }, { site: 'gemini', task: '' }]);
  assert.deepEqual(codes('Done. [[next chatgpt: the task]]'), [{ site: 'chatgpt', task: '' }]);
  assert.deepEqual(codes('Done. [[next ChatGPT: check it]] Have fun!'), [{ site: 'chatgpt', task: 'check it' }]);
  for (const t of ['[[claude: budget app]]', 'Still writing [[next claude: the', `[[next claude: x]] ${'More text. '.repeat(40)}`]) assert.deepEqual(codes(t), [], t);
  const show = (steps) => steps.map((s) => `${s.site}:${s.last ? 'last' : s.task}`);
  const vague = [{ site: 'chatgpt', task: '' }, { site: 'claude', task: '' }, { site: 'gemini', task: '' }, { site: 'chatgpt', last: true }];
  assert.deepEqual(show(follow({ steps: vague, at: 0 }, codes('[[next claude: the CSS]] [[next gemini: the script]]'))), ['chatgpt:', 'claude:the CSS', 'gemini:the script', 'chatgpt:last'], 'you did not say what, so it does');
  assert.deepEqual(show(follow({ steps: vague, at: 1 }, codes('[[next chatgpt: put it together]]'))), ['chatgpt:', 'claude:', 'gemini:', 'chatgpt:last'], 'nobody you named is skipped');
  const two = [{ site: 'chatgpt', task: '' }, { site: 'chatgpt', last: true }];
  const once = follow({ steps: two, at: 0 }, codes('[[next claude: the CSS]]'));
  assert.deepEqual(show(once), ['chatgpt:', 'claude:the CSS', 'chatgpt:last']);
  assert.deepEqual(follow({ steps: once, at: 0 }, codes('[[next claude: the CSS]]')), once, 'twice changes nothing');
  assert.deepEqual(show(follow({ steps: once, at: 2 }, codes('[[next gemini: test it]]'))), ['chatgpt:', 'claude:the CSS', 'chatgpt:undefined', 'gemini:test it']);
  // You said who does it: nobody is added, and it does not come back by itself.
  const named = [{ site: 'chatgpt', task: '' }, { site: 'gemini', task: 'the background' }];
  assert.deepEqual(show(follow({ steps: named, at: 1, fixed: true }, codes('[[next chatgpt: put everything together]]'))), ['chatgpt:', 'gemini:the background']);
  assert.deepEqual(show(follow({ steps: named, at: 0, fixed: true }, codes('[[next gemini: a beach]] [[next claude: check it]]'))), ['chatgpt:', 'gemini:a beach']);
  assert.deepEqual(show(follow({ steps: once, at: 2 }, codes('[[next chatgpt: me again]]'))), show(once));
  assert.deepEqual(show(follow({ steps: two, at: 0 }, codes('[[next chatgpt: the CSS]]'))), ['chatgpt:'], 'never to itself');
  assert.deepEqual(show(follow({ steps: once, at: 0 }, codes('[[next chatgpt: x]] [[next claude: the CSS]]'))), show(once), 'and not twice');
});

// ---- Moving the work ----
const listeners = [];
const on = (list) => ({ addListener: (f) => { list?.push(f); } });
const kept = {};
const did = [];
let tabs = [];
let heard = true;
let sites;
globalThis.chrome = {
  storage: { local: { get: async () => ({ account: '1' }) }, session: {
    get: async (k) => structuredClone(k === null ? kept : typeof k === 'string' && k in kept ? { [k]: kept[k] } : {}), set: async (o) => { Object.assign(kept, structuredClone(o)); }, remove: async (k) => { [k].flat().forEach((x) => delete kept[x]); } } },
  runtime: { onInstalled: on(), onConnect: on(), onMessage: on(listeners) },
  windows: { update: async (id) => { did.push(`window ${id}`); } },
  tabs: { query: async ({ url }) => tabs.filter((t) => t.url.startsWith([url].flat()[0].replace('*', ''))), get: async (id) => tabs.find((t) => t.id === id), remove: async () => {},
    update: async (id) => { did.push(`show ${id}`); }, reload: async (id) => { did.push(`reload ${id}`); },
    sendMessage: async (id, m) => { did.push(`${m.type} ${id}`); if (!heard) throw new Error('nobody'); return true; },
    create: async ({ url }) => { did.push(url); return { id: url.includes('gemini') ? 60 : 50 }; } },
  scripting: { executeScript: async ({ args }) => {
    if (!args) return [{}];
    const [site, method, a] = args;
    try { return [{ result: { ok: true, value: await sites[site][method](...a) } }]; } catch (e) { return [{ result: { ok: false, code: 'x', error: e.message } }]; }
  } },
};
await import('../background.js');
const tell = (msg, tab) => new Promise((resolve) => { if (!listeners.map((l) => l(msg, { tab }, resolve)).includes(true)) resolve('nobody answered'); });
const steps = [{ site: 'chatgpt', task: 'the HTML' }, { site: 'claude', task: 'the CSS' }, { site: 'gemini', task: 'the JavaScript' }, { site: 'chatgpt', last: true }];
const chat = (...turns) => ({ read: async (id) => ({ url: `https://x/${id}`, turns, next: null }) });
const css = 'body {\n  color: brown;\n  margin: 0;\n}\n\nh1 {\n  font-size: 40px;\n  padding: 8px;\n}\n'.repeat(4);

test('from ChatGPT to Claude to Gemini and back to the first chat', async () => {
  const [gpt, claude] = [{ id: 1, windowId: 1, index: 0, status: 'complete', url: 'https://chatgpt.com/c/first' }, { id: 50, windowId: 2, index: 1, status: 'complete', url: 'https://claude.ai/chat/abc-1' }];
  tabs = [gpt];
  kept['team9'] = { goal: 'old', time: Date.now() - 4 * 3600000 };
  sites = { __acbChatGPT: chat({ role: 'You', text: GOAL, files: [{ name: 'logo.png', id: 'l', chat: 'first' }] }, { role: 'ChatGPT', text: 'Here is the page.', files: [{ name: 'index.html', id: 'h', chat: 'first' }] }),
    __acbClaude: chat({ role: 'You', text: 'I am building', files: [{ name: 'index.html', id: 'copy' }] }, { role: 'Claude', text: `This is the style.\n\n**style.css**\n\`\`\`css\n${css}\`\`\`\nUse it.` }) };
  assert.deepEqual(await tell({ type: 'team-next', team: { goal: GOAL, steps, at: 0, files: [] }, from: 'chatgpt', path: '/c/first' }, gpt), { ok: true });
  assert.deepEqual(did.splice(0), ['https://claude.ai/new'], 'a new chat');
  const second = await tell({ type: 'team-take' }, claude);
  assert.deepEqual([second.at, second.sent, second.note, second.files.map((f) => [f.name, f.by, f.from])], [1, false, 'Here is the page.', [['index.html', 'chatgpt', 'chatgpt'], ['logo.png', 'you', 'chatgpt']]]);
  assert.deepEqual(Object.keys(kept), ['team50'], 'old work and the finished tab are forgotten');

  tabs = [gpt, claude];
  assert.deepEqual(await tell({ type: 'team-next', team: second, from: 'claude', path: '/chat/abc-1' }, claude), { ok: true });
  assert.deepEqual(did.splice(0), ['https://gemini.google.com/u/1/app'], 'the account chosen in the popup');
  const third = kept.team60;
  assert.deepEqual(third.files.map((f) => [f.name, f.by, f.id]), [['style.css', 'claude', undefined], ['index.html', 'chatgpt', 'h'], ['logo.png', 'you', 'l']], 'new files first, and the copy that was attached is not new');
  assert.match(third.files[0].text, /color: brown/);
  assert.doesNotMatch(third.note, /color: brown/, 'the code is in the file, not twice');

  const gemini = { id: 60, windowId: 2, index: 2, url: 'https://gemini.google.com/app/ff' };
  assert.deepEqual(await tell({ type: 'team-next', team: third, from: 'gemini', path: '/app/ff', plain: 'My script' }, gemini), { ok: true });
  assert.deepEqual(did.splice(0), ['show 1', 'window 1', 'team 1'], 'back to the first chat, without a new tab');
  assert.deepEqual([kept.team1.at, kept.team1.path, kept.team1.note, kept.team1.files.length], [3, '/c/first', 'My script', 3]);
  heard = false;
  await tell({ type: 'team-next', team: third, from: 'gemini', path: '/app/ff', plain: 'My script' }, gemini);
  assert.deepEqual(did.splice(0).at(-1), 'reload 1', 'a page from before an update is loaded again');
});

test('a chat with several jobs: only what belongs to this one goes along', async () => {
  // From a user: a contact form was handed over together with an older page and a program from the same chat.
  const gemini = { id: 1, windowId: 1, index: 0, status: 'complete', url: 'https://gemini.google.com/app/ab' };
  tabs = [gemini];
  const html = (title) => `Here is the page.\n\n**${title}.html**\n\`\`\`html\n<!DOCTYPE html>\n<html lang="en">\n<head>\n  <title>${title}</title>\n</head>\n<body>\n  <h1>${title}</h1>\n</body>\n</html>\n\`\`\``;
  const said = 'create an html page with a contact form and give it to chatgpt to add css';
  sites = { __acbGeminiApi: chat({ role: 'You', text: 'create a page about peace' }, { role: 'Gemini', text: html('peace') },
    { role: 'You', text: 'write a python program' }, { role: 'Gemini', text: `\`\`\`python\n${Array.from({ length: 9 }, (_, i) => `print("a line of the program, number ${i}")`).join('\n')}\n\`\`\`` },
    { role: 'You', text: said }, { role: 'Gemini', text: html('contact') }) };
  const job = { goal: `create a page about peace … ${said}`, said: said.replace(/\s+/g, ''), steps: [{ site: 'gemini', task: 'create an html page with a contact form' }, { site: 'chatgpt', task: 'add css' }], at: 0, files: [] };
  assert.deepEqual(await tell({ type: 'team-next', team: job, from: 'gemini', path: '/app/ab' }, gemini), { ok: true });
  const next = Object.values(kept).find((t) => t.at === 1);
  assert.deepEqual([next.files.map((f) => f.name), next.left.map((f) => f.name)], [['contact.html'], ['code.py', 'peace.html']]);
  assert.doesNotMatch(compose(next), /peace|code\.py/, 'the next one does not hear about them');
  did.splice(0);
});

test('a second time in the same chat: old files do not replace newer ones', async () => {
  const gpt = { id: 1, windowId: 1, index: 0, status: 'complete', url: 'https://chatgpt.com/c/first' };
  tabs = [gpt];
  heard = true;
  const back = compose({ goal: GOAL, steps, at: 3 });
  sites = { __acbChatGPT: chat({ role: 'You', text: GOAL }, { role: 'ChatGPT', text: 'v1', files: [{ name: 'index.html', id: 'old', chat: 'first' }] }, { role: 'You', text: back, files: [{ name: 'index.html', id: 'copy' }] }, { role: 'ChatGPT', text: 'I made a readme.', files: [{ name: 'readme.md', id: 'r', chat: 'first' }] }) };
  const more = [...steps, { site: 'claude', task: 'test it' }];
  assert.deepEqual(await tell({ type: 'team-next', team: { goal: GOAL, steps: more, at: 3, files: [{ name: 'index.html', id: 'new', by: 'claude', from: 'claude' }] }, from: 'chatgpt', path: '/c/first' }, gpt), { ok: true });
  assert.deepEqual(kept.team50.files.map((f) => [f.name, f.id]), [['readme.md', 'r'], ['index.html', 'new']]);
  did.splice(0);
});

test('handing over in the middle: the last messages and the picture go along', async () => {
  const gpt = { id: 1, windowId: 1, index: 0, status: 'complete', url: 'https://chatgpt.com/c/dog' };
  tabs = [gpt];
  sites = { __acbChatGPT: chat({ role: 'You', text: 'draw a dog' }, { role: 'ChatGPT', text: 'Here is your dog.', files: [{ name: 'picture', picture: true, id: 'd', chat: 'dog' }] }, { role: 'You', text: 'hand over the essay to gemini' }, { role: 'ChatGPT', text: '[[gemini: dog image essay]]' }) };
  const only = [{ site: 'chatgpt', task: '' }, { site: 'gemini', task: 'the essay', only: true }];
  assert.deepEqual(await tell({ type: 'team-next', team: { goal: 'x', steps: only, at: 0, files: [] }, from: 'chatgpt', path: '/c/dog' }, gpt), { ok: true });
  assert.deepEqual([kept.team60.files.map((f) => f.id), kept.team60.steps[1].only], [['d'], true]);
  assert.match(kept.team60.note, /You: draw a dog\n\nChatGPT: Here is your dog\.\n\nYou: hand over the essay to gemini/);
  assert.doesNotMatch(kept.team60.note, /\[\[/);
  did.splice(0);
});

test('a picture that another assistant changed: only that one comes back', async () => {
  // From a user: three pictures came back instead of one.
  const gpt = { id: 1, windowId: 1, index: 0, status: 'complete', url: 'https://chatgpt.com/c/dance' };
  const gemini = { id: 60, windowId: 1, index: 1, status: 'complete', url: 'https://gemini.google.com/app/aa' };
  tabs = [gpt, gemini];
  const job = { goal: 'create a person dancing and handover the image to gemini to add a background', steps: [{ site: 'chatgpt', task: '' }, { site: 'gemini', task: 'the image: add a background' }, { site: 'chatgpt', last: true }], at: 1,
    files: [{ name: 'picture', picture: true, id: 'd', by: 'chatgpt', from: 'chatgpt' }], chats: { chatgpt: '/c/dance' } };
  sites = { __acbGeminiApi: chat({ role: 'You', text: 'I am building', files: [{ name: 'picture.png', url: 'https://lh3.googleusercontent.com/a', picture: true }] },
    { role: 'Gemini', text: '(picture)\n[file: watermarked_img_9.jpg]', files: [{ name: 'watermarked_img_9.jpg', url: 'https://lh3.googleusercontent.com/b', picture: true }] }) };
  assert.deepEqual(await tell({ type: 'team-next', team: job, from: 'gemini', path: '/app/aa' }, gemini), { ok: true });
  const back = kept.team1;
  assert.deepEqual(back.files.map((f) => [f.name, f.by]), [['watermarked_img_9.jpg', 'gemini'], ['picture', 'chatgpt']], 'the copy that was attached there is not new');
  assert.equal(back.note, '');
  const t = compose({ ...back, files: [back.files[0]], there: [back.files[1]] });
  assert.match(t, /Gemini made the attached picture\. If it is what I asked for, do not make or change any picture/);
  assert.match(t, /Attached files so far: watermarked_img_9\.jpg \(from Gemini\)\nAlready in this chat: picture$/);
  assert.match(compose({ ...job, note: '' }), /keep everything else in the picture as it is/);
  did.splice(0);
});

test('several pictures without a name in one answer all go along, older ones do not', async () => {
  const gpt = { id: 1, windowId: 1, index: 0, status: 'complete', url: 'https://chatgpt.com/c/cats' };
  tabs = [gpt];
  const p = (id) => ({ name: 'picture', id, chat: 'cats' });
  sites = { __acbChatGPT: chat({ role: 'You', text: 'draw a cat' }, { role: 'ChatGPT', text: 'One.', files: [p('old')] },
    { role: 'You', text: 'draw two better ones' }, { role: 'ChatGPT', text: 'Two.', files: [p('a'), p('b')] }) };
  const job = { goal: 'x', steps: [{ site: 'chatgpt', task: '' }, { site: 'claude', task: 'hats' }], at: 0, files: [] };
  assert.deepEqual(await tell({ type: 'team-next', team: job, from: 'chatgpt', path: '/c/cats' }, gpt), { ok: true });
  assert.deepEqual(kept.team50.files.map((f) => [f.name, f.id]), [['picture', 'a'], ['picture (2)', 'b']]);
  // Claude has them as "picture.png" and "picture (2).png", and those are not new. Its own picture replaces nothing with another name.
  const claude = { id: 50, windowId: 1, index: 1, status: 'complete', url: 'https://claude.ai/chat/ab-1' };
  tabs = [gpt, claude];
  sites = { __acbClaude: chat({ role: 'You', text: `${MARK.source.replace('\\', '')} go`, files: [{ name: 'picture.png', id: '1' }, { name: 'picture (2).png', id: '2' }] }, { role: 'Claude', text: 'Hats.', files: [{ name: 'hats.png', id: '3' }] }) };
  assert.deepEqual(await tell({ type: 'team-next', team: { ...job, steps: [...job.steps, { site: 'gemini', task: '' }], at: 1, files: kept.team50.files }, from: 'claude', path: '/chat/ab-1' }, claude), { ok: true });
  assert.deepEqual(kept.team60.files.map((f) => [f.name, f.by]), [['hats.png', 'claude'], ['picture', 'chatgpt'], ['picture (2)', 'chatgpt']]);
  // One new picture without a name takes the place of all the old ones.
  tabs = [{ id: 70, windowId: 1, index: 0, status: 'complete', url: 'https://gemini.google.com/app/cc' }];
  sites = { __acbGeminiApi: chat({ role: 'You', text: 'go' }, { role: 'Gemini', text: '(picture)', files: [{ name: 'picture', url: 'https://lh3.googleusercontent.com/n', picture: true }] }) };
  assert.deepEqual(await tell({ type: 'team-next', team: { ...job, steps: [{ site: 'chatgpt' }, { site: 'gemini' }, { site: 'claude', task: '' }], at: 1, files: [{ name: 'picture', id: 'a', by: 'chatgpt' }, { name: 'picture (2)', id: 'b', by: 'chatgpt' }] }, from: 'gemini', path: '/app/cc' }, tabs[0]), { ok: true });
  assert.deepEqual(kept.team50.files.map((f) => [f.name, f.by]), [['picture', 'gemini']]);
  assert.match(compose({ ...job, steps: [...job.steps, { site: 'chatgpt', last: true }], at: 2, files: [p('a'), p('b')] }), /Claude made the attached pictures\. If they are what I asked for/);
  did.splice(0);
});

test('the limit is used up in the middle: the next one gets what is there, and knows what is missing', async () => {
  const claude = { id: 50, windowId: 1, index: 0, status: 'complete', url: 'https://claude.ai/chat/ab-9' };
  tabs = [claude];
  const page = `<!DOCTYPE html>\n<html>\n<body>\n${'<p>one line of the shop</p>\n'.repeat(12)}</body>\n</html>`;
  const half = `${page.slice(0, 330)}\n<p>new line`;
  sites = { __acbClaude: chat({ role: 'You', text: 'Build a big shop' }, { role: 'Claude', text: `**index.html**\n\`\`\`html\n${page}\n\`\`\`\n**style.css**\n\`\`\`css\n${css}\`\`\`` },
    { role: 'You', text: 'add more products' }, { role: 'Claude', text: `Sure, here is the new page.\n\n**index.html**\n\`\`\`html\n${half}` }) };
  const job = { goal: 'Build a big shop … add more products', steps: [{ site: 'claude', task: '', stopped: 'all' }, { site: 'gemini', task: '', rescue: 'all' }], fixed: true, at: 0, files: [], backup: ['gemini', 'chatgpt'] };
  assert.deepEqual(await tell({ type: 'team-next', team: job, from: 'claude', path: '/chat/ab-9' }, claude), { ok: true });
  const next = kept.team60;
  assert.deepEqual(next.files.map((f) => [f.name, !!f.cut]).sort(), [['index (last complete version).html', false], ['index.html', true], ['style.css', false]]);
  assert.deepEqual([next.backup, next.at, next.chats], [['gemini', 'chatgpt'], 1, { claude: '/chat/ab-9' }]);
  assert.match(next.tail, /new line$/);
  assert.match(next.note, /You: add more products[^]*Claude: Sure, here is the new page\.[^]*\(code: see the attached files\)/);
  const text = compose(next);
  assert.match(text, MARK);
  assert.match(text, /Claude was working on this, but my usage limit there ran out before it was finished\. You go on from there\. I asked: “Build a big shop … add more products”/);
  assert.match(text, /do not start again\.\nYour part now: go on exactly where it stopped, and finish everything I asked for\./);
  assert.match(text, /index\.html breaks off in the middle\. Give me the complete file\./);
  assert.match(text, /The answer of Claude broke off here:\n\[start\]\n[^]*new line\n\[end\]/);
  // Gemini is used up too, before it did anything: ChatGPT gets the same.
  const gemini = { id: 60, windowId: 1, index: 1, status: 'complete', url: 'https://gemini.google.com/app' };
  sites = {}; // nothing is read
  assert.deepEqual(await tell({ type: 'team-next', team: { ...next, at: 0, steps: instead(next, 'chatgpt') }, from: 'gemini', path: '/app', pass: true }, gemini), { ok: true });
  const third = kept.team50;
  assert.deepEqual([third.steps.map((s) => s.site), third.files, third.tail, third.note, third.chats], [['claude', 'chatgpt'], next.files, next.tail, next.note, next.chats]);
  did.splice(0);
});

test('a long text that stopped goes along as a file, and nothing is lost with many files', async () => {
  const gpt = { id: 1, windowId: 1, index: 0, status: 'complete', url: 'https://chatgpt.com/c/essay' };
  tabs = [gpt];
  const essay = 'A sentence about the sea. '.repeat(300);
  sites = { __acbChatGPT: chat({ role: 'You', text: 'write a long essay' }, { role: 'ChatGPT', text: `${essay}And then`, files: Array.from({ length: 12 }, (_, i) => ({ name: `f${i}.txt`, id: `i${i}`, chat: 'essay' })) }) };
  const job = { goal: 'write a long essay', steps: [{ site: 'chatgpt', task: '', stopped: 'all' }, { site: 'claude', task: '', rescue: 'all' }], at: 0, files: [] };
  assert.deepEqual(await tell({ type: 'team-next', team: job, from: 'chatgpt', path: '/c/essay' }, gpt), { ok: true });
  const { files, more, note } = kept.team50;
  assert.deepEqual([files.length, files[0].name, files[0].cut, more], [10, 'answer so far.txt', true, ['f9.txt', 'f10.txt', 'f11.txt']]);
  assert.ok(files[0].text.endsWith('And then') && files[0].text.length > 7000 && note.length < 8100);
  assert.match(compose(kept.team50), /did not fit into this message, so ask me if you need them: f9\.txt, f10\.txt, f11\.txt/);
  did.splice(0);
});

test('who finishes what: the plan goes on after that', () => {
  const plan3 = [{ site: 'claude', task: 'the HTML' }, { site: 'gemini', task: 'the CSS' }, { site: 'claude', last: true }];
  const a = rescue({ steps: plan3, at: 0 }, 'chatgpt', 'all');
  assert.deepEqual(a.map((s) => [s.site, s.task, !!s.last]), [['claude', 'the HTML', false], ['chatgpt', 'the HTML', false], ['gemini', 'the CSS', false], ['claude', undefined, true]]);
  assert.equal(line({ steps: a, at: 1 }), 'Claude (stopped) → ChatGPT … → Gemini → Claude');
  assert.match(compose({ goal: 'x', steps: a, at: 1 }), /finish this: the HTML\.\nDo only this part[^]*\[\[next gemini: the CSS\]\]/);
  const b = rescue({ steps: plan3, at: 0 }, 'gemini', 'all'); // it is next anyway
  assert.deepEqual(b.map((s) => [s.site, s.task]), [['claude', 'the HTML'], ['gemini', 'the HTML and the CSS'], ['claude', undefined]]);
  const c = rescue({ steps: plan3, at: 2 }, 'gemini', 'all'); // the last step stops
  assert.deepEqual([c.at(-1).site, c.at(-1).last], ['gemini', true]);
  assert.match(compose({ goal: 'x', steps: c, at: 3 }), /do not start again\.\nYour part now: put everything together/);
  assert.equal(compose({ goal: 'my message', steps: [{ site: 'claude' }, { site: 'gemini', rescue: 'all', fresh: true }], at: 1 }), 'my message');
});

test('when work cannot be handed over', async () => {
  const tab = { id: 1, windowId: 1, index: 0, status: 'complete', url: 'https://chatgpt.com/' };
  tabs = [tab];
  const team = { goal: GOAL, steps, at: 0, files: [] };
  assert.match((await tell({ type: 'team-next', team, from: 'chatgpt', path: '/' }, tab)).error, /no address yet/);
  assert.match((await tell({ type: 'team-next', team: { ...team, at: 3 }, from: 'chatgpt', path: '/c/1' }, tab)).error, /no next step/);
  assert.match((await tell({ type: 'team-next', team, from: 'chatgpt', path: '//evil.example/c/1' }, tab)).error, /no address yet/);
  assert.match((await tell({ type: 'team-next', team, from: 'chatgpt', path: '/c/WEB:1-2' }, tab)).error, /no address yet/);
  sites = { __acbChatGPT: { read: async () => { throw new Error('It is down.'); } } };
  assert.match((await tell({ type: 'team-next', team, from: 'chatgpt', path: '/c/1' }, tab)).error, /down/);
  assert.deepEqual(did.splice(0), [], 'nothing was opened');
  assert.equal(await tell({ type: 'team-take' }, { id: 77 }), null);
});

test('the right tab, and what happens if the memory is full', async () => {
  const from = { id: 1, windowId: 1, index: 0, status: 'complete', url: 'https://chatgpt.com/c/first' };
  tabs = [from, { id: 2, windowId: 1, url: 'https://claude.ai/chat/other' }, { id: 3, windowId: 1, url: 'https://claude.ai/chat/mine' }];
  heard = true;
  Object.keys(kept).forEach((k) => delete kept[k]);
  kept.reads = ['a chat that was read'];
  const team = { goal: GOAL, steps, at: 0, files: [], chats: { claude: '/chat/mine' } };
  const hand = () => tell({ type: 'team-next', team, from: 'chatgpt', path: '/c/first', plain: 'Done.' }, from);
  assert.deepEqual(await hand(), { ok: true });
  assert.deepEqual(did.splice(0), ['show 3', 'team 3'], 'the chat that worked on it before, and its window is not moved');
  assert.deepEqual(Object.keys(kept).sort(), ['reads', 'team3'], 'other things in the memory stay');
  // Full: the chats that were read can be read again, so they go first.
  const { set } = chrome.storage.session;
  const { remove } = chrome.tabs;
  chrome.storage.session.set = async (o) => { if (kept.reads) throw new Error('full'); await set(o); };
  assert.deepEqual([await hand(), 'reads' in kept, did.splice(0)], [{ ok: true }, false, ['show 3', 'team 3']]);
  // The new page is quicker than the memory: it waits for its work.
  chrome.storage.session.set = async (o) => { await new Promise((r) => setTimeout(r, 50)); await set(o); };
  const { chats } = team;
  delete team.chats;
  const handed = hand();
  while (!did.length) await new Promise((r) => setTimeout(r, 1));
  assert.equal((await tell({ type: 'team-take' }, { id: 50 }))?.at, 1);
  assert.deepEqual([await handed, did.splice(0)], [{ ok: true }, ['https://claude.ai/new']]);
  team.chats = chats;
  // Too much for it: you hear about it, and no empty page stays open.
  chrome.storage.session.set = async () => { throw new Error('full'); };
  chrome.tabs.remove = async (id) => { did.push(`close ${id}`); };
  delete team.chats;
  assert.match((await hand()).error, /too much/);
  assert.deepEqual(did.splice(0), ['https://claude.ai/new', 'close 50']);
  Object.assign(chrome.storage.session, { set });
  Object.assign(chrome.tabs, { remove });
});

// ---- The page ----
const page = (scene) => runPage(`${new URL('./team.html', import.meta.url).href}#${scene}`);

test('the page: offers the next step when the answer is finished', async () => {
  const r = await page('start');
  assert.equal(r.error, undefined);
  assert.deepEqual(r.ordinary, [0, ''], 'an ordinary question starts nothing');
  assert.deepEqual(r.plan, [{ site: 'chatgpt', task: 'the HTML' }, { site: 'claude', task: 'the CSS' }, { site: 'gemini', task: 'the JavaScript' }], 'it ends at the last one you name');
  assert.equal(r.writing, '', 'not while it is still writing');
  assert.match(r.offer[0], /^ChatGPT is done\. Next, Claude does:.*ChatGPT ✓ → Claude … → Gemini$/);
  assert.deepEqual(r.offer.slice(1), [['Hand over to Claude', 'Not now'], 'the CSS']);
  assert.deepEqual([r.more, r.notNow, r.menu], ['', '', true]);
  assert.deepEqual(r.failed, ['Try again', 'Only the text to Claude', 'Close']);
  assert.deepEqual(r.next, ['chatgpt', true, null, 0, 'the CSS, in dark colors', '']);
  assert.equal(r.quiet, '', 'it does not offer the same step again');
  assert.deepEqual(r.again, [true, 'the CSS, in dark colors'], 'unless you ask, because you closed the other tab');
  assert.match(r.search[0], /wants to search your Claude chats instead of starting/);
  assert.deepEqual([r.search[1], r.search[2]], [['Ask it to start', 'Search', 'Close'], 0], 'it asks before it searches');
  assert.equal(r.start, 'This is new, so do not search my other chats. Start now, with only your own part: the HTML. End your answer with: [[next claude: the CSS]] [[next gemini: the JavaScript]]');
  assert.equal(plan(r.start, 'chatgpt'), null, 'the plan you made stays');
  assert.match(r.question, /may have a question/);
  assert.match(r.goesOn[0], /Next, Claude does:.*ChatGPT ✓ → Claude … → Gemini$/);
  assert.equal(r.goesOn[1], 'yellow CSS');
});

test('the page: the limit is used up, and you choose who goes on', async () => {
  const [r, old] = await Promise.all([page('limit'), page('limit-old')]);
  assert.deepEqual([r.error, old.error], [undefined, undefined]);
  assert.deepEqual(r.soft, ['', null], 'a smaller model can still go on');
  assert.match(r.offer[0], /^Your ChatGPT limit is used up until .*M\. Which AI should finish it\?/);
  assert.deepEqual(r.offer.slice(1), [['Continue in Gemini', 'Continue in Claude', 'Not now'], true]);
  assert.deepEqual([r.notNow, r.menu], ['', true], 'not again by itself, but you can still do it');
  const [{ goal, steps, at }, pass, same] = r.next;
  assert.deepEqual([goal, steps, at, pass, same], ['Build a big shop website', [{ site: 'chatgpt', task: '', stopped: 'all' }, { site: 'claude', task: '', rescue: 'all' }], 0, false, true]);
  assert.equal(r.quiet, '');
  assert.deepEqual(r.back, {}, 'it answers again');
  assert.deepEqual([old.old, old.menu], ['', true], 'an old chat that you only look at');
});

test('the page: the one you named goes on, or who is left', async () => {
  const r = await page('limit-asked');
  assert.equal(r.error, undefined);
  assert.match(r.asked[0], /^Your ChatGPT limit is used up\. You wanted Gemini to go on\./);
  assert.deepEqual([r.asked[1], r.plans], [['Continue in Gemini', 'Not now'], 0], 'it is not a plan to hand it over right away');
  assert.match(r.left[0], /Gemini is used up too, so that leaves Claude\./);
  assert.deepEqual(r.left[1], ['Continue in Claude', 'Not now']);
  assert.match(r.none[0], /Claude is used up too until .*M, and Gemini is used up too\.Your work stays in this chat/);
  assert.deepEqual(r.none[1], ['Try Claude anyway', 'Try Gemini anyway', 'Not now'], 'the one that is back first');
  assert.deepEqual(r.steps, [[{ site: 'chatgpt', task: 'the HTML', stopped: 'all' }, { site: 'gemini', task: 'the HTML', rescue: 'all' }, { site: 'claude', task: 'the CSS' }], 'Fourth: You do the HTML, let Claude do the CSS.']);
  assert.match(r.plan[0], /Your Claude limit is used up\./);
  assert.deepEqual(r.plan[1], ['Give it to Gemini instead', 'Hand over to Claude', 'Not now']);
  assert.deepEqual(r.instead, [{ site: 'chatgpt', task: 'the HTML' }, { site: 'gemini', task: 'the CSS' }]);
});

test('the page: work comes to one that is used up too, and a message that was never sent', async () => {
  const [a, b] = await Promise.all([page('limit-arrive'), page('limit-fresh')]);
  assert.deepEqual([a.error, b.error], [undefined, undefined]);
  assert.match(a.offer[0], /^Your ChatGPT limit is used up until .*M\. Claude is used up too, so that leaves Gemini\./);
  assert.deepEqual(a.offer.slice(1), [['Continue in Gemini', 'Fill it in here anyway', 'Not now'], '']);
  assert.deepEqual(a.next, [['claude', 'gemini'], 0, true, ['index.html'], 'I made half.']);
  assert.equal(b.before, '', 'not before you want something');
  assert.deepEqual(b.next, ['Build a big shop website', true, true]);
});

test('the page: the open menu does not hide what he has to say', async () => {
  const r = await page('open'); // how a user missed a handover
  assert.equal(r.error, undefined);
  assert.deepEqual(r.menu, [true, true, true]);
  assert.match(r.hand[0], /^ChatGPT is done\. Next and last, Gemini does:/);
  assert.deepEqual(r.hand.slice(1), ['CSS', ['Hand over to Gemini', 'Not now']]);
  assert.match(r.search, /^ChatGPT did not search your Gemini chats\./);
  assert.match(r.limit, /^Your ChatGPT limit is used up/);
});

test('the page: the assistant says who is next', async () => {
  const r = await page('code');
  assert.equal(r.error, undefined);
  assert.match(r.coded[0], /^ChatGPT is done\. Next and last, Claude does:.*ChatGPT ✓ → Claude …$/, 'no plan in your message, but the assistant says who is next');
  assert.deepEqual(r.coded.slice(1), ['write the CSS for index.html', 'fix my page … ok do it']);
  assert.equal(r.setup, '', 'the setup text also has such a code');
});

test('the page: work you did not send does not get in the way of the next one', async () => {
  const r = await page('drop');
  assert.equal(r.error, undefined);
  assert.match(r.offer[0], /^ChatGPT is done\. Next and last, Claude does:/);
  assert.equal(r.offer[1], 'write the CSS');
});

test('the page: work that comes back quickly, and a code without "next"', async () => {
  const [a, b] = await Promise.all([page('again'), page('mixed')]);
  assert.deepEqual([a.error, b.error], [undefined, undefined]);
  assert.match(a.back[0], /Attached: style\.css/, 'the last step arrives');
  assert.match(a.back[1], MARK);
  assert.doesNotMatch(a.back[0], /picture/, 'a picture that is already in this chat is not attached again');
  assert.equal(a.back[2].length, 2, 'but it is named');
  assert.match(b.filled[1], MARK, b.filled[0]);
  assert.match(b.mixed[0], /^ChatGPT is done\. Next, Claude/);
  assert.equal(b.mixed[1], 0, 'it does not search for the work');
});

test('the page: it clears the message box while it starts, so the work goes in again', async () => {
  const r = await page('redrawn');
  assert.equal(r.error, undefined);
  assert.match(r.again[0], MARK);
  assert.equal(r.again[1], 'index.html', 'with its file');
  assert.match(r.text[0], MARK);
  assert.equal(r.text[1], 'index.html', 'the file is still there, so it is not added twice');
  assert.equal(r.own, 'my own words', 'what you write stays');
  assert.match(r.left[0], /Left out, because it is from something else in that chat: peace\.html\./);
  assert.match(r.left[1], /^Added peace\.html\./);
  assert.equal(r.left[2], 'index.htmlpeace.html');
});

test('the page: an old text that was not sent', async () => {
  const [a, b] = await Promise.all([page('draft'), page('draft-yours')]);
  assert.deepEqual([a.error, b.error], [undefined, undefined]);
  for (const [text, file] of [a.first, a.again, b.first]) {
    assert.match(text, MARK);
    assert.doesNotMatch(text, /an old form|my own words/);
    assert.equal(file, 'index.html', 'with its file, once');
  }
  assert.match(b.asked[0], /other text in it\. Should I replace it with ChatGPT’s part\?/);
  assert.equal(b.asked[1], 'my own words', 'yours stays until you say so');
});

test('the page: the menu stays simple when no work is waiting', async () => {
  const r = await page('menu');
  assert.equal(r.error, undefined);
  assert.deepEqual([r.plain, r.useful], [[], []]);
});

test('the page: handing over, also if the assistant searches instead', async () => {
  const r = await page('hand');
  assert.equal(r.error, undefined);
  assert.match(r.hand[0], /^Shall I hand this over to Gemini\?/);
  assert.deepEqual(r.hand.slice(1), ['the essay work', ['Hand over to Gemini', 'Not now'], 2]);
  assert.match(r.goal, /^make a picture of a dog … hand over the essay work to gemini$/);
  assert.match(r.job[0], /^ChatGPT wants to search your Claude chats, but you asked for something new/);
  assert.deepEqual(r.job.slice(1), [['Ask it to start', 'Search anyway', 'Close'], 0]);
  assert.match(r.extension[0], /^Shall I hand this over to Gemini\?/, '"use the extension" means what you asked before');
  assert.equal(r.extension[1], 'the essay work');
  assert.deepEqual([r.next, r.quiet, r.port], [['gemini', 'the essay work'], '', 0], 'and it does not search');
});

test('the page: the new Gemini, to and from it', async () => {
  const [a, b] = await Promise.all([page('gemini-arrive'), page('gemini-ask')]);
  assert.deepEqual([a.error, b.error], [undefined, undefined]);
  assert.match(a.told, /^Gemini’s part: the essay\. Attached: dog\.txt\./);
  assert.match(a.box[0], MARK);
  assert.ok(a.box.length > 5 && a.box.includes('Your part now: the essay.') && a.box.at(-1) === '[end]', 'every line of it');
  assert.deepEqual([a.cards, a.sent], [1, 0], 'attached once, and you press Enter');
  assert.match(b.latest[0], /^Gemini did not search your ChatGPT chats\. Should I\?/);
  assert.deepEqual(b.latest.slice(1), ['latest', 0]);
  assert.equal(b.writing, '');
  assert.match(b.offer[0], /^Gemini is done\. Next and last, ChatGPT does:/);
  assert.equal(b.offer[1], 'the css work');
  assert.deepEqual(b.next, ['gemini', 'chatgpt']);
});

test('the page: another kind of message box, that comes late', async () => {
  const [a, b] = await Promise.all([page('late'), page('own')]);
  assert.deepEqual([a.error, b.error], [undefined, undefined]);
  assert.match(a.waits, /can’t find ChatGPT’s message box yet, so I’ll keep looking/);
  assert.match(a.box[0], /Your part now: the CSS\./);
  assert.deepEqual(a.box[1], ['index.html']);
  assert.deepEqual(b.own, ['', '', null], 'you started with something else, so it gets out of the way');
});

test('the page: a new chat that gets work, and the last step in the first chat', async () => {
  const [a, b] = await Promise.all([page('arrive'), page('back')]);
  assert.deepEqual([a.error, b.error], [undefined, undefined]);
  assert.match(a.box[0], /^I am building something with several AI assistants.*Your part now: the CSS\./s);
  assert.deepEqual([a.box[1], a.box[2]], [['index.html'], 0], 'only filled in: you press Enter');
  assert.match(a.told, /^ChatGPT’s part: the CSS\. Attached: index\.html\./);
  assert.deepEqual(a.sent, [1, '']);
  assert.match(a.after[0], /^ChatGPT is done\. Next, Claude puts everything together\./);
  assert.deepEqual(a.after[1], ['Hand over to Claude', 'Finish here', 'Not now']);
  assert.deepEqual(a.finished, ['', null, false]);
  assert.equal(b.asks, '', 'a question at the end is not the end');
  assert.match(b.box[0], /put everything together/);
  assert.deepEqual(b.box[1], ['index.html', 'style.css']);
  assert.match(b.after[0], /^That was the last step\..*ChatGPT ✓ → Claude ✓ → ChatGPT ✓$/);
  assert.deepEqual([b.forgotten, a.port, b.port], [null, 0, 0]);
});
