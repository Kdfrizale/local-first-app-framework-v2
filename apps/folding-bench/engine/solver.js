// Folds the mesh. The paper is a "bar and hinge" model (Schenk and Guest 2011;
// Ghassaei, Demaine and Gershenfeld's Origami Simulator, 2018): every triangle
// edge is a stiff bar that resists stretching, every pair of triangles has a
// hinge. Hinges on creases want the crease's fold angle; hinges inside a face
// want to stay flat, and give way when a pattern cannot fold without bending.
// The shape is the one with the least total energy, found by damped Gauss-Newton
// steps (Levenberg-Marquardt) with conjugate gradients.
//
// The paper cannot pass through itself (see collision.js). Simplified on
// purpose: no friction, no creasing damage, and thickness only as a small gap.

import { createContact, pointTriangle, segmentSegment } from './collision.js';

export const STIFF = { stretch: 1, face: 0.004, crease: 0.0045, contact: 30 };
/**
 * While the fold is moving, faces give a little, so layers can slide past one
 * another. Once it arrives they firm up this many times, which brings creases
 * that can fold without bending any face to the angles rigid theory predicts.
 */
const FIRM = 10;
/** No node moves further than this in one step, so near pairs are all known. */
const STRIDE = 0.02;
/** Creases stop a little short of dead flat so layers stay apart. */
export const MAX_FOLD = 0.975 * Math.PI;

const wrap = (a) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));

