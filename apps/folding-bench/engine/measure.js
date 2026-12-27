// What the folded shape measures: its size, how much the paper had to stretch or
// bend, whether it passed through itself, and how stiff it is under a load.

import { createSolver } from './solver.js';
import { buildMesh } from './mesh.js';
import { minRect } from './geom.js';

/** Eigenvectors of a symmetric 3x3 matrix (Jacobi rotations), largest first. */
function axes(m) {
  const a = m.map((row) => [...row]);
  const v = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  for (let sweep = 0; sweep < 30; sweep++) {
    for (const [p, q] of [[0, 1], [0, 2], [1, 2]]) {
      if (Math.abs(a[p][q]) < 1e-14) continue;
      const phi = 0.5 * Math.atan2(2 * a[p][q], a[q][q] - a[p][p]);
      const c = Math.cos(phi), s = Math.sin(phi);
      for (const row of a) [row[p], row[q]] = [c * row[p] - s * row[q], s * row[p] + c * row[q]];
      for (let k = 0; k < 3; k++) [a[p][k], a[q][k]] = [c * a[p][k] - s * a[q][k], s * a[p][k] + c * a[q][k]];
      for (const row of v) [row[p], row[q]] = [c * row[p] - s * row[q], s * row[p] + c * row[q]];
    }
  }
  return [0, 1, 2].map((i) => ({ value: a[i][i], axis: [v[0][i], v[1][i], v[2][i]] })).sort((x, y) => y.value - x.value).map((x) => x.axis);
}

const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const point = (X, i) => [X[i * 3], X[i * 3 + 1], X[i * 3 + 2]];

/** How much paper each node carries. */
export function nodeAreas(mesh) {
  const out = new Float64Array(mesh.nodes.length);
  for (const [a, b, c] of mesh.tris) {
    const [A, B, C] = [a, b, c].map((i) => mesh.nodes[i]);
    const s = Math.abs((B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0])) / 6;
    out[a] += s;
    out[b] += s;
    out[c] += s;
  }
  return out;
}

/** The shape's own directions (longest spread first), and its length, width and thickness. */
export function frame(mesh, X) {
  const weight = nodeAreas(mesh);
  const centre = [0, 0, 0];
  let total = 0;
  weight.forEach((w, i) => {
    total += w;
    for (let k = 0; k < 3; k++) centre[k] += w * X[i * 3 + k];
  });
  for (let k = 0; k < 3; k++) centre[k] /= total;
  const cov = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  weight.forEach((w, i) => {
    const d = [0, 1, 2].map((k) => X[i * 3 + k] - centre[k]);
    for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) cov[r][c] += w * d[r] * d[c];
  });
  const dirs = axes(cov);
  // Length and width are the smallest rectangle round the shape as seen along
  // its thin direction; thickness is its extent along that direction.
  const flat = mesh.nodes.map((_, i) => [dot3(point(X, i), dirs[0]), dot3(point(X, i), dirs[1])]);
  const rect = minRect(flat);
  const heights = mesh.nodes.map((_, i) => dot3(point(X, i), dirs[2]));
  const size = [rect.long, rect.short, Math.max(...heights) - Math.min(...heights)];
  return { centre, axes: dirs, size };
}

export function strains(solver) {
  const { a, b, rest } = solver.bars();
  const X = solver.X;
  const out = new Float64Array(rest.length);
  for (let i = 0; i < rest.length; i++) {
    out[i] = (Math.hypot(X[b[i]] - X[a[i]], X[b[i] + 1] - X[a[i] + 1], X[b[i] + 2] - X[a[i] + 2]) - rest[i]) / rest[i];
  }
  return out;
}

/**
 * stretch: the worst change in an edge's length (share of its length)
 * bend: the worst bending inside a face, degrees (0 = every face stayed flat)
 * miss: how far the creases are from the angle asked for, degrees on average
 */
