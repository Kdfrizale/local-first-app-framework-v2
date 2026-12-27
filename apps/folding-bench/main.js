// Starts the app. Progress is saved in localStorage; sync.config.js syncs it.
import { mountApp } from './view.js';
import { toast } from './lib/ui.js';

const KEY = 'folding-bench';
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
    table(c)[values.id] = { ...values };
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
  subscribe(f) {
    subscribers.add(f);
    return () => subscribers.delete(f);
  },
};

// A try-out page may not start downloads, so the pattern is copied instead.
async function copy(svg) {
  try {
    await navigator.clipboard.writeText(svg);
    toast('Copied as SVG text. The installed app saves a file instead.');
  } catch {
    toast('This page may not copy. The installed app saves a file.');
  }
}

mountApp({ root: document.querySelector('#main'), store, save: copy });
