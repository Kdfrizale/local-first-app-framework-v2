// Levels where the player predicts or finds a rule, instead of only drawing.
// Everything here is worked out by the same exact geometry as the bench.

import { vertices, why } from './analyze.js';
import { normalize, outlineOf } from './pattern.js';
import { buildMesh } from './mesh.js';
import { createSolver } from './solver.js';
import { measure } from './measure.js';

const SQUARE = outlineOf('square');
const DEG = Math.PI / 180;

/** The mirror image of p in the line through a and b: where a flat fold puts it. */
export function reflect(p, a, b) {
  const ux = b[0] - a[0], uy = b[1] - a[1];
  const k = ((p[0] - a[0]) * ux + (p[1] - a[1]) * uy) / (ux * ux + uy * uy);
  return [2 * (a[0] + k * ux) - p[0], 2 * (a[1] + k * uy) - p[1]];
}

const side = (p, a, b) => Math.sign((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]));

/** The part of a polygon on one side (+1 or -1) of the line through a and b. */
export function half(poly, a, b, want) {
  const d = (p) => ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])) * want;
  const out = [];
  poly.forEach((p, i) => {
    const q = poly[(i + 1) % poly.length];
    const dp = d(p), dq = d(q);
    if (dp >= -1e-12) out.push(p);
    if ((dp > 1e-12 && dq < -1e-12) || (dp < -1e-12 && dq > 1e-12)) {
      const s = dp / (dp - dq);
      out.push([p[0] + (q[0] - p[0]) * s, p[1] + (q[1] - p[1]) * s]);
    }
  });
  return out;
}

/** One crease and the corner that rides on it: tap where the corner will land. */
export const CALLS = [
  { a: [0.5, 0], b: [0.5, 1], corner: [0, 0] },
  { a: [0, 0], b: [1, 1], corner: [1, 0] },
  { a: [0, 0.5], b: [0.5, 0], corner: [0, 0] },
  { a: [0, 0], b: [1, 0.5], corner: [1, 0] },
  { a: [0, 0.3], b: [1, 0.3], corner: [0, 0] },
  { a: [0, 0.7], b: [0.7, 0], corner: [0, 0] },
  { a: [1, 0.4], b: [0.4, 1], corner: [1, 1] },
  { a: [0, 0.25], b: [1, 0.75], corner: [0, 0] },
  { a: [0.25, 0], b: [0.75, 1], corner: [0, 0] },
].map((r) => ({ ...r, lands: reflect(r.corner, r.a, r.b), moving: side(r.corner, r.a, r.b) }));

/** How close (in sheet widths) a tap must be. */
export const CLOSE = 0.08;

// ---- creases round one point ------------------------------------------------

/** Where a ray from the middle of the sheet meets its edge. Degrees, clockwise from the right. */
export function edgePoint(deg) {
  const c = Math.cos(deg * DEG), s = Math.sin(deg * DEG);
  const k = 0.5 / Math.max(Math.abs(c), Math.abs(s));
  const tidy = (v) => Math.round(v * 1e9) / 1e9;
  return [tidy(0.5 + c * k), tidy(0.5 + s * k)];
}

export const rays = (dirs, types) => dirs.map((d, i) => ({ a: [0.5, 0.5], b: edgePoint(d), t: types[i] ?? 'V', deg: 180 }));

/** The exact flat-folding verdict at the middle point. */
export function atMiddle(dirs, types) {
  const creases = normalize(rays(dirs, types), SQUARE);
  const v = vertices(creases, SQUARE).find((p) => Math.hypot(p.p[0] - 0.5, p.p[1] - 0.5) < 1e-6);
  return { ok: !!v?.ok, M: v?.M ?? 0, V: v?.V ?? 0, why: v ? why(v) : '' };
}

/** The same creases folded for real in 3D, on a coarse mesh so that it is quick. */
const folded = new Map();
export function foldPoint(dirs, types) {
  const key = `${dirs.join()} ${types.join('')}`;
  if (!folded.has(key)) {
    const outline = outlineOf('square');
    const mesh = buildMesh(normalize(rays(dirs, types), outline), outline, { spacing: 1 });
    const solver = createSolver(mesh);
    solver.settle(1);
    folded.set(key, { mesh, X: solver.X, miss: measure(solver).miss });
  }
  return folded.get(key);
}

/** The angles between neighbouring creases, going round from the first. */
export function sectors(dirs) {
  const d = [...dirs].sort((a, b) => a - b);
  return d.map((v, i) => (i + 1 < d.length ? d[i + 1] - v : d[0] + 360 - v));
}

/** Every other angle added up: Kawasaki asks for 180 each. */
export const alternate = (dirs) => sectors(dirs).reduce((sum, s, i) => (sum[i % 2] += s, sum), [0, 0]);

