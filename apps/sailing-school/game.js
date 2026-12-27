// One attempt at a course: the clock, the goals, the rules and the recording.
// No DOM, so the tests can sail every course.

import { createBoat, step, right, clamp, KNOT, RAD, wrap, apparentWind, trueWind, sheetFor, steerFor, BOAT, waterVelocity } from './physics.js';
import { createWeather } from './wind.js';

export const DT = 1 / 60;
const MARK_RADIUS = 9;
const TRAIL_EVERY = 0.5;

export function createGame(course) {
  const weather = createWeather(course.weather);
  const start = course.start ?? {};
  const boat = createBoat(start);
  const wind = weather.at(0, boat.x, boat.y);
  // start with the sails already streaming where the wind puts them
  const awa = apparentWind(boat, wind, weather.current(boat.x, boat.y)).angle;
  const controls = {
    helm: 0,
    main: start.main ?? sheetFor(BOAT.main, Math.max(0, Math.abs(awa) - 21 * RAD)),
    jib: start.jib ?? sheetFor(BOAT.jib, Math.max(0, Math.abs(awa) - 21 * RAD)),
    board: 1,
    lean: start.lean ?? 0.5,
    autoJib: !(course.manual ?? []).includes('jib'),
    autoCrew: !(course.manual ?? []).includes('lean'),
    backJib: false,
    locked: !!course.rules?.lockRudder,
  };
  boat.mainSide = boat.jibSide = awa >= 0 ? 1 : -1;
  if (!controls.autoCrew) boat.lean = -boat.mainSide * controls.lean; // already sitting there
  boat.main = boat.mainSide * Math.min(Math.abs(awa), (6 + controls.main * 79) * RAD);
  boat.jib = boat.jibSide * Math.min(Math.abs(awa), (13 + controls.jib * 62) * RAD);
  return {
    course, weather, boat, controls,
    t: 0, penalty: 0,
    next: 0, held: 0,
    pace: 0, // metres the pace boat is ahead, in speed lessons
    // what happened, for the debrief: seconds in each fault, and what was sailed
    stats: { flap: 0, stall: 0, irons: 0, heeled: 0, distance: 0, tacks: 0 },
    tackSide: awa >= 0 ? 1 : -1,
    legs: [], // where each tack was made and how far upwind that leg got you
    legStart: { x: boat.x, y: boat.y },
    gains: {}, // best steady speed made good upwind seen at each angle off the wind
    helped: false, // a hint was taken, so no third star
    discovered: false, // has pointed into the no-go zone and felt it
    inZone: 0,
    done: false, failed: null,
    capsizedFor: 0, tooFast: false, aground: false,
    trail: [[boat.x, boat.y, boat.psi]], sinceTrail: 0,
    forces: null, apparent: null, wind,
  };
}

export const groundVelocity = (game) => {
  const water = waterVelocity(game.boat);
  const c = game.weather.current(game.boat.x, game.boat.y);
  return { x: water.x + c.x, y: water.y + c.y };
};
export const groundSpeed = (game) => {
  const v = groundVelocity(game);
  return Math.hypot(v.x, v.y) / KNOT;
};

/** The score: time on the clock plus penalties. */
export const score = (game) => game.t + game.penalty;

/** 3, 2 or 1 stars for a finished course. The third is only for doing it without hints. */
export function stars(course, seconds, helped = false) {
  const [gold, silver] = course.stars ?? [];
  if (gold == null) return 1;
  const n = seconds <= gold ? 3 : seconds <= silver ? 2 : 1;
  return helped ? Math.min(2, n) : n;
}

export function target(game) {
  return game.course.marks?.[game.next] ?? null;
}

