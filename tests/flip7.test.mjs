import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scoreOf, breakdown, tally } from '../apps/flip7/model.js';

const cards = (numbers, plus = [], x2 = false) => ({ kind: 'cards', numbers, plus, x2 });
const total = (points) => ({ kind: 'total', points });
const seats = [{ id: 'a', name: 'Ana' }, { id: 'b', name: 'Ben' }, { id: 'c', name: 'Cy' }];
const game = { target: 200, seats };
const rows = (...rounds) => rounds.flatMap((hands, i) =>
  Object.entries(hands).map(([seat, entry]) => ({ round: i + 1, seat, entry })));

test('x2 doubles only the number cards, then plus cards, then the Flip 7 bonus', () => {
  assert.equal(scoreOf(cards([3, 7, 12])), 22);
  assert.equal(scoreOf(cards([3, 7, 12], [4, 10], true)), 58);
  assert.equal(scoreOf(cards([0, 1, 2, 3, 4, 5, 6], [2], true)), 21 * 2 + 2 + 15);
  assert.equal(breakdown(cards([12, 3], [4], true)), '(3 + 12) × 2 + 4');
});

test('zero counts toward the seven but is worth nothing', () => {
  assert.equal(scoreOf(cards([0, 1, 2, 3, 4, 5])), 15);
  assert.equal(scoreOf(cards([0, 1, 2, 3, 4, 5, 6])), 36);
});

test('a bust is nothing, plus cards alone count, typed totals are kept in range', () => {
  assert.equal(scoreOf({ kind: 'bust' }), 0);
  assert.equal(scoreOf(cards([], [6])), 6);
  assert.equal(scoreOf(cards([], [], true)), 0);
  assert.equal(scoreOf(total(47)), 47);
  assert.equal(scoreOf(total(-3)), 0);
  assert.equal(scoreOf(total('junk')), 0);
});

test('a round is complete once everyone has an entry, and the deal passes on', () => {
  let state = tally(game, []);
  assert.deepEqual([state.current, state.dealer.id, state.waiting.length], [1, 'a', 3]);
  state = tally(game, rows({ a: total(20), b: { kind: 'bust' } }));
  assert.deepEqual([state.current, state.dealer.id, state.waiting.map((s) => s.id)], [1, 'a', ['c']]);
  state = tally(game, rows({ a: total(20), b: { kind: 'bust' }, c: total(5) }));
  assert.deepEqual([state.current, state.dealer.id, state.totals.get('a')], [2, 'b', 20]);
});

test('reaching the target wins only when the round is finished', () => {
  let state = tally(game, rows({ a: total(150), b: total(10), c: total(10) }, { a: total(60) }));
  assert.equal(state.winner, null);
  state = tally(game, rows({ a: total(150), b: total(10), c: total(10) }, { a: total(60), b: total(1), c: total(1) }));
  assert.equal(state.winner.id, 'a');
  assert.equal(state.current, 2);
  assert.equal(state.dealer, null);
});

test('the highest score wins, not the first to the target', () => {
  const state = tally(game, rows({ a: total(201), b: total(230), c: total(10) }));
  assert.equal(state.winner.id, 'b');
});

test('a tie for the lead plays on until someone is ahead', () => {
  let state = tally(game, rows({ a: total(205), b: total(205), c: total(10) }));
  assert.deepEqual([state.winner, state.tiedAtTarget, state.current], [null, true, 2]);
  state = tally(game, rows({ a: total(205), b: total(205), c: total(10) }, { a: total(1), b: total(2), c: total(3) }));
  assert.equal(state.winner.id, 'b');
});

test('late joiners owe nothing for earlier rounds; leavers are not waited for and cannot win', () => {
  const late = { target: 200, seats: [...seats, { id: 'd', name: 'Di', from: 2 }] };
  let state = tally(late, rows({ a: total(5), b: total(5), c: total(5) }));
  assert.equal(state.current, 2);
  assert.equal(state.waiting.length, 4);
  const left = { target: 200, seats: [{ ...seats[0], left: true }, seats[1], seats[2]] };
  state = tally(left, rows({ a: total(300), b: total(210), c: total(5) }));
  assert.equal(state.winner.id, 'b');
});
