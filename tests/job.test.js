// What goes along when a chat has several jobs in it (lib/job.js). All chats here are made up.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { jobIn } from '../lib/job.js';
import { chatFiles } from '../lib/find.js';

const F = '```';
const you = (text, files) => ({ role: 'You', text, ...(files ? { files } : {}) });
const ai = (text, files) => ({ role: 'Gemini', text, ...(files ? { files } : {}) });
const page = (title, body, head = '') => `${F}html\n<!DOCTYPE html>\n<html lang="en">\n<head>\n  <meta charset="UTF-8">\n  <title>${title}</title>\n${head}</head>\n<body>\n${body}\n</body>\n</html>\n${F}`;
const css = (names, color) => `${F}css\n${names.map((n) => `.${n} {\n  color: ${color};\n  padding: 8px;\n}`).join('\n')}\n.${names[0]}:hover {\n  opacity: 0.8;\n}\n${F}`;
const python = (name) => `${F}python\n${name}\n${Array.from({ length: 9 }, (_, i) => `def step_${i}(text):\n    return text[::-1] == text`).join('\n')}\n${F}`;

const PEACE = [you('create an html page about peace'), ai(`Here is a page about peace. Save it as peace.html:\n${page('Peace', '  <h1>Peace</h1>\n  <p>Doves and olive branches.</p>')}`)];
const PALINDROME = [you('write a complex palindrome python program'), ai(`This program checks palindromes:\n${python('import re')}`)];
const FORM = [you('create an html page of simple form in chat and give it to chat gpt to add css'), ai(`Here is a clean page with a contact form:\n${page('Contact', '  <form>\n    <label for="email">Email</label>\n    <input type="email" id="email">\n  </form>')}`)];
const BAKERY = [you('make a website for my bakery'), ai(`Here is the bakery website:\n${page('Bakery', '  <div class="hero">Fresh bread</div>\n  <div class="menu-card">Croissant</div>\n  <p>one</p>\n  <p>two</p>\n  <p>three</p>', '  <link rel="stylesheet" href="style.css">\n')}`),
  you('now write the css for it'), ai(`The style for the bakery:\n${css(['hero', 'menu-card'], 'brown')}`)];

/** The names of the files that go along, and of those that are left out. */
function goes(turns, about) {
  const job = jobIn(turns, about);
  return [chatFiles({ turns: job.turns }, [], true).filter((f) => !f.old && !f.other).map((f) => f.name).sort(), job.left.map((f) => f.name).sort()];
}
const start = (text) => text.replace(/\s+/g, '').slice(0, 200);

test('three jobs in one chat: only the files of the last one go along', () => {
  // From a user: peace.html and code.py came along with a contact form.
  assert.deepEqual(goes([...PEACE, ...PALINDROME, ...FORM], { start: start(FORM[0].text), mine: 'create an html page of simple form in chat' }), [['index.html'], ['code.py', 'peace.html']]);
  assert.deepEqual(goes([...FORM, ...PEACE, ...PALINDROME], { start: start(PALINDROME[0].text), mine: 'write a complex palindrome python program' }), [['code.py'], ['index.html', 'peace.html']]);
  assert.deepEqual(goes([...BAKERY, you('write a poem about rain and give it to chatgpt'), ai('Rain falls on the town.')], { mine: 'write a poem about rain' }), [[], ['index.html', 'style.css']], 'a job without files');
  assert.deepEqual(goes(FORM, { mine: 'x' }), [['index.html'], []], 'one job');
});

