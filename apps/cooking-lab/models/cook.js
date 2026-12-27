// A cooking plan for one food: run it through the engine and read the result
// the way a cook would.

import { simulate } from '../engine/sim.js';
import { axisymmetric, sphere } from '../engine/mesh.js';
import { cToF, fToC } from '../engine/props.js';
import { interp, starchSet, MEAT_LOSS } from '../engine/chem.js';
import { foodById, pieceVolume } from '../data/foods.js';
import { segmentFor, methodById, defaults } from '../data/methods.js';

// A plan is { food, size (m), start (C), altitude (m),
//   steps: [{ method, minutes, settings }],
//   changes: [{ step, at (seconds into that step), key, value }] }
// A change holds from its moment to the end of its step: that is how turning
// the oven down or flipping halfway through works. key is one of the method's
// controls, 'method' (switch method) or 'flip' (turn it over now).

/** The changes that fall inside a step, in order. */
export const changesIn = (plan, index) => (plan.changes ?? [])
  .filter((c) => c.step === index && c.at < plan.steps[index].minutes * 60)
  .sort((a, b) => a.at - b.at);

/** Method and settings in force `at` seconds into a step. */
export function settingsAt(plan, index, at) {
  let method = plan.steps[index].method;
  let settings = { ...defaults(methodById(method)), ...plan.steps[index].settings };
  for (const c of changesIn(plan, index)) {
    if (c.at > at + 1e-6 || c.key === 'flip-now') continue;
    if (c.key === 'method') {
      method = c.value;
      settings = defaults(methodById(method));
    } else settings = { ...settings, [c.key]: c.value };
  }
  return { method, settings };
}

/** The engine's segments for a plan: one for each stretch with fixed controls. */
export function program(plan, context) {
  const out = [];
  plan.steps.forEach((step, index) => {
    const seconds = step.minutes * 60;
    if (!(seconds > 0)) return;
    const changes = changesIn(plan, index);
    const cuts = [...new Set([0, ...changes.filter((c) => c.key !== 'flip-now').map((c) => c.at), seconds])].sort((a, b) => a - b);
    const flipTimes = changes.filter((c) => c.key === 'flip-now').map((c) => c.at);
    if (settingsAt(plan, index, seconds / 2).settings.flip === 'once') flipTimes.push(seconds / 2);
    for (let i = 0; i + 1 < cuts.length; i++) {
      const [from, to] = [cuts[i], cuts[i + 1]];
      const { method, settings } = settingsAt(plan, index, from);
      const segment = segmentFor(method, settings, context, to - from);
      segment.flipAt = flipTimes.filter((t) => t >= from && t < to).map((t) => t - from);
      segment.step = index;
      segment.settings = settings;
      segment.from = from;
      out.push(segment);
    }
  });
  return out;
}

/** How a food sits and how it is cut into cells. */
export function meshFor(food, size) {
  const first = Math.min(Math.max(size / 40, 0.0006), 0.0012);
  if (food.geometry === 'sphere') return { shape: 'sphere', mesh: sphere({ radius: size / 2, first: food.firstCell ?? first }) };
  if (food.geometry === 'cylinder') return { shape: 'cylinder', mesh: axisymmetric({ radius: size / 2, length: food.length, first, maxZ: food.length / 10 }) };
  return { shape: 'disc', mesh: axisymmetric({ radius: Math.sqrt(food.area / Math.PI), length: size, first: Math.min(first, size / 8), firstR: 0.001, maxZ: size / 12 }) };
}

export function cook(plan, options = {}) {
  const food = foodById(plan.food);
  const size = plan.size ?? food.size;
  const { shape, mesh } = meshFor(food, size);
  const altitude = plan.altitude ?? 0;
  const pieceGrams = pieceVolume(food, size) * 1050 * 1000;
  const segments = program(plan, { altitude, shape, pieceGrams });
  const result = simulate({
    mesh,
    materials: food.materials,
    // Round foods with a yolk are cut by distance from the middle.
    materialAt: food.materialAt ? (cell) => food.materialAt(cell.r / (size / 2)) : undefined,
    startTemp: plan.start ?? 4,
    program: segments,
    altitude,
    pieceVolume: pieceVolume(food, size),
    browning: food.browning,
    snapshots: options.snapshots ?? 160,
  });
  result.food = food;
  result.plan = plan;
  result.stages = result.program;
  result.shapeName = shape;
  return result;
}

/** The cell halfway from the middle to the top (or to the outside of a ball). */
export function halfwayIndex(mesh) {
  if (mesh.kind === 'sphere') return Math.round((mesh.nr - 1) * 0.6);
  const z = mesh.length * 0.75;
  let j = 0;
  while (j < mesh.nz - 1 && mesh.cells[mesh.id(0, j)].z1 < z) j++;
  return mesh.id(0, j);
}

