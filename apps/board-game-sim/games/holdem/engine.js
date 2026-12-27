// Texas hold'em: how often your hand takes the pot, from the cards you can see.
// Heads up with three or more cards on the table it is counted card by card;
// otherwise it is dealt out thousands of times.
import { evaluate, categoryOf, CATEGORIES } from '../shared/poker.js';
import { drawToFront } from '../../sim/rng.js';
import { handClass, topHands } from './hands.js';
import { STRENGTH } from './preflop.js';

export const METRICS = { win: 0, tie: 1, lose: 2, made: 3 }; // made + category 0..8
const SIZE = METRICS.made + CATEGORIES.length;

export function unseenCards(hole, board) {
  const used = new Set([...hole, ...board]);
  return Array.from({ length: 52 }, (_, c) => c).filter((c) => !used.has(c));
}

/** The two-card holdings the other players may have, given how choosy they are. */
export function holdings(deck, range = 100) {
  const kinds = range >= 100 ? null : topHands(STRENGTH, range);
  const out = [];
  for (let i = 0; i < deck.length; i++) {
    for (let j = i + 1; j < deck.length; j++) {
      if (!kinds || kinds.has(handClass(deck[i], deck[j]))) out.push([deck[i], deck[j]]);
    }
  }
  return out;
}

function check({ hole, board, opponents }) {
  if (hole.length !== 2 || ![0, 3, 4, 5].includes(board.length)) throw new Error('Two cards of yours, and 0, 3, 4 or 5 on the table.');
  if (new Set([...hole, ...board]).size !== hole.length + board.length) throw new Error('The same card twice.');
  if (!(opponents >= 1 && opponents <= 9)) throw new Error('One to nine opponents.');
}

/** Dealing it out: one world is the rest of the table and every opponent's cards. */
export function equitySim(input) {
  check(input);
  const { hole, board, opponents, range = 100 } = input;
  const deck = unseenCards(hole, board);
  const pool = range >= 100 ? null : holdings(deck, range);
  const need = 5 - board.length;
  const used = new Uint8Array(52);
  const hands = Array.from({ length: opponents }, () => [0, 0]);
  const seven = new Array(7);

  // With a choosy range each opponent picks a holding from it; a clash of cards
  // throws the whole deal back, so every deal that can happen is equally likely.
  const dealRange = (rng) => {
    for (let tries = 0; tries < 1000; tries++) {
      used.fill(0);
      let ok = true;
      for (let o = 0; o < opponents && ok; o++) {
        const [a, b] = pool[Math.floor(rng() * pool.length)];
        if (used[a] || used[b]) ok = false;
        else {
          used[a] = used[b] = 1;
          hands[o][0] = a;
          hands[o][1] = b;
        }
      }
      if (ok) return true;
    }
    return false;
  };

  return {
    options: 1,
    metrics: SIZE,
    trial(rng, out) {
      const cards = deck.slice();
      let rest;
      if (pool) {
        if (!pool.length || !dealRange(rng)) return false;
        const free = cards.filter((c) => !used[c]);
        rest = drawToFront(free, need, rng);
      } else {
        rest = drawToFront(cards, need + 2 * opponents, rng);
        for (let o = 0; o < opponents; o++) {
          hands[o][0] = rest[need + 2 * o];
          hands[o][1] = rest[need + 2 * o + 1];
        }
      }
      for (let i = 0; i < 5; i++) seven[i + 2] = i < board.length ? board[i] : rest[i - board.length];
      seven[0] = hole[0];
      seven[1] = hole[1];
      const mine = evaluate(seven);
      let best = 0;
      let level = 0; // opponents tied with the best of them
      for (let o = 0; o < opponents; o++) {
        seven[0] = hands[o][0];
        seven[1] = hands[o][1];
        const value = evaluate(seven);
        if (value > best) {
          best = value;
          level = 1;
        } else if (value === best) level++;
      }
      out.value[0] = mine > best ? 1 : mine === best ? 1 / (level + 1) : 0;
      out.metric[mine > best ? METRICS.win : mine === best ? METRICS.tie : METRICS.lose] = 1;
      out.metric[METRICS.made + categoryOf(mine)] = 1;
      return true;
    },
  };
}

/** Whether every deal can simply be looked at: one opponent and the flop or later. */
export const countable = ({ board, opponents }) => opponents === 1 && board.length >= 3;

