import test from 'node:test';
import assert from 'node:assert/strict';
import { drawOf, completeChance } from '../apps/board-game-sim/games/holdem/engine.js';
import { parseCards } from '../apps/board-game-sim/games/cribbage/cards.js';

const hand = (text) => parseCards(text);

test('a clean flush draw has 9 cards and an open-ended straight draw 8', () => {
  const flush = drawOf(hand('AH 8H'), hand('KH 4H 9S'));
  assert.deepEqual([flush.kind, flush.outs, flush.unseen, flush.toCome], ['flush', 9, 47, 2]);
  const straight = drawOf(hand('9C 8D'), hand('7H 6S 2C'));
  assert.deepEqual([straight.kind, straight.outs, straight.toCome], ['straight', 8, 2]);
  assert.equal(drawOf(hand('9C 8D'), hand('7H 6S 2C KD')).unseen, 46);
});

test('hands that are not one clean draw are turned away', () => {
  assert.equal(drawOf(hand('AH 8H'), hand('KH 4S 9S')), null); // nothing to draw to
  assert.equal(drawOf(hand('AH KH'), hand('AS 4H 9H')), null); // already a pair
  assert.equal(drawOf(hand('9H 8H'), hand('7H 6H 2C')), null); // both draws at once
  assert.equal(drawOf(hand('AC 2D'), hand('9H 8H 7H 6H')), null); // the draw is the table's
});

test('the chance of completing matches counting every way the cards can fall', () => {
  for (const [outs, unseen] of [[9, 47], [8, 47]]) {
    let hit = 0;
    let all = 0;
    for (let a = 0; a < unseen; a++) {
      for (let b = a + 1; b < unseen; b++) {
        all++;
        if (a < outs || b < outs) hit++;
      }
    }
    assert.ok(Math.abs(completeChance(outs, unseen, 2) - hit / all) < 1e-12);
  }
  assert.equal(completeChance(9, 46, 1), 9 / 46);
});
