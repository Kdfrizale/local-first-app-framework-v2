// The boat. A two-person, 4.2 m dinghy (roughly the size of an International 420),
// simulated in surge, sway, yaw and roll. Pure functions, no DOM.
//
// Body frame: x forward, y to port. World frame: x east, y north.
// psi is the heading measured anticlockwise from east. Angles are radians
// inside this file unless a name ends in Deg.

export const RAD = Math.PI / 180;
export const KNOT = 0.514444; // m/s
export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

const AIR = 1.22;
const WATER = 1000;
const G = 9.81;

export const BOAT = {
  mass: 230, // hull, rig and two sailors
  massX: 245, massY: 330, inertiaZ: 260, inertiaRoll: 190,
  crewMass: 130, crewReach: 1.35, // metres from the centreline, fully hiked
  formStability: 1300,
  length: 4.2,
  main: { area: 7.4, x: -0.5, height: 2.6, chord: 1.9, minDeg: 6, maxDeg: 85 },
  jib: { area: 2.8, x: 1.1, height: 1.9, chord: 1.2, minDeg: 13, maxDeg: 75 },
  board: { area: 0.32, x: 0.2, depth: 0.6 },
  rudder: { area: 0.09, x: -1.9, depth: 0.35, maxDeg: 35 },
  capsizeDeg: 70,
};

// Lift and drag of a soft sail against angle of attack (degrees).
const SAIL = [
  // alpha, lift, drag
  [0, 0.0, 0.11], [5, 0.12, 0.1], [10, 0.78, 0.09], [15, 1.22, 0.12], [20, 1.45, 0.18],
  [25, 1.48, 0.27], [30, 1.36, 0.39], [35, 1.18, 0.52], [45, 1.0, 0.76], [60, 0.74, 1.02],
  [75, 0.43, 1.2], [90, 0.05, 1.28], [120, -0.5, 1.05], [150, -0.7, 0.55], [180, 0, 0.12],
];

export function sailCoefficients(alphaDeg) {
  const a = Math.min(180, Math.abs(alphaDeg));
  let i = 1;
  while (i < SAIL.length - 1 && SAIL[i][0] < a) i++;
  const [a0, l0, d0] = SAIL[i - 1];
  const [a1, l1, d1] = SAIL[i];
  const k = (a - a0) / (a1 - a0);
  return { cl: l0 + (l1 - l0) * k, cd: d0 + (d1 - d0) * k };
}

/** The furthest a sail can swing out for a sheet setting (0 = hauled in, 1 = let right out). */
export const sheetLimit = (sail, sheet) => (sail.minDeg + clamp(sheet, 0, 1) * (sail.maxDeg - sail.minDeg)) * RAD;
export const sheetFor = (sail, angle) => clamp((angle / RAD - sail.minDeg) / (sail.maxDeg - sail.minDeg), 0, 1);

export function createBoat({ x = 0, y = 0, heading = 90, speed = 0 } = {}) {
  return {
    x, y, psi: (90 - heading) * RAD,
    u: speed * KNOT, v: 0, r: 0,
    heel: 0, heelRate: 0,
    main: 0, jib: 0, // boom and clew angles; positive = out to port
    mainSide: 1, jibSide: 1,
    lean: 0, // where the crew sits: +1 fully out to port, -1 to starboard
    rudder: 0,
    capsized: false,
    gybes: 0, crashGybes: 0, capsizes: 0,
  };
}

export const headingDeg = (boat) => (((90 - boat.psi / RAD) % 360) + 360) % 360;

/** Velocity through the water, in world axes. */
export function waterVelocity(boat) {
  const c = Math.cos(boat.psi);
  const s = Math.sin(boat.psi);
  return { x: boat.u * c - boat.v * s, y: boat.u * s + boat.v * c };
}

/**
 * Wind as the boat feels it. `wind` is { from: compass degrees, speed: m/s } over
 * the ground; `current` moves the water. Returns the speed and the angle it comes
 * from off the bow (positive = from starboard).
 */
export function apparentWind(boat, wind, current = { x: 0, y: 0 }) {
  const w = wind.from * RAD;
  const vel = waterVelocity(boat);
  const ax = -wind.speed * Math.sin(w) - current.x - vel.x;
  const ay = -wind.speed * Math.cos(w) - current.y - vel.y;
  const c = Math.cos(boat.psi);
  const s = Math.sin(boat.psi);
  const bx = ax * c + ay * s;
  const by = -ax * s + ay * c;
  return { speed: Math.hypot(bx, by), angle: Math.atan2(by, -bx) };
}

