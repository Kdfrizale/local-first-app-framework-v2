// Run with `npm run test:odds` (about two minutes, so not part of every publish).
// The numbers the Board Game Simulator shows, checked a second way: against
// rules written again from scratch here, or against plain dealing with none of
// the app's shortcuts (deal the whole hand blind, let the player act, keep only
// the worlds that match what was seen).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runTrials, meanOf, metricOf, standardError } from '../apps/board-game-sim/sim/core.js';
import { makeRng, drawToFront } from '../apps/board-game-sim/sim/rng.js';
import { DECK, parseCards, rankOf, suitOf, valueOfRank } from '../apps/board-game-sim/games/cribbage/cards.js';
import { scoreShow } from '../apps/board-game-sim/games/cribbage/score.js';
import { carefulScore, pegPoints, pegState, play, follow, done, canPlay, POLICIES } from '../apps/board-game-sim/games/cribbage/peg.js';
import { analyseSplits, chooseSplit, SPLITS } from '../apps/board-game-sim/games/cribbage/discard.js';
import { chanceToWin, GOAL } from '../apps/board-game-sim/games/cribbage/position.js';
import { playGame, PEG, default as cribbage } from '../apps/board-game-sim/games/cribbage/engine.js';
import { countShow, countPeg } from './cribbage-referee.mjs';

const near = (got, want, within, what) => assert.ok(Math.abs(got - want) <= within, `${what}: app ${got.toFixed(4)}, second method ${want.toFixed(4)}`);

test('the count matches a second count on 300,000 random hands and cribs', () => {
  const rng = makeRng(21);
  const deck = DECK.slice();
  for (let i = 0; i < 150_000; i++) {
    drawToFront(deck, 5, rng);
    const [a, b, c, d, s] = deck;
    for (const isCrib of [false, true]) assert.equal(scoreShow(a, b, c, d, s, isCrib), countShow([a, b, c, d], s, isCrib), deck.slice(0, 5).join(' '));
  }
});

test('pegging points match a second count for every sequence of up to six cards', () => {
  const stack = [];
  let checked = 0;
  const walk = (total) => {
    for (let r = 0; r < 13; r++) {
      const next = total + valueOfRank(r);
      if (next > 31 || stack.filter((q) => q === r).length === 4) continue;
      stack.push(r);
      const got = pegPoints(stack, next);
      if (got !== countPeg(stack)) assert.fail(`${stack}: ${got} against ${countPeg(stack)}`);
      checked++;
      if (stack.length < 6) walk(next);
      stack.pop();
    }
  };
  walk(0);
  assert.ok(checked > 500_000, `only ${checked} sequences`);
});

test('whole plays match a second referee, both in the simulator and when following a real game', () => {
  const rng = makeRng(31);
  const deck = DECK.slice();
  for (let game = 0; game < 4000; game++) {
    drawToFront(deck, 8, rng);
    const hands = [deck.slice(0, 4).map(rankOf), deck.slice(4, 8).map(rankOf)];
    const state = pegState([hands[0].slice(), hands[1].slice()], 1);
    const left = [hands[0].slice(), hands[1].slice()];
    const score = [0, 0];
    let stack = [];
    let turn = 1;
    let last = -1;
    const passed = [false, false];
    const events = [];
    const can = (p) => left[p].some((r) => stack.reduce((s, q) => s + valueOfRank(q), 0) + valueOfRank(r) <= 31);
    while (left[0].length || left[1].length) {
      if (!can(turn)) {
        // They must say so out loud; I am passed over by the app itself.
        if (turn === 1 && left[1].length && !passed[1]) events.push({ who: 1, go: true });
        passed[turn] = true;
        if (can(1 - turn)) turn = 1 - turn;
        else {
          if (!passed[1 - turn] && 1 - turn === 1 && left[1].length) events.push({ who: 1, go: true });
          score[last]++;
          stack = [];
          passed.fill(false);
          turn = 1 - last;
        }
        continue;
      }
      const legal = left[turn].filter((r) => stack.reduce((s, q) => s + valueOfRank(q), 0) + valueOfRank(r) <= 31);
      const r = legal[Math.floor(rng() * legal.length)];
      assert.equal(state.turn, turn, 'the simulator and the referee agree whose turn it is');
      play(state, r);
      events.push({ who: turn, rank: r });
      left[turn].splice(left[turn].indexOf(r), 1);
      stack.push(r);
      score[turn] += countPeg(stack);
      last = turn;
      if (stack.reduce((s, q) => s + valueOfRank(q), 0) === 31) {
        stack = [];
        passed.fill(false);
        turn = 1 - turn;
      } else if (!passed[1 - turn]) turn = 1 - turn;
    }
    if (stack.length) score[last]++;
    assert.ok(done(state));
    assert.deepEqual(state.pegged, score, `deal ${game}`);
    // A "go" the app already worked out is not asked for again.
    const seen = [];
    for (const event of events) {
      if (event.go && follow(seen, 1, { hands: [hands[0]] }).turn !== 1) continue;
      seen.push(event);
    }
    const followed = follow(seen, 1, { hands: [hands[0]] });
    assert.equal(followed.error, '', `deal ${game}`);
    if (followed.over) assert.deepEqual(followed.pegged, score, `followed deal ${game}`);
  }
});

