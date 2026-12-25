// Code that is written in an answer: is every file found, whole and with the right name (lib/code.js)? From easy to hard.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../sites/files.js';
import { codeIn, goOn, isCut, isVersion } from '../lib/code.js';
import { codeFiles } from '../lib/find.js';

const F = '```';
const block = (info, text, marks = F) => `${marks}${info}\n${text}\n${marks}`;
const css = (name, n = 12) => Array.from({ length: n }, (_, i) => `.${name}-${i} { color: ${name}; margin: ${i}px; }`).join('\n');
const js = (name = 'item', n = 12) => `const ${name}s = [];\n${Array.from({ length: n }, (_, i) => `function ${name}${i}(a) {\n  return \`\${a} no. ${i}\`;\n}`).join('\n')}`;
const html = (title, body = '') => `<!DOCTYPE html>\n<html lang="en">\n<head>\n  <title>${title}</title>\n</head>\n<body>\n  <h1>${title}</h1>\n${body}</body>\n</html>`;
const python = `import csv\n\ndef load(path):\n    with open(path, encoding="utf-8") as f:\n        return list(csv.reader(f))\n\nclass Shop:\n    """Prices with ₹ and 🛒."""\n    def total(self, rows):\n        return sum(float(r[1]) for r in rows[1:])`;
const java = (name, items = 'items') => `import java.util.*;\n\npublic class ${name} {\n    private final List<String> ${items} = new ArrayList<>();\n\n    public void add(String s) {\n        ${items}.add(s);\n    }\n\n    public int size() { return ${items}.size(); }\n}`;
const you = (text) => ({ role: 'You', text });
const say = (text) => ({ role: 'Gemini', text });
/** The files of a chat: { name: text }. */
const files = (turns) => Object.fromEntries(codeFiles(turns, [], true).filter((f) => !f.old).map((f) => [f.name, f.text]));
const answer = (text) => files([you('write the code'), say(text)]);

test('one answer: every file whole, with its name', () => {
  assert.deepEqual(answer(`Here you go:\n\n${block('html', html('A'))}\n\nOpen it in your browser.`), { 'index.html': html('A') });
  assert.deepEqual(answer(`**index.html**\n${block('html', html('A'))}\n**style.css**\n${block('css', css('red'))}\n**script.js**\n${block('javascript', js())}`), { 'index.html': html('A'), 'style.css': css('red'), 'script.js': js() });
  assert.deepEqual(answer(block('python', python)), { 'code.py': python }, 'with other letters in it');
  assert.deepEqual(answer(`${block('java', java('Bank'))}\n${block('java', java('Customer', 'orders'))}`), { 'Bank.java': java('Bank'), 'Customer.java': java('Customer', 'orders') });
  assert.deepEqual(answer(block('python', 'name = input("Name: ")\nprint(name)')), {}, 'two lines are an example');
  assert.deepEqual(answer(block('', html('A'))), { 'index.html': html('A') }, 'the language is not written');
  assert.deepEqual(answer(`schema.sql\n${block('sql', css('a'))}\nmain.go\n${block('go', js())}\ntypes.ts\n${block('ts', js())}\nmain.cpp\n${block('cpp', js())}`), { 'schema.sql': css('a'), 'main.go': js(), 'types.ts': js(), 'main.cpp': js() });
  assert.deepEqual(answer(`Dockerfile\n${block('dockerfile', css('a'))}\nrequirements.txt\n${block('text', css('b'))}`), { Dockerfile: css('a'), 'requirements.txt': css('b') });
});

test('answers that are harder to read', async () => {
  const big = html('Big', `  <style>\n${css('teal', 700)}\n  </style>\n  <script>\n${js('part', 500)}\n  </script>\n`);
  assert.deepEqual(answer(block('html', big)), { 'index.html': big }, '2,200 lines');
  const help = `${python}\nHELP = """\n${F}\nusage: shop.py\n${F}\n"""`;
  assert.deepEqual(answer(block('python', help, `${F}\``)), { 'code.py': help }, 'the same marks inside the code');
  assert.deepEqual(answer(`1. Save this:\n\n   ${block('css', css('red')).replace(/\n/g, '\n   ')}\n\n2. Reload.`), { 'style.css': css('red') }, 'in a list');
  assert.deepEqual(answer(`${block('python?code_reference&code_event_index=1', python)}\n\n${block('text?code_stdout&code_event_index=1', 'Total: 42')}\n\nIt is 42.`), { 'code.py': python }, 'what Gemini calculated with, without the result');
  const same = codeFiles([you('react'), say(`src/pages/index.js\n${block('js', js('page'))}\nsrc/api/index.js\n${block('js', js('api'))}`)], [], true);
  assert.deepEqual(same.map((f) => [f.name, f.text]).sort(), [['index.js', js('api')], ['index.js', js('page')]], 'two files with one name are both kept');
  const row = '~'.repeat(50000);
  const began = performance.now();
  codeIn(`${row}\n${block('css', css('red'))}`);
  goOn(css('red'), row);
  assert.ok(performance.now() - began < 500, 'a long line of marks does not slow it down');
});