/** Depth of dried-out food measured in from the top middle, in metres. */
export function crustDepth(result) {
  const { mesh, dried } = result;
  const column = mesh.kind === 'sphere' ? [...mesh.cells.keys()].reverse() : Array.from({ length: mesh.nz }, (_, j) => mesh.id(0, mesh.nz - 1 - j));
  let depth = 0;
  for (const i of column) {
    const c = mesh.cells[i];
    const width = mesh.kind === 'sphere' ? (c.r1 - c.r0) * result.shape.sr : (c.z1 - c.z0) * result.shape.sz;
    depth += width * dried[i];
    if (dried[i] < 0.9) break;
  }
  return depth;
}

// Kitchen names for meat doneness by the hottest each spot has been. These are
// cooks' conventions, not a safety standard.
export const DONENESS = {
  meat: [
    { to: 49, name: 'Raw', color: '#8e1f2f' },
    { to: 54.5, name: 'Rare', color: '#c4364a' },
    { to: 60, name: 'Medium-rare', color: '#df6674' },
    { to: 65.5, name: 'Medium', color: '#d99591' },
    { to: 71, name: 'Medium-well', color: '#bd9c8c' },
    { to: 999, name: 'Well done', color: '#96816f' },
  ],
  poultry: [
    { to: 55, name: 'Raw', color: '#e8a9a0' },
    { to: 63, name: 'Turning opaque', color: '#ecc9bd' },
    { to: 74, name: 'Opaque and juicy', color: '#f3e3cf' },
    { to: 999, name: 'Firm and drier', color: '#e9dcc0' },
  ],
  fish: [
    { to: 43, name: 'Raw', color: '#e8603c' },
    { to: 52, name: 'Silky', color: '#ef8260' },
    { to: 62, name: 'Flaky', color: '#f4a583' },
    { to: 999, name: 'Dry and chalky', color: '#e9b99c' },
  ],
  white: [
    { to: 60, name: 'Runny, clear', color: '#d9e4e4' },
    { to: 68, name: 'Milky, wobbly', color: '#e9eceb' },
    { to: 82, name: 'Set and tender', color: '#f8f7f1' },
    { to: 999, name: 'Firm, then rubbery', color: '#f1ecdc' },
  ],
  starch: [
    { to: 55, name: 'Raw and hard', color: '#e9dfb0' },
    { to: 72, name: 'Starch swelling', color: '#f1e3a6' },
    { to: 999, name: 'Starch cooked', color: '#f6e394' },
  ],
  yolk: [
    { to: 0.15, name: 'Runny', color: '#f5a400' },
    { to: 1, name: 'Thick and syrupy', color: '#f6b21b' },
    { to: 3, name: 'Jammy to set', color: '#f7c342' },
    { to: 999, name: 'Firm and crumbly', color: '#f4d675' },
  ],
};

const band = (list, value) => list.find((b) => value < b.to) ?? list.at(-1);

const hex = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
export const mix = (a, b, t) => {
  const x = hex(a);
  const y = hex(b);
  return `#${x.map((v, i) => Math.round(v + (y[i] - v) * Math.min(Math.max(t, 0), 1)).toString(16).padStart(2, '0')).join('')}`;
};

/** The crust color for a lightness L*, from pale gold to black. */
export function crustColor(share) {
  const stops = [['#f1d9a0', 0.08], ['#d9a24a', 0.25], ['#a8661f', 0.45], ['#6e3a12', 0.65], ['#2a170b', 0.85]];
  if (share <= stops[0][1]) return stops[0][0];
  for (let i = 1; i < stops.length; i++) {
    if (share <= stops[i][1]) return mix(stops[i - 1][0], stops[i][0], (share - stops[i - 1][1]) / (stops[i][1] - stops[i - 1][1]));
  }
  return stops.at(-1)[0];
}

/** How much a surface has browned, 0 to 1, from its starting and current L*. */
export const browned = (start, now) => Math.min(Math.max((start - now) / (start - 12), 0), 1);

export function crustWords(share) {
  if (share < 0.06) return 'None';
  if (share < 0.2) return 'Pale gold';
  if (share < 0.45) return 'Golden brown';
  if (share < 0.65) return 'Deep brown';
  if (share < 0.9) return 'Dark brown';
  return 'Burnt';
}

