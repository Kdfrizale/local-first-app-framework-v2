// The library in a real browser on a phone: finding an app, installing it,
// separate identities, and working with no network.
import assert from 'node:assert/strict';
import { fakeGitHub } from './fake-github.mjs';
import { browser, server, origin, problems, device, step, root } from './harness.mjs';
import { readRegistry } from '../scripts/registry.mjs';

const { apps } = readRegistry(root);
const d = await device('phone', fakeGitHub(), { app: 'home' });
const { page, context } = d;
const tiles = () => page.locator('.tile').evaluateAll((all) => all.map((t) => t.dataset.id));

await step('every app is on the shelves, with its art, and the screen does not scroll sideways', async () => {
  assert.deepEqual((await tiles()).sort(), apps.map((a) => a.id).sort());
  await page.waitForFunction(() => [...document.querySelectorAll('#main img[src]')].every((i) => i.loading === 'lazy' || i.naturalWidth > 0));
  const art = await page.evaluate(() => Promise.all([...document.querySelectorAll('.tile img')].map((i) => fetch(i.src).then((r) => r.ok))));
  assert.ok(art.every(Boolean));
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
});

await step('filter and search', async () => {
  await page.getByRole('button', { name: 'Games' }).click();
  assert.deepEqual(await tiles(), apps.filter((a) => a.section === 'games').map((a) => a.id));
  await page.getByRole('button', { name: 'All' }).click();
  await page.fill('#search', 'barcode');
  assert.deepEqual(await tiles(), ['bookshelf']);
  await page.fill('#search', 'zzzz');
  await page.getByText('Nothing here matches').waitFor();
  await page.fill('#search', '');
});

await step('a sheet opens from a tile and Back closes it', async () => {
  await page.locator('.tile[data-id="lists"]').click();
  await page.locator('#sheet[open] #sheet-name', { hasText: 'Lists' }).waitFor();
  assert.equal(await page.locator('#sheet-install').getAttribute('href'), '../lists/?get=1');
  await page.goBack();
  await page.waitForFunction(() => !document.getElementById('sheet').open);
  assert.equal(page.url(), `${origin}/home/`);
});

await step('each app has its own identity and scope, so they install side by side', async () => {
  const cdp = await context.newCDPSession(page);
  const seen = new Map();
  for (const id of ['home', ...apps.map((a) => a.id)]) {
    await page.goto(`${origin}/${id}/`);
    const { manifest, errors } = await cdp.send('Page.getAppManifest');
    assert.deepEqual(errors, [], id);
    assert.equal(manifest.scope, `${origin}/${id}/`);
    assert.ok(!seen.has(manifest.id), `${id} and ${seen.get(manifest.id)} share the identity ${manifest.id}`);
    seen.set(manifest.id, id);
  }
});

await step('the install helper shows only when you come from Install', async () => {
  await page.goto(`${origin}/lists/`);
  await page.locator('#add input').waitFor();
  assert.equal(await page.locator('#cabinet-bar').count(), 0);
  await page.goto(`${origin}/lists/?get=1`);
  await page.locator('#cabinet-bar', { hasText: 'Install Lists' }).waitFor();
  await page.locator('#cabinet-bar', { hasText: 'menu' }).waitFor({ timeout: 10_000 });
  await page.getByRole('button', { name: 'Not now' }).click();
  assert.equal(await page.locator('#cabinet-bar').count(), 0);
});

await step('with no network: the library opens, and marks what it cannot run yet', async () => {
  await page.goto(`${origin}/home/`);
  await page.waitForFunction(() => navigator.serviceWorker.controller);
  // As if the garden had never been opened on this device.
  await page.evaluate(async () => { for (const n of await caches.keys()) if (n.startsWith('lf-garden-')) await caches.delete(n); });
  // Really gone: the server stops, so only the saved copies can answer.
  server.closeAllConnections();
  await new Promise((done) => server.close(done));
  await page.reload();
  await page.locator('.tile[data-id="garden"]').waitFor();
  await page.locator('#recent-row', { hasText: 'Lists' }).waitFor();
  await page.waitForFunction(() => [...document.querySelectorAll('.tile img')].slice(0, 2).every((i) => i.complete && i.naturalWidth > 0));
  // The emulated network does not reach navigator.onLine here, so say it outright.
  await page.evaluate(() => { Object.defineProperty(navigator, 'onLine', { get: () => false }); dispatchEvent(new Event('offline')); });
  await page.waitForFunction(() => document.querySelector('.tile[data-id="garden"]').classList.contains('away'));
  assert.equal(await page.locator('.tile[data-id="lists"]').evaluate((t) => t.classList.contains('away')), false);
  await page.goto(`${origin}/lists/`);
  await page.locator('#add input').waitFor();
});

assert.deepEqual(problems, []);
await browser.close();
console.log('library: all passed');
