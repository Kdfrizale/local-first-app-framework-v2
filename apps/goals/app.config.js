export default {
  id: 'goals',
  name: 'Goals',
  schemaVersion: 1,
  migrations: {},
  // A goal has any number of measures; each measure has one entry per day, with a
  // fixed id (`<measure>.<date>`), so the same day logged on two devices is one
  // entry. Tally measures keep the day's number in `count`, a counter, so taps on
  // two devices add up. Typed values are registers: if two devices typed different
  // numbers for one day, both are kept until someone picks.
  collections: {
    goals: { shards: 4, types: { why: 'text' } },
    measures: { shards: 4 },
    entries: { shards: 16, types: { count: 'count' } },
  },
  timing: {},
};
