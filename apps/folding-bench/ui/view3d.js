// Draws the folded paper on a 2D canvas: triangles far to near, two-sided paper,
// creases, a soft shadow, and optionally where the paper is under strain or how
// it gives under a load. `render` is pure drawing; `orbit` adds
// the camera and touch.

import { paintPieces } from './order.js';

export const CAMERA = { yaw: -0.55, pitch: 0.82, zoom: 1 };

const hexRGB = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const rgb = (c, k) => `rgb(${c.map((v) => Math.max(0, Math.min(255, Math.round(v * k)))).join(',')})`;
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

function basis({ yaw, pitch }) {
  const dir = [Math.cos(pitch) * Math.sin(yaw), -Math.cos(pitch) * Math.cos(yaw), Math.sin(pitch)];
  const right = [Math.cos(yaw), Math.sin(yaw), 0];
  const up = [
    right[1] * -dir[2] - right[2] * -dir[1],
    right[2] * -dir[0] - right[0] * -dir[2],
    right[0] * -dir[1] - right[1] * -dir[0],
  ];
  return { dir, right, up };
}

const unit = (v) => {
  const l = Math.hypot(...v) || 1;
  return v.map((x) => x / l);
};

/**
 * scene = { mesh, X, centre, camera, paper: '#rrggbb', backing: '#rrggbb',
 *   creases: bool, stress: Float per triangle | null, load: { supports, loaded, down } | null }
 */