/** A legal choice of mountains and valleys for these directions, or null. */
export function assign(dirs) {
  for (let bits = 0; bits < 1 << dirs.length; bits++) {
    const types = dirs.map((_, i) => (bits & (1 << i) ? 'M' : 'V'));
    if (atMiddle(dirs, types).ok) return types;
  }
  return null;
}

/** Three creases are given; aim the fourth. The first round shows the sums. */
export const AIMS = [
  { dirs: [0, 70, 160], answer: 270, shows: true },
  { dirs: [0, 110, 150], answer: 220, shows: false },
  { dirs: [0, 45, 180], answer: 315, shows: false },
];

export const SIX = [0, 60, 120, 180, 240, 300];
/** One corner much smaller than its neighbours. */
export const TIGHT = [0, 100, 140, 220];

/** Will it fold? Each is a real case of one rule kept or broken. */
export const WILLS = [
  { dirs: [0, 90, 180, 270], types: 'VVVM' },
  { dirs: [0, 90, 180, 270], types: 'VVMM' },
  { dirs: [0, 100, 140, 220], types: 'VVVM' },
  { dirs: [0, 60, 120, 180, 240, 300], types: 'MVMVMM' },
  { dirs: [0, 90, 200, 270], types: 'VVVM' },
  { dirs: [0, 100, 140, 220], types: 'VVMV' },
  { dirs: [0, 90, 180, 270], types: 'VVVV' },
  { dirs: [30, 150, 210, 330], types: 'MVVV' },
  { dirs: [0, 60, 120, 180, 240, 300], types: 'MMMVVV' },
].map((r) => ({ ...r, types: [...r.types] }));

export const LESSONS = [
  {
    id: 'call', kind: 'call', group: 'Learn', title: 'Call the corner', need: 3,
    why: 'The dashed line is a crease. The part with the red dot folds over it, flat.',
    goal: 'Tap where the dot will land, before the paper moves.',
    lesson: 'A flat fold is a mirror: the corner lands as far behind the crease as it started in front, straight across it.',
    real: 'Mark one corner of a square, fold anywhere and look where the mark went. The crease cuts the line between the two places in half, at a right angle.',
  },
  {
    id: 'flip', kind: 'flip', group: 'Learn', title: 'Which ones fold?', need: 3, dirs: SIX, both: true,
    why: 'Every crease is a valley (blue dashes, folds toward you) or a mountain (red, folds away).',
    goal: 'Tap a crease to swap it. Find three mixes that fold flat: some with more mountains, some with more valleys.',
    ask: 'What did every mix that folded have in common?',
    quiz: [{ id: 'same', label: 'Equal numbers', right: false }, { id: 'two', label: 'Two apart', right: true }, { id: 'one', label: 'All one kind', right: false }],
    done: 'Two apart, every time.',
    lesson: 'Maekawa’s theorem: where a flat fold’s creases meet, mountains and valleys differ by exactly two.',
    real: 'Unfold any flat model and pick a point inside the paper. Count its mountains and valleys.',
  },
  {
    id: 'aim', kind: 'aim', group: 'Learn', title: 'Aim the last crease', need: AIMS.length,
    why: 'Counting mountains is not enough: the angles between the creases matter too.',
    goal: 'Drag from the middle dot to aim a fourth crease, so that the point folds flat.',
    lesson: 'Kawasaki’s theorem: going round the point, every other angle adds up to 180°. That is half a turn there and half a turn back.',
    real: 'Draw any three lines from one point. Use a protractor to work out the fourth, crease all four, and it will lie flat.',
  },
  {
    id: 'tight', kind: 'flip', group: 'Learn', title: 'The smallest corner', need: 3, dirs: TIGHT, angles: true,
    why: 'These four creases have one very small corner (40°). Watch what its two creases do.',
    goal: 'Tap creases to swap them. Find three mixes that fold flat.',
    ask: 'In every mix that folded, the two creases beside the 40° corner were…',
    quiz: [{ id: 'mm', label: 'Both mountains', right: false }, { id: 'mixed', label: 'One of each', right: true }, { id: 'vv', label: 'Both valleys', right: false }],
    done: 'One of each, every time.',
    lesson: 'Big-Little-Big: the two creases round a smallest corner must go opposite ways, or the big corners on both sides would have to pass through each other.',
  },
  {
    id: 'will', kind: 'will', group: 'Learn', title: 'Will it fold?', need: 4,
    why: 'Use all you found: the count, the angles, and the smallest corner.',
    goal: 'Press Folds or Jams before the paper moves. Get four right in a row.',
    lesson: 'Count first (two apart), then add every other angle (180°), then look at the smallest angle: its two creases must differ.',
  },
];