test('whole games in the strategy lab match a second referee, card for card', () => {
  const styles = [{ discard: 'crib', peg: 'careful' }, { discard: 'hand', peg: 'greedy' }, { discard: 'random', peg: 'random' }];
  for (let game = 0; game < 1500; game++) {
    const players = [styles[game % 3], styles[(game >> 2) % 3]];
    const from = game % 2 ? [100, 105] : [0, 0];
    const got = playGame(players, makeRng(game), makeRng(game + 1), game % 2, from);

    const deals = makeRng(game);
    const rng = makeRng(game + 1);
    const score = from.slice();
    let dealer = game % 2;
    let winner = -1;
    const deck = DECK.slice();
    while (winner < 0) {
      deck.sort((a, b) => a - b);
      drawToFront(deck, 13, deals);
      const six = [deck.slice(0, 6), deck.slice(6, 12)];
      const starter = deck[12];
      const splits = players.map((p, i) => chooseSplit(six[i], i === dealer, p.discard, rng));
      const hands = splits.map((s, i) => s.keep.map((k) => six[i][k]));
      const throws = splits.map((s, i) => s.throw.map((k) => six[i][k]));
      const after = (p, points) => {
        if (winner >= 0) return;
        score[p] += points;
        if (score[p] >= GOAL) winner = p;
      };
      const pone = 1 - dealer;
      if (rankOf(starter) === 10) after(dealer, 2);
      if (winner < 0) {
        const s = pegState([hands[0].map(rankOf), hands[1].map(rankOf)], pone, throws.map((t) => [...t.map(rankOf), rankOf(starter)]));
        while (!done(s) && winner < 0) {
          const p = s.turn;
          const { points, go } = play(s, POLICIES[players[p].peg](s, rng));
          after(p, points + go);
        }
      }
      after(pone, countShow(hands[pone], starter, false));
      after(dealer, countShow(hands[dealer], starter, false));
      after(dealer, countShow(throws.flat(), starter, true));
      dealer = pone;
    }
    assert.deepEqual([got.winner, got.score], [winner, score], `game ${game}`);
  }
});

// ---- the odds in the pegging advisor ----

const HEAT = 0.75;

/**
 * Their side of the table with no shortcuts: six cards blind from everything I
 * cannot see, their own throw, then at each of their turns a card picked the way
 * the model says they pick. Kept only if it is exactly the game that was seen.
 */
function blindWorlds({ keep, thrown, starter, dealer, events }, deals, seed, visit) {
  const rng = makeRng(seed);
  const unseen = DECK.filter((c) => ![...keep, ...thrown, starter].includes(c));
  const theirRanks = events.filter((e) => e.who === 1 && !e.go).map((e) => e.rank);
  let accepted = 0;
  for (let i = 0; i < deals; i++) {
    drawToFront(unseen, 6, rng);
    const six = unseen.slice(0, 6);
    const held = six.map(rankOf);
    if (!theirRanks.every((r) => held.filter((q) => q === r).length >= theirRanks.filter((q) => q === r).length)) continue;
    const split = chooseSplit(six, !dealer, 'crib');
    const kept = split.keep.map((k) => six[k]);
    const hand = kept.map(rankOf);
    const theirThrow = split.throw.map((k) => six[k]);
    const known = [...theirThrow.map(rankOf), rankOf(starter)];
    let fits = true;
    for (let at = 0; at < events.length && fits; at++) {
      const event = events[at];
      if (event.who !== 1) continue;
      const table = follow(events.slice(0, at), dealer ? 1 : 0, { hands: [keep.map(rankOf)] });
      const open = [...new Set(hand.filter((r) => table.count + valueOfRank(r) <= 31))];
      if (event.go) {
        fits = !open.length;
        continue;
      }
      if (!hand.includes(event.rank)) {
        fits = false;
        break;
      }
      const state = pegState([hand.slice(), new Array(4 - table.played.filter((e) => e.who === 0).length).fill(0)], 0, [[...known, ...table.played.map((e) => e.rank)], []]);
      state.stack = table.stack.slice();
      state.count = table.count;
      const weights = open.map((r) => Math.exp(carefulScore(state, r) / HEAT));
      let pick = rng() * weights.reduce((a, b) => a + b, 0);
      let n = 0;
      while ((pick -= weights[n]) > 0) n++;
      fits = open[n] === event.rank;
      if (fits) hand.splice(hand.indexOf(event.rank), 1);
    }
    if (!fits) continue;
    accepted++;
    visit({ kept, hand, theirThrow });
  }
  return accepted;
}