/** Every way the rest can fall. { deals, equity, win, tie, lose, made: [] } */
export function countEquity(input) {
  check(input);
  if (!countable(input)) throw new Error('Too many deals to count; simulate instead.');
  const { hole, board, range = 100 } = input;
  const deck = unseenCards(hole, board);
  const theirs = holdings(deck, range);
  const need = 5 - board.length;
  const made = new Array(CATEGORIES.length).fill(0);
  let win = 0;
  let tie = 0;
  let lose = 0;
  const mine = [hole[0], hole[1], ...board];
  const other = [0, 0, ...board];
  const value = new Map(); // my hand's value for each way the table can finish
  for (const [a, b] of theirs) {
    other[0] = a;
    other[1] = b;
    const left = deck.filter((c) => c !== a && c !== b);
    const finish = (from, more) => {
      if (!more) {
        const key = mine.length > 6 ? mine[5] * 53 + mine[6] : mine.length > 5 ? mine[5] : 0;
        let m = value.get(key);
        if (m === undefined) value.set(key, (m = evaluate(mine)));
        const t = evaluate(other);
        if (m > t) win++;
        else if (m === t) tie++;
        else lose++;
        made[categoryOf(m)]++;
        return;
      }
      for (let i = from; i < left.length; i++) {
        mine.push(left[i]);
        other.push(left[i]);
        finish(i + 1, more - 1);
        mine.pop();
        other.pop();
      }
    };
    finish(0, need);
  }
  const deals = win + tie + lose;
  return { deals, equity: (win + tie / 2) / deals, win: win / deals, tie: tie / deals, lose: lose / deals, made: made.map((n) => n / deals) };
}

/**
 * Where you stand before any more cards: of the holdings they could have, the
 * share that beats, ties and trails you now, and what the winners have made.
 */
export function standing(input) {
  check(input);
  const { hole, board, range = 100 } = input;
  if (board.length < 3) return null;
  const mine = evaluate([...hole, ...board]);
  const beaten = new Array(CATEGORIES.length).fill(0);
  let ahead = 0;
  let level = 0;
  let behind = 0;
  const theirs = holdings(unseenCards(hole, board), range);
  for (const pair of theirs) {
    const value = evaluate([...pair, ...board]);
    if (value > mine) {
      behind++;
      beaten[categoryOf(value)]++;
    } else if (value === mine) level++;
    else ahead++;
  }
  const n = theirs.length;
  return { holdings: n, ahead: ahead / n, level: level / n, behind: behind / n, beatenBy: beaten.map((x) => x / n), category: categoryOf(mine) };
}

/** For the next card: how many of the unseen ones lift your hand, and to what. */
/** The pairs and sets in a few cards, on the same scale as the hand categories. */
function pairsOn(cards) {
  const count = new Array(13).fill(0);
  for (const c of cards) count[c % 13]++;
  const [a, b] = count.sort((x, y) => y - x);
  return a === 4 ? 7 : a === 3 ? 3 : a === 2 ? (b === 2 ? 2 : 1) : 0;
}

export function outs({ hole, board }) {
  if (board.length !== 3 && board.length !== 4) return null;
  const now = categoryOf(evaluate([...hole, ...board]));
  const to = new Array(CATEGORIES.length).fill(0);
  const deck = unseenCards(hole, board);
  for (const c of deck) {
    const next = categoryOf(evaluate([...hole, ...board, c]));
    // A lift that only the table gets (a pair landing on it) helps everyone.
    const table = board.length === 4 ? categoryOf(evaluate([...board, c])) : pairsOn([...board, c]);
    const rank = c % 13;
    const onlyPairsTable = next <= 2 && board.some((b) => b % 13 === rank) && !hole.some((h) => h % 13 === rank);
    if (next > now && next > table && !onlyPairsTable) to[next]++;
  }
  return { unseen: deck.length, outs: to.reduce((a, b) => a + b, 0), to };
}

/**
 * A flush draw or an open-ended straight draw with nothing else yet: the cards
 * that complete it. Null when the hand is anything else.
 */
export function drawOf(hole, board) {
  const cards = [...hole, ...board];
  if (board.length < 3 || board.length > 4 || categoryOf(evaluate(cards)) !== 0) return null;
  const deck = Array.from({ length: 52 }, (_, c) => c).filter((c) => !cards.includes(c));
  const made = deck.map((c) => [c, categoryOf(evaluate([...cards, c]))]).filter(([, n]) => n >= 4);
  // The draw is yours, not one lying on the table for everyone.
  if (board.length === 4 && made.some(([c]) => categoryOf(evaluate([...board, c])) >= 4)) return null;
  const kind = made.length === 9 && made.every(([, n]) => n === 5) ? 'flush'
    : made.length === 8 && made.every(([, n]) => n === 4) ? 'straight' : null;
  return kind && { kind, cards: made.map(([c]) => c), outs: made.length, unseen: deck.length, toCome: 5 - board.length };
}

/** The chance at least one of `outs` cards arrives with `toCome` cards still to fall. */
export const completeChance = (outs, unseen, toCome) => (toCome === 1 ? outs / unseen : 1 - ((unseen - outs) * (unseen - outs - 1)) / (unseen * (unseen - 1)));

/** What calling costs against what it wins, with no more betting after it. */
export function callValue(equity, pot, toCall) {
  if (!(toCall > 0)) return null;
  return { needed: toCall / (pot + toCall), value: equity * (pot + toCall) - toCall };
}

export default {
  id: 'holdem',
  sims: { equity: equitySim },
  exact: { equity: countEquity, standing, outs },
};