export function createSolver(mesh, { stiff = STIFF, collide = true, thickness } = {}) {
  const contact = collide ? createContact(mesh, { thickness }) : null;
  const kappa = stiff.contact ?? STIFF.contact;
  let pairs = [];
  const touch = []; // the pairs inside their limit, with derivatives
  const w = [0, 0, 0, 0];
  const N = mesh.nodes.length;
  const n3 = N * 3;
  const flat = new Float64Array(n3);
  mesh.nodes.forEach(([x, y], i) => flat.set([x - 0.5, 0.5 - y, 0], i * 3));

  const B = mesh.edges.length;
  const barA = new Int32Array(B);
  const barB = new Int32Array(B);
  const rest = new Float64Array(B);
  const barW = new Float64Array(B); // sqrt of stiffness
  mesh.edges.forEach((e, i) => {
    barA[i] = e.a * 3;
    barB[i] = e.b * 3;
    rest[i] = e.length;
    barW[i] = Math.sqrt(stiff.stretch / e.length);
  });

  const area = (t) => {
    const [a, b, c] = mesh.tris[t].map((i) => mesh.nodes[i]);
    return Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / 2;
  };
  const hinges = mesh.edges.filter((e) => e.tris.length === 2);
  const H = hinges.length;
  const hn = new Int32Array(H * 4); // a, b (shared edge), c, d (the two far corners)
  const hingeW = new Float64Array(H);
  const faceW = new Float64Array(H); // a face hinge's weight before firming
  let firm = 1;
  const goal = new Float64Array(H); // fold angle at 100%, + valley, - mountain
  const isCrease = new Uint8Array(H);
  // Each crease's angle at the end of each turn: flat until its own turn, or
  // the path it is given (some folds go one way first and come back).
  const turns = Math.max(1, ...mesh.folds.map((c) => c.path?.length ?? c.turn ?? 1));
  const radians = (deg) => Math.max(-MAX_FOLD, Math.min(MAX_FOLD, (deg * Math.PI) / 180));
  const paths = mesh.folds.map((c) => {
    const end = (c.t === 'V' ? 1 : -1) * (c.deg ?? 180);
    return Float64Array.from({ length: turns + 1 }, (_, k) => radians(k === 0 ? 0 : c.path ? c.path[Math.min(k, c.path.length) - 1] : k >= (c.turn ?? 1) ? end : 0));
  });
  const way = new Array(H); // the path of each crease hinge
  /** The angle hinge i should have when the whole fold is at f. */
  const target = (i, f) => {
    const u = Math.max(0, Math.min(1, f)) * turns;
    const k = Math.min(turns - 1, Math.floor(u));
    return way[i][k] + (way[i][k + 1] - way[i][k]) * (u - k);
  };
  hinges.forEach((e, i) => {
    hn.set([e.a * 3, e.b * 3, e.opp[0] * 3, e.opp[1] * 3], i * 4);
    if (e.crease >= 0) {
      const c = mesh.folds[e.crease];
      isCrease[i] = 1;
      way[i] = paths[e.crease];
      goal[i] = way[i][turns];
      hingeW[i] = Math.sqrt(stiff.crease * e.length);
    } else {
      const width = (area(e.tris[0]) + area(e.tris[1])) / (3 * e.length);
      hingeW[i] = faceW[i] = Math.sqrt((stiff.face * e.length) / Math.max(width, 0.004));
    }
  });

  // Start a hair off flat, saddle-wards, so a balanced pattern can pick a side.
  const nudged = flat.slice();
  for (let i = 0; i < n3; i += 3) nudged[i + 2] = 6e-4 * (flat[i] * flat[i] - flat[i + 1] * flat[i + 1]);
  const X = nudged.slice();
  const theta = new Float64Array(H);
  const rBar = new Float64Array(B);
  const jBar = new Float64Array(B * 3);
  const rHinge = new Float64Array(H);
  const jHinge = new Float64Array(H * 12);
  let lambda = 1e-4;
  let fraction = 0; // how folded the targets are now
  let still = 0;

  /** Residuals (and derivatives) at positions P. Returns the energy. */
  function evaluate(P, angles, f, derive) {
    let E = 0;
    for (let i = 0; i < B; i++) {
      const a = barA[i], b = barB[i];
      const dx = P[b] - P[a], dy = P[b + 1] - P[a + 1], dz = P[b + 2] - P[a + 2];
      const len = Math.hypot(dx, dy, dz);
      const r = barW[i] * (len - rest[i]);
      rBar[i] = r;
      E += r * r;
      if (derive) {
        const s = barW[i] / (len || 1);
        jBar[i * 3] = dx * s;
        jBar[i * 3 + 1] = dy * s;
        jBar[i * 3 + 2] = dz * s;
      }
    }
    for (let i = 0; i < H; i++) {
      const a = hn[i * 4], b = hn[i * 4 + 1], c = hn[i * 4 + 2], d = hn[i * 4 + 3];
      const ex = P[b] - P[a], ey = P[b + 1] - P[a + 1], ez = P[b + 2] - P[a + 2];
      const cx = P[c] - P[a], cy = P[c + 1] - P[a + 1], cz = P[c + 2] - P[a + 2];
      const dx = P[d] - P[a], dy = P[d + 1] - P[a + 1], dz = P[d + 2] - P[a + 2];
      // n1 = e × c, n2 = d × e
      const n1x = ey * cz - ez * cy, n1y = ez * cx - ex * cz, n1z = ex * cy - ey * cx;
      const n2x = dy * ez - dz * ey, n2y = dz * ex - dx * ez, n2z = dx * ey - dy * ex;
      const e2 = ex * ex + ey * ey + ez * ez;
      const el = Math.sqrt(e2) || 1e-12;
      const m1 = n1x * n1x + n1y * n1y + n1z * n1z || 1e-18;
      const m2 = n2x * n2x + n2y * n2y + n2z * n2z || 1e-18;
      const sin = ((n2y * n1z - n2z * n1y) * ex + (n2z * n1x - n2x * n1z) * ey + (n2x * n1y - n2y * n1x) * ez) / el;
      const cos = n1x * n2x + n1y * n2y + n1z * n2z;
      const t = angles[i] + wrap(Math.atan2(sin, cos) - angles[i]);
      angles[i] = t;
      const r = hingeW[i] * (t - (isCrease[i] ? target(i, f) : 0));
      rHinge[i] = r;
      E += r * r;
      if (!derive) continue;
      // The angle rises as a far corner moves along its own face normal.
      const g1 = (hingeW[i] * el) / m1;
      const g2 = (hingeW[i] * el) / m2;
      const tc = (cx * ex + cy * ey + cz * ez) / e2;
      const td = (dx * ex + dy * ey + dz * ez) / e2;
      const j = i * 12;
      jHinge[j + 6] = n1x * g1; jHinge[j + 7] = n1y * g1; jHinge[j + 8] = n1z * g1;
      jHinge[j + 9] = n2x * g2; jHinge[j + 10] = n2y * g2; jHinge[j + 11] = n2z * g2;
      for (let k = 0; k < 3; k++) {
        const gc = jHinge[j + 6 + k], gd = jHinge[j + 9 + k];
        jHinge[j + k] = -(1 - tc) * gc - (1 - td) * gd;
        jHinge[j + 3 + k] = -tc * gc - td * gd;
      }
    }
    E /= 2;

    if (derive) touch.length = 0;
    for (const pair of pairs) {
      const [p, q, u, v] = pair.nodes;
      const d = pair.edge ? segmentSegment(P, p, q, u, v, w) : pointTriangle(P, p, q, u, v, w);
      const h = pair.limit;
      if (d >= h) continue;
      if (d <= 0) return Infinity;
      const gap = d - h, ln = Math.log(d / h);
      E -= kappa * gap * gap * ln;
      if (!derive) continue;
      // Direction from the second feature to the first, along which d grows.
      let nx = 0, ny = 0, nz = 0;
      const share = pair.edge ? [w[0], w[1], w[2], w[3]] : [1, -w[0], -w[1], -w[2]];
      for (let k = 0; k < 4; k++) {
        const o = pair.nodes[k];
        nx += share[k] * P[o];
        ny += share[k] * P[o + 1];
        nz += share[k] * P[o + 2];
      }
      const len = Math.hypot(nx, ny, nz) || 1;
      const slope = kappa * (-2 * gap * ln - (gap * gap) / d);
      const curve = kappa * (-2 * ln - (4 * gap) / d + (gap * gap) / (d * d));
      const jac = new Float64Array(12);
      for (let k = 0; k < 4; k++) {
        jac[k * 3] = (share[k] * nx) / len;
        jac[k * 3 + 1] = (share[k] * ny) / len;
        jac[k * 3 + 2] = (share[k] * nz) / len;
      }
      touch.push({ nodes: pair.nodes, jac, slope, curve: Math.max(curve, 0) });
    }
    return E;
  }

  /** out = (JᵀJ + damp) v */
  function multiply(v, out, damp) {
    for (let i = 0; i < n3; i++) out[i] = damp * v[i];
    for (let i = 0; i < B; i++) {
      const a = barA[i], b = barB[i];
      const x = jBar[i * 3], y = jBar[i * 3 + 1], z = jBar[i * 3 + 2];
      const s = x * (v[b] - v[a]) + y * (v[b + 1] - v[a + 1]) + z * (v[b + 2] - v[a + 2]);
      out[a] -= x * s; out[a + 1] -= y * s; out[a + 2] -= z * s;
      out[b] += x * s; out[b + 1] += y * s; out[b + 2] += z * s;
    }
    for (let i = 0; i < H; i++) {
      let s = 0;
      for (let k = 0; k < 4; k++) {
        const p = hn[i * 4 + k], j = i * 12 + k * 3;
        s += jHinge[j] * v[p] + jHinge[j + 1] * v[p + 1] + jHinge[j + 2] * v[p + 2];
      }
      for (let k = 0; k < 4; k++) {
        const p = hn[i * 4 + k], j = i * 12 + k * 3;
        out[p] += jHinge[j] * s; out[p + 1] += jHinge[j + 1] * s; out[p + 2] += jHinge[j + 2] * s;
      }
    }
    for (const c of touch) {
      let s = 0;
      for (let k = 0; k < 4; k++) {
        const p = c.nodes[k];
        s += c.jac[k * 3] * v[p] + c.jac[k * 3 + 1] * v[p + 1] + c.jac[k * 3 + 2] * v[p + 2];
      }
      s *= c.curve;
      for (let k = 0; k < 4; k++) {
        const p = c.nodes[k];
        out[p] += c.jac[k * 3] * s; out[p + 1] += c.jac[k * 3 + 1] * s; out[p + 2] += c.jac[k * 3 + 2] * s;
      }
    }
  }

  const grad = new Float64Array(n3);
  const blocks = new Float64Array(N * 9);
  const inverse = new Float64Array(N * 9);

  function gradientAndPreconditioner(damp) {
    grad.fill(0);
    blocks.fill(0);
    const addBlock = (p, x, y, z) => {
      const o = p * 3; // p is a position offset (node * 3), blocks hold 9 per node
      blocks[o] += x * x; blocks[o + 1] += x * y; blocks[o + 2] += x * z;
      blocks[o + 3] += y * x; blocks[o + 4] += y * y; blocks[o + 5] += y * z;
      blocks[o + 6] += z * x; blocks[o + 7] += z * y; blocks[o + 8] += z * z;
    };
    for (let i = 0; i < B; i++) {
      const a = barA[i], b = barB[i], r = rBar[i];
      const x = jBar[i * 3], y = jBar[i * 3 + 1], z = jBar[i * 3 + 2];
      grad[a] -= x * r; grad[a + 1] -= y * r; grad[a + 2] -= z * r;
      grad[b] += x * r; grad[b + 1] += y * r; grad[b + 2] += z * r;
      addBlock(a, x, y, z);
      addBlock(b, x, y, z);
    }
    for (let i = 0; i < H; i++) {
      for (let k = 0; k < 4; k++) {
        const p = hn[i * 4 + k], j = i * 12 + k * 3;
        const x = jHinge[j], y = jHinge[j + 1], z = jHinge[j + 2];
        grad[p] += x * rHinge[i]; grad[p + 1] += y * rHinge[i]; grad[p + 2] += z * rHinge[i];
        addBlock(p, x, y, z);
      }
    }
    for (const c of touch) {
      const k2 = Math.sqrt(c.curve);
      for (let k = 0; k < 4; k++) {
        const p = c.nodes[k];
        grad[p] += c.jac[k * 3] * c.slope; grad[p + 1] += c.jac[k * 3 + 1] * c.slope; grad[p + 2] += c.jac[k * 3 + 2] * c.slope;
        addBlock(p, c.jac[k * 3] * k2, c.jac[k * 3 + 1] * k2, c.jac[k * 3 + 2] * k2);
      }
    }
    for (let n = 0; n < N; n++) {
      const o = n * 9;
      const a = blocks[o] + damp, b = blocks[o + 1], c = blocks[o + 2];
      const d = blocks[o + 4] + damp, e = blocks[o + 5], f = blocks[o + 8] + damp;
      const A = d * f - e * e, Bb = c * e - b * f, C = b * e - c * d;
      const det = a * A + b * Bb + c * C || 1e-30;
      inverse.set([A / det, Bb / det, C / det, Bb / det, (a * f - c * c) / det, (b * c - a * e) / det, C / det, (b * c - a * e) / det, (a * d - b * b) / det], o);
    }
  }

  const precondition = (r, z) => {
    for (let n = 0; n < N; n++) {
      const p = n * 3, o = n * 9;
      const x = r[p], y = r[p + 1], w = r[p + 2];
      z[p] = inverse[o] * x + inverse[o + 1] * y + inverse[o + 2] * w;
      z[p + 1] = inverse[o + 3] * x + inverse[o + 4] * y + inverse[o + 5] * w;
      z[p + 2] = inverse[o + 6] * x + inverse[o + 7] * y + inverse[o + 8] * w;
    }
  };

  const dx = new Float64Array(n3), r = new Float64Array(n3), z = new Float64Array(n3), p = new Float64Array(n3), q = new Float64Array(n3);
  const trial = new Float64Array(n3), trialTheta = new Float64Array(H);

  function solveStep(damp, iterations) {
    dx.fill(0);
    for (let i = 0; i < n3; i++) r[i] = -grad[i];
    precondition(r, z);
    p.set(z);
    let rz = 0;
    for (let i = 0; i < n3; i++) rz += r[i] * z[i];
    const stop = rz * 1e-6;
    for (let it = 0; it < iterations && rz > stop && rz > 1e-24; it++) {
      multiply(p, q, damp);
      let pq = 0;
      for (let i = 0; i < n3; i++) pq += p[i] * q[i];
      if (!(pq > 0)) break;
      const alpha = rz / pq;
      for (let i = 0; i < n3; i++) {
        dx[i] += alpha * p[i];
        r[i] -= alpha * q[i];
      }
      precondition(r, z);
      let next = 0;
      for (let i = 0; i < n3; i++) next += r[i] * z[i];
      const beta = next / rz;
      rz = next;
      for (let i = 0; i < n3; i++) p[i] = z[i] + beta * p[i];
    }
  }

  /**
   * One step toward `want` (0 flat .. 1 folded). Returns true while the shape is
   * still moving.
   */
  function setFirm(value) {
    if (value === firm) return;
    firm = value;
    const k = Math.sqrt(firm);
    for (let i = 0; i < H; i++) if (!isCrease[i]) hingeW[i] = faceW[i] * k;
  }

  function step(want, { iterations = 60, ramp = 0.035 } = {}) {
    const moved = Math.max(-ramp / turns, Math.min(ramp / turns, want - fraction));
    fraction += moved;
    if (moved) {
      still = 0;
      setFirm(1);
    } else if (fraction > 0 && firm < FIRM) {
      setFirm(Math.min(FIRM, firm * 1.25));
      still = 0;
    } else if (still > 2) return false;
    // Fully unfolded again: forget any twist picked up on the way.
    if (fraction < 1e-9 && want === 0) {
      reset();
      still = 3;
      return false;
    }
    pairs = contact ? contact.find(X, contact.thickness + 2 * STRIDE) : [];
    const before = evaluate(X, theta, fraction, true);
    gradientAndPreconditioner(lambda);
    solveStep(lambda, moved ? iterations : Math.max(iterations, 200));
    let longest = 0;
    for (let i = 0; i < n3; i += 3) longest = Math.max(longest, Math.hypot(dx[i], dx[i + 1], dx[i + 2]));
    const scale = longest > STRIDE ? STRIDE / longest : 1;
    for (let i = 0; i < n3; i++) dx[i] *= scale;
    let take = contact ? contact.safe(X, dx, pairs) : 1;
    let after = Infinity;
    for (let tries = 0; tries < 4; tries++, take /= 2) {
      for (let i = 0; i < n3; i++) trial[i] = X[i] + take * dx[i];
      trialTheta.set(theta);
      after = evaluate(trial, trialTheta, fraction, false);
      if (after <= before) break;
    }
    longest *= scale * take;
    if (after <= before) {
      X.set(trial);
      theta.set(trialTheta);
      // A step cut short by the collision check calls for more caution.
      lambda = take > 0.4 ? Math.max(1e-6, lambda * 0.4) : Math.min(0.01, Math.max(lambda, 1e-4) * 1.5);
      if (!moved && (before - after < before * 1e-3 || longest < 2.5e-4)) still++;
      else if (!moved) still = 0;
    } else {
      lambda = Math.min(10, lambda * 6);
      if (!moved && lambda >= 10) still++;
    }
    return fraction !== want || still <= 2 || (fraction > 0 && firm < FIRM);
  }

  function reset() {
    setFirm(1);
    X.set(nudged);
    theta.fill(0);
    fraction = 0;
    lambda = 1e-4;
    still = 0;
  }

  /** Run to rest at `want`. Used for checking challenges and in tests. */
  function settle(want = 1, limit = 400 * turns) {
    let n = 0;
    while (n++ < limit && step(want, { iterations: 80 }));
    return n;
  }

  return {
    mesh,
    X,
    flat,
    get fraction() {
      return fraction;
    },
    step,
    settle,
    turns,
    /** The angle each hinge is being asked for now. */
    wanted: (i) => (isCrease[i] ? target(i, fraction) : 0),
    reset,
    /** Fold angle of each hinge now, and its target at 100%. */
    hinges: () => ({ theta, goal, isCrease, nodes: hn, weight: hingeW }),
    bars: () => ({ a: barA, b: barB, rest, weight: barW }),
  };
}
