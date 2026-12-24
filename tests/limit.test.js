// When the limit of an assistant is used up: reading the notice, the time, and what you want then.
import test from 'node:test';
import assert from 'node:assert/strict';

await import('../sites/limit.js');
await import('../sites/team.js');
const { limitIn, until, backup } = globalThis.__acbLimit;
const { plan } = globalThis.__acbTeam;
const NOW = new Date(2026, 11, 23, 14, 0).getTime(); // a Wednesday, 2 PM
const at = (text) => { const l = limitIn(text, NOW); return l && [l.what, until(l, NOW).trim()]; };

test('a used up limit, and when it is back', () => {
  for (const [text, what, time] of [
    ['You are out of free messages until 5 PM', 'all', 'until 5:00 PM'],
    ['You’ve hit your limit · resets 7pm', 'all', 'until 7:00 PM'],
    ["You've reached your limit. Try again after 9:06 PM.", 'all', 'until 9:06 PM'],
    ['5-hour limit reached ∙ resets 3:30pm', 'all', 'until 3:30 PM'],
    ['You’ve reached your limit. Limit resets at 1:00 AM.', 'all', 'until tomorrow 1:00 AM'],
    ['Usage limit reached. Your limit resets in 2 hours and 30 minutes.', 'all', 'until 4:30 PM'],
    ['You have reached your weekly limit. It resets Friday at 9 AM', 'all', 'until Friday, 9:00 AM'],
    ['You’ve hit your weekly limit · resets Jan 2, 10am', 'all', 'until January 2, 10:00 AM'],
    ['Message limit reached for Claude until 17:45', 'all', 'until 5:45 PM'],
    ['You’ve used up all your messages until tomorrow', 'all', 'until tomorrow 12:00 AM'],
    ['Limit reached Upgrade', 'all', ''],
    ['You have no messages left', 'all', ''],
    ['You’ve hit the free plan limit for image generation requests. You can create more images when the limit resets in 22 hours.', 'pictures', 'until tomorrow 12:00 PM'],
    ['You’ve reached the maximum length for this conversation, but you can keep talking by starting a new chat.', 'chat', ''],
    ['This conversation has reached its maximum length.', 'chat', ''],
  ]) assert.deepEqual(at(text), [what, time], text);
  assert.equal(limitIn('You’ve hit your limit', NOW).until - NOW, 5 * 3600000, 'no time: he looks again after five hours');
});

test('notices that do not stop you, and other texts about limits', () => {
  for (const text of [
    'You’ve hit the Free plan limit for GPT-5. Responses will use another model until your limit resets after 9:06 PM.',
    'You’ve reached your Pro limit. Switched to Fast until 5 PM.',
    'Approaching usage limit · resets at 3 PM', '1 message remaining until 5 PM', 'You have 3 messages left', 'You’ve used 90% of your session limit',
    'Claude hit the maximum length for this response. Continue', 'Claude reached its tool-use limit for this turn.',
    'When you reach your limit, you can wait or upgrade.', 'If you’ve reached your limit, wait until 5 PM.', 'You’ve reached your file upload limit. Try again in 3 hours.',
    'ChatGPT can make mistakes. Check important info.', 'Rate limiter for my API', 'Get more usage with Pro', 'Usage limits', `You’ve hit your limit ${'and more text '.repeat(50)}`,
  ]) assert.equal(limitIn(text, NOW), null, text);
});

test('who goes on when the limit is used up', () => {
  for (const [said, sites, rest] of [
    ['Build a big shop website. If you hit the limit, hand over to Gemini.', ['gemini'], 'Build a big shop website'],
    ['build a big shop website and handover to gemini if the plan runs out', ['gemini'], 'build a big shop website'],
    ['make a game, if limit gets over let gemini finish the remaining work', ['gemini'], 'make a game'],
    ['make a game. when your tokens are finished continue in chatgpt, then claude', ['chatgpt', 'claude'], 'make a game'],
    ['write the app and give it to gemini or chatgpt if you run out of tokens. Use React.', ['gemini', 'chatgpt'], 'write the app. Use React.'],
    ['make a shop. agar limit khatam ho jaye to gemini ko de do', ['gemini'], 'make a shop'],
    ['make a shop and if claude hits its limit then gemini should do the rest', ['gemini'], 'make a shop'],
    ['make a quiz app. if u stop in the middle give it to gemini', ['gemini'], 'make a quiz app'],
    ['make a quiz app, if you can’t finish let gemini finish it', ['gemini'], 'make a quiz app'],
    ['make a todo app. if the limit is over use gemini, and if that is over too use chatgpt', ['gemini', 'chatgpt'], 'make a todo app'],
    ['make a shop. In case the free plan limit is hit, use GPT', ['chatgpt'], 'make a shop'],
  ]) {
    const got = backup(said);
    assert.deepEqual(got.sites, sites, said);
    assert.equal(got.rest.replace(/\s*\.$/, ''), rest.replace(/\s*\.$/, ''), said);
    assert.equal(plan(got.rest, 'claude'), null, `not handed over right away: ${said}`);
  }
  // Together with a plan: that stays as it is.
  const both = backup('Create a bakery website. You do the HTML, let Claude do the CSS. If the limit runs out, let Gemini go on.');
  assert.deepEqual([both.sites, plan(both.rest, 'chatgpt').steps], [['gemini'], [{ site: 'claude', task: 'the CSS' }]]);
  const inside = backup('You do the HTML, let Claude do the CSS and hand over to gemini if you hit the limit');
  assert.deepEqual([inside.sites, inside.rest], [['gemini'], 'You do the HTML, let Claude do the CSS']);
  for (const said of ['make a website, let gemini do the css', 'when the plan is done, let Gemini write it', 'if the user hits the limit, show a message from Claude', 'when the design tokens are finished let claude do the css',
    'what happens when my claude limit runs out, does gemini continue?', 'explain what happens if I hit the limit in Gemini', 'let gemini do the css and claude the js, stop if you find a bug', 'explain the limit of a function', 'if you hit the limit just stop', 'hand this over to gemini']) assert.deepEqual(backup(said), { sites: [], rest: said }, said);
});
