// The two views of the same ground: the flat map and the solid land.
import { contours, heightAt, inward, isDepression } from './terrain.js';
import { drawLine, drawSymbol } from './symbols.js';

export const INDEX_EVERY = 5; // every fifth line is bold and labelled
const cache = new WeakMap();

function linesAt(g, level) {
  let byLevel = cache.get(g);
  if (!byLevel) cache.set(g, (byLevel = new Map()));
  if (!byLevel.has(level)) byLevel.set(level, contours(g, level).map((l) => ({ ...l, hollow: isDepression(g, l, level) })));
  return byLevel.get(level);
}

export const feet = (v) => `${Math.round(v).toLocaleString('en-US')} ft`;

function fit(canvas) {
  const w = canvas.clientWidth, h = canvas.clientHeight, dpr = Math.min(devicePixelRatio || 1, 2);
  const pw = Math.round(w * dpr), ph = Math.round(h * dpr);
  if (canvas.width !== pw || canvas.height !== ph) { canvas.width = pw; canvas.height = ph; }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  return { ctx, size: w, w, h };
}

function trace(ctx, points, s) {
  ctx.beginPath();
  points.forEach(([x, y], i) => ctx[i ? 'lineTo' : 'moveTo'](x * s, y * s));
  ctx.stroke();
}

let layer, water; // made on first use, so tests can load the chapters
/** A colour wash over the cells of a 0/1 mask. */
function paintMask(g, mask, rgba) {
  layer ??= document.createElement('canvas');
  layer.width = layer.height = g.n;
  const ctx = layer.getContext('2d'), img = ctx.createImageData(g.n, g.n);
  for (let k = 0; k < mask.length; k++) if (mask[k]) img.data.set(rgba, k * 4);
  ctx.putImageData(img, 0, 0);
  return layer;
}

function paintWater(g, level) {
  const R = 260;
  water ??= document.createElement('canvas');
  water.width = water.height = R;
  const ctx = water.getContext('2d'), img = ctx.createImageData(R, R);
  for (let y = 0; y < R; y++) {
    for (let x = 0; x < R; x++) {
      const under = level - heightAt(g, (x / (R - 1)) * (g.n - 1), (y / (R - 1)) * (g.n - 1));
      if (under <= 0) continue;
      img.data.set([86, 150, 214, Math.min(235, 150 + under / 4)], (y * R + x) * 4);
    }
  }
  ctx.putImageData(img, 0, 0);
  return water;
}

