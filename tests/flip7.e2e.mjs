// The Flip 7 score keeper in a real browser: a whole game on a phone, offline,
// then a second phone through the stand-in GitHub.
import assert from 'node:assert/strict';
import { fakeGitHub } from './fake-github.mjs';
import { browser, server, problems, device, connect, closeSheet, pill, until, step, fastTiming } from './harness.mjs';

fastTiming('flip7');
const github = fakeGitHub();
const phone = (name) => device(name, github, { app: 'flip7' });
const d = await phone('phone');
const { page } = d;

const total = (p, name) => p.locator('.player', { hasText: name }).locator('.total').textContent();
const tapCards = async (numbers, mods = []) => {
  await page.click('#tab-cards');
  for (const n of numbers) await page.click(`[data-number="${n}"]`);
  for (const m of mods) await page.click(m === 'x2' ? '[data-x2]' : `[data-plus="${m}"]`);
  await page.click('#save');
};
const typeTotal = async (n) => {
  await page.click('#tab-total');
  await page.fill('#typed', String(n));
  await page.press('#typed', 'Enter');
};
const openPlayer = (name) => page.locator('.player', { hasText: name }).locator('button').click();
const sheetTitle = () => page.locator('#entry-title').textContent();

await step('add players and start a game', async () => {
  await page.click('#new-game');
  assert.equal(await page.locator('#start').isDisabled(), true);
  for (const name of ['Ana', 'Ben', 'Cy']) {
    await page.fill('#new-name', name);
    await page.press('#new-name', 'Enter');
    await page.locator('.chip[aria-pressed=true]', { hasText: name }).waitFor();
  }
  await page.click('#start');
  await page.locator('#subtitle', { hasText: 'Round 1' }).waitFor();
  assert.equal(await page.locator('.player', { hasText: 'Ana' }).locator('.tag', { hasText: 'Deals' }).count(), 1);
});

await step('a round goes around the table: cards, bust, typed total', async () => {
  await openPlayer('Ana');
  // A new hand starts on the total box, ready to type.
  assert.equal(await page.locator('#by-total').isVisible(), true);
  assert.equal(await page.evaluate(() => document.activeElement.id), 'typed');
  await page.click('#tab-cards');
  for (const n of [3, 7, 12]) await page.click(`[data-number="${n}"]`);
  await page.click('[data-x2]');
  await page.click('[data-plus="4"]');
  assert.equal(await page.locator('#sum').textContent(), '48');
  assert.equal(await page.locator('#formula').textContent(), '(3 + 7 + 12) × 2 + 4');
  await page.click('#save');
  await until(async () => (await sheetTitle()) === 'Ben', 'Ben is next');
  assert.equal(await page.locator('#by-total').isVisible(), true);
  await page.click('#bust');
  await until(async () => (await sheetTitle()) === 'Cy', 'Cy is next');
  await typeTotal(25);
  await page.locator('#entry').waitFor({ state: 'hidden' });
  await page.locator('#subtitle', { hasText: 'Round 2' }).waitFor();
  assert.equal(await total(page, 'Ana'), '48');
  assert.equal(await total(page, 'Ben'), '0');
  assert.equal(await total(page, 'Cy'), '25');
});

await step('seven number cards is Flip 7, and an eighth is refused', async () => {
  await openPlayer('Ana');
  await page.click('#tab-cards');
  for (const n of [0, 1, 2, 3, 4, 5, 6, 7]) await page.click(`[data-number="${n}"]`);
  assert.equal(await page.locator('[data-number="7"]').getAttribute('aria-pressed'), 'false');
  assert.equal(await page.locator('#sum').textContent(), '36');
  await page.click('#save');
  await page.click('#entry-close');
  assert.equal(await total(page, 'Ana'), '84');
});

await step('change an earlier score from the round table, then undo the change', async () => {
  await page.click('[data-cell^="1."]:has-text("Bust")');
  assert.equal(await sheetTitle(), 'Ben');
  await typeTotal(30);
  await until(async () => (await total(page, 'Ben')) === '30', 'Ben has 30');
  await page.locator('.toast button', { hasText: 'Undo' }).click();
  await until(async () => (await total(page, 'Ben')) === '0', 'bust is back');
  await page.click('[data-cell^="1."]:has-text("25")');
  await page.click('#clear');
  await until(async () => (await total(page, 'Cy')) === '0', 'Cy is cleared');
  await page.locator('.toast button', { hasText: 'Undo' }).click();
  await until(async () => (await total(page, 'Cy')) === '25', 'cleared score is back');
});