export function render(ctx, width, height, scene) {
  const { mesh, X, camera, centre } = scene;
  const { dir, right, up } = basis(camera);
  const scale = Math.min(width, height * 1.15) * 0.7 * camera.zoom;
  const far = 3.2;
  const N = mesh.nodes.length;
  const sx = new Float32Array(N), sy = new Float32Array(N), depth = new Float32Array(N), flatU = new Float32Array(N), flatV = new Float32Array(N);
  const project = (x, y, z) => {
    const px = x - centre[0], py = y - centre[1], pz = z - centre[2];
    const u = px * right[0] + py * right[1] + pz * right[2];
    const v = px * up[0] + py * up[1] + pz * up[2];
    const w = px * dir[0] + py * dir[1] + pz * dir[2];
    const s = far / (far - w);
    return [width / 2 + u * s * scale, height / 2 - v * s * scale, w, u, v];
  };
  let floor = Infinity;
  for (let i = 0; i < N; i++) {
    const p = project(X[i * 3], X[i * 3 + 1], X[i * 3 + 2]);
    [sx[i], sy[i], depth[i], flatU[i], flatV[i]] = p;
    floor = Math.min(floor, X[i * 3 + 2]);
  }

  ctx.clearRect(0, 0, width, height);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // Shadow on the table, seen only from above.
  if (dir[2] > 0.05) {
    const z = Math.min(floor, scene.table ?? floor) - 0.06;
    const shade = [];
    for (let i = 0; i < N; i++) shade.push(project(X[i * 3] + 0.03, X[i * 3 + 1] - 0.03, z));
    ctx.beginPath();
    for (const [a, b, c] of mesh.tris) {
      // All wound the same way, so overlaps fill once.
      const A = shade[a], B = shade[b], C = shade[c];
      const turn = (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0]);
      const [P, Q] = turn > 0 ? [B, C] : [C, B];
      ctx.moveTo(A[0], A[1]);
      ctx.lineTo(P[0], P[1]);
      ctx.lineTo(Q[0], Q[1]);
      ctx.closePath();
    }
    ctx.fillStyle = 'rgba(20, 16, 8, 0.16)';
    ctx.fill();
  }

  if (scene.load) drawSupports(ctx, scene, project);

  const paper = hexRGB(scene.paper);
  const backing = hexRGB(scene.backing ?? '#f4eedd');
  const light = unit([right[0] * -0.35 + up[0] * 0.55 + dir[0], right[1] * -0.35 + up[1] * 0.55 + dir[1], right[2] * -0.35 + up[2] * 0.55 + dir[2]]);
  const near = depth.map((w) => 1 / (far - w));
  const order = paintPieces(mesh.tris, sx, sy, near);
  const edgeOf = new Map();
  for (const e of mesh.edges) {
    if (e.crease < 0 && e.tris.length === 2) continue;
    for (const t of e.tris) {
      if (!edgeOf.has(t)) edgeOf.set(t, []);
      edgeOf.get(t).push(e);
    }
  }
  const line = Math.max(1, scale * 0.0035);
  for (const { t, at } of order) {
    const [a, b, c] = mesh.tris[t];
    const u = [X[b * 3] - X[a * 3], X[b * 3 + 1] - X[a * 3 + 1], X[b * 3 + 2] - X[a * 3 + 2]];
    const v = [X[c * 3] - X[a * 3], X[c * 3 + 1] - X[a * 3 + 1], X[c * 3 + 2] - X[a * 3 + 2]];
    const n = unit([u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]);
    const front = (flatU[b] - flatU[a]) * (flatV[c] - flatV[a]) - (flatV[b] - flatV[a]) * (flatU[c] - flatU[a]) > 0;
    const facing = front ? n : n.map((x) => -x);
    const lambert = Math.max(0, facing[0] * light[0] + facing[1] * light[1] + facing[2] * light[2]);
    let base = front ? paper : backing;
    if (scene.stress) {
      const s = Math.min(1, scene.stress[t]);
      const calm = [120, 170, 140], warm = [240, 190, 60], hot = [205, 45, 40];
      base = s < 0.5 ? mix(calm, warm, s * 2) : mix(warm, hot, s * 2 - 1);
    }
    const colour = rgb(base, front || scene.stress ? 0.62 + 0.44 * lambert : 0.78 + 0.24 * lambert);
    ctx.beginPath();
    ctx.moveTo(at[0][0], at[0][1]);
    ctx.lineTo(at[1][0], at[1][1]);
    ctx.lineTo(at[2][0], at[2][1]);
    ctx.closePath();
    ctx.fillStyle = colour;
    ctx.fill();
    // A hair of the same colour hides the seams between triangles.
    ctx.strokeStyle = colour;
    ctx.lineWidth = 0.8;
    ctx.stroke();
    for (const e of edgeOf.get(t) ?? []) {
      const rim = e.tris.length === 1;
      if (!rim && !scene.creases) continue;
      const kind = rim ? null : mesh.folds[e.crease].t;
      // The part of this edge that runs along the piece: the corners opposite it are zero.
      const opposite = mesh.tris[t].findIndex((i) => i !== e.a && i !== e.b);
      const on = at.filter((corner) => corner[3 + opposite] < 1e-9);
      if (on.length !== 2) continue;
      ctx.beginPath();
      ctx.moveTo(on[0][0], on[0][1]);
      ctx.lineTo(on[1][0], on[1][1]);
      ctx.strokeStyle = rim ? 'rgba(40, 24, 10, 0.55)' : kind === 'M' ? 'rgba(120, 20, 20, 0.7)' : 'rgba(20, 40, 130, 0.7)';
      ctx.lineWidth = rim ? line : line * 1.15;
      ctx.stroke();
    }
  }

  if (scene.load) drawArrows(ctx, scene, project, scale);
}

/** A block under each end of the sheet. */
function drawSupports(ctx, { X, load }, project) {
  const groups = [[], []];
  const at = load.supports.map((i) => [X[i * 3], X[i * 3 + 1], X[i * 3 + 2], load.ends[i]]);
  for (const p of at) groups[p[3]].push(p);
  for (const group of groups) {
    if (!group.length) continue;
    const xs = group.map((p) => p[0]), ys = group.map((p) => p[1]);
    const top = Math.min(...group.map((p) => p[2])) - 0.008;
    const box = [Math.min(...xs) - 0.03, Math.max(...xs) + 0.03, Math.min(...ys) - 0.04, Math.max(...ys) + 0.04];
    const corner = (i, j, z) => project(box[i], box[2 + j], z);
    const faces = [
      [corner(0, 0, top), corner(1, 0, top), corner(1, 0, top - 0.2), corner(0, 0, top - 0.2)],
      [corner(1, 0, top), corner(1, 1, top), corner(1, 1, top - 0.2), corner(1, 0, top - 0.2)],
      [corner(0, 0, top), corner(0, 1, top), corner(0, 1, top - 0.2), corner(0, 0, top - 0.2)],
      [corner(0, 0, top), corner(1, 0, top), corner(1, 1, top), corner(0, 1, top)],
    ];
    faces.forEach((face, k) => {
      ctx.beginPath();
      face.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
      ctx.closePath();
      ctx.fillStyle = k === 3 ? '#b9bec7' : '#8d94a0';
      ctx.strokeStyle = '#5f6672';
      ctx.lineWidth = 1;
      ctx.fill();
      ctx.stroke();
    });
  }
}

