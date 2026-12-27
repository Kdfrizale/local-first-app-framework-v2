// A crease pattern: the sheet and the lines drawn on it. Lines are kept split at
// every crossing, so each piece can be flipped, erased or given its own angle.
//
//   crease = { a: [x, y], b: [x, y], t: 'M' | 'V' | 'G', deg: 0..180, turn?, lock? }
//   turn 2, 3 … folds only after the turns before it, as real paper often must.
//   M mountain (paper folds away from you), V valley (toward you), G guide line
//   (helps you construct, never folds).

import { EPS, add, mul, sub, dot, cross, dist, lerp, mid, project, lineCross, clipLine, onBoundary, insideConvex } from './geom.js';

const hex = Array.from({ length: 6 }, (_, i) => {
  const a = (Math.PI / 3) * i;
  return [0.5 + 0.5 * Math.cos(a), 0.5 + 0.5 * Math.sin(a)];
});

export const PAPERS = {
  square: { name: 'Square', outline: [[0, 0], [1, 0], [1, 1], [0, 1]] },
  strip: { name: 'Strip 2:1', outline: [[0, 0.25], [1, 0.25], [1, 0.75], [0, 0.75]] },
  letter: { name: 'A4 sheet', outline: [[0, 0.1464466], [1, 0.1464466], [1, 0.8535534], [0, 0.8535534]] },
  hexagon: { name: 'Hexagon', outline: hex },
};

export const outlineOf = (paper) => (PAPERS[paper] ?? PAPERS.square).outline;

const samePoint = (p, q) => Math.abs(p[0] - q[0]) < 2e-6 && Math.abs(p[1] - q[1]) < 2e-6;
const round = (v) => Math.round(v * 1e9) / 1e9;
const tidy = (p) => [round(p[0]), round(p[1])];

/**
 * Split every line at every crossing, drop repeats and lines on the paper's edge,
 * and join pieces that are one straight line with nothing meeting in between.
 * Where two lines overlap, the one later in the list wins.
 */
export function normalize(creases, outline) {
  const clipped = [];
  for (const c of creases) {
    if (dist(c.a, c.b) < 1e-4) continue;
    const line = clipLine(c.a, c.b, outline);
    if (!line) continue;
    const len = dist(c.a, c.b);
    const t0 = Math.max(0, project(line[0], c.a, c.b).t);
    const t1 = Math.min(1, project(line[1], c.a, c.b).t);
    if ((t1 - t0) * len < 1e-4) continue;
    const a = lerp(c.a, c.b, t0);
    const b = lerp(c.a, c.b, t1);
    const m = mid(a, b);
    if (onBoundary(m, outline) && onBoundary(a, outline) && onBoundary(b, outline)) continue;
    clipped.push({ ...c, a, b });
  }

  // Cut points along each line: its ends, crossings, and other lines' ends on it.
  const cuts = clipped.map(() => [0, 1]);
  for (let i = 0; i < clipped.length; i++) {
    for (let j = 0; j < clipped.length; j++) {
      if (i === j) continue;
      const p = clipped[i];
      const q = clipped[j];
      for (const end of [q.a, q.b]) {
        const pr = project(end, p.a, p.b);
        if (pr.off < 2e-6 && pr.t > 1e-6 && pr.t < 1 - 1e-6) cuts[i].push(pr.t);
      }
      const x = lineCross(p.a, p.b, q.a, q.b);
      if (!x) continue;
      const t = project(x, p.a, p.b).t;
      const u = project(x, q.a, q.b).t;
      if (t > 1e-6 && t < 1 - 1e-6 && u > -1e-6 && u < 1 + 1e-6) cuts[i].push(t);
    }
  }

  // One shared object per point, so ends that meet are exactly equal.
  const points = [];
  const point = (p) => {
    let hit = points.find((q) => samePoint(p, q));
    if (!hit) points.push((hit = tidy(p)));
    return hit;
  };
  const pieces = new Map();
  clipped.forEach((c, i) => {
    const ts = cuts[i].sort((x, y) => x - y);
    let prev = point(c.a);
    for (let k = 1; k < ts.length; k++) {
      const next = point(lerp(c.a, c.b, ts[k]));
      if (next === prev) continue;
      const ia = points.indexOf(prev);
      const ib = points.indexOf(next);
      const key = ia < ib ? `${ia}-${ib}` : `${ib}-${ia}`;
      const old = pieces.get(key);
      // A guide drawn over a crease must not erase it, and nothing changes a fixed one.
      if (!old || (!old.lock && (c.t !== 'G' || old.t === 'G'))) pieces.set(key, { a: prev, b: next, t: c.t, deg: c.deg ?? 180, ...(c.turn > 1 ? { turn: c.turn } : {}), ...(c.path ? { path: c.path } : {}), ...(c.lock ? { lock: true } : {}) });
      prev = next;
    }
  });
  return join([...pieces.values()]);
}

/** Merge two collinear pieces of the same kind that meet where nothing else does. */
function join(list) {
  for (let changed = true; changed;) {
    changed = false;
    const at = new Map();
    for (const c of list) {
      for (const p of [c.a, c.b]) {
        if (!at.has(p)) at.set(p, []);
        at.get(p).push(c);
      }
    }
    for (const [p, around] of at) {
      if (around.length !== 2) continue;
      const [c, d] = around;
      if (c.t !== d.t || c.deg !== d.deg || (c.turn ?? 1) !== (d.turn ?? 1) || String(c.path) !== String(d.path) || !!c.lock !== !!d.lock) continue;
      const q = c.a === p ? c.b : c.a;
      const r = d.a === p ? d.b : d.a;
      const u = sub(q, p);
      const v = sub(r, p);
      if (Math.abs(cross(u, v)) > 1e-7 || dot(u, v) > 0) continue;
      list = list.filter((x) => x !== c && x !== d);
      list.push({ ...c, a: q, b: r });
      changed = true;
      break;
    }
  }
  return list;
}

