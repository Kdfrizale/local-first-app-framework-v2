// The example apps in a real browser. Scanning uses Chromium's fake camera fed
// with a drawn barcode; Open Library and GitHub are stand-ins.
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fakeGitHub } from './fake-github.mjs';
import { y4m } from './barcode.mjs';
import { server, origin, launch, problems, device, connect, closeSheet, pill, until, step } from './harness.mjs';

const CAMERA = '9780132350884';
const video = join(mkdtempSync(join(tmpdir(), 'lf-cam-')), 'barcode.y4m');
writeFileSync(video, y4m(CAMERA));
const browser = await launch([
  '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', `--use-file-for-fake-video-capture=${video}`,
]);

// What Open Library answers, by ISBN. Anything else is "not found".
const LIBRARY = {
  [CAMERA]: { subjects: [{ name: 'Computer software' }, { name: 'Agile software development' }, { name: 'Accessible book' }], title: 'Clean Code', authors: [{ name: 'Robert C. Martin' }], publish_date: '2008', number_of_pages: 431, cover: { medium: 'https://covers.openlibrary.org/b/id/1234-M.jpg' } },
  '9780201633610': { subjects: [{ name: 'Software patterns' }, { name: 'Object-oriented programming (Computer science)' }], title: 'Design Patterns', authors: [{ name: 'Erich Gamma' }], publish_date: '1994' },
};
const asked = [];
const slow = { ms: 0 };
// A stand-in cover image.
const COVER = '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="300"><rect width="200" height="300" fill="#2f5d62"/><rect x="20" y="24" width="160" height="6" fill="#e8c872"/><text x="100" y="140" fill="#fff" font-size="22" font-family="sans-serif" text-anchor="middle">Test cover</text></svg>';

async function reader(name, github, extra) {
  const prepare = async (context) => {
    await context.route('https://openlibrary.org/**', (route) => {
      const d = devicesByContext.get(context);
      if (d?.net.offline) return route.abort('internetdisconnected');
      const isbns = [...route.request().url().matchAll(/ISBN:(\d+)/g)].map((m) => m[1]);
      asked.push(isbns);
      const json = Object.fromEntries(isbns.filter((i) => LIBRARY[i]).map((i) => [`ISBN:${i}`, LIBRARY[i]]));
      setTimeout(() => route.fulfill({ json, headers: { 'access-control-allow-origin': '*' } }), slow.ms);
    });
    await context.route('https://covers.openlibrary.org/**', (route) => route.fulfill({ body: COVER, contentType: 'image/svg+xml', headers: { 'access-control-allow-origin': '*' } }));
    await extra?.(context);
  };
  const d = await device(name, github, { app: 'bookshelf', on: browser, prepare });
  devicesByContext.set(d.context, d);
  return d;
}
const devicesByContext = new Map();

const books = (d) => d.page.locator('#books .title').allTextContents();
const book = (d, title) => d.page.locator('#books .book', { hasText: title });
const scanStatus = (d) => d.page.locator('.scan-status');
const openScanner = (d) => d.page.click('#scan');
const closeScanner = (d) => d.page.click('.scanner header button');
async function typeIsbn(d, isbn) {
  await d.page.fill('.scanner input[aria-label=ISBN]', isbn);
  await d.page.click('.scanner form button');
}

const github = fakeGitHub();
let phone, laptop;

await step('bookshelf installs: no installability errors', async () => {
  phone = await reader('phone', github);
  const cdp = await phone.context.newCDPSession(phone.page);
  const { installabilityErrors } = await cdp.send('Page.getInstallabilityErrors');
  assert.deepEqual(installabilityErrors.map((e) => e.errorId).filter((id) => id !== 'in-incognito'), []);
});

await step('scanning with the camera (bundled reader, as on iPhone) adds the book and its details', async () => {
  await connect(phone);
  await pill(phone, 'Synced');
  await closeSheet(phone);
  assert.equal(await phone.page.evaluate(() => 'BarcodeDetector' in window), false);
  await openScanner(phone);
  await scanStatus(phone).filter({ hasText: /Added (ISBN 9780132350884|Clean Code)/ }).waitFor();
  await closeScanner(phone);
  await book(phone, 'Clean Code').waitFor();
  assert.match(await book(phone, 'Clean Code').textContent(), /Robert C\. Martin/);
  await book(phone, 'Clean Code').locator('img').waitFor();
});

await step('the camera that can focus is chosen, zoomed a little, and can be refocused or switched', async () => {
  // Two back cameras: the browser hands out the one that cannot focus first.
  const d = await reader('lenses', fakeGitHub(), (context) => context.addInitScript(() => {
    localStorage.length; // same origin as the app
    window.applied = [];
    window.opened = [];
    const real = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    const lenses = { wide: ['manual'], main: ['continuous', 'single-shot'] };
    navigator.mediaDevices.enumerateDevices = async () => [
      { kind: 'videoinput', deviceId: 'wide', label: 'camera2 2, facing back' },
      { kind: 'videoinput', deviceId: 'main', label: 'camera2 0, facing back' },
      { kind: 'videoinput', deviceId: 'selfie', label: 'camera2 1, facing front' },
    ];
    navigator.mediaDevices.getUserMedia = async ({ video }) => {
      const id = video.deviceId?.exact ?? 'wide';
      window.opened.push(id);
      const media = await real({ video: true });
      const track = media.getVideoTracks()[0];
      track.getCapabilities = () => ({ focusMode: lenses[id], zoom: { min: 1, max: 8 }, torch: true });
      track.getSettings = () => ({ deviceId: id });
      track.applyConstraints = async (c) => void window.applied.push({ id, ...Object.assign({}, ...c.advanced) });
      return media;
    };
    window.BarcodeDetector = class {
      static async getSupportedFormats() { return ['ean_13']; }
      async detect() { return []; }
    };
  }));
  const last = () => d.page.evaluate(() => window.applied.at(-1));
  await openScanner(d);
  await d.page.locator('.camera-tools').waitFor();
  assert.deepEqual(await d.page.evaluate(() => window.opened), ['wide', 'main']);
  assert.deepEqual(await last(), { id: 'main', focusMode: 'continuous', zoom: 2, torch: false });
  await d.page.getByRole('button', { name: 'Zoom out' }).click();
  await d.page.getByRole('button', { name: 'Zoom in' }).waitFor();
  assert.equal((await last()).zoom, 1);
  await d.page.getByRole('button', { name: 'Light' }).click();
  assert.equal((await last()).torch, true);
  await d.page.click('.scanner .viewport');
  await until(async () => (await d.page.evaluate(() => window.applied.some((a) => a.focusMode === 'single-shot'))) && (await last()).focusMode === 'continuous', 'refocused');
  await d.page.locator('.advice', { hasText: 'tap the picture to focus' }).waitFor({ timeout: 8000 });
  await d.page.getByRole('button', { name: 'Switch camera' }).click();
  await until(async () => (await d.page.evaluate(() => window.opened.at(-1))) === 'wide', 'switched');
  await closeScanner(d);
  await openScanner(d);
  await d.page.locator('.camera-tools').waitFor();
  assert.equal(await d.page.evaluate(() => window.opened.at(-1)), 'wide', 'your choice is remembered');
  assert.equal(await d.page.locator('.camera-tools button', { hasText: 'Zoom in' }).count(), 1, 'and so is the zoom');
  await d.context.close();
});