function drawArrows(ctx, { X, load }, project, scale) {
  const pts = load.loaded.map((i) => [X[i * 3], X[i * 3 + 1], X[i * 3 + 2]]);
  const mean = [0, 1, 2].map((k) => pts.reduce((s, p) => s + p[k], 0) / pts.length);
  const top = Math.max(...pts.map((p) => p[2]));
  const ys = pts.map((p) => p[1]);
  const lo = Math.min(...ys), hi = Math.max(...ys);
  for (const f of [0.15, 0.5, 0.85]) {
    const y = lo + (hi - lo) * f;
    const from = project(mean[0], y, top + 0.2);
    const to = project(mean[0], y, top + 0.04);
    const dx = to[0] - from[0], dy = to[1] - from[1];
    const len = Math.hypot(dx, dy) || 1;
    const head = scale * 0.045;
    const wide = Math.max(3, scale * 0.012);
    // A pale rim first, so the arrow reads against any paper colour.
    for (const [colour, extra] of [['#ffffff', 3.5], ['#1d1f24', 0]]) {
      ctx.strokeStyle = ctx.fillStyle = colour;
      ctx.lineWidth = wide + extra;
      ctx.beginPath();
      ctx.moveTo(from[0], from[1]);
      ctx.lineTo(to[0] - (dx / len) * head, to[1] - (dy / len) * head);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(to[0], to[1]);
      ctx.lineTo(to[0] - (dx / len) * head - (dy / len) * head * 0.6, to[1] - (dy / len) * head + (dx / len) * head * 0.6);
      ctx.lineTo(to[0] - (dx / len) * head + (dy / len) * head * 0.6, to[1] - (dy / len) * head - (dx / len) * head * 0.6);
      ctx.closePath();
      ctx.lineWidth = extra;
      if (extra) ctx.stroke();
      ctx.fill();
    }
  }
}

/** Match a canvas's pixels to its size on screen. Returns CSS width and height. */
export function fitCanvas(canvas) {
  const ratio = Math.min(2, globalThis.devicePixelRatio || 1);
  const width = canvas.clientWidth, height = canvas.clientHeight;
  if (!width || !height) return null;
  if (canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(height * ratio)) {
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
  }
  canvas.getContext('2d').setTransform(ratio, 0, 0, ratio, 0, 0);
  return { width, height };
}

/** One finger turns the model, two fingers or the wheel zoom. */
export function orbit(canvas, camera, changed, signal) {
  const pointers = new Map();
  let spread = 0;
  const distance = () => {
    const [a, b] = [...pointers.values()];
    return Math.hypot(a.x - b.x, a.y - b.y);
  };
  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture?.(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 2) spread = distance();
  }, { signal });
  canvas.addEventListener('pointermove', (e) => {
    const last = pointers.get(e.pointerId);
    if (!last) return;
    const dx = e.clientX - last.x, dy = e.clientY - last.y;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 2) {
      const now = distance();
      if (spread) camera.zoom = Math.max(0.4, Math.min(3, camera.zoom * (now / spread)));
      spread = now;
    } else {
      camera.yaw -= dx * 0.009;
      camera.pitch = Math.max(-1.5, Math.min(1.5, camera.pitch + dy * 0.009));
    }
    changed();
  }, { signal });
  const lift = (e) => pointers.delete(e.pointerId);
  canvas.addEventListener('pointerup', lift, { signal });
  canvas.addEventListener('pointercancel', lift, { signal });
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    camera.zoom = Math.max(0.4, Math.min(3, camera.zoom * Math.exp(-e.deltaY * 0.0015)));
    changed();
  }, { passive: false, signal });
  canvas.addEventListener('dblclick', () => {
    Object.assign(camera, CAMERA);
    changed();
  }, { signal });
}
