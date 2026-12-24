// The garden app in a real browser: setting up, planting, the daily list,
// watering, the bed layout, harvests and photos, offline use, two devices.
import assert from 'node:assert/strict';
import { fakeGitHub } from './fake-github.mjs';
import { fakeMeteo } from './fake-meteo.mjs';
import { server, browser, problems, device, connect, closeSheet, pill, until, step, fastTiming } from './harness.mjs';

fastTiming('garden');
const TODAY = '2027-05-20';
const github = fakeGitHub();
const meteo = fakeMeteo(TODAY);
const prepare = async (context) => {
  await context.clock.install({ time: new Date(`${TODAY}T09:00:00-04:00`) });
  await meteo.attach(context);
};
const shots = process.env.SHOTS;
const shot = async (d, name) => shots && d.page.screenshot({ path: `${shots}/${name}.png` });
const tab = (d, name) => d.page.click(`.tabs a[href="#${name}"]`);
const sheet = (d) => d.page.locator('#sheet');
const todo = (d, text) => d.page.locator('#todo li', { hasText: text });
const sheetGone = (d) => d.page.locator('#sheet').waitFor({ state: 'hidden' });

const open = (name, options = {}) => device(name, github, {
  app: 'garden', prepare, options: { timezoneId: 'America/New_York', locale: 'en-US', ...options },
});

/** Everything that syncs, in a stable order. */
const dump = (d) => d.page.evaluate(async () => {
  const { openStore } = await import('./lib/store.js');
  const store = await openStore((await import('./app.config.js')).default);
  const out = ['garden', 'beds', 'plantings', 'waterings', 'tasks', 'harvests', 'journal', 'photos', 'seeds']
    .map((c) => store.all(c).map((r) => JSON.stringify(r, Object.keys(r).sort())).sort());
  store.close();
  return JSON.stringify(out);
});
let phone, laptop;
const same = () => until(async () => (await dump(phone)) === (await dump(laptop)), 'devices to converge');

async function plant(d, crop, { method, date, variety } = {}) {
  await tab(d, 'beds');
  await d.page.click('#fab');
  await sheet(d).locator('button', { hasText: 'A plant' }).click();
  await sheet(d).locator('input[name=q]').fill(crop);
  await sheet(d).locator('.pick button', { hasText: crop }).first().click();
  if (method) await sheet(d).locator(`button[data-method=${method}]`).click();
  if (date) await sheet(d).locator('input[name=plan]').fill(date);
  if (variety) await sheet(d).locator('input[name=variety]').fill(variety);
  await sheet(d).locator('button[type=submit]').click();
  await sheetGone(d);
}

await step('installs, and welcomes a new gardener', async () => {
  phone = await open('phone');
  const cdp = await phone.context.newCDPSession(phone.page);
  const { installabilityErrors } = await cdp.send('Page.getInstallabilityErrors');
  assert.deepEqual(installabilityErrors.map((e) => e.errorId).filter((id) => id !== 'in-incognito'), []);
  await phone.page.locator('text=Set up your garden').waitFor();
  await shot(phone, '01-welcome');
});

await step('a town gives weather and frost dates', async () => {
  await phone.page.click('button:has-text("Set place")');
  await sheet(phone).locator('input[name=place]').fill('Richmond');
  await sheet(phone).locator('button:has-text("Search")').click();
  await sheet(phone).locator('.pick button', { hasText: 'Richmond, Virginia' }).click();
  await sheetGone(phone);
  await phone.page.locator('.weather .week').waitFor();
  await tab(phone, 'when');
  await phone.page.locator('text=Last spring frost about Apr 15').waitFor();
  await phone.page.locator('#timeline .tl-row', { hasText: 'Tomato' }).waitFor();
  await shot(phone, '02-when');
  await phone.page.click('.chips button:has-text("Everything")');
  assert.ok((await phone.page.locator('#timeline .tl-row').count()) > 40);
  assert.ok(meteo.calls.every((u) => !u.search.includes('37.5538')), 'the position is rounded');
});