await step('everything survives a reload with no network', async () => {
  await d.setOffline(true);
  await page.reload();
  await page.locator('#subtitle', { hasText: 'Round 2' }).waitFor();
  assert.equal(await total(page, 'Ana'), '84');
  await d.setOffline(false);
});

await step('reaching 200 wins at the end of the round; play again moves the deal on', async () => {
  await openPlayer('Ben');
  await typeTotal(210);
  await until(async () => (await sheetTitle()) === 'Cy', 'Cy still to play');
  assert.equal(await page.locator('#banner').isHidden(), true);
  await typeTotal(10);
  await page.locator('#banner', { hasText: 'Ben wins' }).waitFor();
  await page.click('#again');
  await page.locator('#subtitle', { hasText: 'Round 1' }).waitFor();
  assert.equal(await page.locator('.player', { hasText: 'Ben' }).locator('.tag', { hasText: 'Deals' }).count(), 1);
});

await step('Back returns to the list; a late player can join; a deleted game can be undone', async () => {
  await page.click('#back');
  await page.locator('#games li').nth(1).waitFor();
  await page.locator('#games li', { hasText: 'Not started' }).locator('button').click();
  await page.click('#edit-table');
  await page.fill('#late-name', 'Di');
  await page.press('#late-name', 'Enter');
  await page.locator('#seats li', { hasText: 'Di' }).waitFor();
  await page.click('#table-close');
  assert.equal(await page.locator('.player').count(), 4);
  await page.click('#edit-table');
  await page.click('#delete-game');
  await until(async () => (await page.locator('#games li').count()) === 1, 'one game left');
  await page.locator('.toast button', { hasText: 'Undo' }).click();
  await until(async () => (await page.locator('#games li').count()) === 2, 'game restored');
});

await step('a second phone sees the same games after syncing', async () => {
  await connect(d);
  await pill(d, 'Synced');
  await closeSheet(d);
  const other = await phone('other');
  await connect(other);
  await pill(other, 'Synced');
  await closeSheet(other);
  await other.page.locator('#games li', { hasText: 'Ben won with 210' }).waitFor();
});

await step('two phones that score one hand differently offline are asked which is right', async () => {
  const other = await phone('third');
  await connect(other);
  await pill(other, 'Synced');
  await closeSheet(other);
  const openGame = async (p) => {
    if (await p.locator('#back').isVisible()) await p.click('#back');
    await p.locator('#games li', { hasText: 'Not started' }).locator('button').click();
  };
  await openGame(page);
  await openGame(other.page);
  await d.setOffline(true);
  await other.setOffline(true);
  for (const [p, value] of [[page, 11], [other.page, 22]]) {
    await p.locator('.player', { hasText: 'Ana' }).locator('button').click();
    await p.click('#tab-total');
    await p.fill('#typed', String(value));
    await p.press('#typed', 'Enter');
    await p.click('#entry-close');
  }
  const syncNow = async (p) => {
    await p.click('#sync');
    await p.locator('dialog[aria-label=Sync] button', { hasText: 'Sync now' }).click();
    await closeSheet({ page: p });
  };
  await d.setOffline(false);
  await syncNow(page);
  await pill(d, 'Synced');
  await other.setOffline(false);
  await syncNow(other.page);
  await other.page.locator('td button.clash').waitFor();
  await other.page.locator('td button.clash').click();
  assert.equal(await other.page.locator('#conflict button').count(), 2);
  await other.page.locator('#conflict button', { hasText: '22' }).click();
  await until(async () => (await total(other.page, 'Ana')) === '22', 'the chosen score stands');
  await until(async () => (await other.page.locator('td button.clash').count()) === 0, 'the question is settled');
});

assert.deepEqual(problems, []);
await browser.close();
server.close();
console.log('flip7: all passed');
