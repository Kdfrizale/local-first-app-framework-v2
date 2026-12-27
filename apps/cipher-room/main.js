// Starts the app. Progress is saved in localStorage; sync.config.js syncs it.
import { mountApp } from './view.js';
import quad from './data/quad.js';
import words from './data/words.js';

const KEY = 'cipher-room';
let data = {};
try {
  data = JSON.parse(localStorage.getItem(KEY)) ?? {};
} catch { /* storage may be blocked: start empty */ }
const subscribers = new Set();
const table = (c) => (data[c] ??= {});
function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(data));
  } catch { /* as above */ }
  for (const f of subscribers) f({ source: 'local' });
}
const store = {
  all: (c) => Object.values(table(c)).filter((r) => !r._deleted),
  get: (c, id) => (table(c)[id]?._deleted ? undefined : table(c)[id]),
  has: (c, id) => !!table(c)[id],
  async insert(c, values) {
    const id = values.id ?? Math.random().toString(36).slice(2);
    table(c)[id] = { ...values, id };
    save();
  },
  async update(c, id, values) {
    table(c)[id] = { ...table(c)[id], ...values, _deleted: false };
    save();
  },
  async remove(c, id) {
    table(c)[id]._deleted = true;
    save();
  },
  async restore(c, id) {
    table(c)[id]._deleted = false;
    save();
  },
  subscribe(f) {
    subscribers.add(f);
    return () => subscribers.delete(f);
  },
};

mountApp({ store, quad: Uint8Array.from(atob(quad), (c) => c.charCodeAt(0)), words });
