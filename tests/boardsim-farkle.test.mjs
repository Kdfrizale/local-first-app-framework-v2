// Farkle's numbers, each checked a second way.
import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_RULES, scoreSet, keepsOf, rollTable, farkleChance, heldTotals } from '../apps/board-game-sim/games/farkle/rules.js';
import { solveTurn, solveReach, choices, CAP } from '../apps/board-game-sim/games/farkle/solve.js';
import { dealBank, dealKeep, dealLast, levelRules, rollDice } from '../apps/board-game-sim/games/farkle/levels.js';
import { makeRng } from '../apps/board-game-sim/sim/rng.js';

const rng = () => {
  const r = makeRng(99);
  return typeof r === 'function' ? r : () => r.next();
};

test('single dice, groups and whole-hand combinations score as the table says', () => {
  const points = (dice, rules) => scoreSet(dice, rules)?.points ?? null;
  assert.deepEqual([[1], [5], [2], [1, 5], [1, 1], [5, 5]].map((d) => points(d)), [100, 50, null, 150, 200, 100]);
  assert.deepEqual([1, 2, 3, 4, 5, 6].map((f) => points([f, f, f])), [1000, 200, 300, 400, 500, 600]);
  assert.deepEqual([4, 5, 6].map((n) => points(Array(n).fill(2))), [1000, 2000, 3000]);
  assert.equal(points([2, 2, 2, 2], { ...DEFAULT_RULES, kinds: 'double' }), 400);
  assert.equal(points([1, 1, 1], { ...DEFAULT_RULES, threeOnes: 300 }), 300);
  assert.equal(points([1, 2, 3, 4, 5, 6]), 1500);
  assert.equal(points([2, 2, 3, 3, 4, 4]), 1500);
  assert.equal(points([2, 2, 3, 3, 4, 4], { ...DEFAULT_RULES, threePairs: 0 }), null);
  assert.equal(points([2, 2, 2, 3, 3, 3]), 2500);
  assert.equal(points([2, 2, 2, 3]), null); // a die that does not count spoils the set
  assert.equal(points([1, 1, 1, 1]), 1100); // worth more as three 1s and a 1
});

// A second scorer: peel one scoring group at a time off the dice, in every way.
function peel(dice, rules) {
  if (!dice.length) return 0;
  const count = (f) => dice.filter((d) => d === f).length;
  const without = (f, n) => {
    let left = n;
    return dice.filter((d) => !(d === f && left && left--));
  };
  let best = -Infinity;
  if (count(1)) best = Math.max(best, 100 + peel(without(1, 1), rules));
  if (count(5)) best = Math.max(best, 50 + peel(without(5, 1), rules));
  for (let f = 1; f <= 6; f++) {
    for (let n = 3; n <= count(f); n++) {
      const three = f === 1 ? rules.threeOnes : f * 100;
      const value = n === 3 ? three : rules.kinds === 'double' ? three * 2 ** (n - 3) : (n - 3) * 1000;
      best = Math.max(best, value + peel(without(f, n), rules));
    }
  }
  if (dice.length === 6) {
    const groups = [1, 2, 3, 4, 5, 6].map(count).filter(Boolean).sort().join();
    if (groups === '1,1,1,1,1,1') best = Math.max(best, rules.straight);
    if (groups === '2,2,2' && rules.threePairs) best = Math.max(best, rules.threePairs);
    if (groups === '3,3') best = Math.max(best, rules.twoTriplets);
    if (groups === '2,4' && rules.fourPair) best = Math.max(best, rules.fourPair);
  }
  return best;
}

test('for every possible roll, the keeps match the second scorer under each house rule', () => {
  const variants = [DEFAULT_RULES, { ...DEFAULT_RULES, threeOnes: 300, threePairs: 750 }, { ...DEFAULT_RULES, kinds: 'double', threePairs: 0 }, { ...DEFAULT_RULES, threeOnes: 300, fourPair: 1500 }];
  for (const rules of variants) {
    for (let n = 1; n <= 6; n++) {
      let total = 0;
      for (const { dice, p, keeps } of rollTable(rules)[n]) {
        total += p;
        const slow = new Map();
        for (let mask = 1; mask < 1 << n; mask++) {
          const set = dice.filter((_, i) => mask & (1 << i));
          const value = peel(set, rules);
          if (value > 0) slow.set(set.length, Math.max(value, slow.get(set.length) ?? 0));
        }
        assert.deepEqual(keeps, [...slow].sort((a, b) => a[0] - b[0]), dice.join());
      }
      assert.ok(Math.abs(total - 1) < 1e-12);
    }
  }
});

test('the chance of scoring nothing is the published figure for each number of dice', () => {
  const known = [4 / 6, 16 / 36, 60 / 216, 204 / 1296, 600 / 7776, 1080 / 46656];
  known.forEach((p, i) => assert.ok(Math.abs(farkleChance(i + 1) - p) < 1e-12, `${i + 1} dice`));
});

test('the turn values hold up against playing every ordered roll out, one by one', () => {
  const rules = { ...DEFAULT_RULES, entry: 0 };
  const turn = solveTurn(rules);
  // Check the value at one and two rolls' depth by hand: roll every ordered set
  // of dice and take the best follow-on the solver reports.
  for (const [held, n] of [[0, 1], [0, 3], [300, 2], [1000, 4], [0, 6], [2500, 5]]) {
    let total = 0;
    for (let code = 0; code < 6 ** n; code++) {
      const dice = Array.from({ length: n }, (_, i) => 1 + (Math.floor(code / 6 ** i) % 6));
      const list = keepsOf(dice, rules);
      total += list.length ? Math.max(...list.map((k) => turn.best(held + k.points, n - k.used || 6))) : 0;
    }
    assert.ok(Math.abs(total / 6 ** n - turn.roll(held, n)) < 1e-9, `${held} with ${n}`);
  }
});

