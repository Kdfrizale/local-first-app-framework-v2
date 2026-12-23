// The scanning sheet: one run of books, back to back, from the camera, a hardware
// scanner or typing. Nothing needs a tap between books.
//
// The camera uses the browser's own BarcodeDetector where it exists (Chrome on
// Android) and a small bundled EAN-13 reader elsewhere (iPhone). Frames never
// leave the device.

import { h } from './lib/ui.js';
import { isIsbn13, fromScanner } from './isbn.js';
import { feedback, unlockSound, muted, setMuted } from './feedback.js';

async function nativeReader() {
  if (!('BarcodeDetector' in window)) return null;
  try {
    if (!(await window.BarcodeDetector.getSupportedFormats()).includes('ean_13')) return null;
    const detector = new window.BarcodeDetector({ formats: ['ean_13'] });
    return async (source) => (await detector.detect(source)).map((code) => code.rawValue);
  } catch {
    return null;
  }
}

async function bundledReader() {
  const z = await import('./vendor/ean13.js');
  const reader = new z.EAN13Reader();
  const hints = new Map([[z.DecodeHintType.TRY_HARDER, true]]);
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d', { willReadFrequently: true });

  const attempt = (gray, width, height) => {
    for (const Binarizer of [z.GlobalHistogramBinarizer, z.HybridBinarizer]) {
      try {
        const source = new z.RGBLuminanceSource(gray, width, height);
        return reader.decode(new z.BinaryBitmap(new Binarizer(source)), hints).getText();
      } catch { /* no barcode in this pass */ }
    }
    return null;
  };

  return async (source) => {
    const sw = source.videoWidth || source.width;
    const sh = source.videoHeight || source.height;
    if (!sw || !sh) return [];
    const scale = Math.min(1, 900 / Math.max(sw, sh));
    const width = (canvas.width = Math.round(sw * scale));
    const height = (canvas.height = Math.round(sh * scale));
    context.drawImage(source, 0, 0, width, height);
    const rgba = context.getImageData(0, 0, width, height).data;
    const gray = new Uint8ClampedArray(width * height);
    for (let i = 0; i < gray.length; i++) gray[i] = (rgba[i * 4] + rgba[i * 4 + 1] * 2 + rgba[i * 4 + 2]) >> 2;
    let code = attempt(gray, width, height);
    if (!code) {
      // The reader scans rows, so turn the picture for a sideways book.
      const turned = new Uint8ClampedArray(gray.length);
      for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) turned[x * height + (height - 1 - y)] = gray[y * width + x];
      code = attempt(turned, height, width);
    }
    return code ? [code] : [];
  };
}

export const createReader = async () => (await nativeReader()) ?? bundledReader();

const cameraProblem = (error) =>
  error?.name === 'NotAllowedError'
    ? 'Camera access is off for this app. Allow it in your settings, or type the ISBN below.'
    : 'No camera could be started. Type the ISBN below, or use a photo.';

// How long the same number is ignored: a book still in front of the camera, or a
// scanner trigger pulled twice by accident.
const SAME_IN_VIEW = 2500;
const DOUBLE_TRIGGER = 1500;

/**
 * `add(isbn)` puts a book on the shelf and resolves to { id, added, claimed }.
 * `describe(id)` returns { title, detail, thumb } as the book stands now.
 * `check(isbn)` answers "do I own this?" without adding anything:
 *   { kind: 'yes' | 'listed' | 'no', heading, title, detail, thumb, action, run, later }
 * where `later` may resolve to a better answer (another edition).
 */
