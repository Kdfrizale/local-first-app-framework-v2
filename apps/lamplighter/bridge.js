// Keeps a synced copy of what the game saves. The game goes on reading and writing
// localStorage; this mirrors those writes into the local-first store, and brings
// what other devices wrote back the other way.

export const KEYS = {
  save: 'keeper.save.v1',
  prefs: 'keeper.prefs.v1',
  campaign: 'keeper.campaign.v1',
  shelf: 'keeper.shelf.v1',
};
const MARKS = 'keeper.mirrored.v1';
const DEFAULTS = { players: '2', difficulty: '"standard"', roster: '[]', figures: '{}' };
const SHARED_PREFS = Object.keys(DEFAULTS);

/** A game that holds anyone's secret is never copied off the device it is played on. */
export const hasSecrets = (game) => !!(game && (game.secrets || (game.inv || []).some((v) => v.secret || v.madness)));

const pick = (from) => Object.fromEntries(SHARED_PREFS.filter((k) => from?.[k] !== undefined).map((k) => [k, from[k]]));

export function createBridge(store, app, storage) {
  const read = (key) => {
    try { return JSON.parse(storage.getItem(key)); } catch { return null; }
  };
  const marks = read(MARKS) || {};
  const mark = (key, value) => {
    marks[key] = JSON.stringify(value ?? null);
    storage.setItem(MARKS, JSON.stringify(marks));
  };
  let chain = Promise.resolve();
  const queue = (work) => (chain = chain.then(work).catch((error) => console.error(error)));

  const writers = {
    async [KEYS.save](game) {
      if (!game) {
        // Only says which game ended, so it cannot wipe a different one elsewhere.
        const was = store.get('game', 'current');
        const done = marks.gid || was?.value?.gid;
        if (done) await store.insert('game', { id: 'current', value: null, done, held: false });
        return;
      }
      marks.gid = game.gid;
      if (hasSecrets(game)) await store.insert('game', { id: 'current', value: null, done: null, held: true });
      else await store.insert('game', { id: 'current', value: game, done: null, held: false });
    },
    async [KEYS.prefs](prefs) {
      // A new device's untouched defaults must not replace what another device chose.
      const row = store.get('settings', 'table') || {};
      const chosen = Object.entries(pick(prefs)).filter(([k, v]) => k in row || JSON.stringify(v) !== DEFAULTS[k]);
      if (chosen.length) await store.insert('settings', { id: 'table', ...Object.fromEntries(chosen) });
    },
    async [KEYS.campaign](campaigns) {
      const ids = new Set([...Object.keys(campaigns || {}), ...store.all('campaigns').map((r) => r.id)]);
      for (const id of ids) await store.insert('campaigns', { id, value: campaigns?.[id] ?? null });
    },
    async [KEYS.shelf](shelf) {
      for (const [id, entry] of Object.entries(shelf || {})) {
        await store.insert('shelf', { id, story: id }); // counters and sets need the record to exist
        const more = entry.plays - (store.get('shelf', id)?.plays || 0);
        if (more > 0) await store.increment('shelf', id, 'plays', more);
        for (const ending of entry.endings) await store.addTo('shelf', id, 'endings', ending);
      }
    },
  };

  /** What the store says a key should hold now, or undefined to leave the device's own value alone. */
  function synced(key) {
    if (key === KEYS.shelf) {
      const rows = store.all('shelf');
      return rows.length ? Object.fromEntries(rows.map((r) => [r.id, { plays: r.plays || 0, endings: [...(r.endings || [])].sort() }])) : undefined;
    }
    if (key === KEYS.campaign) {
      const rows = store.all('campaigns');
      return rows.length ? Object.fromEntries(rows.filter((r) => r.value).map((r) => [r.id, r.value])) : undefined;
    }
    if (key === KEYS.prefs) {
      const row = store.get('settings', 'table');
      return row ? { ...read(KEYS.prefs), ...pick(row) } : undefined;
    }
    const row = store.get('game', 'current');
    if (!row || row.held) return undefined;
    if (row.value) return row.value;
    const mine = read(KEYS.save);
    return mine && mine.gid === row.done ? null : undefined;
  }

  function mirror(key, value) {
    if (!writers[key]) return chain;
    const copy = JSON.parse(JSON.stringify(value ?? null));
    return queue(async () => {
      // Most saves repeat what is already there; writing that again could bury a newer remote copy.
      if (marks[key] === JSON.stringify(copy)) return;
      await writers[key](copy);
      mark(key, copy);
    });
  }

  function pull() {
    return queue(async () => {
      let changed = false;
      for (const key of Object.values(KEYS)) {
        const value = synced(key);
        if (value === undefined || JSON.stringify(value) === JSON.stringify(read(key))) continue;
        if (app.apply(key, value)) {
          mark(key, value);
          changed = true;
        }
      }
      if (changed) app.redraw();
    });
  }

  /** On opening: anything this device saved and had not copied goes in first, then the rest comes out. */
  async function start() {
    for (const key of Object.values(KEYS)) {
      const value = read(key);
      if (value !== null && marks[key] !== JSON.stringify(value)) mirror(key, value);
    }
    await pull();
  }

  return { mirror, pull, start, idle: () => chain };
}
