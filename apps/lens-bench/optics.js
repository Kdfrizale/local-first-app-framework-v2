// The physics: a two-dimensional (side view) ray tracer. Lenses are real pieces
// of glass with curved faces, so every focus, blur and colour fringe comes out of
// Snell's law and the law of reflection. Nothing is faked with a thin-lens formula.
// Units are millimetres; x runs to the right, y runs up.

export const RAD = Math.PI / 180;
export const ARCMIN = 180 * 60 / Math.PI;

// Fraunhofer lines: red C, yellow d (the design colour), blue F.
export const WAVE = { red: 656.3, green: 587.6, blue: 486.1 };
export const COLOURS = ['red', 'green', 'blue'];

// Two classic optical glasses, described by their index at the d line and their
// Abbe number V (how little they spread colour). Values of Schott N-BK7 and F2.
export const GLASS = {
  crown: { name: 'Crown', nd: 1.5168, V: 64.17 },
  flint: { name: 'Flint', nd: 1.6200, V: 36.37 },
};

/** Cauchy fit n = A + B / wavelength^2 through nd and the F–C spread. */
export function indexOf(glass, wave) {
  const { nd, V } = GLASS[glass];
  const B = (nd - 1) / V / (1 / WAVE.blue ** 2 - 1 / WAVE.red ** 2);
  return nd + B * (1 / wave ** 2 - 1 / WAVE.green ** 2);
}

/** Height of a conic surface above its vertex plane. c = 1/R, k = conic constant. */
export function sag(c, k, y) {
  const under = 1 - (1 + k) * c * c * y * y;
  return (c * y * y) / (1 + Math.sqrt(Math.max(0, under)));
}

/**
 * Face curvatures and centre thickness of a lens with focal length f (at the d
 * line). q is the shape ("bending"): 0 is symmetric, ±1 has one flat face.
 */
export function lensShape({ f, d, glass = 'crown', q = 0 }) {
  const n = GLASS[glass].nd;
  const a = (q + 1) / 2;
  const b = (q - 1) / 2;
  const base = 1 / (f * (n - 1));
  let s = base;
  let t = 3;
  let h = d / 2;
  for (let i = 0; i < 12; i++) {
    const c1 = a * s;
    const c2 = b * s;
    // A face cannot curve more than a hemisphere, so very strong lenses are narrower.
    h = Math.min(d / 2, 0.85 / Math.max(Math.abs(c1), Math.abs(c2), 1e-9));
    t = f > 0 ? Math.max(2.5, 1.2 + sag(c1, 0, h) - sag(c2, 0, h)) : 2;
    // Thick-lens equation solved for the curvature that still gives focal length f.
    s = base - ((n - 1) * t * s * s * a * b) / n;
  }
  const c1 = a * s;
  const c2 = b * s;
  return {
    c1, c2, t, h,
    // Distances from each glass face to its focal point.
    back: f * (1 - ((n - 1) * t * c1) / n),
    front: f * (1 + ((n - 1) * t * c2) / n),
  };
}

export const axisOf = (part) => [Math.cos((part.a ?? 0) * RAD), Math.sin((part.a ?? 0) * RAD)];
const perpOf = ([x, y]) => [-y, x];

/** Local (along axis, across axis) to world. */
export function toWorld(part, u, v) {
  const [ax, ay] = axisOf(part);
  return [part.x + u * ax - v * ay, part.y + u * ay + v * ax];
}

export const EYE_PUPIL = 6;
export const EYE_IRIS = 24;

