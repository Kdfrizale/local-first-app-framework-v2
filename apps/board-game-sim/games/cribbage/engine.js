// Cribbage as the simulator sees it: which questions can be simulated, and how
// one imagined deal plays out. No screen code here; it runs inside a worker.
import { drawToFront, makeRng } from '../../sim/rng.js';
import { DECK, JACK, rankOf, valueOfRank } from './cards.js';
import { scoreShow } from './score.js';
import { POLICIES, canPlay, carefulScore, cloneState, done, follow, pegState, play, playOut, sayGo } from './peg.js';
import { SPLITS, analyseSplits, chooseSplit } from './discard.js';
import { GOAL, chanceToWin } from './position.js';

const ranks = (cards) => cards.map(rankOf);

/**
 * Count the hands after the play and say how the game stands for player 0.
 * `score` holds both totals after the play; `winner` is set if it ended there.
 */
function finishDeal(score, winner, dealer, hands, crib, starter) {
  if (winner < 0) {
    const pone = 1 - dealer;
    score[pone] += scoreShow(...hands[pone], starter);
    if (score[pone] >= GOAL) winner = pone;
    else {
      score[dealer] += scoreShow(...hands[dealer], starter) + scoreShow(...crib, starter, true);
      if (score[dealer] >= GOAL) winner = dealer;
    }
  }
  if (winner >= 0) return winner === 0 ? 1 : 0;
  // Next deal the other player deals.
  return chanceToWin(score[0], score[1], dealer === 1);
}

/** "Which two do I throw?" Player 0 is me. */
function discardSim({ cards, dealer, me = 0, them = 0 }) {
  const unseen = DECK.filter((c) => !cards.includes(c));
  const myDeal = dealer ? 0 : 1;
  const options = SPLITS.map((s) => ({ keep: s.keep.map((i) => cards[i]), thrown: s.throw.map((i) => cards[i]) }));
  const careful = [POLICIES.careful, POLICIES.careful];
  return {
    options: options.length,
    metrics: 2, // points I peg, points they peg
    trial(rng, out) {
      // A fresh deck each time, so a deal depends only on its seed and not on what
      // this worker happened to run before.
      const deck = drawToFront(unseen.slice(), 7, rng);
      const six = deck.slice(0, 6);
      const starter = deck[6];
      const split = chooseSplit(six, !dealer, 'crib');
      const theirKeep = split.keep.map((i) => six[i]);
      const theirThrow = split.throw.map((i) => six[i]);
      const heels = rankOf(starter) === JACK ? 2 : 0;
      for (let o = 0; o < options.length; o++) {
        const { keep, thrown } = options[o];
        const score = [me, them];
        score[myDeal] += heels;
        let winner = score[myDeal] >= GOAL ? myDeal : -1;
        const state = pegState([ranks(keep), ranks(theirKeep)], 1 - myDeal, [
          [...ranks(thrown), rankOf(starter)],
          [...ranks(theirThrow), rankOf(starter)],
        ]);
        const first = playOut(state, careful, rng, [GOAL - score[0], GOAL - score[1]]);
        if (winner < 0) winner = first;
        score[0] += state.pegged[0];
        score[1] += state.pegged[1];
        out.value[o] = finishDeal(score, winner, myDeal, [keep, theirKeep], [...thrown, ...theirThrow], starter);
        out.metric[o * 2] = state.pegged[0];
        out.metric[o * 2 + 1] = state.pegged[1];
      }
      return true;
    },
  };
}

// ---- the order the screen lists choices in ----

// Win chances this close count as equal, and points decide.
export const level = (win) => Math.round(win * 2000);
/** Pegging cards: the best chance to win, then the most points net. */
export const byWinThenNet = (a, b) => level(b.win) - level(a.win) || b.net - a.net;
/** Throws: by win chance when asked (and known), otherwise by points. */
export const byThrow = (useWin) => (a, b) => (useWin ? level(b.win) - level(a.win) : 0) || b.points - a.points;

