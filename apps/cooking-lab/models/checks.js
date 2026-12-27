// Proof you can run: the engine against exact textbook answers, and against a
// published measurement it was never tuned to.

import { simulate } from '../engine/sim.js';
import { slab, sphere, longCylinder, axisymmetric } from '../engine/mesh.js';
import { exactAt, exactShortCylinder, stefanFront } from '../engine/exact.js';
import { createPan } from '../engine/pan.js';
import { foodById } from '../data/foods.js';
import { segmentFor } from '../data/methods.js';
import { fractions, airPressure, boilingPointAt, cToF, fToC, latentVapor } from '../engine/props.js';

const PLAIN = { constant: { k: 0.5, rho: 1050, cp: 3600 }, comp: { water: 0.75, protein: 0.25 } };

const CASES = [
  { name: 'Slab 3 cm, hot water, 10 min', geometry: 'slab', size: 0.015, h: 100, seconds: 600 },
  { name: 'Slab 5 cm, boiling water, 30 min', geometry: 'slab', size: 0.025, h: 800, seconds: 1800 },
  { name: 'Ball 6 cm, boiling water, 20 min', geometry: 'sphere', size: 0.03, h: 800, seconds: 1200 },
  { name: 'Ball 4.4 cm, warm water, 10 min', geometry: 'sphere', size: 0.022, h: 200, seconds: 600 },
  { name: 'Slab 2 cm, hot still air, 15 min', geometry: 'slab', size: 0.01, h: 15, seconds: 900 },
];

const hot = (h) => ({ T: 100, h });
const START = 5;

/** The middle of the food, against the exact formula for that shape. */
export function exactChecks() {
  return CASES.map((c) => {
    const mesh = c.geometry === 'slab' ? slab({ thickness: c.size * 2 }) : sphere({ radius: c.size });
    const face = hot(c.h);
    const run = simulate({ mesh, materials: [PLAIN], startTemp: START, program: [{ seconds: c.seconds, top: face, side: face }], snapshots: 4 });
    // A slab's middle falls between two cells.
    const engine = c.geometry === 'slab' ? (run.finalTemps[mesh.nz / 2 - 1] + run.finalTemps[mesh.nz / 2]) / 2 : run.finalTemps[0];
    return {
      name: c.name,
      engine: c.geometry === 'slab' && mesh.nz % 2 ? run.finalTemps[mesh.centre] : engine,
      exact: exactAt({ ...c, ...PLAIN.constant, start: START, fluid: 100 }),
    };
  });
}

const SHORT = [
  { name: 'Cylinder 4 × 4 cm, 10 min', radius: 0.02, length: 0.04, h: 100, seconds: 600 },
  { name: 'Cylinder 6 × 3 cm, 15 min', radius: 0.03, length: 0.03, h: 400, seconds: 900 },
  { name: 'Disc 10 × 2.5 cm, 20 min', radius: 0.05, length: 0.025, h: 60, seconds: 1200 },
];

/** Heat moving up, down and sideways at once: every cell against the exact answer. */
export function sidewaysChecks() {
  return SHORT.map((c) => {
    const mesh = axisymmetric({ radius: c.radius, length: c.length });
    const face = hot(c.h);
    const run = simulate({ mesh, materials: [PLAIN], startTemp: START, program: [{ seconds: c.seconds, top: face, bottom: face, side: face }], snapshots: 4 });
    const at = { radius: c.radius, halfLength: c.length / 2, start: START, fluid: 100, h: c.h, seconds: c.seconds, ...PLAIN.constant };
    let worst = 0;
    mesh.cells.forEach((cell, i) => {
      const exact = exactShortCylinder({ ...at, x: cell.r / c.radius, y: Math.abs(cell.z - c.length / 2) / (c.length / 2) });
      worst = Math.max(worst, Math.abs(exact - run.finalTemps[i]));
    });
    const m = mesh.cells[mesh.centre];
    const exact = exactShortCylinder({ ...at, x: m.r / c.radius, y: Math.abs(m.z - c.length / 2) / (c.length / 2) });
    return { name: c.name, cells: mesh.cells.length, worst, middle: run.finalTemps[mesh.centre], exact };
  });
}

// A solid that is all water and dry matter, at the boiling point, whose top is
// held hotter. How deep the dry zone reaches has a known answer.
const WET = { constant: { k: 0.5, rho: 1000, cp: 1500, waterCp: 4200, water: 1 }, comp: { protein: 1 }, diffusivity: 1e-20 };

