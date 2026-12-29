// The bird game's numbers, each checked a second way.
import test from 'node:test';
import assert from 'node:assert/strict';
import { BIRDS, FACES, MAT, EGG_COST, ROWS } from '../apps/board-game-sim/games/wingspan/rules.js';
import { ROLLS, chance, fromFresh, bestTake, needCounts } from '../apps/board-game-sim/games/wingspan/feeder.js';
import { firstMoves } from '../apps/board-game-sim/games/wingspan/turns.js';
import { dealWorth, dealFeed, dealLast, worthOf } from '../apps/board-game-sim/games/wingspan/levels.js';
import { makeRng } from '../apps/board-game-sim/sim/rng.js';

test('the dice chances cover all 7,776 rolls', () => {
  assert.equal(ROLLS.length, 252);
  assert.ok(Math.abs(ROLLS.reduce((s, r) => s + r.p, 0) - 1) < 1e-12);
});

test('one food, one die, matches the sum done by hand', () => {
  // No bug among five dice: (4/6)^5. Four of those 7,776 rolls show one face, so roll again.
  assert.ok(Math.abs(fromFresh([0], 1) - (1 - (4 / 6) ** 5) / (1 - 4 / 7776)) < 1e-12);
  assert.ok(Math.abs(fromFresh([2], 1) - (1 - (5 / 6) ** 5) / (1 - 5 / 7776)) < 1e-12);
});

/** Take food from real dice following the advice; true if the bird got fed. */
function gather(foods, picks, rng) {
  const need = needCounts(foods);
  const roll = () => {
    const d = [0, 0, 0, 0, 0, 0];
    for (let i = 0; i < 5; i++) d[Math.floor(rng() * 6)]++;
    return d;
  };
  let dice = roll();
  while (need.some(Boolean)) {
    if (!picks) return false;
    if (!dice.some(Boolean)) dice = roll();
    const take = bestTake(dice, need, picks);
    if (take.reroll) {
      assert.equal(dice.filter(Boolean).length, 1, 'rolls again only when one face shows');
      if (!chance(dice, need, picks)) return false;
      dice = roll();
      continue;
    }
    assert.ok(dice[take.face] > 0);
    if (take.food !== null) {
      assert.ok(FACES[take.face].includes(take.food));
      need[take.food]--;
    }
    dice[take.face]--;
    picks--;
  }
  return true;
}

test('feeder chances match 100,000 tries with real dice', () => {
  const rng = makeRng(17);
  for (const [foods, picks] of [[[2], 2], [[2, 2], 2], [[0, 3], 3], [[2, 2, 4], 3]]) {
    const p = fromFresh(foods, picks);
    let fed = 0;
    const tries = 100_000;
    for (let i = 0; i < tries; i++) if (gather(foods, picks, rng)) fed++;
    assert.ok(Math.abs(fed / tries - p) < 4 * Math.sqrt((p * (1 - p)) / tries), `${foods} ${picks}: ${fed / tries} ${p}`);
  }
});

// A second search, written the long way: eggs are kept bird by bird and every
// single egg is placed or paid from a chosen bird.
function slow(state) {
  const eggsOn = [{ cap: state.eggs, n: state.eggs }, { cap: state.room, n: 0 }];
  const memo = new Map();
  const score = (nests) => nests.reduce((s, b) => s + b.n, 0);
  const lay = (nests, count) => {
    const next = nests.map((b) => ({ ...b }));
    for (const b of next) while (count && b.n < b.cap) { b.n++; count--; }
    return next;
  };
  const pay = (nests, count) => {
    const next = nests.map((b) => ({ ...b }));
    for (const b of [...next].reverse()) while (count && b.n) { b.n--; count--; }
    return next;
  };
  const go = (s, nests) => {
    if (!s.actions) return 0;
    const key = JSON.stringify([s.actions, s.rows, s.food, s.dice, s.hand.map((b) => b.name), nests]);
    if (memo.has(key)) return memo.get(key);
    let best = 0;
    const before = score(nests);
    for (const bird of s.hand) {
      const row = s.rows[bird.row];
      const cost = EGG_COST[row.birds];
      const food = s.food.slice();
      if (cost === undefined || before < cost || !bird.food.every((f) => --food[f] >= 0)) continue;
      const rows = { ...s.rows, [bird.row]: { ...row, birds: row.birds + 1, ...(bird.power ? { [bird.power]: row[bird.power] + 1 } : {}) } };
      const paid = [...pay(nests, cost), { cap: bird.cap, n: 0 }];
      best = Math.max(best, bird.points - cost + go({ ...s, actions: s.actions - 1, rows, food, hand: s.hand.filter((b) => b !== bird) }, paid));
    }
    for (const name of ROWS) {
      const row = s.rows[name];
      let after = name === 'grass' ? lay(nests, MAT.grass[row.birds]) : nests;
      after = lay(after, row.egg);
      const gained = score(after) - before + row.tuck + row.cache;
      const next = { ...s, actions: s.actions - 1 };
      if (name !== 'forest') {
        best = Math.max(best, gained + go(next, after));
        continue;
      }
      const take = (dice, food, left) => {
        if (!left || !dice.some(Boolean)) {
          best = Math.max(best, gained + go({ ...next, dice, food }, after));
          return;
        }
        dice.forEach((n, face) => {
          if (!n) return;
          for (const f of FACES[face]) take(dice.map((x, k) => (k === face ? x - 1 : x)), food.map((x, k) => (k === f ? x + 1 : x)), left - 1);
        });
      };
      take(s.dice, s.food, MAT.forest[row.birds]);
    }
    memo.set(key, best);
    return best;
  };
  return go(state, eggsOn);
}

test('the last-actions search matches a second search on 60 positions', () => {
  const rng = makeRng(23);
  for (let i = 0; i < 60; i++) {
    const { state } = dealLast(rng);
    const list = firstMoves(state);
    assert.equal(list[0].total, slow(state), JSON.stringify(state));
    assert.ok(list.length >= 3 && list[0].total - list[1].total >= 1);
    assert.equal(list[0].line.length, 3);
  }
});

test('the two shorter levels deal questions with one answer', () => {
  const rng = makeRng(5);
  let powers = 0;
  for (let i = 0; i < 200; i++) {
    const q = dealWorth(rng);
    const [a, b] = q.birds.map((bird) => worthOf(bird, q.uses));
    assert.notEqual(a, b);
    assert.equal(q.birds[0].row, q.birds[1].row);
    if (q.birds[a > b ? 0 : 1].power) powers++;
  }
  assert.ok(powers > 60 && powers < 140, `${powers} of 200 favour the working bird`);
  for (let i = 0; i < 50; i++) {
    const q = dealFeed(rng);
    const [a, b] = q.birds.map((bird) => fromFresh(bird.food, q.picks));
    assert.ok(Math.abs(a - b) >= 0.06);
  }
  assert.equal(new Set(BIRDS.map((b) => b.name)).size, BIRDS.length);
});
