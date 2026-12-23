// How the bookshelf behaves when it is full, on a slowed-down processor.
//   node tests/perf.mjs 1000 5000 10000     (CPU=4 slows the page four times)
import { fakeGitHub } from './fake-github.mjs';
import { server, browser, device, connect, closeSheet, pill, until } from './harness.mjs';

const LATENCY = Number(process.env.LATENCY ?? 0); // ms added to each GitHub request on the new device
const sizes = process.argv.slice(2).map(Number).filter(Boolean);
const CPU = Number(process.env.CPU ?? 4);
const COVER = '<svg xmlns="http://www.w3.org/2000/svg" width="180" height="270"><rect width="180" height="270" fill="#2f5d62"/></svg>';

// Runs in the page: a library with what a real one carries.
const seed = async (count) => {
  const { openStore } = await import('./lib/store.js');
  const { docFrom, spliceDoc, encodeDoc } = await import('./lib/crdt.js');
  const store = await openStore((await import('./app.config.js')).default);
  const words = 'river glass iron quiet seventh winter map orchard signal paper salt ember north ledger'.split(' ');
  const pick = (i, k) => words[(i * 7 + k * 3) % words.length];
  const genres = ['Fiction', 'History', 'Science', 'Fantasy', 'Mystery', 'Computers', 'Biography'];
  const tags = ['owned', 'lent out', 'favourites', 'work', 'signed', 'to sell', 'kids', 'audiobook'];
  const ts = '000000000.0000.seed0000';
  const records = Array.from({ length: count }, (_, i) => {
    const body = `978${String(100000000 + i).slice(-9)}`;
    const sum = [...body].reduce((t, c, k) => t + Number(c) * (k % 2 ? 3 : 1), 0);
    const isbn = body + ((10 - (sum % 10)) % 10);
    const f = {
      isbn: [isbn, ts], title: [`The ${pick(i, 1)} ${pick(i, 2)} of ${pick(i, 3)} ${i}`, ts], author: [`A. ${pick(i, 4)} ${pick(i, 5)}`, ts],
      year: ['2004', ts], pages: [320, ts], coverId: [1000 + i, ts], status: [['want', 'reading', 'read'][i % 3], ts], rating: [i % 6, ts], added: [i, ts],
      tags: [{ a: tags[i % 8], b: tags[(i * 3 + 1) % 8] }, ts, 'set'], genres: [{ c: genres[i % 7], d: genres[(i + 2) % 7] }, ts, 'set'],
    };
    if (i % 4 === 0) { // one book in four has a note
      const doc = docFrom();
      spliceDoc(doc, `Lent to a friend. ${pick(i, 6)} ${pick(i, 7)}. Page ${i % 300}.`);
      f.notes = [encodeDoc(doc), ts, 'text'];
    }
    return { c: 'books', id: `isbn-${isbn}`, f };
  });
  await store.importData({ app: 'bookshelf', schema: 1, records });
  store.close();
};

// Time from an action until the screen has been redrawn.
const timed = (page, action, arg) =>
  page.evaluate(async ([source, arg]) => {
    const start = performance.now();
    await eval(source)(arg);
    await new Promise((r) => requestAnimationFrame(() => setTimeout(r)));
    return Math.round(performance.now() - start);
  }, [action.toString(), arg]);

const median = (list) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];
const kb = (n) => `${Math.round(n / 1024)} KB`;