export function measure(solver) {
  const { mesh } = solver;
  const strain = strains(solver);
  let stretch = 0;
  mesh.edges.forEach((e, i) => {
    if (e.length > 0.02) stretch = Math.max(stretch, Math.abs(strain[i]));
  });
  const { theta, isCrease } = solver.hinges();
  let bend = 0, miss = 0, creases = 0;
  for (let i = 0; i < theta.length; i++) {
    if (isCrease[i]) {
      miss += Math.abs(theta[i] - solver.wanted(i));
      creases++;
    } else bend = Math.max(bend, Math.abs(theta[i]));
  }
  const { size } = frame(mesh, solver.X);
  return { size, stretch, bend: (bend * 180) / Math.PI, miss: creases ? ((miss / creases) * 180) / Math.PI : 0 };
}

/** Triangles that have passed through another (touching layers do not count). */
export function crossings(mesh, X, depth = 0.006) {
  const T = mesh.tris.length;
  const P = mesh.tris.map((t) => t.map((i) => point(X, i)));
  const lo = new Float64Array(T * 3), hi = new Float64Array(T * 3);
  const normal = P.map(([a, b, c], t) => {
    for (let k = 0; k < 3; k++) {
      lo[t * 3 + k] = Math.min(a[k], b[k], c[k]);
      hi[t * 3 + k] = Math.max(a[k], b[k], c[k]);
    }
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const len = Math.hypot(...n) || 1;
    return n.map((x) => x / len);
  });
  // Does an edge of triangle s pierce the inside of triangle t?
  const pierces = (s, t) => {
    const [a, b, c] = P[t];
    const n = normal[t];
    for (let e = 0; e < 3; e++) {
      const p = P[s][e], q = P[s][(e + 1) % 3];
      const dp = dot3(p, n) - dot3(a, n), dq = dot3(q, n) - dot3(a, n);
      if (dp * dq >= 0 || Math.abs(dp) < depth || Math.abs(dq) < depth) continue;
      const k = dp / (dp - dq);
      const x = [p[0] + k * (q[0] - p[0]), p[1] + k * (q[1] - p[1]), p[2] + k * (q[2] - p[2])];
      const inside = [[a, b], [b, c], [c, a]].every(([u, v]) => {
        const e1 = [v[0] - u[0], v[1] - u[1], v[2] - u[2]], w = [x[0] - u[0], x[1] - u[1], x[2] - u[2]];
        const cr = [e1[1] * w[2] - e1[2] * w[1], e1[2] * w[0] - e1[0] * w[2], e1[0] * w[1] - e1[1] * w[0]];
        return dot3(cr, n) / (Math.hypot(...e1) || 1) > depth / 2;
      });
      if (inside) return true;
    }
    return false;
  };
  const hit = new Set();
  const order = [...P.keys()].sort((a, b) => lo[a * 3] - lo[b * 3]);
  for (let i = 0; i < T; i++) {
    const s = order[i];
    for (let j = i + 1; j < T && lo[order[j] * 3] <= hi[s * 3]; j++) {
      const t = order[j];
      if (lo[t * 3 + 1] > hi[s * 3 + 1] || lo[s * 3 + 1] > hi[t * 3 + 1] || lo[t * 3 + 2] > hi[s * 3 + 2] || lo[s * 3 + 2] > hi[t * 3 + 2]) continue;
      if (mesh.tris[s].some((n) => mesh.tris[t].includes(n))) continue;
      if (pierces(s, t) || pierces(t, s)) {
        hit.add(s);
        hit.add(t);
      }
    }
  }
  return hit;
}

// ---- The load test: a small-deflection (linear) stiffness calculation --------
// Folding only needs paper that keeps its shape, but strength needs the real
// ratio: a sheet bends far more easily than it stretches. These are roughly thin
// card on a 20 cm sheet, with creases softer than the paper around them.
export const LOAD = { stretch: 1, face: 1.5e-5, crease: 1.5e-4 };

