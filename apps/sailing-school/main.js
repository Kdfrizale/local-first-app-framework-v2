// Starts the app. Progress is saved in localStorage; sync.config.js syncs it.
import { mountApp } from './view.js';

const KEY = 'sailing-school';
let data = { results: {}, courses: {} };
try { Object.assign(data, JSON.parse(localStorage.getItem(KEY) ?? '{}')); } catch { /* start fresh */ }
const listeners = new Set();
const changed = () => {
  try { localStorage.setItem(KEY, JSON.stringify(data)); } catch { /* not kept */ }
  listeners.forEach((fn) => fn({ source: 'local' }));
};
const patch = (c, id, values) => { data[c][id] = { ...data[c][id], ...values, id }; changed(); };
const store = {
  all: (c) => Object.values(data[c]).filter((r) => !r._deleted),
  get: (c, id) => (data[c][id]?._deleted ? undefined : data[c][id]),
  insert: async (c, values) => patch(c, values.id, values),
  remove: async (c, id) => patch(c, id, { _deleted: true }),
  restore: async (c, id) => patch(c, id, { _deleted: false }),
  subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
};
mountApp({ store });
