// Starts the app. Progress is saved in localStorage; sync.config.js syncs it.
import { mountApp } from './view.js';

const KEY = 'cooking-lab';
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
    const id = values.id ?? crypto.randomUUID();
    table(c)[id] = { ...values, id };
    save();
  },
  async update(c, id, values) {
    table(c)[id] = { ...table(c)[id], ...values };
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
  openText(c, id, field) {
    let value = table(c)[id]?.[field] ?? '';
    return {
      get value() { return value; },
      edit(next) { value = next; },
      pull: () => null,
      async save() {
        if (table(c)[id] && table(c)[id][field] !== value) await store.update(c, id, { [field]: value });
      },
    };
  },
  subscribe(f) {
    subscribers.add(f);
    return () => subscribers.delete(f);
  },
};

mountApp({ store });
