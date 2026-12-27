// The cookie bench. Heat and water come from the engine, and as the dough runs
// the engine's cookie runs with it, so a thin edge heats and browns first. How
// far it runs, how much it puffs and when it sets are a simplified model tuned
// to ordinary home cookies: trust the direction and rough size of a change, not
// the last millimetre.

import { simulate } from '../engine/sim.js';
import { axisymmetric } from '../engine/mesh.js';
import { fractions, fToC } from '../engine/props.js';
import { browned, crustWords } from './cook.js';
import { average } from '../engine/sim.js';

// Grams per 100 g, rounded from USDA FoodData Central.
const INGREDIENTS = {
  flour: { water: 11.9, protein: 10.3, fat: 1, carb: 73.6, fiber: 2.7, ash: 0.5 },
  butter: { water: 15.9, protein: 0.9, fat: 81.1, carb: 0.1, ash: 2.1 },
  brown: { water: 1.3, carb: 98.2, ash: 0.5 },
  white: { carb: 100 },
  egg: { water: 76.2, protein: 12.6, fat: 9.5, carb: 0.7, ash: 1.1 },
  soda: { ash: 100 },
};

export const CLASSIC = {
  flour: 280, butter: 225, brown: 165, white: 135, egg: 100, soda: 5,
  butterState: 'creamed', ball: 40, start: 21, oven: 375, minutes: 11, convection: false, rest: 5,
  // Changes made with the cookie in the oven: { at: minutes, key: 'oven' | 'convection', value }
  changes: [],
};

/** Oven settings in force at a minute of the bake. */
export function ovenAt(recipe, minute) {
  const now = { oven: recipe.oven, convection: recipe.convection };
  for (const c of [...(recipe.changes ?? [])].sort((a, b) => a.at - b.at)) if (c.at <= minute + 1e-9) now[c.key] = c.value;
  return now;
}

/** Mass shares and overall composition of the dough. */
export function dough(recipe) {
  const total = Object.keys(INGREDIENTS).reduce((s, k) => s + (recipe[k] ?? 0), 0);
  const per100 = {};
  for (const [name, comp] of Object.entries(INGREDIENTS)) {
    for (const [part, grams] of Object.entries(comp)) per100[part] = (per100[part] ?? 0) + (grams * (recipe[name] ?? 0)) / total;
  }
  const share = (k) => (recipe[k] ?? 0) / total;
  return { per100, share };
}

/** Share of butter still solid: hard from the fridge, gone by body temperature and a bit. */
export const solidButter = (t) => Math.min(Math.max((36 - t) / 26, 0), 1);

/** How firmly a layer has set from egg and starch, 0 to 1. */
// Sugar raises the temperature at which egg and starch set.
const setShare = (peak) => Math.min(Math.max((peak - 80) / 22, 0), 1);

const DENSITY = 1200; // kg/m3 of raw dough

