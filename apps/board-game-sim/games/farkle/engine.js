// Farkle in the simulator's shape. A turn is counted exactly, so there is nothing
// to sample.
import { DEFAULT_RULES, keepsOf } from './rules.js';
import { solveTurn, choices } from './solve.js';

export default {
  id: 'farkle',
  sims: {},
  exact: {
    /** Every way to play a roll while holding `held` points, best first. */
    play: ({ dice, held = 0, rules = DEFAULT_RULES }) => choices(dice, keepsOf(dice, rules), held, { turn: solveTurn(rules) }),
  },
};
