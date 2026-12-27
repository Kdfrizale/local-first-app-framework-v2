// Adds the sync button and settings sheet to an app that saves to localStorage.
// The app's sync.config.js says which saves are yours; see device/bridge.js.
import app from './app.js'; // written by scripts/build.mjs: { id, name }
import config from '../sync.config.js';
import { openStore } from './lib/store.js';
import { createSyncEngine } from './lib/sync.js';
import { createScheduler } from './lib/scheduler.js';
import { mountSyncUI } from './lib/sync-ui.js';
import { h } from './lib/ui.js';
import { applyPull, collectionsFor, readLocal, readRemote, reconcile, writeStore } from './bridge.js';

const capture = window.lfCapture;
const { saves } = config;
const store = await openStore({
  id: app.id, name: app.name, schemaVersion: 1, migrations: {},
  collections: collectionsFor(saves), timing: config.timing ?? {},
});
const engine = createSyncEngine(store);
const scheduler = createScheduler(store, engine);

// The button lives in its own shadow root, so app and sync styles cannot collide.
const host = h('lf-sync', { id: 'lf-sync' });
const root = host.attachShadow({ mode: 'open' });
const pill = h('button', { type: 'button', class: 'pill', title: 'Sync' });
const toast = h('div', { class: 'toast', hidden: true, role: 'status' },
  h('span', {}, 'Newer progress from your other device.'),
  h('button', { type: 'button', onclick: () => run({ apply: true }) }, 'Load it'));
root.append(h('link', { rel: 'stylesheet', href: new URL('./device.css', import.meta.url).href }), pill, toast);
// Typing a token must not steer the game underneath.
for (const type of ['keydown', 'keyup', 'keypress']) host.addEventListener(type, (e) => e.stopPropagation());
// config.slot is where the button belongs: usually the app's home header. It
// follows that element if the app redraws it, and stays out of the way on
// screens without it.
function place() {
  const at = document.querySelector(config.slot);
  if (at && host.parentNode !== at) at[config.at === 'start' ? 'prepend' : 'append'](host);
}
if (config.slot) {
  place();
  new MutationObserver(place).observe(document.body, { childList: true, subtree: true });
} else {
  host.className = 'floating';
  document.body.append(host);
}
mountSyncUI({ store, engine, scheduler, pill, root, backup: false });
const sheet = root.querySelector('dialog');

const storageNow = { get: (k) => localStorage.getItem(k), keys: () => Object.keys(localStorage) };
const storageBefore = { get: (k) => capture.before[k] ?? null, keys: () => Object.keys(capture.before) };

let waiting = false;
let queue = Promise.resolve();
const run = (options) => (queue = queue.then(() => merge(options)).catch((e) => console.warn('sync', e)));

/** One merge between the app's saves and the synced copy. */
async function merge({ apply = false, synced = false } = {}) {
  const settings = await store.getMeta('settings');
  if (!settings || capture.frozen) return;
  const kept = await store.getMeta('bridge');
  const known = kept?.repo === settings.repo;
  // The first time with a repository, wait until it has been read, so that what
  // is already there is not overwritten by this device.
  if (!known && !synced) return;
  const storage = capture.touched ? storageNow : storageBefore;
  const local = readLocal(saves, storage);
  const base = new Map(known ? kept.cells : []);
  const { push, pull, next } = reconcile(saves, { local, remote: readRemote(saves, store), base });
  if (push.size) await writeStore(store, push);
  // Send what was here before connecting straight away, not after the idle wait.
  if (push.size && !known) scheduler.now();

  // Load it straight away when they have just connected, or have not started
  // using the app yet; otherwise ask, so play is not interrupted.
  const load = pull.size > 0 && (apply || !known || (!capture.touched && !recentlyReloaded()));
  toast.hidden = !pull.size || load;
  if (load && sheet.open && !waiting) {
    // Let the sheet finish first: loading restarts the page.
    waiting = true;
    sheet.addEventListener('close', () => { waiting = false; run({ apply: true }); }, { once: true });
  }
  const now = load && !sheet.open ? applyPull(saves, storage, pull) : null;
  if (now) {
    for (const [addr, value] of pull) next.set(addr, value);
    // About to replace something this device never synced: keep a copy.
    if ([...pull.keys()].some((a) => !base.has(a) && local.cells.has(a))) keepOld(storage, now);
  }
  await store.setMeta('bridge', { repo: settings.repo, cells: [...next] });
  if (now) {
    capture.replace(now);
    sessionStorage.setItem(`lf-reloaded-${app.id}`, String(Date.now()));
    location.reload();
  }
}

const recentlyReloaded = () => Date.now() - Number(sessionStorage.getItem(`lf-reloaded-${app.id}`)) < 10_000;

/** What this device had before sync replaced it. */
function keepOld(storage, now) {
  for (const [key, value] of Object.entries(now)) {
    const old = storage.get(key);
    const spare = `before-sync:${app.id}:${key}`;
    if (old && old !== value && !localStorage.getItem(spare)) localStorage.setItem(spare, old);
  }
}

let timer;
const watched = (key) => saves.some((s) => (s.prefix ? key.startsWith(s.prefix) : s.key === key));
capture.onwrite = (key) => {
  if (!watched(key)) return;
  clearTimeout(timer);
  timer = setTimeout(run, 400);
};
document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && run());

window.deviceSync = {
  open: () => { if (!host.isConnected) document.body.append(host); pill.click(); },
  now: () => run().then(() => scheduler.now()),
  connected: async () => !!(await store.getMeta('settings')),
};

scheduler.start();
let seen = 0;
scheduler.subscribe(({ state, lastSync }) => {
  if (state !== 'synced' || lastSync === seen) return;
  seen = lastSync;
  run({ synced: true });
});
run();