/** Advance by one tick. Returns the names of anything that just happened. */
export function update(game, dt = DT) {
  const { boat, course, controls, weather } = game;
  if (game.done || game.failed) return [];
  game.t += dt;
  const before = { x: boat.x, y: boat.y };
  const wind = weather.at(game.t, boat.x, boat.y);
  const result = step(boat, controls, { wind, current: weather.current(boat.x, boat.y) }, dt);
  game.wind = wind;
  game.apparent = result.apparent;
  game.forces = result.forces;
  const events = [...result.events];

  if (events.includes('capsize')) {
    if (course.rules?.noCapsize) game.failed = 'You capsized.';
  }
  if (events.includes('crash-gybe') && course.rules?.noCrashGybe) game.failed = 'The boom slammed across. Haul the mainsheet in before the stern passes through the wind.';
  if (boat.capsized) {
    game.capsizedFor += dt;
    if (game.capsizedFor > 4) {
      right(boat, wind);
      controls.main = 1;
      game.capsizedFor = 0;
      events.push('righted');
    }
  }

  // land stops you
  let aground = false;
  for (const isle of weather.spec.islands) {
    const dx = boat.x - isle.x;
    const dy = boat.y - isle.y;
    const d = Math.hypot(dx, dy);
    if (d >= isle.r + 1.5) continue;
    aground = true;
    const k = (isle.r + 1.5) / (d || 1);
    boat.x = isle.x + dx * k;
    boat.y = isle.y + dy * k;
    boat.u *= 0.9; boat.v *= 0.9;
  }
  if (aground && !game.aground) events.push('aground');
  game.aground = aground;

  game.sinceTrail += dt;
  if (game.sinceTrail >= TRAIL_EVERY) {
    game.sinceTrail -= TRAIL_EVERY;
    game.trail.push([Math.round(boat.x * 10) / 10, Math.round(boat.y * 10) / 10, Math.round(boat.psi * 100) / 100]);
    if (game.trail.length > 1200) game.trail.shift();
  }

  tally(game, before, dt);

  // goals
  const goal = course.goal ?? { type: 'marks' };
  if (goal.type === 'speed') {
    const fast = !boat.capsized && boat.u / KNOT >= goal.knots;
    game.held = clamp(game.held + (fast ? dt : -2 * dt), 0, goal.seconds);
    game.pace = clamp(game.pace + (goal.knots - boat.u / KNOT) * KNOT * dt, -3, 14);
    if (game.held >= goal.seconds) game.done = true;
  } else if (course.marks?.length) {
    const mark = target(game);
    const reached = mark && Math.hypot(boat.x - mark.x, boat.y - mark.y) <= (mark.r ?? MARK_RADIUS);
    game.tooFast = !!(reached && mark.stop && groundSpeed(game) > 1);
    if (reached && !game.tooFast && !boat.capsized) {
      game.next++;
      events.push('mark');
      if (game.next >= course.marks.length) game.done = true;
    }
  }
  if (game.done) events.push('finish');
  if (game.failed) events.push('fail');
  return events;
}

/** Where the mark is from the boat: metres, compass bearing, and angle off the bow. */
export function bearingTo(game, mark) {
  const dx = mark.x - game.boat.x;
  const dy = mark.y - game.boat.y;
  const compass = (Math.atan2(dx, dy) / RAD + 360) % 360;
  const off = wrap(Math.atan2(dy, dx) - game.boat.psi);
  return { distance: Math.hypot(dx, dy), compass, off };
}

