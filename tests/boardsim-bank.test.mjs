import test from 'node:test';
import assert from 'node:assert/strict';
import { BANK } from '../apps/board-game-sim/games/kings-cribbage/guard-bank.js';
import { SAMPLE, boardAfter } from '../apps/board-game-sim/games/kings-cribbage/sample.js';
import { judge } from '../apps/board-game-sim/games/kings-cribbage/moves.js';
import { typeOf, remaining } from '../apps/board-game-sim/games/kings-cribbage/tiles.js';
import engine from '../apps/board-game-sim/games/kings-cribbage/engine.js';

test('half the stored puzzles favour the bigger turn and half the smaller', () => {
  const smaller = BANK.filter(({ choices: [big, small] }) => small.points - small.mean > big.points - big.mean);
  assert.equal(smaller.length * 2, BANK.length);
  assert.ok(smaller.length >= 8);
});

test('every stored puzzle is legal and its numbers are the worked-out ones', () => {
  for (const { turns, hand, choices } of BANK) {
    const board = boardAfter(turns);
    const held = hand.map(([t, c]) => ({ t, c }));
    const left = remaining(board.filter(Boolean).map((p) => ({ t: typeOf(p.v), c: p.c })), held);
    assert.ok(left.every((n) => n >= 0));
    const [big, small] = choices;
    assert.ok(small.points < big.points && small.mean < big.mean);
    for (const choice of choices) {
      const tiles = choice.tiles.map(([at, v, c]) => ({ at, v, c }));
      const spare = held.slice();
      for (const tile of tiles) {
        const i = spare.findIndex((t) => t.t === typeOf(tile.v) && t.c === tile.c);
        assert.ok(i >= 0, 'the turn uses tiles in the hand');
        spare.splice(i, 1);
      }
      const result = judge(board, SAMPLE.size, tiles);
      assert.ok(result.ok, result.reason);
      assert.equal(result.points, choice.points);
      const after = board.slice();
      for (const t of tiles) after[t.at] = { v: t.v, c: t.c };
      assert.ok(Math.abs(engine.exact.replies({ board: after, size: SAMPLE.size, left }).mean - choice.mean) < 1e-9);
    }
  }
});
