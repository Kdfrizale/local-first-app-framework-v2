// The installable version's data, in the shape the local-first template expects.
export default {
  id: 'lamplighter',
  name: "The Lamplighter's Table",
  schemaVersion: 1,
  migrations: {},
  collections: {
    shelf: { shards: 1, types: { endings: 'set', plays: 'count' } }, // one record a story
    campaigns: { shards: 1 },
    settings: { shards: 1 },
    game: { shards: 1 }, // the game in progress
  },
  // A game saves on nearly every tap, so wait for a pause before committing.
  timing: { idle: 45_000, maxWait: 300_000, minGap: 60_000 },
};
