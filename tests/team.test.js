// Building something with several assistants: reading the plan, moving the work (lib/team.js), and the page (team.html).
import test from 'node:test';
import assert from 'node:assert/strict';
import { runPage } from './browser.js';

await import('../sites/team.js');
const { plan, codes, follow, compose, line, MARK } = globalThis.__acbTeam;
const short = (m, here = 'chatgpt') => { const p = plan(m, here); return p && [p.mine, ...p.steps.map((s) => `${s.site}: ${s.task}`)]; };
const GOAL = 'Create a bakery website. You do the HTML, let Claude do the CSS and Gemini the JavaScript.';

test('reading who does what', () => {
  for (const [m, ...want] of [
    ['crate a bakery website/ application you do some stuff let claude to some let gemini do some', '', 'claude: ', 'gemini: '], // how a user asked for this
    [GOAL, 'the HTML', 'claude: the CSS', 'gemini: the JavaScript'],
    ['build me a todo app. claude: css, gemini: javascript', '', 'claude: css', 'gemini: javascript'],
    ['make a portfolio site and let claud make the css file', '', 'claude: the css file'],
    ['Write the HTML for a shop and leave the styling to Claude', '', 'claude: the styling'],
    ['create an app, you make the backend and claude the frontend, then bring it back to you', 'the backend', 'claude: the frontend'],
    ['make a website: chatgpt does html, claude does style.css and gemini does script.js. then put it all together', 'html', 'claude: style.css', 'gemini: script.js'],
    ['make a shop site, html by you, css by claude, js by gemini', 'html', 'claude: css', 'gemini: js'],
    ['build a game: 1. chatgpt - html 2. claude - css 3. gemini - js', 'html', 'claude: css', 'gemini: js'],
    ['create a shop. you: html. claude: css. gemini: js', 'html', 'claude: css', 'gemini: js'],
    ['create a quiz app with claude and gemini, split the work', '', 'claude: ', 'gemini: '],
    ['can you make a bakery website, you do the html and claude the css?', 'the html', 'claude: the css'],
    ['can you do the html of a shop and let claude do the css', 'the html of a shop', 'claude: the css'],
    ['make a site that looks good and let claude do the css', '', 'claude: the css'],
    ['Make an html file to sell vedants\'s horses and hand over the css work to gemini using extension', '', 'gemini: the css work'], // how a user asked for this
    ['make a site and let claude do the css using the extension', '', 'claude: the css'],
    ['make a site. let claude do the css and let claude do the icons', '', 'claude: the css and the icons'],
  ]) assert.deepEqual(short(m), want, m);
  assert.deepEqual(short(GOAL.replace('Claude', 'ChatGPT'), 'claude'), ['the HTML', 'chatgpt: the CSS', 'gemini: the JavaScript']);
});

