// The one file to edit when you start a new app from this template
// (plus app.js, index.html, styles.css, manifest.webmanifest and the icons).

export default {
  id: 'lists', // unique per app: names the local database, cache and data folder
  name: 'Lists',

  // Bump only for a breaking change to the data, and add a migration from the old
  // number. Adding a new field needs neither.
  schemaVersion: 1,
  migrations: {
    // 1: (collection, record) => { const { old, ...rest } = record; return old ? { ...rest, renamed: old } : rest; },
  },

  // shards: each collection is split into this many files (do not change once in use).
  // types: fields that combine edits from two devices.
  //   'text'  anything people write in (merged as they type)
  //   'count' tallies, changed with store.increment
  //   'set'   tags and multi-select, changed with store.addTo / removeFrom
  // Every other field is a register: the newer value shows, and if two devices
  // changed it at once the other value is kept for store.conflicts().
  collections: {
    items: { shards: 16, types: { note: 'text' } },
  },

  timing: {}, // override lib/scheduler.js DEFAULT_TIMING here
};