/** Turn parts into the surfaces the tracer meets. */
export function surfacesOf(parts) {
  const out = [];
  for (const part of parts) {
    const A = axisOf(part);
    const P = perpOf(A);
    const add = (kind, u, h, extra = {}) =>
      out.push({ kind, part, A, P, vx: part.x + u * A[0], vy: part.y + u * A[1], c: 0, k: 0, h, inner: 0, ...extra });
    // A straight blocking wall from local point (u0, v0) to (u1, v1).
    const edge = (u0, v0, u1, v1) => {
      const [x0, y0] = toWorld(part, u0, v0);
      const [x1, y1] = toWorld(part, u1, v1);
      const len = Math.hypot(x1 - x0, y1 - y0);
      if (len < 1e-6) return;
      const p = [(x1 - x0) / len, (y1 - y0) / len];
      out.push({ kind: 'block', part, A: [p[1], -p[0]], P: p, vx: (x0 + x1) / 2, vy: (y0 + y1) / 2, c: 0, k: 0, h: len / 2, inner: 0 });
    };
    if (part.type === 'lens') {
      const g = lensShape(part);
      add('glass', -g.t / 2, g.h, { c: g.c1, glass: part.glass ?? 'crown', front: true });
      add('glass', g.t / 2, g.h, { c: g.c2, glass: part.glass ?? 'crown', front: false });
      const u0 = -g.t / 2 + sag(g.c1, 0, g.h);
      const u1 = g.t / 2 + sag(g.c2, 0, g.h);
      edge(u0, g.h, u1, g.h);
      edge(u0, -g.h, u1, -g.h);
    } else if (part.type === 'mirror') {
      add('mirror', 0, part.d / 2);
    } else if (part.type === 'curved') {
      // Concave (f > 0) curls towards the light that arrives along +axis.
      const c = -1 / (2 * part.f);
      const h = Math.min(part.d / 2, 0.9 / Math.max(Math.abs(c), 1e-9));
      add('mirror', 0, h, { c, k: part.k ?? -1, inner: (part.hole ?? 0) / 2 });
    } else if (part.type === 'stop') {
      add('block', 0, part.d / 2, { inner: part.open / 2 });
    } else if (part.type === 'wall') {
      add('block', 0, part.d / 2);
    } else if (part.type === 'screen') {
      add('screen', 0, part.d / 2);
    } else if (part.type === 'eye') {
      add('eye', 0, EYE_PUPIL / 2);
      add('block', 0, EYE_IRIS / 2, { inner: EYE_PUPIL / 2 });
    }
  }
  return out;
}

/** Nearest hit of a ray on one surface: returns the distance, or Infinity. */
function hit(s, ox, oy, dx, dy, out) {
  const rx = ox - s.vx;
  const ry = oy - s.vy;
  const pz = rx * s.A[0] + ry * s.A[1];
  const py = rx * s.P[0] + ry * s.P[1];
  const dz = dx * s.A[0] + dy * s.A[1];
  const dp = dx * s.P[0] + dy * s.P[1];
  const { c, k } = s;
  // The conic c((1+k)z^2 + y^2) = 2z, met by the line p + t d.
  const qa = c * ((1 + k) * dz * dz + dp * dp);
  const qb = 2 * c * ((1 + k) * pz * dz + py * dp) - 2 * dz;
  const qc = c * ((1 + k) * pz * pz + py * py) - 2 * pz;
  let t1;
  let t2;
  if (Math.abs(qa) < 1e-14) {
    if (Math.abs(qb) < 1e-12) return Infinity;
    t1 = -qc / qb;
    t2 = Infinity;
  } else {
    const disc = qb * qb - 4 * qa * qc;
    if (disc < 0) return Infinity;
    const q = -0.5 * (qb + (qb >= 0 ? 1 : -1) * Math.sqrt(disc));
    t1 = q / qa;
    t2 = q !== 0 ? qc / q : Infinity;
    if (t2 < t1) [t1, t2] = [t2, t1];
  }
  for (const t of [t1, t2]) {
    if (!(t > 1e-6) || t === Infinity) continue;
    const y = py + t * dp;
    if (Math.abs(y) > s.h || Math.abs(y) < s.inner) continue;
    const z = pz + t * dz;
    if (1 - (1 + k) * c * z < 0) continue; // the far half of the sphere or ellipse
    out.y = y;
    out.z = z;
    return t;
  }
  return Infinity;
}

