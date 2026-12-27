// Turns a crease pattern into triangles: every crease stays a triangle edge, and
// faces are cut fine enough that the paper can bend. Constrained Delaunay
// triangulation of a convex sheet (Lawson insertion, then Sloan's edge flips).

import { orient, dist, lerp, distToSegment, insideConvex, polygonArea } from './geom.js';

const key = (i, j) => (i < j ? i * 100000 + j : j * 100000 + i);

function triangulation(points) {
  const tris = []; // [a, b, c] with positive orient, or null once replaced
  const edges = new Map(); // edge -> triangle indices
  const free = [];
  const link = (t) => {
    const [a, b, c] = tris[t];
    for (const k of [key(a, b), key(b, c), key(c, a)]) {
      if (!edges.has(k)) edges.set(k, []);
      edges.get(k).push(t);
    }
  };
  const put = (a, b, c) => {
    if (orient(points[a], points[b], points[c]) < 0) [b, c] = [c, b];
    const t = free.pop() ?? tris.length;
    tris[t] = [a, b, c];
    link(t);
    return t;
  };
  const drop = (t) => {
    const [a, b, c] = tris[t];
    for (const k of [key(a, b), key(b, c), key(c, a)]) {
      const list = edges.get(k).filter((x) => x !== t);
      if (list.length) edges.set(k, list);
      else edges.delete(k);
    }
    tris[t] = null;
    free.push(t);
  };
  const opposite = (t, i, j) => tris[t].find((v) => v !== i && v !== j);
  return { tris, edges, put, drop, opposite };
}

const inCircle = (a, b, c, p) => {
  const ax = a[0] - p[0], ay = a[1] - p[1];
  const bx = b[0] - p[0], by = b[1] - p[1];
  const cx = c[0] - p[0], cy = c[1] - p[1];
  return (ax * ax + ay * ay) * (bx * cy - cx * by)
    - (bx * bx + by * by) * (ax * cy - cx * ay)
    + (cx * cx + cy * cy) * (ax * by - bx * ay) > 1e-12;
};

/** Triangulate `points`, whose first `corners` are the sheet's outline in order. */
export function delaunay(points, corners, segments) {
  const T = triangulation(points);
  for (let i = 1; i < corners - 1; i++) T.put(0, i, i + 1);

  const legalize = (stack, fixed) => {
    let guard = 0;
    while (stack.length && guard++ < 100000) {
      const [i, j] = stack.pop();
      const k = key(i, j);
      if (fixed?.has(k)) continue;
      const pair = T.edges.get(k);
      if (!pair || pair.length < 2) continue;
      const [s, t] = pair;
      const c = T.opposite(s, i, j);
      const d = T.opposite(t, i, j);
      const [a, b, e] = T.tris[s];
      if (!inCircle(points[a], points[b], points[e], points[d])) continue;
      // The flip must leave two proper triangles.
      if (orient(points[c], points[d], points[i]) * orient(points[c], points[d], points[j]) >= -1e-18) continue;
      T.drop(s);
      T.drop(t);
      T.put(c, d, i);
      T.put(c, d, j);
      stack.push([i, c], [i, d], [j, c], [j, d]);
    }
  };

  for (let p = corners; p < points.length; p++) {
    const P = points[p];
    let found = -1;
    let edge = null;
    let bestIn = -Infinity;
    for (let t = 0; t < T.tris.length; t++) {
      const tri = T.tris[t];
      if (!tri) continue;
      let worst = Infinity;
      let on = null;
      for (let e = 0; e < 3; e++) {
        const i = tri[e];
        const j = tri[(e + 1) % 3];
        const d = orient(points[i], points[j], P) / dist(points[i], points[j]);
        if (d < worst) {
          worst = d;
          on = [i, j];
        }
      }
      if (worst > bestIn) {
        bestIn = worst;
        found = t;
        edge = worst < 1e-8 ? on : null;
      }
      if (worst > 1e-8) break;
    }
    const [a, b, c] = T.tris[found];
    if (edge) {
      const [i, j] = edge;
      const around = [...T.edges.get(key(i, j))];
      const stack = [];
      for (const t of around) {
        const o = T.opposite(t, i, j);
        T.drop(t);
        T.put(i, p, o);
        T.put(p, j, o);
        stack.push([i, o], [j, o]);
      }
      legalize(stack);
    } else {
      T.drop(found);
      T.put(a, b, p);
      T.put(b, c, p);
      T.put(c, a, p);
      legalize([[a, b], [b, c], [c, a]]);
    }
  }

  // Force in any wanted edge that Delaunay left out.
  const fixed = new Set();
  const crosses = (i, j, u, v) => {
    if (i === u || i === v || j === u || j === v) return false;
    const A = points[i], B = points[j], C = points[u], D = points[v];
    return orient(A, B, C) * orient(A, B, D) < -1e-20 && orient(C, D, A) * orient(C, D, B) < -1e-20;
  };
  for (const [i, j] of segments) {
    if (!T.edges.has(key(i, j))) {
      const queue = [];
      for (const k of T.edges.keys()) {
        const u = Math.floor(k / 100000);
        const v = k % 100000;
        if (crosses(i, j, u, v)) queue.push([u, v]);
      }
      for (let guard = 0; queue.length && guard < 10000; guard++) {
        const [u, v] = queue.shift();
        const pair = T.edges.get(key(u, v));
        if (!pair || pair.length < 2) continue;
        const [s, t] = pair;
        const c = T.opposite(s, u, v);
        const d = T.opposite(t, u, v);
        if (orient(points[c], points[d], points[u]) * orient(points[c], points[d], points[v]) >= -1e-20) {
          queue.push([u, v]);
          continue;
        }
        T.drop(s);
        T.drop(t);
        T.put(c, d, u);
        T.put(c, d, v);
        if (crosses(i, j, c, d)) queue.push([c, d]);
      }
    }
    fixed.add(key(i, j));
  }
  return { triangles: T.tris.filter(Boolean), fixed };
}

