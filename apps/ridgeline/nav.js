// Compass and grid work. Bearings are degrees clockwise from north. Declination
// is east-positive: true bearing = compass bearing + declination.
import { heightAt } from './terrain.js';

export const wrap = (deg) => ((deg % 360) + 360) % 360;
export const angleBetween = (a, b) => Math.abs(wrap(a - b + 180) - 180);
export const bearing = ([ax, ay], [bx, by]) => wrap((Math.atan2(bx - ax, ay - by) * 180) / Math.PI);
export const toCompass = (trueDeg, decl) => wrap(trueDeg - decl);
export const toTrue = (compassDeg, decl) => wrap(compassDeg + decl);
export const distanceFt = (g, a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]) * g.cellFt;

/** Where a walk on a true bearing ends. */
export function walk(g, [x, y], trueDeg, ft) {
  const r = (trueDeg * Math.PI) / 180, d = ft / g.cellFt;
  return [x + Math.sin(r) * d, y - Math.cos(r) * d];
}

export const onMap = (g, [x, y], margin = 0) => x >= margin && y >= margin && x <= g.n - 1 - margin && y <= g.n - 1 - margin;
export const altitude = (g, spot) => heightAt(g, ...spot);

/** WGS84 latitude and longitude to UTM metres (Krüger series). */
export function utm(lat, lon) {
  const a = 6378137, f = 1 / 298.257223563, k0 = 0.9996, n = f / (2 - f);
  const zone = Math.floor((lon + 180) / 6) + 1, lon0 = ((zone * 6 - 183) * Math.PI) / 180;
  const phi = (lat * Math.PI) / 180, dl = (lon * Math.PI) / 180 - lon0;
  const c = (2 * Math.sqrt(n)) / (1 + n);
  const t = Math.sinh(Math.atanh(Math.sin(phi)) - c * Math.atanh(c * Math.sin(phi)));
  const xi = Math.atan2(t, Math.cos(dl)), eta = Math.atanh(Math.sin(dl) / Math.sqrt(1 + t * t));
  const A = (a / (1 + n)) * (1 + n ** 2 / 4 + n ** 4 / 64);
  const alpha = [n / 2 - (2 * n ** 2) / 3 + (5 * n ** 3) / 16, (13 * n ** 2) / 48 - (3 * n ** 3) / 5, (61 * n ** 3) / 240];
  let e = eta, north = xi;
  alpha.forEach((al, i) => {
    const j = 2 * (i + 1);
    e += al * Math.cos(j * xi) * Math.sinh(j * eta);
    north += al * Math.sin(j * xi) * Math.cosh(j * eta);
  });
  return { zone, e: 500000 + k0 * A * e, n: (lat < 0 ? 10000000 : 0) + k0 * A * north };
}

/** The UTM grid laid over a place: cell position <-> easting and northing. */
export function utmGrid(g) {
  const dLat = g.sizeM / 111320, dLon = g.sizeM / (111320 * Math.cos((g.lat * Math.PI) / 180));
  const at = (x, y) => utm(g.lat + dLat * (0.5 - y / (g.n - 1)), g.lon + dLon * (x / (g.n - 1) - 0.5));
  const o = at(0, 0), px = at(g.n - 1, 0), py = at(0, g.n - 1);
  const ex = (px.e - o.e) / (g.n - 1), ey = (py.e - o.e) / (g.n - 1), nx = (px.n - o.n) / (g.n - 1), ny = (py.n - o.n) / (g.n - 1);
  const det = ex * ny - ey * nx;
  return {
    zone: o.zone,
    toUtm: ([x, y]) => [o.e + ex * x + ey * y, o.n + nx * x + ny * y],
    toCell: ([e, n]) => [((e - o.e) * ny - ey * (n - o.n)) / det, (ex * (n - o.n) - (e - o.e) * nx) / det],
  };
}

/** A six-figure reference (to 100 m): three digits east, then three north. */
export const gridRef = (e, n) => [e, n].map((v) => String(Math.floor(v / 100) % 1000).padStart(3, '0')).join(' ');
