// Why a flight missed, in terms of what happened, worked out from the flight
// itself. It names the cause and leaves the fix to the player.
import { DAY, AU } from './bodies.js';
import { bodyState, orbitOf, stateAt } from './physics.js';
import { distanceText } from './goals.js';

const TURN = 2 * Math.PI;
/** Angle a - b, wrapped to (-π, π]. */
export const angleBetween = (a, b) => a - b - TURN * Math.round((a - b) / TURN);

const bodyIndex = (sys, id) => sys.bodies.findIndex((b) => b.id === id);
const nameOf = (sys, id) => (id === sys.center.id ? sys.center.name : sys.bodies[bodyIndex(sys, id)].name);
const the = (name) => (name === 'Moon' || name === 'Sun' || name === 'Station' ? `the ${name === 'Station' ? 'station' : name}` : name);
const far = (sys, km) => (sys.center.id === 'sun' && Math.abs(km) > 0.05 * AU ? `${(km / AU).toFixed(2)} AU` : distanceText(km));
const day = (t) => (t < 2 * DAY ? `after ${(t / 3600).toFixed(1)} hours` : `on day ${Math.round(t / DAY)}`);

/** The direction of body i as seen from what it circles, at time t. */
export function bearing(sys, i, t) {
  const b = sys.bodies[i];
  const p = bodyState(sys, i, t), o = bodyState(sys, b.parent, t);
  return Math.atan2(p.y - o.y, p.x - o.x);
}

/**
 * Where the probe crosses (or just touches, within `near` km) the orbit of body
 * i, and how far round that orbit the body was from it then (positive: the body
 * was ahead). The best of them.
 */
export function crossing(sys, track, i, after = 0, near = sys.bodies[i].a * 0.02) {
  const b = sys.bodies[i];
  const away = (k) => {
    const o = bodyState(sys, b.parent, track.t[k]);
    const x = track.x[k] - o.x, y = track.y[k] - o.y;
    return [Math.hypot(x, y), Math.atan2(y, x)];
  };
  let best = null, lo = Infinity, hi = 0;
  let [r0] = away(0), r1 = r0;
  const consider = (k, angle) => {
    const t = track.t[k];
    const lead = angleBetween(bearing(sys, i, t), angle) * (b.dir ?? 1);
    if (!best || Math.abs(lead) < Math.abs(best.lead)) best = { t, lead };
  };
  for (let k = 1; k < track.n; k++) {
    const [r, angle] = away(k);
    if (track.t[k] >= after) {
      lo = Math.min(lo, r);
      hi = Math.max(hi, r);
      if ((r0 - b.a) * (r - b.a) <= 0 && r0 !== r) consider(k, angle);
      // a path that only just reaches the circle, turning there without crossing
      else if (Math.abs(r0 - b.a) < near && Math.abs(r0 - b.a) <= Math.abs(r1 - b.a) && Math.abs(r0 - b.a) < Math.abs(r - b.a)) consider(k - 1, away(k - 1)[1]);
    }
    r1 = r0;
    r0 = r;
  }
  return { best, lo, hi };
}

/** Seconds for one lap of a circle of radius `a` around the centre. */
export const lapOf = (sys, a) => TURN * Math.sqrt(a ** 3 / sys.center.mu);

/**
 * The meeting a flight is judged by. A target that shares your own circle is not
 * "met" by sitting where you started, so look only once you have been away.
 */
export function encounter(sys, track, i, after = 0) {
  const b = sys.bodies[i];
  const start = Math.hypot(track.x[0], track.y[0]);
  const shared = b.parent === -1 && Math.abs(start - b.a) < b.a * 0.02 && track.burns.length > 0;
  const from = shared ? Math.max(after, track.burns[0].t + lapOf(sys, b.a) / 2) : after;
  return { ...crossing(sys, track, i, from), shared };
}

/**
 * When the flight first gets to the orbit of body i after leaving: the first
 * crossing, or failing that the first turning point on the way there.
 */
export function arrival(sys, track, i) {
  const b = sys.bodies[i];
  const from = track.burns[0]?.t ?? 0;
  const away = (k) => {
    const o = bodyState(sys, b.parent, track.t[k]);
    return Math.hypot(track.x[k] - o.x, track.y[k] - o.y);
  };
  let k = 0;
  while (k < track.n - 1 && track.t[k] < from) k++;
  const outward = away(k) < b.a;
  let before = away(k);
  for (k++; k < track.n; k++) {
    const r = away(k);
    if (outward ? r >= b.a : r <= b.a) return track.t[k];
    // turning back short of it, after getting a fair part of the way there
    if ((outward ? r < before && before > b.a / 2 : r > before && before < b.a * 2)) return track.t[k - 1];
    before = r;
  }
  return track.t[track.n - 1];
}

/**
 * The first thing that stopped this flight winning.
 * Returns { text, ghost: { body, t } | null, timing }.
 */
