// A new player on a phone plays all five first steps by doing only what the coach says:
// tapping what is lit and what is ringed. Then the first incident opens.
import assert from 'node:assert/strict';
import { fakeGitHub } from './fake-github.mjs';
import { browser, server, problems, device, step } from './harness.mjs';

const d = await device('phone', fakeGitHub(), { app: 'serverways' });
const { page } = d;
const card = page.locator('#result .card');
const shots = process.env.SHOTS;
let n = 0;
const shot = async (name) => shots && page.screenshot({ path: `${shots}/fs-${String(++n).padStart(2, '0')}-${name}.png` });

const tapStage = async ([x, y]) => {
  const box = await page.locator('#cv').boundingBox();
  await page.mouse.click(box.x + x, box.y + y);
};
/** Follow the coach until a result card shows. Returns what it said. */
async function follow(level) {
  const said = [];
  for (let i = 0; i < 150; i++) {
    if (await page.locator('#result:not([hidden]) .basic-result').count()) return said;
    await page.waitForTimeout(150);
    const text = await page.locator('#coach').textContent();
    if (!text) { await page.waitForTimeout(500); continue; }
    if (said.at(-1) !== text) { said.push(text); await shot(`${level}-coach`); }
    const lit = page.locator('.lit');
    const at = JSON.parse((await page.locator('#coach').getAttribute('data-at')) || '[]');
    if (/empty spot/.test(text)) await tapStage(at[0]);
    else if (/wire that|wire between/.test(text)) await tapStage(at.at(-1));
    else if (/Tap the (users|balancer|server|Cache|Service|Database|new server)|Now tap the/.test(text) && at.length) await tapStage(at[0]);
    else if (await lit.count()) {
      const isRun = (await lit.first().getAttribute('id')) === 'runBtn';
      await lit.first().click({ force: true });
      if (isRun) await page.locator('#editBtn:not([hidden])').waitFor();
    }
    else throw new Error(`the coach points at nothing: ${text}`);
  }
  throw new Error(`stuck at ${level}: ${said.join(' / ')}`);
}

await step('a new player lands on step 1 with only what it needs', async () => {
  await page.locator('#coach', { hasText: 'Tap Service' }).waitFor();
  assert.equal(await page.locator('#rail .tool:visible').count(), 3);
  assert.equal(await page.locator('.hud').isVisible(), false);
  assert.equal(await page.locator('#goal .meter').count(), 1);
  await shot('start');
});

for (const level of ['server', 'bigger', 'balancer', 'database', 'cache']) {
  await step(`first steps: ${level}, by following the coach`, async () => {
    let said = await follow(level);
    await shot(`${level}-result`);
    // levels that begin with a problem break first, then hold once fixed
    if (await card.getByText('It broke.').count()) {
      assert.notEqual(level, 'server');
      await card.getByRole('button', { name: 'Fix it' }).click();
      said = said.concat(await follow(level));
      await shot(`${level}-fixed`);
    } else assert.equal(level, 'server');
    await card.getByText('It held.').waitFor();
    assert.equal(await card.locator('.star.on').count(), 3, `${level}: ${await card.textContent()}`);
    console.log(`    ${said.length} coach lines`);
    await card.locator('[data-act="next"]').click();
  });
}

await step('after the five steps the first incident opens with every tool', async () => {
  await card.getByText('Place your bet').waitFor();
  assert.equal(await page.locator('#rail .tool:visible').count(), 8);
  assert.equal(await card.locator('[data-act="basics"]').count(), 0);
  await page.click('#levelBtn');
  assert.equal(await page.locator('#starTotal').textContent(), '15 of 54 stars');
  await shot('levels');
});

assert.deepEqual(problems, []);
await browser.close();
server.close();
