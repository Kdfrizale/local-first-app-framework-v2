// Keeps the paper from passing through itself, after Incremental Potential
// Contact (Li et al., 2020). Every point-and-triangle and edge-and-edge pair
// that shares no corner pushes apart once it is closer than the paper is thick,
// with a force that grows without bound as they near each other, and no step is
// allowed to carry a pair further than most of the way to touching. A sheet
// that starts flat therefore can never cross itself.

export const THICKNESS = 0.0007; // of the sheet's side: ordinary paper, 15 cm square

/** Closest point of triangle abc to point p (offsets into X). Writes weights of a, b, c to out. */
export function pointTriangle(X, p, a, b, c, out) {
  const abx = X[b] - X[a], aby = X[b + 1] - X[a + 1], abz = X[b + 2] - X[a + 2];
  const acx = X[c] - X[a], acy = X[c + 1] - X[a + 1], acz = X[c + 2] - X[a + 2];
  const apx = X[p] - X[a], apy = X[p + 1] - X[a + 1], apz = X[p + 2] - X[a + 2];
  const d1 = abx * apx + aby * apy + abz * apz, d2 = acx * apx + acy * apy + acz * apz;
  let v = 0, w = 0;
  if (d1 > 0 || d2 > 0) {
    const bb = abx * abx + aby * aby + abz * abz, bc = abx * acx + aby * acy + abz * acz, cc = acx * acx + acy * acy + acz * acz;
    const d3 = d1 - bb, d4 = d2 - bc, d5 = d1 - bc, d6 = d2 - cc;
    const vc = d1 * d4 - d3 * d2, vb = d5 * d2 - d1 * d6, va = d3 * d6 - d5 * d4;
    if (d3 >= 0 && d4 <= d3) v = 1;
    else if (d6 >= 0 && d5 <= d6) w = 1;
    else if (vc <= 0 && d1 >= 0 && d3 <= 0) v = d1 / (d1 - d3);
    else if (vb <= 0 && d2 >= 0 && d6 <= 0) w = d2 / (d2 - d6);
    else if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
      w = (d4 - d3) / (d4 - d3 + (d5 - d6));
      v = 1 - w;
    } else {
      const k = 1 / (va + vb + vc);
      v = vb * k;
      w = vc * k;
    }
  }
  out[0] = 1 - v - w;
  out[1] = v;
  out[2] = w;
  return Math.hypot(apx - abx * v - acx * w, apy - aby * v - acy * w, apz - abz * v - acz * w);
}

/** Closest points of segments ab and cd. Writes the weights of a, b, c, d to out. */
export function segmentSegment(X, a, b, c, d, out) {
  const ux = X[b] - X[a], uy = X[b + 1] - X[a + 1], uz = X[b + 2] - X[a + 2];
  const vx = X[d] - X[c], vy = X[d + 1] - X[c + 1], vz = X[d + 2] - X[c + 2];
  const rx = X[a] - X[c], ry = X[a + 1] - X[c + 1], rz = X[a + 2] - X[c + 2];
  const A = ux * ux + uy * uy + uz * uz, e = vx * vx + vy * vy + vz * vz, f = vx * rx + vy * ry + vz * rz;
  const cc = ux * rx + uy * ry + uz * rz, B = ux * vx + uy * vy + uz * vz;
  const den = A * e - B * B;
  let s = den > 1e-14 * A * e ? Math.max(0, Math.min(1, (B * f - cc * e) / den)) : 0;
  let t = (B * s + f) / (e || 1);
  if (t < 0) {
    t = 0;
    s = Math.max(0, Math.min(1, -cc / (A || 1)));
  } else if (t > 1) {
    t = 1;
    s = Math.max(0, Math.min(1, (B - cc) / (A || 1)));
  }
  out[0] = 1 - s;
  out[1] = s;
  out[2] = -(1 - t);
  out[3] = -t;
  return Math.hypot(rx + ux * s - vx * t, ry + uy * s - vy * t, rz + uz * s - vz * t);
}

/** A grid of boxes for finding what is near what. */
function grid(cell) {
  const map = new Map();
  const key = (i, j, k) => ((i + 512) * 1024 + (j + 512)) * 1024 + (k + 512);
  const range = (box, pad, visit) => {
    const i1 = Math.floor((box[3] + pad) / cell), j1 = Math.floor((box[4] + pad) / cell), k1 = Math.floor((box[5] + pad) / cell);
    for (let i = Math.floor((box[0] - pad) / cell); i <= i1; i++) {
      for (let j = Math.floor((box[1] - pad) / cell); j <= j1; j++) {
        for (let k = Math.floor((box[2] - pad) / cell); k <= k1; k++) visit(key(i, j, k));
      }
    }
  };
  return {
    clear: () => map.clear(),
    add(id, box) {
      range(box, 0, (k) => {
        const list = map.get(k);
        if (list) list.push(id);
        else map.set(k, [id]);
      });
    },
    near(box, pad, visit) {
      range(box, pad, (k) => {
        const list = map.get(k);
        if (list) for (const id of list) visit(id);
      });
    },
  };
}