await step('a lookup that fails says so and is tried again within seconds', async () => {
  const d = await reader('flaky-library', fakeGitHub());
  let fail = 1;
  await d.context.route('https://openlibrary.org/**', (route) => (fail-- > 0 ? route.abort('failed') : route.fallback()));
  await openScanner(d);
  await typeIsbn(d, CAMERA);
  await d.page.locator('.scanned li', { hasText: 'Open Library did not answer' }).waitFor({ timeout: 3000 });
  await d.page.locator('.scanned li .title', { hasText: 'Clean Code' }).waitFor({ timeout: 8000 });
  await d.context.close();
});

await step('the camera is released when the scanner closes', async () => {
  // Closing is an event, so give it a moment.
  await until(() => phone.page.evaluate(() => document.querySelector('.scanner video').srcObject === null), 'camera released', 3000);
});

await step('scanning the same book again does not duplicate it', async () => {
  await openScanner(phone);
  await scanStatus(phone).filter({ hasText: 'Already on your shelf: Clean Code' }).waitFor();
  await phone.page.locator('.scanned li.had').waitFor();
  await closeScanner(phone);
  assert.deepEqual(await books(phone), ['Clean Code']);
});

await step('typed ISBN-10 works, and a wrong digit is refused', async () => {
  await openScanner(phone);
  await typeIsbn(phone, '0-201-63361-3');
  assert.match(await scanStatus(phone).textContent(), /not a valid ISBN/);
  await typeIsbn(phone, '0-201-63361-2');
  await scanStatus(phone).filter({ hasText: 'Added' }).waitFor();
  await closeScanner(phone);
  await book(phone, 'Design Patterns').waitFor();
});

await step('the phone\'s own BarcodeDetector is used where it exists (Android)', async () => {
  const d = await reader('android', fakeGitHub(), (context) => context.addInitScript(() => {
    window.detections = 0;
    window.BarcodeDetector = class {
      static async getSupportedFormats() { return ['ean_13']; }
      async detect() { window.detections++; return [{ rawValue: '9780201633610' }]; }
    };
  }));
  await openScanner(d);
  await scanStatus(d).filter({ hasText: /Added (ISBN 9780201633610|Design Patterns)/ }).waitFor();
  assert.ok(await d.page.evaluate(() => window.detections >= 2), 'needs two matching reads');
  await d.context.close();
});

await step('camera refused: says why, and typing and photos still work', async () => {
  const d = await reader('denied', fakeGitHub(), (context) => context.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => { throw new DOMException('no', 'NotAllowedError'); };
  }));
  await openScanner(d);
  await scanStatus(d).filter({ hasText: 'Camera access is off' }).waitFor();
  const photo = await d.page.evaluate(async (isbn) => {
    // Draw the barcode in the page and hand it to the file picker as a photo.
    const L = ['0001101','0011001','0010011','0111101','0100011','0110001','0101111','0111011','0110111','0001011'];
    const PARITY = ['LLLLLL','LLGLGG','LLGGLG','LLGGGL','LGLLGG','LGGLLG','LGGGLL','LGLGLG','LGLGGL','LGGLGL'];
    const R = L.map((c) => [...c].map((b) => 1 - b).join(''));
    const G = R.map((c) => [...c].reverse().join(''));
    const n = [...isbn].map(Number);
    let bars = '101';
    for (let i = 1; i <= 6; i++) bars += (PARITY[n[0]][i - 1] === 'L' ? L : G)[n[i]];
    bars += '01010';
    for (let i = 7; i <= 12; i++) bars += R[n[i]];
    bars += '101';
    const canvas = document.createElement('canvas');
    canvas.width = 480; canvas.height = 640;
    const g = canvas.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, 480, 640);
    g.fillStyle = '#000';
    g.translate(240, 320); g.rotate(Math.PI / 2); // a sideways photo
    [...bars].forEach((b, i) => b === '1' && g.fillRect(i * 4 - 190, -80, 4, 160));
    return canvas.toDataURL('image/png').split(',')[1];
  }, CAMERA);
  await d.page.setInputFiles('.scanner input[type=file]', { name: 'p.png', mimeType: 'image/png', buffer: Buffer.from(photo, 'base64') });
  await scanStatus(d).filter({ hasText: /Added/ }).waitFor();
  await book(d, 'Clean Code').waitFor();
  await d.context.close();
});