test('names and kinds that people mix', () => {
  const names = (text) => codeIn(text).map((f) => f.name);
  assert.deepEqual(names(`list.h\n${block('c', js())}\ntheme.scss\n${block('css', css('a'))}\nold.htm\n${block('html', html('A'))}\nsettings.yaml\n${block('yml', css('b'))}\nserver.mjs\n${block('javascript', js())}`), ['list.h', 'theme.scss', 'old.htm', 'settings.yaml', 'server.mjs']);
  assert.deepEqual(names(`With React.js and Chart.js:\n${block('js', js())}`), ['script.js'], 'libraries are not files');
  assert.deepEqual(names(`index.html\n${block('css', css('a'))}`), ['style.css'], 'the name of another kind of file');
  assert.deepEqual(names(`${block('css', css('a', 7))}\n${block('css', '.a{}\n'.repeat(9))}`), [], 'a few short lines are an example');
  assert.deepEqual(names(`a.html\n${block('html', '<li>one</li>\n'.repeat(8))}`), ['a.html'], 'a part of a page with a name');
  assert.deepEqual(names(block('html', '<li>one</li>\n'.repeat(8))), [], 'and without one');
  assert.deepEqual(codeIn(`${F}css\n${css('a')}`).map((f) => [f.open, isCut(f)]), [[true, true]], 'the answer ends in the middle of it');
  assert.deepEqual(codeIn(`[canvas: shop.html]\n${html('Shop')}`), [{ name: 'shop.html', text: html('Shop') }]);
  assert.deepEqual(codeFiles([you('css'), say(block('css', css('a'))), you('js'), say(block('js', js()))], [], true).map((f) => f.name), ['script.js', 'style.css'], 'the newest first');
});

test('several answers: the newest version, and never only the changed lines', () => {
  assert.deepEqual(files([you('css'), say(block('css', css('red'))), you('add a class'), say(block('css', `${css('red')}\n.extra { top: 0; }`))]), { 'style.css': `${css('red')}\n.extra { top: 0; }` });
  assert.deepEqual(files([you('css'), say(block('css', css('red', 60))), you('make it blue'), say(`Change only this:\n${block('css', css('red', 6))}`)]), { 'style.css': css('red', 60) });
});

test('is it cut off, and is it the same file?', () => {
  const cut = (name, text) => isCut({ name, text });
  assert.deepEqual([cut('a.html', '<html><p>'), cut('a.html', html('A')), cut('a.html', '<p>only a part'), cut('a.js', 'function a() {'), cut('a.js', 'const a = "{"; // {'), cut('a.css', '/* { */ .a { top: 0; }'), cut('a.py', 'd = {')], [true, false, false, true, false, false, false]);
  assert.ok(isVersion(css('red', 10), `${css('red', 8)}\n.b { top: 0; }`));
  assert.ok(!isVersion(css('red'), css('blue')));
  assert.ok(!isVersion(html('Tea').replace('<h1>Tea</h1>', '<p>one</p>'), html('Cars')), 'every page has a head and a body');
  assert.ok(!isVersion('', ''));
});