/** Every point worth snapping to, best first. */
export function snapPoints(creases, outline, grid) {
  const out = [];
  for (const p of outline) out.push({ p, rank: 0 });
  for (const c of creases) out.push({ p: c.a, rank: 0 }, { p: c.b, rank: 0 }, { p: mid(c.a, c.b), rank: 1 });
  outline.forEach((a, i) => out.push({ p: mid(a, outline[(i + 1) % outline.length]), rank: 1 }));
  if (grid > 0) {
    for (let i = 0; i <= grid; i++) {
      for (let j = 0; j <= grid; j++) {
        const p = [i / grid, j / grid];
        if (insideConvex(p, outline)) out.push({ p, rank: 2 });
      }
    }
  }
  return out;
}

/** The point the pen should jump to near `p`, or a point on a nearby line, or p. */
export function snap(p, creases, outline, grid, radius) {
  let best = null;
  for (const s of snapPoints(creases, outline, grid)) {
    const d = dist(p, s.p);
    if (d > radius) continue;
    const score = d + s.rank * radius * 0.25;
    if (!best || score < best.score) best = { p: s.p, score, kind: s.rank === 2 ? 'grid' : s.rank ? 'middle' : 'point' };
  }
  if (best) return best;
  const lines = [...creases.map((c) => [c.a, c.b]), ...outline.map((a, i) => [a, outline[(i + 1) % outline.length]])];
  for (const [a, b] of lines) {
    const pr = project(p, a, b);
    if (pr.t < 0 || pr.t > 1 || pr.off > radius * 0.6) continue;
    if (!best || pr.off < best.score) best = { p: pr.point, score: pr.off, kind: 'line' };
  }
  return best ?? { p, kind: 'free' };
}

// Mirrors. Each is a list of maps a drawn line is copied through.
const flipX = (p) => [1 - p[0], p[1]];
const flipY = (p) => [p[0], 1 - p[1]];
const diag = (p) => [p[1], p[0]];
const quarter = (p) => [1 - p[1], p[0]];
const both = (f, g) => (p) => f(g(p));
const same = (p) => p;

export const MIRRORS = {
  none: { name: 'No mirror', maps: [same] },
  lr: { name: 'Left and right', maps: [same, flipX] },
  tb: { name: 'Top and bottom', maps: [same, flipY] },
  quad: { name: 'Four ways', maps: [same, flipX, flipY, both(flipX, flipY)] },
  turn: { name: 'Turn four times', maps: [same, quarter, both(quarter, quarter), both(quarter, both(quarter, quarter))] },
  eight: { name: 'Eight ways', maps: [same, flipX, flipY, both(flipX, flipY), diag, both(diag, flipX), both(diag, flipY), both(diag, both(flipX, flipY))] },
};

export const mirrored = (line, mirror) => (MIRRORS[mirror] ?? MIRRORS.none).maps.map((f) => ({ ...line, a: f(line.a), b: f(line.b) }));

// ---- Constructions: the folds you can make on real paper without a ruler -----
// (Huzita-Hatori axioms 1 to 4.)

/** Axiom 1: the crease through two points, edge to edge. */
export const throughPoints = (p, q, outline) => clipLine(p, q, outline);

/** Axiom 2: the fold that puts point p onto point q (their perpendicular bisector). */
export function pointOntoPoint(p, q, outline) {
  if (dist(p, q) < EPS) return null;
  const m = mid(p, q);
  const d = sub(q, p);
  return clipLine(m, add(m, [-d[1], d[0]]), outline);
}

/** Axiom 3: the folds that put line l1 onto line l2 (angle bisectors). */
export function lineOntoLine(l1, l2, outline) {
  const u = sub(l1[1], l1[0]);
  const v = sub(l2[1], l2[0]);
  const nu = mul(u, 1 / Math.hypot(...u));
  let nv = mul(v, 1 / Math.hypot(...v));
  const x = lineCross(l1[0], l1[1], l2[0], l2[1]);
  if (!x) {
    // Parallel: the line halfway between them.
    const foot = project(l1[0], l2[0], l2[1]).point;
    if (dist(foot, l1[0]) < EPS) return [];
    const m = mid(l1[0], foot);
    const line = clipLine(m, add(m, nu), outline);
    return line ? [line] : [];
  }
  return [add(nu, nv), sub(nu, nv)]
    .filter((d) => Math.hypot(...d) > 1e-6)
    .map((d) => clipLine(x, add(x, d), outline))
    .filter(Boolean);
}

/** Axiom 4: the crease through p at right angles to a line. */
export function perpendicular(p, line, outline) {
  const d = sub(line[1], line[0]);
  return clipLine(p, add(p, [-d[1], d[0]]), outline);
}

export const creaseLength = (creases) => creases.reduce((s, c) => s + (c.t === 'G' ? 0 : dist(c.a, c.b)), 0);
/** How many folding pieces there are, not counting cuts made by guide lines. */
export const creaseCount = (creases, outline) => {
  const folds = creases.filter((c) => c.t !== 'G');
  return outline && folds.length < creases.length ? normalize(folds, outline).length : folds.length;
};
