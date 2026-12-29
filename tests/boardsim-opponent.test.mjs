// The dealt pegging hand: both seats are dealt at the start, the app plays the
// other one and calls its "go", and the advice never sees those hidden cards.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeRng, drawToFront } from '../apps/board-game-sim/sim/rng.js';
import { runTrials, metricOf } from '../apps/board-game-sim/sim/core.js';
import { DECK, rankOf, valueOfRank } from '../apps/board-game-sim/games/cribbage/cards.js';
import { follow } from '../apps/board-game-sim/games/cribbage/peg.js';
import { chooseSplit } from '../apps/board-game-sim/games/cribbage/discard.js';
import cribbage, { PEG, pegTable } from '../apps/board-game-sim/games/cribbage/engine.js';
import { dealPractice, theirMove, advance, beforeMyLastCard, adviceInput } from '../apps/board-game-sim/games/cribbage/opponent.js';

const sorted = (list) => [...list].sort((a, b) => a - b);
const pick = (rng, list) => list[Math.floor(rng() * list.length)];

/** Play a dealt hand with any legal card of mine, calling `seen` at each of my turns. */
function playThrough(hand, dealer, rng, seen = () => {}) {
  let events = [];
  for (let guard = 0; guard < 20; guard++) {
    events = advance(hand, { dealer, events });
    const table = pegTable({ keep: hand.keep, dealer, events });
    assert.equal(table.error, '');
    if (table.over) return events;
    assert.equal(table.turn, 0, 'the app never waits for you to move for them');
    assert.ok(table.legal.length, 'you are only asked when you can play');
    seen(events, table);
    events = [...events, { who: 0, rank: pick(rng, table.legal) }];
  }
  throw new Error('the play did not end');
}

test('both hands, both throws and the cut are dealt from one deck', () => {
  const rng = makeRng(8);
  for (let n = 0; n < 500; n++) {
    const dealer = n % 2 === 0;
    const hand = dealPractice(makeRng(n), dealer);
    // The same shuffle, done here.
    const deck = drawToFront(DECK.slice(), 13, makeRng(n));
    assert.equal(hand.starter, deck[12]);
    const all = [...hand.keep, ...hand.thrown, ...hand.theirs, ...hand.theirThrown, hand.starter];
    assert.equal(all.length, 13);
    assert.equal(new Set(all).size, 13);
    // Each side kept what the sensible player keeps from those six.
    for (const [keep, thrown, ownCrib, six] of [[hand.keep, hand.thrown, dealer, deck.slice(0, 6)], [hand.theirs, hand.theirThrown, !dealer, deck.slice(6, 12)]]) {
      const split = chooseSplit(six, ownCrib, 'crib');
      assert.deepEqual(sorted(split.keep.map((i) => six[i])), sorted(keep));
      assert.deepEqual(sorted([...keep, ...thrown]), sorted(six));
    }
    const mine = { keep: hand.keep, thrown: hand.thrown };
    const again = dealPractice(rng, dealer, mine);
    assert.deepEqual([again.keep, again.thrown], [mine.keep, mine.thrown]);
    assert.equal(new Set([...mine.keep, ...mine.thrown, ...again.theirs, ...again.theirThrown, again.starter]).size, 13);
  }
});

test('they play only their own cards, and say go exactly when nothing fits', () => {
  const rng = makeRng(2);
  let goes = 0;
  for (let n = 0; n < 1500; n++) {
    const dealer = rng() < 0.5;
    const hand = dealPractice(rng, dealer);
    const events = playThrough(hand, dealer, rng);
    // Counted again here, apart from the screen's own bookkeeping.
    const theirs = hand.theirs.map(rankOf);
    const mine = hand.keep.map(rankOf);
    let count = 0;
    let last = -1;
    const fits = (list) => list.some((r) => valueOfRank(r) <= 31 - count);
    const clear = () => { count = 0; };
    for (const e of events) {
      // Before their move: if the last count is dead for both, it has restarted.
      if (!e.go && count && !fits(theirs) && !fits(mine)) clear();
      assert.equal(e.who === 1 || !e.go, true, 'you never have to say go yourself');
      if (e.go) {
        assert.ok(count && theirs.length && !fits(theirs), 'a go only when they hold cards and none fits');
        goes++;
        continue;
      }
      const hands = e.who === 1 ? theirs : mine;
      assert.ok(hands.includes(e.rank), 'from their own four');
      hands.splice(hands.indexOf(e.rank), 1);
      count += valueOfRank(e.rank);
      last = e.who;
      assert.ok(count <= 31);
      if (count === 31) clear();
    }
    assert.ok(last >= 0);
    assert.deepEqual([mine, theirs], [[], []], 'all eight cards get played');
    assert.equal(follow(events, dealer ? 1 : 0, { hands: [hand.keep.map(rankOf)] }).over, true);
  }
  assert.ok(goes > 500, `goes seen: ${goes}`);
});

