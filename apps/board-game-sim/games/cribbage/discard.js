// Choosing two cards for the crib.
//
// The hand's expected count is exact (every possible starter). What the two
// thrown cards are worth depends on what the other player throws, which comes
// from tables built by repeated self-play (see scripts/cribbage-tables.mjs).
import { drawToFront, makeRng } from '../../sim/rng.js';
import { DECK, JACK, rankOf, suitOf } from './cards.js';
import { rankTable, scoreShow } from './score.js';
import { CRIB } from './tables.js';

/** The 15 ways to throw two of six, as positions. */
export const SPLITS = [];
for (let i = 0; i < 6; i++) {
  for (let j = i + 1; j < 6; j++) SPLITS.push({ throw: [i, j], keep: [0, 1, 2, 3, 4, 5].filter((k) => k !== i && k !== j) });
}

/** Index of an unordered pair of ranks, 0..90. */
export function pairIndex(a, b) {
  const low = a < b ? a : b;
  const high = a < b ? b : a;
  return low * 13 - (low * (low - 1)) / 2 + (high - low);
}

const ranksGone = new Uint8Array(13);
const suitsGone = new Uint8Array(4);

function look(six) {
  ranksGone.fill(0);
  suitsGone.fill(0);
  for (const c of six) {
    ranksGone[rankOf(c)]++;
    suitsGone[suitOf(c)]++;
  }
}

/** Exact expected count of a kept four, having seen six cards. Call look(six) first. */
function expectedHand(a, b, c, d) {
  const t = rankTable();
  const base = rankOf(a) + 13 * rankOf(b) + 169 * rankOf(c) + 2197 * rankOf(d);
  let sum = 0;
  for (let r = 0; r < 13; r++) sum += (4 - ranksGone[r]) * t[base + 28561 * r];
  const suit = suitOf(a);
  if (suitOf(b) === suit && suitOf(c) === suit && suitOf(d) === suit) sum += 4 * 46 + (13 - suitsGone[suit]);
  if (rankOf(a) === JACK) sum += 13 - suitsGone[suitOf(a)];
  if (rankOf(b) === JACK) sum += 13 - suitsGone[suitOf(b)];
  if (rankOf(c) === JACK) sum += 13 - suitsGone[suitOf(c)];
  if (rankOf(d) === JACK) sum += 13 - suitsGone[suitOf(d)];
  return sum / 46;
}

/** All 15 throws of six: the hand's exact average and the crib's usual worth. */
export function splitValues(six, isDealer, crib = CRIB) {
  look(six);
  const values = isDealer ? crib.dealer : crib.pone;
  return SPLITS.map((s) => {
    const [i, j] = s.throw;
    const [a, b, c, d] = s.keep;
    const hand = expectedHand(six[a], six[b], six[c], six[d]);
    const worth = values[pairIndex(rankOf(six[i]), rankOf(six[j]))];
    return { keep: s.keep.map((k) => six[k]), thrown: [six[i], six[j]], hand, crib: worth, total: hand + (isDealer ? worth : -worth) };
  });
}

/**
 * Which two a player throws. 'random'; 'hand' keeps the most points; 'crib' also
 * counts what the throw is worth to whoever owns the crib.
 */
export function chooseSplit(six, isDealer, style = 'crib', rng = Math.random, crib = CRIB) {
  if (style === 'random') return SPLITS[Math.floor(rng() * SPLITS.length)];
  look(six);
  const values = isDealer ? crib.dealer : crib.pone;
  const sign = style === 'crib' ? (isDealer ? 1 : -1) : 0;
  let best;
  let top = -Infinity;
  for (const split of SPLITS) {
    const [i, j] = split.throw;
    const [a, b, c, d] = split.keep;
    const value = expectedHand(six[a], six[b], six[c], six[d]) + sign * values[pairIndex(rankOf(six[i]), rankOf(six[j]))];
    if (value > top) {
      top = value;
      best = split;
    }
  }
  return best;
}

/** Their hands dealt to learn what they throw when I hold these six. */
export const THEIR_HANDS = 300_000;

/**
 * What the other player throws depends on which cards I hold: with two fives in
 * my hand they are far less likely to have one. So deal them six from the 46 I
 * cannot see, many times over, and let them throw.
 *
 * The cut matters too: it cannot be one of the four they kept. So for each pair
 * they throw this gives, for every card, the chance that they throw that pair
 * AND that card is then cut from the 40 left.
 * Returns [{ a, b, share, cut }] where `share` adds to 1 over all pairs and
 * `cut[card]` adds to `share` over all cards.
 */
export function theirThrows(six, isDealer, hands = THEIR_HANDS) {
  const deck = DECK.filter((c) => !six.includes(c));
  const rng = makeRng(1); // the same six cards always give the same figures
  const count = new Uint32Array(52 * 52);
  const kept = new Uint32Array(52 * 52 * 52); // [pair * 52 + card] times it stayed in their hand
  for (let i = 0; i < hands; i++) {
    drawToFront(deck, 6, rng);
    const theirs = deck.slice(0, 6);
    const split = chooseSplit(theirs, !isDealer, 'crib');
    const a = theirs[split.throw[0]];
    const b = theirs[split.throw[1]];
    const pair = a < b ? a * 52 + b : b * 52 + a;
    count[pair]++;
    for (const k of split.keep) kept[pair * 52 + theirs[k]]++;
  }
  const pairs = [];
  for (let i = 0; i < count.length; i++) {
    if (!count[i]) continue;
    const a = (i / 52) | 0;
    const b = i % 52;
    const cut = new Float64Array(52);
    for (const c of deck) if (c !== a && c !== b) cut[c] = (count[i] - kept[i * 52 + c]) / hands / 40;
    pairs.push({ a, b, share: count[i] / hands, cut });
  }
  return pairs;
}

/**
 * The 15 throws. The hand is counted over all 46 starters, exactly. The crib is
 * counted over every pair they throw and every card that can then be cut,
 * weighted by the hands dealt above (good to about 0.01 of a point).
 * `theyThrow` is that weighting by rank pair.
 */
export function analyseSplits(six, isDealer, hands = THEIR_HANDS) {
  const unseen = DECK.filter((c) => !six.includes(c));
  const pairs = theirThrows(six, isDealer, hands);
  const theyThrow = new Array(91).fill(0);
  for (const { a, b, share } of pairs) theyThrow[pairIndex(rankOf(a), rankOf(b))] += share;
  const rows = SPLITS.map((split) => {
    const keep = split.keep.map((i) => six[i]);
    const thrown = split.throw.map((i) => six[i]);
    const hand = { mean: 0, min: 99, max: 0, dist: new Array(30).fill(0), cuts: [] };
    for (const starter of unseen) {
      const score = scoreShow(...keep, starter);
      hand.mean += score / unseen.length;
      hand.dist[score] += 1 / unseen.length;
      if (score < hand.min) hand.min = score;
      if (score > hand.max) hand.max = score;
      hand.cuts.push([starter, score]);
    }
    const crib = { mean: 0, dist: new Array(30).fill(0) };
    const [x, y] = thrown;
    for (const { a, b, cut } of pairs) {
      for (const starter of unseen) {
        if (!cut[starter]) continue;
        const score = scoreShow(x, y, a, b, starter, true);
        crib.mean += score * cut[starter];
        crib.dist[score] += cut[starter];
      }
    }
    return { keep, thrown, hand, crib };
  });
  return { rows, theyThrow };
}
