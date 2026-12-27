// Has the flight done what the mission asks? Also the mission file checks, so a
// file written by hand (or by an AI) is refused with a reason instead of
// misbehaving.
import { BODIES, DAY } from './bodies.js';
import { makeSystem, simulate, indexAt, orbitOf, bodyState } from './physics.js';

export const fuelOf = (burns) => burns.reduce((sum, b) => sum + Math.hypot(b.pro || 0, b.out || 0), 0);

/** The system a mission (or free-play setup) describes, with real constants filled in. */
export function systemOf(spec) {
  const full = (b) => ({ ...(BODIES[b.id] ?? {}), ...b });
  const center = full({ id: spec.center });
  return makeSystem({ center, bodies: spec.bodies.map(full) });
}

const km = (n) => Math.round(n).toLocaleString('en-US');
const gm = (n) => (n >= 1e6 ? `${(n / 1e6).toLocaleString('en-US', { maximumFractionDigits: 1 })} million` : km(n));
export const distanceText = (n) => `${gm(n)} km`;

// When a visit first came this close. (Its closest moment may be a later lap, for
// a probe that stayed.)
function firstWithin(sys, track, visit, range) {
  const i = sys.bodies.findIndex((b) => b.id === visit.body);
  for (let k = indexAt(track, visit.enter.t); k < track.n && track.t[k] < visit.t; k++) {
    const p = bodyState(sys, i, track.t[k]);
    if (Math.hypot(track.x[k] - p.x, track.y[k] - p.y) <= range) return track.t[k];
  }
  return visit.t;
}

/** Check one goal from time `after`. Returns { done, at, text, miss } where miss is 0 when met. */
export function checkGoal(goal, sys, track, after = 0, plan = []) {
  const center = goal.body === sys.center.id;
  const body = center ? sys.center : sys.bodies.find((b) => b.id === goal.body);
  const first = after > 0 ? indexAt(track, after) : 0;

  if (goal.type === 'flyby') {
    let best = Infinity, bestAt = 0, hit = null;
    if (center) {
      for (let k = first; k < track.n; k++) {
        const alt = Math.hypot(track.x[k], track.y[k]) - body.radius;
        if (alt < best) { best = alt; bestAt = track.t[k]; }
        if (alt <= goal.maxAlt) { hit = track.t[k]; break; }
      }
    } else {
      for (const v of track.visits) {
        if (v.body !== goal.body || v.t < after) continue;
        const alt = v.d - body.radius;
        if (alt < best) { best = alt; bestAt = v.t; }
        const crashed = track.crash?.body === goal.body;
        if (alt <= goal.maxAlt && !crashed && hit === null) hit = firstWithin(sys, track, v, goal.maxAlt + body.radius);
      }
      // Never got inside its sphere of influence: report how close it came.
      // (Something as small as a station has next to none, so this also counts
      // as reaching it.)
      if (hit === null) {
        const i = sys.bodies.indexOf(body);
        for (let k = first; k < track.n; k++) {
          const p = bodyState(sys, i, track.t[k]);
          const alt = Math.hypot(track.x[k] - p.x, track.y[k] - p.y) - body.radius;
          if (alt < best) { best = alt; bestAt = track.t[k]; }
          if (body.soi < goal.maxAlt && alt <= goal.maxAlt) { hit = track.t[k]; break; }
        }
      }
    }
    return {
      done: hit !== null,
      at: hit ?? bestAt,
      closest: best,
      text: best === Infinity ? '' : `closest ${distanceText(Math.max(0, best))} on day ${km(bestAt / DAY)}`,
      miss: hit !== null ? 0 : Math.max(0, best - goal.maxAlt) / (goal.maxAlt + body.radius),
    };
  }

  if (goal.type === 'distance' || goal.type === 'within') {
    const out = goal.type === 'distance';
    let best = out ? 0 : Infinity, hit = null;
    for (let k = first; k < track.n; k++) {
      const r = Math.hypot(track.x[k], track.y[k]);
      if (out ? r > best : r < best) best = r;
      if (out ? r >= goal.km : r <= goal.km) { hit = track.t[k]; break; }
    }
    return {
      done: hit !== null,
      at: hit ?? after,
      reached: best,
      text: hit !== null ? 'reached' : `${out ? 'farthest' : 'closest'} ${distanceText(best)}`,
      miss: hit !== null ? 0 : Math.abs(goal.km - best) / goal.km,
    };
  }

  if (goal.type === 'orbit') {
    const i = center ? -1 : sys.bodies.indexOf(body);
    const k = track.n - 1;
    const p = bodyState(sys, i, track.t[k]);
    const o = orbitOf(body.mu, track.x[k] - p.x, track.y[k] - p.y, track.vx[k] - p.vx, track.vy[k] - p.vy);
    const lastBurn = track.burns.at(-1)?.t ?? 0;
    const peri = o.peri - body.radius, apo = o.apo - body.radius;
    const room = center ? Infinity : body.soi;
    const off = (value, [lo, hi]) => (value < lo ? (lo - value) / (hi + body.radius) : value > hi ? (value - hi) / (hi + body.radius) : 0);
    const bound = o.bound && o.apo < room;
    const miss = track.crash ? 10 : !bound ? 5 + Math.max(0, o.energy) : off(peri, goal.periAlt ?? [body.air, 1e12]) + off(apo, goal.apoAlt ?? [body.air, 1e12]);
    const done = !track.crash && bound && miss === 0 && lastBurn >= after;
    return {
      done,
      at: lastBurn,
      peri, apo,
      text: track.crash ? 'hit something' : bound ? `orbit now ${distanceText(peri)} by ${distanceText(apo)} up` : `not in orbit around ${body.name} yet`,
      miss,
    };
  }

  throw new Error(`Unknown goal type: ${goal.type}`);
}

