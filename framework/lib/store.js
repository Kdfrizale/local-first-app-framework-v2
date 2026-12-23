// The local database your app talks to. Everything is on the device; reads come
// from memory, writes are durable in IndexedDB before they resolve.
//
// Each write also marks its shard "dirty" in the SAME transaction (the
// transactional outbox pattern), so a crash can never lose the fact that
// something still needs syncing.

import { openDatabase, request, transaction } from './db.js';
import { tick, maxTs } from './clock.js';
import { mergeRecord, latestTs, shardOf, serializeShard } from './merge.js';
import {
  mergeCell, asText, alternatives, writeRegister, stableStringify, valueOf,
  docFrom, docText, textOfDoc, fromBase64, encodeDoc, spliceDoc, seedText, keyBetween, Y,
} from './crdt.js';

const randomId = (n) =>
  [...crypto.getRandomValues(new Uint8Array(n))].map((b) => (b % 36).toString(36)).join('');

export async function openStore(config) {
  const db = await openDatabase(`lf-${config.id}`);
  const channel = new BroadcastChannel(`lf-${config.id}`);
  const listeners = new Set();
  let cache = new Map();
  let views = new Map();

  const shardKey = (c, id) => `${c}/${shardOf(id, config.collections[c].shards)}`;
  const emit = (source) => listeners.forEach((fn) => fn({ source }));

  function remember(c, id, f) {
    if (!cache.has(c)) cache.set(c, new Map());
    cache.get(c).set(id, f);
    views.delete(c);
  }

  async function load() {
    const rows = await transaction(db, ['records'], 'readonly', (s) => request(s.records.getAll()));
    cache = new Map();
    views = new Map();
    for (const row of rows) remember(row.c, row.id, row.f);
  }

  async function markDirty(stores, shard) {
    const current = await request(stores.dirty.get(shard));
    await request(stores.dirty.put({ shard, gen: (current?.gen ?? 0) + 1 }));
  }

  const putRecord = (stores, c, id, f) =>
    request(stores.records.put({ c, id, shard: shardKey(c, id), f }));

  // Device identity and clock live in the database so all tabs share them.
  const device = await transaction(db, ['meta'], 'readwrite', async ({ meta }) => {
    let id = await request(meta.get('device'));
    if (!id) await request(meta.put((id = randomId(8)), 'device'));
    return id;
  });

  /** Change one record inside a single transaction. `change` returns the new fields, or null. */
  async function mutate(c, id, change, { create = false } = {}) {
    if (!config.collections[c]) throw new Error(`Unknown collection: ${c}`);
    const record = await transaction(db, ['records', 'dirty', 'meta'], 'readwrite', async (s) => {
      const row = await request(s.records.get([c, id]));
      if (!row && !create) return null;
      const old = row?.f ?? {};
      const last = maxTs((await request(s.meta.get('clock'))) ?? '', latestTs(old));
      const ts = tick(last, device);
      const changes = change(old, ts);
      if (!changes || !Object.keys(changes).length) return null;
      const next = { ...old, ...changes };
      await request(s.meta.put(ts, 'clock'));
      await putRecord(s, c, id, next);
      await markDirty(s, shardKey(c, id));
      return next;
    });
    if (record) {
      remember(c, id, record);
      emit('local');
      channel.postMessage('changed');
    }
    return id;
  }

  const typeOf = (c, field) => config.collections[c].types?.[field];

  /** The cells that change when `values` are written over record `old`. */
  function patch(c, old, ts, values) {
    const changes = {};
    for (const [field, raw] of Object.entries(values)) {
      if (raw === undefined) continue;
      // Values are stored as JSON, so normalise them the same way up front.
      const value = JSON.parse(JSON.stringify(raw));
      const cell = old[field];
      const type = typeOf(c, field);
      if (type === 'count') throw new Error(`Use store.increment for the counter "${field}".`);
      if (type === 'set') throw new Error(`Use store.addTo and store.removeFrom for the set "${field}".`);
      if (type === 'text') {
        if (cell && valueOf(cell) === value) continue;
        if (!cell) {
          // The same words written on two devices must not end up twice.
          changes[field] = [seedText(String(value ?? '')), ts, 'text'];
          continue;
        }
        const doc = docFrom(asText(cell)[0]);
        spliceDoc(doc, String(value ?? ''));
        changes[field] = [encodeDoc(doc), ts, 'text'];
      } else if (!cell || stableStringify(cell[0]) !== stableStringify(value) || alternatives(cell).length) {
        // Writing the shown value again is how a two-device conflict is settled.
        changes[field] = writeRegister(cell, value, ts);
      }
    }
    return changes;
  }

  const write = (c, id, values, options) => mutate(c, id, (old, ts) => patch(c, old, ts, values), options);

  /** A 'set' cell with `items` added (those not already there), or null. */
  function withItems(cell, items, ts) {
    const value = { ...(cell?.[0] ?? {}) };
    const have = new Set(Object.values(value).filter((v) => v !== null).map(stableStringify));
    let n = 0;
    for (const item of items) {
      const key = stableStringify(item);
      if (have.has(key)) continue;
      have.add(key);
      value[n ? `${ts}+${n}` : ts] = item;
      n++;
    }
    return n ? [value, ts, 'set'] : null;
  }

  /** A 'set' cell with `items` removed: only the additions this device has seen. */
  function withoutItems(cell, items, ts) {
    const value = { ...(cell?.[0] ?? {}) };
    const wanted = new Set(items.map(stableStringify));
    const tags = Object.keys(value).filter((t) => value[t] !== null && wanted.has(stableStringify(value[t])));
    for (const tag of tags) value[tag] = null;
    return tags.length ? [value, ts, 'set'] : null;
  }

  /**
   * Many records in one transaction: [{ id, values, add, remove }]. `values` sets
   * plain and text fields, `add` and `remove` change 'set' fields item by item. A
   * record that does not exist is made only with `create`. Returns how many changed.
   * Use it for anything done to more than a handful: one write to disk, one redraw.
   */
  async function writeMany(c, list, { create = false } = {}) {
    if (!config.collections[c]) throw new Error(`Unknown collection: ${c}`);
    if (!list.length) return 0;
    const touched = await transaction(db, ['records', 'dirty', 'meta'], 'readwrite', async (s) => {
      // A handful: fetch each. Many: read the collection once.
      const rows = list.length <= 50
        ? (await Promise.all(list.map(({ id }) => request(s.records.get([c, id]))))).filter(Boolean)
        : await request(s.records.getAll(IDBKeyRange.bound([c], [c, []])));
      const have = new Map(rows.map((r) => [r.id, r.f]));
      let clock = (await request(s.meta.get('clock'))) ?? '';
      const touched = new Map();
      for (const { id, values = {}, add = {}, remove = {} } of list) {
        const old = have.get(id);
        if (!old && !create) continue;
        const ts = tick(maxTs(clock, latestTs(old ?? {})), device);
        const changes = patch(c, old ?? {}, ts, values);
        for (const [edit, fields] of [[withItems, add], [withoutItems, remove]]) {
          for (const [field, items] of Object.entries(fields)) {
            const cell = edit(changes[field] ?? old?.[field], items, ts);
            if (cell) changes[field] = cell;
          }
        }
        if (!Object.keys(changes).length) continue;
        clock = ts;
        const next = { ...old, ...changes };
        have.set(id, next);
        touched.set(id, next);
      }
      if (!touched.size) return touched;
      await Promise.all([...touched].map(([id, f]) => putRecord(s, c, id, f)));
      for (const shard of new Set([...touched.keys()].map((id) => shardKey(c, id)))) await markDirty(s, shard);
      await request(s.meta.put(clock, 'clock'));
      return touched;
    });
    if (touched.size) {
      for (const [id, f] of touched) remember(c, id, f);
      emit('local');
      channel.postMessage('changed');
    }
    return touched.size;
  }

  /** Add to (or with a negative number, subtract from) a counter field. */
  function increment(c, id, field, by = 1) {
    return mutate(c, id, (old, ts) => {
      const value = { ...(old[field]?.[0] ?? {}) };
      const [up, down] = value[device] ?? [0, 0];
      value[device] = by >= 0 ? [up + by, down] : [up, down - by];
      return { [field]: [value, ts, 'count'] };
    });
  }

  /** Add an item to a 'set' field. */
  function addTo(c, id, field, item) {
    return mutate(c, id, (old, ts) => {
      const cell = withItems(old[field], [item], ts);
      return cell && { [field]: cell };
    });
  }

  /** Remove an item: only the additions this device has seen are removed. */
  function removeFrom(c, id, field, item) {
    return mutate(c, id, (old, ts) => {
      const cell = withoutItems(old[field], [item], ts);
      return cell && { [field]: cell };
    });
  }

  /**
   * A live editing session for a 'text' field. Changes from other devices merge
   * into it while the user types, without moving their cursor off their words.
   */
  function openText(c, id, field) {
    const stored = () => {
      const cell = cache.get(c)?.get(id)?.[field];
      return cell ? asText(cell)[0] : '';
    };
    const doc = docFrom(stored());
    let unsaved = false;
    const text = textOfDoc(doc);
    return {
      get value() {
        return docText(doc);
      },
      /** The input now reads `next`, with the caret at `cursor`. */
      edit(next, cursor) {
        if (spliceDoc(doc, next, cursor)) unsaved = true;
      },
      /** Fold in newer stored text. Returns the new value and selection, or null. */
      pull(start = 0, end = start) {
        const incoming = stored();
        if (!incoming) return null;
        const before = docText(doc);
        const marks = [start, end].map((i) => Y.createRelativePositionFromTypeIndex(text, Math.min(i, before.length)));
        Y.applyUpdate(doc, fromBase64(incoming));
        const value = docText(doc);
        if (value === before) return null;
        const [a, b] = marks.map((m) => Y.createAbsolutePositionFromRelativePosition(m, doc)?.index ?? value.length);
        return { value, start: a, end: b };
      },
      async save() {
        if (!unsaved) return;
        unsaved = false;
        const mine = encodeDoc(doc);
        await mutate(c, id, (old, ts) => {
          const merged = old[field] ? mergeCell(old[field], [mine, ts, 'text']) : [mine, ts, 'text'];
          return old[field] && merged[0] === old[field][0] ? null : { [field]: merged };
        });
      },
    };
  }

  // One ready-made object per record, rebuilt only when that record changes (a
  // change stores a new `f`). Long text is decoded only if something reads it.
  const plains = new WeakMap();
  const plain = (id, f) => {
    let out = plains.get(f);
    if (out) return out;
    out = { id };
    for (const [k, cell] of Object.entries(f)) {
      if (cell[2] === 'text') Object.defineProperty(out, k, { enumerable: true, get: () => valueOf(cell) });
      else out[k] = valueOf(cell);
    }
    plains.set(f, out);
    return out;
  };

  const getMeta = (key) => transaction(db, ['meta'], 'readonly', (s) => request(s.meta.get(key)));
  const setMeta = (key, value) =>
    transaction(db, ['meta'], 'readwrite', (s) =>
      request(value === undefined ? s.meta.delete(key) : s.meta.put(value, key)));

  const store = {
    config,
    device,

    // ---- what your app uses ----
    all(c) {
      if (!views.has(c)) {
        const rows = [];
        for (const [id, f] of cache.get(c) ?? []) if (!f._deleted?.[0]) rows.push(plain(id, f));
        views.set(c, rows);
      }
      return views.get(c);
    },
    /** True even for a deleted record, so apps with fixed ids can restore it. */
    has: (c, id) => !!cache.get(c)?.has(id),
    get(c, id) {
      const f = cache.get(c)?.get(id);
      return f && !f._deleted?.[0] ? plain(id, f) : undefined;
    },
    insert: (c, values) => write(c, values.id ?? crypto.randomUUID(), { ...values, id: undefined }, { create: true }),
    update: (c, id, values) => write(c, id, values),
    writeMany,
    increment,
    addTo,
    removeFrom,
    openText,
    /** Fields written differently on two devices at once: { field: [other values] }. */
    conflicts(c, id) {
      const out = {};
      for (const [field, cell] of Object.entries(cache.get(c)?.get(id) ?? {})) {
        const others = alternatives(cell);
        if (others.length && field !== '_deleted') out[field] = others;
      }
      return out;
    },
    /** A position string between two others. Sort positions with <, not localeCompare. */
    between: keyBetween,
    remove: (c, id) => write(c, id, { _deleted: true }),
    restore: (c, id) => write(c, id, { _deleted: false }),
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },

    // ---- what the sync engine uses ----
    getMeta,
    setMeta,

    dirtyShards: () => transaction(db, ['dirty'], 'readonly', (s) => request(s.dirty.getAll())),

    /** A consistent read of one shard together with its outbox generation. */
    snapshot(shard) {
      return transaction(db, ['records', 'dirty'], 'readonly', async (s) => {
        const [rows, dirty] = await Promise.all([
          request(s.records.index('shard').getAll(shard)),
          request(s.dirty.get(shard)),
        ]);
        return { records: Object.fromEntries(rows.map((r) => [r.id, r.f])), gen: dirty?.gen ?? 0 };
      });
    },

    /** Forget a pending mark, unless the shard was edited again since `gen`. */
    clearDirty(shard, gen) {
      return transaction(db, ['dirty'], 'readwrite', async (s) => {
        const current = await request(s.dirty.get(shard));
        if (current && current.gen === gen) await request(s.dirty.delete(shard));
      });
    },

    touch: (shard) => transaction(db, ['dirty'], 'readwrite', (s) => markDirty(s, shard)),

    async markAllDirty() {
      await transaction(db, ['records', 'dirty'], 'readwrite', async (s) => {
        const rows = await request(s.records.getAll());
        for (const shard of new Set(rows.map((r) => r.shard))) await markDirty(s, shard);
      });
    },

    /** Merge records from the remote (or a backup file) in one transaction. */
    async mergeShard(shard, incoming, remoteText) {
      const c = shard.split('/')[0];
      const changed = await transaction(db, ['records', 'dirty', 'meta'], 'readwrite', async (s) => {
        let clock = (await request(s.meta.get('clock'))) ?? '';
        // Read the shard once and queue the writes together: on a new device this
        // is thousands of records.
        const have = await request(s.records.index('shard').getAll(shard));
        const mine = Object.fromEntries(have.map((r) => [r.id, r.f]));
        const touched = [];
        const writes = [];
        for (const [id, theirs] of Object.entries(incoming)) {
          clock = maxTs(clock, latestTs(theirs));
          const { record, changed } = mergeRecord(mine[id] ?? {}, theirs);
          if (!changed) continue;
          mine[id] = record;
          writes.push(putRecord(s, c, id, record));
          touched.push([id, record]);
        }
        await Promise.all(writes);
        await request(s.meta.put(clock, 'clock'));
        if (remoteText === undefined) {
          if (touched.length) await markDirty(s, shard);
        } else {
          // Do we hold anything the remote file lacks? Then it must be pushed.
          if (serializeShard(mine, config.schemaVersion) !== remoteText) await markDirty(s, shard);
          else await request(s.dirty.delete(shard));
        }
        return touched;
      });
      for (const [id, record] of changed) remember(c, id, record);
      if (changed.length) {
        emit('remote');
        channel.postMessage('changed');
      }
      return changed.length;
    },

    // ---- backup ----
    async exportData() {
      const rows = await transaction(db, ['records'], 'readonly', (s) => request(s.records.getAll()));
      return {
        app: config.id,
        schema: config.schemaVersion,
        records: rows.map(({ c, id, f }) => ({ c, id, f })),
      };
    },
    async importData(backup) {
      if (backup?.app !== config.id) throw new Error('That backup belongs to a different app.');
      if (backup.schema > config.schemaVersion) throw new Error('That backup is from a newer version of the app.');
      const byShard = new Map();
      for (const { c, id, f } of backup.records) {
        if (!config.collections[c]) continue;
        const key = shardKey(c, id);
        if (!byShard.has(key)) byShard.set(key, {});
        byShard.get(key)[id] = migrate(c, f, backup.schema);
      }
      let count = 0;
      for (const [shard, records] of byShard) count += await store.mergeShard(shard, records);
      return count;
    },

    migrate,
    close() {
      channel.close();
      db.close();
    },
  };

  /** Bring one record from an older schema up to the current one. */
  function migrate(collection, record, from) {
    let out = record;
    for (let v = from; v < config.schemaVersion; v++) out = config.migrations?.[v]?.(collection, out) ?? out;
    return out;
  }

  // Upgrade data already on this device after an app update.
  await transaction(db, ['records', 'dirty', 'meta'], 'readwrite', async (s) => {
    const have = (await request(s.meta.get('schema'))) ?? config.schemaVersion;
    if (have < config.schemaVersion) {
      for (const row of await request(s.records.getAll())) {
        await request(s.records.put({ ...row, f: migrate(row.c, row.f, have) }));
        await markDirty(s, row.shard);
      }
    }
    if (have <= config.schemaVersion) await request(s.meta.put(config.schemaVersion, 'schema'));
  });

  await load();
  channel.onmessage = async () => {
    await load();
    emit('other-tab');
  };
  return store;
}
