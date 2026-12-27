// Which triangle to paint first. Sorting by average depth fails for layers of
// paper lying almost on top of each other, so compare every overlapping pair
// where they actually overlap, then paint in an order that respects all of them
// (Newell's idea, without the cutting).

/** The area two screen triangles share: its middle point, or null. */
function overlap(a, b) {
  let poly = [[a[0], a[1]], [a[2], a[3]], [a[4], a[5]]];
  const turn = (b[2] - b[0]) * (b[5] - b[1]) - (b[3] - b[1]) * (b[4] - b[0]) > 0 ? 1 : -1;
  for (let e = 0; e < 3 && poly.length; e++) {
    const x1 = b[e * 2], y1 = b[e * 2 + 1], x2 = b[(e * 2 + 2) % 6], y2 = b[(e * 2 + 3) % 6];
    const side = (p) => turn * ((x2 - x1) * (p[1] - y1) - (y2 - y1) * (p[0] - x1));
    const next = [];
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i], q = poly[(i + 1) % poly.length];
      const sp = side(p), sq = side(q);
      if (sp >= 0) next.push(p);
      if ((sp > 0 && sq < 0) || (sp < 0 && sq > 0)) {
        const t = sp / (sp - sq);
        next.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
      }
    }
    poly = next;
  }
  if (poly.length < 3) return null;
  let area = 0, x = 0, y = 0;
  for (let i = 1; i < poly.length - 1; i++) {
    const [p, q, r] = [poly[0], poly[i], poly[i + 1]];
    const s = Math.abs((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]));
    area += s;
    x += (s * (p[0] + q[0] + r[0])) / 3;
    y += (s * (p[1] + q[1] + r[1])) / 3;
  }
  return area > 1 ? [x / area, y / area] : null;
}

/**
 * tris: [[a, b, c]] node numbers; sx, sy screen position and near (bigger is
 * closer, and straight across a flat triangle on screen) per node.
 * Returns triangle numbers, farthest first.
 */
export function paintOrder(tris, sx, sy, near, tangled = null) {
  const n = tris.length;
  const pts = new Array(n), plane = new Array(n), box = new Array(n), mean = new Float64Array(n);
  for (let t = 0; t < n; t++) {
    const [a, b, c] = tris[t];
    const p = [sx[a], sy[a], sx[b], sy[b], sx[c], sy[c]];
    pts[t] = p;
    box[t] = [Math.min(p[0], p[2], p[4]), Math.max(p[0], p[2], p[4]), Math.min(p[1], p[3], p[5]), Math.max(p[1], p[3], p[5])];
    mean[t] = (near[a] + near[b] + near[c]) / 3;
    const ux = p[2] - p[0], uy = p[3] - p[1], vx = p[4] - p[0], vy = p[5] - p[1];
    const det = ux * vy - uy * vx;
    // near = at + gx (x - x0) + gy (y - y0); seen edge-on there is no such plane.
    if (Math.abs(det) > 2) {
      const du = near[b] - near[a], dv = near[c] - near[a];
      plane[t] = [near[a], (du * vy - dv * uy) / det, (dv * ux - du * vx) / det, p[0], p[1]];
    }
  }
  const depthAt = (t, [x, y]) => plane[t][0] + plane[t][1] * (x - plane[t][3]) + plane[t][2] * (y - plane[t][4]);

  const later = Array.from({ length: n }, () => []);
  const waiting = new Int32Array(n);
  const byLeft = [...tris.keys()].sort((i, j) => box[i][0] - box[j][0]);
  for (let i = 0; i < n; i++) {
    const s = byLeft[i];
    if (!plane[s]) continue;
    for (let j = i + 1; j < n && box[byLeft[j]][0] < box[s][1]; j++) {
      const t = byLeft[j];
      if (!plane[t] || box[t][2] >= box[s][3] || box[s][2] >= box[t][3]) continue;
      const at = overlap(pts[s], pts[t]);
      if (!at) continue;
      const gap = depthAt(s, at) - depthAt(t, at);
      if (Math.abs(gap) < 1e-7) continue;
      const [first, then] = gap < 0 ? [s, t] : [t, s];
      later[first].push(then);
      waiting[then]++;
    }
  }

  // Farthest of the triangles that nothing is still waiting on. A ring of three
  // or more (or paper passing through paper) is broken at its farthest member.
  const heap = [];
  const push = (t) => {
    let i = heap.push(t) - 1;
    while (i > 0) {
      const up = (i - 1) >> 1;
      if (mean[heap[up]] <= mean[t]) break;
      heap[i] = heap[up];
      i = up;
    }
    heap[i] = t;
  };
  const pop = () => {
    const top = heap[0];
    const last = heap.pop();
    if (heap.length) {
      let i = 0;
      for (;;) {
        let c = i * 2 + 1;
        if (c >= heap.length) break;
        if (c + 1 < heap.length && mean[heap[c + 1]] < mean[heap[c]]) c++;
        if (mean[heap[c]] >= mean[last]) break;
        heap[i] = heap[c];
        i = c;
      }
      heap[i] = last;
    }
    return top;
  };
  if (tangled) for (const t of rings(later)) tangled.add(t);
  const out = [];
  const done = new Uint8Array(n);
  const farthest = [...tris.keys()].sort((i, j) => mean[i] - mean[j]);
  for (let t = 0; t < n; t++) if (!waiting[t]) push(t);
  let stuck = 0;
  while (out.length < n) {
    let t;
    if (heap.length) t = pop();
    else {
      while (done[farthest[stuck]]) stuck++;
      t = farthest[stuck];
    }
    if (done[t]) continue;
    done[t] = 1;
    out.push(t);
    for (const next of later[t]) if (!--waiting[next] && !done[next]) push(next);
  }
  return out;
}

