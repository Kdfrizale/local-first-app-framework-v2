// Lessons. Your lessons and review history are your data: they live on the
// device and, if you connect one, in your private data repository under lessons/.

export default {
  id: 'lessons',
  name: 'Lessons',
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
    // What you marked and the tags you mark it with, each in one file so an AI
    // agent can read them (see LESSON-FORMAT.md).
    marks: { shards: 1 },
    tags: { shards: 1 },
    // When each quiz question was last asked, so quizzes do not repeat themselves.
    asked: { shards: 4 },
    prefs: { shards: 1 },
  },
  timing: {},
};
