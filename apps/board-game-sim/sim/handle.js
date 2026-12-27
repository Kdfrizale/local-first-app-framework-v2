// One request in, one reply out. Used by the worker, and directly by the page
// where workers are not available.
import { GAMES } from '../games/index.js';
import { runTrials } from './core.js';
import { makeRng } from './rng.js';

export function createHandler() {
  const sims = new Map(); // setting one up costs a little, so keep the last few
  return ({ id, type, job, game, kind, input, trials, seed }) => {
    try {
      if (type === 'exact') return { id, result: GAMES[game].exact[kind](input) };
      let sim = sims.get(job);
      if (!sim) {
        sim = GAMES[game].sims[kind](input);
        sims.set(job, sim);
        if (sims.size > 4) sims.delete(sims.keys().next().value);
      }
      return { id, tally: runTrials(sim, trials, makeRng(seed)) };
    } catch (e) {
      return { id, error: String(e?.message ?? e) };
    }
  };
}
