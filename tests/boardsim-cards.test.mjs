// Poker ranking, hold'em and Tripoly: against published counts and odds, and
// against a second version written separately (cards-referee.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { evaluate, categoryOf, nameOf } from '../apps/board-game-sim/games/shared/poker.js';
import { parseCards } from '../apps/board-game-sim/games/cribbage/cards.js';
import { equitySim, countEquity, standing, outs, callValue, holdings, unseenCards, METRICS } from '../apps/board-game-sim/games/holdem/engine.js';
import { CLASSES, combosOf, handClass, topHands } from '../apps/board-game-sim/games/holdem/hands.js';
import { STRENGTH } from '../apps/board-game-sim/games/holdem/preflop.js';
import { payCards, masksOf, michigan, deadCards, usualLead, handSizes, cardAt } from '../apps/board-game-sim/games/tripoly/rules.js';
import { dealSim, leadSim, leadPosition, worth, DEAL, DEAL_METRICS } from '../apps/board-game-sim/games/tripoly/engine.js';
import { runTrials, meanOf, metricOf, standardError } from '../apps/board-game-sim/sim/core.js';
import { makeRng, drawToFront } from '../apps/board-game-sim/sim/rng.js';
import { five, best, compare, playMichigan, longestSuit } from './cards-referee.mjs';

// boardsim-cards-full.mjs sets this to run the long counts.
const FULL = process.env.CARDS_FULL === '1';
const ROUNDS = FULL ? 10 : 1;
const DECK = Array.from({ length: 52 }, (_, i) => i);
const deal = (rng, n) => drawToFront(DECK.slice(), n, rng).slice(0, n);

/** How many k-card hands fall in each category. */
function census(k) {
  const made = new Array(9).fill(0);
  const hand = new Array(k);
  const walk = (i, from) => {
    if (i === k) {
      made[categoryOf(evaluate(hand))]++;
      return;
    }
    for (let c = from; c <= 52 - (k - i); c++) {
      hand[i] = c;
      walk(i + 1, c + 1);
    }
  };
  walk(0, 0);
  return made;
}

test('all 2,598,960 five-card hands fall into the known counts, in 7,462 ranks', () => {
  assert.deepEqual(census(5), [1302540, 1098240, 123552, 54912, 10200, 5108, 3744, 624, 40]);
  const values = new Set();
  const hand = new Array(5);
  for (let a = 0; a < 48; a++) for (let b = a + 1; b < 49; b++) for (let c = b + 1; c < 50; c++) {
    for (let d = c + 1; d < 51; d++) for (let e = d + 1; e < 52; e++) {
      hand[0] = a; hand[1] = b; hand[2] = c; hand[3] = d; hand[4] = e;
      values.add(evaluate(hand));
    }
  }
  assert.equal(values.size, 7462);
});

test('all 133,784,560 seven-card hands fall into the known counts', { skip: !FULL && 'long run only' }, () => {
  assert.deepEqual(census(7), [23294460, 58627800, 31433400, 6461620, 6180020, 4047644, 3473184, 224848, 41584]);
});

test('of any two hands, the better one is the same as by trying every five cards', (t) => {
  const rng = makeRng(3);
  let pairs = 0;
  for (const size of [5, 6, 7, 9, 13]) {
    for (let i = 0; i < (size > 7 ? 300 : 1500) * ROUNDS; i++) {
      const cards = deal(rng, size * 2 > 52 ? 26 : size * 2);
      const a = cards.slice(0, size);
      const b = cards.slice(size, size * 2);
      assert.equal(Math.sign(evaluate(a) - evaluate(b)), Math.sign(compare(best(a), best(b))), `${a} v ${b}`);
      assert.equal(categoryOf(evaluate(a)), best(a)[0]);
      pairs++;
    }
  }
  t.diagnostic(`${pairs} pairs of hands ranked alike`);
  assert.equal(nameOf(evaluate(parseCards('AS KS QS JS 10S'))), 'Royal flush');
  assert.ok(evaluate(parseCards('AS 2D 3C 4H 5S')) < evaluate(parseCards('2D 3C 4H 5S 6S')), 'the wheel is the lowest straight');
  assert.equal(five(parseCards('AS 2D 3C 4H 5S'))[0], 4);
});