/** Everything the advisor claims about their hand and each of my cards, both ways. */
function compareAdvisor(input, { deals, trials, within }) {
  const sim = cribbage.sims.peg(input);
  const tally = runTrials(sim, trials, makeRng(41));
  const table = follow(input.events, input.dealer ? 1 : 0, { hands: [input.keep.map(rankOf)] });
  const mine = input.keep.map(rankOf);
  for (const e of table.played) if (e.who === 0) mine.splice(mine.indexOf(e.rank), 1);
  const options = sim.choices;
  const holds = new Array(13).fill(0);
  const sums = options.map(() => ({ reply: new Array(14).fill(0), scores: 0, mine: 0, theirs: 0, win: 0 }));
  const myDeal = input.dealer ? 0 : 1;

  const n = blindWorlds(input, deals, 43, ({ kept, hand, theirThrow }) => {
    for (const r of new Set(hand)) holds[r]++;
    options.forEach((card, o) => {
      const s = pegState([mine.slice(), hand.slice()], table.turn, [
        [...input.thrown.map(rankOf), rankOf(input.starter), ...table.played.map((e) => e.rank)],
        [...theirThrow.map(rankOf), rankOf(input.starter), ...table.played.map((e) => e.rank)],
      ]);
      Object.assign(s, { stack: table.stack.slice(), count: table.count, last: table.last });
      const score = [input.me, input.them];
      let winner = -1;
      const after = (p, points) => {
        score[p] += points;
        if (winner < 0 && score[p] >= GOAL) winner = p;
      };
      const step = (r) => {
        const p = s.turn;
        const { points, go } = play(s, r);
        after(p, points + go);
        return { p, points, go };
      };
      let stuck = false;
      if (card !== null) stuck = step(card).go > 0 && s.hands[1].length > 0;
      if (!done(s)) {
        if (card === null && !canPlay(s, 1)) {
          // Their "go": I carry on if I can, otherwise whoever played last scores one.
          sums[o].reply[13]++;
          if (canPlay(s, 0)) s.turn = 0;
          else {
            after(s.last, 1);
            s.pegged[s.last]++;
            Object.assign(s, { count: 0, stack: [], turn: s.hands[1 - s.last].length ? 1 - s.last : s.last });
          }
        } else if (s.turn === 1 && !stuck) {
          const r = POLICIES.careful(s);
          const { points } = step(r);
          sums[o].reply[r]++;
          if (points) sums[o].scores++;
        } else sums[o].reply[13]++;
      }
      while (!done(s)) step(POLICIES.careful(s));
      sums[o].mine += s.pegged[0];
      sums[o].theirs += s.pegged[1];
      // Count: non-dealer's hand, dealer's hand, crib. First to 121 wins.
      const hands = [input.keep, kept];
      const crib = [...input.thrown, ...theirThrow];
      const pone = 1 - myDeal;
      after(pone, countShow(hands[pone], input.starter, false));
      after(myDeal, countShow(hands[myDeal], input.starter, false));
      after(myDeal, countShow(crib, input.starter, true));
      sums[o].win += winner >= 0 ? (winner === 0 ? 1 : 0) : chanceToWin(score[0], score[1], myDeal === 1);
    });
  });

  assert.ok(n > 3000, `only ${n} blind worlds matched`);
  for (let r = 0; r < 13; r++) near(metricOf(tally, 0, PEG.holds + r), holds[r] / n, within, `chance they hold rank ${r + 1}`);
  options.forEach((card, o) => {
    for (let q = 0; q < 14; q++) near(metricOf(tally, o, PEG.reply + q), sums[o].reply[q] / n, within, `card ${card}, reply ${q}`);
    near(metricOf(tally, o, PEG.replyScores), sums[o].scores / n, within, `card ${card}, they score back`);
    near(metricOf(tally, o, PEG.mine), sums[o].mine / n, 0.08, `card ${card}, my pegging`);
    near(metricOf(tally, o, PEG.theirs), sums[o].theirs / n, 0.08, `card ${card}, their pegging`);
    near(meanOf(tally, o), sums[o].win / n, 0.012, `card ${card}, chance to win`);
  });
}