test('ChatGPT: code in <CodeBlock>', async () => {
  globalThis.location = { origin: 'https://chatgpt.com' };
  await import('../sites/chatgpt-api.js');
  const text = `**index.html**\n<CodeBlock language="html" editable>\n${html('B')}\n</CodeBlock>\n\n**style.css**\n<CodeBlock language="css">\n${css('blue')}\n</CodeBlock>`;
  const message = (id, role, part) => ({ id, author: { role }, content: { parts: [part] } });
  const chat = { current_node: 'b', mapping: { a: { parent: null, message: message('a', 'user', 'write it') }, b: { parent: 'a', message: message('b', 'assistant', text) } } };
  globalThis.fetch = async (url) => ({ ok: true, status: 200, json: async () => (String(url).includes('session') ? { accessToken: 't' } : chat) });
  assert.deepEqual(files((await globalThis.__acbChatGPT.read('c')).turns), { 'index.html': html('B'), 'style.css': css('blue') });
});

test('code written in an answer gets a file name', () => {
  const names = (text) => codeIn(text).map((f) => f.name);
  const long = css('red');
  assert.deepEqual(codeIn(`Here:\n${block('css', long)}\nSave this as main.css in the same folder as your index.html.`), [{ name: 'main.css', text: long }], 'named after the code');
  assert.deepEqual(names(`### 1. \`index.html\`\n${block('html', `<!DOCTYPE html>\n<html></html>`)}\n### 2. css/theme.css\n${block('css', long)}\n**app.js**\n${block('javascript', long)}`), ['index.html', 'theme.css', 'app.js'], 'named before the code');
  assert.deepEqual(names(`${block('css title="a.css"', long)}\n${block('js', `// src/b.js\n${long}`)}\n${block('', `/* c.css */\n${long}`)}`), ['a.css', 'b.js', 'c.css'], 'named inside');
  assert.deepEqual(names(`${block('css', long)}\n${block('python', long)}\n${block('jsx', long)}`), ['style.css', 'code.py', 'App.jsx'], 'not named');
  assert.deepEqual(names(`With Node.js you can do this:\n${block('js', long)}\nCreate style.css and link it from index.html:\n${block('css', long)}`), ['script.js', 'style.css']);
  assert.deepEqual(names(`Your folder with index.html:\n${block('', 'site/\n├── index.html\n├── style.css\n├── script.js\n└── img/\n    └── a.png')}\n${block('bash', long)}\n${block('css', '.a { color: red; }')}\n${block('json', long)}`), [], 'a folder tree, commands and small examples are not files');
  assert.deepEqual(names(`${block('json', long).replace('json', 'json package.json')}`), ['package.json']);
  assert.deepEqual(names(`Base:\n${block('css', long)}\nPhones:\n${block('css', css('blue'))}\nAll of it again:\n${block('css', `${long}\n.b { top: 0; }`)}`), ['style.css', 'style-2.css', 'style.css'], 'two parts, and a new version');
  assert.equal(codeIn(`1. Do this:\n   \`\`\`css\n${long.replace(/^/gm, '   ')}\n   \`\`\``)[0].text, long, 'inside a list');
  assert.equal(codeIn(`\`\`\`css\n${long}`)[0].text, long, 'the answer was cut off');
  assert.equal(codeIn(`\`\`\`\`md notes.md\n${long}\n${block('css', 'x')}\n\`\`\`\``)[0].text, `${long}\n${block('css', 'x')}`, 'code inside code');
});

test('code from other places: Windows line ends, Java classes, a Dockerfile', () => {
  const names = (text) => codeIn(text).map((f) => f.name);
  const long = css('red');
  const java = (name) => `import java.util.*;\n\npublic class ${name} {\n    private int n;\n\n    public int size() {\n        return n;\n    }\n}`;
  assert.deepEqual(codeIn(`Here:\r\n${block('css', long).replace(/\n/g, '\r\n')}\r\nDone`), [{ name: 'style.css', text: long }]);
  assert.deepEqual(names(`${block('java', java('Bank'))}\nAnd the second one:\n${block('java', java('Customer'))}`), ['Bank.java', 'Customer.java']);
  assert.deepEqual(names(`Save it as Main.java:\n${block('java', java('Bank'))}`), ['Main.java'], 'the name you were told comes first');
  assert.deepEqual(names(block('dockerfile', Array.from({ length: 9 }, (_, i) => `RUN step ${i} && echo done`).join('\n'))), ['Dockerfile']);
});

test('code that broke off, and the rest of it after "continue"', () => {
  const say = (text) => ({ role: 'Gemini', text });
  const you = (text) => ({ role: 'You', text });
  const whole = `<!DOCTYPE html>\n<html>\n<style>\n${css('red', 60)}\n</style>\n</html>`;
  const at = whole.indexOf('\n.', 900) + 1;
  const list = (...turns) => codeFiles([you('make a page'), say(`\`\`\`html\n${whole.slice(0, at + 9)}`), ...turns], []).filter((f) => !f.old).map((f) => [f.name, f.text === whole, !!f.open]);
  assert.deepEqual(list(you('continue'), say(`Here is the rest:\n${block('html', whole.slice(at))}\nDone.`)), [['index.html', true, false]], 'it writes the half line again');
  assert.deepEqual(list(you('ok please continue'), say(block('html', whole.slice(at - 200)))), [['index.html', true, false]], 'it repeats some lines');
  assert.deepEqual(list(you('continue'), say(`\`\`\`html\n${whole.slice(at, at + 500)}`), you('go on'), say(block('html', whole.slice(at + 500)))).length, 1, 'more than once');
  assert.deepEqual(list(you('continue'), say(block('html', whole))), [['index.html', true, false]], 'it starts again from the top');
  assert.deepEqual(list(you('now make a css file for something else'), say(block('css', css('blue', 20)))).map(([name]) => name).sort(), ['index.html', 'style.css'], 'another job is not the rest');
});

test('several versions of a file, and several files with the same name', () => {
  const say = (text, files) => ({ role: 'Gemini', text, files });
  const you = (text) => ({ role: 'You', text });
  const list = (turns, words = [], real = []) => codeFiles(turns, words, false, real).map((f) => [f.name, f.text, f.old ? 'old' : f.other ? 'other' : '']);
  const first = css('red', 40);
  const second = `${first}\n.new { top: 1px; }`;
  assert.deepEqual(list([you('dmart css'), say(block('css', first)), you('add new'), say(block('css', second))]), [['style.css', second, ''], ['style.css', first, 'old']]);
  const bit = css('red', 9);
  assert.deepEqual(list([you('dmart css'), say(block('css', first)), you('only the change'), say(block('css', bit))]), [['style.css', first, ''], ['style.css', bit, 'old']], 'a few changed lines are not the whole file');
  const other = css('blue', 30);
  const two = [you('dmart css'), say(block('css', first)), you('calculator css'), say(block('css', other))];
  assert.deepEqual(list(two, ['dmart']), [['style.css', first, ''], ['style.css', other, 'other']], 'the one you asked about');
  assert.deepEqual(list(two), [['style.css', other, ''], ['style.css', first, 'other']], 'otherwise the newest');
  assert.deepEqual(list(two, [], [{ name: 'main.css', turn: 0 }]), [['style.css', other, '']], 'a real file replaces the text it came with, not newer text');
  assert.deepEqual(list(two, [], [{ name: 'x.css', mine: true, turn: 1 }]).length, 2, 'a file you uploaded does not');
});
