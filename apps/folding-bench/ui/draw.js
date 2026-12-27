// Pure drawing for the flat sheet: the crease pattern you edit, the flat-folded
// result, and the explanation of a single point. Diagram conventions follow
// origami books: valley dashed (blue), mountain dash-dot (red).

import { apply } from '../engine/analyze.js';

export const INK = { M: '#c02b2b', V: '#2253c9', G: '#8b8679', edge: '#6e6656', paper: '#f7f2e6', grid: 'rgba(110, 100, 80, 0.16)' };

/** Where the sheet sits on a canvas of this size, leaving `reserve` clear on top. */
export function viewport(width, height, outline, reserve = 0, foot = 0) {
  const xs = outline.map((p) => p[0]), ys = outline.map((p) => p[1]);
  const w = Math.max(...xs) - Math.min(...xs), h = Math.max(...ys) - Math.min(...ys);
  const pad = 18;
  const scale = Math.min((width - pad * 2) / w, (height - reserve - foot - pad * 2) / h);
  const x0 = width / 2 - (Math.min(...xs) + w / 2) * scale;
  const y0 = (height + reserve - foot) / 2 - (Math.min(...ys) + h / 2) * scale;
  return {
    scale,
    toScreen: ([x, y]) => [x0 + x * scale, y0 + y * scale],
    toPaper: ([x, y]) => [(x - x0) / scale, (y - y0) / scale],
  };
}

function path(ctx, pts) {
  ctx.beginPath();
  pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
  ctx.closePath();
}

export function creaseStyle(ctx, t, width = 2.4) {
  ctx.strokeStyle = INK[t];
  ctx.lineWidth = t === 'G' ? width * 0.6 : width;
  ctx.setLineDash(t === 'V' ? [9, 5] : t === 'M' ? [12, 4, 2.5, 4] : []);
}

function segment(ctx, a, b) {
  ctx.beginPath();
  ctx.moveTo(a[0], a[1]);
  ctx.lineTo(b[0], b[1]);
  ctx.stroke();
}

/**
 * s = { outline, creases, grid, points (vertex verdicts or []), explain,
 *   selected: [creases], picks: [{ point } | { line }], preview: [{a,b,t}], cursor }
 */
export function paintPattern(ctx, width, height, s) {
  const view = viewport(width, height, s.outline, s.reserve, s.foot);
  const S = view.toScreen;
  ctx.clearRect(0, 0, width, height);
  ctx.setLineDash([]);
  ctx.lineCap = 'round';

  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.22)';
  ctx.shadowBlur = 14;
  ctx.shadowOffsetY = 4;
  path(ctx, s.outline.map(S));
  ctx.fillStyle = INK.paper;
  ctx.fill();
  ctx.restore();

  if (s.grid) {
    ctx.save();
    path(ctx, s.outline.map(S));
    ctx.clip();
    ctx.strokeStyle = INK.grid;
    ctx.lineWidth = 1;
    for (let i = 1; i < s.grid; i++) {
      segment(ctx, S([i / s.grid, 0]), S([i / s.grid, 1]));
      segment(ctx, S([0, i / s.grid]), S([1, i / s.grid]));
    }
    ctx.restore();
  }

  if (s.explain) paintSectors(ctx, view, s.explain);

  path(ctx, s.outline.map(S));
  ctx.strokeStyle = INK.edge;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Where the paper would land, while a crease is being drawn.
  if (s.ghost?.length) {
    ctx.beginPath();
    for (const [a, b, c] of s.ghost.map((tri) => tri.map(S))) {
      const turn = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
      const [p, q] = turn > 0 ? [b, c] : [c, b];
      ctx.moveTo(a[0], a[1]);
      ctx.lineTo(p[0], p[1]);
      ctx.lineTo(q[0], q[1]);
      ctx.closePath();
    }
    ctx.fillStyle = 'rgba(214, 90, 60, 0.3)';
    ctx.fill();
  }

  for (const c of s.selected ?? []) {
    ctx.setLineDash([]);
    ctx.strokeStyle = 'rgba(235, 180, 30, 0.65)';
    ctx.lineWidth = 10;
    segment(ctx, S(c.a), S(c.b));
  }
  for (const c of s.creases) {
    if (c.lock) {
      ctx.setLineDash([]);
      ctx.strokeStyle = 'rgba(80, 70, 50, 0.22)';
      ctx.lineWidth = 8;
      segment(ctx, S(c.a), S(c.b));
    }
    creaseStyle(ctx, c.t);
    segment(ctx, S(c.a), S(c.b));
  }
  ctx.setLineDash([]);
  ctx.font = '600 11px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  // Angle labels, unless there are so many they would bury the pattern.
  const odd = s.creases.filter((c) => c.t !== 'G' && c.deg !== 180);
  for (const c of odd.length > 14 && !s.angles ? [] : odd) {
    if (Math.hypot(c.a[0] - c.b[0], c.a[1] - c.b[1]) * view.scale < 30) continue;
    const m = S([(c.a[0] + c.b[0]) / 2, (c.a[1] + c.b[1]) / 2]);
    ctx.fillStyle = INK.paper;
    ctx.fillRect(m[0] - 13, m[1] - 7, 26, 14);
    ctx.fillStyle = INK[c.t];
    ctx.fillText(`${Math.round(c.deg)}°`, m[0], m[1] + 0.5);
  }

  // A numbered disc on creases that wait for a later turn.
  for (const c of s.creases) {
    if (!(c.turn > 1) || Math.hypot(c.a[0] - c.b[0], c.a[1] - c.b[1]) * view.scale < 30) continue;
    const m = S([c.a[0] + (c.b[0] - c.a[0]) * 0.3, c.a[1] + (c.b[1] - c.a[1]) * 0.3]);
    ctx.beginPath();
    ctx.arc(m[0], m[1], 8, 0, Math.PI * 2);
    ctx.fillStyle = INK.paper;
    ctx.fill();
    ctx.strokeStyle = INK[c.t];
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = INK[c.t];
    ctx.fillText(String(c.turn), m[0], m[1] + 0.5);
  }

  for (const v of s.points ?? []) {
    const p = S(v.p);
    ctx.beginPath();
    ctx.arc(p[0], p[1], v.ok ? 3.5 : 7, 0, Math.PI * 2);
    ctx.fillStyle = v.ok ? '#1d8a55' : '#e0402f';
    ctx.fill();
    if (!v.ok) {
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }

  for (const line of s.preview ?? []) {
    creaseStyle(ctx, line.t, 2);
    ctx.globalAlpha = 0.65;
    segment(ctx, S(line.a), S(line.b));
    ctx.globalAlpha = 1;
  }
  ctx.setLineDash([]);
  for (const pick of s.picks ?? []) {
    if (pick.line) {
      ctx.strokeStyle = 'rgba(235, 160, 20, 0.85)';
      ctx.lineWidth = 6;
      segment(ctx, S(pick.line[0]), S(pick.line[1]));
    }
    if (pick.point) ring(ctx, S(pick.point), 8, '#e59a0c');
  }
  if (s.cursor) ring(ctx, S(s.cursor.p), s.cursor.kind === 'free' ? 4 : 9, s.cursor.kind === 'free' ? INK.edge : '#e59a0c');
  return view;
}