test('older files go along if your message points to them', () => {
  const after = (text) => [...PEACE, ...BAKERY, ...PALINDROME, you(text), ai('Done, the text is a bit shorter now.')];
  assert.deepEqual(goes(after('make it faster and give it to chatgpt'), { mine: 'make it faster' })[0], ['code.py'], 'it: the last thing');
  assert.deepEqual(goes(after('add opening hours to my bakery website and let chatgpt check it'), { mine: 'add opening hours to my bakery website' })[0], ['index.html', 'style.css'], 'with the style it uses');
  assert.deepEqual(goes(after('use the colors of peace.html and let chatgpt check it'), { mine: 'use the colors of peace.html' })[0], ['peace.html'], 'by its name');
  assert.deepEqual(goes(after('write a poem and improve it, then give it to chatgpt'), { mine: 'write a poem and improve it' })[0], [], 'it: the poem');
  const logo = [you('here is my logo', [{ name: 'logo.png', id: 'l' }]), ai('Nice logo.')];
  assert.deepEqual(goes([...logo, ...PALINDROME, you('make a poster with my logo and give it to claude'), ai('The poster is ready.', [{ name: 'poster.png', id: 'p' }])], { mine: 'make a poster with my logo' }), [['logo.png', 'poster.png'], ['code.py']]);
});

test('older files go along if the new ones need them', () => {
  const contact = you('create a contact page and give it to chatgpt');
  const uses = ai(`contact page:\n${page('Contact', '  <div class="hero">Write to us</div>\n  <div class="menu-card">Email</div>', '  <link rel="stylesheet" href="style.css">\n')}`);
  assert.ok(goes([...BAKERY, ...PALINDROME, contact, uses], { mine: 'create a contact page' })[0].includes('style.css'), 'it uses that stylesheet');
  const own = ai(`contact page:\n${page('Contact', '  <div class="card">Write to us</div>', '  <link rel="stylesheet" href="style.css">\n')}`);
  assert.deepEqual(goes([...BAKERY, contact, own], { mine: 'create a contact page' })[0], ['index.html'], 'every project has a style.css, and this is not its own');
  const long = css(Array.from({ length: 30 }, (_, i) => `part-${i}`), 'red');
  const bit = css(['part-3', 'part-4', 'part-5'], 'red');
  const { turns } = jobIn([you('write a big stylesheet'), ai(long), ...PEACE, you('round corners please'), ai(`Change these lines:\n${bit}`)], { mine: 'round corners please' });
  assert.ok(turns.some((t) => t.text === long), 'the whole file, if only a few lines of it changed');
  assert.ok(!turns.includes(PEACE[1]));
});

test('handing over what is already there', () => {
  const chat = [...PEACE, ...PALINDROME, ...BAKERY];
  assert.deepEqual(goes(chat, { asked: 'give this to claude' }), [['index.html', 'style.css'], ['code.py', 'peace.html']], 'the last work, all of it');
  assert.deepEqual(goes(chat, { asked: 'give the palindrome program to claude' })[0], ['code.py'], 'the one you name');
  assert.deepEqual(goes([...BAKERY, ...PALINDROME], { asked: 'give the bakery website to claude' })[0], ['index.html', 'style.css'], 'and what you asked for it afterwards');
  assert.deepEqual(goes(chat, { asked: 'send this chat to claude' }), [['code.py', 'index.html', 'peace.html', 'style.css'], []], 'the whole chat');
  assert.deepEqual(goes([...chat, you('hand it over to claude'), ai('[[next claude: …]]')], { start: start('hand it over to claude') })[0], ['index.html', 'style.css'], 'the same, written in the chat');
  assert.ok(jobIn(chat, { asked: 'give this to claude' }).turns.every((t) => t.text !== 'give this to claude'), 'your request is not a message of the chat');
});

