// The Board Game Simulator's rules and arithmetic. The slower checks of its odds
// against a second method are in boardsim-odds.mjs (npm run test:odds).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createTally, runTrials, mergeTally, meanOf, standardError } from '../apps/board-game-sim/sim/core.js';
import { makeRng, drawToFront } from '../apps/board-game-sim/sim/rng.js';
import { GAMES } from '../apps/board-game-sim/games/index.js';
import { DECK, parseCards, rankOf, suitOf, valueOfRank } from '../apps/board-game-sim/games/cribbage/cards.js';
import { rankTable, scoreRanks, scoreShow, explainShow } from '../apps/board-game-sim/games/cribbage/score.js';
import { POLICIES, pegPoints, pegState, playOut, play, follow } from '../apps/board-game-sim/games/cribbage/peg.js';
import { analyseSplits, chooseSplit, pairIndex, SPLITS } from '../apps/board-game-sim/games/cribbage/discard.js';
import { winTable, chanceToWin, GOAL } from '../apps/board-game-sim/games/cribbage/position.js';
import { playGame, pegTable } from '../apps/board-game-sim/games/cribbage/engine.js';

const show = (hand, starter, crib) => scoreShow(...parseCards(hand), parseCards(starter)[0], crib);
const ranksOf = (text) => parseCards(text).map(rankOf);

test('known hands count correctly', () => {
  assert.equal(show('5H 5S 5D JC', '5C'), 29);
  assert.equal(show('5H 5S 5D 5C', 'JC'), 28);
  assert.equal(show('4S 4H 5D 6C', '6S'), 24);
  assert.equal(show('AS 2H 3D 4C', '5S'), 7);
  assert.equal(show('7S 8H 8D 9C', '2S'), 12);
  assert.equal(show('7S 7H 8D 8C', '9S'), 24);
  assert.equal(show('2H 4S 6D 8C', 'QH'), 0);
  assert.equal(show('3H 5H 7H 9H', 'KS'), 4 + 4);
  assert.equal(show('2H 4H 6H 8H', 'QS'), 4);
  assert.equal(show('2H 4H 6H 8H', 'QS', true), 0, 'a crib needs five of a suit');
  assert.equal(show('2H 4H 6H 8H', 'QH', true), 5);
  assert.equal(show('JH 2S 4D 6C', '8H'), 1, 'his nobs');
  for (const [hand, starter] of [['5H 5S 5D JC', '5C'], ['7S 8H 8D 9C', '2S'], ['3H 5H 7H 9H', 'KS']]) {
    assert.equal(explainShow(parseCards(hand), parseCards(starter)[0]).reduce((s, p) => s + p[1], 0), show(hand, starter));
  }
});

test('the lookup table agrees with counting every rank combination directly', () => {
  const t = rankTable();
  for (let i = 0; i < t.length; i += 1) {
    const ranks = [];
    let rest = i;
    for (let k = 0; k < 5; k++) {
      ranks.push(rest % 13);
      rest = (rest / 13) | 0;
    }
    if (ranks.every((r, k) => !k || r >= ranks[k - 1]) || i % 97 === 0) assert.equal(t[i], scoreRanks(ranks), ranks.join(','));
  }
});

test('all 12,994,800 hand and starter deals give the published spread of scores', () => {
  const counts = new Array(30).fill(0);
  for (let a = 0; a < 52; a++) {
    for (let b = a + 1; b < 52; b++) {
      for (let c = b + 1; c < 52; c++) {
        for (let d = c + 1; d < 52; d++) {
          for (let s = 0; s < 52; s++) {
            if (s !== a && s !== b && s !== c && s !== d) counts[scoreShow(a, b, c, d, s)]++;
          }
        }
      }
    }
  }
  assert.deepEqual(counts, [
    1009008, 99792, 2813796, 505008, 2855676, 697508, 1800268, 751324, 1137236, 361224,
    388740, 51680, 317340, 19656, 90100, 9168, 58248, 11196, 2708, 0,
    8068, 2496, 444, 356, 3680, 0, 0, 0, 76, 4,
  ]);
});

