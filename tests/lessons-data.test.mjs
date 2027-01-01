// What must never be lost: sync between devices, working offline, and what is
// already on a device or in the data repository still being read after an update.
//
// tests/fixtures/lessons-device.json was written by the app as published on
// 2027-01-01 (commit 064a71b). Do not regenerate it to make a test pass: if the
// new app cannot read it, real devices are in the same position.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { boot, storage, until } from './lessons-app.mjs';
import { fakeGitHub } from './fake-github.mjs';
import { publish } from './lessons-sample.mjs';

const fixture = JSON.parse(readFileSync(new URL('./fixtures/lessons-device.json', import.meta.url), 'utf8'));
const at = { first: { top: 1, bottom: 2, left: 1, right: 2 }, last: { top: 1, bottom: 2, left: 1, right: 2 } };

/** Put the saved database and settings onto a blank device. */
async function restore(device, { records, meta, local }) {
  const db = await new Promise((resolve, reject) => {
    const req = device.idb.open('lf-lessons', 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore('records', { keyPath: ['c', 'id'] }).createIndex('shard', 'shard');
      req.result.createObjectStore('dirty', { keyPath: 'shard' });
      req.result.createObjectStore('meta');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  const tx = db.transaction(['records', 'meta'], 'readwrite');
  for (const row of records) tx.objectStore('records').put(row);
  for (const [key, value] of Object.entries(meta)) tx.objectStore('meta').put(value, key);
  await new Promise((resolve) => { tx.oncomplete = resolve; });
  db.close();
  Object.assign(device.local, local);
  return device;
}

async function checkFixtureState(app) {
  assert.match(app.flagsLine(), /1 open flag · 1 note/);
  assert.match(app.view(), /In review · 1/);
  assert.deepEqual(app.$$('.tile b').map((n) => n.textContent).sort(), ['★ Making', 'Computing'].sort());
  await app.go('#/lesson/q-01');
  assert.equal(app.$('.dock3 button[aria-pressed]').textContent, '✓ Done');
  assert.equal(app.$('.dock3 a[href^="#/quiz"]').textContent, 'Quiz · 1/2');
  assert.match(app.view(), /Your marks · 2/);
  await app.go('#/marks');
  assert.match(app.view(), /why does it grow\?/);
  assert.match(app.view(), /Example please/);
}

test('progress, marks, tags and settings saved by the published app are still there', async () => {
  const app = await boot({ device: await restore(storage(), fixture) });
  await until(() => app.$('.tile'), 'home');
  await checkFixtureState(app);
  assert.deepEqual(app.problems, []);
  app.close();
});

test('the files the published app synced give a new device the same progress', async () => {
  const github = fakeGitHub();
  for (const [path, text] of Object.entries(fixture.repo)) github.handEdit(path, text);
  const app = await boot({ github });
  await app.connect();
  await until(() => /open flag/.test(app.flagsLine()), 'data pulled');
  await app.go('#/subject/Making');
  await app.go('#/');
  await checkFixtureState(app);
  assert.equal(github.log.filter((line) => line.startsWith('PATCH')).length, 0, 'reading old data rewrites nothing');
  app.close();
});

test('two devices share progress, and an offline one keeps working and catches up', async () => {
  const github = publish(fakeGitHub());
  const phone = storage();
  const laptop = storage();

  let app = await boot({ github, device: phone });
  await app.connect();
  await until(() => app.$('.tile'), 'lessons');
  await app.go('#/read/q-01');
  await app.frame().say({ picked: { quote: 'Backpressure helps', at } });
  await app.click('.tagmenu button', 'Go deeper');
  await app.go('#/settings');
  await app.click('button', 'Edit tags');
  await app.type(app.$('dialog [aria-label="Tag name"]'), 'Remember');
  await app.click('dialog header button');
  await app.click('#sync');
  await app.click('dialog[aria-label=Sync] button', 'Sync now');
  await until(() => Object.keys(github.files()).some((p) => p.startsWith('lessons/data/marks/')), 'pushed');
  await until(() => Object.keys(github.files()).some((p) => p.startsWith('lessons/data/tags/')), 'pushed tags');
  app.close();

  app = await boot({ github, device: laptop });
  await app.connect();
  await until(() => /open flag/.test(app.flagsLine()), 'the flag arrives');
  await app.go('#/marks');
  assert.match(app.view(), /Backpressure helps/);
  await app.go('#/settings');
  await app.click('button', 'Edit tags');
  assert.equal(app.$('dialog [aria-label="Tag name"]').value, 'Remember');
  await app.click('dialog header button');
  app.close();

  // Restart the phone with no network: lessons, marks and saving all still work.
  app = await boot({ device: phone });
  app.net.offline = true;
  await until(() => app.$('.tile'), 'offline start');
  await app.go('#/lesson/net-01');
  await app.click('.dock3 button', 'Mark done');
  await app.go('#/read/net-01');
  assert.match(app.frame().node.srcdoc, /A map of the network/);
  app.close();

  app = await boot({ github, device: phone });
  await until(() => Object.keys(github.files()).some((p) => p.startsWith('lessons/data/lessons/') && github.files()[p].includes('net-01')), 'offline change pushed', 20_000);
  app.close();
});

test('the More sheet says how sync stands and when it last ran, even after a restart offline', async () => {
  const github = publish(fakeGitHub());
  const device = storage();
  let app = await boot({ github, device });
  const row = () => app.$('dialog.menusheet .row.sync').textContent;
  assert.equal(app.$('#sync').hidden, true, 'nothing about sync in the header');
  await app.click('#more');
  assert.match(row(), /On this device.*sync is off/);
  await app.click('dialog.menusheet header button');
  await app.connect();
  await until(() => app.$('.tile'), 'lessons');
  assert.equal(app.$('#sync').hidden, true, 'and still nothing once synced');
  assert.match(readFileSync(new URL('../apps/lessons/index.html', import.meta.url), 'utf8'), /id="sync"[^>]* hidden>/, 'hidden before any script runs');
  await app.click('#more');
  assert.match(row(), /Synced.*Last synced just now/);
  await app.click('dialog.menusheet .row.sync');
  assert.equal(app.$('dialog.menusheet'), null);
  assert.ok(app.$('dialog[aria-label=Sync]').open, 'tapping it opens the sync sheet');
  app.close();

  app = await boot({ device });
  app.net.offline = true;
  await until(() => app.$('.tile'), 'offline start');
  await app.click('#more');
  assert.match(row(), /Last synced (just now|\d+ min ago)/);
  app.close();
});

test('the app only ever reads lesson files', async () => {
  const github = publish(fakeGitHub());
  const app = await boot({ github });
  await app.connect();
  await until(() => app.$('.tile'), 'lessons');
  await app.go('#/lesson/q-01');
  await app.click('.dock3 button', 'Mark done');
  await app.click('#sync').catch(() => {});
  app.window.document.querySelector('dialog[aria-label=Sync] button.primary:not([type=submit])').click();
  await until(() => Object.keys(github.files()).some((p) => p.startsWith('lessons/data/')), 'pushed');
  const written = github.history().filter((c) => c.message !== 'hand edit' && c.message !== 'init').flatMap((c) => c.changed);
  assert.ok(written.length);
  assert.ok(written.every((p) => p === 'lessons/meta.json' || p.startsWith('lessons/data/')), written.join());
  app.close();
});

test('every file the app loads is kept for offline use', () => {
  const dist = mkdtempSync(join(tmpdir(), 'lessons-offline-'));
  execFileSync(process.execPath, [fileURLToPath(new URL('../scripts/build.mjs', import.meta.url)), dist], { stdio: 'ignore' });
  const worker = readFileSync(join(dist, 'lessons', 'sw.js'), 'utf8');
  for (const folder of ['lib', 'screens']) {
    for (const name of readdirSync(join(dist, 'lessons', folder)).filter((n) => n.endsWith('.js'))) assert.ok(worker.includes(`"./${folder}/${name}"`), name);
  }
});
