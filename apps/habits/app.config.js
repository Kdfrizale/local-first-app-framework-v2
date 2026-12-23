export default {
  id: 'habits',
  name: 'Habits',
  schemaVersion: 1,
  migrations: {},
  // Daily tallies live in fields named d-YYYY-MM-DD, changed with store.increment,
  // so taps on two devices add up. `pos` orders the list (store.between).
  collections: {
    habits: { shards: 4 },
  },
  timing: {},
};
