// Exact paper-folding mathematics for a pattern pressed completely flat:
// the vertex theorems (Kawasaki, Maekawa, Big-Little-Big) and where every bit
// of paper lands. Layer order is not worked out (deciding it in general is
// NP-hard), so "folds flat" means the geometry closes and every vertex passes.

import { onBoundary, dist, hull, minRect, polygonArea } from './geom.js';

const DEG = 180 / Math.PI;

/** Every point inside the sheet where creases meet or end, and what it obeys. */
export function vertices(creases, outline) {
  const at = new Map();
  for (const c of creases) {
    if (c.t === 'G') continue;
    for (const [p, q] of [[c.a, c.b], [c.b, c.a]]) {
      const k = `${p[0].toFixed(6)},${p[1].toFixed(6)}`;
      if (!at.has(k)) at.set(k, { p, rays: [] });
      // Screen y runs down; negate it so angles are counter-clockwise as seen.
      at.get(k).rays.push({ angle: Math.atan2(p[1] - q[1], q[0] - p[0]), t: c.t });
    }
  }
  const out = [];
  for (const { p, rays } of at.values()) {
    if (onBoundary(p, outline)) continue;
    rays.sort((a, b) => a.angle - b.angle);
    const n = rays.length;
    const sectors = rays.map((r, i) => {
      const next = rays[(i + 1) % n].angle;
      let s = next - r.angle;
      if (s <= 1e-9) s += 2 * Math.PI;
      return s * DEG;
    });
    const M = rays.filter((r) => r.t === 'M').length;
    const V = n - M;
    const even = n % 2 === 0;
    const sums = [0, 1].map((half) => sectors.reduce((s, a, i) => (i % 2 === half ? s + a : s), 0));
    const kawasaki = even && Math.abs(sums[0] - 180) < 0.05;
    const maekawa = Math.abs(M - V) === 2;
    const little = bigLittleBig(rays, sectors);
    const v = { p, degree: n, M, V, rays, sectors, sums, kawasaki, maekawa, little, ok: kawasaki && maekawa && !little };
    out.push(v);
  }
  return out;
}

/**
 * A run of k equal sectors smaller than both neighbours is bounded by k + 1
 * creases: as many mountains as valleys (k odd), or one apart (k even).
 * Returns null, or the indices of the sectors that break the rule.
 */
function bigLittleBig(rays, sectors) {
  const n = sectors.length;
  const same = (a, b) => Math.abs(a - b) < 0.05;
  if (sectors.every((s) => same(s, sectors[0]))) return null;
  for (let i = 0; i < n; i++) {
    if (same(sectors[(i + n - 1) % n], sectors[i]) || sectors[(i + n - 1) % n] < sectors[i]) continue;
    let k = 1;
    while (same(sectors[(i + k) % n], sectors[i])) k++;
    if (sectors[(i + k) % n] < sectors[i]) continue;
    let balance = 0;
    for (let j = 0; j <= k; j++) balance += rays[(i + j) % n].t === 'M' ? 1 : -1;
    if (Math.abs(balance) !== (k + 1) % 2) return Array.from({ length: k }, (_, j) => (i + j) % n);
  }
  return null;
}

/** A sentence about the first rule a vertex breaks. */
export function why(v) {
  if (v.ok) return 'This point can fold flat.';
  if (v.degree === 1) return 'A crease stops in the middle of the paper here. It cannot fold flat: carry it on to an edge or another crease.';
  if (v.degree % 2) return `${v.degree} creases meet here. Flat folding needs an even number.`;
  if (!v.kawasaki) return `Kawasaki: every other angle must add up to 180°. Here they add to ${v.sums[0].toFixed(0)}° and ${v.sums[1].toFixed(0)}°.`;
  if (!v.maekawa) return `Maekawa: mountains and valleys must differ by exactly 2. Here there ${v.M === 1 ? 'is 1 mountain' : `are ${v.M} mountains`} and ${v.V} ${v.V === 1 ? 'valley' : 'valleys'}.`;
  return 'Big-Little-Big: the creases on each side of the smallest angle cannot all go the same way. Flip one of them.';
}

// ---- Where the paper lands ----------------------------------------------------

/** 2D rigid motions [a, b, c, d, e, f]: (x, y) -> (ax + cy + e, bx + dy + f). */
const IDENTITY = [1, 0, 0, 1, 0, 0];
export const apply = (m, [x, y]) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
const compose = (m, n) => [
  m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5],
];
function reflection(a, b) {
  const len = dist(a, b);
  const ux = (b[0] - a[0]) / len, uy = (b[1] - a[1]) / len;
  const p = 2 * ux * ux - 1, q = 2 * ux * uy, r = 2 * uy * uy - 1;
  return [p, q, q, r, a[0] - p * a[0] - q * a[1], a[1] - q * a[0] - r * a[1]];
}