function bounds(X, nodes, box) {
  for (let k = 0; k < 3; k++) {
    let lo = Infinity, hi = -Infinity;
    for (const p of nodes) {
      const v = X[p + k];
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
    box[k] = lo;
    box[k + 3] = hi;
  }
  return box;
}

const apart = (a, b, pad) => a[0] > b[3] + pad || b[0] > a[3] + pad || a[1] > b[4] + pad || b[1] > a[4] + pad || a[2] > b[5] + pad || b[2] > a[5] + pad;

export function createContact(mesh, { thickness = THICKNESS } = {}) {
  const N = mesh.nodes.length;
  const tris = mesh.tris.map((t) => t.map((n) => n * 3));
  const edges = mesh.edges.map((e) => [e.a * 3, e.b * 3]);
  const flat = new Float64Array(N * 3);
  mesh.nodes.forEach(([x, y], i) => flat.set([x, y, 0], i * 3));
  // A corner just across a hinge from a triangle comes close whenever that hinge
  // is nearly shut, so the pair is allowed closer than two separate layers.
  const hinged = new Set();
  for (const e of mesh.edges) {
    if (e.tris.length !== 2) continue;
    hinged.add(e.opp[0] * 100000 + e.tris[1]).add(e.opp[1] * 100000 + e.tris[0]);
  }
  const weights = [0, 0, 0, 0];
  const cellsT = grid(0.09), cellsE = grid(0.09);
  const boxT = tris.map(() => new Float64Array(6)), boxE = edges.map(() => new Float64Array(6));
  const seenT = new Int32Array(tris.length), seenE = new Int32Array(edges.length);
  const point = new Float64Array(6);
  // The pairs' rest distances never change; remember them.
  const restVT = new Map(), restEE = new Map();

  function limitVT(v, t) {
    const key = v * 100000 + t;
    let d = restVT.get(key);
    if (d === undefined) {
      d = Math.min(hinged.has(key) ? thickness * 0.3 : thickness, 0.6 * pointTriangle(flat, v * 3, ...tris[t], weights));
      restVT.set(key, d);
    }
    return d;
  }
  function limitEE(i, j) {
    const key = i * 100000 + j;
    let d = restEE.get(key);
    if (d === undefined) {
      d = Math.min(thickness, 0.6 * segmentSegment(flat, ...edges[i], ...edges[j], weights));
      restEE.set(key, d);
    }
    return d;
  }

  return {
    thickness,
    /**
     * Every pair now closer than `reach`: nodes[4] are offsets into X, edge says
     * which kind, limit is how close the pair is meant to come.
     */
    find(X, reach) {
      const out = [];
      cellsT.clear();
      cellsE.clear();
      tris.forEach((t, i) => cellsT.add(i, bounds(X, t, boxT[i])));
      edges.forEach((e, i) => cellsE.add(i, bounds(X, e, boxE[i])));
      seenT.fill(-1);
      seenE.fill(-1);
      for (let v = 0; v < N; v++) {
        const p = v * 3;
        for (let k = 0; k < 3; k++) point[k] = point[k + 3] = X[p + k];
        cellsT.near(point, reach, (i) => {
          if (seenT[i] === v) return;
          seenT[i] = v;
          const t = tris[i];
          if (t[0] === p || t[1] === p || t[2] === p || apart(point, boxT[i], reach)) return;
          if (pointTriangle(X, p, t[0], t[1], t[2], weights) >= reach) return;
          out.push({ edge: false, nodes: [p, t[0], t[1], t[2]], limit: limitVT(v, i) });
        });
      }
      for (let i = 0; i < edges.length; i++) {
        const [a, b] = edges[i];
        cellsE.near(boxE[i], reach, (j) => {
          if (j <= i || seenE[j] === i) return;
          seenE[j] = i;
          const [c, d] = edges[j];
          if (a === c || a === d || b === c || b === d || apart(boxE[i], boxE[j], reach)) return;
          if (segmentSegment(X, a, b, c, d, weights) >= reach) return;
          out.push({ edge: true, nodes: [a, b, c, d], limit: limitEE(i, j) });
        });
      }
      return out;
    },

    /**
     * How much of the step `move` can be taken, so no pair closes more than
     * nine tenths of the gap it has now (conservative advancement).
     */
    safe(X, move, pairs) {
      let allow = 1;
      const local = new Float64Array(12), now = new Float64Array(12);
      for (const { edge, nodes } of pairs) {
        const [p, q, r, s] = nodes;
        let mx = 0, my = 0, mz = 0;
        for (let k = 0; k < 4; k++) {
          mx += move[nodes[k]] / 4;
          my += move[nodes[k] + 1] / 4;
          mz += move[nodes[k] + 2] / 4;
        }
        const speed = (n) => Math.hypot(move[n] - mx, move[n + 1] - my, move[n + 2] - mz);
        const fast = edge ? Math.max(speed(p), speed(q)) + Math.max(speed(r), speed(s)) : speed(p) + Math.max(speed(q), speed(r), speed(s));
        if (fast === 0) continue;
        for (let k = 0; k < 4; k++) for (let j = 0; j < 3; j++) local[k * 3 + j] = X[nodes[k] + j];
        const distance = () => (edge ? segmentSegment(now, 0, 3, 6, 9, weights) : pointTriangle(now, 0, 3, 6, 9, weights));
        now.set(local);
        let d = distance();
        if (fast * allow < d * 0.9) continue;
        const keep = d * 0.1;
        let t = 0;
        for (let i = 0; i < 40; i++) {
          t += (0.9 * (d - keep)) / fast;
          if (t >= allow) break;
          for (let k = 0; k < 4; k++) for (let j = 0; j < 3; j++) now[k * 3 + j] = local[k * 3 + j] + t * move[nodes[k] + j];
          d = distance();
          if (d <= keep * 1.5) break;
        }
        if (t < allow) allow = t;
      }
      return allow;
    },
  };
}