/** view: { levels, interval, water, marks: [{x, y, label, tone}], cut: [a, b] } */
export function drawMap(canvas, g, view) {
  const { ctx, size } = fit(canvas), s = size / (g.n - 1);
  ctx.fillStyle = '#f6f1e2';
  ctx.fillRect(0, 0, size, size);
  if (view.woods) ctx.drawImage(paintMask(g, view.woods, [168, 205, 150, 190]), 0, 0, size, size);
  if (view.water != null) ctx.drawImage(paintWater(g, view.water), 0, 0, size, size);
  if (view.shade) ctx.drawImage(paintMask(g, view.shade, [40, 120, 200, 110]), 0, 0, size, size);
  ctx.lineJoin = 'round';
  const labels = [];
  for (const level of view.levels) {
    const index = level % (view.interval * INDEX_EVERY) === 0;
    ctx.strokeStyle = '#9a6b3a';
    ctx.lineWidth = index ? 2 : 0.9;
    let longest = null;
    for (const line of linesAt(g, level)) {
      trace(ctx, line.points, s);
      if (!longest || line.points.length > longest.points.length) longest = line;
      if (!line.hollow) continue;
      ctx.lineWidth = 1;
      for (let i = 0; i + 1 < line.points.length; i += 3) {
        const { mid, dir } = inward(line.points, i);
        trace(ctx, [mid, [mid[0] + (dir[0] * 5) / s, mid[1] + (dir[1] * 5) / s]], s);
      }
      ctx.lineWidth = index ? 2 : 0.9;
    }
    if (index && longest) labels.push([longest.points[Math.floor(longest.points.length * 0.3)], level]);
  }
  if (view.water != null) {
    ctx.strokeStyle = '#0b3d78';
    ctx.lineWidth = 2.5;
    for (const line of linesAt(g, view.water)) trace(ctx, line.points, s);
  }
  if (view.ghost) {
    ctx.strokeStyle = '#c2362f';
    ctx.lineWidth = 1.6;
    ctx.setLineDash([5, 3]);
    for (const level of view.ghost.levels) for (const line of linesAt(view.ghost.grid, level)) trace(ctx, line.points, size / (view.ghost.grid.n - 1));
    ctx.setLineDash([]);
  }
  ctx.font = '600 11px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const placed = [];
  for (const [[x, y], level] of labels.reverse()) {
    const text = String(level), w = ctx.measureText(text).width + 6;
    const cx = Math.min(size - w / 2, Math.max(w / 2, x * s)), cy = Math.min(size - 8, Math.max(8, y * s));
    if (placed.some(([px, py]) => Math.abs(px - cx) < w && Math.abs(py - cy) < 15)) continue; // no piled-up numbers
    placed.push([cx, cy]);
    ctx.fillStyle = '#f6f1e2';
    ctx.fillRect(cx - w / 2, cy - 7, w, 14);
    ctx.fillStyle = '#6e4a22';
    ctx.fillText(text, cx, cy);
  }
  if (view.cut) {
    ctx.strokeStyle = '#c2362f';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 4]);
    trace(ctx, view.cut, s);
    ctx.setLineDash([]);
  }
  const px = (pts) => pts.map(([x, y]) => [x * s, y * s]);
  for (const sym of view.symbols ?? []) {
    if (sym.pts) drawLine(ctx, sym.type, px(sym.pts));
    else drawSymbol(ctx, sym.type, sym.x * s, sym.y * s);
  }
  for (const p of view.paths ?? []) {
    ctx.strokeStyle = p.color;
    ctx.lineWidth = p.width ?? 2;
    ctx.setLineDash(p.dash ?? []);
    trace(ctx, p.pts, s);
    ctx.setLineDash([]);
  }
  for (const t of view.texts ?? []) {
    ctx.font = '700 11px system-ui, sans-serif';
    ctx.fillStyle = t.color ?? '#1d4e89';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(t.text, Math.min(size - 12, Math.max(12, t.x * s)), Math.min(size - 8, Math.max(8, t.y * s)));
  }
  if (view.ring) {
    ctx.beginPath();
    ctx.arc(view.ring.x * s, view.ring.y * s, view.ring.r * s, 0, Math.PI * 2);
    ctx.strokeStyle = '#c2362f';
    ctx.lineWidth = 3;
    ctx.stroke();
  }
  if (view.dial) protractor(ctx, view.dial.x * s, view.dial.y * s, size);
  for (const m of view.marks ?? []) pin(ctx, m.x * s, m.y * s, m);
  scaleBar(ctx, size, g);
}

function protractor(ctx, x, y, size) {
  const r = size * 0.16;
  ctx.strokeStyle = ctx.fillStyle = '#333';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.font = '700 10px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let deg = 0; deg < 360; deg += 5) {
    const a = (deg * Math.PI) / 180, dx = Math.sin(a), dy = -Math.cos(a), major = deg % 90 === 0, long = major ? 9 : deg % 30 === 0 ? 7 : 4;
    ctx.beginPath();
    ctx.moveTo(x + dx * r, y + dy * r);
    ctx.lineTo(x + dx * (r - long), y + dy * (r - long));
    ctx.stroke();
    if (major) ctx.fillText(deg || 'N 0', x + dx * (r + 13), y + dy * (r + 11));
  }
}

function pin(ctx, x, y, { label = '', tone = '#c2362f' }) {
  ctx.beginPath();
  ctx.arc(x, y, label ? 11 : 6, 0, Math.PI * 2);
  ctx.fillStyle = tone;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#fff';
  ctx.stroke();
  ctx.fillStyle = '#fff';
  ctx.font = '700 12px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, x, y + 0.5);
}

function scaleBar(ctx, size, g) {
  const w = (1000 / g.sizeFt) * size, x = 10, y = size - 12;
  ctx.fillStyle = 'rgb(246 241 226 / 0.9)';
  ctx.fillRect(x - 6, y - 18, w + 12, 26);
  ctx.fillStyle = '#333';
  ctx.fillRect(x, y - 1, w, 3);
  ctx.fillRect(x, y - 5, 2, 9);
  ctx.fillRect(x + w - 2, y - 5, 2, 9);
  ctx.font = '600 10px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText('1,000 ft', x + w / 2, y - 7);
  ctx.textAlign = 'right';
  ctx.fillText('N ↑', size - 8, 14);
}

