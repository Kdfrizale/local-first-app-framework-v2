// Plane geometry for crease patterns. Paper units: the longer side of the sheet
// is 1, x runs right and y runs down, as on screen.

export const EPS = 1e-7;
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
export const add = (a, b) => [a[0] + b[0], a[1] + b[1]];
export const mul = (a, s) => [a[0] * s, a[1] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
export const cross = (a, b) => a[0] * b[1] - a[1] * b[0];
export const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
export const mid = (a, b) => lerp(a, b, 0.5);
export const orient = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);

/** Where p falls along a→b (0..1), and how far from the line it is. */
export function project(p, a, b) {
  const d = sub(b, a);
  const len2 = dot(d, d);
  const t = len2 ? dot(sub(p, a), d) / len2 : 0;
  return { t, point: lerp(a, b, t), off: dist(p, lerp(a, b, t)) };
}

export function distToSegment(p, a, b) {
  const { t } = project(p, a, b);
  return dist(p, lerp(a, b, Math.max(0, Math.min(1, t))));
}

/** Crossing point of the infinite lines a-b and c-d, or null when parallel. */
export function lineCross(a, b, c, d) {
  const r = sub(b, a);
  const s = sub(d, c);
  const den = cross(r, s);
  if (Math.abs(den) < 1e-12) return null;
  const t = cross(sub(c, a), s) / den;
  return add(a, mul(r, t));
}

export function polygonArea(pts) {
  let sum = 0;
  for (let i = 0; i < pts.length; i++) sum += cross(pts[i], pts[(i + 1) % pts.length]);
  return sum / 2;
}

/** The part of the infinite line through a and b inside a convex polygon, or null. */
export function clipLine(a, b, poly) {
  const d = sub(b, a);
  if (Math.hypot(...d) < EPS) return null;
  let lo = -Infinity;
  let hi = Infinity;
  const turn = Math.sign(polygonArea(poly));
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i];
    const e = sub(poly[(i + 1) % poly.length], p);
    // Inside means turn * cross(e, x - p) >= 0, with x = a + t d.
    const c = turn * cross(e, sub(a, p));
    const k = turn * cross(e, d);
    if (Math.abs(k) < 1e-12) {
      if (c < -1e-9) return null;
      continue;
    }
    const t = -c / k;
    if (k > 0) lo = Math.max(lo, t);
    else hi = Math.min(hi, t);
  }
  if (!(hi - lo > 1e-6)) return null;
  return [add(a, mul(d, lo)), add(a, mul(d, hi))];
}

export function insideConvex(p, poly, slack = 1e-7) {
  const turn = Math.sign(polygonArea(poly));
  return poly.every((a, i) => {
    const b = poly[(i + 1) % poly.length];
    return (turn * orient(a, b, p)) / dist(a, b) >= -slack;
  });
}

export function onBoundary(p, poly, tol = 1e-6) {
  return poly.some((a, i) => distToSegment(p, a, poly[(i + 1) % poly.length]) < tol);
}

export function hull(points) {
  const pts = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (pts.length < 3) return pts;
  const half = (list) => {
    const out = [];
    for (const p of list) {
      while (out.length > 1 && orient(out.at(-2), out.at(-1), p) <= 1e-10) out.pop();
      out.push(p);
    }
    out.pop();
    return out;
  };
  return [...half(pts), ...half(pts.reverse())];
}

/** The smallest rectangle around a convex hull: { long, short, angle }. */
export function minRect(points) {
  const h = hull(points);
  let best = null;
  for (let i = 0; i < h.length; i++) {
    const e = sub(h[(i + 1) % h.length], h[i]);
    const len = Math.hypot(...e);
    if (len < 1e-9) continue;
    const u = [e[0] / len, e[1] / len];
    const v = [-u[1], u[0]];
    const us = h.map((p) => dot(p, u));
    const vs = h.map((p) => dot(p, v));
    const w = Math.max(...us) - Math.min(...us);
    const t = Math.max(...vs) - Math.min(...vs);
    if (!best || w * t < best.long * best.short) best = { long: Math.max(w, t), short: Math.min(w, t), angle: Math.atan2(u[1], u[0]) };
  }
  return best ?? { long: 0, short: 0, angle: 0 };
}