await step('offline: the app reloads, scans, and fills details in once online', async () => {
  await phone.setOffline(true);
  server.closeAllConnections();
  await phone.page.reload();
  await book(phone, 'Clean Code').waitFor();
  // Chromium's emulation loses navigator.onLine=false across a reload; set it again.
  await phone.context.setOffline(false);
  await phone.context.setOffline(true);
  await openScanner(phone);
  await scanStatus(phone).filter({ hasText: 'Already on your shelf: Clean Code' }).waitFor(); // the camera sees it
  await typeIsbn(phone, '9781492078005'); // the stand-in library has no such book
  await phone.page.locator('.scanned li', { hasText: 'Details when you are online' }).waitFor();
  await closeScanner(phone);
  await book(phone, 'ISBN 9781492078005').filter({ hasText: 'Waiting for details' }).waitFor();
  // The cover seen earlier is kept for offline use.
  await until(() => book(phone, 'Clean Code').locator('img').evaluate((i) => i.complete && i.naturalWidth > 0), 'cached cover', 5000);
  // The camera path (and the reader file) must work with no network as well.
  await book(phone, 'Clean Code').click();
  await phone.page.click('#edit-delete');
  await openScanner(phone);
  await scanStatus(phone).filter({ hasText: 'Added Clean Code' }).waitFor();
  await closeScanner(phone);
  await book(phone, 'Clean Code').waitFor(); // restored with its details
  const before = asked.length;
  await phone.setOffline(false);
  await until(async () => asked.length > before && (await book(phone, 'Waiting for details').count()) === 0, 'catch-up lookup');
});

await step('a book the library does not know can be named by hand', async () => {
  await book(phone, 'ISBN 9781492078005').click();
  await phone.page.fill('#edit-title', 'A rare one');
  await phone.page.click('#edit-close');
  await book(phone, 'A rare one').waitFor();
});

await step('status, stars, tags and notes reach a second device', async () => {
  await book(phone, 'Clean Code').click();
  await phone.page.getByRole('button', { name: 'Reading', exact: true }).last().click();
  await phone.page.getByRole('button', { name: '4 stars' }).click();
  await phone.page.fill('#add-tag input', 'work');
  await phone.page.click('#add-tag button');
  await phone.page.fill('#edit-notes', 'chapter 3');
  await phone.page.click('#edit-close');
  await pill(phone, 'Synced');
  laptop = await reader('laptop', github);
  await connect(laptop);
  await pill(laptop, 'Synced');
  await closeSheet(laptop);
  await book(laptop, 'Clean Code').filter({ hasText: '★★★★ · Reading' }).waitFor();
  await book(laptop, 'Clean Code').click();
  assert.equal(await laptop.page.inputValue('#edit-notes'), 'chapter 3');
  await laptop.page.getByRole('button', { name: 'Remove work', exact: true }).waitFor();
  await laptop.page.click('#edit-close');
});

await step('offline edits on both sides merge: notes and tags are all kept', async () => {
  await laptop.setOffline(true);
  for (const [d, note, shelf] of [[phone, 'Great: chapter 3', 'favourites'], [laptop, 'chapter 3, naming', 'lent out']]) {
    await book(d, 'Clean Code').click();
    await d.page.fill('#edit-notes', note);
    await d.page.fill('#add-tag input', shelf);
    await d.page.click('#add-tag button');
    await d.page.click('#edit-close');
  }
  await pill(phone, 'Synced');
  await laptop.setOffline(false);
  for (const d of [laptop, phone]) {
    await book(d, 'Clean Code').click();
    await until(async () => (await d.page.inputValue('#edit-notes')) === 'Great: chapter 3, naming', `${d.name} notes`);
    for (const tag of ['favourites', 'lent out', 'work']) await d.page.getByRole('button', { name: `Remove ${tag}`, exact: true }).waitFor();
    await d.page.click('#edit-close');
  }
});

const stats = (d) => d.page.locator('.stats b').allTextContents();
const showing = async (d) => (await books(d)).sort().join(', ');

await step('lookup brings a thumbnail and genres', async () => {
  await book(phone, 'Clean Code').locator('img').waitFor();
  await book(phone, 'Clean Code').click();
  await phone.page.locator('#edit-genres button', { hasText: 'Computers' }).waitFor();
  assert.deepEqual(await phone.page.locator('#edit-genres button').allTextContents(), ['Computers ✕']);
  await phone.page.click('#edit-close');
});

await step('counts: total, read and unread follow each change, and filter the shelf', async () => {
  assert.deepEqual(await stats(phone), ['3', '0', '3']);
  await book(phone, 'Design Patterns').click();
  await phone.page.locator('#edit-status button', { hasText: /^Read$/ }).click();
  await phone.page.click('#edit-close');
  await until(async () => (await stats(phone)).join() === '3,1,2', 'counts after reading');
  await phone.page.click('#stat-read');
  assert.equal(await showing(phone), 'Design Patterns');
  await phone.page.click('#stat-unread');
  assert.equal(await showing(phone), 'A rare one, Clean Code');
  await phone.page.click('#stat-all');
  assert.equal((await books(phone)).length, 3);
});

await step('tags: reuse with a tap, search by #tag, and combine tag and genre filters', async () => {
  await book(phone, 'Design Patterns').click();
  await phone.page.locator('#tag-ideas button', { hasText: 'work' }).click();
  await phone.page.fill('#add-tag input', '  #WORK '); // same tag, typed differently
  await phone.page.click('#add-tag button');
  await phone.page.fill('#add-tag input', 'team library');
  await phone.page.click('#add-tag button');
  await phone.page.getByRole('button', { name: 'Remove team library' }).waitFor();
  assert.deepEqual(await phone.page.locator('#edit-tags button').allTextContents(), ['#team library ✕', '#work ✕']);
  await phone.page.click('#edit-close');

  const search = async (text) => {
    await phone.page.fill('#search', text);
    return showing(phone);
  };
  assert.equal(await search('#work'), 'Clean Code, Design Patterns');
  assert.equal(await search('#favou'), 'Clean Code');
  assert.equal(await search('#work #team'), 'Design Patterns');
  assert.equal(await search('computers gamma'), 'Design Patterns', 'genre and author');
  assert.equal(await search('#computers'), '', 'a genre is not a tag');
  await search('');

  await phone.page.locator('#by-tags button', { hasText: '#work' }).click();
  await phone.page.locator('#by-genres button', { hasText: 'Computers' }).click();
  assert.equal(await showing(phone), 'Clean Code, Design Patterns');
  await phone.page.locator('#by-tags button', { hasText: '#favourites' }).click();
  assert.equal(await showing(phone), 'Clean Code');
  assert.match(await phone.page.textContent('#count'), /Showing 1 of 3/);
  for (const name of ['#work', '#favourites']) await phone.page.locator('#by-tags button', { hasText: name }).click();
  await phone.page.locator('#by-genres button', { hasText: 'Computers' }).click();
  assert.equal((await books(phone)).length, 3);
});

