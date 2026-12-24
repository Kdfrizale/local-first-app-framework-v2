// The goals app in a real browser: making a goal and its measures, logging,
// charts, editing, undo, and two devices (one offline) ending up the same.
import assert from 'node:assert/strict';
import { fakeGitHub } from './fake-github.mjs';
import { server, browser, problems, device, connect, closeSheet, pill, until, step, fastTiming } from './harness.mjs';
import * as m from '../apps/goals/model.js';

fastTiming('goals');
const github = fakeGitHub();
const today = m.localDay();
let phone, laptop;

const card = (d, name) => d.page.locator('#goal .card', { has: d.page.locator('h2', { hasText: name }) });
const row = (d, name) => d.page.locator('#goals .row', { has: d.page.locator('.row-name', { hasText: name }) });
const submit = (d, sheet) => d.page.click(`#${sheet} form button[type=submit]`);
const closed = (d, sheet) => d.page.locator(`#${sheet}`).waitFor({ state: 'hidden' });

async function logValue(d, name, value, { date = today, note } = {}) {
  await d.page.click(`button[aria-label="Log ${name}"]`);
  await d.page.fill('#log-form input[name=date]', date);
  await d.page.fill('#log-value', String(value));
  if (note) await d.page.fill('#log-form input[name=note]', note);
  await submit(d, 'log-sheet');
  await closed(d, 'log-sheet');
}

/** Everything that syncs, in a stable order. */
const dump = (d) => d.page.evaluate(async () => {
  const { openStore } = await import('./lib/store.js');
  const store = await openStore((await import('./app.config.js')).default);
  const out = ['goals', 'measures', 'entries'].map((c) => store.all(c).map((r) => JSON.stringify(r, Object.keys(r).sort())).sort());
  store.close();
  return JSON.stringify(out);
});
const same = () => until(async () => (await dump(phone)) === (await dump(laptop)), 'devices to converge');

await step('goals installs: no installability errors', async () => {
  phone = await device('phone', github, { app: 'goals' });
  const cdp = await phone.context.newCDPSession(phone.page);
  const { installabilityErrors } = await cdp.send('Page.getInstallabilityErrors');
  assert.deepEqual(installabilityErrors.map((e) => e.errorId).filter((id) => id !== 'in-incognito'), []);
  await connect(phone);
  await pill(phone, 'Synced');
  await closeSheet(phone);
});

await step('a new goal with its lag measure, then lead measures', async () => {
  await phone.page.click('#new-goal');
  await submit(phone, 'goal-sheet');
  await phone.page.locator('#goal-form .error', { hasText: 'name' }).waitFor();
  await phone.page.fill('#goal-form input[name=title]', 'Get fit');
  await phone.page.fill('#goal-form textarea[name=why]', 'Keep up on the hills');
  await phone.page.fill('#goal-form input[name=start]', m.addDays(today, -30));
  await phone.page.fill('#goal-form input[name=deadline]', m.addDays(today, 30));
  await phone.page.fill('#goal-form input[name=lagName]', 'Weight');
  await submit(phone, 'goal-sheet');
  await phone.page.locator('#goal-form .error', { hasText: 'starting' }).waitFor();
  await phone.page.fill('#goal-form input[name=lagFrom]', '200');
  await phone.page.fill('#goal-form input[name=lagTo]', '180');
  await phone.page.fill('#goal-form input[name=lagUnit]', 'lb');
  await submit(phone, 'goal-sheet');
  await card(phone, 'Weight').waitFor();
  assert.match(await card(phone, 'Weight').textContent(), /From 200 to 180 lb/);

  for (const [name, target, period, how, unit] of [['Workouts', '3', 'week', 'count', ''], ['Sleep', '7', 'day', 'number', 'h']]) {
    await phone.page.click('#new-measure');
    assert.equal(await phone.page.locator('#measure-form input[value=lead]').isChecked(), true);
    await phone.page.fill('#measure-form input[name=name]', name);
    await phone.page.fill('#measure-form input[name=unit]', unit);
    await phone.page.fill('#measure-form input[name=target]', target);
    await phone.page.selectOption('#measure-form select[name=period]', period);
    await phone.page.selectOption('#measure-form select[name=how]', how);
    await submit(phone, 'measure-sheet');
    await card(phone, name).waitFor();
  }
});

