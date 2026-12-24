export default {
  id: 'garden',
  name: 'Garden',
  schemaVersion: 1,
  migrations: {},
  // `garden` holds one record, 'settings' (place, frost dates, units). A day's
  // watering on one bed has a fixed id (`<bed>.<date>`), so two devices logging
  // it meet in one record. Photos are kept apart from their journal entries, in
  // many small files, so adding one never re-uploads the rest.
  collections: {
    garden: { shards: 1 },
    beds: { shards: 4 },
    plantings: { shards: 16, types: { cells: 'set' } },
    waterings: { shards: 16 },
    tasks: { shards: 4 },
    seeds: { shards: 4 },
    harvests: { shards: 16 },
    journal: { shards: 16, types: { text: 'text' } },
    photos: { shards: 64 },
  },
  timing: {},
};