/** The color of one layer as it looks when cut, given its history so far. */
export function layerColor(result, i, peak, brownL, moisture) {
  const m = result.materials[result.materialIndex[i]];
  let color;
  if (DONENESS[m.kind] && m.kind !== 'yolk') color = band(DONENESS[m.kind], peak).color;
  else if (m.kind === 'yolk') color = band(DONENESS.yolk, result.cells.yolk[i]).color;
  else if (m.kind === 'potato') color = mix('#e8dfae', '#f7e28a', starchSet(peak));
  else if (m.kind === 'carrot') color = mix('#e8751a', '#ef8f2e', (peak - 60) / 35);
  else if (m.kind === 'broccoli') color = mix('#9a9440', '#4f9a3a', result.cells.green[i] ?? 1);
  else color = '#e8d8a8';
  const start = m.lightness ?? 70;
  const share = browned(start, brownL);
  if (share > 0.04) color = mix(color, crustColor(share), 0.35 + share * 2);
  else if (moisture != null && moisture < 0.1) color = mix(color, '#b9a67c', 0.45);
  return color;
}

/** Numbers and sentences about a finished cook. */
export function report(result) {
  const { mesh, cells, finalTemps, food } = result;
  const n = mesh.cells.length;
  const c = mesh.centre;
  let coldest = 0;
  for (let i = 1; i < n; i++) if (cells.peak[i] < cells.peak[coldest]) coldest = i;
  const total = mesh.volume.reduce((a, b) => a + b, 0);
  const share = (test) => {
    let v = 0;
    for (let i = 0; i < n; i++) if (test(i)) v += mesh.volume[i];
    return v / total;
  };
  const mean = (values) => values.reduce((s, v, i) => s + v * mesh.volume[i], 0) / total;
  const kind = food.materials.at(-1).kind;

  const peakCentre = Math.max(...result.snaps.map((s) => s.temps[c]));
  const start = food.materials.at(-1).lightness ?? 70;
  const L = cells.surfaceL;
  const crust = browned(start, Math.min(L.top, result.shapeName === 'disc' ? L.bottom : L.top));

  const out = {
    centreNow: finalTemps[c],
    centrePeak: peakCentre,
    coldestPeak: cells.peak[coldest],
    weightLost: result.weightLost,
    fatOut: result.fatOut,
    fatLost: result.fatLost,
    // How much narrower and thinner it ended up.
    narrower: 1 - result.shape.sr,
    thinner: 1 - result.shape.sz,
    crust,
    crustWords: crustWords(crust),
    crustDepth: crustDepth(result),
    bands: null,
    lines: [],
  };

  const names = DONENESS[kind];
  if (names && kind !== 'yolk' && kind !== 'white') {
    out.bands = names.map((b, j) => ({ ...b, share: share((i) => cells.peak[i] < b.to && cells.peak[i] >= (names[j - 1]?.to ?? -999)) })).filter((b) => b.share > 0.004);
    out.juiceLost = mean(Array.from(cells.peak, (t) => interp(MEAT_LOSS, t)));
    out.collagen = mean(cells.collagen);
    out.lines.push(['Middle, hottest it got', band(names, peakCentre).name]);
  }
  if (food.id === 'egg') {
    const white = Array.from(cells.peak).filter((_, i) => result.materialIndex[i] === 1);
    const yolkIndex = [...Array(n).keys()].filter((i) => result.materialIndex[i] === 0);
    const vol = yolkIndex.reduce((s, i) => s + mesh.volume[i], 0);
    const yolk = yolkIndex.reduce((s, i) => s + cells.yolk[i] * mesh.volume[i], 0) / vol;
    out.yolk = band(DONENESS.yolk, yolk).name;
    out.white = band(DONENESS.white, Math.min(...white)).name;
    out.lines.push(['White (its coolest part)', out.white], ['Yolk', out.yolk]);
  }
  if (['potato', 'carrot', 'broccoli'].includes(kind)) {
    out.softened = 1 - mean(cells.firm);
    out.coreSoftened = 1 - cells.firm[c];
    out.lines.push(['Softness at the middle', out.coreSoftened > 0.9 ? 'Fully tender' : out.coreSoftened > 0.6 ? 'Tender' : out.coreSoftened > 0.25 ? 'Crisp-tender' : 'Still firm']);
    if (kind === 'broccoli') out.lines.push(['Green color left', `${Math.round(mean(cells.green) * 100)}% (estimate)`]);
  }
  if (food.safe?.f) {
    const need = fToC(food.safe.f);
    out.safe = { ok: cells.peak[coldest] >= need - 0.05, need: food.safe.f, got: cToF(cells.peak[coldest]), rest: food.safe.rest, what: food.safe.what };
  }
  return out;
}

/** Seconds into the cook when a cell first reaches a temperature, or null. */
export function timeToReach(result, temp, index = result.mesh.centre) {
  const { snaps } = result;
  for (let i = 1; i < snaps.length; i++) {
    const a = snaps[i - 1];
    const b = snaps[i];
    if (b.temps[index] >= temp) return a.t + ((b.t - a.t) * (temp - a.temps[index])) / (b.temps[index] - a.temps[index] || 1);
  }
  return null;
}