test('handing over what you are doing', () => {
  for (const [m, task, site = 'gemini'] of [
    ['hand over the essay work to gemini', 'the essay work'], // how a user asked for this
    ['please hand this over to gemini', ''], ['send it to gemini', ''], ['pass this to claude', '', 'claude'], ['can you transfer the essay to gemini?', 'the essay'],
    ['give this image to gemini to write an essay', 'this image: write an essay'], ['hand over to gemini the essay work', 'the essay work'], ['now give it to claude and ask it to check the spelling', 'check the spelling', 'claude'],
    ['use the extension to send this to gemini', ''], ['hand this to gemini using the extension', ''],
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
  for (const m of ['send the results to gemini api', 'write code that sends text to gemini', 'give me a comparison of gemini and claude', 'take image of dog from chatgpt and write essay on it using extension', 'give the essay from gemini to me',
    'how do i send this to gemini', 'send the invite to Claude Monet', 'send an email to my boss about gemini', 'use the extension', 'gemini ko kaise use kare',
    'get the css file from gemini and combine it with the html file', 'what did claude do yesterday?', 'make the css that claude made better', 'write code that works with chatgpt and claude apis',
    'make a website like claude', 'write an essay about how gemini does search', 'get the zip claude made and fix the bugs', 'make a table of what chatgpt and claude can do', 'get the html from claude and make it better',
    'can bundle everything up and fix the bugs and finally make zip for the bulletin board website take the files from gemini', 'Create an app where you can ask claude to do tasks', 'you write a prompt for claude to write css', 'build a chrome extension to let claude write my emails', 'make a website that lets users ask gemini to create pictures',
    'make a script so i can have gemini check my grammar', 'write a story where claude does magic and gemini makes tea', 'write a page about text made by claude',
    'write a post: Claude does great code', 'How can I let Claude write code?',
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
  assert.deepEqual(show(follow({ steps: once, at: 2 }, codes('[[next gemini: test it]]'))), ['chatgpt:', 'claude:the CSS', 'chatgpt:undefined', 'gemini:test it', 'chatgpt:last']);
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

// ---- The page ----
const page = (scene) => runPage(`${new URL('./team.html', import.meta.url).href}#${scene}`);

test('the page: offers the next step when the answer is finished', async () => {
  const r = await page('start');
  assert.equal(r.error, undefined);
  assert.deepEqual(r.ordinary, [0, ''], 'an ordinary question starts nothing');
  assert.deepEqual(r.plan, [{ site: 'chatgpt', task: 'the HTML' }, { site: 'claude', task: 'the CSS' }, { site: 'gemini', task: 'the JavaScript' }, { site: 'chatgpt', last: true }]);
  assert.equal(r.writing, '', 'not while it is still writing');
  assert.match(r.offer[0], /^ChatGPT is done\. Next, Claude does:.*ChatGPT ✓ → Claude … → Gemini → ChatGPT$/);
  assert.deepEqual(r.offer.slice(1), [['Hand over to Claude', 'Not now'], 'the CSS']);
  assert.deepEqual([r.more, r.notNow, r.menu], ['', '', true]);
  assert.deepEqual(r.failed, ['Try again', 'Only the text to Claude', 'Close']);
  assert.deepEqual(r.next, ['chatgpt', true, null, 0, 'the CSS, in dark colors', '']);
  assert.equal(r.quiet, '', 'it does not offer the same step again');
  assert.deepEqual(r.again, [true, 'the CSS, in dark colors'], 'unless you ask, because you closed the other tab');
  assert.match(r.search[0], /wants to search your Claude chats instead of starting/);
  assert.deepEqual([r.search[1], r.search[2]], [['Ask it to start', 'Search', 'Close'], 0], 'it asks before it searches');
  assert.match(r.question, /may have a question/);
  assert.match(r.goesOn[0], /Next, Claude does:.*ChatGPT ✓ → Claude … → Gemini → ChatGPT$/);
  assert.equal(r.goesOn[1], 'yellow CSS');
});

test('the page: the assistant says who is next', async () => {
  const r = await page('code');
  assert.equal(r.error, undefined);
  assert.match(r.coded[0], /^ChatGPT is done\. Next, Claude does:.*ChatGPT ✓ → Claude … → ChatGPT$/, 'no plan in your message, but the assistant says who is next');
  assert.deepEqual(r.coded.slice(1), ['write the CSS for index.html', 'fix my page … ok do it']);
  assert.equal(r.setup, '', 'the setup text also has such a code');
});

test('the page: handing over, also if the assistant searches instead', async () => {
  const r = await page('hand');
  assert.equal(r.error, undefined);
  assert.match(r.hand[0], /^Shall I hand this over to Gemini\?/);
  assert.deepEqual(r.hand.slice(1), ['the essay work', ['Hand over to Gemini', 'Not now'], 2]);
  assert.match(r.goal, /^make a picture of a dog … hand over the essay work to gemini$/);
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
  assert.match(b.offer[0], /^Gemini is done\. Next, ChatGPT does:/);
  assert.equal(b.offer[1], 'the css work');
  assert.deepEqual(b.next, ['gemini', 'chatgpt', 'gemini']);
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
  assert.match(b.after[0], /^Everything is put together\..*ChatGPT ✓ → Claude ✓ → ChatGPT ✓$/);
  assert.deepEqual([b.forgotten, a.port, b.port], [null, 0, 0]);
});
