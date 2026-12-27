// The bread bench. Baking (heat, water, crust color) comes from the engine.
// Fermentation, gluten and oven spring are a simplified model tuned to typical
// lean doughs: it shows which way each choice pushes and roughly how far.

import { simulate } from '../engine/sim.js';
import { axisymmetric } from '../engine/mesh.js';
import { fractions, fToC } from '../engine/props.js';
import { browned, crustWords } from './cook.js';

export const BASIC = {
  water: 68, salt: 2, yeast: 1, knead: 10, fast: false,
  riseTemp: 75, rise: 90, proof: 60, oven: 450, minutes: 35, steam: true,
  // Changes made with the loaf in the oven: { at: minutes, key: 'oven' | 'steam', value }
  changes: [],
};

export const COOL_SECONDS = 600;

/** Oven settings in force at a minute of the bake. Steam is for the first 12 minutes unless changed. */
export function bakingAt(recipe, minute) {
  const now = { oven: recipe.oven, steam: recipe.steam && minute < 12 };
  for (const c of [...(recipe.changes ?? [])].sort((a, b) => a.at - b.at)) if (c.at <= minute + 1e-9) now[c.key] = c.value;
  return now;
}

const FLOUR = 500; // grams; everything else is a percentage of the flour

/** Yeast activity against temperature (cardinal model: dead still at 0 and 46 C, best at 32 C). */
export function yeastActivity(t) {
  const min = 0;
  const opt = 32;
  const max = 46;
  if (t <= min || t >= max) return 0;
  const top = (t - max) * (t - min) ** 2;
  const bottom = (opt - min) * ((opt - min) * (t - opt) - (opt - max) * (opt + min - 2 * t));
  return top / bottom;
}

const saltFactor = (salt) => Math.min(Math.max(Math.exp(-0.25 * (salt - 2)), 0.4), 1.7);

/** Gas made over time, in loaf-volumes, limited by the sugar in the flour. */
function ferment(gas, minutes, temp, yeast, salt) {
  const rate = 0.0168 * yeast * (yeastActivity(temp) / yeastActivity(24)) * saltFactor(salt);
  return 5 - (5 - gas) * Math.exp((-rate * minutes) / 5);
}

/** How strong a gluten net the dough has, 0 to 1. */
export function gluten({ knead, fast, rise, water }) {
  if (fast) return 0.95;
  const byHand = knead / 6;
  const byTime = (rise / 240) * (water >= 70 ? 1.6 : 0.6); // wet doughs knit themselves
  return 1 - Math.exp(-(byHand + byTime));
}

