// Farkle's scoring. Six dice; a set of dice scores only if every die in it counts.
// Tables vary between homes and editions, so the common differences are settings.

export const DEFAULT_RULES = {
  threeOnes: 1000, // some editions: 300
  threePairs: 1500, // 0 means three pairs do not score
  kinds: 'flat', // 4/5/6 of a kind: 'flat' 1000/2000/3000, or 'double' the three-of-a-kind each extra die
  straight: 1500,
  twoTriplets: 2500,
  fourPair: 0, // four alike and a pair; the boxed game scores 1500
  entry: 500, // points needed in one turn before you first bank; 0 for none
  goal: 10_000,
};

export const rulesKey = (r) => [r.threeOnes, r.threePairs, r.kinds, r.straight, r.twoTriplets, r.fourPair, r.entry].join('|');

const counts = (dice) => {
  const c = [0, 0, 0, 0, 0, 0, 0];
  for (const d of dice) c[d]++;
  return c;
};

/** The best score for `k` dice showing `face` where all k must count, or -1. */
function faceScore(face, k, rules) {
  const single = face === 1 ? 100 : face === 5 ? 50 : 0;
  if (!k) return 0;
  let best = single ? single * k : -1;
  const three = face === 1 ? rules.threeOnes : face * 100;
  for (let m = 3; m <= k; m++) {
    const kind = m === 3 ? three : rules.kinds === 'double' ? three * 2 ** (m - 3) : (m - 3) * 1000;
    const rest = k - m;
    if (rest && !single) continue;
    best = Math.max(best, kind + rest * single);
  }
  return best;
}

/** What these dice score when set aside together: { points, name } or null. */
export function scoreSet(dice, rules = DEFAULT_RULES) {
  if (!dice.length) return null;
  const c = counts(dice);
  let points = 0;
  for (let f = 1; f <= 6; f++) {
    const s = faceScore(f, c[f], rules);
    if (s < 0) {
      points = -1;
      break;
    }
    points += s;
  }
  let name = '';
  if (dice.length === 6) {
    const groups = c.slice(1).filter(Boolean);
    const special = [];
    if (groups.length === 6) special.push([rules.straight, 'a 1 to 6 run']);
    if (rules.threePairs && groups.length === 3 && groups.every((n) => n === 2)) special.push([rules.threePairs, 'three pairs']);
    if (groups.length === 2 && groups.every((n) => n === 3)) special.push([rules.twoTriplets, 'two triplets']);
    if (rules.fourPair && groups.length === 2 && groups.includes(4) && groups.includes(2)) special.push([rules.fourPair, 'four alike and a pair']);
    for (const [value, what] of special) if (value > points) [points, name] = [value, what];
  }
  return points > 0 ? { points, name: name || nameOf(c, rules) } : null;
}

const WORDS = ['', 'one', 'two', 'three', 'four', 'five', 'six'];

function nameOf(c, rules) {
  const parts = [];
  for (let f = 1; f <= 6; f++) {
    if (!c[f]) continue;
    if (c[f] >= 3) {
      // Whichever is worth more: the whole group, or three of them plus singles.
      const single = f === 1 ? 100 : f === 5 ? 50 : 0;
      const three = f === 1 ? rules.threeOnes : f * 100;
      const whole = c[f] === 3 ? three : rules.kinds === 'double' ? three * 2 ** (c[f] - 3) : (c[f] - 3) * 1000;
      if (faceScore(f, c[f], rules) === whole) parts.push(`${WORDS[c[f]]} ${f}s`);
      else parts.push(`three ${f}s and ${WORDS[c[f] - 3]} more ${f}`);
    } else parts.push(c[f] === 1 ? `a ${f}` : `two ${f}s`);
  }
  return parts.join(', ');
}

/**
 * The ways to set dice aside from a roll: for each number of dice used, the most
 * points and one choice of dice (positions) that makes them.
 */
export function keepsOf(dice, rules = DEFAULT_RULES) {
  const best = new Map();
  for (let mask = 1; mask < 1 << dice.length; mask++) {
    const keep = dice.map((_, i) => i).filter((i) => mask & (1 << i));
    const score = scoreSet(keep.map((i) => dice[i]), rules);
    if (!score) continue;
    const old = best.get(keep.length);
    if (!old || score.points > old.points) best.set(keep.length, { used: keep.length, points: score.points, keep, name: score.name });
  }
  return [...best.values()].sort((a, b) => a.used - b.used);
}

const tables = new Map();

/** Every distinct roll of 1 to 6 dice, how likely it is, and its keeps. */
export function rollTable(rules = DEFAULT_RULES) {
  const key = rulesKey(rules);
  if (tables.has(key)) return tables.get(key);
  const table = [[]];
  for (let n = 1; n <= 6; n++) {
    const rolls = [];
    const build = (from, dice) => {
      if (dice.length === n) {
        // How many orderings of these faces there are.
        let ways = factorial(n);
        for (const k of counts(dice)) ways /= factorial(k);
        rolls.push({ dice, p: ways / 6 ** n, keeps: keepsOf(dice, rules).map(({ used, points }) => [used, points]) });
        return;
      }
      for (let f = from; f <= 6; f++) build(f, [...dice, f]);
    };
    build(1, []);
    table.push(rolls);
  }
  tables.set(key, table);
  return table;
}

const factorial = (n) => (n < 2 ? 1 : n * factorial(n - 1));

/**
 * The totals a turn can really hold with 0 to 5 dice set aside, before any hot
 * dice: totals[k] is what k set-aside dice can be worth.
 */
export function heldTotals(rules = DEFAULT_RULES) {
  const table = rollTable(rules);
  const alone = table.map((rolls, n) => [...new Set(rolls.flatMap((r) => r.keeps.filter(([used]) => used === n).map(([, points]) => points)))]);
  const totals = [new Set([0])];
  for (let k = 1; k <= 5; k++) {
    totals.push(new Set());
    for (let j = 1; j <= k; j++) for (const before of totals[k - j]) for (const points of alone[j]) totals[k].add(before + points);
  }
  return totals.map((set) => [...set].sort((a, b) => a - b));
}

/** The chance a roll of n dice scores nothing. */
export const farkleChance = (n, rules = DEFAULT_RULES) => rollTable(rules)[n].reduce((s, r) => s + (r.keeps.length ? 0 : r.p), 0);