export function frontChecks() {
  const boil = boilingPointAt(airPressure(0));
  return [[150, 1200], [200, 600], [200, 1800], [300, 1200]].map(([surface, seconds]) => {
    const mesh = slab({ thickness: 0.08, first: 0.0008, max: 0.0024 });
    const run = simulate({ mesh, materials: [WET], startTemp: boil - 0.001, snapshots: 4, program: [{ seconds, top: { T: surface, h: 1e5 }, bottom: null }] });
    const engine = mesh.cells.reduce((d, c, i) => d + run.dried[i] * (c.z1 - c.z0), 0);
    const exact = stefanFront({ k: 0.5, heatCapacity: 1000 * 1500, latent: 1000 * latentVapor(boil), above: surface - boil, seconds });
    return { surface, minutes: seconds / 60, engine: engine * 1000, exact: exact * 1000 };
  });
}

/** Every joule into a pan goes into the metal, the food or the kitchen. */
export function panCheck() {
  const pan = createPan({ metal: 'cast-iron', preheat: 230, burner: 700 });
  const before = pan.heat();
  for (let i = 0; i < 1200; i++) pan.step(0.5, [[0.01, 150, 1], [0.05, 250, 1]]);
  const { burner, food, lost } = pan.ledger;
  return { burner, food, lost, stored: pan.heat() - before, missing: burner - food - lost - (pan.heat() - before) };
}

// Purlis and co-workers baked 120 g French bread rolls (62.5% water) and measured
// the crust. Thickness in mm at 15, 20, 25 and 30 minutes, natural convection.
const MEASURED = { 180: [1.18, 2.12, 2.68, 3.21], 200: [1.55, 2.62, 3.39, 4.03], 220: [2.71, 3.73, 4.6, 5.18] };

export function crustChecks() {
  // Their dough: 39.7% water, rolls 4 cm across after proofing that grew to
  // 5 cm in the oven. Nothing here is fitted to the crust numbers.
  const parts = { water: 60, protein: 10.3, fat: 1, carb: 75.1, fiber: 2.7, ash: 2 };
  const dough = { comp: fractions(parts), freezingPoint: -4, kind: 'dough', lightness: 85, porosity: 0.5 };
  const out = [];
  for (const [temp, values] of Object.entries(MEASURED)) {
    values.forEach((measured, i) => {
      const minutes = 15 + 5 * i;
      const T = Number(temp);
      const mesh = longCylinder({ radius: 0.02, first: 0.0003, max: 0.0006 });
      const run = simulate({
        mesh, materials: [dough], startTemp: 30, snapshots: 4,
        program: [{ seconds: minutes * 60, side: { T, h: 8, radT: T, radF: 0.85, open: true, vaporPressure: 3000 } }],
        shape: ({ time }) => ({ sr: 1 + 0.25 * Math.min(time / 480, 1), sz: 1 }),
      });
      let depth = 0;
      for (let j = mesh.cells.length - 1; j >= 0; j--) {
        depth += (mesh.cells[j].r1 - mesh.cells[j].r0) * run.shape.sr * run.dried[j];
        if (run.dried[j] < 0.5) break;
      }
      out.push({ temp: T, minutes, measured, engine: depth * 1000 });
    });
  }
  return out;
}

// Beef patties on a hot pan, against two published studies. The ground beef in
// this app was set from USDA composition figures, not from either study.

const BEEF_AIR = { T: 60, h: 8, open: true, radT: 40 };

/** Patties cooked until the middle reaches `done`, turned every `turn` seconds. */
function patty({ materials, radius, thickness, start, pan, turn, done }) {
  const run = (seconds, snapshots) => simulate({
    mesh: axisymmetric({ radius, length: thickness, first: 0.0008, firstR: 0.001, maxZ: thickness / 12 }),
    materials, startTemp: start, snapshots,
    program: Array.from({ length: Math.ceil(seconds / turn) }, (_, i) => ({
      seconds: Math.min(turn, seconds - i * turn), top: BEEF_AIR, side: BEEF_AIR, bottom: { pan: true, h: 500 },
      pan: { key: 'study', metal: 'cast-iron', preheat: pan, burner: 1800, hold: true }, flipAt: i ? [0] : [],
    })),
  });
  const first = run(960, 240);
  const seconds = first.snaps.find((s) => s.temps[first.mesh.centre] >= done)?.t ?? 960;
  const cooked = run(seconds, 4);
  return { seconds, narrower: (1 - cooked.shape.sr) * 100, lost: cooked.weightLost * 100, fatLost: (cooked.fatOut / cooked.ledger.massStart) * 100 };
}

