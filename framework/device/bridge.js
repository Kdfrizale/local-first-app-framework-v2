// Syncs an app that keeps its progress in localStorage, without changing how the
// app saves. localStorage stays the app's own copy; the framework store holds the
// synced copy, one "cell" per field, so two devices only overwrite each other
// where both changed the same thing. A "base" remembers what both sides last
// agreed on, which is how a change here is told apart from a change there.
//
// Pure functions only (no DOM): see tests/device.test.mjs.

export const stable = (v) => JSON.stringify(v, (_, x) =>
  x && typeof x === 'object' && !Array.isArray(x)
    ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1)))
    : x);

const isObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const SUB = '\n'; // separates a field from its sub-key in a 'fields' save

const address = (collection, id, field) => JSON.stringify([collection, id, field]);
const parse = (raw) => {
  try {
    const v = JSON.parse(raw);
    return isObject(v) ? v : undefined;
  } catch {
    return undefined;
  }
};

/** The collections a config needs in the framework store. */
export function collectionsFor(saves) {
  const out = { save: { shards: 8 } };
  for (const s of saves) if (s.record) out[s.record[0]] ??= { shards: 1 };
  return out;
}

const storageKeys = (save, storage) =>
  save.prefix ? storage.keys().filter((k) => k.startsWith(save.prefix)) : [save.key];

/** Which save an address belongs to, and the localStorage key it lives in. */
function locate(saves, addr) {
  const [collection, id, field] = JSON.parse(addr);
  for (const save of saves) {
    if (save.record) {
      const [c, i, f] = save.record;
      if (c === collection && i === id && f === field) return { save, key: save.key };
    } else if (collection === 'save' && (id === save.name || id.startsWith(`${save.name}/`))) {
      const rest = id.slice(save.name.length + 1);
      return { save, key: save.prefix ? rest : save.key, rest, field };
    }
  }
  return null;
}

/** The stored value that means "not there". */
const gone = (save) => (save.kind === 'whole' || save.kind === 'each' ? 'null' : '[]');

/** The cells one parsed save holds: [address, stored value]. */
function cellsOf(save, key, data) {
  const out = [];
  const put = (id, field, value, collection = 'save') => out.push([address(collection, id, field), stable(value)]);
  if (save.kind === 'whole' || save.kind === 'each') {
    if (save.record) put(save.record[1], save.record[2], data, save.record[0]);
    else put(save.prefix ? `${save.name}/${key}` : save.name, 'value', data);
  } else if (save.kind === 'tables') {
    for (const [table, records] of Object.entries(data)) {
      if (save.ignore?.includes(table) || !isObject(records)) continue;
      for (const [id, record] of Object.entries(records)) {
        if (!isObject(record) || save.skip?.(table, id, record)) continue;
        for (const [field, v] of Object.entries(record)) put(`${save.name}/${table}/${id}`, `=${field}`, [v]);
      }
    }
  } else {
    const at = save.at ? data[save.at] ?? {} : data;
    for (const [field, v] of Object.entries(at)) {
      if (save.ignore?.includes(field)) continue;
      if (!isObject(v)) {
        put(save.name, `=${field}`, [v]);
        continue;
      }
      put(save.name, `=${field}`, { object: 1 });
      for (const [sub, w] of Object.entries(v)) put(save.name, `=${field}${SUB}${sub}`, [w]);
    }
  }
  return out;
}

/**
 * Reads localStorage (through `storage`: { get(key), keys() }) into cells.
 * `readable` are the keys that exist and parse; anything else is left alone.
 */
export function readLocal(saves, storage) {
  const cells = new Map();
  const readable = new Set();
  const broken = new Set();
  for (const save of saves) {
    for (const key of storageKeys(save, storage)) {
      const raw = storage.get(key);
      if (raw === null || raw === undefined) continue;
      const data = parse(raw);
      if (!data) {
        broken.add(`${save.name} ${key}`);
        continue;
      }
      readable.add(`${save.name} ${key}`);
      for (const [addr, value] of cellsOf(save, key, data)) cells.set(addr, value);
    }
  }
  return { cells, readable, broken };
}