/** True wind angle off the bow, over the water (positive = from starboard). */
export function trueWind(boat, wind, current = { x: 0, y: 0 }) {
  return apparentWind({ ...boat, u: 0, v: 0 }, wind, current);
}

// A thin foil in water: force in body axes from the flow it meets. Works going
// backwards too, which is why the helm reverses when the boat drifts astern.
function foil(u, vLocal, angle, area, aspect, stallDeg) {
  const speed2 = u * u + vLocal * vLocal;
  if (speed2 < 1e-6) return { fx: 0, fy: 0, alpha: 0 };
  const alpha = Math.atan(vLocal / Math.max(Math.abs(u), 1e-6)) + angle * (u < 0 ? -1 : 1);
  const a = Math.abs(alpha);
  const slope = (2 * Math.PI * aspect) / (aspect + 2.5);
  const stall = stallDeg * RAD;
  const attached = slope * Math.min(a, stall);
  const stalled = 1.1 * Math.abs(Math.sin(2 * a));
  const mix = clamp((a - stall) / (8 * RAD), 0, 1);
  const cl = attached * (1 - mix) + stalled * mix;
  const cd = 0.012 + (cl * cl) / (Math.PI * aspect * 0.85) + mix * 1.1 * Math.sin(a) ** 2;
  const q = 0.5 * WATER * area * speed2;
  const speed = Math.sqrt(speed2);
  const lift = q * cl * Math.sign(alpha);
  const drag = q * cd;
  // drag opposes the motion; lift acts across it, against the sideways slip
  return {
    fx: -drag * (u / speed) + lift * (vLocal / speed) * (u < 0 ? -1 : 1),
    fy: -drag * (vLocal / speed) - lift * (Math.abs(u) / speed),
    alpha,
  };
}

// Resistance of a light hull that can lift onto the plane: [speed m/s, share of weight].
const HULL = [[0, 0], [1, 0.003], [1.5, 0.009], [2, 0.022], [2.5, 0.052], [3, 0.082], [4, 0.108], [5, 0.124], [6, 0.14], [8, 0.175], [12, 0.27]];
export function hullDrag(speed) {
  const s = Math.abs(speed);
  let i = 1;
  while (i < HULL.length - 1 && HULL[i][0] < s) i++;
  const [s0, r0] = HULL[i - 1];
  const [s1, r1] = HULL[i];
  const wave = (r0 + ((r1 - r0) * (s - s0)) / (s1 - s0)) * BOAT.mass * G;
  return 7.6 * s * s + Math.max(0, wave);
}

// Move an angle toward a target no faster than `rate`.
const toward = (from, to, step) => from + clamp(to - from, -step, step);

/**
 * Where a sail ends up. It streams downwind like a flag until the sheet stops it.
 * `side` remembers which side it is on: at the stern it stays put until the wind
 * gets right round behind it, then slams across.
 */
function swing(angle, side, awa, limit, dt, hold) {
  let newSide = side;
  let gybed = false;
  const wanted = awa >= 0 ? 1 : -1;
  const byTheLee = wanted !== side && Math.abs(awa) > 162 * RAD;
  if (!hold && wanted !== side && !byTheLee) {
    gybed = Math.abs(awa) > Math.PI / 2;
    newSide = wanted;
  }
  if (hold) newSide = hold;
  const free = byTheLee && !hold ? Math.PI : Math.abs(awa);
  const target = newSide * (hold ? limit : Math.min(limit, free));
  const rate = Math.abs(target - angle) > 0.7 && gybed ? 7 : 3.2;
  return { angle: toward(angle, target, rate * dt), side: newSide, gybed };
}

// Force from one sail in body axes. The angle of attack is simply the angle
// between the wind and the cloth, so backing a sail works without special cases.
function sailForce(spec, sailAngle, apparent, heel) {
  const alpha = wrap(apparent.angle - sailAngle);
  const { cl, cd } = sailCoefficients(alpha / RAD);
  const q = 0.5 * AIR * spec.area * apparent.speed ** 2 * Math.cos(heel) ** 2;
  const lift = q * cl * Math.sign(alpha);
  // lift costs drag: air spilling round the top and foot of a short, wide sail
  const drag = q * (cd + (cl * cl) / 11);
  const s = Math.sin(apparent.angle);
  const c = Math.cos(apparent.angle);
  return {
    fx: lift * s - drag * c,
    fy: lift * c + drag * s,
    // the centre of effort moves out with the sail and with heel
    y: Math.sin(sailAngle) * spec.chord * 0.4 + Math.sin(heel) * spec.height,
    lift: Math.abs(lift),
    drag,
    alpha,
  };
}