// Study A: 10.1 cm across, 1.6 cm thick, from 2.2 C, griddle 176.7 C, turned
// every 2 minutes, to 73.9 C. It reports 468 to 612 s, 14 to 22% narrower and
// about 42% lighter.
export const burgerCheck = () => patty({
  materials: foodById('burger').materials, radius: 0.0505, thickness: 0.016, start: 2.2, pan: 176.7, turn: 120, done: 73.9,
});

// Study B (Hernandez-Alhambra and others, 2026): 10 cm, 2 cm thick, 180 g, from
// 20 C, pan set to 215 C, three turns, to about 71 C. It gives weight and fat
// lost at three fat levels. It does not give protein, so that is our figure.
const STUDY_B = [
  { fat: 3.3, protein: 22, lost: 20.7, fatLost: 2.3 },
  { fat: 13.8, protein: 19, lost: 22.8, fatLost: 4.2 },
  { fat: 23.7, protein: 17, lost: 28.0, fatLost: 8.5 },
];

export function fatLevelChecks() {
  const [beef] = foodById('burger').materials;
  return STUDY_B.map((x) => {
    const comp = fractions({ water: 100 - x.fat - x.protein - 0.9, protein: x.protein, fat: x.fat, ash: 0.9 });
    const got = patty({ materials: [{ ...beef, comp }], radius: 0.05, thickness: 0.02, start: 20, pan: 215, turn: 170, done: 71 });
    return { fat: x.fat, study: x, engine: got };
  });
}

/** Minutes in an oven until the middle reaches `target` F. */
function oven(food, mesh, temp, start, target) {
  const seconds = 200 * 60;
  const shape = mesh.length < 0.04 ? 'disc' : 'cylinder';
  const run = simulate({
    mesh, materials: foodById(food).materials, startTemp: start, snapshots: 600,
    program: [segmentFor('oven', { temp }, { shape }, seconds)],
    until: (temps) => temps[mesh.centre] >= fToC(target),
  });
  const hit = run.snaps.find((s) => s.temps[mesh.centre] >= fToC(target));
  return hit ? hit.t / 60 : seconds / 60;
}

const roastShape = (kg, across) => {
  const length = kg / 1060 / ((Math.PI / 4) * across ** 2);
  return axisymmetric({ radius: across / 2, length, first: 0.001, maxZ: length / 12 });
};

// The FoodSafety.gov roasting chart. It gives weights but not shapes, so the
// widths here are our assumption.
export function roastChecks() {
  const breast = axisymmetric({ radius: Math.sqrt(0.113 / 1060 / 0.02 / Math.PI), length: 0.02, first: 0.0006, maxZ: 0.02 / 12 });
  return [
    { name: 'Chicken breast, 4 oz, 350 °F', chart: [20, 30], engine: oven('chicken', breast, 350, 4, 165) },
    { name: 'Round roast, 3 lb, 325 °F', chart: [90, 105], engine: oven('steak', roastShape(1.36, 0.11), 325, 4, 145) },
    { name: 'Pork loin, 3 lb, 350 °F', chart: [60, 60], engine: oven('shoulder', roastShape(1.36, 0.09), 350, 4, 145) },
  ];
}

// USDA's rule: cooking from frozen takes about 50% longer.
export function frozenChecks() {
  const disc = (area, thick) => () => axisymmetric({ radius: Math.sqrt(area / Math.PI), length: thick, first: 0.0006, firstR: 0.001, maxZ: thick / 12 });
  return [
    ['Beef steak, 1 in, 325 °F', 'steak', disc(0.015, 0.0254), 325, 145],
    ['Chicken breast, 1¼ in, 350 °F', 'chicken', disc(0.012, 0.03175), 350, 165],
    ['Salmon, 1 in, 325 °F', 'salmon', disc(0.012, 0.0254), 325, 145],
  ].map(([name, food, mesh, temp, target]) => {
    const thawed = oven(food, mesh(), temp, 4, target);
    const frozen = oven(food, mesh(), temp, -18, target);
    return { name, thawed, frozen, ratio: frozen / thawed };
  });
}

export const boilingChecks = () => [[5000, 203], [7500, 198]].map(([feet, published]) => ({
  feet, published, engine: cToF(boilingPointAt(airPressure(feet * 0.3048))),
}));