// Where each number sits in a pegging tally's metrics.
export const PEG = { mine: 0, theirs: 1, replyPoints: 2, replyScores: 3, reply: 4, holds: 18, size: 31 };
const GO = 13;
const HEAT = 0.75; // how strictly the opponent is assumed to follow their best-looking card

/** What the screen needs to know about a half-played deal. */
export function pegTable({ keep, dealer, events = [] }) {
  const first = dealer ? 1 : 0;
  const state = follow(events, first, { hands: [ranks(keep)] });
  const mine = ranks(keep);
  for (const e of state.played) if (e.who === 0) mine.splice(mine.indexOf(e.rank), 1);
  const legal = state.over || state.turn !== 0 ? [] : [...new Set(mine.filter((r) => valueOfRank(r) <= 31 - state.count))].sort((a, b) => a - b);
  return { ...state, mine, legal, first };
}

/**
 * "Which card do I play?" (or, on their turn, "what will they do?").
 * Imagined opponent hands must fit everything seen: they kept what they have
 * played, they hold nothing they should have played at a "go", and hands that
 * make their choices look sensible count for more.
 */
function pegSim(input) {
  const { keep, thrown = [], starter, dealer, me = 0, them = 0, events = [] } = input;
  const myDeal = dealer ? 0 : 1;
  const table = pegTable(input);
  if (table.error) throw new Error(table.error); // never answer a game that could not have happened
  const theirPlayed = table.played.filter((e) => e.who === 1).map((e) => e.rank);
  const myPlayed = table.played.filter((e) => e.who === 0).map((e) => e.rank);
  // The position each of their cards was chosen in.
  const choices = [];
  events.forEach((event, i) => {
    if (event.who !== 1 || event.go) return;
    const before = pegTable({ keep, dealer, events: events.slice(0, i) });
    choices.push({ rank: event.rank, stack: before.stack, count: before.count, myPlayed: before.played.filter((e) => e.who === 0).map((e) => e.rank) });
  });
  const seen = [...keep, ...thrown, starter];
  const options = table.turn === 0 && !table.over ? table.legal : [null];

  // How many of each rank they have been seen to play.
  const shownCount = new Array(13).fill(0);
  for (const r of theirPlayed) shownCount[r]++;

  // Their played cards are put in first and the rest of the six dealt around
  // them. A six holding two fives can be built that way twice as often as one
  // holding a single five (either could have been the "played" one), so each
  // world is divided by the number of ways it could have been built. Without this
  // the odds that they hold another of a played rank come out far too high.
  function waysToBuild(cards) {
    let ways = 1;
    for (let r = 0; r < 13; r++) {
      const played = shownCount[r];
      if (!played) continue;
      let held = 0;
      for (const c of cards) if (rankOf(c) === r) held++;
      for (let i = 0; i < played; i++) ways *= (held - i) / (i + 1);
    }
    return ways;
  }

  // Hands a sensible player would have kept are tried first. If what was seen
  // fits none of them (they play differently from the model), any hand that obeys
  // the rules is allowed, at a weight that only matters when nothing else fits.
  function imagine(rng) {
    for (let attempt = 0; attempt < 120; attempt++) {
      const anyKeep = attempt >= 60;
      const pool = DECK.filter((c) => !seen.includes(c));
      const shown = [];
      for (const r of theirPlayed) {
        const same = pool.filter((c) => rankOf(c) === r);
        if (!same.length) return null;
        const c = same[Math.floor(rng() * same.length)];
        shown.push(c);
        pool.splice(pool.indexOf(c), 1);
      }
      drawToFront(pool, 6 - shown.length, rng);
      const six = [...shown, ...pool.slice(0, 6 - shown.length)];
      // In the second case the played cards are first in `six`, so throwing the last
      // two keeps them. Otherwise shuffle, so position never decides a tied throw.
      if (!anyKeep) drawToFront(six, 6, rng);
      const split = anyKeep ? SPLITS[SPLITS.length - 1] : chooseSplit(six, !dealer, 'crib');
      const kept = split.keep.map((i) => six[i]);
      const rest = ranks(kept);
      let fits = true;
      for (const r of theirPlayed) {
        const at = rest.indexOf(r);
        if (at < 0) {
          fits = false;
          break;
        }
        rest.splice(at, 1);
      }
      // At each "go" they held nothing small enough, counting cards played since.
      if (fits) fits = table.goes.every((go) => go.who !== 1 || [...theirPlayed.slice(go.after), ...rest].every((r) => valueOfRank(r) > 31 - go.count));
      if (fits) return { kept, thrown: split.throw.map((i) => six[i]), rest, weight: (anyKeep ? 1e-4 : 1) / waysToBuild(anyKeep ? kept : six) };
    }
    return null;
  }

  function likelihood(world) {
    let weight = 1;
    for (let i = 0; i < choices.length; i++) {
      const { rank, stack, count, myPlayed: before } = choices[i];
      const hand = [...theirPlayed.slice(i), ...world.rest];
      const state = pegState([hand, new Array(4 - before.length).fill(0)], 0, [[...theirPlayed.slice(0, i), ...ranks(world.thrown), rankOf(starter), ...before], []]);
      state.stack = stack.slice();
      state.count = count;
      let total = 0;
      let chosen = 0;
      for (const r of new Set(hand)) {
        if (valueOfRank(r) > 31 - count) continue;
        const e = Math.exp(carefulScore(state, r) / HEAT);
        total += e;
        if (r === rank) chosen = e;
      }
      weight *= total ? chosen / total : 0;
    }
    return weight;
  }

  return {
    options: options.length,
    choices: options,
    metrics: PEG.size,
    trial(rng, out) {
      const world = imagine(rng);
      if (!world) return false;
      out.weight = world.weight * Math.max(1e-9, likelihood(world));
      const myHand = table.mine;
      const base = pegState([myHand.slice(), world.rest.slice()], table.turn, [
        [...ranks(thrown), rankOf(starter), ...myPlayed, ...theirPlayed],
        [...ranks(world.thrown), rankOf(starter), ...theirPlayed, ...myPlayed],
      ]);
      base.stack = table.stack.slice();
      base.count = table.count;
      base.last = table.last;
      // My throw, or two unseen cards when it was not entered.
      let mineInCrib = thrown;
      if (!thrown.length) {
        const left = DECK.filter((c) => !seen.includes(c) && !world.kept.includes(c) && !world.thrown.includes(c));
        mineInCrib = drawToFront(left, 2, rng).slice(0, 2);
      }
      const crib = [...mineInCrib, ...world.thrown];
      for (let o = 0; o < options.length; o++) {
        const s = cloneState(base);
        const m = o * PEG.size;
        const score = [me, them];
        const need = [GOAL - me, GOAL - them];
        let winner = -1;
        const check = (p) => {
          if (winner < 0 && s.pegged[p] >= need[p]) winner = p;
        };
        let stuck = false; // my card left them nothing to play
        if (options[o] !== null) {
          const { go } = play(s, options[o]);
          // The go point can come at once, when neither of us can add to my card.
          stuck = go > 0 && s.hands[1].length > 0;
          check(0);
        }
        // Their very next card, or a "go".
        if (!done(s)) {
          if (options[o] === null && !canPlay(s, 1)) {
            // Their turn, but this imagined hand has nothing that fits.
            out.metric[m + PEG.reply + GO] = 1;
            const to = sayGo(s);
            if (to >= 0) check(to);
          } else if (s.turn === 1 && !stuck) {
            const r = POLICIES.careful(s);
            const { points } = play(s, r);
            out.metric[m + PEG.reply + r] = 1;
            out.metric[m + PEG.replyPoints] = points;
            out.metric[m + PEG.replyScores] = points ? 1 : 0;
            check(1);
          } else if (s.hands[1].length) out.metric[m + PEG.reply + GO] = 1; // no cards left is not a "go"
        }
        while (!done(s)) {
          const p = s.turn;
          play(s, POLICIES.careful(s));
          check(p);
        }
        out.metric[m + PEG.mine] = s.pegged[0];
        out.metric[m + PEG.theirs] = s.pegged[1];
        for (const r of new Set(world.rest)) out.metric[m + PEG.holds + r] = 1;
        score[0] += s.pegged[0];
        score[1] += s.pegged[1];
        out.value[o] = finishDeal(score, winner, myDeal, [keep, world.kept], crib, starter);
      }
      return true;
    },
  };
}

