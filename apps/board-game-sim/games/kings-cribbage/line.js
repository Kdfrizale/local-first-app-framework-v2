// Scoring one line of tiles, the way a cribbage hand is counted: fifteens,
// pairs and runs. No suits, so no flush and no "his nobs". The order of the tiles
// does not matter. A line is only allowed if every tile in it helps to score.
import { countFor15 } from './tiles.js';

export const MAX_LINE = 5;
const PRIMES = [1, 2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37, 41];
const memo = new Map();

/** { score, fifteens, pairs, runs, ok } for a line of face values. */
export function lineInfo(values) {
  let key = 1;
  for (const v of values) key *= PRIMES[v];
  let info = memo.get(key);
  if (!info) memo.set(key, (info = count(values)));
  return info;
}

function count(values) {
  const n = values.length;
  let used = 0; // a bit per tile that takes part in something

  let fifteens = 0;
  for (let mask = 1; mask < 1 << n; mask++) {
    let sum = 0;
    for (let i = 0; i < n; i++) if (mask & (1 << i)) sum += countFor15(values[i]);
    if (sum === 15) {
      fifteens += 2;
      used |= mask;
    }
  }

  let pairs = 0;
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      if (values[i] === values[j]) {
        pairs += 2;
        used |= (1 << i) | (1 << j);
      }
    }
  }

  const tally = new Array(15).fill(0);
  for (const v of values) tally[v]++;
  let runs = 0;
  for (let low = 1; low <= 13; ) {
    if (!tally[low]) {
      low++;
      continue;
    }
    let high = low;
    let ways = 1;
    while (high <= 13 && tally[high]) ways *= tally[high++];
    if (high - low >= 3) {
      runs += (high - low) * ways;
      for (let i = 0; i < n; i++) if (values[i] >= low && values[i] < high) used |= 1 << i;
    }
    low = high;
  }

  const score = fifteens + pairs + runs;
  return { score, fifteens, pairs, runs, ok: n >= 2 && n <= MAX_LINE && score > 0 && used === (1 << n) - 1 };
}
