// The proof. Each known pattern is folded with the same simulator the screen
// uses, and judged against things the simulator knows nothing about: the flat
// folding theorems, the exact folded shape worked out by reflecting the paper
// over each crease, published formulas for how rigid folds move, and a separate
// triangle-through-triangle test.

import { normalize, outlineOf } from './pattern.js';
import { buildMesh } from './mesh.js';
import { createSolver } from './solver.js';
import { measure, strains, crossings, point, frame } from './measure.js';
import { flatVerdict, apply } from './analyze.js';
import * as P from './library.js';

const square = outlineOf('square');
/** What counts as a pass. */
export const LIMITS = { stretch: 0.02, shape: 0.02, angle: 4 };

const check = (label, ok, detail) => ({ label, ok: !!ok, detail });
const pct = (v, places = 1) => `${(v * 100).toFixed(places)}%`;
const degrees = (r) => (r * 180) / Math.PI;

/** Fold to `f`, looking for paper through paper every few steps on the way. */
function fold(run, f) {
  const { solver, mesh } = run;
  const look = () => {
    run.looks++;
    run.crossed = Math.max(run.crossed, crossings(mesh, solver.X, 1e-4).size);
  };
  for (let n = 0; n < 700 * solver.turns && solver.step(f, { iterations: 80 }); n++) {
    if (n % 6 === 5) {
      look();
      run.tick?.();
    }
  }
  look();
  let stretch = 0;
  const s = strains(solver);
  mesh.edges.forEach((e, i) => {
    if (e.length > 0.02) stretch = Math.max(stretch, Math.abs(s[i]));
  });
  run.now = stretch;
  run.most = Math.max(run.most, stretch);
}

/**
 * How far the folded paper is from the exact flat shape: lay the two on top of
 * each other as well as possible (turning, sliding or flipping one over) and
 * return the greatest distance left between matching points.
 */
export function shapeError(mesh, X, verdict) {
  const exact = new Array(mesh.nodes.length);
  mesh.tris.forEach((tri, t) => {
    for (const n of tri) exact[n] ??= apply(verdict.fold.motion[t], mesh.nodes[n]);
  });
  const { axes, centre } = frame(mesh, X);
  const seen = mesh.nodes.map((_, i) => {
    const d = point(X, i).map((v, k) => v - centre[k]);
    return [axes[0], axes[1]].map((a) => d[0] * a[0] + d[1] * a[1] + d[2] * a[2]);
  });
  const mean = (list) => list.reduce((s, p) => [s[0] + p[0] / list.length, s[1] + p[1] / list.length], [0, 0]);
  const a = mean(exact), b = mean(seen);
  let best = Infinity;
  for (const flip of [1, -1]) {
    let cos = 0, sin = 0;
    exact.forEach((p, i) => {
      const x = p[0] - a[0], y = (p[1] - a[1]) * flip, u = seen[i][0] - b[0], v = seen[i][1] - b[1];
      cos += x * u + y * v;
      sin += x * v - y * u;
    });
    const turn = Math.atan2(sin, cos);
    let worst = 0;
    exact.forEach((p, i) => {
      const x = p[0] - a[0], y = (p[1] - a[1]) * flip;
      const u = x * Math.cos(turn) - y * Math.sin(turn), v = x * Math.sin(turn) + y * Math.cos(turn);
      worst = Math.max(worst, Math.hypot(u - (seen[i][0] - b[0]), v - (seen[i][1] - b[1])));
    });
    best = Math.min(best, worst);
  }
  return best;
}

/** The average fold angle (degrees) of the creases `which` picks. */
function angleOf(run, which) {
  const { mesh, solver } = run;
  const { theta, isCrease } = solver.hinges();
  let sum = 0, length = 0, h = 0;
  for (const e of mesh.edges) {
    if (e.tris.length !== 2) continue;
    if (isCrease[h] && which(mesh.folds[e.crease])) {
      sum += Math.abs(theta[h]) * e.length;
      length += e.length;
    }
    h++;
  }
  return degrees(sum / length);
}

/**
 * Rigid folding of a flat-foldable point with four creases (Huffman, Lang): as
 * it folds, tan(angle/2) of one opposite pair stays a fixed multiple of the
 * other's. The simulator is never told this.
 */
function kinematics(ratio, first, second, label) {
  return (run) => {
    let worst = 0, example = '';
    for (const f of [0.3, 0.5, 0.7]) {
      fold(run, f);
      const big = angleOf(run, first), small = angleOf(run, second);
      const predicted = degrees(2 * Math.atan(ratio * Math.tan((big * Math.PI) / 360)));
      const off = Math.abs(predicted - small);
      if (off >= worst) {
        worst = off;
        example = `${big.toFixed(0)}° on one pair: theory ${predicted.toFixed(1)}°, folded ${small.toFixed(1)}°`;
      }
    }
    return check(label, worst <= LIMITS.angle, `worst of 3 moments, ${example}`);
  };
}

const crease = (p) => (((Math.atan2(0.5 - (p.a[1] + p.b[1]) / 2, (p.a[0] + p.b[0]) / 2 - 0.5) * 180) / Math.PI) + 360) % 360;
const onRay = (...rays) => (c) => rays.some((r) => Math.abs(((crease(c) - r + 540) % 360) - 180) < 1);
const sin = (d) => Math.sin((d * Math.PI) / 180);
const cos = (d) => Math.cos((d * Math.PI) / 180);