/** Triangles that sit in a ring, each in front of the next: no order suits them. */
function rings(later) {
  const n = later.length;
  const index = new Int32Array(n).fill(-1), low = new Int32Array(n), held = new Uint8Array(n);
  const stack = [], found = [];
  let next = 0;
  // Tarjan's strongly connected components, without recursion.
  for (let start = 0; start < n; start++) {
    if (index[start] >= 0) continue;
    const work = [[start, 0]];
    while (work.length) {
      const top = work[work.length - 1];
      const [v] = top;
      if (top[1] === 0 && index[v] < 0) {
        index[v] = low[v] = next++;
        stack.push(v);
        held[v] = 1;
      }
      if (top[1] < later[v].length) {
        const w = later[v][top[1]++];
        if (index[w] < 0) work.push([w, 0]);
        else if (held[w]) low[v] = Math.min(low[v], index[w]);
        continue;
      }
      work.pop();
      if (work.length) {
        const parent = work[work.length - 1][0];
        low[parent] = Math.min(low[parent], low[v]);
      }
      if (low[v] !== index[v]) continue;
      const group = [];
      let w;
      do {
        w = stack.pop();
        held[w] = 0;
        group.push(w);
      } while (w !== v);
      if (group.length > 1) found.push(...group);
    }
  }
  return found;
}

/**
 * What to paint, far to near: { t, at: [[x, y, near, u, v, w]] * 3 }, where t is
 * the triangle it is part of and u, v, w say where in that triangle each corner
 * is. Flat folds can lie in a ring (a twist fold does), which no order can paint,
 * so the triangles in a ring are cut in four, a few times over.
 */
export function paintPieces(tris, sx, sy, near, cuts = 3) {
  let pieces = tris.map(([a, b, c], t) => ({ t, at: [a, b, c].map((i, k) => [sx[i], sy[i], near[i], k === 0 ? 1 : 0, k === 1 ? 1 : 0, k === 2 ? 1 : 0]) }));
  for (;;) {
    const x = [], y = [], z = [];
    const ids = pieces.map((piece, i) => {
      for (const c of piece.at) {
        x.push(c[0]);
        y.push(c[1]);
        z.push(c[2]);
      }
      return [3 * i, 3 * i + 1, 3 * i + 2];
    });
    const tangled = new Set();
    const order = paintOrder(ids, x, y, z, tangled);
    // Stop once it is clean, or before the cutting costs more than it shows.
    if (!tangled.size || !cuts-- || pieces.length + tangled.size * 3 > 1600) return order.map((i) => pieces[i]);
    pieces = pieces.flatMap((piece, i) => {
      if (!tangled.has(i)) return [piece];
      const [a, b, c] = piece.at;
      const half = (p, q) => p.map((v, k) => (v + q[k]) / 2);
      const ab = half(a, b), bc = half(b, c), ca = half(c, a);
      return [[a, ab, ca], [ab, b, bc], [ca, bc, c], [ab, bc, ca]].map((at) => ({ t: piece.t, at }));
    });
  }
}
