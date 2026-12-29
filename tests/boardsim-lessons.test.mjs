// The first lessons and the practice levels: every right answer is checked here
// against the rules counted again, and every level deals what it says it asks.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeRng } from '../apps/board-game-sim/sim/rng.js';
import { rankOf, valueOfRank } from '../apps/board-game-sim/games/cribbage/cards.js';
import { splitValues } from '../apps/board-game-sim/games/cribbage/discard.js';
import { pegPoints } from '../apps/board-game-sim/games/cribbage/peg.js';
import { pegTable } from '../apps/board-game-sim/games/cribbage/engine.js';
import { advance } from '../apps/board-game-sim/games/cribbage/opponent.js';
import { THROW_LEVELS, PEG_LEVELS, dealThrowLevel, dealPegLevel, throwFeatures, throwIdea, pegIdea, gamesIn100 } from '../apps/board-game-sim/games/cribbage/lessons.js';
import { BASICS } from '../apps/board-game-sim/games/shared/basics.js';

const subsets = (n) => Array.from({ length: (1 << n) - 1 }, (_, m) => Array.from({ length: n }, (_, i) => i).filter((i) => ((m + 1) >> i) & 1));
const rights = (step) => subsets(step.items.length).filter((p) => (step.multi || p.length === 1) && step.check(p).state === 'right');

test('every step of every first lesson can be answered, and wrongly too', () => {
  for (const [game, steps] of Object.entries(BASICS)) {
    for (const step of steps) {
      assert.ok(rights(step).length >= 1, `${game}: ${step.title}`);
      const wrong = subsets(step.items.length).filter((p) => (step.multi || p.length === 1) && step.check(p).state === 'wrong');
      assert.ok(wrong.length >= 1, `${game}: ${step.title} can be got wrong`);
      assert.equal(step.check([]).state, 'more');
    }
  }
});

test('the counting lessons accept exactly the fifteens, the pair and the run', () => {
  const [, fifteen, pair, run, easy, count] = BASICS['cribbage-throw'];
  for (const p of rights(fifteen)) assert.equal(p.reduce((s, i) => s + valueOfRank(rankOf(fifteen.items[i].card)), 0), 15);
  assert.equal(rights(fifteen).length, 2); // five and king; five, eight and two
  assert.deepEqual(rights(pair), [[1, 2]]);
  assert.deepEqual(rights(run).map((p) => p.map((i) => rankOf(run.items[i].card) + 1).sort((a, b) => a - b)), [[3, 4, 5]]);
  // 4-5-5-6 with a jack cut: four fifteens, a pair and two runs of three.
  assert.equal(easy.items[rights(easy)[0][0]].text, '4'); // five-king and a pair
  assert.equal(count.items[rights(count)[0][0]].text, '16');
});

test('each throwing level deals a hand that asks its question', () => {
  const rng = makeRng(31);
  const top = (list, key) => list.reduce((a, b) => (b[key] > a[key] ? b : a));
  const rich = (s) => { const f = throwFeatures(s.thrown); return f.five || f.pair || f.fifteen; };
  for (let n = 0; n < 150; n++) {
    for (const level of THROW_LEVELS) {
      const deal = dealThrowLevel(level.id, rng);
      assert.equal(new Set(deal.cards).size, 6);
      const all = splitValues(deal.cards, deal.dealer);
      const best = top(all, 'total');
      if (level.id === 'count') assert.deepEqual(best.thrown, top(all, 'hand').thrown);
      if (level.id === 'feed') assert.ok(deal.dealer && rich(best));
      if (level.id === 'starve') assert.ok(!deal.dealer && !rich(best) && best.total > top(all, 'hand').total);
      if (level.id === 'flip') assert.notDeepEqual(best.thrown, top(splitValues(deal.cards, !deal.dealer), 'total').thrown);
      if (level.id === 'late') assert.ok(deal.me >= 100 && deal.them >= 100 && deal.me <= 120 && deal.them <= 120);
    }
  }
});

test('each pegging level opens on the decision it names', () => {
  const rng = makeRng(32);
  for (let n = 0; n < 150; n++) {
    for (const level of PEG_LEVELS) {
      const { hand, dealer } = dealPegLevel(level.id, rng);
      const events = advance(hand, { dealer, events: [] });
      const table = pegTable({ keep: hand.keep, dealer, events });
      assert.equal(table.turn, 0);
      assert.ok(table.legal.length > 1 || level.id === 'lead');
      const after = (r) => table.count + valueOfRank(r);
      if (level.id === 'lead') assert.ok(table.count === 0 && table.mine.some((r) => r < 4) && table.mine.some((r) => r === 4 || r >= 9));
      if (level.id === 'take') assert.ok(table.legal.some((r) => pegPoints([...table.stack, r], after(r)) > 0));
      if (level.id === 'setup') assert.ok(table.legal.some((r) => after(r) === 5 || after(r) === 21));
    }
  }
});

test('an idea is only offered when the better choice shows it', () => {
  const row = (thrown, hand, cribNet) => ({ thrown, hand: { mean: hand }, cribNet });
  // Cards: 4 is the five of spades, 0 the ace, 12 the king, 8 the nine.
  assert.match(throwIdea(row([4, 0], 6, -5), row([12, 8], 6, -3), false), /fives out of their crib/);
  assert.equal(throwIdea(row([12, 8], 6, -3), row([12, 8], 6, -3), false), '');
  assert.doesNotMatch(throwIdea(row([4, 0], 6, -5), row([4, 12], 6, -3), false), /fives out/);
  const card = (r, count, now = 0, scores = 0.2) => ({ r, count, now, scores });
  assert.match(pegIdea(card(4, 5), card(2, 3), 0), /count at 5/);
  assert.match(pegIdea(card(9, 10), card(1, 2), 0), /under five/);
  assert.match(pegIdea(card(2, 13), card(4, 15, 2), 10), /Take the points/);
  assert.equal(pegIdea(card(6, 17), card(7, 18), 10), '');
});

test('a gap in win chance is said as games in a hundred', () => {
  assert.equal(gamesIn100(0.004), 'under 1 game in 100');
  assert.equal(gamesIn100(0.012), 'about 1 game in 100');
  assert.equal(gamesIn100(0.047), 'about 5 games in 100');
});
