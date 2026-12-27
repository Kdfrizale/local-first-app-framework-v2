// A real pan: a disc of metal, heated from below over the burner ring, losing
// heat to the kitchen, and giving it up to whatever sits on it. Cut into rings
// so the patch under cold food drops and then recovers.

import { SIGMA } from './props.js';

// Conductivity W/(m K), density kg/m3, specific heat J/(kg K).
export const METALS = {
  'cast-iron': { name: 'Cast iron, 5 mm', k: 52, rho: 7200, cp: 460, thickness: 0.005, emissivity: 0.9 },
  steel: { name: 'Carbon steel, 2.5 mm', k: 50, rho: 7850, cp: 490, thickness: 0.0025, emissivity: 0.8 },
  stainless: { name: 'Stainless with aluminium core, 3 mm', k: 110, rho: 4600, cp: 660, thickness: 0.003, emissivity: 0.35 },
  aluminium: { name: 'Thin aluminium, 2 mm', k: 180, rho: 2700, cp: 900, thickness: 0.002, emissivity: 0.3 },
};

const RINGS = 14;
const LOSS = 30; // W/(m2 K): both faces to the kitchen together (an estimate)

/**
 * spec: { metal, radius, burner (W reaching the pan), preheat (C), hold (bool: a
 * sensor holds the preheat temperature, using up to `burner` watts) }
 */
export function createPan(spec) {
  const metal = METALS[spec.metal] ?? METALS['cast-iron'];
  const radius = spec.radius ?? 0.14;
  const dr = radius / RINGS;
  const t = new Float64Array(RINGS).fill(spec.preheat);
  const next = new Float64Array(RINGS);
  const area = Float64Array.from({ length: RINGS }, (_, i) => Math.PI * ((i + 1) ** 2 - i ** 2) * dr * dr);
  const capacity = Float64Array.from(area, (a) => a * metal.thickness * metal.rho * metal.cp);
  // The flame or coil heats a ring under the middle of the pan.
  const under = Float64Array.from(area, (a, i) => {
    const r = (i + 0.5) * dr;
    return r > 0.02 && r < 0.11 ? a : r <= 0.02 ? a * 0.5 : 0;
  });
  const heated = under.reduce((s, a) => s + a, 0);
  let setting = { ...spec };
  const load = new Float64Array(RINGS);
  const ledger = { burner: 0, lost: 0, food: 0 };
  const stable = (0.4 * dr * dr * metal.rho * metal.cp) / metal.k;
  const ring = (r) => Math.min(Math.max(Math.floor(r / dr), 0), RINGS - 1);

  return {
    key: spec.key,
    radius,
    ledger,
    set(changes) {
      setting = { ...setting, ...changes };
    },
    /** Temperature of the surface at a distance from the middle. */
    at(r) {
      const x = Math.min(Math.max(r / dr - 0.5, 0), RINGS - 1.000001);
      const i = Math.floor(x);
      return t[i] + (t[i + 1] - t[i]) * (x - i);
    },
    /** Total heat stored, J above 0 C. */
    heat: () => t.reduce((s, v, i) => s + v * capacity[i], 0),
    /** Advance h seconds; takes [radius, watts, stretch] drawn by the food. */
    step(h, draws) {
      load.fill(0);
      for (const [r, watts, stretch] of draws ?? []) load[ring(r * stretch)] += watts;
      const parts = Math.max(1, Math.ceil(h / stable));
      const s = h / parts;
      for (let p = 0; p < parts; p++) {
        let burner = setting.burner;
        if (setting.hold) {
          // A sensor under the middle holds the setting.
          const error = setting.preheat - t[1];
          burner = Math.min(Math.max(error * 150 + 300, 0), setting.burner);
        }
        for (let i = 0; i < RINGS; i++) {
          const fire = (burner * under[i]) / heated;
          const air = LOSS * area[i] * (t[i] - 21)
            + metal.emissivity * SIGMA * area[i] * ((t[i] + 273.15) ** 4 - 294.15 ** 4) * 0.5;
          let q = fire - load[i] - air;
          ledger.burner += fire * s;
          ledger.food += load[i] * s;
          ledger.lost += air * s;
          if (i > 0) q += metal.k * 2 * Math.PI * i * dr * metal.thickness * ((t[i - 1] - t[i]) / dr);
          if (i < RINGS - 1) q += metal.k * 2 * Math.PI * (i + 1) * dr * metal.thickness * ((t[i + 1] - t[i]) / dr);
          next[i] = t[i] + (q * s) / capacity[i];
        }
        t.set(next);
      }
    },
  };
}
