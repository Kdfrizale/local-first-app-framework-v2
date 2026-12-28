// Real browser, real service worker and IndexedDB, two "devices", fake GitHub.
//   npm install --no-save playwright && npx playwright install chromium
// (or point CHROMIUM_PATH at any Chromium binary)
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { appendFileSync, cpSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fakeGitHub } from './fake-github.mjs';
import {
  root, dist, fastTiming, server, url, browser, problems, device, connect, closeSheet, pill, add, row, titles, data, until, converged, step,
} from './harness.mjs';

const github = fakeGitHub();
let phone, laptop;

await step('a public repository is refused', async () => {
  const d = await device('public', fakeGitHub({ isPrivate: false }));
  await connect(d);
  await d.page.locator('.error', { hasText: 'public' }).waitFor();
  await d.context.close();
});

await step('the app installs: Chromium reports no installability errors', async () => {
  phone = await device('phone', github);
  const cdp = await phone.context.newCDPSession(phone.page);
  const { installabilityErrors } = await cdp.send('Page.getInstallabilityErrors');
  assert.deepEqual(installabilityErrors.map((e) => e.errorId).filter((id) => id !== 'in-incognito'), []);
});

await step('five quick additions become one commit', async () => {
  await connect(phone);
  await pill(phone, 'Synced');
  await closeSheet(phone);
  const before = github.commitCount;
  for (const t of ['Apples', 'Bread', 'Coffee', 'Dates', 'Eggs']) await add(phone, t);
  await pill(phone, 'Synced');
  assert.equal(github.commitCount - before, 1);
});

await step('a second device receives everything', async () => {
  laptop = await device('laptop', github);
  await connect(laptop);
  await pill(laptop, 'Synced');
  await closeSheet(laptop);
  assert.deepEqual(await titles(laptop), ['Apples', 'Bread', 'Coffee', 'Dates', 'Eggs']);
});

await step('idle polling costs only 304s and makes no commits', async () => {
  await new Promise((r) => setTimeout(r, 1500));
  const commits = github.commitCount;
  const from = github.log.length;
  await new Promise((r) => setTimeout(r, 3000));
  const seen = github.log.slice(from);
  assert.ok(seen.length >= 2, 'expected polls');
  assert.ok(seen.every((l) => l === 'GET /git/ref/heads/main 304'), seen.join('\n'));
  assert.equal(github.commitCount, commits);
});

await step('offline: the app reloads with no network and keeps working', async () => {
  await laptop.setOffline(true);
  server.closeAllConnections();
  await laptop.page.reload();
  await laptop.page.locator('.title', { hasText: 'Apples' }).waitFor();
  await add(laptop, 'Figs (added offline)');
  await pill(laptop, 'Offline · saved');
  await row(laptop, 'Apples').locator('.body').click();
  await laptop.page.fill('#edit-note', 'the green ones');
  await laptop.page.click('#edit-close');
  await row(laptop, 'Bread').locator('.check').check();
});

await step('both devices edit the same list, then merge without losing anything', async () => {
  await row(phone, 'Apples').locator('.body').click();
  await phone.page.fill('#edit-title', 'Apples x6');
  await phone.page.click('#edit-close');
  await row(phone, 'Coffee').locator('.body').click();
  await phone.page.click('#edit-delete');
  await add(phone, 'Garlic');
  await pill(phone, 'Synced');
  await laptop.setOffline(false);
  await pill(laptop, 'Synced');
  await converged(phone, laptop);
  assert.deepEqual(await data(phone), [
    { title: 'Apples x6', done: false, note: 'the green ones' },
    { title: 'Bread', done: true, note: '' },
    { title: 'Dates', done: false, note: '' },
    { title: 'Eggs', done: false, note: '' },
    { title: 'Figs (added offline)', done: false, note: '' },
    { title: 'Garlic', done: false, note: '' },
  ]);
});