if (process.env.SCREENSHOTS) {
  await new Promise((r) => setTimeout(r, 400));
  await phone.page.screenshot({ path: join(process.env.SCREENSHOTS, 'bookshelf.png') });
  await book(phone, 'Clean Code').click();
  await new Promise((r) => setTimeout(r, 400));
  await phone.page.screenshot({ path: join(process.env.SCREENSHOTS, 'bookshelf-book.png') });
  await phone.page.click('#edit-close');
  await openScanner(phone);
  await new Promise((r) => setTimeout(r, 900));
  await phone.page.screenshot({ path: join(process.env.SCREENSHOTS, 'bookshelf-scan.png') });
  await closeScanner(phone);
}

// ---- hardware scanner and back-to-back scanning ----
const isbn13 = (n) => {
  const body = `978${String(n).padStart(9, '0')}`;
  const sum = [...body].reduce((t, c, i) => t + Number(c) * (i % 2 ? 3 : 1), 0);
  return body + ((10 - (sum % 10)) % 10);
};
const RUN = Array.from({ length: 12 }, (_, i) => isbn13(100000 + i * 977));
for (const [i, isbn] of RUN.entries()) LIBRARY[isbn] = { title: `Run book ${i + 1}`, authors: [{ name: 'Tester' }] };

/** What a keyboard-style scanner does: a fast burst of keys, then usually Enter. */
async function beam(d, code, { suffix = 'Enter', delay = 4 } = {}) {
  await d.page.keyboard.type(code, { delay });
  if (suffix) await d.page.keyboard.press(suffix);
}
const logged = (d) => d.page.locator('.scanned li .title').allTextContents();
const sheetOpen = (d) => d.page.locator('.scanner[open]').count();
const count = (d) => d.page.locator('#books li').count();

// Record sounds and buzzes, which a test cannot hear or feel.
const spies = (context) => context.addInitScript(() => {
  window.tones = 0;
  window.buzzes = [];
  const make = AudioContext.prototype.createOscillator;
  AudioContext.prototype.createOscillator = function () { window.tones++; return make.call(this); };
  navigator.vibrate = (pattern) => (window.buzzes.push(JSON.stringify(pattern)), true);
});

let gun;
await step('hardware scanner: 12 books back to back, nothing tapped, lookups never in the way', async () => {
  gun = await reader('gun', fakeGitHub(), spies);
  slow.ms = 2500; // a sluggish library
  const before = asked.length;
  const started = Date.now();
  for (const isbn of RUN) {
    await beam(gun, isbn);
    await new Promise((r) => setTimeout(r, 60));
  }
  await until(async () => (await logged(gun)).length === 12, 'all 12 listed', 2000);
  const took = Date.now() - started;
  assert.ok(await sheetOpen(gun), 'the scan sheet opens by itself');
  assert.equal(await gun.page.evaluate(() => document.querySelector('.scanner video').srcObject), null, 'camera stays off');
  assert.equal(await count(gun), 12);
  assert.match(await gun.page.locator('.tally').textContent(), /12 added/);
  assert.equal(await gun.page.evaluate(() => window.buzzes.length), 12);
  assert.ok(await gun.page.evaluate(() => window.tones) >= 24, 'two tones per book');
  await until(async () => (await logged(gun)).every((t) => t.startsWith('Run book')), 'titles fill in', 20_000);
  slow.ms = 0;
  const requests = asked.slice(before);
  console.log(`    12 scans listed in ${took} ms with a 2.5 s library; details took ${requests.length} requests`);
  assert.ok(requests.length <= 3, 'waiting books share requests');
  if (process.env.SCREENSHOTS) await gun.page.screenshot({ path: join(process.env.SCREENSHOTS, 'bookshelf-run.png') });
});

await step('hardware scanner: repeats, price add-ons and non-books are handled', async () => {
  const sounds = () => gun.page.evaluate(() => window.buzzes.slice(-1)[0]);
  await new Promise((r) => setTimeout(r, 1600));
  await beam(gun, RUN[0]);
  await scanStatus(gun).filter({ hasText: 'Already on your shelf: Run book 1' }).waitFor();
  assert.equal(await count(gun), 12);
  assert.equal(await sounds(), '[40,70,40]');
  const buzzes = await gun.page.evaluate(() => window.buzzes.length);
  await beam(gun, RUN[0]); // an accidental double pull of the trigger
  await new Promise((r) => setTimeout(r, 200));
  assert.equal(await gun.page.evaluate(() => window.buzzes.length), buzzes, 'ignored');
  await beam(gun, `${isbn13(555555)}51999`); // ISBN plus the 5-digit price code
  await until(async () => (await count(gun)) === 13, 'add-on stripped');
  await beam(gun, '036000291452'); // a shop barcode
  await scanStatus(gun).filter({ hasText: 'not an ISBN' }).waitFor();
  assert.equal(await sounds(), '250');
  await beam(gun, isbn13(666666), { suffix: null }); // scanner set up with no Enter
  await until(async () => (await count(gun)) === 14, 'no suffix');
  await beam(gun, isbn13(777777), { suffix: 'Tab' });
  await until(async () => (await count(gun)) === 15, 'tab suffix');
});

await step('hardware scanner: focused buttons and fields are left alone', async () => {
  // Focus is on the sheet's Done button: Enter must not press it.
  await gun.page.locator('.scanner header button').focus();
  await beam(gun, isbn13(888888));
  await until(async () => (await count(gun)) === 16, 'added');
  assert.ok(await sheetOpen(gun), 'Done was not pressed');
  await closeScanner(gun);

  await gun.page.fill('#search', 'run');
  await gun.page.focus('#search');
  await beam(gun, isbn13(999999));
  await until(async () => (await count(gun)) >= 1 && (await logged(gun)).length === 1, 'scan from search box');
  assert.equal(await gun.page.inputValue('#search'), 'run');
  await closeScanner(gun);
  await gun.page.fill('#search', '');

  // In the middle of writing a note: the scan is taken, the note is untouched.
  await book(gun, 'Run book 3').click();
  await gun.page.fill('#edit-notes', 'half a thought');
  await gun.page.focus('#edit-notes');
  await beam(gun, RUN[5]);
  await scanStatus(gun).filter({ hasText: 'Already on your shelf: Run book 6' }).waitFor();
  await closeScanner(gun);
  await book(gun, 'Run book 3').click();
  assert.equal(await gun.page.inputValue('#edit-notes'), 'half a thought');
  await gun.page.click('#edit-close');

  // A person typing digits into a field is not a scanner.
  await gun.page.focus('#search');
  await beam(gun, isbn13(121212), { delay: 130 });
  await new Promise((r) => setTimeout(r, 400));
  assert.equal(await gun.page.inputValue('#search'), isbn13(121212));
  assert.equal(await sheetOpen(gun), 0);
  await gun.page.fill('#search', '');
  await gun.context.close();
});