/**
 * Follow one ray until it is absorbed or leaves. Returns the path, what it ended
 * on, and how many optics (glass or mirror) it went through.
 */
export function trace(surfaces, ox, oy, dx, dy, colour = 'green', { path = true, far = 4000, through = null } = {}) {
  const wave = WAVE[colour];
  const pts = path ? [[ox, oy]] : null;
  const found = { y: 0, z: 0 };
  let n = 1;
  let optics = 0;
  let passed = !through; // whether the light went through the part asked about
  let last = null;
  for (let bounce = 0; bounce < 40; bounce++) {
    let best = Infinity;
    let surface = null;
    let y = 0;
    let z = 0;
    for (const s of surfaces) {
      // A flat face cannot be met twice in a row.
      if (s === last && s.c === 0) continue;
      const t = hit(s, ox, oy, dx, dy, found);
      if (t < best) {
        best = t;
        surface = s;
        y = found.y;
        z = found.z;
      }
    }
    if (!surface) {
      pts?.push([ox + dx * far, oy + dy * far]);
      return { pts, end: null, optics, passed };
    }
    ox += dx * best;
    oy += dy * best;
    pts?.push([ox, oy]);
    last = surface;
    const { kind, A, P, c, k } = surface;
    if (kind === 'block') return { pts, end: { kind, part: surface.part }, optics, passed };
    const along = dx * A[0] + dy * A[1];
    if (kind === 'eye' || kind === 'screen') {
      // Only light arriving on the front face is seen.
      if (along <= 0) return { pts, end: { kind: 'block', part: surface.part }, optics, passed };
      return { pts, end: { kind, part: surface.part, y, dx, dy }, optics, passed };
    }
    // Surface normal, pointing back along -axis at the vertex.
    let nz = c * (1 + k) * z - 1;
    let ny = c * y;
    const len = Math.hypot(nz, ny);
    nz /= len;
    ny /= len;
    let nx = nz * A[0] + ny * P[0];
    let nny = nz * A[1] + ny * P[1];
    const dot = dx * nx + dy * nny;
    if (kind === 'mirror') {
      // Silvered on the front only.
      if (dot >= 0) return { pts, end: { kind: 'block', part: surface.part }, optics, passed };
      if (surface.part === through) passed = true;
      dx -= 2 * dot * nx;
      dy -= 2 * dot * nny;
      optics++;
      continue;
    }
    const entering = surface.front ? dot < 0 : dot > 0;
    const next = entering ? indexOf(surface.glass, wave) : 1;
    if (dot > 0) {
      nx = -nx;
      nny = -nny;
    }
    const eta = n / next;
    const cos = -(dx * nx + dy * nny);
    const under = 1 - eta * eta * (1 - cos * cos);
    if (under < 0) {
      // Total internal reflection.
      dx += 2 * cos * nx;
      dy += 2 * cos * nny;
    } else {
      const m = eta * cos - Math.sqrt(under);
      dx = eta * dx + m * nx;
      dy = eta * dy + m * nny;
      n = next;
      optics++;
      if (surface.part === through) passed = true;
    }
    const norm = Math.hypot(dx, dy);
    dx /= norm;
    dy /= norm;
  }
  return { pts, end: null, optics, passed };
}

/** The ends of a part, for framing the view and aiming sample rays. */
export function extentOf(part) {
  let h = part.d / 2;
  let u = 0;
  if (part.type === 'lens') {
    const g = lensShape(part);
    h = g.h;
    u = g.t / 2;
  } else if (part.type === 'eye') {
    h = EYE_IRIS / 2;
  } else if (part.type === 'object') {
    h = part.h / 2;
  }
  const bend = part.type === 'curved' ? sag(-1 / (2 * part.f), part.k ?? -1, Math.min(h, 0.9 * 2 * Math.abs(part.f))) : 0;
  return [toWorld(part, -u, -h), toWorld(part, -u, h), toWorld(part, u + bend, -h), toWorld(part, u + bend, h)];
}