test('starting hands: 1,326 of them, ranked as published', () => {
  assert.equal(CLASSES.length, 169);
  assert.equal(CLASSES.reduce((sum, name) => sum + combosOf(name), 0), 1326);
  assert.equal(topHands(STRENGTH, 100).size, 169);
  assert.ok(topHands(STRENGTH, 5).has('AA') && !topHands(STRENGTH, 5).has('72o'));
  assert.equal(handClass(...parseCards('AH KH')), 'AKs');
  assert.equal(handClass(...parseCards('2D 7C')), '72o');
  // Share of the pot against one random hand, from the usual published tables.
  for (const [name, known] of [['AA', 0.852], ['KK', 0.824], ['QQ', 0.799], ['AKs', 0.67], ['AKo', 0.653], ['72o', 0.346], ['32o', 0.323]]) {
    assert.ok(Math.abs(STRENGTH[name] - known) < 0.003, `${name} ${STRENGTH[name]} v ${known}`);
  }
});

test('aces against one to nine random hands, as published', (t) => {
  const known = [0.852, 0.734, 0.639, 0.559, 0.492, 0.436, 0.388, 0.347, 0.311];
  known.forEach((share, i) => {
    const tally = runTrials(equitySim({ hole: parseCards('AS AH'), board: [], opponents: i + 1 }), 20_000 * ROUNDS, makeRng(20 + i));
    const mine = meanOf(tally, 0);
    t.diagnostic(`${i + 1} opponents: ${(mine * 100).toFixed(2)}% (published ${(share * 100).toFixed(1)}%)`);
    assert.ok(Math.abs(mine - share) < 4 * standardError(tally, 0) + 0.001, `${i + 1}: ${mine} v ${share}`);
    assert.ok(Math.abs(metricOf(tally, 0, METRICS.win) + metricOf(tally, 0, METRICS.tie) + metricOf(tally, 0, METRICS.lose) - 1) < 1e-9);
  });
});

/** Heads up, counted the slow way. */
function slowEquity(hole, board, theirs) {
  const deck = unseenCards(hole, board);
  let won = 0;
  let deals = 0;
  for (const pair of theirs ?? holdings(deck)) {
    const rest = deck.filter((c) => !pair.includes(c));
    const finish = (table, from) => {
      if (table.length === 5) {
        const d = compare(best([...hole, ...table]), best([...pair, ...table]));
        won += d > 0 ? 1 : d === 0 ? 0.5 : 0;
        deals++;
        return;
      }
      for (let i = from; i < rest.length; i++) finish([...table, rest[i]], i + 1);
    };
    finish(board, 0);
  }
  return { equity: won / deals, deals };
}

test('counted equity matches counting it the slow way, and dealing it out', (t) => {
  const rng = makeRng(8);
  for (let round = 0; round < 2 * ROUNDS; round++) {
    const cards = deal(rng, 7);
    const hole = cards.slice(0, 2);
    for (const size of round < 2 ? [4, 5] : [5]) {
      const input = { hole, board: cards.slice(2, 2 + size), opponents: 1, range: round % 2 ? 30 : 100 };
      const mine = countEquity(input);
      const theirs = holdings(unseenCards(hole, input.board), input.range);
      const slow = slowEquity(hole, input.board, theirs);
      assert.equal(mine.deals, slow.deals);
      assert.ok(Math.abs(mine.equity - slow.equity) < 1e-12, `${mine.equity} v ${slow.equity}`);
      const tally = runTrials(equitySim(input), 20_000, makeRng(round + 1));
      assert.ok(Math.abs(meanOf(tally, 0) - mine.equity) < 4 * standardError(tally, 0) + 1e-9);
    }
    const flop = { hole, board: cards.slice(2, 5), opponents: 1, range: round % 2 ? 15 : 100 };
    const counted = countEquity(flop);
    const tally = runTrials(equitySim(flop), 50_000, makeRng(round + 50));
    assert.ok(Math.abs(meanOf(tally, 0) - counted.equity) < 4 * standardError(tally, 0));
    t.diagnostic(`flop, range ${flop.range}: counted ${(counted.equity * 100).toFixed(2)}% over ${counted.deals}, dealt ${(meanOf(tally, 0) * 100).toFixed(2)}%`);
  }
});

