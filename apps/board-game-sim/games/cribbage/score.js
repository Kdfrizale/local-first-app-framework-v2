// Counting a hand or a crib ("the show").
//
// Fifteens, pairs and runs depend only on the five ranks, so they are worked out
// once for every rank combination and looked up after that. Flushes and "his
// nobs" depend on suits and are added on top.
import { JACK, rankOf, suitOf, valueOfRank } from './cards.js';

/** Fifteens (2 each), pairs (2 each) and runs for five ranks. */
export function scoreRanks(ranks) {
  // Ways to reach each total up to 15.
  const ways = new Array(16).fill(0);
  ways[0] = 1;
  for (const r of ranks) {
    const v = valueOfRank(r);
    for (let total = 15; total >= v; total--) ways[total] += ways[total - v];
  }
  let points = ways[15] * 2;

  const count = new Array(13).fill(0);
  for (const r of ranks) count[r]++;
  for (const n of count) points += n * (n - 1); // n choose 2 pairs, 2 points each

  // A run is three or more ranks in a row; repeated ranks multiply it.
  let length = 0;
  let copies = 1;
  for (let r = 0; r <= 13; r++) {
    if (r < 13 && count[r]) {
      length++;
      copies *= count[r];
    } else {
      if (length >= 3) points += length * copies;
      length = 0;
      copies = 1;
    }
  }
  return points;
}

let table;
/** 13^5 bytes, so any order of five ranks finds its score without sorting. */
export function rankTable() {
  if (table) return table;
  table = new Uint8Array(13 ** 5);
  const ranks = [0, 0, 0, 0, 0];
  for (let i = 0; i < table.length; i++) {
    let rest = i;
    let sorted = true;
    for (let k = 0; k < 5; k++) {
      ranks[k] = rest % 13;
      rest = (rest / 13) | 0;
      if (k && ranks[k] < ranks[k - 1]) sorted = false;
    }
    // Work each combination out once and copy it to its other orders.
    if (sorted) fill(ranks, scoreRanks(ranks));
  }
  return table;
}

function fill([a, b, c, d, e], points) {
  const p = [a, b, c, d, e];
  const put = (n) => {
    if (n === 1) {
      table[p[0] + 13 * p[1] + 169 * p[2] + 2197 * p[3] + 28561 * p[4]] = points;
      return;
    }
    for (let i = 0; i < n; i++) {
      put(n - 1);
      const j = n % 2 ? 0 : i;
      const t = p[j];
      p[j] = p[n - 1];
      p[n - 1] = t;
    }
  };
  put(5);
}

/** Score four cards with the starter. A crib needs all five of a suit to flush. */
export function scoreShow(a, b, c, d, starter, isCrib = false) {
  const t = table ?? rankTable();
  let points = t[rankOf(a) + 13 * rankOf(b) + 169 * rankOf(c) + 2197 * rankOf(d) + 28561 * rankOf(starter)];
  const suit = suitOf(a);
  if (suitOf(b) === suit && suitOf(c) === suit && suitOf(d) === suit) {
    if (suitOf(starter) === suit) points += 5;
    else if (!isCrib) points += 4;
  }
  const s = suitOf(starter);
  if ((rankOf(a) === JACK && suitOf(a) === s) || (rankOf(b) === JACK && suitOf(b) === s)
    || (rankOf(c) === JACK && suitOf(c) === s) || (rankOf(d) === JACK && suitOf(d) === s)) points += 1;
  return points;
}

/** The same count, itemised for showing a person. */
export function explainShow(hand, starter, isCrib = false) {
  const five = [...hand, starter];
  const parts = [];
  let fifteens = 0;
  for (let mask = 1; mask < 32; mask++) {
    let total = 0;
    for (let i = 0; i < 5; i++) if (mask & (1 << i)) total += valueOfRank(rankOf(five[i]));
    if (total === 15) fifteens++;
  }
  if (fifteens) parts.push([`${fifteens} fifteen${fifteens > 1 ? 's' : ''}`, fifteens * 2]);
  const count = new Array(13).fill(0);
  for (const c of five) count[rankOf(c)]++;
  const pairs = count.reduce((sum, n) => sum + (n * (n - 1)) / 2, 0);
  if (pairs) parts.push([`${pairs} pair${pairs > 1 ? 's' : ''}`, pairs * 2]);
  let length = 0;
  let copies = 1;
  for (let r = 0; r <= 13; r++) {
    if (r < 13 && count[r]) {
      length++;
      copies *= count[r];
    } else {
      if (length >= 3) parts.push([copies > 1 ? `${copies} runs of ${length}` : `run of ${length}`, length * copies]);
      length = 0;
      copies = 1;
    }
  }
  const suit = suitOf(hand[0]);
  if (hand.every((c) => suitOf(c) === suit)) {
    if (suitOf(starter) === suit) parts.push(['flush of 5', 5]);
    else if (!isCrib) parts.push(['flush of 4', 4]);
  }
  if (hand.some((c) => rankOf(c) === JACK && suitOf(c) === suitOf(starter))) parts.push(['his nobs', 1]);
  return parts;
}