/** Where a click on the map canvas lands, in grid cells. */
export function mapSpot(canvas, g, event) {
  const r = canvas.getBoundingClientRect();
  return [((event.clientX - r.left) / r.width) * (g.n - 1), ((event.clientY - r.top) / r.height) * (g.n - 1)];
}

/** A symbol shown large, for the symbol cards. */
export function drawCard(canvas, type, isLine) {
  const { ctx, w, h } = fit(canvas);
  ctx.fillStyle = '#f6f1e2';
  ctx.fillRect(0, 0, w, h);
  ctx.save();
  ctx.translate(w / 2, h / 2);
  ctx.scale(3, 3);
  if (isLine) drawLine(ctx, type, [[-w / 7, 8], [-w / 20, -6], [w / 20, 5], [w / 7, -8]]);
  else drawSymbol(ctx, type, 0, 0);
  ctx.restore();
}

export const STRETCH = 1.5; // heights are drawn taller than life, and the view says so
const STEP = 2; // the solid view draws every second height

const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const TINTS = [[86, 128, 74], [146, 160, 92], [190, 162, 112], [168, 132, 104], [206, 196, 184]];
function tint(t) {
  const k = Math.min(TINTS.length - 2, Math.floor(t * (TINTS.length - 1)));
  return mix(TINTS[k], TINTS[k + 1], t * (TINTS.length - 1) - k);
}

export function drawLand(canvas, g, view, turn) {
  const { ctx, w, h } = fit(canvas);
  const c = (g.n - 1) / 2, cos = Math.cos(turn), sin = Math.sin(turn), tilt = 0.62;
  const rise = STRETCH / g.cellFt, up = Math.cos(Math.asin(tilt));
  const relief = (g.max - g.min) * rise * up;
  // Fits the turned square and its full height at any angle.
  const s = Math.min(w / ((g.n - 1) * 1.43), (h - 8) / ((g.n - 1) * 1.43 * tilt + relief));
  const ox = w / 2, oy = (h + relief * s) / 2;
  const project = ([x, y, z]) => {
    const X = x - c, Y = y - c;
    return [ox + (X * cos - Y * sin) * s, oy + ((X * sin + Y * cos) * tilt - (z - g.min) * rise * up) * s];
  };
  const fill = (pts, color) => {
    ctx.beginPath();
    pts.forEach((p, i) => ctx[i ? 'lineTo' : 'moveTo'](...project(p)));
    ctx.closePath();
    ctx.fillStyle = ctx.strokeStyle = color;
    ctx.fill();
    ctx.lineWidth = 0.7;
    ctx.stroke();
  };
  const cells = [];
  for (let j = 0; j + STEP < g.n; j += STEP) {
    for (let i = 0; i + STEP < g.n; i += STEP) cells.push([(i + STEP / 2 - c) * sin + (j + STEP / 2 - c) * cos, i, j]);
  }
  cells.sort((a, b) => a[0] - b[0]); // far to near
  const at = (i, j) => [i, j, g.z[j * g.n + i]];
  const lines = view.levels;
  for (const [, i, j] of cells) {
    const a = at(i, j), b = at(i + STEP, j), d = at(i + STEP, j + STEP), e = at(i, j + STEP);
    const tris = [[a, b, d], [a, d, e]];
    if ((tris[0][0][0] * sin + j * cos) > 0 && cos < 0) tris.reverse();
    for (const tri of tris) {
      const [p, q, r] = tri;
      const ux = q[0] - p[0], uy = q[1] - p[1], uz = (q[2] - p[2]) * rise, vx = r[0] - p[0], vy = r[1] - p[1], vz = (r[2] - p[2]) * rise;
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const len = Math.hypot(nx, ny, nz) * Math.sign(nz || 1);
      nx /= len; ny /= len; nz /= len;
      const light = Math.max(0, -nx * 0.55 - ny * 0.55 + nz * 0.63);
      const base = tint(((p[2] + q[2] + r[2]) / 3 - g.min) / (g.max - g.min));
      fill(tri, `rgb(${base.map((v) => Math.round(v * (0.45 + 0.65 * light))).join(' ')})`);
      for (const level of lines) stroke(tri, level, level % (view.interval * INDEX_EVERY) === 0 ? 1.6 : 0.8, '#4a2c12');
      if (view.water == null) continue;
      const under = [];
      for (let k = 0; k < 3; k++) {
        const v = tri[k], w = tri[(k + 1) % 3];
        if (v[2] < view.water) under.push([v[0], v[1], view.water]);
        if ((v[2] < view.water) !== (w[2] < view.water)) {
          const t = (view.water - v[2]) / (w[2] - v[2]);
          under.push([v[0] + (w[0] - v[0]) * t, v[1] + (w[1] - v[1]) * t, view.water]);
        }
      }
      if (under.length > 2) fill(under, 'rgb(72 138 206)');
      stroke(tri, view.water, 2.2, '#0b3d78');
    }
  }
  function stroke(tri, level, width, color) {
    const hit = [];
    for (let k = 0; k < 3; k++) {
      const v = tri[k], w = tri[(k + 1) % 3];
      if ((v[2] > level) === (w[2] > level)) continue;
      const t = (level - v[2]) / (w[2] - v[2]);
      hit.push([v[0] + (w[0] - v[0]) * t, v[1] + (w[1] - v[1]) * t, level]);
    }
    if (hit.length !== 2) return;
    ctx.beginPath();
    ctx.moveTo(...project(hit[0]));
    ctx.lineTo(...project(hit[1]));
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
  }
  const drape = (pts, color, width) => {
    ctx.beginPath();
    pts.forEach(([x, y], i) => ctx[i ? 'lineTo' : 'moveTo'](...project([x, y, heightAt(g, x, y)])));
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
  };
  for (const p of view.paths ?? []) drape(p.pts, p.color, p.width ?? 2);
  if (view.ring) drape(Array.from({ length: 33 }, (_, i) => [view.ring.x + view.ring.r * Math.cos((i * Math.PI) / 16), view.ring.y + view.ring.r * Math.sin((i * Math.PI) / 16)]), '#e5261c', 3);
  for (const m of view.marks ?? []) {
    const [x, y] = project([m.x, m.y, heightAt(g, m.x, m.y)]);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x, y - 18);
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#111';
    ctx.stroke();
    pin(ctx, x, y - 24, m);
  }
  compass(ctx, w - 24, 26, Math.atan2(-cos * tilt, sin), getComputedStyle(canvas).color);
}

