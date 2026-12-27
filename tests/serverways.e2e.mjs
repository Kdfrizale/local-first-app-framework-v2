// Serverways in a real browser on a phone: an incident from brief to postmortem,
// building a design by tapping the canvas, telemetry, and a restart offline.
import assert from 'node:assert/strict';
import { fakeGitHub } from './fake-github.mjs';
import { browser, server, problems, device, connect, closeSheet, step, until } from './harness.mjs';

const github = fakeGitHub();
const d = await device('phone', github, { app: 'serverways' });
const { page, context } = d;
const card = page.locator('#result .card');
const inView = async (selector) => {
  const box = await page.locator(selector).boundingBox();
  const { width, height } = page.viewportSize();
  return box && box.x >= 0 && box.y >= 0 && box.x + box.width <= width + 1 && box.y + box.height <= height + 1;
};

const level = async (id) => {
  await page.click('#levelBtn');
  await page.click(`#scens [data-id="${id}"]`);
};

await step('the level list shows every level with its stars', async () => {
  await page.click('#levelBtn');
  assert.equal(await page.locator('#scens button').count(), 18);
  assert.equal(await page.locator('#starTotal').textContent(), '0 of 54 stars');
  await page.click('#scens [data-id="easy-launch-reads"]');
});

await step('a phone screen: nothing wider than the screen, the run controls in reach', async () => {
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  for (const control of ['#runBtn', '#speedBtn', '#levelBtn', '#dashBtn', '#menuBtn', '#rail [data-tool="delete"]', '.hud .stat:last-child']) assert.equal(await inView(control), true, control);
  assert.equal(await page.locator('#panel').textContent().then((t) => t.includes('undefined')), false);
});

const speed = async (x) => {
  await page.click('#speedBtn');
  await page.click(`#speeds [data-speed="${x}"]`);
};

await step('an incident: investigate, diagnose, run again, read the postmortem', async () => {
  await card.getByRole('button', { name: 'Investigate the shipped design' }).click();
  await speed(16);
  await card.getByText('Evidence from the investigation run').waitFor({ timeout: 120_000 });
  await card.locator('[data-act="diag"]').first().click();
  await card.getByText('Not that one.').waitFor();
  await card.locator('[data-act="diag"]').nth(1).click();
  await card.getByRole('button', { name: 'Design the fix' }).click();
  // Run the design unchanged: the results card must appear and call the incident open.
  await page.click('#runBtn', { force: true }); // the button pulses, so it never counts as still
  await card.getByText('Still open').waitFor({ timeout: 120_000 });
  await card.getByText('Postmortem (gives away the fix)').waitFor();
  await card.getByText('Busiest over the whole run').waitFor();
});

await step('a lost run names the part to look at, compares with the last run and opens its chart', async () => {
  await card.getByText('Look at Database #3 first').waitFor();
  await card.getByText('Compared with your last run').waitFor();
  await card.locator('[data-act="inspect"]').click();
  await page.locator('#dash:not([hidden]) #bigChart').waitFor();
  await page.click('#dashClose');
});

await step('telemetry and traces open and close', async () => {
  await page.click('#dashBtn');
  await page.getByRole('button', { name: 'Traces' }).click();
  await page.locator('.tr-row').first().waitFor();
  await page.click('#dashClose');
});

const tap = async (x, y) => page.locator('#cv').click({ position: { x, y } });
const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('serverways.save.v2')));