export function createScanner({ add, describe, check }) {
  const video = h('video', { playsinline: true, muted: true, autoplay: true });
  video.muted = true;
  const status = h('p', { class: 'scan-status', role: 'status' });
  const tally = h('p', { class: 'muted tally' });
  const log = h('ol', { class: 'scanned', 'aria-label': 'Scanned just now' });
  const torch = h('button', { type: 'button', hidden: true }, 'Light');
  const cameraButton = h('button', { type: 'button' });
  const soundButton = h('button', { type: 'button', 'aria-pressed': 'true' });
  const manual = h('input', { inputmode: 'numeric', placeholder: 'ISBN, 10 or 13 digits', 'aria-label': 'ISBN', autocomplete: 'off' });
  const photo = h('input', { type: 'file', accept: 'image/*', capture: 'environment', hidden: true });
  const viewport = h('div', { class: 'viewport' }, video, h('div', { class: 'guide', 'aria-hidden': 'true' }));
  const verdict = h('div', { class: 'verdict', role: 'status', hidden: true });
  const heading = h('h2', { tabindex: '-1', autofocus: true }, 'Add books');
  const submit = h('button', { type: 'submit', class: 'primary' }, 'Add');
  const sheet = h('dialog', { class: 'sheet scanner', 'aria-label': 'Add books' },
    // Focus starts on the heading: no button is primed for a scanner's Enter.
    h('header', {}, heading, h('button', { type: 'button', class: 'quiet', onclick: () => sheet.close() }, 'Done')),
    viewport, status, verdict, tally, log,
    h('form', { class: 'isbn-form', onsubmit: (event) => {
      event.preventDefault();
      const isbn = fromScanner(manual.value);
      if (!isbn) return reject('That is not a valid ISBN. Check the digits.');
      manual.value = '';
      accept(isbn);
    } }, manual, submit),
    h('footer', {}, cameraButton, torch, h('button', { type: 'button', onclick: () => photo.click() }, 'Use a photo'), soundButton, photo));
  document.body.append(sheet);

  let stream, timer, lock, session = 0;
  let cameraOn = false;
  let checking = false; // "do I own this?" rather than adding
  let asked = 0; // so a slow answer about an earlier book is dropped
  let seen = { code: '', count: 0, at: 0 };
  let queue = Promise.resolve();
  let run = []; // this sheet's books, newest first: { id, added }
  const recent = new Map();

  const say = (text) => (status.textContent = text);

  function flash(kind) {
    sheet.dataset.flash = '';
    void sheet.offsetWidth; // restart the animation
    sheet.dataset.flash = kind;
  }

  function reject(text) {
    say(text);
    flash('error');
    feedback('error');
  }

  function refresh() {
    if (!sheet.open) return;
    log.replaceChildren(...run.slice(0, 30).map((entry) => {
      const { title, detail, thumb } = describe(entry.id);
      return h('li', { class: entry.added ? '' : 'had' },
        thumb ?? h('span', { class: 'cover' }),
        h('span', { class: 'title' }, title),
        h('span', { class: 'muted' }, entry.added ? detail : 'Already on your shelf'));
    }));
    const added = run.filter((e) => e.added).length;
    const claimed = run.filter((e) => e.claimed).length;
    tally.textContent = run.length
      ? [`${added} added this time`, claimed ? `${claimed} marked as yours` : ''].filter(Boolean).join(', ')
      : '';
    if (run.length) {
      const [first] = run;
      say(`${first.added ? 'Added' : first.claimed ? 'Marked as yours:' : 'Already on your shelf:'} ${describe(first.id).title}`);
    }
  }

  function show(answer) {
    say('');
    const button = answer.action && h('button', { type: 'button', class: 'primary', onclick: async () => {
      button.disabled = true;
      await answer.run();
      button.textContent = 'Done. It is on your shelf';
    } }, answer.action);
    verdict.dataset.kind = answer.kind;
    verdict.replaceChildren(...[
      h('p', { class: 'answer' }, answer.heading),
      h('div', { class: 'found' }, answer.thumb ?? h('span', { class: 'cover' }),
        h('div', {}, h('p', { class: 'title' }, answer.title), h('p', { class: 'muted' }, answer.detail))),
      button,
    ].filter(Boolean));
    verdict.hidden = false;
  }

  function ask(isbn) {
    const mine = ++asked;
    const answer = check(isbn);
    show(answer);
    const kind = answer.kind === 'no' ? 'added' : 'duplicate';
    flash(kind);
    feedback(kind);
    answer.later?.then((better) => {
      if (mine !== asked || !checking) return;
      show(better);
      if (better.kind !== answer.kind) feedback('duplicate');
    });
  }

  // One at a time, in the order scanned. Looking details up happens elsewhere, so
  // the next book never waits on the network.
  function accept(isbn) {
    recent.set(isbn, Date.now());
    if (checking) return ask(isbn);
    queue = queue.then(async () => {
      const result = await add(isbn);
      run = [result, ...run.filter((e) => e.id !== result.id || e.added)];
      const kind = result.added || result.claimed ? 'added' : 'duplicate';
      flash(kind);
      feedback(kind);
      refresh();
    }).catch(() => reject('That book could not be saved. Scan it again.'));
  }

  // Poor frames can misread a digit, so the camera must see a number twice.
  function consider(codes) {
    if (manual.value) return; // someone is typing: do not interrupt
    for (const code of codes) {
      if (Date.now() - (recent.get(code) ?? 0) < SAME_IN_VIEW) {
        recent.set(code, Date.now());
        continue;
      }
      const again = seen.code === code && Date.now() - seen.at < 2000;
      seen = { code, count: again ? seen.count + 1 : 1, at: Date.now() };
      if (seen.count !== 2) continue;
      if (isIsbn13(code)) accept(code);
      else {
        recent.set(code, Date.now());
        reject('That barcode is not an ISBN. Use the one starting 978 or 979.');
      }
    }
  }

  function stopCamera() {
    session++;
    clearTimeout(timer);
    stream?.getTracks().forEach((t) => t.stop());
    stream = null;
    video.srcObject = null;
    torch.hidden = true;
    viewport.hidden = true;
  }

  function labels() {
    cameraButton.textContent = cameraOn ? 'Stop camera' : 'Use camera';
    soundButton.textContent = muted() ? 'Sound off' : 'Sound on';
    soundButton.setAttribute('aria-pressed', String(!muted()));
  }

  async function startCamera() {
    stopCamera();
    cameraOn = true;
    labels();
    recent.clear(); // restarting the camera means "read this again"
    seen = { code: '', count: 0, at: 0 };
    const mine = session;
    viewport.hidden = false;
    if (!run.length) say('Point the camera at the barcode on the back cover.');
    try {
      const media = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
      });
      if (mine !== session) return media.getTracks().forEach((t) => t.stop());
      stream = media;
    } catch (error) {
      cameraOn = false;
      labels();
      viewport.hidden = true;
      return say(cameraProblem(error));
    }
    video.srcObject = stream;
    await video.play().catch(() => {});
    const track = stream.getVideoTracks()[0];
    if (track.getCapabilities?.().torch) {
      let on = false;
      torch.hidden = false;
      torch.onclick = () => track.applyConstraints({ advanced: [{ torch: (on = !on) }] });
    }
    const read = await createReader();
    const tick = async () => {
      if (mine !== session) return;
      try {
        if (video.readyState >= 2) consider(await read(video));
      } catch { /* a dropped frame */ }
      timer = setTimeout(tick, 90);
    };
    tick();
  }

  // Keep the screen awake while scanning, or the next scan goes nowhere.
  async function stayAwake() {
    try {
      lock = await navigator.wakeLock?.request('screen');
    } catch { /* not allowed right now */ }
  }

  function open({ camera, mode = 'add' }) {
    if (!sheet.open) {
      checking = mode === 'check';
      asked++;
      heading.textContent = checking ? 'Do I own this?' : 'Add books';
      submit.textContent = checking ? 'Check' : 'Add';
      sheet.setAttribute('aria-label', heading.textContent);
      verdict.hidden = true;
      verdict.replaceChildren();
      run = [];
      recent.clear();
      for (const other of document.querySelectorAll('dialog[open]')) other.close(); // saves what was being edited
      sheet.showModal();
      sheet.dataset.flash = '';
      say(camera ? '' : 'Ready for your scanner. Just scan.');
      tally.textContent = '';
      log.replaceChildren();
      viewport.hidden = true;
      cameraOn = false;
      labels();
      stayAwake();
    }
    if (camera) startCamera();
  }

  cameraButton.addEventListener('click', () => {
    unlockSound();
    if (!cameraOn) return startCamera();
    cameraOn = false;
    stopCamera();
    labels();
  });
  soundButton.addEventListener('click', () => {
    unlockSound();
    setMuted(!muted());
    labels();
  });

  photo.addEventListener('change', async () => {
    const file = photo.files[0];
    photo.value = '';
    if (!file) return;
    say('Reading the photo…');
    try {
      const image = await createImageBitmap(file);
      const code = (await (await createReader())(image)).find(isIsbn13);
      if (code) accept(code);
      else reject('No ISBN barcode found in that photo. Try closer and flatter.');
    } catch {
      reject('That photo could not be read.');
    }
  });

  sheet.addEventListener('close', () => {
    cameraOn = false;
    stopCamera();
    lock?.release().catch(() => {});
    lock = null;
  });
  // Release the camera when the app goes to the background, and take it back.
  document.addEventListener('visibilitychange', () => {
    if (!sheet.open) return;
    if (document.visibilityState === 'hidden') return stopCamera();
    stayAwake();
    if (cameraOn) startCamera();
  });

  return {
    openWithCamera(mode) {
      unlockSound();
      open({ camera: true, mode });
    },
    /** A code typed by a hardware scanner, from anywhere in the app. */
    hardware(text) {
      unlockSound();
      open({ camera: false });
      const isbn = fromScanner(text);
      if (!isbn) return reject('That barcode is not an ISBN. Use the one starting 978 or 979.');
      if (Date.now() - (recent.get(isbn) ?? 0) < DOUBLE_TRIGGER) return;
      accept(isbn);
    },
    refresh,
  };
}
