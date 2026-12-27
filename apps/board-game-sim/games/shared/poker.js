// How good a poker hand is: the best five cards out of however many are given
// (five or more). A bigger number is a better hand; equal numbers tie.
// Cards are numbers as in cribbage/cards.js (ace is rank 0, but plays high here).

export const CATEGORIES = ['High card', 'One pair', 'Two pair', 'Three of a kind', 'Straight', 'Flush', 'Full house', 'Four of a kind', 'Straight flush'];

const STEP = 16 ** 5;
export const categoryOf = (value) => Math.floor(value / STEP);
export const high = (c) => (c % 13 || 13) + 1; // 2..14

/** The top card of the best straight in a set of ranks (a bit per rank), or 0. */
function straightTop(mask) {
  if (mask & (1 << 14)) mask |= 2; // the ace also plays below the two
  const run = mask & (mask << 1) & (mask << 2) & (mask << 3) & (mask << 4);
  return run ? 31 - Math.clz32(run) : 0;
}

const count = new Int8Array(15);
const suitMask = new Int32Array(4);
const suitSize = new Int8Array(4);

export function evaluate(cards) {
  count.fill(0);
  suitMask.fill(0);
  suitSize.fill(0);
  let ranks = 0;
  for (let i = 0; i < cards.length; i++) {
    const c = cards[i];
    const r = (c % 13 || 13) + 1;
    const s = (c / 13) | 0;
    count[r]++;
    ranks |= 1 << r;
    suitMask[s] |= 1 << r;
    suitSize[s]++;
  }

  let flushMask = 0; // the suit whose best five are highest
  let flushTop = 0;
  for (let s = 0; s < 4; s++) {
    if (suitSize[s] < 5) continue;
    const top = straightTop(suitMask[s]);
    if (top > flushTop) flushTop = top;
    let mask = suitMask[s];
    let five = 0;
    for (let n = 0; n < 5; n++) {
      const bit = 1 << (31 - Math.clz32(mask));
      five |= bit;
      mask ^= bit;
    }
    if (five > flushMask) flushMask = five;
  }
  if (flushTop) return 8 * STEP + flushTop;

  let quad = 0;
  let trip = 0;
  let trip2 = 0;
  let pair = 0;
  let pair2 = 0;
  for (let r = 14; r >= 2; r--) {
    const n = count[r];
    if (n === 4) quad ||= r;
    else if (n === 3) {
      if (!trip) trip = r;
      else trip2 ||= r;
    } else if (n === 2) {
      if (!pair) pair = r;
      else pair2 ||= r;
    }
  }
  if (quad) return 7 * STEP + quad * 16 + topRanks(ranks & ~(1 << quad), 1);
  if (trip && (trip2 || pair)) return 6 * STEP + trip * 16 + Math.max(trip2, pair);
  if (flushMask) return 5 * STEP + topRanks(flushMask, 5);
  const straight = straightTop(ranks);
  if (straight) return 4 * STEP + straight;
  if (trip) return 3 * STEP + trip * 256 + topRanks(ranks & ~(1 << trip), 2);
  if (pair2) return 2 * STEP + pair * 256 + pair2 * 16 + topRanks(ranks & ~(1 << pair) & ~(1 << pair2), 1);
  if (pair) return STEP + pair * 4096 + topRanks(ranks & ~(1 << pair), 3);
  return topRanks(ranks, 5);
}

/** The n highest ranks in a mask, packed four bits each. */
function topRanks(mask, n) {
  let out = 0;
  for (let i = 0; i < n; i++) {
    const r = mask ? 31 - Math.clz32(mask) : 0;
    out = out * 16 + r;
    mask &= ~(1 << r);
  }
  return out;
}

/** "Two pair, kings and fours": the hand's name in words. */
export function nameOf(value) {
  const category = categoryOf(value);
  if (category === 8 && value % STEP === 14) return 'Royal flush';
  return CATEGORIES[category];
}