await step('frost dates are shown, not asked for; changing them can be undone', async () => {
  await phone.page.click('#setup');
  const frost = sheet(phone).locator('#frost');
  await frost.locator('dd', { hasText: 'about Apr 15' }).waitFor();
  assert.equal(await frost.locator('input:visible').count(), 0, 'no boxes to fill in');
  await frost.locator('button', { hasText: 'Change' }).click();
  await frost.locator('input[name=frostSpring]').fill('2027-05-01');
  await frost.locator('dd', { hasText: 'about May 1' }).waitFor();
  const lookups = () => meteo.calls.filter((u) => u.host.startsWith('archive')).length;
  const before = lookups();
  await phone.setOffline(true);
  await frost.locator('button', { hasText: 'Use the looked-up dates' }).click();
  await frost.locator('dd', { hasText: 'about Apr 15' }).waitFor();
  assert.equal(await frost.locator('input[name=frostSpring]').inputValue(), '2027-04-15');
  assert.equal(lookups(), before, 'the kept answer is reused');
  await phone.setOffline(false);
  await phone.page.click('#sheet-close');
});

await step('a failed lookup offers a retry, never a form', async () => {
  const other = await open('other');
  meteo.archiveDown = true;
  await other.page.click('button:has-text("Set place")');
  await sheet(other).locator('input[name=place]').fill('Richmond');
  await sheet(other).locator('button:has-text("Search")').click();
  await sheet(other).locator('.pick button').first().click();
  const notice = other.page.locator('#frost-notice');
  await notice.locator('text=could not be looked up').waitFor();
  assert.equal(await other.page.locator('input[type=date]:visible').count(), 0);
  meteo.archiveDown = false;
  await notice.locator('button', { hasText: 'Try again' }).click();
  await notice.waitFor({ state: 'detached' });
  await tab(other, 'when');
  await other.page.locator('text=Last spring frost about Apr 15').waitFor();
  await other.context.close();
});

await step('a bed, and plants in it', async () => {
  await tab(phone, 'beds');
  await phone.page.click('#fab');
  await sheet(phone).locator('button', { hasText: 'A bed or pot' }).click();
  await sheet(phone).locator('input[name=name]').fill('Back bed');
  await sheet(phone).locator('button[type=submit]').click();
  await sheetGone(phone);
  await plant(phone, 'Tomato', { method: 'transplant', date: TODAY, variety: 'Cherokee Purple' });
  await plant(phone, 'Bush beans', { date: '2027-05-18' });
  await plant(phone, 'Basil', { method: 'indoors', date: '2027-05-24' });
  await tab(phone, 'today');
  await todo(phone, 'Plant out Tomato').waitFor();
  await todo(phone, 'Sow Bush beans').locator('.late', { hasText: '2 days overdue' }).waitFor();
  await phone.page.locator('#soon li', { hasText: 'Start Basil indoors' }).waitFor();
  await shot(phone, '03-today-planned');
});

await step('doing the jobs moves the plants on and asks for water', async () => {
  await todo(phone, 'Plant out Tomato').locator('button.act').click();
  await todo(phone, 'Sow Bush beans').locator('button.act').click();
  // Sown beside a transplant in dry weather: the bed wants water.
  await phone.page.clock.fastForward('26:00:00');
  await phone.page.reload();
  await todo(phone, 'Water Back bed').waitFor();
  await shot(phone, '04-today-water');
  await todo(phone, 'Water Back bed').locator('button.act').click();
  await todo(phone, 'Water Back bed').waitFor({ state: 'detached' });
  await phone.page.locator('.toast button', { hasText: 'Undo' }).click();
  await todo(phone, 'Water Back bed').locator('button.act').click();
  await todo(phone, 'Water Back bed').waitFor({ state: 'detached' });
});

await step('the bed layout: tap squares to place plants', async () => {
  await tab(phone, 'beds');
  await shot(phone, '05-beds');
  await phone.page.click('button.bed:has-text("Back bed")');
  await sheet(phone).locator('.palette button', { hasText: 'Cherokee' }).click();
  for (const cell of ['0,0', '1,0', '0,1', '1,1']) await sheet(phone).locator(`[data-cell="${cell}"]`).click();
  await sheet(phone).locator('text=Cherokee').first().waitFor();
  await sheet(phone).locator('.palette button', { hasText: 'beans' }).click();
  for (const cell of ['3,0', '3,1', '3,2']) await sheet(phone).locator(`[data-cell="${cell}"]`).click();
  await sheet(phone).locator('[data-cell="3,2"] small', { hasText: '×16' }).waitFor();
  await sheet(phone).locator('[data-cell="3,2"]').click(); // tap again lifts it
  await sheet(phone).locator('p', { hasText: '2 marked' }).waitFor();
  await sheet(phone).locator('button', { hasText: 'Skip today' }).click();
  await sheet(phone).locator('text=Watered today').waitFor();
  await shot(phone, '06-bed');
  await phone.page.click('#sheet-close');
  await sheetGone(phone);
});