function ring(ctx, p, r, colour) {
  ctx.setLineDash([]);
  ctx.beginPath();
  ctx.arc(p[0], p[1], r, 0, Math.PI * 2);
  ctx.strokeStyle = colour;
  ctx.lineWidth = 2.5;
  ctx.stroke();
}

/** Shade every other angle round a point and write each one in. */
function paintSectors(ctx, view, v) {
  const p = view.toScreen(v.p);
  const radius = Math.min(64, view.scale * 0.17);
  v.rays.forEach((ray, i) => {
    // Ray angles are counter-clockwise; the canvas turns the other way.
    const from = -ray.angle;
    const sweep = (v.sectors[i] * Math.PI) / 180;
    ctx.beginPath();
    ctx.moveTo(p[0], p[1]);
    ctx.arc(p[0], p[1], radius, from, from - sweep, true);
    ctx.closePath();
    ctx.fillStyle = i % 2 ? 'rgba(235, 160, 20, 0.34)' : 'rgba(60, 150, 140, 0.34)';
    ctx.fill();
  });
  ctx.font = '700 12px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  v.rays.forEach((ray, i) => {
    const mid = -ray.angle - (v.sectors[i] * Math.PI) / 360;
    ctx.fillStyle = i % 2 ? '#8a5a00' : '#14675e';
    ctx.fillText(`${Math.round(v.sectors[i] * 10) / 10}°`, p[0] + Math.cos(mid) * radius * 0.72, p[1] + Math.sin(mid) * radius * 0.72);
  });
}

/** The sheet pressed flat, each layer see-through so you can count them. */
export function paintFlat(ctx, width, height, { outline, mesh, fold, paper, backing = '#f4eedd' }) {
  const shapes = mesh.tris.map((tri, t) => tri.map((i) => apply(fold.motion[t], mesh.nodes[i])));
  const all = shapes.flat().concat(outline);
  const xs = all.map((p) => p[0]), ys = all.map((p) => p[1]);
  const box = [[Math.min(...xs), Math.min(...ys)], [Math.max(...xs), Math.min(...ys)], [Math.max(...xs), Math.max(...ys)], [Math.min(...xs), Math.max(...ys)]];
  const view = viewport(width, height, box);
  const S = view.toScreen;
  ctx.clearRect(0, 0, width, height);
  ctx.setLineDash([5, 5]);
  path(ctx, outline.map(S));
  ctx.strokeStyle = INK.edge;
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.setLineDash([]);

  // Triangles of one face go down in one fill, so only real layers darken.
  const faces = new Map();
  shapes.forEach((s, t) => {
    if (!faces.has(mesh.faces[t])) faces.set(mesh.faces[t], { tris: [], flipped: fold.flipped[t] });
    faces.get(mesh.faces[t]).tris.push(s.map(S));
  });
  for (const face of faces.values()) {
    ctx.beginPath();
    for (const [a, b, c] of face.tris) {
      const turn = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
      const [p, q] = turn > 0 ? [b, c] : [c, b];
      ctx.moveTo(a[0], a[1]);
      ctx.lineTo(p[0], p[1]);
      ctx.lineTo(q[0], q[1]);
      ctx.closePath();
    }
    ctx.globalAlpha = 0.55;
    ctx.fillStyle = face.flipped ? backing : paper;
    ctx.fill();
    ctx.globalAlpha = 1;
  }
  ctx.strokeStyle = 'rgba(40, 24, 10, 0.75)';
  ctx.lineWidth = 1.4;
  for (const e of mesh.edges) {
    if (e.crease < 0 && e.tris.length === 2) continue;
    const m = fold.motion[e.tris[0]];
    segment(ctx, S(apply(m, mesh.nodes[e.a])), S(apply(m, mesh.nodes[e.b])));
  }
}
