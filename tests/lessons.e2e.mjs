// Lessons in a real browser, on a phone, an unfolded Fold and a desktop: layout,
// touch and mouse marking, the service worker, offline use and updating. The
// screens themselves are covered without a browser by tests/lessons-*.test.mjs.
import assert from 'node:assert/strict';
import { appendFileSync } from 'node:fs';
import { join } from 'node:path';
import { fakeGitHub } from './fake-github.mjs';
import { browser, server, problems, device, connect, closeSheet, step, fastTiming, dist, until } from './harness.mjs';
import { publish, lessonFile } from './lessons-sample.mjs';

fastTiming('lessons');

const SIZES = {
  phone: { viewport: { width: 412, height: 870 } },
  fold: { viewport: { width: 825, height: 900 } },
  desktop: { viewport: { width: 1440, height: 900 }, isMobile: false, hasTouch: false, deviceScaleFactor: 1 },
};

const fits = async (page, where) => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${where} scrolls sideways`);
const go = async (page, hash) => { await page.evaluate((h) => { location.hash = h; }, hash); };
const reader = (page) => page.frameLocator('iframe.reader');
// The sync pill hides itself once everything is synced, so a click on it races the
// sync. Settings has the way to the same sheet that is always there.
const openSync = async (page) => {
  await go(page, '#/settings');
  await page.click('#view button:has-text("Sync and GitHub connection")');
};

/** Hold on the first word of the lesson's words and drag to the end of the line. */
async function select(d, touch) {
  const line = reader(d.page).locator('#intro p');
  await line.waitFor();
  const box = await line.boundingBox();
  const from = { x: box.x + 4, y: box.y + 10 };
  const to = { x: box.x + Math.min(box.width - 4, 220), y: box.y + 10 };
  if (touch) {
    const cdp = await d.context.newCDPSession(d.page);
    const send = (type, points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points });
    await send('touchStart', [from]);
    await d.page.waitForTimeout(700);
    for (let i = 1; i <= 5; i++) await send('touchMove', [{ x: from.x + ((to.x - from.x) * i) / 5, y: from.y }]);
    await send('touchEnd', []);
  } else {
    await d.page.mouse.move(from.x, from.y);
    await d.page.mouse.down();
    await d.page.mouse.move(to.x, to.y, { steps: 8 });
    await d.page.mouse.up();
  }
  await d.page.locator('.tagmenu:not([hidden])').waitFor();
}

// Say what was on screen when a step fails.
const run = async (d, name, fn) => {
  try {
    await step(name, fn);
  } catch (error) {
    console.log(`✗ ${name}\n${d.page.url()}\n${(await d.page.locator('body').innerText()).slice(0, 1500)}\n${problems.join('\n')}`);
    throw error;
  }
};

for (const [name, options] of Object.entries(SIZES)) {
  const github = publish(fakeGitHub());
  const d = await device(name, github, { app: 'lessons', options });
  const { page, context } = d;
  page.on('pageerror', (e) => console.log(`page error in ${e.stack}`));
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);

  await run(d, `${name}: connect and see the lessons`, async () => {
    await connect(d);
    await closeSheet(d);
    await page.locator('.tile').first().waitFor();
    assert.equal(await page.locator('.tile').count(), 2);
    await fits(page, 'home');
  });

  await run(d, `${name}: category, course, lesson, widget`, async () => {
    await page.click('.tile:has-text("Computing")');
    await page.click('a.row:has-text("Queues")');
    await page.click('a.row:has-text("Queues fill up")');
    await page.click('.part .head');
    await page.click('button:has-text("Queues fill up knob")');
    await page.frameLocator('iframe.auto').locator('[data-widget=knob] input').waitFor();
    await until(async () => (await page.locator('iframe.auto').boundingBox()).height > 20, 'the widget frame is sized');
    await fits(page, 'lesson');
  });

  await run(d, `${name}: search`, async () => {
    await go(page, '#/search');
    await page.fill('#q', 'friction hitch');
    await page.locator('#view a:has-text("Why rope holds")').first().waitFor();
    await fits(page, 'search');
  });

  await run(d, `${name}: read, hold and drag, drop-down on screen, copy, tag, edit tags`, async () => {
    await go(page, '#/read/q-01');
    await select(d, name !== 'desktop');
    const menu = await page.locator('.tagmenu').boundingBox();
    const view = page.viewportSize();
    assert.ok(menu.x >= 0 && menu.y >= 0 && menu.x + menu.width <= view.width && menu.y + menu.height <= view.height, 'the menu is on screen');
    await page.click('.tagmenu button:has-text("Copy")');
    assert.match(await page.evaluate(() => navigator.clipboard.readText()), /A queue/);
    await select(d, name !== 'desktop');
    await page.click('.tagmenu button:has-text("Confusing")');
    await select(d, name !== 'desktop');
    await page.click('.tagmenu button:has-text("Edit tags")');
    const dialog = page.locator('dialog[aria-label="Your tags"]');
    await dialog.getByRole('button', { name: '+ New tag' }).click();
    await dialog.getByLabel('Tag name').last().fill('Example please');
    await dialog.getByRole('button', { name: 'Done' }).click();
    await go(page, '#/marks');
    await page.locator('.markrow:has-text("A queue")').waitFor();
    await fits(page, 'marks');
  });

  await run(d, `${name}: done at the end, not on opening, and it reopens where you stopped`, async () => {
    const long = publish(github, { 'long-01': lessonFile({ id: 'long-01', title: 'A long one', subject: 'Making', course: 'Length', created: '2026-12-05T09:00-05:00', body: '<p>More to read.</p>'.repeat(200) }) });
    assert.ok(long);
    await openSync(page);
    await page.click('dialog[aria-label=Sync] button:has-text("Sync now")');
    await closeSheet(d);
    await go(page, '#/lesson/long-01');
    await page.locator('h2:has-text("A long one")').waitFor();
    await page.click('.dock3 a.go');
    await reader(page).locator('h1:has-text("A long one")').waitFor();
    assert.equal(await page.locator('.turn .mark').innerText(), 'Mark done');
    const box = await page.locator('iframe.reader').boundingBox();
    const wheel = async (by) => {
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.wheel(0, by);
    };
    await wheel(2500);
    await page.waitForTimeout(2600); // saved once you pause
    await go(page, '#/lesson/long-01');
    await page.click('.dock3 a:has-text("Continue")');
    const scrolled = () => reader(page).locator('html').evaluate(() => scrollY);
    await until(async () => (await scrolled()) > 1000, 'reopened where it was left');
    await wheel(100000);
    await page.locator('.turn .mark:has-text("✓ Done")').waitFor();
    await go(page, '#/');
  });

  await run(d, `${name}: quiz and review`, async () => {
    await go(page, '#/quiz/net-01');
    await page.click('.choices button:text-is("right")');
    await page.click('.dock button');
    await page.click('button:has-text("Compare with a model answer")');
    await page.click('button:has-text("Missed it")');
    await page.locator('.finish').waitFor();
    await page.click('button:has-text("in review")');
    // Saved before moving on: home lists it once it is.
    await go(page, '#/');
    await page.locator('summary:has-text("In review")').waitFor();
    await go(page, '#/review');
    await page.locator('.focusbar').waitFor();
    await page.locator('button:has-text("I know it"), button:has-text("Check")').first().click();
    await page.click('.grades button:has-text("Good")');
    await fits(page, 'review');
  });

  await run(d, `${name}: the header sheets sit on screen`, async () => {
    await go(page, '#/');
    await fits(page, 'home header');
    if (name === 'phone') {
      // A folded screen, with changes still waiting to sync: the title stays whole.
      const size = page.viewportSize();
      await page.setViewportSize({ width: 360, height: size.height });
      const whole = await page.evaluate(() => {
        const pill = document.querySelector('#sync');
        pill.dataset.tone = 'warn';
        pill.lastElementChild.textContent = 'Saved · will sync';
        const title = document.querySelector('#title');
        return title.scrollWidth <= title.clientWidth;
      });
      assert.ok(whole, 'the title is not cut off');
      await page.setViewportSize(size);
    }
    for (const button of ['#practice', '#more']) {
      await page.click(button);
      const sheet = page.locator('dialog.menusheet');
      await sheet.waitFor();
      if (button === '#more') await sheet.locator('.row.sync:has-text("synced")').waitFor();
      await sheet.evaluate((node) => Promise.all(node.getAnimations().map((a) => a.finished)));
      const box = await sheet.boundingBox();
      const view = page.viewportSize();
      assert.ok(box.x >= 0 && box.y >= 0 && box.x + box.width <= view.width + 1 && box.y + box.height <= view.height + 1, `${button} sheet is on screen`);
      // On a wide screen it stands at the side; on a phone it comes up from below.
      assert.ok(view.width >= 700 ? box.x > 0 && box.height >= view.height - 1 : box.y + box.height >= view.height - 1, `${button} sheet is where it belongs`);
      await page.mouse.click(5, 5);
      await sheet.waitFor({ state: 'detached' });
    }
  });

  await run(d, `${name}: synced to the data repository`, async () => {
    await openSync(page);
    await page.click('dialog[aria-label=Sync] button:has-text("Sync now")');
    await until(() => Object.keys(github.files()).some((p) => p.startsWith('lessons/data/marks/')), 'marks pushed');
    await closeSheet(d);
    await go(page, '#/'); // the next step expects home
  });

  await run(d, `${name}: works offline, even reloaded`, async () => {
    await d.setOffline(true);
    await page.reload();
    await page.locator('.tile').first().waitFor();
    await go(page, '#/read/knot-01');
    await reader(page).locator('h1:has-text("Why rope holds")').waitFor();
    await d.setOffline(false);
  });

  await run(d, `${name}: updating the app keeps progress and marks`, async () => {
    appendFileSync(join(dist, 'lessons', 'sw.js'), `\n// update for ${name}\n`);
    await go(page, '#/');
    await page.evaluate(async () => (await navigator.serviceWorker.getRegistration()).update());
    await page.evaluate(() => { window.beforeUpdate = true; });
    await page.click('.toast button:has-text("Update")');
    await page.waitForFunction(() => !window.beforeUpdate);
    await page.locator('.tile').first().waitFor();
    await page.click('#more');
    await page.locator('dialog.menusheet a.row:has-text("open flag")').waitFor();
    await page.click('dialog.menusheet header button');
    await page.locator('summary:has-text("In review")').waitFor();
  });

  await context.close();
}

assert.deepEqual(problems, []);
await browser.close();
server.close();
console.log('lessons e2e ok');
process.exit(0);
