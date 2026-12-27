// The part every game shares. A "simulation" is a set of choices (options) and a
// way to play one imagined world with each of them:
//
//   { options, metrics,
//     trial(rng, out) -> fills out.value[option], out.metric[option * metrics + m],
//                        out.weight; returns false to skip an impossible world }
//
// Every option is played against the same hidden cards, so the difference between
// two options is far steadier than either number alone. This file adds the worlds
// up, can merge tallies from several workers, and says how sure the answer is.

export function createTally(options, metrics = 0) {
  return {
    options, metrics, trials: 0, skipped: 0, w: 0, w2: 0,
    s1: new Float64Array(options), // sum of w * value
    s2: new Float64Array(options), // sum of w^2 * value
    cross: new Float64Array(options * options), // sum of w^2 * value_i * value_j
    m: new Float64Array(options * metrics), // sum of w * metric
  };
}

export function runTrials(sim, count, rng, tally = createTally(sim.options, sim.metrics)) {
  const { options, metrics } = sim;
  const out = { value: new Float64Array(options), metric: new Float64Array(options * metrics), weight: 1 };
  for (let t = 0; t < count; t++) {
    out.weight = 1;
    out.metric.fill(0);
    if (sim.trial(rng, out) === false) {
      tally.skipped++;
      continue;
    }
    const w = out.weight;
    const ww = w * w;
    tally.trials++;
    tally.w += w;
    tally.w2 += ww;
    for (let i = 0; i < options; i++) {
      const v = out.value[i];
      tally.s1[i] += w * v;
      tally.s2[i] += ww * v;
      for (let j = i; j < options; j++) tally.cross[i * options + j] += ww * v * out.value[j];
    }
    for (let k = 0; k < out.metric.length; k++) tally.m[k] += w * out.metric[k];
  }
  return tally;
}

export function mergeTally(into, from) {
  if (!into) return from;
  for (const k of ['trials', 'skipped', 'w', 'w2']) into[k] += from[k];
  for (const k of ['s1', 's2', 'cross', 'm']) for (let i = 0; i < from[k].length; i++) into[k][i] += from[k][i];
  return into;
}

export const meanOf = (tally, i) => (tally.w ? tally.s1[i] / tally.w : 0);
export const metricOf = (tally, i, m) => (tally.w ? tally.m[i * tally.metrics + m] / tally.w : 0);

/** Standard error of option i's mean, or of the difference i - j when j is given. */
export function standardError(tally, i, j) {
  if (tally.trials < 2) return Infinity;
  const { options: n, cross, s2, w, w2 } = tally;
  const at = (a, b) => cross[Math.min(a, b) * n + Math.max(a, b)];
  let mean = meanOf(tally, i);
  let sq = at(i, i);
  let first = s2[i];
  if (j !== undefined) {
    mean -= meanOf(tally, j);
    sq += at(j, j) - 2 * at(i, j);
    first -= s2[j];
  }
  return Math.sqrt(Math.max(0, sq - 2 * mean * first + mean * mean * w2)) / w;
}

/** How many equally weighted worlds the tally is worth. */
export const effectiveTrials = (tally) => (tally.w2 ? (tally.w * tally.w) / tally.w2 : 0);
