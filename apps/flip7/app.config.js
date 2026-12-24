export default {
  id: 'flip7',
  name: 'Flip 7 Scores',
  schemaVersion: 1,
  migrations: {},
  // games:   { created, target, seats: [{ id, name, from, left }] }  seats are in table order
  // scores:  one record per game, round and player (see model.scoreId), so two
  //          devices entering the same hand meet in one place instead of adding twice.
  //          `entry` is one register: the cards, a typed total or a bust, never a mix.
  // players: names saved for the next game.
  collections: {
    games: { shards: 4 },
    scores: { shards: 16 },
    players: { shards: 2 },
  },
  timing: {},
};
