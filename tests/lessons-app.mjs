// Boots the built Lessons app in Node (jsdom + an in-memory IndexedDB + the fake
// GitHub), so whole screens can be tested by `npm test`, with no browser. Layout,
// touch and the service worker are left to tests/lessons.e2e.mjs.
import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { JSDOM } from 'jsdom';
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';

const root = fileURLToPath(new URL('..', import.meta.url));
let dist;
function built() {
  if (dist) return dist;
  dist = mkdtempSync(join(tmpdir(), 'lessons-dist-'));
  execFileSync(process.execPath, [join(root, 'scripts/build.mjs'), dist], { stdio: 'ignore' });
  return dist;
}

const realTimeout = globalThis.setTimeout;
const realInterval = globalThis.setInterval;
const RealChannel = globalThis.BroadcastChannel;
// A browser rounds a fractional timeout down; Node throws.
const realAbort = AbortSignal.timeout.bind(AbortSignal);
AbortSignal.timeout = (ms) => realAbort(Math.floor(ms));
export const sleep = (ms) => new Promise((resolve) => realTimeout(resolve, ms));

export async function until(check, what = 'condition', ms = 8000) {
  const end = Date.now() + ms;
  for (;;) {
    const value = check();
    if (value) return value;
    if (Date.now() > end) throw new Error(`Timed out: ${what}`);
    await sleep(10);
  }
}

/** The device's storage: pass the same one to a second boot to restart the app. */
export const storage = () => ({ idb: new IDBFactory(), local: {} });

/**
 * Start the app. `github` is a fakeGitHub(); `device` is storage(); `hash` the
 * address it opens on. Only one app runs at a time: close() before the next.
 */