// ---- strategy lab: whole games ----

export const STYLES = {
  discard: { random: 'Any two', hand: 'Keep the most points', crib: 'Points and the crib' },
  peg: { random: 'Any card', greedy: 'Grab points', careful: 'Watch the reply' },
};

export const LAB = { deals: 0, a: 1, b: 4, margin: 7, skunkA: 8, skunkB: 9, size: 10 }; // a/b: play, hand, crib

/** One game to 121 between players[0] and players[1]. */
export function playGame(players, deals, rng, firstDealer = 0, from = [0, 0]) {
  const score = from.slice();
  const made = [[0, 0, 0], [0, 0, 0]]; // the play, hands, cribs
  const policies = players.map((p) => POLICIES[p.peg]);
  const deck = DECK.slice();
  let dealer = firstDealer;
  let count = 0;
  for (;;) {
    deck.sort((a, b) => a - b); // same order, same shuffle, whoever played last
    drawToFront(deck, 13, deals);
    count++;
    const pone = 1 - dealer;
    const six = [deck.slice(0, 6), deck.slice(6, 12)];
    const starter = deck[12];
    const splits = players.map((p, i) => chooseSplit(six[i], i === dealer, p.discard, rng));
    const hands = splits.map((s, i) => s.keep.map((k) => six[i][k]));
    const crib = splits.flatMap((s, i) => s.throw.map((k) => six[i][k]));
    const add = (p, points, source) => {
      score[p] += points;
      made[p][source] += points;
      return score[p] >= GOAL;
    };
    const end = (winner) => ({ winner, score, made, deals: count });
    if (rankOf(starter) === JACK && add(dealer, 2, 1)) return end(dealer);
    const state = pegState([ranks(hands[0]), ranks(hands[1])], pone, [
      [...ranks(splits[0].throw.map((k) => six[0][k])), rankOf(starter)],
      [...ranks(splits[1].throw.map((k) => six[1][k])), rankOf(starter)],
    ]);
    while (!done(state)) {
      const p = state.turn;
      const { points, go } = play(state, policies[p](state, rng));
      if (add(p, points + go, 0)) return end(p);
    }
    if (add(pone, scoreShow(...hands[pone], starter), 1)) return end(pone);
    if (add(dealer, scoreShow(...hands[dealer], starter), 1)) return end(dealer);
    if (add(dealer, scoreShow(...crib, starter, true), 2)) return end(dealer);
    dealer = pone;
  }
}