await step('a lost race for the branch is merged and retried', async () => {
  github.failures.push({ match: /PATCH/, status: 422, body: { message: 'Update is not a fast forward' }, times: 1 });
  await Promise.all([add(phone, 'Honey'), add(laptop, 'Ice')]);
  await until(async () => (await data(phone)).length === 8 && (await data(laptop)).length === 8, 'both to have 8');
  await converged(phone, laptop);
});

await step('a rate limit is waited out, then sync resumes by itself', async () => {
  const reset = String(Math.ceil(Date.now() / 1000) + 3);
  github.failures.push({ match: /POST \/repos\/me\/data\/git\/trees/, status: 403, body: { message: 'API rate limit exceeded' }, headers: { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': reset }, times: 1 });
  await add(phone, 'Jam');
  await pill(phone, 'Retrying soon');
  await pill(phone, 'Synced');
  await converged(phone, laptop);
});

await step('a new token can be entered without disconnecting', async () => {
  phone.net.github = fakeGitHub({ token: 'new-token' });
  await add(phone, 'Kiwi');
  await pill(phone, 'Needs attention');
  phone.net.github = fakeGitHub({ token: 'new-token' });
  await phone.page.click('#sync');
  await phone.page.getByRole('button', { name: 'Replace token' }).click();
  await phone.page.fill('input[name=token]', 'new-token');
  await phone.page.click('dialog[aria-label=Sync] button[type=submit]');
  await pill(phone, 'Synced');
  await closeSheet(phone);
  phone.net.github = github;
  await phone.page.click('#sync');
  await phone.page.getByRole('button', { name: 'Replace token' }).click();
  await phone.page.fill('input[name=token]', 'good-token');
  await phone.page.click('dialog[aria-label=Sync] button[type=submit]');
  await pill(phone, 'Synced');
  await closeSheet(phone);
  await converged(phone, laptop);
});

await step('an expired token pauses sync but never loses edits', async () => {
  phone.net.github = fakeGitHub({ token: 'rotated' });
  await add(phone, 'Kale');
  await pill(phone, 'Needs attention');
  await add(phone, 'Leeks');
  phone.net.github = github;
  await phone.page.click('#sync');
  await phone.page.getByRole('button', { name: 'Sync now' }).click();
  await closeSheet(phone);
  await pill(phone, 'Synced');
  await converged(phone, laptop);
});

await step('a damaged data file is reported and left untouched', async () => {
  const path = Object.keys(github.files()).find((p) => p.startsWith('lists/data/'));
  const good = github.files()[path];
  github.handEdit(path, '<<<<<<< oops');
  await pill(phone, 'Needs attention');
  await add(phone, 'Mint');
  await new Promise((r) => setTimeout(r, 1500));
  assert.equal(github.files()[path], '<<<<<<< oops');
  github.handEdit(path, good);
  await phone.page.click('#sync');
  await phone.page.getByRole('button', { name: 'Sync now' }).click();
  await closeSheet(phone);
  await pill(phone, 'Synced');
});

await step('two tabs on one device stay in step', async () => {
  const tab = await phone.context.newPage();
  await tab.goto(url);
  await tab.locator('.title', { hasText: 'Apples x6' }).waitFor();
  await add({ page: tab }, 'Nuts (second tab)');
  await phone.page.locator('.title', { hasText: 'Nuts (second tab)' }).waitFor();
  await add(phone, 'Oats (first tab)');
  await tab.locator('.title', { hasText: 'Oats (first tab)' }).waitFor();
  await converged(phone, laptop);
  await tab.close();
});

await step('a file deleted by hand is restored from a device', async () => {
  await converged(phone, laptop);
  const path = Object.keys(github.files()).find((p) => p.startsWith('lists/data/'));
  github.handEdit(path, null);
  await until(() => path in github.files(), 'file to come back');
});

await step('an empty data repository is set up automatically', async () => {
  const blank = fakeGitHub({ empty: true });
  const d = await device('fresh', blank);
  await add(d, 'Written before connecting');
  await connect(d);
  await pill(d, 'Synced');
  assert.ok(Object.keys(blank.files()).some((p) => p.startsWith('lists/data/items/')));
  await d.context.close();
});

await step('two devices type in the same note: it merges live in the open editor', async () => {
  await add(phone, 'Recipe');
  await converged(phone, laptop);
  await until(async () => (await row(laptop, 'Recipe').count()) === 1, 'laptop row');
  await row(laptop, 'Recipe').locator('.body').click();
  await laptop.page.fill('#edit-note', 'flour, sugar');
  await until(async () => (await data(phone)).find((i) => i.title === 'Recipe')?.note === 'flour, sugar', 'first note');

  await laptop.setOffline(true);
  await row(phone, 'Recipe').locator('.body').click();
  await phone.page.fill('#edit-note', 'Cake: flour, sugar');
  await phone.page.click('#edit-close');
  await pill(phone, 'Synced');
  await laptop.page.focus('#edit-note');
  await laptop.page.keyboard.press('End');
  await laptop.page.keyboard.type(', eggs');
  await laptop.setOffline(false);
  // Still open on the laptop: the phone's words appear and the caret stays put.
  await until(async () => (await laptop.page.inputValue('#edit-note')) === 'Cake: flour, sugar, eggs', 'live merge');
  await laptop.page.keyboard.type(' and milk');
  assert.equal(await laptop.page.inputValue('#edit-note'), 'Cake: flour, sugar, eggs and milk');
  await laptop.page.click('#edit-close');
  await converged(phone, laptop);
  assert.equal((await data(phone)).find((i) => i.title === 'Recipe').note, 'Cake: flour, sugar, eggs and milk');
});

await step('renaming on both devices keeps both names until one is picked', async () => {
  await laptop.setOffline(true);
  for (const [d, name] of [[phone, 'Sponge cake'], [laptop, 'Birthday cake']]) {
    await row(d, 'Recipe').locator('.body').click();
    await d.page.fill('#edit-title', name);
    await d.page.click('#edit-close');
  }
  await pill(phone, 'Synced');
  await laptop.setOffline(false);
  await phone.page.locator('.note.clash').waitFor();
  await laptop.page.locator('.note.clash').waitFor();
  await phone.page.locator('.note.clash').click();
  await phone.page.locator('#conflict button', { hasText: 'Sponge cake' }).click();
  await phone.page.click('#edit-close');
  await until(async () => (await laptop.page.locator('.note.clash').count()) === 0, 'conflict cleared on laptop');
  await converged(phone, laptop);
  assert.ok((await data(laptop)).some((i) => i.title === 'Sponge cake'));
});

await step('chaos: three devices, random edits, dropouts and failed pushes', async () => {
  const hub = fakeGitHub();
  const three = [];
  for (const name of ['c1', 'c2', 'c3']) {
    const d = await device(name, hub);
    await connect(d);
    await pill(d, 'Synced');
    await closeSheet(d);
    await d.page.evaluate(async () => {
      const { openStore } = await import('./lib/store.js');
      window.testStore = await openStore((await import('./app.config.js')).default);
    });
    three.push(d);
  }
  let seed = Number(process.env.SEED ?? 2024);
  const random = (n) => (seed = (seed * 48271) % 2147483647) % n;
  const made = { ids: new Set(), tokens: [], bumps: 0, tags: new Set() };
  for (let i = 0; i < 4; i++) {
    const id = `shared-${i}`;
    await three[0].page.evaluate((id) => testStore.insert('items', { id, title: id, done: false, note: '', created: Date.now() }), id);
    made.ids.add(id);
  }
  await until(async () => (await Promise.all(three.map(data))).every((d) => d.length === 4), 'seed items');
  for (let n = 0; n < 240; n++) {
    const d = three[random(3)];
    const id = `shared-${random(4)}`;
    const op = ['note', 'note', 'title', 'count', 'tag', 'done', 'insert'][random(7)];
    if (random(12) === 0) await d.setOffline(!d.net.offline);
    if (random(20) === 0) hub.failures.push({ match: /PATCH|POST \/repos\/me\/data\/git\/(trees|commits)/, status: random(2) ? 422 : 502, body: { message: 'Update is not a fast forward' }, times: 1 });
    if (op === 'note') {
      made.tokens.push([id, `[${n}]`]);
      await d.page.evaluate(async ([id, token, at]) => {
        const session = testStore.openText('items', id, 'note');
        const value = session.value;
        // Type at the start, or at the end.
        session.edit(at ? token + value : value + token, at ? token.length : value.length + token.length);
        await session.save();
      }, [id, `[${n}]`, random(2)]);
    }
    if (op === 'title') await d.page.evaluate(([id, t]) => testStore.update('items', id, { title: t }), [id, `${id} v${n}`]);
    if (op === 'count') {
      made.bumps++;
      await d.page.evaluate((id) => testStore.increment('items', id, 'bumps'), id);
    }
    if (op === 'tag') {
      made.tags.add(`${id}:t${n}`);
      await d.page.evaluate(([id, t]) => testStore.addTo('items', id, 'tags', t), [id, `t${n}`]);
    }
    if (op === 'done') await d.page.evaluate(([id, v]) => testStore.update('items', id, { done: v }), [id, random(2) === 0]);
    if (op === 'insert') {
      made.ids.add(`new-${n}`);
      await d.page.evaluate((id) => testStore.insert('items', { id, title: id, done: false, created: Date.now() }), `new-${n}`);
    }
    if (random(8) === 0) await new Promise((r) => setTimeout(r, 400));
  }
  hub.failures.length = 0;
  for (const d of three) await d.setOffline(false);
  const snapshot = (d) =>
    d.page.evaluate(async () => {
      const { openStore } = await import('./lib/store.js');
      const { valueOf, alternatives } = await import('./lib/crdt.js');
      const s = await openStore((await import('./app.config.js')).default);
      const out = (await s.exportData()).records
        .map(({ id, f }) => [id, Object.keys(f).sort().map((k) => [k, valueOf(f[k]), alternatives(f[k])])])
        .sort();
      s.close();
      return out;
    });
  await until(async () => {
    const [a, b, c] = await Promise.all(three.map(snapshot));
    return JSON.stringify(a) === JSON.stringify(b) && JSON.stringify(b) === JSON.stringify(c);
  }, 'three devices to converge', 40_000);
  const final = new Map((await snapshot(three[0])).map(([id, fields]) => [id, Object.fromEntries(fields.map(([k, v]) => [k, v]))]));
  assert.deepEqual([...final.keys()].sort(), [...made.ids].sort(), 'an item went missing');
  for (const [id, token] of made.tokens) assert.ok(final.get(id).note.includes(token), `lost ${token} in ${id}`);
  assert.equal([...final.values()].reduce((sum, f) => sum + (f.bumps ?? 0), 0), made.bumps, 'lost a count');
  assert.deepEqual([...final].flatMap(([id, f]) => (f.tags ?? []).map((t) => `${id}:${t}`)).sort(), [...made.tags].sort(), 'lost a tag');
  // Settled means settled: no device keeps committing.
  await new Promise((r) => setTimeout(r, 2500));
  const commits = hub.commitCount;
  await new Promise((r) => setTimeout(r, 4000));
  assert.equal(hub.commitCount, commits, 'devices keep committing to each other');
  console.log(`    ${made.tokens.length} note insertions, ${made.bumps} counts, ${made.tags.size} tags, all kept; ${commits} commits`);
  for (const d of three) await d.context.close();
});

await step('the data on GitHub is readable, one record per line', async () => {
  const files = github.files();
  assert.ok('lists/meta.json' in files);
  const shard = Object.entries(files).find(([p]) => p.startsWith('lists/data/'))[1];
  assert.match(shard, /^\{"format":1,"schema":1,"records":\{\n"/);
});

await step('2,000 items: first sync, cold start and one edit stay fast', async () => {
  const big = fakeGitHub();
  const a = await device('big-a', big);
  await a.page.evaluate(async () => {
    const { openStore } = await import('./lib/store.js');
    const store = await openStore((await import('./app.config.js')).default);
    const records = Array.from({ length: 2000 }, (_, i) => ({ c: 'items', id: crypto.randomUUID(), f: { title: [`Item ${i}`, '1'], done: [false, '1'], created: [i, '1'] } }));
    const t0 = performance.now();
    await store.importData({ app: 'lists', schema: 1, records });
    console.log(`import ${Math.round(performance.now() - t0)}`);
    store.close();
  });
  let t = Date.now();
  await connect(a);
  await pill(a, 'Synced');
  console.log(`    first upload of 2,000 items: ${Date.now() - t} ms`);
  const b = await device('big-b', big);
  t = Date.now();
  await connect(b);
  await until(async () => (await b.page.locator('#open li').count()) === 2000, '2000 rows');
  console.log(`    first sync of 2,000 items: ${Date.now() - t} ms, ${big.log.filter((l) => l.includes('/blobs/')).length} file downloads`);
  t = Date.now();
  await b.page.reload();
  await until(async () => (await b.page.locator('#open li').count()) === 2000, 'reload');
  console.log(`    cold start with 2,000 items: ${Date.now() - t} ms`);
  const from = big.log.length;
  t = Date.now();
  await b.page.locator('#open li .check').last().check();
  await until(() => big.log.slice(from).some((l) => l.startsWith('PATCH')), 'push');
  const writes = big.log.slice(from).filter((l) => /^(POST|PATCH)/.test(l));
  console.log(`    one edit: ${writes.length} write requests, pushed after ${Date.now() - t} ms (700 ms of that is the debounce)`);
  await a.context.close();
  await b.context.close();
});

// One phone, two apps from the same site, one data repository. Both pages live in
// one browser context, so they share storage the way two installed apps do.
async function twoApps(hub) {
  const lists = await device('one-phone', hub);
  const page = await lists.context.newPage();
  page.on('pageerror', (e) => problems.push(`shelf: ${e.message}`));
  await page.goto(url.replace('/lists/', '/bookshelf/'));
  await page.waitForFunction(() => navigator.serviceWorker.controller);
  return { lists, shelf: { page, context: lists.context } };
}
const addBook = async ({ page }, title) => {
  await page.click('#manual');
  await page.fill('#edit-title', title);
  await page.click('#edit-close');
  await page.locator('#books .title', { hasText: title }).waitFor();
};
/** Hold the first request of this method from a page until `release` is called. */
async function hold({ page }, method) {
  let release, arrived;
  const gate = new Promise((r) => (release = r));
  const waiting = new Promise((r) => (arrived = r));
  let held = false;
  await page.route('https://api.github.com/**', async (route) => {
    if (route.request().method() === method && !held) {
      held = true;
      arrived();
      await gate;
    }
    await route.fallback();
  });
  return { waiting, release };
}
/** Every commit an app made stays inside that app's own folder. */
function assertOwnFolders(hub) {
  for (const { message, changed } of hub.history()) {
    const app = message.match(/^sync: ([a-z-]+) from/)?.[1];
    if (app) for (const path of changed) assert.ok(path.startsWith(`${app}/`), `${app} changed ${path}`);
  }
}

await step('two apps share one repository: a folder each, even when they commit at the same moment', async () => {
  const hub = fakeGitHub();
  const { lists, shelf } = await twoApps(hub);
  for (const app of [lists, shelf]) {
    await connect(app);
    await pill(app, 'Synced');
    await closeSheet(app);
  }
  // The list's commit is built first but lands second, after the bookshelf's.
  const slow = await hold(lists, 'PATCH');
  await add(lists, 'Oat milk');
  await slow.waiting;
  await addBook(shelf, 'Persuasion');
  await until(() => Object.values(hub.files()).some((f) => f.includes('Persuasion')), 'bookshelf pushed');
  slow.release();
  await until(() => Object.values(hub.files()).some((f) => f.includes('Oat milk')), 'list pushed after retrying');
  assert.ok(hub.log.some((line) => line.startsWith('PATCH') && line.endsWith('422')), 'the two commits really did collide');

  // Then both at once, repeatedly.
  for (let i = 0; i < 4; i++) await Promise.all([add(lists, `Item ${i}`), addBook(shelf, `Book ${i}`)]);
  const has = (folder, word) => Object.entries(hub.files()).some(([path, text]) => path.startsWith(folder) && text.includes(word));
  await until(() => [0, 1, 2, 3].every((i) => has('lists/', `Item ${i}`) && has('bookshelf/', `Book ${i}`)), 'everything pushed', 30_000);

  const files = hub.files();
  assert.ok(has('lists/', 'Oat milk') && has('bookshelf/', 'Persuasion'), 'nothing lost in the collision');
  assert.deepEqual(Object.keys(files).filter((p) => !/^(lists\/|bookshelf\/|README\.md$)/.test(p)), []);
  for (const [path, text] of Object.entries(files)) {
    if (path.startsWith('lists/')) assert.doesNotMatch(text, /Persuasion|Book \d/);
    if (path.startsWith('bookshelf/')) assert.doesNotMatch(text, /Oat milk|Item \d/);
  }
  assertOwnFolders(hub);
  // On the phone each app keeps its own data too, and both still open offline.
  await lists.setOffline(true);
  await lists.page.reload();
  await shelf.page.reload();
  await lists.page.locator('.title', { hasText: 'Oat milk' }).waitFor();
  await shelf.page.locator('#books .title', { hasText: 'Persuasion' }).waitFor();
  assert.equal(await lists.page.locator('.title', { hasText: 'Persuasion' }).count(), 0);
  await lists.context.close();
});

await step('two apps meeting a brand new, empty repository at once both get through', async () => {
  const hub = fakeGitHub({ empty: true });
  const { lists, shelf } = await twoApps(hub);
  const first = await hold(lists, 'PUT');
  const second = await hold(shelf, 'PUT');
  await connect(lists);
  await connect(shelf);
  await Promise.all([first.waiting, second.waiting]); // both found it empty
  first.release();
  await pill(lists, 'Synced');
  second.release();
  await pill(shelf, 'Synced');
  assert.ok(hub.log.includes('PUT /contents/README.md 422'));
  await closeSheet(lists);
  await closeSheet(shelf);
  await add(lists, 'Eggs');
  await addBook(shelf, 'Emma');
  await until(() => ['Eggs', 'Emma'].every((w) => Object.values(hub.files()).some((f) => f.includes(w))), 'both pushed');
  assertOwnFolders(hub);
  await lists.context.close();
});

await step('connecting takes a pasted address and token, and says why when it cannot', async () => {
  const hub = fakeGitHub();
  const d = await device('paste', hub);
  const message = () => d.page.locator('dialog[aria-label=Sync] .error');
  const submit = async (repo, token) => {
    await d.page.fill('input[name=repo]', repo);
    await d.page.fill('input[name=token]', token);
    await d.page.click('dialog[aria-label=Sync] button[type=submit]');
  };
  await d.page.click('#sync');
  await submit('me/data', 'good-token\u2026');
  await message().filter({ hasText: 'no GitHub token contains' }).waitFor();
  assert.equal(hub.log.length, 0, 'nothing was sent');
  await submit('me/other', 'good-token');
  await message().filter({ hasText: 'cannot find me/other' }).waitFor();
  await submit('me/data', 'wrong-token');
  await message().filter({ hasText: 'GitHub answered 401: Bad credentials' }).waitFor();
  // The request never leaves: the browser's reason is shown, without the token.
  await d.page.route('https://api.github.com/**', (route) => route.abort('blockedbyclient'));
  await submit('me/data', 'good-token');
  await message().filter({ hasText: /Could not reach GitHub \(TypeError: .*\)\. api\.github\.com cannot be reached/ }).waitFor();
  assert.doesNotMatch(await message().textContent(), /good-token/);
  await d.page.unroute('https://api.github.com/**');
  await submit('https://github.com/me/data.git', ' good\u200b-token ');
  await pill(d, 'Synced');
  await d.page.locator('dialog[aria-label=Sync] strong', { hasText: 'me/data' }).waitFor();
  await d.context.close();
});

await step('a new version is offered and applied without losing data', async () => {
  // Release a changed copy of the project, the same way a real push would.
  const next = mkdtempSync(join(tmpdir(), 'lf-next-'));
  for (const part of ['framework', 'apps', 'site', 'home', 'scripts', 'apps.json', 'package.json']) cpSync(join(root, part), join(next, part), { recursive: true });
  appendFileSync(join(next, 'framework/base.css'), '\n/* next version */\n');
  execFileSync(process.execPath, [join(next, 'scripts/build.mjs'), dist]);
  fastTiming();
  await phone.page.evaluate(async () => (await navigator.serviceWorker.getRegistration()).update());
  await phone.page.locator('.toast', { hasText: 'new version' }).waitFor();
  const before = await data(phone);
  await Promise.all([phone.page.waitForEvent('load'), phone.page.click('.toast button')]);
  await phone.page.locator('.title', { hasText: 'Apples x6' }).waitFor();
  assert.deepEqual(await data(phone), before);
});

await step('a second open tab can still update after the first one has', async () => {
  const second = await phone.context.newPage();
  await second.goto(url);
  await second.waitForFunction(() => navigator.serviceWorker.controller);
  const next = mkdtempSync(join(tmpdir(), 'lf-later-'));
  for (const part of ['framework', 'apps', 'site', 'home', 'scripts', 'apps.json', 'package.json']) cpSync(join(root, part), join(next, part), { recursive: true });
  appendFileSync(join(next, 'framework/base.css'), '\n/* a later version */\n');
  execFileSync(process.execPath, [join(next, 'scripts/build.mjs'), dist]);
  fastTiming();
  const offer = (page) => page.locator('.toast', { hasText: 'new version' });
  await phone.page.evaluate(async () => (await navigator.serviceWorker.getRegistration()).update());
  await offer(phone.page).waitFor();
  await offer(second).waitFor();
  await Promise.all([phone.page.waitForEvent('load'), phone.page.click('.toast button')]);
  // The new worker is already running now, so the second tab has only to reload.
  await Promise.all([second.waitForEvent('load', { timeout: 5000 }), second.click('.toast button')]);
  await second.locator('.title', { hasText: 'Apples x6' }).waitFor();
  await second.close();
});

if (process.env.SCREENSHOTS) {
  for (const scheme of ['light', 'dark']) {
    await laptop.page.emulateMedia({ colorScheme: scheme });
    await pill(laptop, 'Synced');
    await laptop.page.screenshot({ path: join(process.env.SCREENSHOTS, `list-${scheme}.png`) });
  }
  await laptop.page.emulateMedia({ colorScheme: 'light' });
  await laptop.page.click('#sync');
  await new Promise((r) => setTimeout(r, 500));
  await laptop.page.screenshot({ path: join(process.env.SCREENSHOTS, 'sync-sheet.png') });
  const fresh = await device('setup', fakeGitHub());
  await fresh.page.click('#sync');
  await new Promise((r) => setTimeout(r, 500));
  await fresh.page.screenshot({ path: join(process.env.SCREENSHOTS, 'setup.png') });
}

assert.deepEqual(problems, [], 'page errors or CSP violations');
await browser.close();
server.close();
console.log('\nAll end-to-end checks passed.');