await step('logging moves the chart, the progress and the pace verdict', async () => {
  await logValue(phone, 'Weight', 196, { date: m.addDays(today, -20) });
  await logValue(phone, 'Weight', 188.5, { note: 'after the run' });
  // Half way through the plan the line says 190.
  await card(phone, 'Weight').locator('.chip', { hasText: '1.5 lb ahead of pace' }).waitFor();
  assert.equal(await card(phone, 'Weight').locator('circle.dot').count(), 2);
  assert.match(await card(phone, 'Weight').locator('.readout').textContent(), /Latest.*188\.5 lb/);
  // A backdated value does not replace the latest.
  await logValue(phone, 'Weight', 199, { date: m.addDays(today, -25) });
  await card(phone, 'Weight').locator('.chip', { hasText: '1.5 lb ahead' }).waitFor();

  const add = phone.page.locator('button[aria-label="Add one Workouts"]');
  await add.click();
  await add.click();
  await add.click(); // three quick taps are three workouts
  await card(phone, 'Workouts').locator('.chip', { hasText: '✓ 3 of 3 this week' }).waitFor();
  await phone.page.click('button[aria-label="Undo one Workouts"]');
  await card(phone, 'Workouts').locator('.chip', { hasText: '2 of 3 this week' }).waitFor();
  await logValue(phone, 'Sleep', 7.5);
  await card(phone, 'Sleep').locator('.chip', { hasText: '✓ 7.5 of 7 h today' }).waitFor();
});

