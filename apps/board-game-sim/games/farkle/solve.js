// A Farkle turn worked out exactly, with no dealing at random.
//
// value(s, n): the points a turn is worth on average when you hold s points this
// turn, are about to roll n dice, and play every later choice as well as it can
// be played. A keep always adds at least 50, so working from large s downwards
// settles every case in one pass.
import { DEFAULT_RULES, rollTable, rulesKey } from './rules.js';

const STEP = 50;
// Far past any total worth rolling with: banking is certainly right up here.
export const CAP = 40_000;
const TOP = CAP / STEP;

const turns = new Map();

export function solveTurn(rules = DEFAULT_RULES) {
  const key = rulesKey(rules);
  if (turns.has(key)) return turns.get(key);
  const table = rollTable(rules);
  const roll = new Float64Array(TOP * 7); // value of rolling, [s / 50][dice]
  const canBank = (i) => i > 0 && i * STEP >= rules.entry;
  const best = (i, n) => {
    if (i >= TOP) return i * STEP;
    const v = roll[i * 7 + n];
    return canBank(i) && i * STEP >= v ? i * STEP : v;
  };
  for (let i = TOP - 1; i >= 0; i--) {
    for (let n = 1; n <= 6; n++) {
      let total = 0;
      for (const r of table[n]) {
        let most = 0;
        for (const [used, points] of r.keeps) {
          const v = best(i + points / STEP, n - used || 6);
          if (v > most) most = v;
        }
        total += r.p * most;
      }
      roll[i * 7 + n] = total;
    }
  }
  const solved = {
    rules,
    /** Rolling n dice while holding s this turn. */
    roll: (s, n) => (s >= CAP ? s : roll[(s / STEP) * 7 + n]),
    /** Holding s with n dice to roll: the better of banking and rolling. */
    best: (s, n) => best(s / STEP, n),
    /** True when banking s is at least as good as rolling n dice. */
    bank: (s, n) => canBank(s / STEP) && s >= (s >= CAP ? s : roll[(s / STEP) * 7 + n]),
    /** The smallest turn total at which you should stop with n dice left. */
    stopAt(n) {
      for (let i = 1; i < TOP; i++) if (canBank(i) && i * STEP >= roll[i * 7 + n]) return i * STEP;
      return CAP;
    },
  };
  turns.set(key, solved);
  return solved;
}

/**
 * The last turn: you must reach `need` more points or lose. chance(need, n) is
 * the best chance of getting there rolling n dice.
 */
export function solveReach(rules = DEFAULT_RULES, need = 10_000) {
  const table = rollTable(rules);
  const top = Math.ceil(need / STEP);
  const odds = new Float64Array((top + 1) * 7);
  for (let j = 1; j <= top; j++) {
    for (let n = 1; n <= 6; n++) {
      let total = 0;
      for (const r of table[n]) {
        let most = 0;
        for (const [used, points] of r.keeps) {
          const left = j - points / STEP;
          const v = left <= 0 ? 1 : odds[left * 7 + (n - used || 6)];
          if (v > most) most = v;
        }
        total += r.p * most;
      }
      odds[j * 7 + n] = total;
    }
  }
  return { chance: (more, n) => (more <= 0 ? 1 : odds[Math.ceil(more / STEP) * 7 + n]) };
}

/**
 * Every way to play a roll: which dice to keep, and whether to stop. `held` is
 * what this turn already has. With `need`, ranked by the chance of reaching it.
 */
export function choices(dice, keeps, held, { turn, reach, need }) {
  return keeps.map((k) => {
    const total = held + k.points;
    const next = dice.length - k.used || 6;
    if (need !== undefined) {
      const chance = reach.chance(need - total, next);
      return { ...k, total, next, chance, value: chance, bank: total >= need };
    }
    const rolling = turn.roll(total, next);
    const bank = turn.bank(total, next);
    return { ...k, total, next, rolling, bank, value: bank ? total : rolling, hot: k.used === dice.length };
  }).sort((a, b) => b.value - a.value || b.points - a.points);
}