await step('build a design by tapping: place, wire, run', async () => {
  await level('launch');
  await page.evaluate(async () => {
    const design = { nodes: [], edges: [], nextId: 1, level: 'intermediate', scen: 'launch' };
    localStorage.setItem('serverways.save.v2', JSON.stringify(design));
    const { openStore } = await import('./lib/store.js');
    const store = await openStore((await import('./app.config.js')).default);
    await store.insert('designs', { id: 'current', design });
    store.close();
  });
  await page.reload();
  await page.click('#zFit');
  const { width, height } = await page.locator('#cv').boundingBox();
  const spots = [['lb', 0.36], ['service', 0.6], ['db', 0.84]];
  for (const [kind, y] of spots) {
    await page.click(`#rail [data-kind="${kind}"]`);
    await tap(width / 2, height * y);
  }
  assert.deepEqual((await saved()).nodes.map((n) => n.kind), ['lb', 'service', 'db']);
  const z = Math.min(1.2, width / 390, (height - 46) / 500);
  const chain = [[width / 2, 46 + 34 * z], ...spots.map(([, y]) => [width / 2, height * y])];
  await page.click('#rail [data-tool="connect"]');
  for (let i = 0; i + 1 < chain.length; i++) {
    await tap(...chain[i]);
    await tap(...chain[i + 1]);
  }
  assert.equal((await saved()).edges.length, 3);
  await speed(16);
  await page.click('#runBtn', { force: true });
  await card.getByText(/The design (held|broke)/).waitFor({ timeout: 180_000 });
});

await step('it starts again with no network, and keeps the design', async () => {
  await context.setOffline(true);
  await page.reload();
  await page.locator('#scens [data-id="launch"][aria-pressed="true"]').waitFor({ state: 'attached' });
  assert.equal((await saved()).nodes.length, 3);
  assert.equal(await page.evaluate(() => document.fonts.load('600 14px "Space Grotesk"').then((f) => f.length)), 1);
});

const openSync = async (dev) => {
  await dev.page.click('#menuBtn');
  await connect(dev);
};

await step('a win earns stars that reach a second device with the design', async () => {
  await context.setOffline(false);
  const node = (id, kind, x, y, cfg = {}) => ({ id, kind, x, y, size: 3, cfg });
  await level('launch');
  await openSync(d);
  await until(() => Object.keys(github.files()).some((f) => f.startsWith('serverways/')), 'the first sync');
  await closeSheet(d);
  const win = {
    level: 'intermediate', scen: 'launch', nextId: 6,
    nodes: [node(1, 'lb', 300, 410), node(2, 'service', 620, 260), node(3, 'service', 620, 560), node(4, 'db', 940, 260, { indexCount: 3 }), node(5, 'db', 940, 560, { indexCount: 3 })],
    edges: [{ from: -1, to: 1 }, { from: 1, to: 2 }, { from: 1, to: 3 }, { from: 2, to: 4 }, { from: 2, to: 5 }, { from: 3, to: 4 }, { from: 3, to: 5 }],
  };
  await page.evaluate(async (design) => {
    const { openStore } = await import('./lib/store.js');
    const store = await openStore((await import('./app.config.js')).default);
    await store.insert('designs', { id: 'current', design });
    store.close();
  }, win);
  await page.reload();
  await speed(16);
  await page.click('#runBtn', { force: true });
  await card.getByText('The design held the spike.').waitFor({ timeout: 180_000 });
  const stars = await card.locator('.star.on').count();
  assert.ok(stars >= 1);
  await page.click('#menuBtn');
  await page.click('#sync');
  await page.getByRole('button', { name: 'Sync now' }).click();
  await until(() => Object.entries(github.files()).some(([f, text]) => f.startsWith('serverways/data/progress') && text.includes('"s1"')), 'stars to upload');
  await closeSheet(d);
  const other = await device('laptop', github, { app: 'serverways', options: { viewport: { width: 1280, height: 800 }, isMobile: false, hasTouch: false, deviceScaleFactor: 1 } });
  await openSync(other);
  await closeSheet(other);
  await until(async () => (await other.page.locator('#levelBtn .ic.on').count()) === stars, 'stars to arrive');
  await until(async () => (await other.page.evaluate(() => JSON.parse(localStorage.getItem('serverways.save.v2'))?.nodes.length)) === 5, 'the design to arrive');
  if (process.env.SHOTS) await other.page.screenshot({ path: `${process.env.SHOTS}/5-laptop.png` });
});

assert.deepEqual(problems, []);
await browser.close();
server.close();