await step('touching one chart reads the same day on all of them', async () => {
  const weight = card(phone, 'Weight');
  await weight.locator('svg.chart').scrollIntoViewIfNeeded();
  const dot = await weight.locator('circle.dot').nth(1).boundingBox(); // the 20 days ago one
  await weight.locator('svg.chart').click({ position: await dot && await weight.locator('svg.chart').boundingBox().then((b) => ({ x: dot.x - b.x + 9, y: 60 })) });
  await weight.locator('.readout', { hasText: '196 lb' }).waitFor(); // snapped to the value
  const day = new Date(`${m.addDays(today, -20)}T00:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  assert.match(await card(phone, 'Sleep').locator('.readout').textContent(), new RegExp(day));
  await weight.locator('svg.chart').press('ArrowRight');
  await weight.locator('.readout', { hasText: '188.5 lb' }).waitFor();
});

await step('date ranges, including a custom one', async () => {
  await phone.page.click('.range:has-text("All")');
  await phone.page.click('.range:has-text("Custom")');
  await phone.page.fill('.custom input >> nth=0', m.addDays(today, -22));
  await phone.page.fill('.custom input >> nth=1', m.addDays(today, -10));
  await until(async () => (await card(phone, 'Weight').locator('circle.dot').count()) === 1, 'custom range to show one value');
  await phone.page.click('.range:has-text("3 months")');
});

await step('history edits and deletes a day, with undo', async () => {
  await card(phone, 'Weight').locator('button', { hasText: 'History (3)' }).click();
  await phone.page.locator('#history-list button', { hasText: '196 lb' }).click();
  assert.equal(await phone.page.inputValue('#log-value'), '196');
  await phone.page.click('#log-delete');
  await until(async () => (await phone.page.locator('#history-list li').count()) === 2, 'entry to go');
  await phone.page.click('#history-sheet .toast button');
  await until(async () => (await phone.page.locator('#history-list li').count()) === 3, 'entry to come back');
  await phone.page.click('#history-sheet [data-close]');
});

await step('a deleted tally starts again from nothing', async () => {
  await card(phone, 'Workouts').locator('button[aria-label="Log Workouts"]').click();
  await phone.page.click('#log-delete');
  await card(phone, 'Workouts').locator('.chip', { hasText: '0 of 3' }).waitFor();
  await phone.page.click('button[aria-label="Add one Workouts"]');
  await card(phone, 'Workouts').locator('.chip', { hasText: '1 of 3' }).waitFor();
});

await step('the scoreboard shows the goal, and back returns to it', async () => {
  await phone.page.click('#back');
  await row(phone, 'Weight').locator('strong', { hasText: '188.5' }).waitFor();
  await row(phone, 'Workouts').locator('.chip', { hasText: '1 of 3 this week' }).waitFor();
  await phone.page.click('button[aria-label="Add one Workouts"]');
  await row(phone, 'Workouts').locator('.chip', { hasText: '2 of 3 this week' }).waitFor();
});

await step('a second device gets everything', async () => {
  await pill(phone, 'Synced');
  laptop = await device('laptop', github, { app: 'goals', options: { viewport: { width: 1280, height: 800 }, isMobile: false, hasTouch: false } });
  await connect(laptop);
  await pill(laptop, 'Synced');
  await closeSheet(laptop);
  await row(laptop, 'Weight').locator('strong', { hasText: '188.5' }).waitFor();
  await same();
});

await step('offline edits on both combine: taps add up, two numbers for a day are both kept', async () => {
  await phone.setOffline(true);
  await laptop.setOffline(true);
  await phone.page.click('button[aria-label="Add one Workouts"]');
  await laptop.page.click('button[aria-label="Add one Workouts"]');
  await logValue(phone, 'Weight', 187);
  await logValue(laptop, 'Weight', 186);
  await phone.page.reload(); // the app and the data are on the device
  await row(phone, 'Weight').locator('strong', { hasText: '187' }).waitFor();
  await phone.setOffline(false);
  await pill(phone, 'Synced');
  await laptop.setOffline(false);
  await pill(laptop, 'Synced');
  await same();
  await row(phone, 'Workouts').locator('.chip', { hasText: '✓ 4 of 3' }).waitFor();
  await phone.page.click('.goal-head');
  await card(phone, 'Weight').locator('.conflict-note').click();
  await phone.page.locator('#log-conflict button', { hasText: '187' }).click();
  await phone.page.click('#log-sheet [data-close]');
  await card(phone, 'Weight').locator('.conflict-note').waitFor({ state: 'detached' });
  await same();
});

await step('editing a goal and switching how a measure is logged keep the history', async () => {
  await card(phone, 'Workouts').locator('button[aria-label="Edit Workouts"]').click();
  await phone.page.selectOption('#measure-form select[name=how]', 'number');
  await submit(phone, 'measure-sheet');
  await closed(phone, 'measure-sheet');
  await card(phone, 'Workouts').locator('.chip', { hasText: '✓ 4 of 3' }).waitFor();
  await phone.page.click('#edit-goal');
  await phone.page.fill('#goal-form input[name=title]', 'Get fit for spring');
  await submit(phone, 'goal-sheet');
  await phone.page.locator('.goal-name', { hasText: 'Get fit for spring' }).waitFor();
  await same();
});

await step('deleting a measure or a goal can be undone', async () => {
  await card(phone, 'Sleep').locator('button[aria-label="Edit Sleep"]').click();
  await phone.page.click('#measure-delete');
  await card(phone, 'Sleep').waitFor({ state: 'detached' });
  await phone.page.click('.toast button');
  await card(phone, 'Sleep').waitFor();
  await phone.page.click('#edit-goal');
  await phone.page.click('#goal-delete');
  await phone.page.locator('#empty').waitFor();
  await phone.page.click('.toast button');
  await row(phone, 'Weight').waitFor();
});

await step('no page errors or policy violations', async () => assert.deepEqual(problems, []));

await browser.close();
server.close();
