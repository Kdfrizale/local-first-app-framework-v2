// Terrain math, no DOM. A grid is n x n heights in feet, row 0 at the north edge.
// Positions are in cell units (x east, y south). Each cell is split along its
// north-west to south-east diagonal, and heights, contour lines and the 3D view
// all use those same flat triangles, so they agree exactly.

export function makeGrid(n, sizeFt, z) {
  let min = Infinity, max = -Infinity;
  for (const v of z) { if (v < min) min = v; if (v > max) max = v; }
  return { n, z, sizeFt, cellFt: sizeFt / (n - 1), min, max };
}

export function decodePlace(p) {
  const bytes = Uint8Array.from(atob(p.feet), (c) => c.charCodeAt(0));
  const { id, name, where, lat, lon, decl, summitFt } = p;
  return { ...makeGrid(p.n, p.sizeFt, new Int16Array(bytes.buffer)), id, name, where, lat, lon, decl, summitFt, sizeM: p.sizeFt * 0.3048 };
}

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

export function heightAt({ n, z }, x, y) {
  x = clamp(x, 0, n - 1); y = clamp(y, 0, n - 1);
  const i = Math.min(Math.floor(x), n - 2), j = Math.min(Math.floor(y), n - 2), fx = x - i, fy = y - j, k = j * n + i;
  const a = z[k], b = z[k + 1], c = z[k + n], d = z[k + n + 1];
  return fx >= fy ? a + (b - a) * fx + (d - b) * fy : a + (d - c) * fx + (c - a) * fy;
}

/** Contour levels: every multiple of `interval` strictly inside the height range. */
export function levelsFor(g, interval) {
  const out = [];
  for (let v = Math.floor(g.min / interval) * interval + interval; v < g.max; v += interval) out.push(v);
  return out;
}

/** The lines where the ground is exactly `level`: [{ points: [[x,y]], closed }]. */
export function contours(g, level) {
  const { n, z } = g, at = level + 0.001; // never exactly through a vertex
  const ends = new Map(), points = new Map(), used = new Set(), segments = [];
  const cross = (p, q) => {
    const key = p < q ? p * n * n + q : q * n * n + p;
    if (!points.has(key)) {
      const t = (at - z[p]) / (z[q] - z[p]);
      points.set(key, [(p % n) + ((q % n) - (p % n)) * t, Math.floor(p / n) + (Math.floor(q / n) - Math.floor(p / n)) * t]);
    }
    return key;
  };
  for (let j = 0; j < n - 1; j++) {
    for (let i = 0; i < n - 1; i++) {
      const a = j * n + i, b = a + 1, c = a + n, d = c + 1;
      for (const tri of [[a, b, d], [a, d, c]]) {
        const hit = [];
        for (let e = 0; e < 3; e++) {
          const p = tri[e], q = tri[(e + 1) % 3];
          if ((z[p] > at) !== (z[q] > at)) hit.push(cross(p, q));
        }
        if (hit.length !== 2) continue;
        const s = segments.push(hit) - 1;
        for (const key of hit) (ends.get(key) ?? ends.set(key, []).get(key)).push(s);
      }
    }
  }
  const walk = (start, first) => {
    const keys = [start];
    let key = start, s = first;
    while (s !== undefined && !used.has(s)) {
      used.add(s);
      key = segments[s][0] === key ? segments[s][1] : segments[s][0];
      keys.push(key);
      s = ends.get(key).find((t) => !used.has(t));
    }
    const closed = keys.length > 2 && keys[0] === keys[keys.length - 1];
    return { points: keys.map((k) => points.get(k)), closed };
  };
  const lines = [];
  // Open lines start at the map edge (a crossing used by one segment only).
  for (const [key, list] of ends) if (list.length === 1 && !used.has(list[0])) lines.push(walk(key, list[0]));
  segments.forEach((seg, s) => { if (!used.has(s)) lines.push(walk(seg[0], s)); });
  return lines;
}