// Keep count of the things a sailor could have done better.
function tally(game, before, dt) {
  const { boat, stats, apparent } = game;
  stats.distance += Math.hypot(boat.x - before.x, boat.y - before.y);
  if (boat.capsized || !apparent) return;
  const twa = trueWind(boat, game.wind).angle;
  const attack = Math.abs(wrap(apparent.angle - boat.main)) / RAD;
  const beam = Math.abs(twa) / RAD;
  if (boat.u < 0.35 && beam < 38) stats.irons += dt;
  else if (attack < 7 && beam > 38) stats.flap += dt;
  else if (attack > 32 && Math.abs(apparent.angle) < 120 * RAD) stats.stall += dt;
  if (Math.abs(boat.heel) > 25 * RAD) stats.heeled += dt;
  // a tack is the wind crossing the bow, from well on one side to well on the other
  const side = twa >= 0 ? 1 : -1;
  if (beam > 15 && beam < 90 && side !== game.tackSide) {
    stats.tacks++;
    game.tackSide = side;
    const w = game.wind.from * RAD;
    const gain = (boat.x - game.legStart.x) * Math.sin(w) + (boat.y - game.legStart.y) * Math.cos(w);
    game.legs.push({ x: boat.x, y: boat.y, gain });
    game.legStart = { x: boat.x, y: boat.y };
  } else if (beam >= 90) game.tackSide = side;

  game.inZone = beam < 32 ? game.inZone + dt : 0;
  if (game.inZone > 2 && boat.u < 1.2) game.discovered = true;
  // once she has settled on an angle, note what it is worth upwind
  if (beam >= 25 && beam < 85 && Math.abs(boat.r) < 0.08 && boat.u > 0.3) {
    const angle = Math.round(beam / 10) * 10;
    const gain = (boat.u / KNOT) * Math.cos(beam * RAD);
    game.steady = game.steadyAngle === angle ? (game.steady ?? 0) + dt : 0;
    game.steadyAngle = angle;
    if (game.steady > 2.5) game.gains[angle] = Math.max(game.gains[angle] ?? 0, gain);
  } else game.steady = 0;
}

/** One sentence on what to change next time, with how far off it was. */
export function debrief(game) {
  const { course, stats } = game;
  const s = (v) => `${Math.round(v)} s`;
  if (game.failed) {
    return /capsiz/i.test(game.failed)
      ? 'Next time let the mainsheet out as soon as the boat tips past 20°, and lean out before a dark patch arrives.'
      : 'Drag the Main slider right down before you turn the stern through the wind.';
  }
  const [gold, silver] = course.stars ?? [];
  const seconds = score(game);
  const margin = gold == null || seconds <= gold ? ''
    : seconds <= silver ? `${s(Math.ceil(seconds - gold))} over three stars. ` : `${s(Math.ceil(seconds - silver))} over two stars. `;
  const faults = [
    [stats.irons, 3, `You sat head to wind for ${s(stats.irons)}. Carry speed into each tack and turn firmly.`],
    [stats.heeled, 4, `You were heeled past 25° for ${s(stats.heeled)}. Ease the sheet or lean out sooner.`],
    [stats.flap, 4, `The mainsail flapped for ${s(stats.flap)}. ${course.hold ? 'Pull in until the shiver stops.' : 'Pull in as you turn toward the wind.'}`],
    [stats.stall, 6, `The mainsail was stalled for ${s(stats.stall)}: the green ribbon had dropped. Let it out.`],
  ].filter(([v, limit]) => v > limit).sort((a, b) => b[0] - a[0]);
  const help = game.helped && course.stars?.length ? ' The third star is for sailing it without hints.' : '';
  if (faults.length) return margin + faults[0][2] + help;
  if (help) return `${margin}${help.trim()}`;
  return margin ? `${margin}The trim was clean, so look for a shorter way.` : 'Clean sailing.';
}

/**
 * Where the boat goes in the next few seconds if nothing is touched: the same
 * physics run ahead on a copy. `heading` is the course a held helm steers for.
 */
export function forecast(game, seconds = 6, heading = null) {
  const boat = { ...game.boat };
  const controls = { ...game.controls };
  const points = [[boat.x, boat.y]];
  const dt = 1 / 30;
  let t = game.t;
  for (let i = 1; i <= Math.round(seconds / dt); i++) {
    t += dt;
    if (heading != null) controls.helm = steerFor(boat, heading);
    step(boat, controls, { wind: game.weather.at(t, boat.x, boat.y), current: game.weather.current(boat.x, boat.y) }, dt);
    if (i % 8 === 0) points.push([boat.x, boat.y]);
  }
  return points;
}