test('playing by the advice scores the promised average in 200,000 turns', () => {
  const rules = { ...DEFAULT_RULES, entry: 0 };
  const turn = solveTurn(rules);
  const random = rng();
  const table = rollTable(rules);
  const keepsByRoll = table.map((rolls) => new Map(rolls.map((r) => [r.dice.join(''), r.keeps])));
  let sum = 0;
  let squares = 0;
  const turns = 200_000;
  for (let t = 0; t < turns; t++) {
    let held = 0;
    let n = 6;
    for (;;) {
      const dice = rollDice(n, random).sort((a, b) => a - b);
      const keeps = keepsByRoll[n].get(dice.join(''));
      if (!keeps.length) {
        held = 0;
        break;
      }
      let pick = null;
      for (const [used, points] of keeps) {
        const value = turn.best(held + points, n - used || 6);
        if (!pick || value > pick.value) pick = { used, points, value };
      }
      held += pick.points;
      n = n - pick.used || 6;
      if (turn.bank(held, n)) break;
    }
    sum += held;
    squares += held * held;
  }
  const mean = sum / turns;
  const error = Math.sqrt((squares / turns - mean * mean) / turns);
  assert.ok(Math.abs(mean - turn.roll(0, 6)) < 4 * error, `${mean} ${turn.roll(0, 6)} ±${error}`);
});

test('there is one line per dice count: below it rolling is better, from it banking is', () => {
  for (const rules of [{ ...DEFAULT_RULES, entry: 0 }, { ...DEFAULT_RULES, entry: 0, kinds: 'double' }]) {
    const turn = solveTurn(rules);
    for (let n = 1; n <= 6; n++) {
      const line = turn.stopAt(n);
      assert.ok(line < CAP / 1.3, `the cap is far above the line for ${n}`);
      for (let s = 50; s <= line + 3000; s += 50) assert.equal(turn.bank(s, n), s >= line, `${s} with ${n}`);
    }
  }
});

test('under the boxed game’s table a turn is worth the figure published by an outside author', () => {
  // possiblywrong.wordpress.com, "Analysis of Farkle" (2013): 542.063 points.
  const boxed = { ...DEFAULT_RULES, threeOnes: 300, fourPair: 1500, entry: 0 };
  assert.equal(solveTurn(boxed).roll(0, 6).toFixed(3), '542.063');
});

test('a level never shows a total its set-aside dice cannot make', () => {
  const rules = levelRules(DEFAULT_RULES);
  const totals = heldTotals(rules);
  assert.deepEqual(totals[1], [50, 100]);
  assert.deepEqual(totals[2], [100, 150, 200]);
  const random = rng();
  for (let i = 0; i < 500; i++) {
    const bank = dealBank(DEFAULT_RULES, random);
    assert.ok(totals[6 - bank.n].includes(bank.held), `${bank.held} with ${bank.n} to roll`);
    if (i < 100) {
      const keep = dealKeep(DEFAULT_RULES, random);
      assert.ok(totals[6 - keep.dice.length].includes(keep.held), `${keep.held} with ${keep.dice.length} dice`);
    }
  }
});

test('you cannot bank before you are on the board', () => {
  const turn = solveTurn(DEFAULT_RULES);
  assert.equal(turn.bank(450, 1), false);
  assert.equal(turn.bank(500, 1), true);
});

test('the chance of reaching a target matches playing for it 100,000 times', () => {
  const rules = { ...DEFAULT_RULES, entry: 0 };
  const need = 800;
  const reach = solveReach(rules, need);
  const random = rng();
  let wins = 0;
  const games = 100_000;
  for (let g = 0; g < games; g++) {
    let left = need;
    let n = 6;
    while (left > 0) {
      const dice = rollDice(n, random);
      const keeps = keepsOf(dice, rules);
      if (!keeps.length) break;
      const best = choices(dice, keeps, need - left, { reach, need })[0];
      left -= best.points;
      n = best.next;
    }
    if (left <= 0) wins++;
  }
  const p = reach.chance(need, 6);
  assert.ok(Math.abs(wins / games - p) < 4 * Math.sqrt((p * (1 - p)) / games), `${wins / games} ${p}`);
});

test('every level deals a real question', () => {
  const random = rng();
  const rules = levelRules(DEFAULT_RULES);
  const turn = solveTurn(rules);
  let banks = 0;
  let traps = 0;
  for (let i = 0; i < 200; i++) {
    const b = dealBank(DEFAULT_RULES, random);
    assert.ok(b.held >= 50 && b.n >= 1 && b.n <= 3);
    if (turn.bank(b.held, b.n)) banks++;
    const k = dealKeep(DEFAULT_RULES, random);
    const list = choices(k.dice, keepsOf(k.dice, rules), k.held, { turn });
    assert.ok(list.length >= 2 && list[0].value - list[1].value >= 20);
    if (list[0].points < Math.max(...list.map((c) => c.points))) traps++;
  }
  assert.ok(banks > 60 && banks < 140, `${banks} of 200 are banks`);
  assert.ok(traps > 70 && traps < 170, `${traps} of 200 keep fewer points`);
  for (let i = 0; i < 30; i++) {
    const q = dealLast(DEFAULT_RULES, random);
    assert.ok(keepsOf(q.dice, rules).every((k) => k.points < q.need));
  }
});