export function inside([x, y], ring) {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, ay] = ring[i], [bx, by] = ring[j];
    if ((ay > y) !== (by > y) && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) hit = !hit;
  }
  return hit;
}

/** The unit step from the middle of segment `i` of a closed ring into the ring. */
export function inward(ring, i) {
  const [ax, ay] = ring[i], [bx, by] = ring[i + 1], len = Math.hypot(bx - ax, by - ay) || 1;
  const mid = [(ax + bx) / 2, (ay + by) / 2], normal = [-(by - ay) / len, (bx - ax) / len];
  const flip = inside([mid[0] + normal[0] * 0.02, mid[1] + normal[1] * 0.02], ring) ? 1 : -1;
  return { mid, dir: [normal[0] * flip, normal[1] * flip] };
}

/** A closed ring around a hollow: the ground just inside it is lower than the line. */
export function isDepression(g, line, level) {
  if (!line.closed) return false;
  let votes = 0, count = 0;
  for (let i = 0; i + 1 < line.points.length; i += Math.max(1, Math.floor(line.points.length / 9))) {
    const { mid, dir } = inward(line.points, i);
    votes += heightAt(g, mid[0] + dir[0] * 0.3, mid[1] + dir[1] * 0.3) < level ? 1 : 0;
    count++;
  }
  return votes * 2 > count;
}

/** The lowest point inside the highest hollow on the map, or null. */
export function highestHollow(g, interval) {
  for (const level of levelsFor(g, interval).reverse()) {
    const ring = contours(g, level).find((l) => l.points.length > 8 && isDepression(g, l, level));
    if (!ring) continue;
    let low = null;
    for (let k = 0; k < g.z.length; k++) {
      const p = [k % g.n, Math.floor(k / g.n)];
      if ((!low || g.z[k] < low.z) && inside(p, ring.points)) low = { x: p[0], y: p[1], z: g.z[k] };
    }
    return { ...low, ring: ring.points, rim: level };
  }
  return null;
}

/** Feet of climb per foot across at a spot (0.5 means 50 ft up per 100 ft). */
export function slopeAt(g, x, y, d = 2) {
  const x0 = clamp(x - d, 0, g.n - 1), x1 = clamp(x + d, 0, g.n - 1), y0 = clamp(y - d, 0, g.n - 1), y1 = clamp(y + d, 0, g.n - 1);
  const dx = (heightAt(g, x1, y) - heightAt(g, x0, y)) / ((x1 - x0) * g.cellFt);
  const dy = (heightAt(g, x, y1) - heightAt(g, x, y0)) / ((y1 - y0) * g.cellFt);
  return Math.hypot(dx, dy);
}

/** The slope that `share` of the map is gentler than. */
export function slopeQuantile(g, share) {
  const all = [];
  for (let y = 2; y < g.n - 2; y += 2) for (let x = 2; x < g.n - 2; x += 2) all.push(slopeAt(g, x, y));
  all.sort((a, b) => a - b);
  return all[Math.floor(share * (all.length - 1))];
}

export function floodedShare(g, level) {
  let under = 0;
  for (const v of g.z) if (v < level) under++;
  return under / g.z.length;
}

/** Heights along a straight walk from a to b. */
export function profile(g, a, b, steps = 120) {
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]) * g.cellFt;
  return Array.from({ length: steps + 1 }, (_, i) => {
    const t = i / steps;
    return { ft: length * t, z: heightAt(g, a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t) };
  });
}

/** Two spots for "which is higher?": far apart, with a clear but not huge gap. */
export function pickPair(g, random = Math.random, minGap = 150, maxGap = 600) {
  const spot = () => [8 + random() * (g.n - 17), 8 + random() * (g.n - 17)];
  for (let tries = 0; tries < 500; tries++) {
    const a = spot(), b = spot(), gap = Math.abs(heightAt(g, ...a) - heightAt(g, ...b));
    if (gap >= minGap && gap <= maxGap && Math.hypot(a[0] - b[0], a[1] - b[1]) > g.n / 5) return [a, b];
  }
  throw new Error('no fair pair');
}
