// Wiring: the store and sync from the framework, the interface from view.js.
import config from './app.config.js';
import { openStore } from './lib/store.js';
import { createSyncEngine } from './lib/sync.js';
import { createScheduler } from './lib/scheduler.js';
import { mountSyncUI } from './lib/sync-ui.js';
import { toast } from './lib/ui.js';
import { registerServiceWorker, keepStorage } from './lib/pwa.js';
import { mountApp } from './view.js';

const store = await openStore(config);
const engine = createSyncEngine(store);
const scheduler = createScheduler(store, engine);
mountSyncUI({ store, engine, scheduler, pill: document.querySelector('#sync') });
mountApp({ store, keepStorage });
registerServiceWorker((apply) => toast('A new version is ready', 'Update', apply, true));
scheduler.start();
