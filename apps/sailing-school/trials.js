// The sums behind the "check yourself" challenges and the bench: each answer is
// found by sailing the simulated boat, so a check can never disagree with it.

import { createBoat, step, apparentWind, autoSheet, steerFor, sheetFor, BOAT, KNOT, RAD } from './physics.js';

const DT = 1 / 60;

/** Speed and leeway the boat settles at on a heading, `angle` degrees off a north wind, sail let out `out` degrees. */
export function settle(angle, out, { knots = 10, board = 1, seconds = 20 } = {}) {
  // a north wind on the starboard side, as the pictures draw it
  const heading = (360 - angle) % 360;
  const boat = createBoat({ heading, speed: 2 });
  const wind = { from: 0, speed: knots * KNOT };
  const side = apparentWind(boat, wind).angle >= 0 ? 1 : -1;
  boat.mainSide = boat.jibSide = side;
  boat.main = boat.jib = side * out * RAD;
  const controls = { helm: 0, main: sheetFor(BOAT.main, out * RAD), jib: sheetFor(BOAT.jib, out * RAD), board, autoCrew: true };
  let forces = null;
  for (let i = 0; i < seconds / DT; i++) {
    controls.helm = steerFor(boat, heading);
    ({ forces } = step(boat, controls, { wind }, DT));
  }
  return { speed: Math.max(0, boat.u) / KNOT, leeway: Math.abs(Math.atan2(boat.v, Math.max(0.05, boat.u))) / RAD, forces };
}

/** The sail angle that goes fastest on a heading. */
export function bestTrim(angle, options) {
  let best = { out: 6, speed: 0 };
  for (let out = 6; out <= 84; out += 3) {
    const { speed } = settle(angle, out, options);
    if (speed > best.speed) best = { out, speed };
  }
  return best;
}

/** Points for one trim: how close the sail angle was. Speed alone is too forgiving near the top. */
export const trimStars = (error, percent) => (error <= 7 || percent >= 98 ? 3 : error <= 14 ? 2 : error <= 22 ? 1 : 0);
/** The sail starts as far from right as it can, so doing nothing scores nothing. */
export const startTrim = (best) => (best < 45 ? 84 : 6);
export const tackStars = (miss) => (miss <= 6 ? 3 : miss <= 14 ? 2 : miss <= 28 ? 1 : 0);

const between = (random, low, high) => Math.round(low + random() * (high - low));

/** Three new headings to trim: one close, one across the wind, one broad, in any order. */
export function trimRounds(random = Math.random) {
  return [[50, 70], [85, 105], [120, 145]]
    .map(([low, high]) => ({ at: random(), angle: between(random, low, high) }))
    .sort((a, b) => a.at - b.at)
    .map((r) => r.angle);
}

/** Three new winds to tack in. */
export const tackRounds = (random = Math.random) =>
  [0, 1, 2].map(() => ({ from: between(random, 0, 359), side: random() < 0.5 ? -1 : 1, far: between(random, 100, 135), off: between(random, -14, 14) }));

/** Where the buoy of a round sits: upwind of the start, `off` degrees to one side of the wind. */
export const buoyOf = ({ from, far, off = 0 }) => ({ x: Math.sin((from + off) * RAD) * far, y: Math.cos((from + off) * RAD) * far });

/**
 * Sail close-hauled from the start, tack after `turnAt` metres along the first
 * leg, and hold the other close-hauled course until abeam of the buoy.
 * Returns the track, the closest distance to the buoy and whether the tack was
 * 'soon' (passed below it) or 'late' (passed above it).
 */
export function tackRun(round, turnAt = Infinity, knots = 11) {
  const buoy = buoyOf(round);
  const heading = (sign) => (round.from + sign * 43 + 360) % 360;
  const boat = createBoat({ heading: heading(round.side), speed: 3.5 });
  const wind = { from: round.from, speed: knots * KNOT };
  const controls = { helm: 0, main: 0, jib: 0, board: 1, autoCrew: true, autoJib: true };
  const unit = (deg) => ({ x: Math.sin(deg * RAD), y: Math.cos(deg * RAD) });
  const first = unit(heading(round.side));
  const second = unit(heading(-round.side));
  const up = unit(round.from);
  const path = [[0, 0]];
  let turned = false;
  let closest = { miss: Math.hypot(buoy.x, buoy.y), above: 0 };
  let tackPoint = null;
  for (let i = 0; i < 150 / DT; i++) {
    if (!turned && boat.x * first.x + boat.y * first.y >= turnAt) {
      turned = true;
      tackPoint = [boat.x, boat.y];
    }
    controls.main = autoSheet(BOAT.main, apparentWind(boat, wind).angle, 20);
    controls.helm = steerFor(boat, heading(turned ? -round.side : round.side));
    step(boat, controls, { wind }, DT);
    if (i % 15 === 0) path.push([boat.x, boat.y]);
    const miss = Math.hypot(boat.x - buoy.x, boat.y - buoy.y);
    if (miss < closest.miss) closest = { miss, above: (boat.x - buoy.x) * up.x + (boat.y - buoy.y) * up.y };
    if (turned && (buoy.x - boat.x) * second.x + (buoy.y - boat.y) * second.y < -15) break;
    if (!turned && Math.hypot(boat.x, boat.y) > round.far * 2.2) break;
  }
  return { path, tackPoint, miss: closest.miss, side: closest.above < 0 ? 'soon' : 'late' };
}
