// The chance one "gain food" action can get the foods you need from a freshly
// rolled feeder of five dice, taking the best die each time. Counted exactly.
//
// Rules used: one die per food; a die you do not need may be taken; an empty
// feeder is rolled again; when every die left shows one face you may roll all five.
import { FACES } from './rules.js';

const key = (dice) => dice.join('');
const fact = [1, 1, 2, 6, 24, 120];

/** Every way five dice can land, as counts of the six faces, with its chance. */
export const ROLLS = (() => {
  const out = [];
  const build = (face, left, counts) => {
    if (face === 5) {
      const dice = [...counts, left];
      out.push({ dice, p: dice.reduce((w, n) => w / fact[n], fact[5]) / 6 ** 5 });
      return;
    }
    for (let n = 0; n <= left; n++) build(face + 1, left - n, [...counts, n]);
  };
  build(0, 5, []);
  return out;
})();

/** `need` as counts of the five foods. */
export const needCounts = (foods) => foods.reduce((c, f) => (c[f]++, c), [0, 0, 0, 0, 0]);
const total = (list) => list.reduce((a, b) => a + b, 0);
const oneFace = (dice) => dice.filter(Boolean).length === 1;
const less = (list, i) => list.map((n, k) => (k === i ? n - 1 : n));

/** Every die you could take: the face, and which needed food (if any) it fills. */
function takes(dice, need) {
  const out = [];
  dice.forEach((n, face) => {
    if (!n) return;
    const fills = FACES[face].filter((food) => need[food] > 0);
    if (fills.length) for (const food of fills) out.push({ face, food });
    else out.push({ face, food: null });
  });
  return out;
}

const cache = new Map();

function solve(need, picks) {
  const id = `${key(need)}|${picks}`;
  if (cache.has(id)) return cache.get(id);
  const memo = new Map();
  const solved = { fresh: 0, best: null };
  solved.best = (dice) => {
    const k = key(dice);
    let v = memo.get(k);
    if (v !== undefined) return v;
    if (!total(dice)) return solved.fresh;
    v = oneFace(dice) ? solved.fresh : 0; // roll all five again
    for (const take of takes(dice, need)) v = Math.max(v, chance(less(dice, take.face), take.food === null ? need : less(need, take.food), picks - 1));
    memo.set(k, v);
    return v;
  };
  cache.set(id, solved);
  // Rolling again leads back here, so repeat until the figure settles.
  for (let i = 0; i < 60; i++) {
    memo.clear();
    let sum = 0;
    for (const roll of ROLLS) sum += roll.p * solved.best(roll.dice);
    const moved = Math.abs(sum - solved.fresh);
    solved.fresh = sum;
    if (moved < 1e-15) break;
  }
  memo.clear();
  return solved;
}

/** Chance of getting `need` with `picks` foods still to take from these dice. */
export function chance(dice, need, picks) {
  const left = total(need);
  if (!left) return 1;
  if (left > picks) return 0;
  return solve(need, picks).best(dice);
}

/** The same from a feeder about to be rolled. `foods` lists what the bird eats. */
export function fromFresh(foods, picks) {
  if (!foods.length) return 1;
  if (foods.length > picks) return 0;
  return solve(needCounts(foods), picks).fresh;
}

/** What to do with these dice: { reroll } or { face, food }. */
export function bestTake(dice, need, picks) {
  const want = chance(dice, need, picks);
  for (const take of takes(dice, need)) {
    if (Math.abs(chance(less(dice, take.face), take.food === null ? need : less(need, take.food), picks - 1) - want) < 1e-12) return take;
  }
  return { reroll: true };
}