test('their choice never uses the cards you still hold', () => {
  const rng = makeRng(3);
  let checked = 0;
  for (let n = 0; n < 600; n++) {
    const dealer = rng() < 0.5;
    const hand = dealPractice(rng, dealer);
    const events = playThrough(hand, dealer, rng);
    events.forEach((e, i) => {
      if (e.who !== 1) return;
      const table = pegTable({ keep: hand.keep, dealer, events: events.slice(0, i) });
      const move = theirMove(hand, table);
      assert.deepEqual(move, e);
      // The same table with your unplayed cards taken away.
      const bare = { played: table.played, stack: table.stack, count: table.count };
      assert.deepEqual(theirMove(hand, bare), move);
      checked++;
    });
  }
  assert.ok(checked > 1500);
});

test('changing their hidden cards never changes the advice', () => {
  const rng = makeRng(4);
  let checked = 0;
  for (let n = 0; n < 60; n++) {
    const dealer = rng() < 0.5;
    const hand = dealPractice(rng, dealer);
    playThrough(hand, dealer, rng, (events) => {
      // Any other hidden cards at all, in the same position.
      const known = [...hand.keep, ...hand.thrown, hand.starter];
      const rest = DECK.filter((c) => !known.includes(c));
      const other = { ...hand, theirs: rest.splice(Math.floor(rng() * 40), 4), theirThrown: rest.splice(0, 2) };
      const view = { dealer, me: 40, them: 50, events };
      const a = adviceInput(hand, view);
      const b = adviceInput(other, view);
      assert.deepEqual(Object.keys(a).sort(), ['dealer', 'events', 'keep', 'me', 'starter', 'them', 'thrown']);
      assert.deepEqual(a, b);
      const run = (input) => runTrials(cribbage.sims.peg(input), 40, makeRng(9));
      assert.deepEqual(run(a), run(b));
      assert.ok(run(a).trials > 0, 'there is advice at every turn of a dealt hand');
      checked++;
    });
  }
  assert.ok(checked > 150);
});

test('the odds of what they hold match the hands really dealt', () => {
  const rng = makeRng(5);
  const HANDS = 700;
  const expected = new Array(13).fill(0);
  const variance = new Array(13).fill(0);
  const found = new Array(13).fill(0);
  for (let n = 0; n < HANDS; n++) {
    // You lead, so nothing of theirs has been seen yet.
    const hand = dealPractice(rng, false);
    const tally = runTrials(cribbage.sims.peg(adviceInput(hand, { dealer: false, me: 0, them: 0, events: [] })), 600, makeRng(n));
    for (let r = 0; r < 13; r++) {
      const p = metricOf(tally, 0, PEG.holds + r);
      expected[r] += p;
      variance[r] += p * (1 - p);
      if (hand.theirs.some((c) => rankOf(c) === r)) found[r]++;
    }
  }
  for (let r = 0; r < 13; r++) {
    const off = Math.abs(found[r] - expected[r]) / Math.sqrt(variance[r]);
    assert.ok(off < 4, `rank ${r + 1}: dealt ${found[r]}, predicted ${expected[r].toFixed(1)}`);
  }
});

test('undo takes back your card and what they played after it', () => {
  const rng = makeRng(6);
  for (let n = 0; n < 200; n++) {
    const dealer = n % 2 === 0;
    const hand = dealPractice(rng, dealer);
    const seen = [];
    let events = playThrough(hand, dealer, rng, (before) => seen.push(before));
    for (let k = seen.length - 1; k >= 0; k--) {
      events = advance(hand, { dealer, events: beforeMyLastCard(events) });
      assert.deepEqual(events, seen[k], 'the same position as before');
    }
    assert.equal(beforeMyLastCard(events), null);
  }
});

test('their play stops as soon as someone reaches 121', () => {
  const rng = makeRng(7);
  for (let n = 0; n < 200; n++) {
    const hand = dealPractice(rng, true); // you deal, so they lead
    const events = advance(hand, { dealer: true, me: 0, them: 121, events: [] });
    assert.deepEqual(events, []);
  }
});