/** The framework store's records as cells. */
export function readRemote(saves, store) {
  const cells = new Map();
  for (const collection of Object.keys(collectionsFor(saves))) {
    for (const record of store.all(collection)) {
      for (const [field, value] of Object.entries(record)) {
        if (field === 'id') continue;
        const addr = address(collection, record.id, field);
        if (locate(saves, addr)) cells.set(addr, stable(value));
      }
    }
  }
  return cells;
}

/**
 * Three-way merge. Returns what to push to the store, what to pull into
 * localStorage, and the base to remember (a pulled cell joins the base only once
 * it has been applied).
 */
export function reconcile(saves, { local, remote, base }) {
  const push = new Map();
  const pull = new Map();
  const next = new Map(base);
  for (const addr of new Set([...local.cells.keys(), ...remote.keys(), ...base.keys()])) {
    const found = locate(saves, addr);
    if (!found) continue;
    const slot = `${found.save.name} ${found.key}`;
    if (local.broken.has(slot)) continue;
    const none = gone(found.save);
    const here = local.cells.get(addr) ?? none;
    const there = remote.get(addr);
    // A save that is missing altogether (never made, or wiped) is refilled from
    // the synced copy. It is never treated as "delete everything".
    const was = local.readable.has(slot) ? base.get(addr) : undefined;
    if (was === undefined ? there === undefined : here !== was) {
      if (was === undefined && here === none) continue;
      push.set(addr, here);
      next.set(addr, here);
    } else if (there !== undefined) {
      if (there !== here) pull.set(addr, there);
      else next.set(addr, there);
    }
  }
  return { push, pull, next };
}

/** Writes pushed cells into the framework store. */
export async function writeStore(store, push) {
  const byCollection = new Map();
  for (const [addr, value] of push) {
    const [collection, id, field] = JSON.parse(addr);
    if (!byCollection.has(collection)) byCollection.set(collection, new Map());
    const records = byCollection.get(collection);
    if (!records.has(id)) records.set(id, {});
    records.get(id)[field] = JSON.parse(value);
  }
  for (const [collection, records] of byCollection) {
    await store.writeMany(collection, [...records].map(([id, values]) => ({ id, values })), { create: true });
  }
}

/**
 * Applies pulled cells on top of the current saves. Returns { key: new raw text }.
 */
export function applyPull(saves, storage, pull) {
  const open = new Map(); // key -> parsed save
  const load = (save, key) => {
    if (!open.has(key)) open.set(key, parse(storage.get(key) ?? '') ?? structuredClone(save.shape ?? {}));
    return open.get(key);
  };
  const out = {};
  const emptied = [];
  // Containers before their contents.
  for (const [addr, value] of [...pull].sort(([a], [b]) => a.length - b.length)) {
    const { save, key, rest, field } = locate(saves, addr);
    const v = JSON.parse(value);
    if (save.kind === 'whole' || save.kind === 'each') {
      if (v !== null) out[key] = JSON.stringify(v);
      continue;
    }
    const data = load(save, key);
    let target;
    let name = field.slice(1);
    if (save.kind === 'tables') {
      const [table, ...id] = rest.split('/');
      data[table] ??= {};
      target = data[table][id.join('/')] ??= {};
      emptied.push([data[table], id.join('/')]);
    } else {
      target = save.at ? (data[save.at] ??= {}) : data;
      const cut = name.indexOf(SUB);
      if (cut >= 0) {
        const parent = name.slice(0, cut);
        name = name.slice(cut + 1);
        if (!isObject(target[parent])) {
          if (!v.length) continue;
          target[parent] = {};
        }
        target = target[parent];
      }
    }
    if (!Array.isArray(v)) {
      if (!isObject(target[name])) target[name] = {};
    } else if (v.length) target[name] = v[0];
    else delete target[name];
  }
  // A record the other device deleted outright leaves no empty shell behind.
  for (const [table, id] of emptied) if (table[id] && !Object.keys(table[id]).length) delete table[id];
  for (const [key, data] of open) out[key] = JSON.stringify(data);
  return out;
}
