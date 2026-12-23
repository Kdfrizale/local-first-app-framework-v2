export default {
  id: 'bookshelf',
  name: 'Bookshelf',
  schemaVersion: 1,
  migrations: {},
  collections: {
    books: { shards: 16, types: { notes: 'text', tags: 'set', genres: 'set' } },
  },
  timing: {},
};