/**
 * Press every crease of the mesh flat: the base face (the biggest) stays put and
 * each neighbour is reflected over the crease between them.
 * Returns { closes, motion (per triangle), flipped (per triangle) }.
 */
export function flatFold(mesh) {
  const { nodes, tris, edges, faces } = mesh;
  const beside = tris.map(() => []);
  for (const e of edges) {
    if (e.tris.length !== 2) continue;
    const [s, t] = e.tris;
    beside[s].push([t, e]);
    beside[t].push([s, e]);
  }
  const area = (t) => Math.abs(polygonArea(tris[t].map((i) => nodes[i])));
  const faceArea = [];
  tris.forEach((_, t) => (faceArea[faces[t]] = (faceArea[faces[t]] ?? 0) + area(t)));
  const biggest = faceArea.indexOf(Math.max(...faceArea));
  const start = faces.indexOf(biggest);
  const motion = new Array(tris.length).fill(null);
  motion[start] = IDENTITY;
  const queue = [start];
  for (let head = 0; head < queue.length; head++) {
    const s = queue[head];
    for (const [t, e] of beside[s]) {
      if (motion[t]) continue;
      motion[t] = e.crease < 0 ? motion[s] : compose(motion[s], reflection(nodes[e.a], nodes[e.b]));
      queue.push(t);
    }
  }
  const closes = edges.every((e) => e.tris.length < 2 || [e.a, e.b].every((n) => dist(apply(motion[e.tris[0]], nodes[n]), apply(motion[e.tris[1]], nodes[n])) < 1e-5));
  const flipped = motion.map((m) => m[0] * m[3] - m[1] * m[2] < 0);
  return { closes, motion, flipped, faceArea };
}

/** The outline of the folded paper: area covered, layers, and its hull and box. */
export function footprint(mesh, fold, cells = 260) {
  const pts = [];
  const shapes = mesh.tris.map((tri, t) => tri.map((i) => apply(fold.motion[t], mesh.nodes[i])));
  for (const s of shapes) pts.push(...s);
  const minX = Math.min(...pts.map((p) => p[0])), maxX = Math.max(...pts.map((p) => p[0]));
  const minY = Math.min(...pts.map((p) => p[1])), maxY = Math.max(...pts.map((p) => p[1]));
  const size = Math.max(maxX - minX, maxY - minY) / cells;
  const nx = Math.ceil((maxX - minX) / size), ny = Math.ceil((maxY - minY) / size);
  const count = new Uint16Array(nx * ny);
  const stamp = new Int32Array(nx * ny).fill(-1);
  const layers = new Uint16Array(nx * ny);
  shapes.forEach((s, t) => {
    const turn = Math.sign(polygonArea(s));
    const x0 = Math.max(0, Math.floor((Math.min(s[0][0], s[1][0], s[2][0]) - minX) / size));
    const x1 = Math.min(nx - 1, Math.floor((Math.max(s[0][0], s[1][0], s[2][0]) - minX) / size));
    const y0 = Math.max(0, Math.floor((Math.min(s[0][1], s[1][1], s[2][1]) - minY) / size));
    const y1 = Math.min(ny - 1, Math.floor((Math.max(s[0][1], s[1][1], s[2][1]) - minY) / size));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const px = minX + (x + 0.5) * size, py = minY + (y + 0.5) * size;
        const inside = [0, 1, 2].every((k) => {
          const a = s[k], b = s[(k + 1) % 3];
          return turn * ((b[0] - a[0]) * (py - a[1]) - (b[1] - a[1]) * (px - a[0])) >= -1e-12;
        });
        if (!inside) continue;
        const c = y * nx + x;
        count[c] = 1;
        // A cell gets one layer per face that covers it.
        if (stamp[c] !== mesh.faces[t]) {
          stamp[c] = mesh.faces[t];
          layers[c]++;
        }
      }
    }
  });
  let filled = 0, deepest = 0;
  for (let i = 0; i < count.length; i++) {
    filled += count[i];
    deepest = Math.max(deepest, layers[i]);
  }
  const outline = hull(pts);
  return { area: filled * size * size, hull: outline, hullArea: Math.abs(polygonArea(outline)), rect: minRect(outline), layers: deepest, shapes };
}

/** How many corners a convex outline really has (nearly straight ones ignored). */
export function corners(outline, tolerance = 4) {
  const n = outline.length;
  let count = 0;
  for (let i = 0; i < n; i++) {
    const a = outline[(i + n - 1) % n], b = outline[i], c = outline[(i + 1) % n];
    const turn = Math.abs(Math.atan2((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]), (b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1])));
    if (turn * DEG > tolerance) count++;
  }
  return count;
}

/** The flat verdict for a whole pattern. */
export function flatVerdict(creases, outline, mesh) {
  const points = vertices(creases, outline);
  const bad = points.filter((v) => !v.ok);
  const fold = flatFold(mesh);
  return { points, bad, fold, flat: !bad.length && fold.closes };
}
