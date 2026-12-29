// Cribbage counting written a second time, straight from the rules, to check the
// app's faster versions against. Nothing here is shared with the app's scoring.
import { rankOf, suitOf, valueOfRank } from '../apps/board-game-sim/games/cribbage/cards.js';


export function countShow(hand, starter, isCrib) {
  const all = [...hand, starter];
  let points = 0;
  for (let mask = 1; mask < 32; mask++) {
    const picked = all.filter((_, i) => mask & (1 << i));
    if (picked.reduce((s, c) => s + valueOfRank(rankOf(c)), 0) === 15) points += 2;
    if (picked.length === 2 && rankOf(picked[0]) === rankOf(picked[1])) points += 2;
  }
  // Runs: the longest length that exists, counted once per distinct set of cards.
  for (let size = 5; size >= 3; size--) {
    let runs = 0;
    for (let mask = 1; mask < 32; mask++) {
      const ranks = all.filter((_, i) => mask & (1 << i)).map(rankOf).sort((a, b) => a - b);
      if (ranks.length === size && ranks.every((r, i) => !i || r === ranks[i - 1] + 1)) runs++;
    }
    if (runs) {
      points += runs * size;
      break;
    }
  }
  const suits = new Set(hand.map(suitOf));
  if (suits.size === 1) {
    if (suitOf(starter) === suitOf(hand[0])) points += 5;
    else if (!isCrib) points += 4;
  }
  if (hand.some((c) => rankOf(c) === 10 && suitOf(c) === suitOf(starter))) points += 1;
  return points;
}

export function countPeg(stack) {
  const total = stack.reduce((s, r) => s + valueOfRank(r), 0);
  let points = total === 15 || total === 31 ? 2 : 0;
  for (let n = 4; n >= 2; n--) {
    const tail = stack.slice(-n);
    if (stack.length >= n && tail.every((r) => r === tail[0])) return points + n * (n - 1);
  }
  for (let n = stack.length; n >= 3; n--) {
    const tail = stack.slice(-n).sort((a, b) => a - b);
    if (tail.every((r, i) => !i || r === tail[i - 1] + 1)) return points + n;
  }
  return points;
}
