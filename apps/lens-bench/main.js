// Starts the app. Progress is saved in localStorage; sync.config.js syncs it.
import { mountApp } from './view.js';

const KEY = 'lens-bench';
let data = {};
try {
  data = JSON.parse(localStorage.getItem(KEY)) ?? {};
} catch { /* storage may be blocked: start empty */ }
const subscribers = new Set();
const table = (c) => (data[c] ??= {});
const copy = (v) => JSON.parse(JSON.stringify(v));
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
    const id = values.id ?? crypto.randomUUID();
    table(c)[id] = { ...copy(values), id };
    save();
  },
  async update(c, id, values) {
    table(c)[id] = { ...table(c)[id], ...copy(values) };
    save();
  },
  async remove(c, id) {
    table(c)[id]._deleted = true;
    save();
  },
  async restore(c, id) {
    delete table(c)[id]._deleted;
    save();
  },
  subscribe(f) {
    subscribers.add(f);
    return () => subscribers.delete(f);
  },
};

mountApp({ store });