test('pegging points: 15, 31, pairs and runs in any order', () => {
  const points = (ranks, count) => pegPoints(ranks, count ?? ranks.reduce((s, r) => s + valueOfRank(r), 0));
  assert.equal(points(ranksOf('7S 8H')), 2);
  assert.equal(points(ranksOf('7S 7H')), 2);
  assert.equal(points(ranksOf('7S 7H 7D')), 6);
  assert.equal(points(ranksOf('2S 2H 2D 2C')), 12);
  assert.equal(points(ranksOf('4S 6H 5D')), 3 + 2, 'out of order run that also makes 15');
  assert.equal(points(ranksOf('3S 5H 4D 2C')), 4);
  assert.equal(points(ranksOf('4S 4H 5D 6C')), 3, 'the pair before does not double a run');
  assert.equal(points(ranksOf('4S 5H 4D 6C')), 3, 'the last three still make a run');
  assert.equal(points(ranksOf('6S 4H 4D 5C')), 0, 'a repeat inside the window breaks it');
  assert.equal(points(ranksOf('KS QH JD AC')), 2, '31');
});

test('go, thirty-one and last card are each awarded once', () => {
  const inOrder = (s) => s.hands[s.turn].find((r) => valueOfRank(r) <= 31 - s.count);
  // K K vs K A: 10, 20, 30, then the ace makes 31 and the king is the last card.
  const s = pegState([ranksOf('KS KH'), ranksOf('KD AC')], 0);
  playOut(s, [inOrder, inOrder], makeRng(1));
  assert.equal(s.hands[0].length + s.hands[1].length, 0);
  // Player 0: K. Player 1: K (pair 2). Player 0: K (three 6). Player 1: A to 31 (2).
  assert.deepEqual(s.pegged, [6, 4]);
  // A lone card: just the point for last card.
  const lone = pegState([ranksOf('2S'), []], 0);
  play(lone, 1);
  assert.deepEqual(lone.pegged, [1, 0]);
});

test('following a real game: go, passing and whose turn it is', () => {
  // I hold K Q 2 3, they lead. 10, 20, 30: neither can add to 30.
  const events = [{ who: 1, rank: 9 }, { who: 0, rank: 12 }, { who: 1, rank: 11 }];
  const s = follow(events, 1, { hands: [ranksOf('KS QH 9D 9C')] });
  assert.equal(s.error, '');
  assert.equal(s.turn, 1, 'I cannot play, so it is back to them to play or say go');
  const after = follow([...events, { who: 1, go: true }], 1, { hands: [ranksOf('KS QH 9D 9C')] });
  assert.equal(after.pegged[1], 1, 'they played last, so the go is theirs');
  assert.equal(after.count, 0);
  assert.equal(after.turn, 0);
  assert.equal(follow([{ who: 0, rank: 1 }], 1).error, 'The cards are out of turn.');
});

test('advisor table lists only cards that fit', () => {
  const t = pegTable({ keep: parseCards('KS QH 2D 3C'), dealer: false, events: [{ who: 0, rank: 12 }, { who: 1, rank: 12 }, { who: 0, rank: 11 }] });
  assert.equal(t.count, 30);
  assert.deepEqual(t.legal, []);
});

test('the exact discard figures match counting the long way', () => {
  const six = parseCards('5H 5S JD 6C 9S KH');
  const { rows } = analyseSplits(six, true);
  assert.equal(rows.length, 15);
  const rest = DECK.filter((c) => !six.includes(c));
  for (const row of rows) {
    const mean = rest.reduce((sum, s) => sum + scoreShow(...row.keep, s), 0) / rest.length;
    assert.ok(Math.abs(mean - row.hand.mean) < 1e-9);
    assert.ok(Math.abs(row.crib.dist.reduce((a, b) => a + b, 0) - 1) < 1e-9);
    assert.ok(Math.abs(row.hand.dist.reduce((a, b) => a + b, 0) - 1) < 1e-9);
  }
  // The crib figure against dealing it out at random with the same throwing habits.
  const row = rows.find((r) => r.thrown.join() === parseCards('5H JD').join());
  const rng = makeRng(3);
  const deck = rest.slice();
  let sum = 0;
  let n = 0;
  while (n < 40000) {
    drawToFront(deck, 7, rng);
    const theirs = deck.slice(0, 6);
    const split = chooseSplit(theirs, false);
    sum += scoreShow(...row.thrown, ...split.throw.map((i) => theirs[i]), deck[6], true);
    n++;
  }
  assert.ok(Math.abs(sum / n - row.crib.mean) < 0.1, `crib ${row.crib.mean} against ${sum / n}`);
});

test('the discard policy picks the obvious throws', () => {
  const six = parseCards('5H 5S JD QC 2S 9H');
  const split = chooseSplit(six, true);
  const thrown = split.throw.map((i) => rankOf(six[i])).sort((a, b) => a - b);
  assert.deepEqual(thrown, [1, 8], 'keep the fives with the ten-cards');
  assert.equal(SPLITS.length, 15);
  assert.equal(pairIndex(12, 12), 90);
  assert.equal(new Set(Array.from({ length: 13 }, (_, a) => Array.from({ length: 13 - a }, (_, k) => pairIndex(a, a + k))).flat()).size, 91);
});