export async function boot({ github, device = storage(), hash = '' } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'lessons-app-'));
  cpSync(join(built(), 'lessons'), dir, { recursive: true }); // a fresh copy is a fresh set of modules
  writeFileSync(join(dir, 'package.json'), '{"type":"module"}');
  const html = readFileSync(join(dir, 'index.html'), 'utf8').replace(/<script[^>]*><\/script>/g, '');
  const dom = new JSDOM(html, { url: `https://app.test/lessons/${hash}`, pretendToBeVisual: true });
  const window = dom.window;
  const net = { offline: false };
  const problems = [];
  const clipboard = [];
  const timers = [];
  const channels = [];
  let scrollY = 0;

  Object.assign(window.HTMLDialogElement.prototype, {
    showModal() { this.open = true; },
    close() { if (!this.open) return; this.open = false; this.dispatchEvent(new window.Event('close')); },
  });
  window.Element.prototype.scrollIntoView = () => {};
  window.addEventListener('error', (e) => problems.push(e.message));

  const navigator = window.navigator;
  Object.defineProperty(navigator, 'onLine', { get: () => !net.offline, configurable: true });
  Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (text) => { clipboard.push(text); } }, configurable: true });
  Object.defineProperty(navigator, 'locks', { value: { request: async (_, work) => work() }, configurable: true });

  const globals = {
    window, navigator,
    document: window.document, location: window.location, history: window.history,
    localStorage: window.localStorage, DOMParser: window.DOMParser,
    HTMLElement: window.HTMLElement, Node: window.Node, File: window.File,
    CSS: { escape: (s) => String(s).replace(/["\\\]]/g, '\\$&') },
    indexedDB: device.idb, IDBKeyRange,
    addEventListener: window.addEventListener.bind(window),
    removeEventListener: window.removeEventListener.bind(window),
    dispatchEvent: window.dispatchEvent.bind(window),
    matchMedia: () => ({ matches: false, addEventListener() {} }),
    scrollTo: (x, y) => { scrollY = y ?? x?.top ?? 0; },
    innerHeight: 900, innerWidth: 412,
    fetch: async (input, init = {}) => {
      const url = String(input);
      if (url.startsWith('https://api.github.com/')) {
        if (net.offline || !github) throw new TypeError('Failed to fetch');
        const headers = Object.fromEntries(Object.entries(init.headers ?? {}).map(([k, v]) => [k.toLowerCase(), v]));
        const res = github.handle(init.method ?? 'GET', url, headers, init.body);
        return new Response(res.status === 304 || res.status === 204 ? null : res.body, { status: res.status, headers: res.headers });
      }
      return new Response(readFileSync(join(dir, url.replace(/^\.\//, ''))));
    },
    setTimeout: (...args) => { const id = realTimeout(...args); timers.push(id); return id; },
    setInterval: (...args) => { const id = realInterval(...args); timers.push(id); return id; },
    BroadcastChannel: class extends RealChannel { constructor(name) { super(name); channels.push(this); } },
  };
  for (const [name, value] of Object.entries(globals)) Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  Object.defineProperty(globalThis, 'scrollY', { get: () => scrollY, configurable: true });
  for (const [key, value] of Object.entries(device.local)) window.localStorage.setItem(key, value);

  await import(pathToFileURL(join(dir, 'app.js')).href);

  const $ = (sel) => window.document.querySelector(sel);
  const $$ = (sel) => [...window.document.querySelectorAll(sel)];
  const app = {
    window, device, github, net, problems, clipboard, $, $$,
    /** The first element matching `sel` whose text contains (or matches) `text`. */
    byText: (sel, text) => $$(sel).find((n) => (text instanceof RegExp ? text.test(n.textContent) : n.textContent.includes(text))),
    view: () => $('#view').textContent,
    /** What the More sheet says about your flags and notes, opened and closed again. */
    flagsLine() {
      $('#more').click();
      const text = app.byText('dialog.menusheet a.row', 'Flags and notes').querySelector('small').textContent;
      $('dialog.menusheet').close();
      return text;
    },
    toast: () => $('.toast:not([hidden])')?.textContent ?? '',
    tick: (ms = 40) => sleep(ms),
    async go(next) { window.location.hash = next; await sleep(40); },
    async click(target, text) {
      const node = typeof target === 'string' ? (text === undefined ? $(target) : app.byText(target, text)) : target;
      if (!node) throw new Error(`Nothing to click: ${target} ${text ?? ''}\n${app.view().slice(0, 600)}`);
      node.click();
      await sleep(40);
      return node;
    },
    async type(node, value) {
      node.value = value;
      node.dispatchEvent(new window.Event('input', { bubbles: true }));
      await sleep(40);
    },
    async connect(repo = 'me/data', token = 'good-token') {
      await app.click('#sync');
      $('input[name=repo]').value = repo;
      $('input[name=token]').value = token;
      $('dialog[aria-label=Sync] form').requestSubmit();
      await until(() => /Synced|Saved/.test($('#sync').textContent), 'connected and synced');
      await app.click('dialog[aria-label=Sync] header button');
    },
    /** Stand in for the script inside the lesson frame on screen. */
    frame() {
      const frame = $('iframe.reader');
      const got = [];
      frame.contentWindow.postMessage = (message) => got.push(structuredClone(message));
      const say = async (data) => {
        window.dispatchEvent(new window.MessageEvent('message', { data, source: frame.contentWindow }));
        await sleep(60);
      };
      return { node: frame, got, say, marks: () => got.filter((m) => m.marks).at(-1)?.marks };
    },
    /** Everything in one collection, read straight from the device's database. */
    async records(collection) {
      const db = await new Promise((resolve, reject) => {
        const req = device.idb.open('lf-lessons');
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
      const rows = await new Promise((resolve) => {
        const req = db.transaction('records').objectStore('records').getAll();
        req.onsuccess = () => resolve(req.result);
      });
      db.close();
      return rows.filter((r) => r.c === collection && !r.f._deleted?.[0])
        .map((r) => ({ id: r.id, ...Object.fromEntries(Object.entries(r.f).map(([k, cell]) => [k, cell[0]])) }));
    },
    close() {
      for (const key of Object.keys(window.localStorage)) device.local[key] = window.localStorage.getItem(key);
      timers.forEach((id) => { clearTimeout(id); clearInterval(id); });
      channels.forEach((c) => c.close());
      window.close();
    },
  };
  return app;
}