await step('a few days on, the bed shows its water history', async () => {
  await phone.page.clock.fastForward(96 * 3600_000);
  await phone.page.reload();
  await tab(phone, 'beds');
  await phone.page.click('button.bed:has-text("Back bed")');
  await sheet(phone).locator('svg.water').waitFor();
  await shot(phone, '06b-bed-water');
  await phone.page.click('#sheet-close');
});

await step('a planting sheet, a harvest and the back button', async () => {
  await phone.page.click('button.bed:has-text("Back bed")');
  await sheet(phone).locator('.plantings button', { hasText: 'Tomato' }).click();
  await sheet(phone).locator('.steps-line').waitFor();
  await shot(phone, '07-planting');
  await sheet(phone).locator('button', { hasText: 'Log a harvest' }).click();
  await sheet(phone).locator('input[name=qty]').fill('1.5');
  await sheet(phone).locator('button[type=submit]').click();
  await sheet(phone).locator('text=Picked so far').waitFor();
  await phone.page.click('#sheet-back');
  await sheet(phone).locator('text=Growing here').waitFor();
  await phone.page.click('#sheet-close');
});

await step('notes with a photo, and the harvest tally', async () => {
  await tab(phone, 'journal');
  await phone.page.click('#fab');
  await sheet(phone).locator('textarea').fill('First flowers on the tomatoes');
  const png = await phone.page.screenshot();
  await sheet(phone).locator('input[type=file]').setInputFiles({ name: 'plant.png', mimeType: 'image/png', buffer: png });
  await sheet(phone).locator('img.photo:not([hidden])').waitFor();
  await sheet(phone).locator('button[type=submit]').click();
  await sheetGone(phone);
  await phone.page.locator('.note-card img.photo').waitFor();
  const size = await phone.page.locator('.note-card img.photo').evaluate((img) => img.src.length);
  assert.ok(size < 200_000, `photo is ${size} characters`);
  await shot(phone, '08-journal');
  await phone.page.click('button:has-text("Harvest")');
  await phone.page.locator('#totals', { hasText: '1.5 lb' }).waitFor();
  await shot(phone, '09-harvest');
});

await step('the seed box: add a packet, sow from it', async () => {
  await tab(phone, 'seeds');
  await phone.page.click('#fab');
  await sheet(phone).locator('input[name=q]').fill('Sweet corn');
  await sheet(phone).locator('.pick button', { hasText: 'Sweet corn' }).click();
  await sheet(phone).locator('input[name=variety]').fill('Silver Queen');
  await sheet(phone).locator('input[name=amount]').fill('half a packet');
  await sheet(phone).locator('button[type=submit]').click();
  await sheetGone(phone);
  await phone.page.locator('#seeds li', { hasText: 'Silver Queen' }).locator('.tag', { hasText: 'Good to sow' }).waitFor();
  await shot(phone, '13-seeds');
  await phone.page.locator('#ready-seeds button.act').click();
  assert.equal(await sheet(phone).locator('input[name=variety]').inputValue(), 'Silver Queen');
  await sheet(phone).locator('input[name=plan]').fill(await phone.page.evaluate(() => new Date().toLocaleDateString('en-CA')));
  await sheet(phone).locator('button[type=submit]').click();
  await sheetGone(phone);
});

await step('reminders: a repeating one, frost warnings and the GitHub workflow', async () => {
  await tab(phone, 'today');
  await phone.page.click('button:has-text("+ Reminder")');
  await sheet(phone).locator('input[name=title]').fill('Feed the tomatoes');
  await sheet(phone).locator('input[name=every]').fill('14');
  await sheet(phone).locator('button[type=submit]').click();
  await todo(phone, 'Feed the tomatoes').locator('button.act').click();
  await todo(phone, 'Feed the tomatoes').waitFor({ state: 'detached' });
  await connect(phone);
  await pill(phone, 'Synced');
  await closeSheet(phone);
  await phone.page.click('#setup');
  await sheet(phone).locator('summary', { hasText: 'Daily garden list' }).click();
  const href = await sheet(phone).locator('#add-workflow').getAttribute('href');
  assert.ok(href.startsWith('https://github.com/me/data/new/main?filename='), href);
  const yaml = new URL(href).searchParams.get('value');
  assert.match(yaml, /curl -fsSL "http:\/\/localhost:\d+\/garden\/\$f"/);
  await sheet(phone).locator('#frost', { hasText: 'weather history' }).waitFor();
  await shot(phone, '10-settings');
  await phone.page.click('#sheet-close');
  // Every file the workflow downloads is really published.
  for (const file of yaml.match(/for f in (.*); do/)[1].split(' ')) {
    assert.equal(await phone.page.evaluate(async (f) => (await fetch(`./${f}`, { cache: 'no-store' })).status, file), 200, file);
  }
  meteo.soon['2027-05-26'] = { tmin: 0 };
  await phone.page.click('button[aria-label="Refresh weather"]');
  await todo(phone, 'Frost risk').waitFor();
  await shot(phone, '11-frost');
  delete meteo.soon['2027-05-26'];
});