export function cause(mission, sys, track, result, plan) {
  const out = (text, ghost = null, timing = false) => ({ text, ghost, timing });
  const end = track.t[track.n - 1];
  const burnt = plan.filter((b) => b.pro || b.out).sort((a, b) => a.day - b.day);
  if (result.success) return out('');
  if (result.goals.every((g) => g.done)) return out(`It got there, but burnt ${(result.fuel - mission.budget).toFixed(2)} km/s more than the tank holds.`);
  const k = result.goals.findIndex((g) => !g.done);
  const goal = mission.goals[k];
  const after = k > 0 ? result.goals[k - 1].at : 0;
  const name = the(nameOf(sys, goal.body ?? sys.center.id));
  if (track.crash) {
    const hit = track.crash.body;
    const what = the(nameOf(sys, hit));
    if (hit !== sys.center.id) return out(`You passed so close to ${what} that its pull drew you in.`, { body: hit, t: end }, true);
    return out(burnt.at(-1)?.pro < 0 ? `Braking dropped one side of your orbit inside ${what}.` : `Your path ran into ${what}.`);
  }
  if (goal.type === 'flyby' && goal.body !== sys.center.id) {
    const i = bodyIndex(sys, goal.body);
    const b = sys.bodies[i];
    const { best, lo, hi, shared } = encounter(sys, track, i, after);
    if (!best) {
      const short = hi < b.a;
      return out(short
        ? `Your path never got out as far as ${name}’s orbit: it topped out ${far(sys, b.a - hi)} short.`
        : `Your path never got in as far as ${name}’s orbit: it stayed ${far(sys, lo - b.a)} outside.`);
    }
    const degrees = Math.round(Math.abs(best.lead) * (180 / Math.PI));
    const where = best.lead > 0 ? 'ahead of' : 'behind';
    const ghost = { body: goal.body, t: best.t };
    if (shared) {
      // the cause is the length of a lap: say both
      const burn = track.burns[0];
      const s = stateAt(track, burn.t + 1);
      const own = orbitOf(sys.center.mu, s.x, s.y, s.vx, s.vy);
      const its = lapOf(sys, b.a);
      const minutes = (t) => `${Math.round(t / 60)} minutes`;
      if (Math.abs(best.lead) * b.a > 2 * goal.maxAlt) {
        const change = own.period > its ? 'You climbed, so your lap got longer' : 'You dropped, so your lap got shorter';
        return out(`${change}: ${minutes(own.period)} against ${name}’s ${minutes(its)}. Back where you burned, ${name} was ${degrees}° ${where} you.`, ghost, true);
      }
    }
    const nearest = Math.max(0, result.goals[k].closest);
    if (degrees >= 2 && Math.abs(best.lead) * b.a > 2 * (goal.maxAlt + b.radius)) {
      const burn = burnt.at(-1);
      const moved = burn ? Math.round(((best.t - burn.day * DAY) / ((TURN * Math.sqrt(b.a ** 3 / (b.parent < 0 ? sys.center.mu : sys.bodies[b.parent].mu)))) * 360)) : 0;
      const meanwhile = moved > 5 ? ` It moves ${moved}° while you coast there, so it matters when you leave.` : '';
      return out(`You crossed ${name}’s orbit ${day(best.t)}, but ${name} was ${degrees}° ${where} you.${meanwhile}`, ghost, true);
    }
    return { ...out(`So close: you went by ${far(sys, nearest)} from ${name} ${day(best.t)}. You need ${far(sys, goal.maxAlt)}.`, ghost, true), nearest };
  }
  if (goal.type === 'flyby') {
    return out(`You never came back lower than ${far(sys, Math.max(0, result.goals[k].closest))} above ${name}. You need ${far(sys, goal.maxAlt)}.`);
  }
  if (goal.type === 'distance') {
    return out(`Your path topped out ${far(sys, goal.km - result.goals[k].reached)} short of the ring.`);
  }
  if (goal.type === 'within') {
    return out(`You never dropped closer than ${far(sys, result.goals[k].reached)} to ${name}: ${far(sys, result.goals[k].reached - goal.km)} short.`);
  }
  const i = goal.body === sys.center.id ? -1 : bodyIndex(sys, goal.body);
  const body = i < 0 ? sys.center : sys.bodies[i];
  const p = bodyState(sys, i, end), s = stateAt(track, end);
  const o = orbitOf(body.mu, s.x - p.x, s.y - p.y, s.vx - p.vx, s.vy - p.vy);
  if (!o.bound || (i >= 0 && o.apo > body.soi)) return out(`You were still moving too fast for ${name} to hold you.`);
  const height = (r) => far(sys, Math.max(0, r - body.radius));
  return out(`You ended on an orbit ${height(o.peri)} at its lowest and ${height(o.apo)} at its highest. The goal needs a different one.`);
}

/**
 * For a miss that is about timing: does burning later or earlier close the gap?
 * Both are flown. Returns { later, from, to, step } with gaps in degrees
 * (positive: the planet ahead), or null if neither helps.
 */
export function whichWay(sys, fly, plan, index, body) {
  const i = bodyIndex(sys, body);
  const lead = (days) => {
    const track = fly(plan.map((b, k) => (k === index ? { ...b, day: b.day + days } : b)));
    const best = encounter(sys, track, i).best;
    return best ? (best.lead * 180) / Math.PI : null;
  };
  const from = lead(0);
  if (from === null) return null;
  const b = sys.bodies[i];
  // a step the player can see: a hundredth of the target's lap
  const step = (TURN * Math.sqrt(b.a ** 3 / (b.parent < 0 ? sys.center.mu : sys.bodies[b.parent].mu))) / DAY / 100;
  const tries = [step, -step].map((days) => ({ later: days > 0, step: Math.abs(days), to: plan[index].day + days < 0 ? null : lead(days) }));
  const good = tries.filter((t) => t.to !== null && Math.abs(t.to) < Math.abs(from)).sort((a, c) => Math.abs(a.to) - Math.abs(c.to));
  return good.length ? { ...good[0], from } : null;
}
