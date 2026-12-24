// FSRS-5 spaced repetition with the published default weights
// (github.com/open-spaced-repetition). Pure functions.
// Ratings: 1 Again (forgot), 2 Hard, 3 Good, 4 Easy.

export const W = [0.40255, 1.18385, 3.173, 15.69105, 7.1949, 0.5345, 1.4604, 0.0046, 1.54575, 0.1192, 1.01925,
  1.9395, 0.11, 0.29605, 2.2698, 0.2315, 2.9898, 0.51655, 0.6621];
const DECAY = -0.5;
const FACTOR = 19 / 81;
export const DAY = 86_400_000;
export const AGAIN_DELAY = 10 * 60_000;

const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const d0 = (g) => W[4] - Math.exp(W[5] * (g - 1)) + 1;

/** Chance of recalling it after `days`, for memory stability `s` (days). */
export const recall = (days, s) => (1 + FACTOR * Math.max(0, days) / s) ** DECAY;

/** Days until recall probability falls to `retention`. */
export const intervalFor = (s, retention) => (s / FACTOR) * (retention ** (1 / DECAY) - 1);

export const retrievability = (state, now) => (state?.s ? recall((now - state.last) / DAY, state.s) : 0);

function nextStability(state, g, now) {
  const { s, d } = state;
  const days = (now - state.last) / DAY;
  if (days < 1) return s * Math.exp(W[17] * (g - 3 + W[18]));
  const r = recall(days, s);
  if (g === 1) {
    const forgot = W[11] * d ** -W[12] * ((s + 1) ** W[13] - 1) * Math.exp(W[14] * (1 - r));
    return Math.min(forgot, s);
  }
  const hard = g === 2 ? W[15] : 1;
  const easy = g === 4 ? W[16] : 1;
  return s * (1 + Math.exp(W[8]) * (11 - d) * s ** -W[9] * (Math.exp(W[10] * (1 - r)) - 1) * hard * easy);
}

function nextDifficulty(d, g) {
  const moved = d + (-W[6] * (g - 3)) * (10 - d) / 9;
  return clamp(W[7] * d0(4) + (1 - W[7]) * moved, 1, 10);
}

/** The card's memory state after answering `g` at time `now`. */
export function schedule(state, g, now, retention = 0.9) {
  const first = !state?.s;
  const s = clamp(first ? W[g - 1] : nextStability(state, g, now), 0.01, 36500);
  const d = first ? clamp(d0(g), 1, 10) : nextDifficulty(state.d, g);
  const days = g === 1 ? 0 : clamp(Math.round(intervalFor(s, retention)), 1, 36500);
  return {
    s: +s.toFixed(4),
    d: +d.toFixed(4),
    last: now,
    due: g === 1 ? now + AGAIN_DELAY : now + days * DAY,
    reps: (state?.reps ?? 0) + 1,
    lapses: (state?.lapses ?? 0) + (g === 1 && !first ? 1 : 0),
  };
}

export function label(ms) {
  if (ms < DAY) return `${Math.max(1, Math.round(ms / 60_000))} min`;
  const days = Math.round(ms / DAY);
  if (days < 31) return `${days} d`;
  if (days < 365) return `${(days / 30.4).toFixed(days < 91 ? 1 : 0)} mo`;
  return `${(days / 365).toFixed(1)} y`;
}
