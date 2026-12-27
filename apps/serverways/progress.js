// What the player has done: best stars and the last run of each level, and the design on
// the bench. Held in the framework's store, so it syncs like the other apps. Where there
// is no store (a browser that blocks IndexedDB) it lasts until the page closes.

/** Stars are separate true-or-nothing fields, so two devices can only ever add to them. */
export const starsOf = (record) => (record?.s3 ? 3 : record?.s2 ? 2 : record?.s1 ? 1 : 0);

export function createProgress(store) {
  const memory = new Map();
  const get = (c, id) => (store ? store.get(c, id) : memory.get(`${c}/${id}`));
  const put = (c, id, values) => {
    if (store) return store.insert(c, { id, ...values });
    memory.set(`${c}/${id}`, { ...memory.get(`${c}/${id}`), id, ...values });
    return Promise.resolve();
  };
  return {
    stars: (level) => starsOf(get('progress', level)),
    lastRun: (level) => get('progress', level)?.last ?? null,
    /** `run` is { failRate, p95, cost, win }. `stars` is 0 to 3. */
    record(level, run, stars) {
      const values = { last: run };
      if (stars >= 1) values.s1 = true;
      if (stars >= 2) values.s2 = true;
      if (stars >= 3) values.s3 = true;
      return put('progress', level, values);
    },
    design: () => get('designs', 'current')?.design ?? null,
    saveDesign: (design) => put('designs', 'current', { design }),
  };
}