test('where you stand, your outs and the price of a call', () => {
  const rng = makeRng(12);
  for (let round = 0; round < 30 * ROUNDS; round++) {
    const cards = deal(rng, 6);
    const hole = cards.slice(0, 2);
    const board = cards.slice(2, 5 + (round % 2));
    const deck = unseenCards(hole, board);
    const mine = best([...hole, ...board]);
    let ahead = 0;
    let behind = 0;
    for (let i = 0; i < deck.length; i++) {
      for (let j = i + 1; j < deck.length; j++) {
        const d = compare(best([deck[i], deck[j], ...board]), mine);
        if (d > 0) behind++;
        else if (d < 0) ahead++;
      }
    }
    const s = standing({ hole, board, opponents: 1 });
    assert.equal(s.holdings, (deck.length * (deck.length - 1)) / 2);
    assert.equal(Math.round(s.ahead * s.holdings), ahead);
    assert.equal(Math.round(s.behind * s.holdings), behind);
    const lifts = deck.filter((c) => {
      const next = best([...hole, ...board, c])[0];
      // Pairing the table with a rank you do not hold lifts everyone alike.
      const same = (list) => list.some((x) => x % 13 === c % 13);
      if (next <= mine[0] || (next <= 2 && same(board) && !same(hole))) return false;
      if (board.length === 4) return next > best([...board, c])[0];
      const counts = [...board, c].reduce((n, x) => n.set(x % 13, (n.get(x % 13) ?? 0) + 1), new Map());
      const top = [...counts.values()].sort((x, y) => y - x);
      return next > (top[0] === 4 ? 7 : top[0] === 3 ? 3 : top[0] === 2 ? (top[1] === 2 ? 2 : 1) : 0);
    }).length;
    assert.equal(outs({ hole, board }).outs, lifts);
  }
  // A flush draw with two cards to come from the flop: nine hearts.
  assert.equal(outs({ hole: parseCards('AH 9H'), board: parseCards('2H 7H KS') }).to[5], 9);
  // Ace-five on queen-jack-two: three aces and three fives help you alone.
  assert.equal(outs({ hole: parseCards('AS 5S'), board: parseCards('QC JD 2D') }).outs, 6);
  assert.deepEqual(callValue(0.5, 100, 50), { needed: 1 / 3, value: 25 });
  assert.equal(callValue(0.5, 100, 0), null);
});

test('pay cards', () => {
  assert.deepEqual(payCards(parseCards('AH KH QH 2S')), ['ace', 'king', 'queen', 'kingQueen']);
  assert.deepEqual(payCards(parseCards('8D 9D 10D JH 10H')), ['jack', 'ten', 'eightNineTen']);
  assert.deepEqual(payCards(parseCards('8D 9D 10S AS')), []);
  assert.deepEqual(handSizes(13, 4), [10, 10, 10, 9]);
});

/** Hands for `players` from a shuffled deck, with some cards left over. */
function table(rng, players, each) {
  const cards = deal(rng, players * each);
  return Array.from({ length: players }, (_, i) => cards.slice(i * each, (i + 1) * each));
}

test('Michigan plays out as it does the slow way', (t) => {
  const rng = makeRng(31);
  const outcomes = { win: 0, stuck: 0 };
  for (let round = 0; round < 4000 * ROUNDS; round++) {
    const players = 2 + (round % 6);
    const hands = table(rng, players, 1 + Math.floor(rng() * Math.floor(51 / players)));
    const leader = Math.floor(rng() * players);
    const suit = round % 3 ? Math.floor(rng() * 4) : -1;
    const last = round % 2 ? Math.floor(rng() * 4) : -1;
    const mine = michigan(hands.map(masksOf), leader, suit, last);
    const theirs = playMichigan(hands, leader, suit, last, longestSuit);
    assert.deepEqual(mine, theirs, `round ${round}`);
    if (mine.winner < 0) outcomes.stuck++;
    else outcomes.win++;
  }
  t.diagnostic(`${outcomes.win} went out, ${outcomes.stuck} stuck`);
  assert.ok(outcomes.stuck > 0);
});

test('the cards a finished run rules out are never in anyone’s hand', (t) => {
  const rng = makeRng(77);
  let checks = 0;
  for (let round = 0; round < 500 * ROUNDS; round++) {
    const players = 2 + (round % 5);
    const hands = table(rng, players, Math.floor(45 / players)).map(masksOf);
    const played = [];
    const log = [];
    // The habit hook is called each time someone is about to lead.
    michigan(hands, 0, -1, -1, (masks, last) => {
      while (log.length) played.push(log.shift()[1]);
      for (const dead of deadCards(played)) {
        for (let p = 0; p < players; p++) {
          assert.ok(!(masksOf([dead])[(dead / 13) | 0] & hands[p][(dead / 13) | 0]), `round ${round}: ${dead} is held`);
        }
        checks++;
      }
      return usualLead(masks, last);
    }, log);
  }
  t.diagnostic(`${checks} ruled-out cards checked`);
  assert.ok(checks > 1000);
});