/** Order nodes so the matrix's non-zeros sit near its diagonal (reverse Cuthill-McKee). */
function order(mesh, groups) {
  const near = mesh.nodes.map(() => new Set());
  for (const g of groups) for (const a of g) for (const b of g) if (a !== b) near[a].add(b);
  const seen = new Uint8Array(mesh.nodes.length);
  const out = [];
  const byDegree = [...near.keys()].sort((a, b) => near[a].size - near[b].size);
  for (const start of byDegree) {
    if (seen[start]) continue;
    seen[start] = 1;
    const queue = [start];
    for (let head = 0; head < queue.length; head++) {
      const n = queue[head];
      out.push(n);
      for (const m of [...near[n]].sort((a, b) => near[a].size - near[b].size)) {
        if (!seen[m]) {
          seen[m] = 1;
          queue.push(m);
        }
      }
    }
  }
  return out.reverse();
}

/** Solve K u = f for a symmetric positive K stored as a band below the diagonal. */
function bandSolve(K, size, band, f) {
  const w = band + 1;
  for (let i = 0; i < size; i++) {
    const first = Math.max(0, i - band);
    for (let j = first; j <= i; j++) {
      let sum = K[i * w + i - j];
      for (let k = Math.max(first, j - band); k < j; k++) sum -= K[i * w + i - k] * K[j * w + j - k];
      if (i === j) K[i * w] = Math.sqrt(Math.max(sum, 1e-14));
      else K[i * w + i - j] = sum / K[j * w];
    }
  }
  const u = f.slice();
  for (let i = 0; i < size; i++) {
    for (let k = Math.max(0, i - band); k < i; k++) u[i] -= K[i * w + i - k] * u[k];
    u[i] /= K[i * w];
  }
  for (let i = size - 1; i >= 0; i--) {
    for (let k = i + 1; k <= Math.min(size - 1, i + band); k++) u[i] -= K[k * w + k - i] * u[k];
    u[i] /= K[i * w];
  }
  return u;
}

/**
 * Rest the left and right ends of the sheet on two supports, press down across
 * the middle and see how far it sags.
 * Returns { sag, move (per node), supports, loaded, down, span }.
 */
