// A simple sailor. It proves in the tests that every course can be finished, sets
// the star times, and is the "Show me" helper in the app.

import { RAD, KNOT, clamp, wrap, headingDeg, autoSheet, steerFor, trueWind, BOAT } from './physics.js';
import { target, bearingTo, groundSpeed } from './game.js';

const CLOSE = 43; // degrees off the true wind it can point
const DEEP = 165;
const deg = (a) => ((((a + 180) % 360) + 360) % 360) - 180;

export function createAutopilot() {
  const memory = { tack: 0, irons: false, gybing: 0 };

  return function sail(game) {
    const { boat, controls, course, weather } = game;
    const wind = game.wind;
    const awa = game.apparent?.angle ?? 0;
    const twa = trueWind(boat, wind).angle / RAD;
    const heading = headingDeg(boat);
    const mark = target(game);

    let want = course.holdHeading ?? heading;
    let distance = Infinity;
    if (mark) {
      const b = bearingTo(game, mark);
      distance = b.distance;
      want = b.compass;
      // aim up-current of the mark by as much as the water will carry you
      const c = weather.current(boat.x, boat.y);
      const speed = Math.max(1, boat.u);
      if (c.x || c.y) {
        const r = want * RAD;
        const x = Math.sin(r) * speed - c.x;
        const y = Math.cos(r) * speed - c.y;
        want = (Math.atan2(x, y) / RAD + 360) % 360;
      }
    }

    let off = deg(want - wind.from); // the course wanted, measured from the wind
    let finishing = false;
    if (mark?.stop && distance < 30) {
      // come in from below and point up into the wind to stop
      finishing = true;
    }
    if (Math.abs(off) < CLOSE) {
      if (!memory.tack) memory.tack = off >= 0 ? 1 : -1;
      const toMark = Math.abs(deg(want - heading));
      if (Math.sign(off) !== memory.tack && toMark > 86) memory.tack = -memory.tack;
      want = (wind.from + memory.tack * CLOSE + 360) % 360;
    } else {
      memory.tack = 0;
      if (Math.abs(off) > DEEP) want = (wind.from + Math.sign(off) * DEEP + 360) % 360;
    }
    // go round islands
    for (const isle of weather.spec.islands) {
      const dx = isle.x - boat.x;
      const dy = isle.y - boat.y;
      const d = Math.hypot(dx, dy);
      if (d > isle.r + 45 || d > distance) continue;
      const to = (Math.atan2(dx, dy) / RAD + 360) % 360;
      const gap = deg(want - to);
      const clear = Math.asin(clamp((isle.r + 9) / d, 0, 1)) / RAD;
      if (Math.abs(gap) < clear) want = (to + (gap >= 0 ? clear : -clear) + 360) % 360;
    }

    // stuck head to wind: hold the jib out to push the bow off
    if (boat.u < 0.35 && Math.abs(twa) < 38 && !finishing) memory.irons = true;
    if (memory.irons && (Math.abs(twa) > 55)) memory.irons = false;
    controls.backJib = memory.irons;

    // trim
    let ease = 0;
    const heel = Math.abs(boat.heel) / RAD;
    if (heel > 16) ease = (heel - 16) / 35;
    controls.main = clamp(autoSheet(BOAT.main, awa, 20) + ease, 0, 1);
    controls.jib = clamp(autoSheet(BOAT.jib, awa, 20) + ease * 0.6, 0, 1);
    // sit out as far as the heel asks for; come in quickly if the boat rolls to windward
    const leeward = boat.heel * (awa >= 0 ? 1 : -1) / RAD;
    if (!controls.locked) controls.lean = clamp(controls.lean + (leeward - 6) * 0.004 + boat.heelRate * (awa >= 0 ? 1 : -1) * 0.03, 0, 1);
    controls.board = Math.abs(twa) > 110 && !controls.locked ? 0.4 : 1;

    // gybing: haul in first, so the boom has nowhere to go
    const turn = deg(want - heading);
    const throughStern = Math.abs(off) > 90 && Math.sign(deg(heading - wind.from)) !== Math.sign(deg(want - wind.from)) && Math.abs(deg(heading - wind.from)) > 90;
    if ((throughStern && Math.abs(turn) < 179) || (Math.abs(twa) > 168)) controls.main = Math.min(controls.main, 0.15);
    if (game.apparent && game.apparent.speed < 0.1) controls.main = 0.5;

    if (memory.irons) {
      controls.main = 1;
      controls.helm = 0;
    } else {
      controls.helm = steerFor(boat, want);
    }
    if (finishing) {
      const speed = groundSpeed(game);
      if (distance < 6 + speed * speed * 2.2) {
        controls.main = 1;
        controls.jib = 1;
        controls.autoJib = false;
      }
    }

    if (controls.locked) steerWithSails(game, want);
    if (game.next !== memory.leg) { memory.leg = game.next; memory.sum = 0; }
    return want;
  };

  // No rudder: main pulls the bow to windward, jib pushes it away, heel helps.
  function steerWithSails(game, want) {
    const { boat, controls } = game;
    const awa = game.apparent?.angle ?? 0;
    const side = awa >= 0 ? 1 : -1; // +1: wind from starboard, so windward is a right turn
    const error = wrap((90 - want) * RAD - boat.psi); // + means turn to port
    // the integral takes out the steady error the balance of the boat leaves
    memory.sum = clamp((memory.sum ?? 0) - side * error * 0.004, -0.8, 0.8);
    const up = clamp(-side * error * 1.6 + side * boat.r * 2.2 + memory.sum, -1, 1);
    const main = autoSheet(BOAT.main, awa, 20);
    const jib = autoSheet(BOAT.jib, awa, 20);
    controls.autoJib = false;
    controls.main = clamp(main + (up < 0 ? -up * 0.9 : -up * 0.3), 0, 1);
    controls.jib = clamp(jib + (up > 0 ? up * 0.9 : 0), 0, 1);
    const leeward = (boat.heel * side) / RAD;
    const wanted = up > 0 ? 4 + up * 14 : 4 + up * 24;
    controls.lean = clamp(controls.lean + (leeward - wanted) * 0.004 + boat.heelRate * side * 0.04, 0, 1);
  }
}