await step('a second device gets everything, photos included', async () => {
  await pill(phone, 'Synced');
  laptop = await open('laptop', { viewport: { width: 1280, height: 800 }, isMobile: false, hasTouch: false });
  await laptop.page.clock.setSystemTime(new Date(`2027-05-25T11:00:00-04:00`));
  await connect(laptop);
  await pill(laptop, 'Synced');
  await closeSheet(laptop);
  await same();
  await tab(laptop, 'journal');
  await laptop.page.locator('.note-card img.photo').waitFor();
  await shot(laptop, '12-laptop');
});

await step('nothing is cut off on a small phone', async () => {
  const small = await open('small', { viewport: { width: 360, height: 740 } });
  await small.page.clock.setSystemTime(new Date(`2027-05-25T11:00:00-04:00`));
  await connect(small);
  await pill(small, 'Synced');
  await closeSheet(small);
  await small.page.locator('#subtitle', { hasText: 'Richmond' }).waitFor();
  await small.page.locator('.week').waitFor();
  for (const name of ['today', 'beds', 'when', 'seeds', 'journal']) {
    await tab(small, name);
    await small.page.locator('.tabs a[aria-current]', { hasText: { today: 'Today', beds: 'Beds', when: 'Calendar', seeds: 'Seeds', journal: 'Journal' }[name] }).waitFor();
    const over = await small.page.evaluate(() => [...document.querySelectorAll('h1, .week, .week div, .week span, .tabs a, .chips, .top')]
      .filter((el) => el.scrollWidth > el.clientWidth + 1 || el.getBoundingClientRect().right > innerWidth + 0.5)
      .map((el) => `${el.tagName}.${el.className} ${el.textContent.slice(0, 30)}`));
    assert.deepEqual(over, [], name);
    const lines = await small.page.locator('h1').evaluate((el) => el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight));
    assert.ok(lines < 1.5, `${name} title wraps`);
    await shot(small, `15-small-${name}`);
  }
  await small.context.close();
});

await step('offline: opens with the saved weather, changes on both devices combine', async () => {
  meteo.offline = true;
  await phone.setOffline(true);
  await laptop.setOffline(true);
  await phone.page.reload();
  await tab(phone, 'today');
  await phone.page.locator('.weather .week').waitFor();
  await tab(phone, 'beds');
  await phone.page.click('button.bed:has-text("Back bed")');
  await sheet(phone).locator('[data-cell="2,5"]').click();
  await phone.page.click('#sheet-close');
  await tab(laptop, 'beds');
  await laptop.page.click('button.bed:has-text("Back bed")');
  await sheet(laptop).locator('[data-cell="2,6"]').click();
  await laptop.page.click('#sheet-close');
  await plant(laptop, 'Marigold', { date: '2027-05-25' });
  await phone.setOffline(false);
  await pill(phone, 'Synced');
  await laptop.setOffline(false);
  await pill(laptop, 'Synced');
  meteo.offline = false;
  await same();
});

await step('sow again: a nudge two weeks on, sown with one tap, or silenced', async () => {
  await tab(phone, 'today');
  await todo(phone, 'Sow Sweet corn').locator('button.act').click();
  await phone.page.clock.fastForward(15 * 24 * 3600_000);
  await phone.page.reload();
  await todo(phone, 'Sow more sweet corn').waitFor();
  await shot(phone, '14-sow-again');
  await todo(phone, 'Sow more sweet corn').locator('button.act').click();
  await todo(phone, 'Sow more sweet corn').waitFor({ state: 'detached' });
  await phone.page.locator('.toast button', { hasText: 'Undo' }).click();
  await todo(phone, 'Sow more sweet corn').locator('button.body').click();
  await sheet(phone).locator('button', { hasText: 'Stop reminding me' }).click();
  await todo(phone, 'Sow more sweet corn').waitFor({ state: 'detached' });
});

await step('no page errors or policy violations', async () => assert.deepEqual(problems, []));

await browser.close();
server.close();
