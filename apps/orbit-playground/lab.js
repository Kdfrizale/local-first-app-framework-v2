// The slingshot lab's arithmetic: one planet, one pass, solved exactly. The pull
// of the Sun during the pass is left out, as the lab says.
import { BODIES } from './bodies.js';

export const JUPITER = BODIES.jupiter;
/** Jupiter's speed round the Sun, km/s. */
export const PLANET_SPEED = Math.sqrt(BODIES.sun.mu / JUPITER.a);

/**
 * A pass seen from the Sun. The planet moves "up" (+y); you arrive from the left
 * at `vInf` km/s relative to it. `aim` is how far above (+, in front of the
 * planet) or below (-, behind it) its centre you were heading, in km.
 */
export function pass(aim, vInf = 8, mu = JUPITER.mu, radius = JUPITER.radius, speed = PLANET_SPEED) {
  const b = Math.abs(aim);
  const k = mu / (vInf * vInf);
  const periapsis = Math.sqrt(k * k + b * b) - k;
  const turn = 2 * Math.atan2(k, b); // how far the path is bent, seen from the planet
  const side = aim > 0 ? -1 : 1; // bent toward the planet: down if you passed above
  const inward = { x: vInf, y: speed };
  const out = { x: vInf * Math.cos(turn), y: speed + side * vInf * Math.sin(turn) };
  return {
    periapsis,
    turn,
    crash: periapsis < radius,
    in: inward,
    out,
    speedIn: Math.hypot(inward.x, inward.y),
    speedOut: Math.hypot(out.x, out.y),
  };
}

/** Has this pass met a challenge? { min }, { max } or { gain: [lo, hi] } km/s. */
export function meets(challenge, p) {
  if (p.crash) return false;
  if (challenge.min != null) return p.speedOut >= challenge.min;
  if (challenge.max != null) return p.speedOut <= challenge.max;
  const gain = p.speedOut - p.speedIn;
  return gain >= challenge.gain[0] && gain <= challenge.gain[1];
}