test('many ways to say it', () => {
  const functions = (word) => Array.from({ length: 9 }, (_, i) => `function ${word}${i}(x) { return x * ${i}; }`).join('\n');
  const file = (name, lang, text) => `**${name}**\n${F}${lang}\n${text}\n${F}`;
  const web = (name, body) => file(name, 'html', `<!DOCTYPE html>\n<html lang="en">\n<head>\n<title>${name}</title>\n</head>\n<body>\n${body}\n</body>\n</html>`);
  const chat = [you('build a quiz game in html'), ai(`Here is the quiz.\n${web('quiz.html', '<div class="question-1">Q</div>')}`), you('now the javascript for it'), ai(`The quiz logic:\n${file('quiz.js', 'js', functions('score'))}`),
    you('draw a tiger'), ai('Here is the tiger.', [{ name: 'tiger.png', id: 't' }]), you('write my resume as a web page'), ai(`Your resume:\n${web('resume.html', '<h2>Skills</h2>')}`)];
  const own = (mine, rest, said = 'Okay, done.') => goes([...chat, you(`${mine} ${rest}`), ai(said)], { mine })[0].join(' ');
  const over = (asked) => goes(chat, { asked })[0].join(' ');
  assert.equal(own('make a login page', 'and let chatgpt style it', web('login.html', '<form>x</form>')), 'login.html');
  assert.equal(own('design a snake game', 'and pass it to claude for the css', web('snake.html', '<canvas></canvas>')), 'snake.html');
  assert.equal(own('write an essay on rivers', 'then claude should check it', 'Rivers flow.'), '');
  assert.equal(own('shorten it', 'and give it to claude'), 'resume.html');
  assert.equal(own('put the tiger on a birthday card', 'and let chatgpt write a wish'), 'tiger.png');
  assert.equal(own('add a timer to the quiz', 'and let claude test it'), 'quiz.html quiz.js');
  assert.equal(own('fix quiz.js', 'and let chatgpt review it'), 'quiz.html quiz.js', 'with the page it belongs to');
  assert.equal(own('make my resume more professional', 'and give it to claude'), 'resume.html');
  assert.equal(own('do all the exercises', 'and give it to claude'), '', '"all" is part of the task here');
  assert.equal(over('give the tiger to chatgpt'), 'tiger.png');
  assert.equal(over('send the quiz game to claude to add sounds'), 'quiz.html quiz.js');
  assert.equal(over('hand this over to chatgpt'), 'resume.html');
  assert.equal(over('give everything to claude'), 'quiz.html quiz.js resume.html tiger.png');
});

test('where the job begins, and what is named as left out', () => {
  const again = [...PEACE, you('thanks'), ai('You are welcome.')];
  assert.equal(jobIn(PEACE, {}).turns, PEACE, 'only one message');
  assert.deepEqual(goes([...PALINDROME, ...PEACE, you('add a dove to it'), ai(`With a dove:\n${page('Peace', '  <h1>Peace</h1>\n  <p>Doves and olive branches.</p>\n  <p>A dove</p>')}`)], { start: start(PEACE[0].text), mine: 'create an html page about peace' })[1], ['code.py'], 'it began before the last message');
  assert.deepEqual(goes([...PALINDROME, ...again], { asked: 'give this to claude' })[0], ['peace.html'], 'small talk at the end is not the work');
  const snow = [you('write a haiku about snow'), ai('Snow falls on the pine.')];
  const question = [you('what does reversed do'), ai('It goes through a list from the end.')];
  const kept = (turns, about) => jobIn(turns, about).turns.filter((t) => t.role === 'You').map((t) => t.text);
  assert.deepEqual(kept([...PALINDROME, ...snow, you('make it longer'), ai('Snow falls and falls.')], { mine: 'make it longer' }), [snow[0].text, 'make it longer'], 'the last thing can be a text, and then an older program stays out');
  assert.deepEqual(kept([...PALINDROME, ...snow], { asked: 'give this to claude' }), [snow[0].text]);
  assert.ok(kept([...PALINDROME, ...question, you('make it faster'), ai('Done.')], { mine: 'make it faster' }).includes(PALINDROME[0].text), 'a question in between does not count');
  const picture = [you('draw a cat'), ai('Here.', [{ name: 'picture', id: 'c' }])];
  const web = [you('show me red pandas'), ai('Here.', [{ name: 'picture of red panda', web: 'https://images.openai.com/1' }, { name: 'notes.pdf', id: 'n', cited: true }])];
  const { left } = jobIn([...PEACE, ...PEACE, ...picture, ...web, you('write a poem about rain'), ai('Rain falls. A picture of rain.')], { mine: 'write a poem about rain' });
  assert.deepEqual(left.map((f) => f.name).sort(), ['peace.html', 'picture'], 'each file once, without pictures from the web and quoted files');
});