await step('camera: one book after another with nothing tapped', async () => {
  // A stand-in detector: each book is in front of the camera for a while.
  const d = await reader('camera-run', fakeGitHub(), (context) => context.addInitScript((codes) => {
    let start;
    window.BarcodeDetector = class {
      static async getSupportedFormats() { return ['ean_13']; }
      async detect() {
        start ??= performance.now();
        const code = codes[Math.floor((performance.now() - start) / 700)];
        return code ? [{ rawValue: code }] : [];
      }
    };
  }, [RUN[0], RUN[1], RUN[2], RUN[1], RUN[3]]));
  await openScanner(d);
  await scanStatus(d).filter({ hasText: /Run book 4|9780000980/ }).waitFor();
  await until(async () => (await count(d)) === 4, 'four books');
  assert.match(await d.page.locator('.tally').textContent(), /4 added/);
  await d.context.close();
});

await step('a long shelf: only what you can see is drawn, the rest follows as you scroll', async () => {
  const d = await reader('long-shelf', fakeGitHub());
  await d.page.evaluate(async () => {
    const { openStore } = await import('./lib/store.js');
    const store = await openStore((await import('./app.config.js')).default);
    const ts = '000000000.0000.seed0000';
    await store.importData({ app: 'bookshelf', schema: 1, records: Array.from({ length: 200 }, (_, i) => (
      { c: 'books', id: `seed-${i}`, f: { title: [i ? `Shelf book ${i}` : 'Oldest atlas', ts], status: ['want', ts], added: [i, ts] } })) });
    store.close();
  });
  await d.page.reload();
  await d.page.locator('#books li').first().waitFor();
  assert.equal(await count(d), 60);
  assert.equal(await d.page.textContent('#stat-all b'), '200', 'counts cover every book');
  await until(async () => {
    await d.page.evaluate(() => scrollTo(0, document.body.scrollHeight));
    return (await count(d)) === 200;
  }, 'the rest arrives by scrolling');
  // Editing a book far down keeps your place.
  await book(d, 'Shelf book 3').last().click();
  await d.page.locator('#edit-status button', { hasText: /^Read$/ }).click();
  await d.page.click('#edit-close');
  assert.equal(await count(d), 200);
  await d.page.fill('#search', 'shelf book 1');
  assert.ok((await count(d)) <= 60, 'a new search starts from the top');
  await d.page.fill('#search', 'atlas');
  assert.deepEqual(await books(d), ['Oldest atlas'], 'search looks at every book, not only the drawn ones');
  await d.context.close();
});