for (const count of sizes) {
  const github = fakeGitHub();
  let coverRequests = 0;
  const prepare = async (context) => {
    await context.route('https://covers.openlibrary.org/**', (route) => {
      coverRequests++;
      route.fulfill({ body: COVER, contentType: 'image/svg+xml', headers: { 'access-control-allow-origin': '*' } });
    });
    await context.route('https://openlibrary.org/**', (route) => route.fulfill({ json: {}, headers: { 'access-control-allow-origin': '*' } }));
  };
  const open = (name) => device(name, github, { app: 'bookshelf', prepare });
  const d = await open('full');
  await d.page.evaluate(seed, count);
  const cdp = await d.context.newCDPSession(d.page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU });
  const out = {};

  const starts = [];
  let firstCovers;
  for (let i = 0; i < 3; i++) {
    await d.page.reload();
    await d.page.waitForSelector('#books li', { timeout: 120_000 });
    if (firstCovers === undefined) await new Promise((r) => setTimeout(r, 1000)), (firstCovers = coverRequests);
    starts.push(await d.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => setTimeout(() => r(Math.round(performance.now())))))));
  }
  out['cold start to books on screen (ms)'] = median(starts);
  out['covers fetched on first sight'] = firstCovers;
  out['page elements'] = await d.page.evaluate(() => document.getElementsByTagName('*').length);
  out['memory (MB)'] = Math.round((await cdp.send('Runtime.getHeapUsage')).usedSize / 1048576);

  const type = (value) => {
    const box = document.querySelector('#search');
    box.value = value;
    box.dispatchEvent(new Event('input'));
  };
  const keys = [];
  for (const text of ['r', 'ri', 'riv', 'rive', 'river', 'river #work', '']) keys.push(await timed(d.page, type, text));
  out['search, per keystroke (ms, worst)'] = Math.max(...keys);
  const click = (selector) => document.querySelector(selector).click();
  out['tag filter tap (ms)'] = await timed(d.page, click, '#by-tags .chip');
  out['tag filter off (ms)'] = await timed(d.page, click, '#by-tags .chip');
  out['Read tile tap (ms)'] = await timed(d.page, click, '#stat-read');
  out['Total tile tap (ms)'] = await timed(d.page, click, '#stat-all');
  out['open a book (ms)'] = await timed(d.page, click, '#books .book');
  out['mark it read, counts update (ms)'] = await timed(d.page, async () => {
    const button = [...document.querySelectorAll('#edit-status button')].find((b) => b.textContent === 'Read');
    const before = document.querySelector('#stat-read b').textContent;
    button.click();
    while (document.querySelector('#stat-read b').textContent === before && button.getAttribute('aria-pressed') !== 'true') {
      await new Promise((r) => setTimeout(r, 4));
      if (!document.body.contains(button)) break;
    }
  });
  await d.page.evaluate(() => document.querySelector('#editor').close());

  // Scroll a screen at a time and look at how long each frame takes.
  const frames = await d.page.evaluate(async () => {
    const gaps = [];
    let last = performance.now();
    for (let i = 0; i < 120; i++) {
      window.scrollBy(0, 60); // 3600 px a second: a hard flick
      await new Promise((r) => requestAnimationFrame(r));
      const now = performance.now();
      gaps.push(now - last);
      last = now;
    }
    scrollTo(0, 0);
    return gaps;
  });
  frames.sort((a, b) => a - b);
  out['scroll frame, typical / slowest 5% (ms)'] = `${Math.round(median(frames))} / ${Math.round(frames[Math.floor(frames.length * 0.95)])}`;

  const scans = [];
  for (const isbn of ['9780132350884', '9781449373320', '9780201633610']) {
    await d.page.keyboard.type(isbn, { delay: 2 });
    const start = Date.now();
    await d.page.keyboard.press('Enter');
    await d.page.waitForFunction((n) => document.querySelectorAll('.scanned li').length === n, scans.length + 1);
    scans.push(Date.now() - start);
  }
  out['scanner Enter to "added" (ms)'] = median(scans);
  await d.page.evaluate(() => document.querySelector('.scanner').close());
  const sortBy = async (value) => timed(d.page, (v) => {
    const select = document.querySelector('#sort');
    select.value = v;
    select.dispatchEvent(new Event('change'));
  }, value);
  out['sort by title (ms)'] = await sortBy('title');
  out['sort by author (ms)'] = await sortBy('author');
  await sortBy('added');
  await d.page.click('#check');
  await d.page.fill('.scanner input[aria-label=ISBN]', '9780132350884');
  out['"do I own it?" answer (ms)'] = await timed(d.page, click, '.scanner form button');
  await d.page.evaluate(() => document.querySelector('.scanner').close());
  await d.page.click('#select');
  out['select all (ms)'] = await timed(d.page, click, '#bulk-all');
  const bulkTime = async (selector, done) => {
    const start = Date.now();
    await d.page.click(selector);
    await until(done, selector, 120_000);
    return Date.now() - start;
  };
  out['mark every book read (ms)'] = await bulkTime('[data-status=read]', async () => (await d.page.textContent('#stat-unread b')) === '0');
  await d.page.click('#bulk-done');

  // A Goodreads file of the same size, into an empty shelf.
  const importer = await open('importer');
  await (await importer.context.newCDPSession(importer.page)).send('Emulation.setCPUThrottlingRate', { rate: CPU });
  const csv = ['Book Id,Title,Author,ISBN13,My Rating,Bookshelves,Exclusive Shelf,My Review',
    ...Array.from({ length: count }, (_, i) => `${i},Imported book ${i},Author ${i % 300},="",${i % 6},"tag ${i % 9}",read,${i % 4 ? '' : 'A few words about it.'}`)].join('\n');
  await importer.page.setInputFiles('#import-file', { name: 'export.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
  await importer.page.locator('#importer[open]').waitFor();
  const started = Date.now();
  await importer.page.click('#import-go');
  await until(async () => (await importer.page.textContent('#stat-all b')) === String(count), 'imported', 180_000);
  out['Goodreads import (s)'] = ((Date.now() - started) / 1000).toFixed(1);
  await importer.context.close();
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });

  // ---- sync ----
  const bytes = { up: 0, down: 0 };
  const handle = github.handle;
  github.handle = (method, url, headers, body) => {
    const res = handle(method, url, headers, body);
    bytes.up += body?.length ?? 0;
    bytes.down += res.body?.length ?? 0;
    return res;
  };
  let start = Date.now();
  await connect(d);
  await pill(d, 'Synced');
  await closeSheet(d);
  out['first upload (s, fast network)'] = ((Date.now() - start) / 1000).toFixed(1);
  out['data in the repository'] = kb(Object.values(github.files()).reduce((t, f) => t + Buffer.byteLength(f), 0));

  const fresh = await open('new-device');
  if (LATENCY) {
    await fresh.context.route('https://api.github.com/**', async (route) => {
      await new Promise((r) => setTimeout(r, LATENCY));
      await route.fallback();
    });
  }
  await (await fresh.context.newCDPSession(fresh.page)).send('Emulation.setCPUThrottlingRate', { rate: CPU });
  let from = github.log.length;
  Object.assign(bytes, { up: 0, down: 0 });
  start = Date.now();
  await connect(fresh);
  await until(async () => (await fresh.page.textContent('#stat-all b')) === String(count + 3), 'new device full', 180_000);
  out['new device: first sync (s)'] = ((Date.now() - start) / 1000).toFixed(1);
  out['new device: GitHub requests'] = github.log.length - from;
  out['new device: downloaded'] = kb(bytes.down);
  await pill(fresh, 'Synced');
  await closeSheet(fresh);

  await new Promise((r) => setTimeout(r, 1500));
  from = github.log.length;
  Object.assign(bytes, { up: 0, down: 0 });
  const commits = github.commitCount;
  const logged = github.log.length;
  await fresh.page.click('#books .book');
  await fresh.page.locator('#edit-rating button').nth(2).click();
  await fresh.page.click('#edit-close');
  await until(() => github.commitCount > commits, 'edit pushed', 30_000);
  out['one edit: write requests'] = github.log.slice(from).filter((l) => /^(POST|PATCH)/.test(l)).length;
  out['one edit: uploaded'] = kb(bytes.up);
  if (process.env.LOG) console.log(github.log.slice(logged));

  console.log(`\n=== ${count} books, processor slowed ${CPU}x ===`);
  for (const [key, value] of Object.entries(out)) console.log(`${key.padEnd(42)} ${value}`);
  await d.context.close();
  await fresh.context.close();
}
await browser.close();
server.close();
process.exit(0);
