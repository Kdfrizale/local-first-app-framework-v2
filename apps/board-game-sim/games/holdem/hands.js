// Starting hands: the 169 kinds, and which of them make up the strongest share.
import { high } from '../shared/poker.js';

const LETTERS = '  23456789TJQKA';

/** "AKs", "AKo" or "AA" for two cards. */
export function handClass(a, b) {
  let [x, y] = [high(a), high(b)];
  if (x < y) [x, y] = [y, x];
  const suited = ((a / 13) | 0) === ((b / 13) | 0);
  return LETTERS[x] + LETTERS[y] + (x === y ? '' : suited ? 's' : 'o');
}

export const combosOf = (name) => (name.length === 2 ? 6 : name.endsWith('s') ? 4 : 12);

export const CLASSES = [];
for (let x = 14; x >= 2; x--) {
  for (let y = x; y >= 2; y--) {
    if (x === y) CLASSES.push(LETTERS[x] + LETTERS[y]);
    else CLASSES.push(`${LETTERS[x]}${LETTERS[y]}s`, `${LETTERS[x]}${LETTERS[y]}o`);
  }
}

/**
 * The strongest `percent` of starting hands, ranked by how often each wins
 * against one random hand (strength: { 'AKs': 0.67, … }). Whole kinds only, and
 * never fewer than the best one. Returns a Set of kinds.
 */
export function topHands(strength, percent) {
  const out = new Set();
  let used = 0;
  const limit = (percent / 100) * 1326;
  for (const name of [...CLASSES].sort((a, b) => strength[b] - strength[a])) {
    if (percent < 100 && out.size && used + combosOf(name) > limit) break;
    out.add(name);
    used += combosOf(name);
  }
  return out;
}