/** A record that can really happen: a game played until the first player leads again, late on. */
function latePosition(rng) {
  for (;;) {
    const hands = table(rng, 3, 8).map(masksOf);
    const mine = hands[0];
    const played = [];
    const log = [];
    let found = null;
    const cardsOf = (masks) => masks.flatMap((m, s) => Array.from({ length: 13 }, (_, at) => at).filter((at) => (m >> at) & 1).map((at) => cardAt(s, at)));
    michigan(hands, 1, -1, -1, (masks, last) => {
      while (log.length) played.push(log.shift()[1]);
      const counts = hands.slice(1).map((h) => cardsOf(h).length);
      if (!found && masks === mine && cardsOf(mine).length >= 3 && counts.every((n) => n >= 1 && n <= 3)) {
        found = { hand: cardsOf(mine), played: played.slice(), counts, last, kitty: 6 };
      }
      return usualLead(masks, last);
    }, log);
    if (found && leadPosition(found).suits.length > 1) return found;
  }
}

test('the Michigan lead figures match trying every way the unseen cards can lie', (t) => {
  const rng = makeRng(4);
  for (let round = 0; round < 3 * ROUNDS; round++) {
    const input = latePosition(rng);
    const { hand, counts, last, kitty } = input;
    const { suits, unknown } = leadPosition(input);
    const totals = suits.map(() => 0);
    let deals = 0;
    // Every way of giving the two other players their cards from the unknown ones.
    const choose = (from, n, picked, done) => {
      if (picked.length === n) return done(picked);
      for (let i = from; i < unknown.length; i++) choose(i + 1, n, [...picked, unknown[i]], done);
    };
    choose(0, counts[0], [], (a) => {
      choose(0, counts[1], [], (b) => {
        if (b.some((c) => a.includes(c))) return;
        deals++;
        suits.forEach((s, i) => {
          const r = playMichigan([hand, a, b], 0, s, last, longestSuit);
          totals[i] += r.winner === 0 ? kitty + r.left.reduce((x, y) => x + y, 0) : -r.left[0];
        });
      });
    });
    const tally = runTrials(leadSim(input), 60_000, makeRng(9 + round));
    suits.forEach((s, i) => {
      const exact = totals[i] / deals;
      t.diagnostic(`lead suit ${s}: every one of ${deals} lies gives ${exact.toFixed(3)}, dealt ${meanOf(tally, i).toFixed(3)}`);
      assert.ok(Math.abs(meanOf(tally, i) - exact) < 4 * standardError(tally, i) + 1e-9);
    });
    assert.throws(() => leadSim({ ...input, counts: [40, 1] }), /cannot hold/);
  }
});

test('a dealt hand is valued the same by hand', () => {
  const chips = [4, 4, 4, 4, 4, 4, 4, 4, 4];
  const rng = makeRng(6);
  for (let round = 0; round < 200 * ROUNDS; round++) {
    const hands = table(rng, 4, 10);
    const w = worth(hands, chips);
    const values = hands.map(best);
    const top = values.reduce((a, b) => (compare(a, b) >= 0 ? a : b));
    const winners = [0, 1, 2, 3].filter((p) => compare(values[p], top) === 0);
    assert.equal(w.share, winners.includes(0) ? 1 / winners.length : 0);
    const r = playMichigan(hands, winners.find((p) => p > 0) ?? 0, -1, -1, longestSuit);
    assert.equal(w.rummy, r.winner === 0 ? 4 + r.left.reduce((a, b) => a + b, 0) : -r.left[0]);
  }
  const sim = dealSim({ hand: parseCards('AH KH 8S 9S 3S 4S 2C 7C QC 5D'), players: 4, chips });
  const tally = runTrials(sim, 2000, makeRng(1));
  assert.equal(metricOf(tally, 0, DEAL.hearts), 8, 'the ace and the king, four chips each');
  assert.equal(sim.metrics, DEAL_METRICS);
  assert.throws(() => dealSim({ hand: [1, 2, 3, 4], players: 12, chips }), /players/);
  assert.equal(cardAt(1, 12), 13, 'the ace of hearts is the top heart');
});
