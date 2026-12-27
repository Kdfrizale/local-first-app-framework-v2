// Starts the app. Progress is saved in localStorage; sync.config.js syncs it.
import { mountApp } from './view.js';

const KEY = 'sort-yard';
let data = {};
try {
  data = JSON.parse(localStorage.getItem(KEY)) ?? {};
} catch { /* storage may be blocked: start empty */ }
const table = (c) => (data[c] ??= {});
function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(data));
  } catch { /* as above */ }
}
mountApp({
  store: {
    get: (c, id) => table(c)[id],
    has: (c, id) => !!table(c)[id],
    async insert(c, values) {
      table(c)[values.id] = { ...values };
      save();
    },
    async update(c, id, values) {
      table(c)[id] = { ...table(c)[id], ...values };
      save();
    },
    subscribe: () => () => {},
  },
});
