// Only in the installable version: offline cache, install prompt and optional sync.
import config from './app.config.js';
import { openStore } from './lib/store.js';
import { createSyncEngine } from './lib/sync.js';
import { createScheduler } from './lib/scheduler.js';
import { mountSyncUI } from './lib/sync-ui.js';
import { h, toast } from './lib/ui.js';
import { registerServiceWorker, keepStorage, isInstalled, isIOS } from './lib/pwa.js';
import { createBridge } from './bridge.js';

const pill = h('button', { type: 'button', id: 'sync' });
const offline = h('p', { class: 'muted', role: 'status' }, 'Saving the game for offline play…');
const install = h('p', { class: 'muted' }, !isInstalled() && isIOS() ? 'On iPhone or iPad: Share, then Add to Home Screen. Do that before you turn on sync.' : '');
const card = h('div', { class: 'card col' },
  h('h3', {}, 'Offline and sync'), offline, install, pill,
  h('p', { class: 'muted' }, 'Sync is optional. Tile photos, and any game with secret roles or goals, stay on this device.'));

registerServiceWorker((apply) => toast('A new version is ready', 'Update', apply, true));
navigator.serviceWorker?.ready.then(() => { offline.textContent = 'Ready to play offline.'; });

const store = await openStore(config);
const engine = createSyncEngine(store);
const scheduler = createScheduler(store, engine);
mountSyncUI({ store, engine, scheduler, pill });
const bridge = createBridge(store, window.Keeper, localStorage);
await bridge.start();

window.LF = {
  mirror: bridge.mirror,
  mount: (slot) => slot.append(card),
};
store.subscribe(({ source }) => source !== 'local' && bridge.pull());
window.Keeper.redraw();
keepStorage();
scheduler.start();
