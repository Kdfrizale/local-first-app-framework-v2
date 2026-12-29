// What a set of settlements earns, and how long until it can pay for something.
// Both are counted exactly from the 36 two-dice rolls. The robber, trades with
// other players and hand limits are left out.
import { CORNERS, DESERT, ways } from './rules.js';

/** Cards gained for each roll: [ways out of 36, [brick, wood, sheep, wheat, ore]]. */
export function production(board, buildings, cities = []) {
  const byRoll = new Map();
  for (const corner of buildings) {
    for (const h of CORNERS[corner].hexes) {
      const [terrain, number] = board[h];
      if (terrain === DESERT || !number) continue;
      if (!byRoll.has(number)) byRoll.set(number, [0, 0, 0, 0, 0]);
      byRoll.get(number)[terrain] += cities.includes(corner) ? 2 : 1;
    }
  }
  return [...byRoll].map(([number, gain]) => [ways(number), gain]);
}

/** Cards per 36 rolls of each resource. */
export function perThirtySix(prod) {
  const total = [0, 0, 0, 0, 0];
  for (const [w, gain] of prod) gain.forEach((n, r) => (total[r] += w * n));
  return total;
}

/** Can `have` pay `cost`, trading spare cards to the bank at `rates` (4, 3 or 2 to 1)? */
export function affords(have, cost, rates) {
  let short = 0;
  let spare = 0;
  for (let r = 0; r < 5; r++) {
    if (have[r] < cost[r]) short += cost[r] - have[r];
    else spare += Math.floor((have[r] - cost[r]) / rates[r]);
  }
  return spare >= short;
}

const key = (h) => h[0] + 64 * (h[1] + 64 * (h[2] + 64 * (h[3] + 64 * h[4])));
const add = (h, gain) => [h[0] + gain[0], h[1] + gain[1], h[2] + gain[2], h[3] + gain[3], h[4] + gain[4]];

/**
 * The average number of rolls, everyone's included, until you can build `cost`,
 * starting empty-handed. Cards only pile up, so each hand is settled from the
 * hands that can follow it.
 */
export function rollsToBuild(prod, cost, rates = [4, 4, 4, 4, 4]) {
  if (affords([0, 0, 0, 0, 0], cost, rates)) return 0;
  if (!prod.length) return Infinity;
  const moving = prod.reduce((s, [w]) => s + w, 0) / 36;
  const memo = new Map();
  const from = (have) => {
    const k = key(have);
    let value = memo.get(k);
    if (value === undefined) {
      let sum = 1;
      for (const [w, gain] of prod) {
        const next = add(have, gain);
        if (!affords(next, cost, rates)) sum += (w / 36) * from(next);
      }
      value = sum / moving;
      memo.set(k, value);
    }
    return value;
  };
  return from([0, 0, 0, 0, 0]);
}

/** The chance you can build `cost` within `rolls` rolls. */
export function chanceWithin(prod, cost, rolls, rates = [4, 4, 4, 4, 4]) {
  if (affords([0, 0, 0, 0, 0], cost, rates)) return 1;
  const still = 1 - prod.reduce((s, [w]) => s + w, 0) / 36;
  let hands = new Map([[0, { have: [0, 0, 0, 0, 0], p: 1 }]]);
  let done = 0;
  for (let i = 0; i < rolls; i++) {
    const next = new Map();
    const put = (have, p) => {
      const k = key(have);
      const old = next.get(k);
      if (old) old.p += p;
      else next.set(k, { have, p });
    };
    for (const { have, p } of hands.values()) {
      put(have, p * still);
      for (const [w, gain] of prod) {
        const more = add(have, gain);
        if (affords(more, cost, rates)) done += (p * w) / 36;
        else put(more, (p * w) / 36);
      }
    }
    hands = next;
  }
  return done;
}

/** Bank rates with a harbor: null, 'any' (3 to 1) or a resource number (2 to 1). */
export function ratesFor(port) {
  if (port === 'any') return [3, 3, 3, 3, 3];
  const rates = [4, 4, 4, 4, 4];
  if (Number.isInteger(port)) rates[port] = 2;
  return rates;
}