export function makeBread(input) {
  const r = { ...BASIC, ...input };
  const temp = fToC(r.riseTemp);
  const net = gluten(r);
  const holds = 0.45 + 0.45 * net;
  const afterRise = ferment(0, r.rise + (r.fast ? 0 : r.knead), temp, r.yeast, r.salt);
  // Shaping knocks most of the gas out, but the yeast has multiplied.
  const gas = ferment(0, r.proof, temp, r.yeast * (1 + Math.min(r.rise / 180, 2.5)), r.salt);
  const limit = 1 + 2.3 * holds; // past this the bubbles tear
  let proofed = 1 + gas * holds;
  const over = Math.max(proofed - limit, 0);
  if (over) proofed = Math.max(limit - over * 0.8, 1.2);

  const water = (FLOUR * r.water) / 100;
  const salt = (FLOUR * r.salt) / 100;
  const flour = { water: 11.9, protein: 10.3, fat: 1, carb: 73.6, fiber: 2.7, ash: 0.5 };
  const grams = FLOUR + water + salt;
  const per100 = Object.fromEntries(Object.keys(flour).map((k) => [k, (flour[k] * FLOUR) / grams]));
  per100.water = (per100.water ?? 0) + (water * 100) / grams;
  per100.ash += (salt * 100) / grams;

  const doughVolume = grams / 1000 / 1150;
  const length = 0.3;
  const radius = Math.sqrt((doughVolume * proofed) / (Math.PI * length));
  const material = {
    comp: fractions(per100),
    freezingPoint: -4,
    kind: 'dough',
    lightness: 85,
    porosity: 1 - 1 / Math.max(proofed, 1.15),
    diffusivity: 2e-10,
  };
  // The bake, cut wherever a setting changes, then cooling on a rack.
  const end = r.minutes;
  const marks = [0, ...(r.changes ?? []).map((c) => c.at), ...(r.steam ? [12] : []), end];
  const cuts = [...new Set(marks.filter((t) => t >= 0 && t <= end))].sort((x, y) => x - y);
  const program = [];
  for (let i = 0; i + 1 < cuts.length; i++) {
    const { oven, steam } = bakingAt(r, cuts[i]);
    const air = { chamber: true, h: steam ? 16 : 8, radF: 0.85 };
    program.push({
      seconds: (cuts[i + 1] - cuts[i]) * 60,
      top: air,
      side: air,
      bottom: air,
      chamber: { T: fToC(oven), vaporPressure: steam ? 60000 : 3000 },
      settings: { oven, steam },
    });
  }
  const rack = { T: 21, h: 8, open: true, radT: 21 };
  program.push({ seconds: COOL_SECONDS, top: rack, side: rack, bottom: rack, rest: true });

  const mesh = axisymmetric({ radius, length, first: 0.0006, maxR: radius / 8, maxZ: length / 16 });
  // The skin of the loaf at mid-length: once it dries it stops stretching.
  const skinCell = mesh.id(mesh.nr - 1, Math.floor(mesh.nz / 2));
  const alive = r.yeast > 0 ? 1 : 0;
  const fresh = Math.max(1 - gas / 4.5, 0.15) * (over ? 0.25 : 1);
  let wet = 0;
  let grown = 0;
  let crusted = false;
  function shape({ time, elapsed, mw, solids, seg }) {
    if (!crusted && !seg.rest) {
      wet += elapsed;
      // The loaf can grow until the crust stiffens; wet oven air puts that off.
      const room = Math.min(wet / 480, 1);
      const target = 0.42 * holds * fresh * alive * (0.35 + 0.65 * room) + 0.04 * room;
      grown = Math.max(grown, target * Math.min(time / 420, 1));
      if (mw[skinCell] / solids(skinCell) < 0.15) crusted = true;
    }
    return { sr: Math.sqrt(1 + grown), sz: 1 };
  }

  const result = simulate({ mesh, materials: [material], startTemp: temp, program, snapshots: 150, shape });

  const corePeak = result.cells.peak[mesh.centre];
  const spring = grown;
  let volume = proofed * (1 + spring);
  if (r.water < 60) volume *= 0.9;
  if (corePeak < 68) volume *= 0.8; // an unset middle sinks as it cools
  const slack = Math.max(r.water - 76, 0) / 100;
  const height = 2 * radius * Math.sqrt(volume / proofed) * (1 - 1.6 * slack * (1.1 - net));

  // Dried crust, measured in from the side at mid-length.
  let crust = 0;
  const row = Math.floor(mesh.nz / 2);
  for (let i = mesh.nr - 1; i >= 0; i--) {
    const cell = mesh.id(i, row);
    crust += (mesh.cells[cell].r1 - mesh.cells[cell].r0) * result.shape.sr * result.dried[cell];
    if (result.dried[cell] < 0.9) break;
  }
  const color = browned(material.lightness, result.cells.surfaceL.side);
  const open = Math.min(Math.max((volume - 1) / 3 + (r.water - 65) / 60, 0.05), 1);
  const crumb = corePeak < 68 ? 'Raw and doughy' : corePeak < 85 ? 'Gummy' : corePeak < 93 ? 'Slightly under' : 'Baked through';
  const proofWords = over > 0.25 ? 'Over-proofed: weak, collapsing bubbles' : gas * holds < 0.7 && r.yeast > 0 ? 'Under-proofed: tight crumb, may burst' : r.yeast === 0 ? 'No yeast: a dense flat bread' : 'Well proofed';
  const texture = volume < 1.7 ? 'Dense' : open > 0.65 ? 'Open, irregular holes' : open > 0.4 ? 'Light, medium holes' : 'Fine and tight';

  return {
    recipe: r, result, radius, proofed, volume, spring, height, gluten: net, gas,
    riseVolume: 1 + afterRise * holds,
    crustThickness: crust, color, colorWords: crustWords(color), corePeak, crumb, proofWords, texture, open,
    weightLost: result.weightLost,
    loafVolume: doughVolume * volume,
    dough: { grams, flour: FLOUR, water, salt, yeast: (FLOUR * r.yeast) / 100 },
    over,
  };
}
