// What each bird level asks.
import { BIRDS, ROWS } from './rules.js';
import { fromFresh } from './feeder.js';
import { firstMoves } from './turns.js';

export const LEVEL_IDS = [['worth', 'Points or power?'], ['feed', 'Feed the bird'], ['last', 'Last three actions']];
export const GOALS = {
  worth: 'A big bird, or a small one that keeps working?',
  feed: 'Which bird can the feeder feed more often?',
  last: 'The game is ending. Which action first?',
};

const whole = (rng, from, to) => from + Math.floor(rng() * (to - from + 1));
const pickFrom = (list, rng) => list[Math.floor(rng() * list.length)];

/** Points a bird is worth if its row is used `uses` more times. */
export const worthOf = (bird, uses) => bird.points + (bird.power === 'egg' ? Math.min(uses, bird.cap) : bird.power ? uses : 0);

/** A plain bird against a smaller one with a power, and how many more uses. */
export function dealWorth(rng = Math.random) {
  const powerWins = rng() < 0.5;
  for (;;) {
    const row = pickFrom(ROWS, rng);
    const working = pickFrom(BIRDS.filter((b) => b.row === row && b.power), rng);
    const plain = BIRDS.filter((b) => b.row === row && !b.power && b.points > working.points);
    if (!plain.length) continue;
    const big = pickFrom(plain, rng);
    const uses = whole(rng, 1, 8);
    const gap = worthOf(working, uses) - worthOf(big, uses);
    if (!gap || gap > 0 !== powerWins) continue;
    return { uses, birds: rng() < 0.5 ? [big, working] : [working, big] };
  }
}

/** Two birds and how much food your forest gives. */
export function dealFeed(rng = Math.random) {
  for (;;) {
    const picks = whole(rng, 1, 3);
    const open = BIRDS.filter((b) => b.food.length <= picks);
    const birds = [pickFrom(open, rng), pickFrom(open, rng)];
    const odds = birds.map((b) => fromFresh(b.food, picks));
    if (Math.abs(odds[0] - odds[1]) >= 0.06) return { picks, birds };
  }
}

const rowOf = (rng) => {
  const birds = whole(rng, 1, 4);
  const row = { birds, egg: 0, tuck: 0, cache: 0 };
  if (rng() < 0.6) row[pickFrom(['egg', 'tuck', 'cache'], rng)] = 1;
  return row;
};

/** A position near the end where one first action is clearly better. */
export function dealLast(rng = Math.random) {
  let spare = null;
  for (let attempt = 0; attempt < 300; attempt++) {
    const hand = [];
    while (hand.length < 2) {
      const b = pickFrom(BIRDS, rng);
      if (!hand.includes(b)) hand.push(b);
    }
    const dice = [0, 0, 0, 0, 0, 0];
    for (let i = 0; i < 5; i++) dice[whole(rng, 0, 5)]++;
    const food = [0, 0, 0, 0, 0];
    for (let i = whole(rng, 0, 2); i > 0; i--) food[whole(rng, 0, 4)]++;
    const state = { actions: 3, rows: { forest: rowOf(rng), grass: rowOf(rng), water: rowOf(rng) }, food, dice, hand, eggs: whole(rng, 0, 4), room: whole(rng, 3, 9) };
    const list = firstMoves(state);
    if (list.length < 3 || list[0].total - list[1].total < 1) continue;
    spare = { state };
    // Worth asking when a bird is part of the answer and grabbing points first is not it.
    const uses = list[0].line.some((m) => m.startsWith('play '));
    if (uses && list[0].now < Math.max(...list.map((m) => m.now))) return spare;
  }
  return spare;
}