export function loadTest(solver) {
  // Evaluating at the current fold fills in the derivatives.
  const { mesh, X } = solver;
  const N = mesh.nodes.length;
  const xs = mesh.nodes.map((p) => p[0]);
  const minX = Math.min(...xs), maxX = Math.max(...xs), wide = maxX - minX;
  const left = [], right = [], middle = [];
  mesh.nodes.forEach(([x], i) => {
    const t = (x - minX) / wide;
    if (t < 0.07) left.push(i);
    else if (t > 0.93) right.push(i);
    else if (t > 0.4 && t < 0.6) middle.push(i);
  });
  const centroid = (list) => [0, 1, 2].map((k) => list.reduce((s, i) => s + X[i * 3 + k], 0) / list.length);
  const a = centroid(left), b = centroid(right);
  let span = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const length = Math.hypot(...span);
  span = span.map((v) => v / (length || 1));
  // "Down" is across the span, along the shape's thinnest direction.
  const shape = frame(mesh, X);
  let down = shape.axes[2];
  const along = dot3(down, span);
  down = down.map((v, k) => v - along * span[k]);
  const dl = Math.hypot(...down);
  if (dl < 0.3) down = [0, 0, 1];
  else down = down.map((v) => -v / dl);
  if (down[2] > 0) down = down.map((v) => -v);

  // The ends are held in shape (think of them taped to two blocks): they cannot
  // drop or spread sideways there, but may still slide along the span.
  const supports = [...left, ...right];
  const side = [span[1] * down[2] - span[2] * down[1], span[2] * down[0] - span[0] * down[2], span[0] * down[1] - span[1] * down[0]];

  // Its own copy of the model, with the stiffness ratio that matters for load.
  const real = createSolver(mesh, { stiff: LOAD });
  const { a: barA, b: barB, weight } = real.bars();
  const hinge = real.hinges();
  const touching = contacts(mesh, X);
  const groups = [
    ...mesh.edges.map((e) => [e.a, e.b]),
    ...mesh.edges.filter((e) => e.tris.length === 2).map((e) => [e.a, e.b, ...e.opp]),
    ...touching.map((c) => [c.node, ...c.tri]),
  ];
  const seq = order(mesh, groups);
  const slot = new Int32Array(N);
  seq.forEach((n, i) => (slot[n] = i * 3));
  let band = 0;
  for (const g of groups) {
    const s = g.map((n) => slot[n]);
    band = Math.max(band, Math.max(...s) - Math.min(...s) + 2);
  }
  const size = N * 3;
  const w = band + 1;
  const K = new Float64Array(size * w);
  /** Add the outer product of one constraint's derivative. */
  const stamp = (dofs, values) => {
    for (let i = 0; i < dofs.length; i++) {
      for (let j = 0; j < dofs.length; j++) {
        if (dofs[i] >= dofs[j]) K[dofs[i] * w + dofs[i] - dofs[j]] += values[i] * values[j];
      }
    }
  };
  for (let i = 0; i < weight.length; i++) {
    const na = barA[i] / 3, nb = barB[i] / 3;
    const d = [0, 1, 2].map((k) => X[barB[i] + k] - X[barA[i] + k]);
    const len = Math.hypot(...d) || 1;
    const g = d.map((v) => (v / len) * weight[i]);
    stamp([0, 1, 2, 0, 1, 2].map((k, j) => slot[j < 3 ? na : nb] + k), [-g[0], -g[1], -g[2], g[0], g[1], g[2]]);
  }
  for (let i = 0; i < hinge.theta.length; i++) {
    const n = [0, 1, 2, 3].map((k) => hinge.nodes[i * 4 + k] / 3);
    const g = hingeGradient(X, n, hinge.weight[i]);
    const dofs = [];
    for (const node of n) dofs.push(slot[node], slot[node] + 1, slot[node] + 2);
    stamp(dofs, g);
  }
  // Layers lying on each other carry each other: a spring holds their distance.
  for (const c of touching) {
    const dofs = [];
    const values = [];
    for (const [node, share] of [[c.node, 1], ...c.tri.map((n, k) => [n, -c.bary[k]])]) {
      for (let k = 0; k < 3; k++) {
        dofs.push(slot[node] + k);
        values.push(c.normal[k] * share * 0.5);
      }
    }
    stamp(dofs, values);
  }
  for (const i of supports) {
    const dofs = [slot[i], slot[i] + 1, slot[i] + 2];
    stamp(dofs, down.map((v) => v * 30));
    stamp(dofs, side.map((v) => v * 30));
  }
  // A whisper of stiffness everywhere stops the whole sheet drifting.
  for (let i = 0; i < size; i++) K[i * w] += 1e-10;

  const area = nodeAreas(mesh);
  const total = middle.reduce((s, i) => s + area[i], 0);
  const f = new Float64Array(size);
  for (const i of middle) for (let k = 0; k < 3; k++) f[slot[i] + k] += (down[k] * area[i]) / total;
  const u = bandSolve(K, size, band, f);
  const move = mesh.nodes.map((_, i) => [u[slot[i]], u[slot[i] + 1], u[slot[i] + 2]]);
  const supportDrop = supports.reduce((s, i) => s + dot3(move[i], down), 0) / supports.length;
  const sag = middle.reduce((s, i) => s + (area[i] / total) * dot3(move[i], down), 0) - supportDrop;
  const ends = Object.fromEntries([...left.map((i) => [i, 0]), ...right.map((i) => [i, 1])]);
  return { sag: Math.max(sag, 1e-9), move, supports, ends, loaded: middle, down, span: length };
}

