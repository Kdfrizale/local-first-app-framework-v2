// Serverways in a real browser on a phone: an incident from brief to postmortem,
// building a design by tapping the canvas, telemetry, and a restart offline.
import assert from 'node:assert/strict';
import { fakeGitHub } from './fake-github.mjs';
import { browser, server, problems, device, step } from './harness.mjs';

const d = await device('phone', fakeGitHub(), { app: 'serverways' });
const { page, context } = d;
const card = page.locator('#result .card');
const inView = async (selector) => {
  const box = await page.locator(selector).boundingBox();
  const { width, height } = page.viewportSize();
  return box && box.x >= 0 && box.y >= 0 && box.x + box.width <= width + 1 && box.y + box.height <= height + 1;
};

await step('a phone screen: nothing wider than the screen, the run controls in reach', async () => {
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  for (const control of ['#runBtn', '#dashBtn', '#soundBtn', '#speeds']) assert.equal(await inView(control), true, control);
  assert.equal(await page.locator('#panel').textContent().then((t) => t.includes('undefined')), false);
});

await step('an incident: investigate, diagnose, run again, read the postmortem', async () => {
  await card.getByRole('button', { name: 'Investigate the shipped design' }).click();
  await page.click('#speeds [data-speed="16"]');
  await card.getByText('Evidence from the investigation run').waitFor({ timeout: 120_000 });
  await card.locator('[data-act="diag"]').first().click();
  await card.getByText('Not that one.').waitFor();
  await card.locator('[data-act="diag"]').nth(1).click();
  await card.getByRole('button', { name: 'Design the fix' }).click();
  // Run the design unchanged: the results card must appear and call the incident open.
  await page.click('#runBtn', { force: true }); // the button pulses, so it never counts as still
  await card.getByText('Still open').waitFor({ timeout: 120_000 });
  await card.getByText('Postmortem').waitFor();
  await card.getByText('Busiest over the whole run').waitFor();
});

await step('telemetry and traces open and close', async () => {
  await card.locator('[data-act="edit"]').click();
  await page.click('#dashBtn');
  await page.getByRole('button', { name: 'Traces' }).click();
  await page.locator('.tr-row').first().waitFor();
  await page.click('#dashClose');
});

const tap = async (x, y) => page.locator('#cv').click({ position: { x, y } });
const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('serverways.save.v2')));

await step('build a design by tapping: place, wire, run', async () => {
  await page.locator('#scens [data-id="launch"]').click();
  // Start from an empty canvas, whatever was there.
  await page.evaluate(() => localStorage.setItem('serverways.save.v2', JSON.stringify({ nodes: [], edges: [], nextId: 1, level: 'intermediate', scen: 'launch' })));
  await page.reload();
  const { width, height } = await page.locator('#cv').boundingBox();
  const spots = [['lb', width * 0.3], ['service', width * 0.55], ['db', width * 0.8]];
  for (const [kind, x] of spots) {
    await page.click(`#rail [data-kind="${kind}"]`);
    await tap(x, height * 0.3);
  }
  assert.deepEqual((await saved()).nodes.map((n) => n.kind), ['lb', 'service', 'db']);
  // The clients dot sits at a fixed spot in the world (x 110 of 1400, halfway down).
  const zoom = Math.max(0.3, Math.min(width / (1400 * 0.9), height / (820 * 0.9)));
  await page.click('#zFit');
  const stored = (await saved()).nodes;
  const xs = [110, ...stored.map((n) => n.x)];
  const ys = [410, ...stored.map((n) => n.y)];
  const fit = {
    w: Math.max(...xs) - Math.min(...xs) + 184,
    h: Math.max(...ys) - Math.min(...ys) + 148,
    cx: (Math.max(...xs) + Math.min(...xs)) / 2,
    cy: (Math.max(...ys) + Math.min(...ys)) / 2,
  };
  const z = Math.max(0.3, Math.min(1.25, width / fit.w, height / fit.h));
  assert.ok(z >= zoom * 0.9);
  const at = (p) => [(p.x - fit.cx) * z + width / 2, (p.y - fit.cy) * z + height / 2];
  await page.click('#rail [data-tool="connect"]');
  const chain = [{ x: 110, y: 410 }, ...stored];
  for (let i = 0; i + 1 < chain.length; i++) {
    await tap(...at(chain[i]));
    await tap(...at(chain[i + 1]));
  }
  assert.equal((await saved()).edges.length, 3);
  await page.click('#speeds [data-speed="16"]');
  await page.click('#runBtn', { force: true }); // the button pulses, so it never counts as still
  await card.getByText(/The design (held|broke)/).waitFor({ timeout: 180_000 });
});

await step('it starts again with no network, and keeps the design', async () => {
  await context.setOffline(true);
  await page.reload();
  await page.locator('#scens [data-id="launch"][aria-pressed="true"]').waitFor();
  assert.equal((await saved()).nodes.length, 3);
  assert.equal(await page.evaluate(() => document.fonts.load('600 14px "Space Grotesk"').then((f) => f.length)), 1);
});

assert.deepEqual(problems, []);
await browser.close();
server.close();