const situation = (more) => ({ keep: parseCards('4H 7S 9D KC'), thrown: parseCards('2S JH'), starter: parseCards('3D')[0], dealer: true, me: 90, them: 96, ...more });

test('advisor odds after they lead a five match blind dealing', () => {
  compareAdvisor(situation({ events: [{ who: 1, rank: 4 }] }), { deals: 500_000, trials: 30_000, within: 0.015 });
});

test('advisor odds after three cards, two of them a pair of theirs, match blind dealing', () => {
  compareAdvisor(situation({ events: [{ who: 1, rank: 3 }, { who: 0, rank: 6 }, { who: 1, rank: 3 }] }), { deals: 2_500_000, trials: 30_000, within: 0.02 });
});

test('advisor odds after they said go match blind dealing', () => {
  const keep = parseCards('4H 7S 9D KC');
  compareAdvisor(situation({ keep, dealer: false, events: [{ who: 0, rank: 12 }, { who: 1, rank: 11 }, { who: 0, rank: 8 }, { who: 1, go: true }] }), { deals: 600_000, trials: 30_000, within: 0.015 });
});

test('advisor odds on their turn, when they may have to say go, match blind dealing', () => {
  const input = situation({ dealer: false, events: [{ who: 0, rank: 12 }, { who: 1, rank: 11 }, { who: 0, rank: 8 }] });
  compareAdvisor(input, { deals: 600_000, trials: 30_000, within: 0.015 });
  const sim = cribbage.sims.peg(input);
  assert.ok(metricOf(runTrials(sim, 2000, makeRng(1)), 0, PEG.reply + 13) > 0.3, 'at 29 they often cannot play');
});

test('a history that could not have happened is refused, not guessed at', () => {
  assert.throws(() => cribbage.sims.peg(situation({ events: [{ who: 0, rank: 12 }] })), /out of turn/);
});

// ---- the discard advisor ----

test('crib figures match dealing their hand from the cards I cannot see', () => {
  // Hands that take a lot out of the deck, where a shortcut would show.
  for (const text of ['5H 5S JD 6C 9S KH', 'AH 2S 3D 4C KS QH']) {
    const six = parseCards(text);
    const { rows, theyThrow } = analyseSplits(six, true);
    near(theyThrow.reduce((a, b) => a + b, 0), 1, 1e-9, 'their throws add to one');
    const deck = DECK.filter((c) => !six.includes(c));
    const rng = makeRng(51);
    const sums = new Array(15).fill(0);
    const deals = 250_000;
    for (let i = 0; i < deals; i++) {
      drawToFront(deck, 7, rng);
      const theirs = deck.slice(0, 6);
      const [a, b] = chooseSplit(theirs, false).throw.map((k) => theirs[k]);
      for (let o = 0; o < 15; o++) sums[o] += scoreShow(rows[o].thrown[0], rows[o].thrown[1], a, b, deck[6], true);
    }
    rows.forEach((row, o) => near(row.crib.mean, sums[o] / deals, 0.05, `${text}, option ${o}`));
  }
});

