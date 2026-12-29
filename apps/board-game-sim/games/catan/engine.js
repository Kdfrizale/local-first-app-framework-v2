// The island game in the simulator's shape. Building odds are counted exactly, so
// there is nothing to sample.
import { COSTS } from './rules.js';
import { production, rollsToBuild, ratesFor } from './odds.js';

export default {
  id: 'catan',
  sims: {},
  exact: {
    rolls: ({ board, buildings, cities = [], cost, port = null }) => rollsToBuild(production(board, buildings, cities), COSTS[cost], ratesFor(port)),
  },
};
