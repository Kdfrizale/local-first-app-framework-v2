// Used only where the browser refuses IndexedDB (some embedded previews): the
// same calls as framework/lib/store.js, kept in memory until the page closes.

export function memoryStore(config) {
  const data = new Map();
  const meta = new Map();
  const listeners = new Set();
  const coll = (c) => data.get(c) ?? data.set(c, new Map()).get(c);
  const emit = () => listeners.forEach((fn) => fn({ source: 'local' }));
  const write = (c, id, values) => coll(c).set(id, { ...coll(c).get(id), ...values, id });
  const get = (c, id) => {
    const row = coll(c).get(id);
    return row && !row._deleted ? row : undefined;
  };
  return {
    config,
    temporary: true,
    all: (c) => [...coll(c).values()].filter((r) => !r._deleted),
    everything: (c) => [...coll(c).values()], // lets a preview keep a copy
    get,
    has: (c, id) => coll(c).has(id),
    async insert(c, values) { const id = values.id ?? crypto.randomUUID(); write(c, id, values); emit(); return id; },
    async update(c, id, values) { if (coll(c).has(id)) { write(c, id, values); emit(); } },
    async writeMany(c, list, { create } = {}) {
      for (const { id, values } of list) if (create || coll(c).has(id)) write(c, id, values);
      if (list.length) emit();
      return list.length;
    },
    async remove(c, id) { write(c, id, { _deleted: true }); emit(); },
    async restore(c, id) { write(c, id, { _deleted: false }); emit(); },
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    getMeta: async (k) => meta.get(k),
    setMeta: async (k, v) => meta.set(k, v),
  };
}