/**
 * @returns {
 *   nodes: [[x, y]], tris: [[a, b, c]] (counter-clockwise seen from the front,
 *   with y pointing up), edges: [{ a, b, length, tris, crease }] where crease is
 *   an index into `creases` or -1, faces: [face number of each triangle],
 *   faceCount }
 */
export function buildMesh(creases, outline, { spacing = 1 / 14 } = {}) {
  const folds = creases.filter((c) => c.t !== 'G');
  const nodes = [];
  const node = (p) => {
    for (let i = 0; i < nodes.length; i++) if (Math.abs(nodes[i][0] - p[0]) < 3e-6 && Math.abs(nodes[i][1] - p[1]) < 3e-6) return i;
    nodes.push([p[0], p[1]]);
    return nodes.length - 1;
  };
  for (const p of outline) node(p);

  const ends = folds.map((c) => [node(c.a), node(c.b)]);
  const segments = []; // [i, j, crease]
  const chain = (i, j, crease) => {
    const a = nodes[i];
    const b = nodes[j];
    const n = Math.max(1, Math.ceil(dist(a, b) / spacing - 0.05));
    let prev = i;
    for (let k = 1; k <= n; k++) {
      const next = k === n ? j : node(lerp(a, b, k / n));
      if (next !== prev) segments.push([prev, next, crease]);
      prev = next;
    }
  };
  folds.forEach((c, f) => chain(ends[f][0], ends[f][1], f));

  // The sheet's edge, split wherever a crease reaches it.
  outline.forEach((a, s) => {
    const b = outline[(s + 1) % outline.length];
    const along = nodes
      .map((p, i) => ({ i, t: ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / dist(a, b) ** 2, off: distToSegment(p, a, b) }))
      .filter((q) => q.off < 2e-6)
      .sort((p, q) => p.t - q.t);
    for (let k = 1; k < along.length; k++) chain(along[k - 1].i, along[k].i, -1);
  });

  // Filler points in a triangle lattice, kept clear of creases and edges.
  const lines = segments.map(([i, j]) => [nodes[i], nodes[j]]);
  const row = (spacing * Math.sqrt(3)) / 2;
  const fill = [];
  for (let r = 0, y = row * 0.5; y < 1; r++, y += row) {
    for (let x = (r % 2) * spacing * 0.5 + spacing * 0.25; x < 1; x += spacing) {
      const p = [x, y];
      if (!insideConvex(p, outline, 0)) continue;
      if (lines.every(([a, b]) => distToSegment(p, a, b) > spacing * 0.55)) fill.push(p);
    }
  }
  for (const p of fill) nodes.push(p);

  const corners = outline.length;
  const { triangles } = delaunay(nodes, corners, segments);
  // Paper y runs down the screen; in 3D y runs up. Order corners for the 3D view.
  const tris = [];
  for (const [a, b, c] of triangles) {
    const area = polygonArea([nodes[a], nodes[b], nodes[c]]);
    if (Math.abs(area) < 1e-9) continue;
    tris.push(area < 0 ? [a, b, c] : [a, c, b]);
  }

  const creaseOf = new Map(segments.filter((s) => s[2] >= 0).map(([i, j, f]) => [key(i, j), f]));
  const map = new Map();
  const edges = [];
  tris.forEach((tri, t) => {
    for (let e = 0; e < 3; e++) {
      const a = tri[e];
      const b = tri[(e + 1) % 3];
      const k = key(a, b);
      let edge = map.get(k);
      if (!edge) {
        map.set(k, (edge = { a, b, length: dist(nodes[a], nodes[b]), tris: [], opp: [], crease: creaseOf.get(k) ?? -1 }));
        edges.push(edge);
      }
      edge.tris.push(t);
      edge.opp.push(tri[(e + 2) % 3]);
    }
  });

  // Faces: triangles joined across anything that is not a crease.
  const parent = tris.map((_, i) => i);
  const find = (i) => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  for (const e of edges) if (e.tris.length === 2 && e.crease < 0) parent[find(e.tris[0])] = find(e.tris[1]);
  const names = new Map();
  const faces = tris.map((_, t) => {
    const root = find(t);
    if (!names.has(root)) names.set(root, names.size);
    return names.get(root);
  });

  return { nodes, tris, edges, faces, faceCount: names.size, folds };
}
