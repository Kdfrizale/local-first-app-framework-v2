// The bird game in the simulator's shape. Both questions are counted exactly, so
// there is nothing to sample.
import { fromFresh } from './feeder.js';
import { firstMoves } from './turns.js';

export default {
  id: 'wingspan',
  sims: {},
  exact: {
    feed: ({ foods, picks }) => fromFresh(foods, picks),
    turns: (state) => firstMoves(state),
  },
};
