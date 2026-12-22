import test from 'node:test';
import assert from 'node:assert/strict';
import { parseRequest, excerpt, matchedWords, isStrong } from '../lib/text.js';

test('keeps only the search words', () => {
  assert.equal(parseRequest('@gemini find my budget app chat').query, 'budget app');
  assert.equal(parseRequest("what's the C++ thing I discussed").query, 'c++');
  assert.equal(parseRequest('मेरा बजट').query, 'मेरा बजट');
});

test('quoted phrases are used exactly', () => {
  assert.equal(parseRequest('find "the last chat"').query, 'the last chat');
});

test('recent requests', () => {
  assert.equal(parseRequest('what am i latest working on').mode, 'recent');
  assert.equal(parseRequest('my latest budget chat').query, 'budget');
});

test('empty requests', () => {
  assert.equal(parseRequest('@gemini find my chat').mode, 'empty');
});

test('excerpt finds the match and respects the limit', () => {
  const out = excerpt(`${'x '.repeat(2000)}budget app${' y'.repeat(2000)}`, ['budget', 'app'], 200);
  assert.match(out, /budget app/);
  assert.ok(out.length <= 202);
});

test('a long sentence with a typo becomes short searches and still matches', () => {
  const p = parseRequest('can you find the chats about when i talked about how i made a gltich to end king of karts and directly show me the end credits and finish the game');
  assert.ok(p.phrases.includes('king of karts'));
  assert.ok(p.phrases.includes('end credits'));
  assert.ok(p.phrases.every((q) => q.split(' ').length <= 3));
  assert.deepEqual(matchedWords('King of Karts Instant Win Glitch', p.words), ['gltich', 'king', 'karts']);
  const chat = 'King of Karts glitch: i pressed back to game and the game ended with the credits';
  assert.ok(isStrong(matchedWords(chat, p.words), p.words));
  assert.ok(!isStrong(matchedWords('How to end a phone call politely', p.words), p.words));
});

test('names with hyphens match however you write them', () => {
  const text = 'how to get gpt-oss-20b working on my laptop. which settings to use';
  const clean = parseRequest('gpt oss 20b settings');
  assert.equal(clean.phrases[0], 'gpt oss 20b settings');
  assert.deepEqual(matchedWords(text, clean.words), clean.words);
  const typed = parseRequest('could you get the data from gemini about that one time i asked abotu gpt oss 20 b settings?');
  assert.deepEqual(typed.words, ['data', 'gpt', 'oss', '20b', 'settings']);
  assert.ok(isStrong(matchedWords(text, typed.words), typed.words));
  assert.deepEqual(matchedWords('running gpt oss 20 b', ['gpt-oss-20b']), ['gpt-oss-20b']);
  assert.deepEqual(matchedWords('gpt-4 prices', clean.words), ['gpt']);
});

test('numbers, dates, names and quotes', () => {
  assert.deepEqual(matchedWords('my i9 14900 build', ['13900']), []);
  assert.equal(parseRequest('what did i ask yesterday').mode, 'recent');
  assert.equal(parseRequest('budget app from last week').query, 'budget app');
  assert.equal(parseRequest('my last budget chat').query, 'budget');
  assert.deepEqual(parseRequest('the last of us walkthrough').words, ['last', 'us', 'walkthrough']);
  const q = parseRequest('"purple kayak rental"');
  assert.equal(q.phrases[0], 'purple kayak rental');
  assert.ok(q.phrases.includes('purple kayak') && q.singles.length);
});

test('languages without spaces', () => {
  const words = parseRequest('東京旅行の予算').words;
  assert.ok(words.length > 1);
  assert.deepEqual(matchedWords('来月の予算は東京旅行に使う', words.filter((w) => ['東京', '旅行', '予算'].includes(w))).length > 1, true);
});

test('typos do not match unrelated words', () => {
  assert.deepEqual(matchedWords('send the bank a budge', ['end', 'banana']), []);
});

test('matchedWords ignores case', () => {
  assert.deepEqual(matchedWords('Budget', ['budget', 'app']), ['budget']);
});