test('the board-position table is a sane set of chances', () => {
  const W = winTable();
  assert.ok(W.every((v) => v >= 0 && v <= 1));
  for (let them = 0; them < GOAL; them += 13) {
    for (let me = 1; me < GOAL; me += 1) {
      assert.ok(chanceToWin(me, them, true) >= chanceToWin(me - 1, them, true) - 0.04, `points ahead should not hurt at ${me}-${them}`);
    }
  }
  assert.ok(chanceToWin(115, 60, false) > 0.99);
  assert.ok(Math.abs(chanceToWin(0, 0, true) + chanceToWin(0, 0, false) - 1) < 1e-9);
});

test('the board-position table agrees with playing whole games', () => {
  const player = { discard: 'crib', peg: 'careful' };
  const rng = makeRng(5);
  const deals = makeRng(9);
  let wins = 0;
  const games = 4000;
  for (let i = 0; i < games; i++) if (playGame([player, player], deals, rng, 0).winner === 0) wins++;
  assert.ok(Math.abs(wins / games - chanceToWin(0, 0, true)) < 0.03);
});

test('careful pegging beats grabbing points, which beats playing anything', () => {
  const [sim, careful] = [GAMES.cribbage.sims.lab, POLICIES.careful];
  assert.equal(typeof careful, 'function');
  const edge = (a, b) => meanOf(runTrials(sim({ a: { discard: 'crib', peg: a }, b: { discard: 'crib', peg: b } }), 1500, makeRng(11)), 0);
  assert.ok(edge('careful', 'greedy') > 0.52);
  assert.ok(edge('greedy', 'random') > 0.6);
});

test('tallies merge, and the margin reflects paired differences', () => {
  const sim = { options: 2, metrics: 0, trial(rng, out) { const x = rng(); out.value[0] = x; out.value[1] = x + 0.1; return true; } };
  const whole = runTrials(sim, 2000, makeRng(1));
  assert.ok(Math.abs(meanOf(whole, 1) - meanOf(whole, 0) - 0.1) < 1e-9);
  assert.ok(standardError(whole, 0) > 0.005);
  assert.ok(standardError(whole, 1, 0) < 1e-6, 'same worlds, so the difference is certain');
  const rng = makeRng(1);
  const merged = mergeTally(runTrials(sim, 700, rng), runTrials(sim, 1300, rng));
  assert.ok(Math.abs(meanOf(merged, 0) - meanOf(whole, 0)) < 1e-12);
  assert.equal(createTally(3, 2).m.length, 6);
});

test('every registered game gives the shared simulator what it needs', () => {
  for (const [id, game] of Object.entries(GAMES)) {
    assert.equal(game.id, id);
    // A game whose every question can be counted exactly needs no sampled ones.
    assert.ok(Object.keys(game.sims).length + Object.keys(game.exact ?? {}).length, `${id} can be asked nothing`);
  }
});

test('simulations run for both decisions, and impossible histories are skipped', () => {
  const { sims } = GAMES.cribbage;
  const discard = runTrials(sims.discard({ cards: parseCards('5H 5S JD 6C 9S KH'), dealer: true, me: 0, them: 0 }), 60, makeRng(2));
  assert.equal(discard.trials, 60);
  const input = { keep: parseCards('5H 4S 7D KC'), thrown: parseCards('2S 9H'), starter: parseCards('3D')[0], dealer: true, me: 40, them: 45, events: [{ who: 1, rank: 7 }] };
  const sim = sims.peg(input);
  assert.equal(sim.options, 4);
  const tally = runTrials(sim, 200, makeRng(2));
  assert.ok(tally.trials > 150);
  for (let i = 0; i < sim.options; i++) assert.ok(meanOf(tally, i) > 0 && meanOf(tally, i) < 1);
  // Their turn: one row, about what they will do.
  const theirs = sims.peg({ ...input, events: [] });
  assert.equal(theirs.options, 1);
  assert.ok(runTrials(theirs, 100, makeRng(2)).trials > 80);
  // Without the thrown cards it still works.
  assert.ok(runTrials(sims.peg({ ...input, thrown: [] }), 100, makeRng(2)).trials > 70);
  assert.ok(suitOf(input.keep[0]) >= 0);
});
