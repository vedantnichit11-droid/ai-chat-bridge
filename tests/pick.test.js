// Runs sites/bridge.js in a hidden browser and uses the box in the corner: choosing files and searching again.
import test from 'node:test';
import assert from 'node:assert/strict';
import { runPage } from './browser.js';

test('more ways to ask for something from another app, and sentences that only name it', async () => {
  const r = await runPage(`${new URL('./pick.html', import.meta.url).href}#ways`);
  assert.equal(r.error, undefined);
  assert.deepEqual([r.more, r.searched], [['latest poem', 'cooking rice', null, null, null], 0]);
});

test('choosing between ZIP files from different chats', async () => {
  const r = await runPage(new URL('./pick.html', import.meta.url).href);
  assert.equal(r.error, undefined);
  assert.deepEqual(r.random, [10, 3, true, false], 'three are ticked, and their previews come first');
  assert.equal(r.fewer, true, 'says so if there are not enough');
  assert.deepEqual(r.first.map((t) => [t.text.split(' ')[0], t.on, t.hidden]),
    [['portfolio-ultimate.zip', true, false], ['simple_college_website.zip', false, false], ['notes.pdf', false, true]], 'only the best match starts ticked');
  assert.match(r.first[1].text, /from “Simple college website”, 2026-12-23/);
  assert.match(r.textFirst, /PORTFOLIO TEXT/);
  assert.doesNotMatch(r.textFirst, /COLLEGE TEXT/, 'chats you did not pick are not sent');
  assert.ok(r.textFirst.length < 3500, 'short, because the file is what matters');
  assert.equal(r.button, 'Attach 1 and fill in');
  assert.match(r.textSecond, /COLLEGE TEXT/);
  assert.doesNotMatch(r.textSecond, /PORTFOLIO TEXT|weak match/);
  assert.deepEqual(r.asked, ['simple_college_website.zip']);
  assert.deepEqual(r.both, [true, false, false], 'a weak match is never ticked by itself');
  assert.equal(r.again, 'college website', 'your own words');
  assert.equal(r.example[0], 0, 'an example is not searched by itself');
  assert.match(r.example[1], /Search your ChatGPT chats for “budget app”\?/);
  assert.equal(r.real, 1);
  assert.deepEqual(r.newest, [['index.html', true, false], ['style.css', true, false], ['index.html', false, true], ['site.zip', false, false], ['old.html', false, false]], 'the newest files of the best chat');
  assert.deepEqual(r.zipLast, [['index.html', false, false], ['site.zip', true, false], ['photo.html', true, false]], 'a ZIP made later has the separate files in it');
  assert.deepEqual(r.pictures.map(([name, on, older]) => [name, on, older]), [['site.zip', false, false], ['picture', true, false], ['picture', true, false], ['picture', true, false]]);
  assert.deepEqual(r.tiles, [['one.png', 160, true], ['broken.png', 'broken.png', true], ['picture of a cell', 160, true]], 'a small picture, or its name if it cannot be loaded');
  assert.deepEqual(r.previews, [['one.png', 'broken.png', 'picture of a cell']]);
  assert.deepEqual(r.all, ['Unselect all', 4, 'Select all 4', 0, 'Send to Gemini', 'Unselect all', 4, 'Attach 4 and fill in']);
  assert.deepEqual(r.moved, [[40, 30], { boxAt: { x: 40, y: 30 } }, [40, 30]], 'dragged, remembered, and it stays there after letting go');
  assert.deepEqual([r.inside, r.back], [true, [true, { boxAt: null }]]);
  assert.deepEqual([r.website, r.question], [[['index.html', true, false], ['picture', false, false]], [['index.html', false, false]]], 'code files come along when you work on a website');
  assert.deepEqual([r.askedZip, r.hint], [[['site.zip', true, false], ['index.html', false, false]], true], 'you asked for the ZIP, but newer files are pointed out');
  assert.deepEqual([r.noOffer, r.unasked], [true, 0], 'only offered if you asked for something from another app, and never searched by itself');
  assert.deepEqual(r.offers, ['html file latest', 'latest website', 'CSS portfolio website', 'notes', 'ask yesterday', 'notes']);
  assert.equal(r.two, true);
  assert.deepEqual(r.offered, [[{ source: 'claude', request: 'notes' }], 'find my notes from claude']);
  assert.deepEqual(r.moods, ['search', 'found', 'carry', 'idea'], 'the buddy shows what is going on');
  assert.deepEqual(r.long, [['All of “Dragon: story?” as a text file (29 KB)', true], ['All of “Other” as a text file (29 KB)', false]]);
  assert.match(r.longText, /PART\n\(Only part of this chat is shown here\. The attached file “Dragon story\.txt” has its text in full/);
  assert.match(r.longText, /PART\n\(These are the parts of that chat that fit/);
  assert.deepEqual(r.pasted, [['Dragon story.txt'], 'xxxxxxx [ [gemini: hi]] THE END'.slice(-30), true, 0]);
  assert.equal(r.leaked, 0, 'typing in the box does not reach the page');
});
