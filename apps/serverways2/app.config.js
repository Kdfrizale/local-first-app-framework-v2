// Serverways syncs what the player has done. The id names its folder in the data
// repository, its database on the device and its offline cache.
export default {
  id: 'serverways2',
  name: 'Serverways 2',
  schemaVersion: 1,
  migrations: {},
  // progress: one record per level: s1, s2 and s3 (stars won) and `last` (the last run's figures).
  // designs:  one record, 'current': the design on the bench.
  collections: {
    progress: { shards: 1 },
    designs: { shards: 1 },
  },
  timing: {},
};