/** A needle that points to north as the land turns. */
function compass(ctx, x, y, angle, color) {
  const dx = Math.cos(angle), dy = Math.sin(angle);
  ctx.strokeStyle = ctx.fillStyle = color;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x - dx * 9, y - dy * 9);
  ctx.lineTo(x + dx * 6, y + dy * 6);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(x + dx * 14, y + dy * 14, 7, 0, Math.PI * 2);
  ctx.fillStyle = '#c2362f';
  ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.font = '700 9px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('N', x + dx * 14, y + dy * 14 + 0.5);
  ctx.textBaseline = 'alphabetic';
}

/** A side view of the ground along a line. */
export function drawProfile(canvas, walk, caption, range) {
  const w = canvas.clientWidth, h = canvas.clientHeight, dpr = Math.min(devicePixelRatio || 1, 2);
  canvas.width = w * dpr;
  canvas.height = h * dpr;
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const zs = walk.map((p) => p.z), lo = range?.lo ?? Math.min(...zs), hi = range?.hi ?? Math.max(...zs);
  const x = (ft) => (ft / walk.at(-1).ft) * w, y = (z) => h - 8 - ((z - lo) / (hi - lo || 1)) * (h - 24);
  ctx.beginPath();
  ctx.moveTo(0, h);
  for (const p of walk) ctx.lineTo(x(p.ft), y(p.z));
  ctx.lineTo(w, h);
  ctx.fillStyle = 'rgb(154 107 58 / 0.35)';
  ctx.fill();
  ctx.beginPath();
  walk.forEach((p, i) => ctx[i ? 'lineTo' : 'moveTo'](x(p.ft), y(p.z)));
  ctx.strokeStyle = '#c2362f';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = getComputedStyle(canvas).color;
  ctx.font = '600 11px system-ui, sans-serif';
  if (!range) ctx.fillText(feet(hi), 4, 12);
  ctx.textAlign = 'right';
  ctx.fillText(caption ?? `${feet(walk.at(-1).ft)} across`, w - 4, h - 4);
}