test('the chance to win and the pegging beside each throw match a second referee', () => {
  const cards = parseCards('5H 5S JD 6C 9S KH');
  const input = { cards, dealer: false, me: 108, them: 104 };
  const tally = runTrials(cribbage.sims.discard(input), 20_000, makeRng(71));
  const deck = DECK.filter((c) => !cards.includes(c));
  const rng = makeRng(73);
  const deals = 20_000;
  const sums = SPLITS.map(() => ({ win: 0, mine: 0, theirs: 0 }));
  for (let i = 0; i < deals; i++) {
    drawToFront(deck, 7, rng);
    const six = deck.slice(0, 6);
    const starter = deck[6];
    const split = chooseSplit(six, true);
    const theirs = split.keep.map((k) => six[k]);
    const theirThrow = split.throw.map((k) => six[k]);
    SPLITS.forEach((option, o) => {
      const keep = option.keep.map((k) => cards[k]);
      const crib = [...option.throw.map((k) => cards[k]), ...theirThrow];
      const score = [input.me, input.them];
      let winner = -1;
      const after = (p, points) => {
        score[p] += points;
        if (winner < 0 && score[p] >= GOAL) winner = p;
      };
      if (rankOf(starter) === 10) after(1, 2); // they deal
      const s = pegState([keep.map(rankOf), theirs.map(rankOf)], 0, [
        [...option.throw.map((k) => rankOf(cards[k])), rankOf(starter)],
        [...theirThrow.map(rankOf), rankOf(starter)],
      ]);
      while (!done(s)) {
        const p = s.turn;
        const { points, go } = play(s, POLICIES.careful(s));
        after(p, points + go);
      }
      sums[o].mine += s.pegged[0];
      sums[o].theirs += s.pegged[1];
      after(0, countShow(keep, starter, false));
      after(1, countShow(theirs, starter, false));
      after(1, countShow(crib, starter, true));
      sums[o].win += winner >= 0 ? (winner === 0 ? 1 : 0) : chanceToWin(score[0], score[1], true);
    });
  }
  sums.forEach((sum, o) => {
    near(meanOf(tally, o), sum.win / deals, 0.015, `throw ${o}, chance to win`);
    near(metricOf(tally, o, 0), sum.mine / deals, 0.08, `throw ${o}, my pegging`);
    near(metricOf(tally, o, 1), sum.theirs / deals, 0.08, `throw ${o}, their pegging`);
  });
});

test('"keep the most points" really keeps the most points', () => {
  const rng = makeRng(61);
  const deck = DECK.slice();
  for (let i = 0; i < 3000; i++) {
    drawToFront(deck, 6, rng);
    const six = deck.slice(0, 6);
    const rest = DECK.filter((c) => !six.includes(c));
    const average = (split) => rest.reduce((sum, s) => sum + countShow(split.keep.map((k) => six[k]), s, false), 0) / 46;
    const best = Math.max(...SPLITS.map(average));
    near(average(chooseSplit(six, true, 'hand')), best, 1e-9, six.join(' '));
  }
});

// ---- the "±" and the chance to win ----

test('the stated margin matches how much answers really vary', () => {
  const inputs = [
    ['discard', { cards: parseCards('5H 5S JD 6C 9S KH'), dealer: false, me: 80, them: 84 }],
    ['peg', situation({ events: [{ who: 1, rank: 4 }] })],
  ];
  for (const [kind, input] of inputs) {
    const sim = cribbage.sims[kind](input);
    const runs = Array.from({ length: 60 }, (_, i) => runTrials(sim, 300, makeRng(1000 + i)));
    for (const [a, b] of [[0], [1], [1, 0]]) {
      const values = runs.map((t) => meanOf(t, a) - (b === undefined ? 0 : meanOf(t, b)));
      const mean = values.reduce((s, v) => s + v, 0) / values.length;
      const spread = Math.sqrt(values.reduce((s, v) => s + (v - mean) ** 2, 0) / (values.length - 1));
      const stated = runs.reduce((s, t) => s + standardError(t, a, b), 0) / runs.length;
      assert.ok(spread / stated > 0.65 && spread / stated < 1.45, `${kind} ${a}-${b}: varies ${spread}, stated ${stated}`);
    }
  }
});

test('the chance to win matches games played out from the same score, up to the last hole', () => {
  const player = { discard: 'crib', peg: 'careful' };
  for (const [a, b] of [[0, 0], [60, 75], [95, 105], [105, 80], [115, 118], [118, 118]]) {
    const rng = makeRng(a * 131 + b);
    const deals = makeRng(a * 977 + b + 5);
    let wins = 0;
    const games = 4000;
    for (let i = 0; i < games; i++) if (playGame([player, player], deals, rng, 0, [a, b]).winner === 0) wins++;
    near(chanceToWin(a, b, true), wins / games, 0.03, `dealer ${a}, other ${b}`);
  }
});