// ---- sorting, selecting many, Goodreads import, "do I own this?" ----
const HEAD = 'Book Id,Title,Author,Author l-f,Additional Authors,ISBN,ISBN13,My Rating,Average Rating,Publisher,Binding,Number of Pages,Year Published,Original Publication Year,Date Read,Date Added,Bookshelves,Bookshelves with positions,Exclusive Shelf,My Review,Spoiler,Private Notes,Read Count,Owned Copies';
const quote = (v) => (/[",\n]/.test(v) && !v.startsWith('="') ? `"${v.replaceAll('"', '""')}"` : v);
const goodreadsRow = ({ id, title, author, isbn = '', rating = 0, shelf = 'to-read', shelves = '', read = '', added = '2020/01/01', review = '', copies = 0 }) =>
  [id, title, author, '', '', '=""', `="${isbn}"`, rating, 4.1, 'Press', 'Paperback', 300, 2001, 1999, read, added, shelves, '', shelf, review, '', '', 1, copies].map((v) => quote(String(v))).join(',');
const csv = (rows) => `\ufeff${HEAD}\r\n${rows.map(goodreadsRow).join('\r\n')}\r\n`;

const DUNE_PAPERBACK = isbn13(441013); // the edition Goodreads lists
const DUNE_HARDBACK = isbn13(593099); // the one actually on the shelf
const EMMA = isbn13(141439);
const EXPORT = [
  { id: 1, title: 'Dune (Dune, #1)', author: 'Frank Herbert', isbn: DUNE_PAPERBACK, rating: 5, shelf: 'read', shelves: 'sci-fi, favourites', read: '2024/05/12', added: '2019/03/02', review: 'Sand, "spice"<br/>and worms.' },
  { id: 2, title: 'Emma', author: 'Jane Austen', isbn: EMMA, shelf: 'currently-reading', added: '2021/07/09' },
  { id: 3, title: 'Clean Code: A Handbook of Agile Software Craftsmanship', author: 'Robert C. Martin', rating: 4, shelf: 'read' },
  { id: 4, title: 'The Left Hand of Darkness', author: 'Ursula K. Le Guin', added: '2018/01/05' },
  { id: 5, title: 'Abandoned Book', author: 'A. Nobody', shelf: 'did-not-finish' },
];
LIBRARY[DUNE_PAPERBACK] = { title: 'Dune', authors: [{ name: 'Frank Herbert' }] };
LIBRARY[DUNE_HARDBACK] = { title: 'Dune', authors: [{ name: 'Frank Herbert' }], subjects: [{ name: 'Science fiction' }] };
LIBRARY[EMMA] = { title: 'Emma', authors: [{ name: 'Jane Austen' }] };

const titles = async (d) => (await books(d)).join(' | ');
const importCsv = async (d, rows, { own = false, wish = false } = {}) => {
  await d.page.setInputFiles('#import-file', { name: 'goodreads_library_export.csv', mimeType: 'text/csv', buffer: Buffer.from(csv(rows)) });
  await d.page.locator('#importer[open]').waitFor();
  if (own) await d.page.check('#import-own');
  await d.page.setChecked('#import-wish', wish);
  await d.page.click('#import-go');
  await until(async () => (await d.page.locator('#importer[open]').count()) === 0, 'import done');
};
const stat = (d, key) => d.page.textContent(`#stat-${key} b`);
const toastText = (d) => d.page.locator('.toast span').textContent();
const undo = (d) => d.page.click('.toast button');

const shelfHub = fakeGitHub();
let shelf;
await step('import: a Goodreads export brings in status, stars, shelves, dates and reviews', async () => {
  shelf = await reader('import', shelfHub);
  // One book already scanned: the export lists it with a subtitle and no ISBN.
  await openScanner(shelf);
  await typeIsbn(shelf, CAMERA);
  await closeScanner(shelf);
  await until(async () => (await titles(shelf)) === 'Clean Code', 'scanned');
  await importCsv(shelf, EXPORT);
  await until(async () => (await stat(shelf, 'all')) === '5', 'five books, no duplicate of the scanned one');
  assert.match(await toastText(shelf), /4 added, 1 updated/);
  assert.equal(await stat(shelf, 'read'), '2');
  await book(shelf, 'Dune').click();
  assert.equal(await shelf.page.inputValue('#edit-notes'), 'Sand, "spice"\nand worms.');
  assert.deepEqual(await shelf.page.locator('#edit-tags button').allTextContents(), ['#favourites ✕', '#sci-fi ✕']);
  assert.match(await shelf.page.textContent('#edit-meta'), /Read .*2024/);
  assert.equal(await shelf.page.locator('#edit-owned button', { hasText: 'Not owned' }).getAttribute('aria-pressed'), 'true');
  await shelf.page.click('#edit-close');
  assert.match(await book(shelf, 'Abandoned').textContent(), /#did-not-finish/);
  assert.match(await book(shelf, 'Clean Code').textContent(), /★★★★ · Read$/, 'yours, and now marked read');
});

await step('import: running the same file again changes nothing, and removed books stay removed', async () => {
  await book(shelf, 'Abandoned').click();
  await shelf.page.click('#edit-delete');
  await importCsv(shelf, EXPORT);
  assert.match(await toastText(shelf), /0 added, 0 updated, 1 you had removed left out/);
  assert.equal(await stat(shelf, 'all'), '4');
});

await step('sorting: newest, title and author, remembered after a restart', async () => {
  await shelf.page.selectOption('#sort', 'title');
  assert.equal(await titles(shelf), 'Clean Code | Dune (Dune, #1) | Emma | The Left Hand of Darkness', '"The" is ignored');
  await shelf.page.selectOption('#sort', 'author');
  assert.equal(await titles(shelf), 'Emma | The Left Hand of Darkness | Dune (Dune, #1) | Clean Code', 'by surname');
  await shelf.page.reload();
  await shelf.page.locator('#books li').first().waitFor();
  assert.equal(await shelf.page.inputValue('#sort'), 'author');
  await shelf.page.selectOption('#sort', 'added');
  assert.equal((await books(shelf))[0], 'Clean Code', 'scanned today');
  assert.equal((await books(shelf)).at(-1), 'The Left Hand of Darkness', 'added in 2018');
});

await step('scan after import: the same edition becomes yours, another edition takes over the history', async () => {
  await openScanner(shelf);
  await typeIsbn(shelf, EMMA);
  await scanStatus(shelf).filter({ hasText: 'Marked as yours: Emma' }).waitFor();
  assert.match(await shelf.page.textContent('.tally'), /0 added this time, 1 marked as yours/);
  await typeIsbn(shelf, DUNE_HARDBACK);
  await closeScanner(shelf);
  await until(async () => (await books(shelf)).filter((t) => t.startsWith('Dune')).join() === 'Dune', 'one Dune, the hardback');
  assert.equal(await stat(shelf, 'all'), '4');
  const text = await book(shelf, 'Dune').textContent();
  assert.match(text, /★★★★★ · Read/);
  assert.doesNotMatch(text, /Not owned/);
  assert.match(text, /#favourites #sci-fi/);
});

await step('do I own it: owned, listed, another edition, not at all; nothing is added by asking', async () => {
  const answer = () => shelf.page.locator('.verdict .answer').textContent();
  const before = await stat(shelf, 'all');
  await shelf.page.click('#check');
  await shelf.page.locator('.scanner[open] h2', { hasText: 'Do I own this?' }).waitFor();
  await typeIsbn(shelf, EMMA);
  assert.equal(await answer(), 'You own this');
  // Another edition of an owned book, found by title and author.
  await typeIsbn(shelf, DUNE_PAPERBACK);
  await shelf.page.locator('.verdict .answer', { hasText: 'You own another edition' }).waitFor();
  // Never heard of it.
  const UNKNOWN = isbn13(424242);
  await typeIsbn(shelf, UNKNOWN);
  assert.equal(await answer(), 'Not on your shelf');
  await shelf.page.locator('.verdict', { hasText: 'does not know this edition' }).waitFor();
  assert.equal(await stat(shelf, 'all'), before);
  // A hardware scanner asks too, while this sheet is up.
  await new Promise((r) => setTimeout(r, 1600));
  await shelf.page.keyboard.type(EMMA, { delay: 4 });
  await shelf.page.keyboard.press('Enter');
  await shelf.page.locator('.verdict .answer', { hasText: 'You own this' }).waitFor();
  // Offline still answers, and says how far it looked.
  await shelf.setOffline(true);
  await typeIsbn(shelf, isbn13(515151));
  assert.equal(await answer(), 'Not on your shelf');
  assert.match(await shelf.page.textContent('.verdict'), /only this exact edition/);
  await shelf.page.getByRole('button', { name: 'Add to my shelf' }).click();
  await shelf.page.locator('.verdict button', { hasText: 'Done' }).waitFor();
  await shelf.setOffline(false);
  await closeScanner(shelf);
  await until(async () => (await stat(shelf, 'all')) === String(Number(before) + 1), 'added only when asked');
  await openScanner(shelf);
  assert.equal(await shelf.page.locator('.scanner h2').textContent(), 'Add books');
  assert.ok(await shelf.page.locator('.verdict').isHidden());
  await closeScanner(shelf);
});

await step('wish list: wanted books stay off the shelf, and a scan or a tap moves them over', async () => {
  const d = await reader('wish', fakeGitHub());
  const tab = (name) => d.page.textContent(`#view-${name} b`);
  const WANTED = isbn13(700001);
  LIBRARY[WANTED] = { title: 'Kindred', authors: [{ name: 'Octavia Butler' }] };
  // Scanning from the wish list adds there, with a camera-free hardware scanner too.
  await d.page.click('#view-wish');
  assert.equal(await d.page.textContent('#scan'), 'Scan a wish');
  await d.page.keyboard.type(WANTED, { delay: 4 });
  await d.page.keyboard.press('Enter');
  await scanStatus(d).filter({ hasText: /Wished for/ }).waitFor();
  assert.equal(await d.page.locator('.scanner h2').textContent(), 'Add to wish list');
  await closeScanner(d);
  await until(async () => (await titles(d)) === 'Kindred', 'on the wish list');
  assert.deepEqual([await tab('shelf'), await tab('wish')], ['0', '1']);
  assert.ok(await d.page.locator('.stats').isHidden(), 'read counts are about your shelf');
  await book(d, 'Kindred').click();
  await d.page.fill('#add-tag input', 'birthday');
  await d.page.click('#add-tag button');
  await d.page.fill('#edit-notes', 'Sam recommended it');
  await d.page.click('#edit-close');

  // In a shop.
  await d.page.click('#view-shelf');
  await d.page.click('#check');
  await typeIsbn(d, WANTED);
  assert.equal(await d.page.locator('.verdict .answer').textContent(), 'On your wish list');
  await typeIsbn(d, EMMA); // never seen: offered both ways
  await d.page.getByRole('button', { name: 'Add to wish list' }).click();
  await d.page.locator('.verdict button', { hasText: 'on your wish list' }).waitFor();
  await closeScanner(d);
  await until(async () => (await tab('wish')) === '2', 'two wishes');

  // Bought one: an ordinary scan moves it over, keeping tags and notes.
  await openScanner(d);
  await typeIsbn(d, WANTED);
  await scanStatus(d).filter({ hasText: 'Moved from your wish list: Kindred' }).waitFor();
  await closeScanner(d);
  await until(async () => (await tab('shelf')) === '1' && (await tab('wish')) === '1', 'moved');
  await book(d, 'Kindred').click();
  assert.equal(await d.page.inputValue('#edit-notes'), 'Sam recommended it');
  assert.match(await d.page.textContent('#edit-tags'), /#birthday/);
  await d.page.click('#edit-close');

  // The other with a tap, and back again with Undo.
  await d.page.click('#view-wish');
  await d.page.getByRole('button', { name: 'I got Emma' }).click();
  await until(async () => (await tab('shelf')) === '2', 'got it');
  await undo(d);
  await until(async () => (await tab('wish')) === '1' && (await tab('shelf')) === '1', 'undone');

  // Bought as a different edition from the one wished for.
  await d.page.click('#view-shelf');
  const HARDBACK = isbn13(700002);
  LIBRARY[HARDBACK] = { title: 'Emma', authors: [{ name: 'Jane Austen' }] };
  await openScanner(d);
  await typeIsbn(d, HARDBACK);
  await closeScanner(d);
  await until(async () => (await tab('wish')) === '0' && (await tab('shelf')) === '2', 'the wish is met, once');
  await d.context.close();
});

await step('import: unowned want-to-read books can go to the wish list', async () => {
  const d = await reader('wish-import', fakeGitHub());
  await importCsv(d, EXPORT, { wish: true });
  await until(async () => (await d.page.textContent('#view-wish b')) === '1', 'one wish');
  assert.equal(await stat(d, 'all'), '4', 'did-not-finish is not a wish');
  await d.page.click('#view-wish');
  assert.equal(await titles(d), 'The Left Hand of Darkness');
  await d.context.close();
});

await step('bulk select: mark, tag, own and remove many at once, each with undo', async () => {
  const picked = () => shelf.page.textContent('#bulk-count');
  await shelf.page.click('#select');
  assert.ok(await shelf.page.locator('#composer').isHidden());
  await book(shelf, 'Emma').click();
  await book(shelf, 'Left Hand').click();
  assert.equal(await picked(), '2 selected');
  assert.equal(await shelf.page.locator('#editor[open]').count(), 0, 'a tap picks, it does not open');
  await shelf.page.click('[data-status=read]');
  await until(async () => (await stat(shelf, 'read')) === '4', 'two more read');
  assert.match(await toastText(shelf), /2 books/);
  await undo(shelf);
  await until(async () => (await stat(shelf, 'read')) === '2', 'undone');
  assert.match(await book(shelf, 'Emma').textContent(), /Reading/, 'back to what each one was');

  await shelf.page.click('#bulk-tags');
  await shelf.page.fill('#bulk-add input', 'Book Club');
  await shelf.page.click('#bulk-add button');
  await shelf.page.locator('#by-tags button', { hasText: '#Book Club' }).waitFor();
  assert.match(await book(shelf, 'Emma').textContent(), /#Book Club/);
  await shelf.page.click('#bulk-tags');
  await shelf.page.locator('#bulk-untag button', { hasText: 'Book Club' }).click();
  await until(async () => (await shelf.page.locator('#by-tags button', { hasText: 'Book Club' }).count()) === 0, 'tag gone');

  await shelf.page.click('[data-holding=own]');
  await until(async () => !/Not owned/.test(await book(shelf, 'Left Hand').textContent()), 'owned');

  // Searching narrows the selection to what is listed, so nothing hidden changes.
  await shelf.page.click('#bulk-all');
  assert.equal(await picked(), '5 selected');
  await shelf.page.fill('#search', 'emma');
  await until(async () => (await picked()) === '1 selected', 'narrowed');
  await shelf.page.fill('#search', '');
  await shelf.page.click('#bulk-all');
  await shelf.page.click('#bulk-remove');
  await shelf.page.click('#confirm-no');
  assert.equal(await stat(shelf, 'all'), '5');
  await shelf.page.click('#bulk-remove');
  await shelf.page.click('#confirm-yes');
  await until(async () => (await stat(shelf, 'all')) === '0', 'removed');
  await undo(shelf);
  await until(async () => (await stat(shelf, 'all')) === '5', 'restored');
  await shelf.page.click('#bulk-done');
  assert.ok(await shelf.page.locator('#composer').isVisible());

  // A long press starts selecting.
  await book(shelf, 'Emma').dispatchEvent('contextmenu');
  assert.equal(await picked(), '1 selected');
  await shelf.page.click('#bulk-done');
});

await step('imports and bulk edits reach another device, and importing there adds nothing', async () => {
  await connect(shelf);
  await pill(shelf, 'Synced');
  await closeSheet(shelf);
  const other = await reader('import-2', shelfHub);
  await connect(other);
  await pill(other, 'Synced');
  await closeSheet(other);
  const all = await stat(shelf, 'all');
  await until(async () => (await stat(other, 'all')) === all, 'arrived');
  await importCsv(other, EXPORT);
  assert.match(await toastText(other), /0 added/);
  await book(other, 'Dune').click();
  assert.equal(await other.page.inputValue('#edit-notes'), 'Sand, "spice"\nand worms.');
  await other.page.click('#edit-close');
  await other.context.close();
});

await step('the same file imported on two devices before they ever sync does not double anything', async () => {
  const hub = fakeGitHub();
  const a = await reader('twin-a', hub);
  const b = await reader('twin-b', hub);
  await b.setOffline(true);
  await importCsv(a, EXPORT);
  await importCsv(b, EXPORT);
  await connect(a);
  await pill(a, 'Synced');
  await closeSheet(a);
  await b.setOffline(false);
  await connect(b);
  await pill(b, 'Synced');
  await closeSheet(b);
  assert.equal(await stat(b, 'all'), '5');
  await b.page.locator('#books .book', { hasText: 'Dune' }).click();
  assert.equal(await b.page.inputValue('#edit-notes'), 'Sand, "spice"\nand worms.', 'the review is there once');
  assert.ok(await b.page.locator('#conflict').isHidden());
  await a.context.close();
  await b.context.close();
});

await step('a big import: 2,000 books in one go, then edited all at once', async () => {
  const d = await reader('big-import', fakeGitHub());
  const rows = Array.from({ length: 2000 }, (_, i) => ({ id: 1000 + i, title: `Imported ${i}`, author: `Author ${i % 90}`, shelf: i % 2 ? 'read' : 'to-read' }));
  let started = Date.now();
  await importCsv(d, rows);
  await until(async () => (await stat(d, 'all')) === '2000', 'all in');
  const imported = Date.now() - started;
  await d.page.click('#select');
  await d.page.click('#bulk-all');
  started = Date.now();
  await d.page.click('[data-status=read]');
  await until(async () => (await stat(d, 'read')) === '2000', 'all read');
  console.log(`    import ${imported} ms, mark 2,000 read ${Date.now() - started} ms`);
  assert.equal(await count(d), 60, 'still only the visible ones drawn');
  await d.context.close();
});

// ---- habits ----
const hub = fakeGitHub();
const habit = (d, name) => d.page.locator('#habits li', { hasText: name });
const tap = (d, name, times) =>
  Array.from({ length: times }).reduce((p) => p.then(() => d.page.getByRole('button', { name: `Count ${name}` }).click()), Promise.resolve());
const newHabit = async (d, name) => {
  await d.page.fill('#add input', name);
  await d.page.press('#add input', 'Enter');
  await habit(d, name).waitFor();
};
let one, two;

await step('habits: taps made offline on two devices add up', async () => {
  one = await device('one', hub, { app: 'habits' });
  two = await device('two', hub, { app: 'habits' });
  await newHabit(one, 'Water');
  await newHabit(one, 'Read');
  await newHabit(one, 'Stretch');
  await habit(one, 'Water').locator('.body').click();
  await one.page.fill('#edit-goal', '8');
  await one.page.click('#edit-close');
  for (const d of [one, two]) {
    await connect(d);
    await pill(d, 'Synced');
    await closeSheet(d);
  }
  await habit(two, 'Water').filter({ hasText: '0 of 8 today' }).waitFor();
  await two.setOffline(true);
  await tap(one, 'Water', 3);
  await tap(two, 'Water', 2);
  await two.setOffline(false);
  for (const d of [one, two]) await habit(d, 'Water').filter({ hasText: '5 of 8 today' }).waitFor();
});

await step('habits: reordering on one device and renaming on the other both stick', async () => {
  await two.setOffline(true);
  await habit(one, 'Stretch').locator('.body').click();
  const order = async () => (await one.page.locator('#habits .title').allTextContents()).join();
  await one.page.click('#up');
  await until(async () => (await order()) === 'Water,Stretch,Read', 'first move');
  await one.page.click('#up');
  await until(async () => (await order()) === 'Stretch,Water,Read', 'second move');
  await one.page.click('#edit-close');
  await habit(two, 'Read').locator('.body').click();
  await two.page.fill('#edit-name', 'Read 10 pages');
  await two.page.click('#edit-close');
  await two.setOffline(false);
  for (const d of [one, two]) {
    await until(async () => (await d.page.locator('#habits .title').allTextContents()).join() === 'Stretch,Water,Read 10 pages', `${d.name} order`);
  }
});

if (process.env.SCREENSHOTS) {
  await tap(one, 'Stretch', 1);
  await new Promise((r) => setTimeout(r, 400));
  await one.page.screenshot({ path: join(process.env.SCREENSHOTS, 'habits.png') });
}

await step('the launcher page links to every app', async () => {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(`${origin}/`);
  for (const app of ['bookshelf', 'habits', 'lists']) await page.locator(`a[href="./${app}/"] img`).waitFor();
  assert.ok(await page.evaluate(() => [...document.images].every((i) => i.complete && i.naturalWidth > 0)));
});

assert.deepEqual(problems, [], 'page errors or CSP violations');
await browser.close();
server.close();
console.log('\nAll app checks passed.');
process.exit(0);
