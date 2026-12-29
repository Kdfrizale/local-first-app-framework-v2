// What each Farkle level asks. Every level assumes you are already on the board,
// so banking is always allowed.
import { DEFAULT_RULES, keepsOf, heldTotals } from './rules.js';
import { solveTurn, solveReach, choices } from './solve.js';

export const GOALS = {
  bank: 'Stop with what you hold, or risk it for more?',
  keep: 'Set dice aside, then stop or roll on.',
  last: 'Your last turn: only reaching the target counts.',
};
export const LEVEL_IDS = [['bank', 'Bank or roll?'], ['keep', 'What to keep'], ['last', 'Last turn']];

export const levelRules = (rules = DEFAULT_RULES) => ({ ...rules, entry: 0 });
const whole = (rng, from, to) => from + Math.floor(rng() * (to - from + 1));
export const rollDice = (n, rng = Math.random) => Array.from({ length: n }, () => whole(rng, 1, 6));

const pickFrom = (list, rng) => list[Math.floor(rng() * list.length)];

/**
 * Points and dice left, chosen so that banking is right about half the time. The
 * total is one the set-aside dice can really make. With 4 or 5 dice left they
 * can never make enough to stop, so those are not asked.
 */
export function dealBank(rules, rng = Math.random) {
  const own = levelRules(rules);
  const turn = solveTurn(own);
  const bankIsRight = rng() < 0.5;
  const n = whole(rng, 1, 3);
  const line = turn.stopAt(n);
  const totals = heldTotals(own)[6 - n];
  const near = totals.filter((t) => (bankIsRight ? t >= line && t <= line + 400 : t < line && t >= line - 300));
  return { held: pickFrom(near.length ? near : totals, rng), n };
}

/** A roll with a real choice in it: often one where taking every point is wrong. */
export function dealKeep(rules, rng = Math.random) {
  const own = levelRules(rules);
  const turn = solveTurn(own);
  const totals = heldTotals(own);
  const trap = rng() < 0.6;
  let spare = null;
  for (let attempt = 0; attempt < 400; attempt++) {
    const dice = rollDice(whole(rng, 3, 6), rng);
    const held = pickFrom(totals[6 - dice.length], rng);
    const list = choices(dice, keepsOf(dice, own), held, { turn });
    if (list.length < 2) continue;
    const gap = list[0].value - list[1].value;
    if (gap < 20) continue;
    spare = { held, dice };
    const most = Math.max(...list.map((c) => c.points));
    if ((list[0].points < most) === trap) return spare;
  }
  return spare;
}

/** So far short that no single keep gets there. */
export function dealLast(rules, rng = Math.random) {
  const own = levelRules(rules);
  let spare = null;
  for (let attempt = 0; attempt < 400; attempt++) {
    const dice = rollDice(whole(rng, 3, 6), rng);
    const keeps = keepsOf(dice, own);
    if (keeps.length < 2) continue;
    const need = 50 * whole(rng, 8, 30);
    if (keeps.some((k) => k.points >= need)) continue;
    const list = choices(dice, keeps, 0, { reach: solveReach(own, need), need });
    spare ??= { need, dice };
    if (list[0].chance >= 0.08 && list[0].chance - list[1].chance >= 0.03) return { need, dice };
  }
  return spare;
}
