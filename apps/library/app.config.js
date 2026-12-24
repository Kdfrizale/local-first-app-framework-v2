// Lessons. Your lessons and review history are your data: they live on the
// device and, if you connect one, in your private data repository under library/.

export default {
  id: 'library',
  name: 'Lessons', // shown to people; the id below stays, so data and address do not move
  schemaVersion: 1,
  migrations: {},
  collections: {
    // html: the whole lesson file, exactly as imported.
    lessons: { shards: 16, types: { notes: 'text' } },
    // FSRS memory state per card, id "<lesson>~<card>".
    review: { shards: 16 },
    // One record per answer, for history.
    log: { shards: 16 },
    attempts: { shards: 4 },
    prefs: { shards: 1 },
  },
  timing: {},
};
