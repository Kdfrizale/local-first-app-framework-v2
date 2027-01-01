// Two devices changing the same thing must not cost you any of it. Each test here
// was a real loss: an open note, one note on two devices, pins, and clocks.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { boot, storage, until } from './lessons-app.mjs';
import { fakeGitHub } from './fake-github.mjs';
import { publish } from './lessons-sample.mjs';
import { parseShard, serializeShard } from '../framework/lib/merge.js';
import { writeRegister, valueOf, alternatives } from '../framework/lib/crdt.js';
import { encode } from '../framework/lib/clock.js';
import { bothNotes, closing, reopening, flagState } from '../apps/lessons/lib/marks.js';
import { pinned } from '../apps/lessons/lib/library.js';

const at = { first: { top: 1, bottom: 2, left: 1, right: 2 }, last: { top: 1, bottom: 2, left: 1, right: 2 } };
const MARKS = 'lessons/data/marks/00.json';
const PREFS = 'lessons/data/prefs/00.json';
/** A write by another device, later than anything so far. */
const elsewhere = (cell, value) => writeRegister(cell, value, encode(Date.now() + 5, 0, 'laptop'));

async function syncNow(app) {
  app.$('#sync').click();
  await app.click('dialog[aria-label=Sync] button', 'Sync now');
}
/** Put the other device's change in the repository and let this one take it in. */
async function arrive(app, github, path, text) {
  github.handEdit(path, text);
  const from = github.log.length;
  await syncNow(app);
  await until(() => github.log.slice(from).some((line) => line.includes('/git/blobs/')), 'pulled', 20_000);
  await app.tick(200);
}
const saved = (github) => parseShard(github.files()[MARKS], MARKS).records;
const pushed = (github, words) => until(() => github.files()[MARKS]?.includes(words), `pushed ${words}`, 20_000);

/** A device with one mark, noted "first words", already synced. */
async function withNote() {
  const github = publish(fakeGitHub());
  const app = await boot({ github, device: storage() });
  await app.connect();
  await until(() => app.$('.tile'), 'lessons');
  await app.go('#/read/q-01');
  await app.frame().say({ picked: { quote: 'Backpressure helps', at } });
  await app.click('.tagmenu button', 'Note');
  await app.type(app.$('dialog.marksheet textarea'), 'first words');
  await app.click('dialog.marksheet button', 'Done');
  await syncNow(app);
  await pushed(github, 'first words');
  const records = saved(github);
  const [id] = Object.keys(records);
  await app.go('#/marks');
  const open = () => app.click('button[aria-label="Edit this mark"]');
  const box = () => app.$('dialog.marksheet textarea');
  const done = () => app.click('dialog.marksheet button', 'Done');
  /** The repository's marks with the other device's note written over what it had seen. */
  const theirs = (words) => serializeShard({ [id]: { ...records[id], note: elsewhere(records[id].note, words) } }, 1);
  return { github, app, id, open, box, done, theirs };
}

test('an open note closed untouched does not overwrite what synced in meanwhile', async () => {
  const { github, app, id, open, done, theirs } = await withNote();
  await open();
  await arrive(app, github, MARKS, theirs('newer words from the laptop'));
  await done();
  await syncNow(app);
  await app.tick(300);
  assert.equal(valueOf(saved(github)[id].note), 'newer words from the laptop');
  app.close();
});

test('typing while a newer note syncs in keeps both', async () => {
  const { github, app, id, open, box, done, theirs } = await withNote();
  await open();
  await arrive(app, github, MARKS, theirs('laptop words'));
  await app.type(box(), 'first words and phone words');
  await done();
  await syncNow(app);
  await pushed(github, 'phone words');
  assert.equal(valueOf(saved(github)[id].note), 'first words and phone words\n\nlaptop words');
  app.close();
});

test('one note changed on two devices shows both, and changing its tag drops neither', async () => {
  const { github, app, id, open, box, done, theirs } = await withNote();
  const laptop = theirs('laptop words'); // written first, without having seen the phone's change
  await open();
  await app.type(box(), 'phone words');
  await done();
  await syncNow(app);
  await pushed(github, 'phone words');
  await arrive(app, github, MARKS, laptop);
  await app.go('#/');
  await app.go('#/marks');
  assert.match(app.$('.markrow .note').textContent, /phone words\n\nlaptop words/);
  await open();
  assert.equal(box().value, 'phone words\n\nlaptop words');
  await app.click('dialog.marksheet button', 'Confusing');
  await done();
  await syncNow(app);
  await pushed(github, 'confusing');
  const cell = saved(github)[id].note;
  assert.deepEqual([valueOf(cell), ...alternatives(cell)], ['phone words', 'laptop words'], 'both versions are still stored');

  await open();
  await app.type(box(), 'one tidy note');
  await done();
  await syncNow(app);
  await pushed(github, 'one tidy note');
  assert.deepEqual(alternatives(saved(github)[id].note), [], 'editing the combined note settles it');
  app.close();
});

test('pins made on two devices both stay, and an older saved list still counts', async () => {
  const github = publish(fakeGitHub());
  const app = await boot({ github, device: storage() });
  await app.connect();
  await until(() => app.$('.tile'), 'lessons');
  await app.go('#/subject/Making');
  await app.click('button', 'Pin');
  // Another device, which has not seen that pin, makes its own.
  await arrive(app, github, PREFS, serializeShard({ prefs: { 'pin:Computing': elsewhere(undefined, true) } }, 1));
  await app.go('#/');
  assert.deepEqual(app.$$('.tile b').map((n) => n.textContent).sort(), ['★ Computing', '★ Making']);
  app.close();

  assert.deepEqual([...pinned({ pins: ['Old', 'Gone'], 'pin:Gone': false, 'pin:New': true })], ['Old', 'New']);
});

test('a device with a fast clock cannot stop a flag being reopened or fixed', () => {
  const now = Date.now();
  const fast = now + 600_000;
  const flag = { id: 'm', kind: 'confusing' };
  const closed = { ...flag, ...closing(flag, fast) };
  const again = { ...closed, ...reopening(closed, {}, now) };
  assert.equal(flagState(again).open, true);
  assert.equal(flagState({ ...again, ...closing(again, now) }).open, false);
  const byAI = { m: { at: new Date(fast).toISOString(), reply: 'Done.' } };
  assert.equal(flagState({ ...flag, ...reopening(flag, byAI, now) }, byAI).open, true);
});

test('versions of a note are joined without repeats or blanks', () => {
  assert.equal(bothNotes('a b', ['a', '', ' c ']), 'a b\n\nc');
  assert.equal(bothNotes('', ['kept']), 'kept');
  assert.equal(bothNotes(undefined), '');
});
