// How a food is cut into cells. Round foods with flat ends (a steak, a patty, a
// cylinder) are cut into rings stacked up the axis, so heat can move sideways as
// well as up and down. Balls are cut into shells. The 1D slab and endless
// cylinder exist to check the engine against exact answers.
//
// faces:  pairs of cells that touch. dir 'z' runs along the axis, 'r' outward.
// bounds: cell faces open to the surroundings: 'bottom', 'top', 'side'.

/** Widths from a surface inwards: fine at the surface, coarser inside. */
function widths(depth, first, max, growth = 1.35) {
  const out = [];
  let sum = 0;
  let w = Math.min(first, depth / 3);
  const widest = Math.max(max, w);
  while (sum + w < depth - 1e-9) {
    out.push(w);
    sum += w;
    w = Math.min(w * growth, widest);
  }
  const rest = depth - sum;
  if (out.length && rest < out.at(-1) * 0.5) out[out.length - 1] += rest;
  else out.push(rest);
  return out;
}

/** Fine at both ends of a length. */
const bothEnds = (length, first, max) => {
  const half = widths(length / 2, first, max);
  return [...half, ...[...half].reverse()];
};

const edges = (ws) => ws.reduce((out, w) => [...out, out.at(-1) + w], [0]);

function finish(mesh) {
  const nf = mesh.faces.length;
  const nb = mesh.bounds.length;
  mesh.nf = nf;
  mesh.nb = nb;
  mesh.volume = Float64Array.from(mesh.cells, (c) => c.v);
  return mesh;
}

/** A disc or finite cylinder: rings (r) by layers (z). */
export function axisymmetric({ radius, length, first = 0.0004, firstR = first, maxR, maxZ }) {
  const zs = bothEnds(length, first, maxZ ?? length / 12);
  const rs = [...widths(radius, firstR, maxR ?? radius / 8, 1.5)].reverse();
  const r = edges(rs);
  const z = edges(zs);
  const nr = rs.length;
  const nz = zs.length;
  const id = (i, j) => j * nr + i;
  const cells = [];
  const faces = [];
  const bounds = [];
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nr; i++) {
      const ring = Math.PI * (r[i + 1] ** 2 - r[i] ** 2);
      cells.push({ i, j, r: (r[i] + r[i + 1]) / 2, z: (z[j] + z[j + 1]) / 2, r0: r[i], r1: r[i + 1], z0: z[j], z1: z[j + 1], v: ring * zs[j] });
      if (i + 1 < nr) faces.push({ a: id(i, j), b: id(i + 1, j), area: 2 * Math.PI * r[i + 1] * zs[j], da: rs[i] / 2, db: rs[i + 1] / 2, dir: 'r' });
      if (j + 1 < nz) faces.push({ a: id(i, j), b: id(i, j + 1), area: ring, da: zs[j] / 2, db: zs[j + 1] / 2, dir: 'z' });
      if (j === 0) bounds.push({ cell: id(i, j), area: ring, d: zs[j] / 2, side: 'bottom', dir: 'z', r: (r[i] + r[i + 1]) / 2, r0: r[i], r1: r[i + 1] });
      if (j === nz - 1) bounds.push({ cell: id(i, j), area: ring, d: zs[j] / 2, side: 'top', dir: 'z', r: (r[i] + r[i + 1]) / 2 });
      if (i === nr - 1) bounds.push({ cell: id(i, j), area: 2 * Math.PI * radius * zs[j], d: rs[i] / 2, side: 'side', dir: 'r', r: radius, z: (z[j] + z[j + 1]) / 2 });
    }
  }
  const centre = id(0, Math.floor(nz / 2));
  return finish({ kind: 'axisym', radius, length, nr, nz, cells, faces, bounds, centre, id });
}

/** A ball in shells, index 0 at the middle. */
export function sphere({ radius, first = 0.0004, max }) {
  const rs = [...widths(radius, first, max ?? radius / 14)].reverse();
  const r = edges(rs);
  const cells = [];
  const faces = [];
  rs.forEach((w, i) => {
    cells.push({ i, j: 0, r: r[i] + w / 2, r0: r[i], r1: r[i + 1], v: (4 / 3) * Math.PI * (r[i + 1] ** 3 - r[i] ** 3) });
    if (i + 1 < rs.length) faces.push({ a: i, b: i + 1, area: 4 * Math.PI * r[i + 1] ** 2, da: w / 2, db: rs[i + 1] / 2, dir: 'r' });
  });
  const n = rs.length;
  const bounds = [{ cell: n - 1, area: 4 * Math.PI * radius * radius, d: rs[n - 1] / 2, side: 'side', dir: 'r', r: radius }];
  return finish({ kind: 'sphere', radius, nr: n, nz: 1, cells, faces, bounds, centre: 0 });
}

/** A wide slab, heat moving only through its thickness (per square metre). */
export function slab({ thickness, first = 0.0004, max }) {
  const zs = bothEnds(thickness, first, max ?? thickness / 28);
  const z = edges(zs);
  const cells = zs.map((w, j) => ({ i: 0, j, z: z[j] + w / 2, z0: z[j], z1: z[j + 1], v: w }));
  const faces = zs.slice(1).map((w, j) => ({ a: j, b: j + 1, area: 1, da: zs[j] / 2, db: w / 2, dir: 'z' }));
  const n = zs.length;
  const bounds = [
    { cell: 0, area: 1, d: zs[0] / 2, side: 'bottom', dir: 'z', r: 0, r0: 0, r1: 0 },
    { cell: n - 1, area: 1, d: zs[n - 1] / 2, side: 'top', dir: 'z', r: 0 },
  ];
  return finish({ kind: 'slab', length: thickness, nr: 1, nz: n, cells, faces, bounds, centre: Math.floor(n / 2) });
}

/** An endless cylinder, heat moving only outward (per metre of length). */
export function longCylinder({ radius, first = 0.0004, max }) {
  const rs = [...widths(radius, first, max ?? radius / 16)].reverse();
  const r = edges(rs);
  const cells = [];
  const faces = [];
  rs.forEach((w, i) => {
    cells.push({ i, j: 0, r: r[i] + w / 2, r0: r[i], r1: r[i + 1], v: Math.PI * (r[i + 1] ** 2 - r[i] ** 2) });
    if (i + 1 < rs.length) faces.push({ a: i, b: i + 1, area: 2 * Math.PI * r[i + 1], da: w / 2, db: rs[i + 1] / 2, dir: 'r' });
  });
  const n = rs.length;
  const bounds = [{ cell: n - 1, area: 2 * Math.PI * radius, d: rs[n - 1] / 2, side: 'side', dir: 'r', r: radius }];
  return finish({ kind: 'longCylinder', radius, nr: n, nz: 1, cells, faces, bounds, centre: 0 });
}