/** "Which way of playing wins more?" Each trial is the same cards played twice, seats swapped. */
function labSim({ a, b }) {
  return {
    options: 1,
    metrics: LAB.size,
    trial(rng, out) {
      const seed = (rng() * 4294967296) >>> 0;
      const first = rng() < 0.5 ? 0 : 1;
      let wins = 0;
      for (let swapped = 0; swapped < 2; swapped++) {
        const seats = swapped ? [b, a] : [a, b];
        const game = playGame(seats, makeRng(seed), rng, first);
        const ai = swapped ? 1 : 0;
        const won = game.winner === ai;
        wins += won ? 0.5 : 0;
        out.metric[LAB.deals] += game.deals / 2;
        for (let k = 0; k < 3; k++) {
          out.metric[LAB.a + k] += game.made[ai][k] / game.deals / 2;
          out.metric[LAB.b + k] += game.made[1 - ai][k] / game.deals / 2;
        }
        out.metric[LAB.margin] += (Math.min(GOAL, game.score[ai]) - Math.min(GOAL, game.score[1 - ai])) / 2;
        if (game.score[1 - game.winner] < 91) out.metric[won ? LAB.skunkA : LAB.skunkB] += 0.5;
      }
      out.value[0] = wins;
      return true;
    },
  };
}

export default {
  id: 'cribbage',
  sims: { discard: discardSim, peg: pegSim, lab: labSim },
  exact: { discard: ({ cards, dealer }) => analyseSplits(cards, dealer) },
};