/**
 * Advance the boat by dt seconds.
 * controls: helm -1..1 (+ turns to starboard), main 0..1, jib 0..1, board 0..1,
 *           lean 0..1 (how far out to windward), autoCrew, autoJib, backJib, locked
 * env: { wind: { from, speed (m/s) }, current: { x, y } }
 * Returns what happened, plus the forces, for the instruments.
 */
export function step(boat, controls, env, dt) {
  const current = env.current ?? { x: 0, y: 0 };
  const events = [];
  const awa = apparentWind(boat, env.wind, current);
  const twa = trueWind(boat, env.wind, current).angle;
  const windward = awa.angle >= 0 ? -1 : 1; // starboard wind: windward side is -y

  if (boat.capsized) {
    const drift = 1 - Math.min(1, 1.5 * dt);
    boat.u *= drift; boat.v *= drift; boat.r *= drift;
    boat.x += current.x * dt;
    boat.y += current.y * dt;
    return { events, apparent: awa, forces: null };
  }

  // sheets
  const mainLimit = sheetLimit(BOAT.main, controls.main);
  const jibSheet = controls.autoJib ? autoSheet(BOAT.jib, awa.angle) : controls.jib;
  const jibLimit = sheetLimit(BOAT.jib, jibSheet);
  const main = swing(boat.main, boat.mainSide, awa.angle, mainLimit, dt, 0);
  // a backed jib is held on the windward side
  const hold = controls.backJib ? (awa.angle >= 0 ? -1 : 1) : 0;
  const jib = swing(boat.jib, boat.jibSide, awa.angle, jibLimit, dt, hold);
  if (main.gybed && awa.speed > 1) {
    boat.gybes++;
    const swingAngle = Math.abs(boat.main) / RAD;
    // a boom flying across slams to a stop and yanks the boat over
    const violence = awa.speed * (swingAngle / 90);
    boat.lastGybe = violence;
    boat.heelRate += (awa.angle >= 0 ? 1 : -1) * violence * 0.3;
    if (violence > 4) {
      boat.crashGybes++;
      events.push('crash-gybe');
    } else events.push('gybe');
  }
  boat.main = main.angle; boat.mainSide = main.side;
  boat.jib = jib.angle; boat.jibSide = jib.side;

  const sMain = sailForce(BOAT.main, boat.main, awa, boat.heel);
  const sJib = sailForce(BOAT.jib, boat.jib, awa, boat.heel);
  // a jib pulled in much tighter than the main blows back into it
  const back = controls.backJib ? 0 : clamp((Math.abs(boat.main) - Math.abs(boat.jib) - 8 * RAD) / (20 * RAD), 0, 1);
  if (back && Math.abs(awa.angle) < 100 * RAD) {
    sMain.fx *= 1 - 0.35 * back;
    sMain.fy *= 1 - 0.35 * back;
  }
  // running square, the main steals the jib's wind unless the jib goes out the other side
  const blanket = clamp((Math.abs(awa.angle) - 135 * RAD) / (25 * RAD), 0, 1);
  if (blanket && boat.jib * boat.main > 0) {
    sJib.fx *= 1 - 0.75 * blanket;
    sJib.fy *= 1 - 0.75 * blanket;
  }
  // wind on the hull, rig and sailors
  const windage = 0.5 * AIR * 0.8 * awa.speed ** 2;
  const wx = -windage * Math.cos(awa.angle);
  const wy = windage * Math.sin(awa.angle);

  // foils
  const boardDown = 0.2 + 0.8 * clamp(controls.board ?? 1, 0, 1);
  const grip = Math.cos(boat.heel);
  const board = foil(boat.u, boat.v + boat.r * BOAT.board.x, 0, BOAT.board.area * boardDown * grip, 0.6 + 3.8 * boardDown, 15);
  const bite = clamp(1 - Math.max(0, Math.abs(boat.heel) - 20 * RAD) / (55 * RAD), 0.15, 1);
  const rudderTarget = controls.locked ? 0 : -clamp(controls.helm, -1, 1) * BOAT.rudder.maxDeg * RAD;
  boat.rudder = toward(boat.rudder, rudderTarget, 2.4 * dt);
  const rudder = foil(boat.u, boat.v + boat.r * BOAT.rudder.x, boat.rudder, controls.locked ? 0 : BOAT.rudder.area * bite, 3.2, 22);

  const drag = hullDrag(boat.u) * (1 + (boat.heel / (50 * RAD)) ** 2) * (1 + 0.12 * boardDown);
  const hullX = -Math.sign(boat.u) * drag;
  const hullY = -0.5 * WATER * 0.5 * boat.v * Math.abs(boat.v) - 30 * boat.v;

  const fx = sMain.fx + sJib.fx + wx + board.fx + rudder.fx + hullX;
  const fy = sMain.fy + sJib.fy + wy + board.fy + rudder.fy + hullY;
  const yaw =
    BOAT.main.x * sMain.fy - sMain.y * sMain.fx +
    BOAT.jib.x * sJib.fy - sJib.y * sJib.fx +
    BOAT.board.x * board.fy +
    BOAT.rudder.x * rudder.fy -
    (90 + 60 * Math.abs(boat.u)) * boat.r - 90 * boat.r * Math.abs(boat.r);

  const u0 = boat.u;
  boat.u += ((fx + BOAT.mass * boat.v * boat.r) / BOAT.massX) * dt;
  boat.v += ((fy - BOAT.mass * u0 * boat.r) / BOAT.massY) * dt;
  boat.r += (yaw / BOAT.inertiaZ) * dt;
  boat.psi = wrap(boat.psi + boat.r * dt);
  const vel = waterVelocity(boat);
  boat.x += (vel.x + current.x) * dt;
  boat.y += (vel.y + current.y) * dt;

  // roll: the sails tip the boat, the crew and hull push back
  if (controls.autoCrew) {
    const want = clamp(boat.lean - boat.heel * 4 * dt - boat.heelRate * 1.5 * dt, -1, 1);
    boat.lean = toward(boat.lean, want, 1.6 * dt);
  } else {
    boat.lean = toward(boat.lean, windward * clamp(controls.lean ?? 0, 0, 1), 1.6 * dt);
  }
  const heelMoment =
    sMain.fy * BOAT.main.height + sJib.fy * BOAT.jib.height -
    board.fy * BOAT.board.depth - rudder.fy * BOAT.rudder.depth * 0.5 +
    BOAT.crewMass * G * boat.lean * BOAT.crewReach * Math.cos(boat.heel) -
    BOAT.formStability * Math.sin(boat.heel) * Math.cos(boat.heel * 0.6);
  boat.heelRate += ((heelMoment - 520 * boat.heelRate) / BOAT.inertiaRoll) * dt;
  boat.heel += boat.heelRate * dt;
  if (Math.abs(boat.heel) > BOAT.capsizeDeg * RAD) {
    boat.capsized = true;
    boat.capsizes++;
    boat.heel = Math.sign(boat.heel) * 88 * RAD;
    boat.heelRate = 0;
    events.push('capsize');
  }

  return {
    events,
    apparent: awa,
    twa,
    forces: {
      main: sMain, jib: sJib, board, rudder,
      drive: sMain.fx + sJib.fx,
      side: sMain.fy + sJib.fy,
      drag,
      backwinded: back,
    },
  };
}

/** Stand the boat back up, head to wind, sails loose. */
export function right(boat, wind) {
  boat.capsized = false;
  boat.heel = 0; boat.heelRate = 0; boat.lean = 0;
  boat.u = 0; boat.v = 0; boat.r = 0; boat.rudder = 0;
  boat.psi = wrap((90 - wind.from - 40) * RAD);
}

/** The sheet setting that puts a sail about `attack` degrees to the apparent wind. */
export function autoSheet(spec, awa, attack = 21) {
  return sheetFor(spec, Math.max(0, Math.abs(awa) - attack * RAD));
}

/** A helm that steers for a compass heading. Returns helm -1..1. */
export function steerFor(boat, heading) {
  const error = wrap((90 - heading) * RAD - boat.psi); // + means turn to port
  const sense = boat.u < -0.15 ? -1 : 1;
  return clamp(-(error * 2.2 - boat.r * 1.3) * sense, -1, 1);
}