export function bake(input) {
  const recipe = { ...CLASSIC, ...input };
  const { per100, share } = dough(recipe);
  const mass = recipe.ball / 1000;
  const volume = mass / DENSITY;
  const radius0 = Math.cbrt(volume / (Math.PI * 1.3));
  const height0 = volume / (Math.PI * radius0 ** 2);
  const brownShare = share('brown') / (share('brown') + share('white') || 1);
  const material = {
    comp: fractions(per100),
    // Sugar and salt dissolved in little water push the freezing point down.
    freezingPoint: -9,
    kind: 'dough',
    lightness: 82,
    diffusivity: 1e-10,
    porosity: recipe.butterState === 'creamed' ? 0.1 : 0.03,
  };
  // Sugars brown faster, brown sugar and soda more so.
  const browning = 0.8 + 0.8 * brownShare + 16 * share('soda');

  const fat = share('butter');
  const flour = share('flour');
  // Egg is mostly water, and added water has been measured to reduce spread
  // while added fat and sugar increase it. The sizes of these effects are ours.
  const thick = Math.exp(14 * (flour - 0.308) - 9 * (fat - 0.247) + 0.5 * (brownShare - 0.55) + 4 * (share('egg') - 0.11));
  const floor = 0.003 * Math.exp(4.5 * (flour - 0.308) - 2 * (fat - 0.247)); // height at which it stops running
  const viscosity = (t) => {
    if (t < -1) return Infinity;
    const solid = recipe.butterState === 'melted' && t < 30 ? solidButter(t) * 0.45 : solidButter(t);
    return 230 * thick * 10 ** (2.6 * solid);
  };

  // The oven, cut into stretches with fixed settings, then the rest on the sheet.
  const end = recipe.minutes;
  const cuts = [...new Set([0, ...(recipe.changes ?? []).map((c) => c.at).filter((t) => t > 0 && t < end), end])].sort((x, y) => x - y);
  const program = [];
  for (let i = 0; i + 1 < cuts.length; i++) {
    const { oven, convection } = ovenAt(recipe, cuts[i]);
    const h = convection ? 25 : 8;
    const air = { chamber: true, h, radF: 0.85 };
    program.push({
      seconds: (cuts[i + 1] - cuts[i]) * 60,
      top: air,
      side: air,
      bottom: { chamber: true, h: 90, radF: 0, sealed: true },
      chamber: { T: fToC(oven), vaporPressure: 3000 },
      settings: { oven, convection },
    });
  }
  const restAir = { T: 21, h: 8, open: true, radT: 21 };
  if (recipe.rest > 0) program.push({ seconds: recipe.rest * 60, top: restAir, side: restAir, bottom: { T: 110, h: 30 }, rest: true });

  const mesh = axisymmetric({ radius: radius0, length: height0, first: 0.0008, maxR: radius0 / 6, maxZ: height0 / 10 });
  const n = mesh.cells.length;
  const share0 = Float64Array.from(mesh.volume, (v) => v / mesh.volume.reduce((x, y) => x + y, 0));
  const peak = new Float32Array(n).fill(-300);
  let R = radius0;
  let gas = 0;
  let held = 0;
  const path = [{ t: 0, radius: R, height: height0, set: 0, peak: Float32Array.from(peak.fill(recipe.start)) }];

  function shape({ time, elapsed, temp, seg }) {
    let inside = 0;
    let stiffness = 0;
    for (let i = 0; i < n; i++) {
      peak[i] = Math.max(peak[i], temp[i]);
      const set = setShare(peak[i]);
      inside += set * share0[i];
      // Every part resists: cold, frozen and already-set dough most of all, so
      // average their stiffness on a logarithmic scale.
      stiffness += share0[i] * (Math.log(Math.min(viscosity(temp[i]), 3e8)) + 9 * set);
    }
    // The oven air dries a skin on top that holds the dough in like a bag. It
    // forms after a couple of minutes whatever is underneath, so dough that
    // starts colder has had less time to run when it does.
    const oven = seg.chamber ? seg.chamber.T : fToC(recipe.oven);
    const skinStart = 120 * (190 / oven) ** 2 / (seg.top.h > 10 ? 1.4 : 1);
    const skin = Math.min(Math.max((time - skinStart) / (1.4 * skinStart), 0), 1);
    const fluidity = seg.rest ? 0 : Math.exp(-stiffness) * (1 - 0.94 * skin); // no running out of the oven
    // A drop spreading under its own weight (Huppert 1982), slowing as it thins.
    for (let k = 0; k < 20; k++) {
      const h = volume / (Math.PI * R * R);
      const push = Math.max(1 - floor / h, 0);
      R += ((DENSITY * 9.81 * h ** 3 * push * fluidity) / (3 * R)) * (elapsed / 20);
    }
    // Soda gives off gas from about 80 C (sooner with acid brown sugar), and water boils.
    const warm = temp[mesh.centre];
    gas = Math.max(gas, Math.min(Math.max((warm - 55) / 45, 0), 1));
    const lift = (recipe.soda / 5) * 0.35 * gas + 0.12 * gas + (recipe.butterState === 'creamed' ? 0.08 : 0);
    held = Math.max(held, lift * Math.min(inside * 2.5, 1));
    const puff = Math.max(lift * (1 - inside), held);
    const height = (volume / (Math.PI * R * R)) * (1 + puff);
    path.push({ t: time, radius: R, height, set: inside, peak: Float32Array.from(peak) });
    return { sr: R / radius0, sz: height / height0 };
  }

  const result = simulate({ mesh, materials: [material], startTemp: recipe.start, program, browning, snapshots: 150, shape });

  const last = path.at(-1);
  const centre = mesh.centre;
  const peakCentre = result.cells.peak[centre];
  // What a cook looks at: the thin rim (lower outer side and the outer bottom)
  // and the top in the middle.
  const faces = result.cells.faces;
  const lightness = (test) => {
    let sum = 0;
    let area = 0;
    mesh.bounds.forEach((b, j) => {
      if (!test(b)) return;
      sum += faces[j] * b.area;
      area += b.area;
    });
    return sum / area;
  };
  const edgeColor = browned(material.lightness, lightness((b) => (b.side === 'side' && b.z < height0 / 2) || (b.side === 'bottom' && b.r > 0.75 * radius0)));
  const topColor = browned(material.lightness, lightness((b) => b.side === 'top' && b.r < 0.75 * radius0));
  let edgeWater = 0;
  let edgeVolume = 0;
  mesh.cells.forEach((c, i) => {
    if (c.i < mesh.nr - 2) return;
    edgeWater += result.finalMoisture[i] * mesh.volume[i];
    edgeVolume += mesh.volume[i];
  });
  edgeWater /= edgeVolume;
  const avgWater = average(mesh, result.finalMoisture);
  const middle = peakCentre < 62 ? 'Raw dough' : peakCentre < 78 ? 'Gooey, underbaked' : peakCentre < 93 ? 'Soft and fudgy' : avgWater > 0.085 ? 'Soft' : avgWater > 0.04 ? 'Chewy' : 'Dry and snappy';
  const edge = edgeColor > 0.65 ? 'Crisp and dark' : edgeWater < 0.07 ? 'Crisp' : edgeWater < 0.12 ? 'Chewy' : 'Soft';
  return {
    recipe, result, path, material,
    diameter: last.radius * 2,
    height: last.height,
    startDiameter: radius0 * 2,
    startHeight: height0,
    peakCentre,
    middle,
    edge,
    color: edgeColor,
    edgeColor,
    topColor,
    colorWords: crustWords(edgeColor),
    bottomBrown: browned(material.lightness, result.cells.surfaceL.bottom),
    weightLost: result.weightLost,
    // Share of the baked cookie that is still water.
    water: avgWater / (1 + avgWater),
  };
}

/** The dough's path at a moment (the last entry at or before it). */
export function pathAt(cookie, t) {
  let lo = 0;
  let hi = cookie.path.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (cookie.path[mid].t <= t + 1e-6) lo = mid;
    else hi = mid - 1;
  }
  return cookie.path[lo];
}
