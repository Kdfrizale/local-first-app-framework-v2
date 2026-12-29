// Reading the ground: landforms, where water goes, and routes. No DOM.
import { heightAt, makeGrid, slopeAt } from './terrain.js';

/** A made-up grid from a height function of cell positions, for sandboxes and tests. */
export function shape(n, sizeFt, f) {
  return makeGrid(n, sizeFt, Float64Array.from({ length: n * n }, (_, k) => f(k % n, Math.floor(k / n))));
}

export const hill = (x, y, cx, cy, height, rx, ry = rx) => height * Math.exp(-(((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2));

/**
 * What the ground is like at a spot, judged from a ring around it: how many
 * times the ring crosses the centre height, and how much of it is higher.
 */
export function classify(g, x, y, r) {
  const mid = heightAt(g, x, y), flat = r * g.cellFt * 0.04;
  const ring = Array.from({ length: 32 }, (_, i) => heightAt(g, x + r * Math.cos((i * Math.PI) / 16), y + r * Math.sin((i * Math.PI) / 16)) - mid);
  const signs = ring.map((d) => (d > 0 ? 1 : -1));
  const changes = signs.filter((v, i) => v !== signs[(i + 31) % 32]).length;
  const higher = signs.filter((v) => v > 0).length / 32;
  const mean = ring.reduce((a, b) => a + b, 0) / 32;
  if (changes === 0) return higher ? 'hollow' : 'summit';
  if (changes >= 4) {
    const rise = Math.max(...ring), fall = -Math.min(...ring);
    return rise > flat && fall > flat ? 'saddle' : 'slope';
  }
  if (higher <= 0.35 && mean < -flat) return 'ridge';
  if (higher >= 0.65 && mean > flat) return 'valley';
  return 'slope';
}

/** Spots where a landform reads the same at two ring sizes, so it is a fair question. */
export function spotsOf(g, kind, radii = [5, 9]) {
  const out = [], edge = radii.at(-1) + 3;
  for (let y = edge; y < g.n - edge; y++) {
    for (let x = edge; x < g.n - edge; x++) {
      if (!radii.every((r) => classify(g, x, y, r) === kind)) continue;
      if (out.every(([a, b]) => Math.hypot(a - x, b - y) > 8)) out.push([x, y]);
    }
  }
  return out;
}

function heap() {
  const items = [];
  return {
    get size() { return items.length; },
    push(key, value) {
      let i = items.push([key, value]) - 1;
      while (i > 0) {
        const up = (i - 1) >> 1;
        if (items[up][0] <= key) break;
        [items[i], items[up]] = [items[up], items[i]];
        i = up;
      }
    },
    pop() {
      const top = items[0], last = items.pop();
      if (items.length) {
        items[0] = last;
        for (let i = 0; ;) {
          let c = 2 * i + 1;
          if (c >= items.length) break;
          if (c + 1 < items.length && items[c + 1][0] < items[c][0]) c++;
          if (items[i][0] <= items[c][0]) break;
          [items[i], items[c]] = [items[c], items[i]];
          i = c;
        }
      }
      return top;
    },
  };
}

const NEAR = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
function around(n, k, moves = NEAR) {
  const x = k % n, y = Math.floor(k / n), out = [];
  for (const [dx, dy] of moves) {
    const i = x + dx, j = y + dy;
    if (i >= 0 && j >= 0 && i < n && j < n) out.push([j * n + i, Math.hypot(dx, dy)]);
  }
  return out;
}

const flows = new WeakMap();
/**
 * Where water goes. Small pits in the data are filled (priority flood) so every
 * drop reaches the map edge, then each cell drains down its steepest neighbour.
 * down[k] is the next cell (-1 at the edge); area[k] counts the cells draining through k.
 */
export function flow(g) {
  if (flows.has(g)) return flows.get(g);
  const { n, z } = g, filled = Float64Array.from(z), seen = new Uint8Array(n * n), queue = heap();
  const onEdge = (k) => k < n || k >= n * (n - 1) || k % n === 0 || k % n === n - 1;
  for (let k = 0; k < n * n; k++) if (onEdge(k)) { seen[k] = 1; queue.push(filled[k], k); }
  while (queue.size) {
    const [level, k] = queue.pop();
    for (const [m] of around(n, k)) {
      if (seen[m]) continue;
      seen[m] = 1;
      filled[m] = Math.max(filled[m], level + 0.001);
      queue.push(filled[m], m);
    }
  }
  const down = new Int32Array(n * n).fill(-1), area = new Float64Array(n * n).fill(1);
  for (let k = 0; k < n * n; k++) {
    if (onEdge(k)) continue;
    let best = 0;
    for (const [m, d] of around(n, k)) {
      const drop = (filled[k] - filled[m]) / d;
      if (drop > best) { best = drop; down[k] = m; }
    }
  }
  const order = Array.from({ length: n * n }, (_, k) => k).sort((a, b) => filled[b] - filled[a]);
  for (const k of order) if (down[k] >= 0) area[down[k]] += area[k];
  const out = { down, area, filled };
  flows.set(g, out);
  return out;
}

export const cellOf = (g, [x, y]) => Math.round(y) * g.n + Math.round(x);
export const spotOf = (g, k) => [k % g.n, Math.floor(k / g.n)];

/** The way a drop runs from a spot to the map edge. */
export function dropPath(g, spot) {
  const { down } = flow(g), out = [];
  for (let k = cellOf(g, spot); k >= 0; k = down[k]) out.push(spotOf(g, k));
  return out;
}

export const ACRE_SQFT = 43560;
export const acres = (g, cells) => (cells * g.cellFt * g.cellFt) / ACRE_SQFT;

/** Stream lines: every run of cells that drains at least `minCells`. */
export function streams(g, minCells) {
  const { down, area } = flow(g), fed = new Uint8Array(g.n * g.n), done = new Uint8Array(g.n * g.n), out = [];
  for (let k = 0; k < area.length; k++) if (area[k] >= minCells && down[k] >= 0) fed[down[k]] = 1;
  for (let k = 0; k < area.length; k++) {
    if (area[k] < minCells || fed[k]) continue; // start only at a channel head
    const line = [spotOf(g, k)];
    for (let c = k; down[c] >= 0; ) {
      c = down[c];
      line.push(spotOf(g, c));
      if (done[c]) break;
      done[c] = 1;
    }
    out.push(line);
  }
  return out;
}

/** 1 for every cell whose water passes through the spot. */
export function watershed(g, spot) {
  const { down } = flow(g), outlet = cellOf(g, spot), mark = new Int8Array(g.n * g.n); // 0 unknown, 1 in, -1 out
  mark[outlet] = 1;
  for (let k = 0; k < mark.length; k++) {
    const trail = [];
    let c = k;
    while (c >= 0 && !mark[c]) { trail.push(c); c = down[c]; }
    const v = c >= 0 ? mark[c] : -1;
    for (const t of trail) mark[t] = v;
  }
  return Uint8Array.from(mark, (v) => (v === 1 ? 1 : 0));
}

/* Routes. Time is Naismith's rule: 3 miles an hour, plus an hour per 2,000 ft of climb. */
export const MILE = 5280;
export const hikeHours = (distFt, climbFt) => distFt / (3 * MILE) + climbFt / 2000;
const WINDOW = 200; // the steepest stretch is judged over this many feet

export function routeStats(g, points) {
  const samples = [{ ft: 0, z: heightAt(g, ...points[0]) }];
  let dist = 0, climb = 0, steepest = 0;
  for (let i = 1; i < points.length; i++) {
    const [ax, ay] = points[i - 1], [bx, by] = points[i], len = Math.hypot(bx - ax, by - ay) * g.cellFt;
    const steps = Math.max(1, Math.ceil(len / 25));
    for (let s = 1; s <= steps; s++) {
      const t = s / steps, z = heightAt(g, ax + (bx - ax) * t, ay + (by - ay) * t);
      climb += Math.max(0, z - samples.at(-1).z);
      dist += len / steps;
      samples.push({ ft: dist, z });
    }
  }
  for (let i = 0, j = 0; i < samples.length; i++) {
    while (j < samples.length - 1 && samples[j].ft - samples[i].ft < WINDOW) j++;
    const run = samples[j].ft - samples[i].ft;
    if (run >= WINDOW / 2) steepest = Math.max(steepest, Math.abs(samples[j].z - samples[i].z) / run);
  }
  return { dist, climb, steepest, hours: hikeHours(dist, climb), samples };
}

const STRIDES = [...NEAR, [2, 1], [1, 2], [-2, 1], [-1, 2], [2, -1], [1, -2], [-2, -1], [-1, -2]];
/** The quickest way from a to b that never takes a step steeper than `limit`, or null. */
export function bestRoute(g, a, b, limit) {
  const start = cellOf(g, a), goal = cellOf(g, b), cost = new Float64Array(g.n * g.n).fill(Infinity), from = new Int32Array(g.n * g.n).fill(-1), queue = heap();
  cost[start] = 0;
  queue.push(0, start);
  while (queue.size) {
    const [c, k] = queue.pop();
    if (k === goal) break;
    if (c > cost[k]) continue;
    for (const [m, d] of around(g.n, k, STRIDES)) {
      const run = d * g.cellFt, rise = g.z[m] - g.z[k];
      if (Math.abs(rise) / run > limit) continue;
      const next = c + hikeHours(run, Math.max(0, rise));
      if (next < cost[m]) { cost[m] = next; from[m] = k; queue.push(next, m); }
    }
  }
  if (cost[goal] === Infinity) return null;
  const out = [];
  for (let k = goal; k >= 0; k = from[k]) out.push(spotOf(g, k));
  return out.reverse();
}

/** The steepest part of the map, for finding cliffs. */
export function steepestSpot(g) {
  let best = [2, 2], top = 0;
  for (let y = 2; y < g.n - 2; y++) for (let x = 2; x < g.n - 2; x++) {
    const s = slopeAt(g, x, y, 1);
    if (s > top) { top = s; best = [x, y]; }
  }
  return { spot: best, slope: top };
}
