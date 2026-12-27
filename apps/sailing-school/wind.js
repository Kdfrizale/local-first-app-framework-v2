// The weather: a shifting wind, gusts and lulls that drift across the water,
// wind shadows behind land, and tidal current. Everything is a function of time
// and place from a seed, so a course sails the same way every attempt.

import { KNOT, RAD, clamp } from './physics.js';

/** Small seeded random numbers (mulberry32). */
export function random(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const DEFAULT_WEATHER = {
  from: 0, // compass degrees the wind comes from
  speed: 10, // knots
  shift: 0, // degrees it swings either side
  period: 80, // seconds for one swing there and back
  veer: 0, // degrees per minute of steady rotation
  gusts: 0, // 0 none .. 1 wild
  seed: 1,
  current: null, // { toward, speed (knots), from?: y, to?: y }
  islands: [], // [{ x, y, r }]
};

const TILE = 320; // the gust pattern repeats over this many metres

export function createWeather(spec = {}) {
  const w = { ...DEFAULT_WEATHER, ...spec };
  const rand = random(w.seed);
  const phase = rand() * Math.PI * 2;
  const phase2 = rand() * Math.PI * 2;
  const count = w.gusts > 0 ? 26 : 0;
  const patches = Array.from({ length: count }, (_, i) => ({
    x: rand() * TILE,
    y: rand() * TILE,
    r: 14 + rand() * 30,
    // most patches are gusts, some are holes in the wind
    power: (i % 3 === 2 ? -(0.2 + rand() * 0.35) : 0.2 + rand() * 0.4) * w.gusts,
    twist: (rand() - 0.5) * 26 * w.gusts,
  }));

  /** Wind direction before local effects: the slow swing everyone feels. */
  function direction(t) {
    const a = (2 * Math.PI * t) / w.period;
    const swing = w.shift * (0.8 * Math.sin(a + phase) + 0.2 * Math.sin(2.7 * a + phase2));
    return w.from + swing + (w.veer * t) / 60;
  }

  function gustCentres(t) {
    const heading = (w.from + 180) * RAD;
    const run = w.speed * KNOT * 0.55 * t;
    const dx = Math.sin(heading) * run;
    const dy = Math.cos(heading) * run;
    return patches.map((p) => ({ ...p, x: mod(p.x + dx, TILE), y: mod(p.y + dy, TILE) }));
  }

  /** Every gust patch overlapping a rectangle, for drawing the water. */
  function patchesIn(t, x0, y0, x1, y1) {
    const out = [];
    for (const p of gustCentres(t)) {
      for (let x = p.x + Math.floor((x0 - p.r - p.x) / TILE) * TILE; x <= x1 + p.r; x += TILE) {
        if (x < x0 - p.r) continue;
        for (let y = p.y + Math.floor((y0 - p.r - p.y) / TILE) * TILE; y <= y1 + p.r; y += TILE) {
          if (y >= y0 - p.r) out.push({ x, y, r: p.r, power: p.power });
        }
      }
    }
    return out;
  }

  /** How much of the wind an island leaves at (x, y): 1 is all of it. */
  function shelter(x, y, from) {
    let keep = 1;
    const ux = -Math.sin(from * RAD);
    const uy = -Math.cos(from * RAD);
    for (const isle of w.islands) {
      const rx = x - isle.x;
      const ry = y - isle.y;
      const along = rx * ux + ry * uy; // metres downwind of the island
      const length = isle.r * 9;
      if (along <= 0 || along >= length) continue;
      const across = Math.abs(rx * uy - ry * ux);
      const width = isle.r * (1 + along / length);
      if (across >= width) continue;
      keep *= 1 - 0.85 * (1 - along / length) * (1 - (across / width) ** 2);
    }
    return keep;
  }

  /** Wind at a place and time: { from: degrees, speed: m/s }. */
  function at(t, x, y) {
    let from = direction(t);
    let factor = 1;
    if (patches.length) {
      for (const p of gustCentres(t)) {
        const dx = mod(x - p.x + TILE / 2, TILE) - TILE / 2;
        const dy = mod(y - p.y + TILE / 2, TILE) - TILE / 2;
        const d2 = (dx * dx + dy * dy) / (p.r * p.r);
        if (d2 >= 1) continue;
        const bump = (1 - d2) ** 2;
        factor += p.power * bump;
        from += p.twist * bump;
      }
    }
    factor = clamp(factor, 0.35, 1.65);
    return { from, speed: w.speed * KNOT * factor * shelter(x, y, from) };
  }

  /** Current at a place, m/s in world axes. A band is fastest in its middle. */
  function current(x, y) {
    const c = w.current;
    if (!c || !c.speed) return { x: 0, y: 0 };
    let k = 1;
    if (c.from != null && c.to != null) {
      const u = (y - c.from) / (c.to - c.from);
      k = u > 0 && u < 1 ? 4 * u * (1 - u) : 0;
    }
    const v = c.speed * KNOT * k;
    return { x: v * Math.sin(c.toward * RAD), y: v * Math.cos(c.toward * RAD) };
  }

  return { spec: w, at, current, direction, patchesIn };
}

const mod = (a, n) => ((a % n) + n) % n;