/** Nodes resting on a nearly parallel triangle of another part of the sheet. */
function contacts(mesh, X, gap = 0.045) {
  const normals = mesh.tris.map(([a, b, c]) => {
    const A = point(X, a), B = point(X, b), C = point(X, c);
    const u = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], v = [C[0] - A[0], C[1] - A[1], C[2] - A[2]];
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const len = Math.hypot(...n) || 1;
    return n.map((x) => x / len);
  });
  const own = mesh.nodes.map(() => []);
  mesh.tris.forEach((tri, t) => tri.forEach((n) => own[n].push(t)));
  const out = [];
  for (let node = 0; node < mesh.nodes.length; node++) {
    const P = point(X, node);
    const mine = own[node].reduce((s, t) => s.map((v, k) => v + normals[t][k]), [0, 0, 0]);
    const ml = Math.hypot(...mine) || 1;
    let best = null;
    mesh.tris.forEach((tri, t) => {
      const n = normals[t];
      if (Math.abs(dot3(n, mine)) / ml < 0.93) return;
      const [A, B, C] = tri.map((i) => point(X, i));
      const w = [P[0] - A[0], P[1] - A[1], P[2] - A[2]];
      const h = dot3(w, n);
      if (Math.abs(h) > gap || (best && Math.abs(h) >= best.h)) return;
      // Far enough apart on the flat sheet to be a different layer.
      const flat = mesh.nodes[node];
      const centre = [0, 1].map((k) => (mesh.nodes[tri[0]][k] + mesh.nodes[tri[1]][k] + mesh.nodes[tri[2]][k]) / 3);
      if (Math.hypot(flat[0] - centre[0], flat[1] - centre[1]) < 0.12) return;
      const e1 = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], e2 = [C[0] - A[0], C[1] - A[1], C[2] - A[2]];
      const d11 = dot3(e1, e1), d12 = dot3(e1, e2), d22 = dot3(e2, e2), q1 = dot3(w, e1), q2 = dot3(w, e2);
      const den = d11 * d22 - d12 * d12;
      if (!den) return;
      const v = (d22 * q1 - d12 * q2) / den, u = (d11 * q2 - d12 * q1) / den;
      if (v < -0.05 || u < -0.05 || u + v > 1.05) return;
      best = { node, tri, bary: [1 - v - u, v, u], normal: n, h: Math.abs(h) };
    });
    if (best) out.push(best);
  }
  return out;
}

function hingeGradient(X, [a, b, c, d], weight) {
  const P = (n) => [X[n * 3], X[n * 3 + 1], X[n * 3 + 2]];
  const sub3 = (u, v) => [u[0] - v[0], u[1] - v[1], u[2] - v[2]];
  const cr = (u, v) => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  const e = sub3(P(b), P(a)), pc = sub3(P(c), P(a)), pd = sub3(P(d), P(a));
  const n1 = cr(e, pc), n2 = cr(pd, e);
  const e2 = dot3(e, e), el = Math.sqrt(e2);
  const gc = n1.map((v) => (v * el * weight) / (dot3(n1, n1) || 1e-18));
  const gd = n2.map((v) => (v * el * weight) / (dot3(n2, n2) || 1e-18));
  const tc = dot3(pc, e) / e2, td = dot3(pd, e) / e2;
  const ga = [0, 1, 2].map((k) => -(1 - tc) * gc[k] - (1 - td) * gd[k]);
  const gb = [0, 1, 2].map((k) => -tc * gc[k] - td * gd[k]);
  return [...ga, ...gb, ...gc, ...gd];
}

const flatSag = new Map();
/** How many times stiffer than the same sheet left flat. */
export function stiffness(solver, outline) {
  const key = JSON.stringify(outline);
  if (!flatSag.has(key)) flatSag.set(key, loadTest(createSolver(buildMesh([], outline))).sag);
  const test = loadTest(solver);
  return { ...test, times: flatSag.get(key) / test.sag };
}
