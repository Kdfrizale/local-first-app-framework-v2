// The island game's numbers, each checked a second way.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CORNERS, HEXES, COSTS, NUMBERS, TERRAIN_COUNTS, randomBoard, clear, ways } from '../apps/board-game-sim/games/catan/rules.js';
import { production, perThirtySix, rollsToBuild, chanceWithin, affords, ratesFor } from '../apps/board-game-sim/games/catan/odds.js';
import { pips, dealMost, dealSecond } from '../apps/board-game-sim/games/catan/levels.js';
import { makeRng } from '../apps/board-game-sim/sim/rng.js';

test('the board has 19 hexes, 54 corners and 72 edges, and the standard pieces', () => {
  assert.equal(HEXES.length, 19);
  assert.equal(CORNERS.length, 54);
  assert.equal(CORNERS.reduce((s, c) => s + c.next.size, 0) / 2, 72);
  assert.equal(CORNERS.reduce((s, c) => s + c.hexes.length, 0), 19 * 6);
  assert.equal(NUMBERS.length, 18);
  assert.equal(TERRAIN_COUNTS.reduce((a, b) => a + b), 19);
  const rng = makeRng(4);
  for (let i = 0; i < 100; i++) {
    const board = randomBoard(rng);
    assert.deepEqual(board.map(([t]) => t).reduce((c, t) => (c[t]++, c), [0, 0, 0, 0, 0, 0]), TERRAIN_COUNTS);
    assert.deepEqual(board.map(([, n]) => n).filter(Boolean).sort((a, b) => a - b), NUMBERS);
    const red = board.flatMap(([, n], h) => (n === 6 || n === 8 ? [h] : []));
    for (const a of red) for (const b of red) assert.ok(a === b || Math.hypot(HEXES[a].x - HEXES[b].x, HEXES[a].y - HEXES[b].y) > 2);
  }
});

test('dice odds and earnings match all 36 rolls counted one by one', () => {
  for (let n = 2; n <= 12; n++) {
    let count = 0;
    for (let a = 1; a <= 6; a++) for (let b = 1; b <= 6; b++) if (a + b === n) count++;
    assert.equal(ways(n), count);
  }
  const rng = makeRng(8);
  for (let i = 0; i < 50; i++) {
    const board = randomBoard(rng);
    const mine = [Math.floor(rng() * 54)];
    const got = [0, 0, 0, 0, 0];
    for (let a = 1; a <= 6; a++) {
      for (let b = 1; b <= 6; b++) {
        for (const h of CORNERS[mine[0]].hexes) if (board[h][1] === a + b) got[board[h][0]]++;
      }
    }
    assert.deepEqual(perThirtySix(production(board, mine)), got);
    assert.equal(got.reduce((x, y) => x + y), pips(board, mine[0]));
  }
});

// Roll real dice and trade only at the end, when it completes the purchase.
function play(board, mine, cost, rates, rng) {
  const have = [0, 0, 0, 0, 0];
  for (let rolls = 1; ; rolls++) {
    const n = 2 + Math.floor(rng() * 6) + Math.floor(rng() * 6);
    for (const c of mine) for (const h of CORNERS[c].hexes) if (board[h][1] === n) have[board[h][0]]++;
    // Spend: what is held counts, and each full set of spare cards buys one missing.
    let short = 0;
    let buys = 0;
    have.forEach((k, r) => {
      short += Math.max(0, cost[r] - k);
      buys += Math.floor(Math.max(0, k - cost[r]) / rates[r]);
    });
    if (buys >= short) return rolls;
    if (rolls > 5000) return Infinity;
  }
}

test('the wait to build matches 100,000 games of rolling real dice', () => {
  const rng = makeRng(21);
  const board = randomBoard(makeRng(5));
  const best = CORNERS.map((_, c) => c).sort((a, b) => pips(board, b) - pips(board, a));
  const first = best[0];
  const second = best.find((c) => clear(c, [first]));
  for (const [cost, port] of [['settlement', null], ['city', 'any'], ['card', 4]]) {
    const rates = ratesFor(port);
    const prod = production(board, [first, second]);
    const exact = rollsToBuild(prod, COSTS[cost], rates);
    const within = chanceWithin(prod, COSTS[cost], 8, rates);
    let sum = 0;
    let squares = 0;
    let soon = 0;
    const games = 100_000;
    for (let g = 0; g < games; g++) {
      const n = play(board, [first, second], COSTS[cost], rates, rng);
      sum += n;
      squares += n * n;
      if (n <= 8) soon++;
    }
    const mean = sum / games;
    assert.ok(Math.abs(mean - exact) < 4 * Math.sqrt((squares / games - mean * mean) / games), `${cost}: ${mean} ${exact}`);
    assert.ok(Math.abs(soon / games - within) < 4 * Math.sqrt((within * (1 - within)) / games) + 1e-9, `${cost}: ${soon / games} ${within}`);
  }
});

test('the two exact methods agree with each other', () => {
  const rng = makeRng(2);
  for (let i = 0; i < 10; i++) {
    const board = randomBoard(rng);
    const prod = production(board, [3, 30]);
    const exact = rollsToBuild(prod, COSTS.road);
    if (exact === Infinity) continue;
    // Average wait = the sum over n of the chance you are still waiting after n rolls.
    let sum = 0;
    for (let n = 0; n < 400; n++) sum += 1 - chanceWithin(prod, COSTS.road, n);
    assert.ok(Math.abs(sum - exact) < 0.01 * exact, `${sum} ${exact}`);
  }
  assert.ok(affords([0, 0, 0, 8, 3], COSTS.city, ratesFor(null)));
  assert.equal(affords([4, 0, 0, 1, 3], COSTS.city, ratesFor(null)), true);
  assert.equal(affords([3, 0, 0, 1, 3], COSTS.city, ratesFor(null)), false);
  assert.equal(rollsToBuild([], COSTS.road), Infinity);
});

test('every level deals three legal spots with one clear answer', () => {
  const rng = makeRng(13);
  let traps = 0;
  for (let i = 0; i < 40; i++) {
    const q = dealMost(rng);
    const [a, b] = q.corners.map((c) => pips(q.board, c)).sort((x, y) => y - x);
    assert.ok(a - b >= 2);
    const cost = i % 2 ? 'city' : 'settlement';
    const s = dealSecond(cost, rng);
    for (const c of s.corners) assert.ok(clear(c, [...s.mine, ...s.corners.filter((x) => x !== c)]));
    const waits = s.corners.map((c) => rollsToBuild(production(s.board, [...s.mine, c]), COSTS[cost]));
    const [best, next] = [...waits].sort((x, y) => x - y);
    assert.ok(next >= best * 1.12);
    if (pips(s.board, s.corners[waits.indexOf(best)]) < Math.max(...s.corners.map((c) => pips(s.board, c)))) traps++;
  }
  assert.ok(traps >= 12 && traps <= 32, `${traps} of 40`);
});
