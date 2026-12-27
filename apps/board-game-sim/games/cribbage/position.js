// Board position: who is likely to win from here, not just who scores more.
//
// One table, W[dealer][other] = chance the player about to deal wins, is filled
// backwards from 121 using how many points a deal tends to bring (measured by
// self-play, in tables.js). Points are counted in the real order: his heels,
// the play, the non-dealer's hand, then the dealer's hand and crib.
import { DEAL } from './tables.js';

export const GOAL = 121;
const HEELS = 4 / 52; // a jack is cut: two to the dealer

export function winTable(deal = DEAL, goal = GOAL) {
  const at = (d, p) => d * goal + p;
  const W = new Float64Array(goal * goal);
  const afterHand = new Float64Array(goal * goal); // dealer's hand and crib still to count
  const afterPlay = new Float64Array(goal * goal); // both hands still to count
  const nonzero = (list) => list.map((chance, points) => [points, chance]).filter(([, chance]) => chance);
  const poneHand = nonzero(deal.poneHand);
  const dealerShow = nonzero(deal.dealerShow);

  // Every deal gives at least one point, so higher totals are always ready first.
  for (let total = 2 * (goal - 1); total >= 0; total--) {
    const from = Math.max(0, total - goal + 1);
    const to = Math.min(goal - 1, total);
    for (let d = from; d <= to; d++) {
      const p = total - d;
      let win = 0;
      for (const [heels, chance] of [[0, 1 - HEELS], [2, HEELS]]) {
        if (d + heels >= goal) {
          win += chance;
          continue;
        }
        for (const [pone, dealer, odds] of deal.peg) {
          const d2 = d + heels + dealer;
          const p2 = p + pone;
          // Both out during the play: the measured chance the dealer got there first.
          const first = () => deal.race?.[goal - d - heels - 1]?.[goal - p - 1] ?? 0.5;
          const value = d2 >= goal ? (p2 >= goal ? first() : 1) : p2 >= goal ? 0 : afterPlay[at(d2, p2)];
          win += chance * odds * value;
        }
      }
      W[at(d, p)] = win;
    }
    for (let d = from; d <= to; d++) {
      const p = total - d;
      let win = 0;
      for (const [points, chance] of dealerShow) win += chance * (d + points >= goal ? 1 : 1 - W[at(p, d + points)]);
      afterHand[at(d, p)] = win;
    }
    for (let d = from; d <= to; d++) {
      const p = total - d;
      let win = 0;
      for (const [points, chance] of poneHand) win += chance * (p + points >= goal ? 0 : afterHand[at(d, p + points)]);
      afterPlay[at(d, p)] = win;
    }
  }
  return W;
}

let cached;
/** My chance to win when the next deal starts at these scores. */
export function chanceToWin(me, them, iDeal) {
  cached ??= winTable();
  if (me >= GOAL) return 1;
  if (them >= GOAL) return 0;
  return iDeal ? cached[me * GOAL + them] : 1 - cached[them * GOAL + me];
}