/** Pleats keep every panel flat, so width and height follow from trigonometry. */
function accordion(run) {
  let worst = 0, example = '';
  for (const f of [0.25, 0.5, 0.75]) {
    fold(run, f);
    const half = (f * run.fullAngle) / 2;
    const width = Math.cos(half), height = Math.sin(half) / 6;
    const size = measure(run.solver).size;
    const sides = [size[0], size[1]];
    const got = sides.reduce((x, y) => (Math.abs(x - width) < Math.abs(y - width) ? x : y));
    const off = Math.max(Math.abs(got - width), Math.abs(size[2] - height));
    if (off >= worst) {
      worst = off;
      example = `at ${f * 100}%: width ${width.toFixed(3)} by trigonometry, ${got.toFixed(3)} folded`;
    }
  }
  return check('Matches the trigonometry half way', worst <= 0.01, example);
}

const flat = (id, expect, extra) => ({ id, expect, extra, flat: true });
export const PROOFS = [
  flat('book', 'A 1 × ½ rectangle'),
  flat('corner', 'A half-size triangle'),
  flat('zfold', 'A 1 × ⅓ strip, three layers'),
  flat('letter', 'One flap over the other, 0.36 wide'),
  flat('pleats', 'A 1 × ⅙ strip, six layers', accordion),
  flat('quarters', 'A ½ × ½ square, four layers'),
  flat('blintz', 'A square of half the area'),
  flat('kite', 'A kite with a 45° tip'),
  flat('waterbomb', 'A triangle, base 1, height ½'),
  flat('preliminary', 'A ½ × ½ square'),
  flat('fish', 'A long shape, 1.414 × 0.293'),
  flat('twist', 'The middle square turned 90°'),
  flat('miura', 'A small parallelogram stack', kinematics(Math.sin(Math.atan(0.32)), (c) => Math.abs(c.a[1] - c.b[1]) > 1e-6, (c) => Math.abs(c.a[1] - c.b[1]) < 1e-6, 'Moves as the Miura formula says')),
  { ...flat('vertex', 'Folds flat along one of two rigid motions', kinematics(cos(80) / cos(-20), onRay(0, 160), onRay(60, 280), 'Moves as Huffman’s rule says')), name: 'One lopsided point, first way' },
  { id: 'vertex2', name: 'One lopsided point, other way', flat: true, expect: 'The same creases, a different one reversed: the other rigid motion', make: () => P.oneVertex('VMMM'), extra: kinematics(sin(20) / sin(80), onRay(60, 280), onRay(0, 160), 'Moves as Huffman’s rule says') },
  { id: 'bird', expect: 'A narrow diamond, 0.541 × 0.191', flat: true, limit: true },
  { id: 'scribbles', name: 'Twelve random scribbles', expect: 'Most cannot fold. None may pass through itself.', scribbles: 12 },
].map((p) => ({ ...p, name: p.name ?? P.LIBRARY.find((l) => l.id === p.id).name, make: p.make ?? (p.scribbles ? null : P.LIBRARY.find((l) => l.id === p.id).make) }));

function scribble(seed) {
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const at = () => [Math.round(random() * 8) / 8, Math.round(random() * 8) / 8];
  return Array.from({ length: 6 }, () => ({ a: at(), b: at(), t: random() < 0.5 ? 'M' : 'V', deg: 180 }));
}

function begin(creases, tick) {
  const mesh = buildMesh(creases, square);
  const solver = createSolver(mesh);
  return { mesh, solver, tick, looks: 0, crossed: 0, now: 0, most: 0 };
}

const unhurt = (crossed, looks) => check('Never passed through itself', crossed === 0, crossed ? `${crossed} triangles crossed` : `no crossing in ${looks} looks while folding`);

/** Fold one pattern and judge it. `tick` is called now and then while working. */
export function prove(id, tick) {
  const proof = PROOFS.find((p) => p.id === id);
  if (proof.scribbles) {
    let looks = 0, crossed = 0;
    for (let k = 0; k < proof.scribbles; k++) {
      const run = begin(normalize(scribble(101 + k * 97), square), tick);
      fold(run, 1);
      looks += run.looks;
      crossed = Math.max(crossed, run.crossed);
    }
    return { id, checks: [unhurt(crossed, looks)] };
  }
  const creases = normalize(proof.make(), square);
  const run = begin(creases, tick);
  run.fullAngle = 0.975 * Math.PI;
  const verdict = flatVerdict(creases, square, run.mesh);
  const checks = [];
  if (proof.flat) {
    checks.push(check('Passes Kawasaki, Maekawa and Big-Little-Big', verdict.flat, `${verdict.points.length} inner point${verdict.points.length === 1 ? '' : 's'}${verdict.points.length ? ' checked' : ', so nothing to break'}`));
  }
  fold(run, 0.5);
  fold(run, 1);
  if (proof.flat) {
    const off = shapeError(run.mesh, run.solver.X, verdict);
    checks.push(check('Ends in the exact shape geometry predicts', off <= LIMITS.shape, `furthest point is off by ${pct(off)} of the side`));
  }
  if (proof.extra) checks.push(proof.extra(run));
  checks.push(check('Paper not stretched when folded', run.now <= LIMITS.stretch, `worst change in any length ${pct(run.now, 2)}${run.most > run.now + 0.005 ? ` (${pct(run.most)} on the way: faces have to bend and give there)` : ''}`));
  checks.push(unhurt(run.crossed, run.looks));
  return { id, checks };
}
