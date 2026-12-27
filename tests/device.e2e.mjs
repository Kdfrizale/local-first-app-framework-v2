// Every app that syncs through framework/device: it shows the button, connects,
// and carries progress to a second device without touching what is already there.
import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fakeGitHub } from './fake-github.mjs';
import { browser, device, dist, problems, root, server, until } from './harness.mjs';
import { stable } from '../framework/device/bridge.js';
import { readRegistry } from '../scripts/registry.mjs';

const synced = readRegistry(root).apps.filter((a) => existsSync(join(root, a.dir, 'sync.config.js')));
const configs = {};
for (const app of synced) configs[app.id] = (await import(join(root, app.dir, 'sync.config.js'))).default;

// Short timings so the test does not sit through real debounce delays.
for (const app of synced) {
  const path = join(dist, app.id, 'sync.config.js');
  writeFileSync(path, readFileSync(path, 'utf8').replace('export default {', 'export default {\n  timing: { idle: 300, maxWait: 1000, minGap: 100, poll: 2000, stale: 0 },'));
}

const button = 'lf-sync button.pill';
// The button lives on each app's home screen; a first visit may open straight into a lesson.
async function goHome(page) {
  for (let i = 0; i < 3 && !(await page.locator(button).isVisible()); i++) await page.click(await page.locator('#leave').count() ? '#leave' : '#back');
}
async function connect(page) {
  // A first-run intro covers the whole page: put it away, as a person would.
  await page.evaluate(() => {
    document.querySelectorAll('dialog[open]').forEach((d) => d.close());
    const intro = document.querySelector('div#sheet'); // Unnamed Sky's own overlay
    if (intro) intro.hidden = true;
  });
  await goHome(page);
  await page.click(button);
  await page.fill('lf-sync input[name=repo]', 'me/data');
  await page.fill('lf-sync input[name=token]', 'good-token');
  await page.click('lf-sync button[type=submit]');
  await page.locator('lf-sync dialog', { hasText: 'Connected to' }).waitFor();
}
const synchronised = (page) => page.locator(button, { hasText: 'Synced' }).waitFor({ state: 'attached', timeout: 20_000 });
const close = (page) => page.click('lf-sync dialog header button');
const step = (text) => console.log(`✓ ${text}`);

// A save in each app's own shape, written the way the app writes it (after a tap).
const sample = (save) => {
  if (save.kind === 'tables') return [save.key, save.at, { testTable: { one: { stars: 3, name: 'kept' } } }];
  if (save.kind === 'fields') return [save.key, save.at, { testField: { one: 3 } }];
  return [save.prefix ? `${save.prefix}test` : save.key, null, { testWhole: [1, 2, 3] }];
};

const only = process.env.ONLY?.split(',');
for (const app of synced.filter((a) => !only || only.includes(a.id))) {
  console.log(`  ${app.id}…`);
  const github = fakeGitHub();
  const a = await device(`${app.id} A`, github, { app: app.id });
  await a.page.locator(button).waitFor({ state: 'attached' });
  await a.page.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close()));
  await goHome(a.page);
  const box = await a.page.locator(button).boundingBox();
  assert.ok(box && box.x >= 0 && box.x + box.width <= 413, `${app.id}: the sync button is off screen ${JSON.stringify(box)}`);
  const save = configs[app.id].saves.find((s) => s.name !== 'meta');
  const [key, , value] = sample(save);
  // Progress made before sync was ever set up.
  await a.page.evaluate(() => { window.lfCapture.touched = true; });
  const wrote = await a.page.evaluate(([k, v]) => {
    const now = JSON.parse(localStorage.getItem(k) ?? '{}');
    const next = { ...now, ...v };
    localStorage.setItem(k, JSON.stringify(next));
    return next;
  }, [key, value]);
  await connect(a.page);
  await synchronised(a.page);
  await close(a.page);
  await a.page.waitForTimeout(1500);
  const files = Object.keys(github.files());
  assert.ok(files.some((f) => f.startsWith(`${app.id}/data/`)), `${app.id}: nothing reached the repository (${files})`);

  const b = await device(`${app.id} B`, github, { app: app.id });
  await b.page.locator(button).waitFor({ state: 'attached' });
  await connect(b.page);
  await b.page.waitForTimeout(1000);
  const reloaded = b.page.waitForEvent('load'); // newer progress loads once the sheet is closed
  await close(b.page);
  await reloaded;
  const field = Object.keys(value)[0];
  await until(async () => stable(await b.page.evaluate(([k, f]) => JSON.parse(localStorage.getItem(k) ?? '{}')[f] ?? null, [key, field]).catch(() => null)) === stable(wrote[field]),
    `${app.id}: the second device to receive the progress`);
  await synchronised(b.page);
  // A change on B comes back to A, which is asked before the page reloads.
  await b.page.locator(button).waitFor({ state: 'attached' });
  // Let the app finish its own start-up writes before changing its save behind it.
  await b.page.waitForTimeout(2500);
  await b.page.evaluate(([k, f]) => {
    window.lfCapture.touched = true;
    const now = JSON.parse(localStorage.getItem(k));
    now[f] = { changedOnB: { yes: true } };
    localStorage.setItem(k, JSON.stringify(now));
  }, [key, field]);
  // Reload, so the app reads the new save as it would its own, then let it sync.
  await b.page.waitForTimeout(600);
  await b.page.reload();
  await until(() => Object.values(github.files()).join('').includes('changedOnB'), `${app.id}: the change to reach the repository`);
  await a.page.reload(); // untouched after a reload, so newer progress loads by itself
  await a.page.waitForFunction(([k, f]) => JSON.stringify(JSON.parse(localStorage.getItem(k) ?? '{}')[f] ?? null).includes('changedOnB'),
    [key, field], { timeout: 20_000 });
  await a.context.close();
  await b.context.close();
  step(`${app.id}: connects, sends progress to a second device and takes its changes back`);
}

assert.deepEqual(problems, []);
step('no page errors or blocked requests');
await browser.close();
server.close();