/** Every goal in order, then fuel and stars. */
export function judge(mission, sys, track, burns) {
  let after = 0;
  let open = true;
  const goals = mission.goals.map((goal) => {
    // A later goal cannot count until the ones before it are met.
    const r = checkGoal(goal, sys, track, after, burns);
    const done = open && r.done;
    if (done) after = r.at;
    else open = false;
    return { ...r, done, label: goal.label };
  });
  const fuel = fuelOf(burns);
  const success = open && fuel <= mission.budget + 1e-9;
  const stars = (mission.stars ?? []).map((s) => {
    let met = success;
    if (met && s.fuel != null) met = fuel <= s.fuel + 1e-9;
    if (met && s.days != null) met = after <= s.days * DAY;
    if (met && s.burns != null) met = burns.filter((b) => b.pro || b.out).length <= s.burns;
    if (met && s.goal) met = checkGoal(s.goal, sys, track, 0, burns).done;
    return { label: s.label, met };
  });
  return { goals, fuel, success, stars, count: success ? 1 + stars.filter((s) => s.met).length : 0 };
}

/** Fly a plan against a mission. `plan` is [{day, pro, out}]. */
export function fly(mission, plan, options = {}) {
  const sys = options.sys ?? systemOf(mission.system);
  const track = simulate(sys, { start: mission.start, burns: plan, days: mission.days, ...options });
  return { sys, track, result: judge(mission, sys, track, plan) };
}

const num = (v) => typeof v === 'number' && Number.isFinite(v);

/** Problems with a mission file, as sentences. Empty means it is usable. */
export function checkMission(m) {
  const bad = [];
  const need = (ok, message) => ok || bad.push(message);
  for (const key of ['id', 'title', 'group', 'brief']) need(typeof m?.[key] === 'string' && m[key], `"${key}" must be text.`);
  if (bad.length) return bad;
  if (m.type === 'lab') {
    need(num(m.vInf) && m.vInf > 0, '"vInf" must be a positive number of km/s.');
    need(Array.isArray(m.challenges) && m.challenges.length && m.challenges.every((c) => c.label && (num(c.min) || num(c.max) || c.gain?.length === 2)), 'Each challenge needs a "label" and "min", "max" or "gain".');
    return bad;
  }
  need(m.preview == null || (num(m.preview) && m.preview > 0), '"preview" must be a positive number of days.');
  if (m.explain) need(typeof m.explain.ask === 'string' && typeof m.explain.why === 'string' && m.explain.options?.[m.explain.answer] !== undefined, 'An "explain" needs "ask", "options", "answer" and "why".');
  need(/^[a-z0-9]+(-[a-z0-9]+)*$/.test(m.id), '"id" must be lowercase words joined by dashes.');
  need(num(m.days) && m.days > 0, '"days" must be a positive number.');
  need(num(m.budget) && m.budget > 0, '"budget" must be a positive number of km/s.');
  need(Array.isArray(m.system?.bodies) && BODIES[m.system?.center], '"system" needs a known "center" and a "bodies" list.');
  need(Array.isArray(m.goals) && m.goals.length, '"goals" must list at least one goal.');
  if (bad.length) return bad;
  const ids = new Set([m.system.center]);
  for (const b of m.system.bodies) {
    need(b.id && (BODIES[b.id] || (num(b.mu) && num(b.radius) && num(b.a))), `Body "${b.id}" is not built in, so it needs mu, radius and a.`);
    need(!ids.has(b.id), `Body "${b.id}" is listed twice.`);
    ids.add(b.id);
  }
  need(ids.has(m.start?.body) && ['orbit', 'with'].includes(m.start?.type), '"start" needs type "orbit" or "with" and a body in the system.');
  need(m.start?.type !== 'orbit' || num(m.start.altitude), 'An "orbit" start needs an "altitude" in km.');
  for (const g of [...m.goals, ...(m.stars ?? []).map((s) => s.goal).filter(Boolean)]) {
    need(['flyby', 'orbit', 'distance', 'within'].includes(g.type), `Unknown goal type "${g.type}".`);
    if (g.type === 'flyby') need(ids.has(g.body) && num(g.maxAlt), 'A flyby goal needs a "body" and a "maxAlt".');
    if (g.type === 'orbit') need(ids.has(g.body), 'An orbit goal needs a "body".');
    if (g.type === 'distance' || g.type === 'within') need(num(g.km), `A ${g.type} goal needs "km".`);
  }
  need(!m.tools || (Array.isArray(m.tools) && m.tools.every((t) => ['pro', 'when', 'out'].includes(t))), '"tools" lists "pro", "when" or "out".');
  if (m.bet?.type === 'spot') need(typeof m.bet.ask === 'string' && ids.has(m.bet.body), 'A "spot" bet needs "ask" and a "body" in the system.');
  else if (m.bet) need(typeof m.bet.ask === 'string' && typeof m.bet.after === 'string' && Array.isArray(m.bet.options) && m.bet.options[m.bet.answer] !== undefined, 'A "bet" needs "ask", "options", "answer" (a number from 0) and "after".');
  for (const b of m.solution ?? []) need(num(b.day) && num(b.pro) && num(b.out), 'Each burn in "solution" needs day, pro and out.');
  if (!bad.length) {
    try {
      systemOf(m.system);
    } catch (e) {
      bad.push(e.message);
    }
  }
  return bad;
}
