// The teaching parts in a real browser on a phone: the bet, locked tools, the diagnosis,
// prices, undo, the goal meters, the three stars and a result to copy.
import assert from 'node:assert/strict';
import { fakeGitHub } from './fake-github.mjs';
import { browser, server, problems, device, step } from './harness.mjs';

const d = await device('phone', fakeGitHub(), { app: 'serverways' });
const { page } = d;
const card = page.locator('#result .card');
const shots = process.env.SHOTS;
const shot = async (name) => shots && page.screenshot({ path: `${shots}/${name}.png` });
const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('serverways.save.v2')));
/** Screen position of a part, from the stored design and the same framing the app uses. */
const tapNode = async (index) => {
  const box = await page.locator('#cv').boundingBox();
  const cardBox = await card.boundingBox();
  // The bet frames every part above the card: try down the middle until one answers.
  const room = cardBox ? cardBox.y - box.y : box.height;
  await page.mouse.click(box.x + box.width / 2, box.y + room * index);
};

await step('an incident opens on the diagram, a bet and locked tools', async () => {
  await page.click('#levelBtn');
  await page.click('#scens [data-id="easy-launch-reads"]');
  await card.getByText('Place your bet').waitFor();
  assert.equal(await page.locator('#rail.locked').count(), 1);
  assert.equal(await page.locator('#goal .meter').count(), 3);
  const c = await card.boundingBox();
  assert.ok(c.height < page.viewportSize().height * 0.45, `the card leaves the diagram in sight: ${c.height}`);
  await shot('1-bet');
});

await step('tapping a part places the bet and starts the run', async () => {
  for (let at = 0.95; at > 0.5 && (await page.locator('#result:not([hidden])').count()); at -= 0.04) await tapNode(at);
  await page.locator('#editBtn:not([hidden])').waitFor();
  await page.click('#speedBtn');
  await page.click('#speeds [data-speed="16"]');
  await card.getByText('Evidence from the investigation run').waitFor({ timeout: 120_000 });
  await card.locator('.betline').getByText(/bet|bet\./i).first().waitFor();
  await shot('2-diagnose');
});

await step('naming the cause unlocks the tools; a change shows its price and can be undone', async () => {
  await card.locator('[data-act="diag"]').nth(1).click();
  await card.getByRole('button', { name: 'Design the fix' }).click();
  assert.equal(await page.locator('#rail.locked').count(), 0);
  const before = (await saved()).nodes.length;
  assert.equal(await page.locator('#undoBtn').isDisabled(), true);
  await page.click('#rail [data-kind="cache"]');
  const box = await page.locator('#cv').boundingBox();
  await page.mouse.click(box.x + box.width * 0.15, box.y + box.height * 0.5);
  await shot('dbg');
  assert.equal((await saved()).nodes.length, before + 1, await page.locator('#hint').textContent());
  await page.click('#rail [data-tool="select"]');
  await page.click('#goal');
  await page.locator('#panel').getByText('Budget').waitFor();
  await page.locator('#panel [data-act="closeSheet"]').click();
  await page.click('#undoBtn');
  assert.equal((await saved()).nodes.length, before);
});

await step('an unchanged run is over the limit, says by how much and offers a nudge the second time', async () => {
  for (let i = 0; i < 2; i++) {
    await page.click('#runBtn', { force: true });
    await card.getByText('Still open').waitFor({ timeout: 120_000 });
    if (i === 0) await card.locator('[data-act="edit"]').click();
  }
  await card.locator('.goals .miss').first().waitFor();
  await card.getByText('Stuck? A nudge').waitFor();
  assert.ok((await page.locator('#goal .over-limit').count()) >= 1);
  await card.locator('[data-act="edit"]').click();
});

await step('the winning design takes three stars and gives a result to copy', async () => {
  await page.click('#levelBtn');
  await page.click('#scens [data-id="int-ghost-products"]');
  await card.getByText('Place your bet').waitFor();
  await shot('3-five-parts');
  await card.getByRole('button', { name: 'Investigate the shipped design' }).click();
  await card.getByText('Evidence from the investigation run').waitFor({ timeout: 120_000 });
  await card.locator('[data-act="diag"]').filter({ hasText: /./ }).first().waitFor();
  const n = await card.locator('[data-act="diag"]').count();
  for (let i = 0; i < n && !(await card.getByRole('button', { name: 'Design the fix' }).count()); i++) await card.locator('[data-act="diag"]').nth(i).click();
  await card.getByRole('button', { name: 'Design the fix' }).click();
  // Choose the fix on the cache: keep "not found" answers for a minute.
  const cache = (await saved()).nodes.find((x) => x.kind === 'cache');
  assert.ok(cache);
  await page.evaluate(async () => {
    const design = JSON.parse(localStorage.getItem('serverways.save.v2'));
    design.nodes.find((x) => x.kind === 'cache').cfg.negTtlSec = 60;
    const { openStore } = await import('./lib/store.js');
    const store = await openStore((await import('./app.config.js')).default);
    await store.insert('designs', { id: 'current', design });
    store.close();
  });
  await page.reload();
  await page.click('#speedBtn');
  await page.click('#speeds [data-speed="16"]');
  await page.click('#runBtn', { force: true });
  await card.getByText('Incident resolved').waitFor({ timeout: 120_000 });
  assert.equal(await card.locator('.star.on').count(), 3);
  await card.getByRole('button', { name: 'Copy result' }).click();
  await page.locator('#shareOut').getByText('★★★').waitFor();
  await card.locator('.stars').scrollIntoViewIfNeeded();
  await shot('4-won');
});

assert.deepEqual(problems, []);
await browser.close();
server.close();
