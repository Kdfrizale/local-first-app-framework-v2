// After a miss: which small change to one burn gets closer? Found by flying each
// change through the same gravity, never guessed.
import { DAY } from './bodies.js';
import { fly } from './goals.js';
import { encounter } from './report.js';

/**
 * How good a flight is: goals met, then fuel over the tank, then how short of the
 * next goal. For a planet or moon, being there at the same time comes before how
 * close the path happened to pass (a closest point beside the start says nothing).
 */
export function rank(mission, { sys, track, result }) {
  const done = result.goals.filter((g) => g.done).length;
  const over = Math.max(0, result.fuel - mission.budget);
  const k = result.goals.findIndex((g) => !g.done);
  if (k < 0) return { done, over, miss: 0 };
  const goal = mission.goals[k];
  let miss = result.goals[k].miss;
  const i = sys.bodies.findIndex((b) => b.id === goal.body);
  if (goal.type === 'flyby' && i >= 0) {
    const b = sys.bodies[i];
    const reach = Math.max(b.soi, 4 * goal.maxAlt);
    if (track.crash?.body === goal.body) miss = 0.5; // on target, a touch too well
    else if (result.goals[k].closest <= reach) miss /= 1000; // on time: only the distance now, always under 1
    else {
      const { best, lo, hi } = encounter(sys, track, i, k > 0 ? result.goals[k - 1].at : 0);
      if (!best) miss = 100 + Math.max(b.a - hi, lo - b.a) / b.a;
      else if (Math.abs(best.lead) * b.a > reach) miss = 10 + Math.abs(best.lead);
      else miss = 1 + miss / 1000;
    }
  }
  return { done, over, miss };
}
const closer = (a, b) => a.done > b.done || (a.done === b.done && (a.over < b.over - 1e-6 || (a.over <= b.over + 1e-6 && a.miss < b.miss - 1e-6)));

// Two sizes of step, coarse first, so that a near miss still gets an answer.
function steps(mission) {
  const days = mission.days;
  const times = days <= 5 ? [600, 60] : days <= 30 ? [3600, 300] : days <= 100 ? [DAY, 3600] : [5 * DAY, DAY / 4];
  return [0, 1].map((i) => ({ pro: [0.05, 0.005][i], out: [0.05, 0.005][i], when: times[i] }));
}

export function words(key, sign, burn) {
  if (key === 'when') return sign > 0 ? 'burn a bit later' : 'burn a bit earlier';
  if (key === 'out') return sign > 0 ? 'aim a bit more outward' : 'aim a bit more inward';
  if (burn.pro < 0) return sign > 0 ? 'brake a bit less' : 'brake a bit more';
  return sign > 0 ? 'push a bit harder' : 'push a bit softer';
}

/**
 * Try changing burn `index` each way. A generator, one flight per step, so the
 * screen can stay lively between them. Returns { text, plan } or null.
 */
export function* search(mission, sys, plan, index, only) {
  const burn = plan[index];
  if (!burn) return null;
  // `only` narrows it, for a miss that is about timing and not about the push
  const keys = ['pro', 'out', 'when'].filter((k) => (!mission.tools || mission.tools.includes(k)) && (!only || only.includes(k)));
  const start = rank(mission, fly(mission, plan, { sys }));
  for (const size of steps(mission)) {
    let best = null;
    for (const key of keys) {
      for (const sign of [1, -1]) {
        const changed = { ...burn };
        if (key === 'when') changed.day = burn.day + (sign * size.when) / DAY;
        else changed[key] = burn[key] + sign * size[key];
        if (changed.day < 0 || changed.day > mission.days) continue;
        const next = plan.map((b, i) => (i === index ? changed : b));
        const got = rank(mission, fly(mission, next, { sys }));
        if (closer(got, best?.rank ?? start)) best = { rank: got, plan: next, text: words(key, sign, burn) };
        yield;
      }
    }
    if (best) return best;
  }
  return null;
}

/** The same, all at once. */
export function advise(mission, sys, plan, index = plan.length - 1, only) {
  const it = search(mission, sys, plan, index, only);
  let step = it.next();
  while (!step.done) step = it.next();
  return step.value;
}
