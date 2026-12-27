// Canvas drawing: the bench with its rays, what the eye sees, and the screen.
// Everything takes a 2D context, so it can be drawn and checked anywhere.
import { trace, surfacesOf, lensShape, sag, toWorld, extentOf, COLOURS, EYE_PUPIL, RAD } from './optics.js';
import { bundle, collectorOf, NEAR_POINT } from './analyze.js';
import { labelOf } from './catalog.js';

const BG = '#0b0f16';
const RAY = {
  plain: 'rgba(255,226,170,0.62)', tilted: 'rgba(255,150,70,0.65)',
  red: 'rgba(255,60,50,0.8)', green: 'rgba(40,230,90,0.7)', blue: 'rgba(60,110,255,0.9)',
  top: 'rgba(255,186,80,0.7)', bottom: 'rgba(80,200,255,0.7)',
};

export const halfOf = (part) => {
  if (part.type === 'lens') return lensShape(part).h;
  if (part.type === 'object') return part.h / 2;
  if (part.type === 'eye') return 12;
  return part.d / 2;
};

/** A view that frames every part, at the same scale both ways. */
export function fitView(parts, width, height, stretch = 'auto', least = 300) {
  const ends = parts.flatMap(extentOf);
  if (!ends.length) return { cx: 400, cy: 0, scale: width / 800, stretch: stretch === 'auto' ? 1 : stretch };
  const xs = ends.map((e) => e[0]);
  // A wall's foot may run off the picture: only its top matters.
  const ys = parts.flatMap((p) => (p.type === 'wall' ? extentOf(p).filter((e) => e[1] >= p.y) : extentOf(p))).map((e) => e[1]);
  const x0 = Math.min(...xs) - 60;
  const x1 = Math.max(...xs) + 60;
  const y0 = Math.min(...ys, -40) - 22;
  const y1 = Math.max(...ys, 40) + 22;
  const across = width / Math.max(x1 - x0, least);
  if (stretch === 'auto') {
    // On a small screen lenses look tiny, so use spare height to draw them taller.
    // Not with mirrors or turned parts: stretching would falsify their angles.
    const angled = parts.some((p) => p.type === 'mirror' || p.type === 'curved' || p.type === 'wall' || (p.a ?? 0) % 180 !== 0);
    stretch = angled ? 1 : Math.min(2.2, Math.max(1, height / ((y1 - y0) * across)));
  }
  const scale = Math.min(across, height / ((y1 - y0) * stretch));
  return { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, scale, stretch };
}

export const project = (view, w, h) => (x, y) => [w / 2 + (x - view.cx) * view.scale, h / 2 - (y - view.cy) * view.scale * view.stretch];
export const unproject = (view, w, h) => (px, py) => [view.cx + (px - w / 2) / view.scale, view.cy - (py - h / 2) / (view.scale * view.stretch)];

function grid(ctx, w, h, view) {
  const S = project(view, w, h);
  const U = unproject(view, w, h);
  const [x0, y1] = U(0, 0);
  const [x1, y0] = U(w, h);
  const step = view.scale > 1.6 ? 20 : view.scale > 0.55 ? 50 : 100;
  ctx.fillStyle = 'rgba(150,170,210,0.22)';
  for (let x = Math.ceil(x0 / step) * step; x <= x1; x += step) {
    for (let y = Math.ceil(y0 / step) * step; y <= y1; y += step) {
      const [px, py] = S(x, y);
      ctx.fillRect(px - 0.75, py - 0.75, 1.5, 1.5);
    }
  }
  // The optical axis and a millimetre ruler.
  ctx.strokeStyle = 'rgba(160,180,220,0.25)';
  ctx.lineWidth = 1;
  ctx.setLineDash([6, 6]);
  ctx.beginPath();
  ctx.moveTo(0, S(0, 0)[1]);
  ctx.lineTo(w, S(0, 0)[1]);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = 'rgba(150,170,210,0.55)';
  ctx.font = '10px system-ui, sans-serif';
  ctx.textAlign = 'center';
  for (let x = Math.ceil(x0 / 100) * 100; x <= x1; x += 100) {
    const [px] = S(x, 0);
    ctx.fillRect(px, h - 6, 1, 6);
    ctx.fillText(`${x}`, px, h - 9);
  }
}

/** Evenly pick up to n items. */
const some = (list, n) => (list.length <= n ? list : Array.from({ length: n }, (_, i) => list[Math.round((i * (list.length - 1)) / (n - 1))]));

/** The sources whose light is drawn. */
export function sourcesOf(scene, tilted) {
  if (scene.sky === 'object') {
    const object = scene.parts.find((p) => p.type === 'object');
    if (!object) return [];
    return [['top', 1], ['bottom', -1]].map(([tint, k]) => ({ tint, source: { kind: 'point', x: object.x, y: object.y + (k * object.h) / 2 } }));
  }
  const list = [{ tint: 'plain', source: { kind: 'star', angle: 0 } }];
  if (tilted) list.push({ tint: 'tilted', source: { kind: 'star', angle: -0.8 } });
  return list;
}

function rays(ctx, w, h, view, scene, { colours, tilted }) {
  const S = project(view, w, h);
  const U = unproject(view, w, h);
  const surfaces = surfacesOf(scene.parts);
  const left = U(0, 0)[0];
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineWidth = 1.1;
  const through = scene.sky === 'object' ? null : collectorOf(scene.parts);
  for (const { tint, source } of sourcesOf(scene, tilted)) {
    const fan = bundle(scene.parts, source, 401);
    const useful = [];
    const stray = [];
    for (const ray of fan.rays) {
      const r = trace(surfaces, ray.x, ray.y, ray.dx, ray.dy, 'green', { path: false, through });
      const lands = r.end && (r.end.kind === 'eye' || r.end.kind === 'screen') && r.optics && r.passed;
      if (lands) useful.push(ray);
      else if (source.kind === 'star' || r.optics) stray.push(ray);
    }
    const shown = [
      ...some(useful, 11).map((ray) => [ray, 1]),
      ...some(stray, useful.length ? 9 : 15).map((ray) => [ray, useful.length ? 0.3 : 0.75]),
    ];
    if (!shown.length) shown.push(...some(fan.rays, 9).map((ray) => [ray, 0.4]));
    for (const [ray, alpha] of shown) {
      for (const colour of colours ? COLOURS : ['green']) {
        const { pts } = trace(surfaces, ray.x, ray.y, ray.dx, ray.dy, colour);
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = colours ? RAY[colour] : RAY[tint];
        ctx.beginPath();
        // Starlight comes from far away: draw it from the edge of the picture.
        if (source.kind === 'star') {
          const back = Math.max(0, (pts[0][0] - left) / ray.dx);
          ctx.moveTo(...S(pts[0][0] - back * ray.dx, pts[0][1] - back * ray.dy));
          ctx.lineTo(...S(...pts[0]));
        } else ctx.moveTo(...S(...pts[0]));
        for (let i = 1; i < pts.length; i++) ctx.lineTo(...S(...pts[i]));
        ctx.stroke();
      }
    }
  }
  ctx.restore();
}

function line(ctx, S, a, b) {
  ctx.beginPath();
  ctx.moveTo(...S(...a));
  ctx.lineTo(...S(...b));
  ctx.stroke();
}

function mirror(ctx, S, part, profile, inner) {
  const h = halfOf(part);
  const pieces = inner ? [[-h, -inner], [inner, h]] : [[-h, h]];
  for (const [a, b] of pieces) {
    ctx.strokeStyle = '#dfe8f5';
    ctx.lineWidth = 3;
    ctx.beginPath();
    for (let i = 0; i <= 24; i++) {
      const v = a + ((b - a) * i) / 24;
      const p = S(...toWorld(part, profile(v) + 0.5, v));
      if (i) ctx.lineTo(...p);
      else ctx.moveTo(...p);
    }
    ctx.stroke();
    // Hatching marks the back, which reflects nothing.
    ctx.strokeStyle = 'rgba(223,232,245,0.4)';
    ctx.lineWidth = 1;
    const n = Math.max(3, Math.round((b - a) / 9));
    for (let i = 0; i <= n; i++) {
      const v = a + ((b - a) * i) / n;
      line(ctx, S, toWorld(part, profile(v) + 1, v), toWorld(part, profile(v) + 7, v - 5));
    }
  }
}

function draw(ctx, S, view, part, selected, labels, floor) {
  const h = halfOf(part);
  ctx.save();
  ctx.lineCap = 'round';
  if (selected) {
    ctx.strokeStyle = 'rgba(120,170,255,0.35)';
    ctx.lineWidth = 18;
    line(ctx, S, toWorld(part, 0, -h), toWorld(part, 0, h));
  }
  if (part.type === 'lens') {
    const g = lensShape(part);
    const face = (u, c, v) => S(...toWorld(part, u + sag(c, 0, v), v));
    ctx.beginPath();
    for (let i = 0; i <= 24; i++) {
      const p = face(-g.t / 2, g.c1, -g.h + (i * g.h) / 12);
      if (i) ctx.lineTo(...p);
      else ctx.moveTo(...p);
    }
    for (let i = 24; i >= 0; i--) ctx.lineTo(...face(g.t / 2, g.c2, -g.h + (i * g.h) / 12));
    ctx.closePath();
    const flint = part.glass === 'flint';
    ctx.fillStyle = flint ? 'rgba(190,140,255,0.28)' : 'rgba(120,200,255,0.24)';
    ctx.strokeStyle = flint ? '#c7a6ff' : '#9bd6ff';
    ctx.lineWidth = 1.4;
    ctx.fill();
    ctx.stroke();
  } else if (part.type === 'mirror') {
    mirror(ctx, S, part, () => 0, 0);
  } else if (part.type === 'curved') {
    const c = -1 / (2 * part.f);
    mirror(ctx, S, part, (v) => sag(c, part.k ?? -1, v), (part.hole ?? 0) / 2);
  } else if (part.type === 'stop') {
    ctx.strokeStyle = '#7d879b';
    ctx.lineWidth = 4;
    line(ctx, S, toWorld(part, 0, part.open / 2), toWorld(part, 0, h));
    line(ctx, S, toWorld(part, 0, -part.open / 2), toWorld(part, 0, -h));
  } else if (part.type === 'wall') {
    ctx.strokeStyle = '#b0654a';
    ctx.lineWidth = 8;
    line(ctx, S, toWorld(part, 0, -h), toWorld(part, 0, h));
  } else if (part.type === 'screen') {
    ctx.strokeStyle = '#f2f2ea';
    ctx.lineWidth = 5;
    line(ctx, S, toWorld(part, 0, -h), toWorld(part, 0, h));
  } else if (part.type === 'eye') {
    const centre = S(...toWorld(part, 11, 0));
    const r = Math.max(9, 12 * view.scale);
    ctx.beginPath();
    ctx.arc(centre[0], centre[1], r, 0, 2 * Math.PI);
    ctx.fillStyle = '#e9ecf2';
    ctx.fill();
    ctx.beginPath();
    const front = S(...toWorld(part, 11 - r / view.scale * 0.72, 0));
    ctx.arc(front[0], front[1], r * 0.48, 0, 2 * Math.PI);
    ctx.fillStyle = '#2f6fbf';
    ctx.fill();
    ctx.strokeStyle = '#0b0f16';
    ctx.lineWidth = Math.max(2, EYE_PUPIL * view.scale * 0.6);
    line(ctx, S, toWorld(part, 0, -EYE_PUPIL / 2), toWorld(part, 0, EYE_PUPIL / 2));
  } else if (part.type === 'object') {
    // A letter F, so upside down and back to front are plain to see.
    ctx.strokeStyle = '#ffd36b';
    ctx.lineWidth = 2.5;
    const tall = Math.max(part.h, 26 / (view.scale * view.stretch));
    const y0 = part.y - tall / 2;
    line(ctx, S, [part.x, y0], [part.x, y0 + tall]);
    line(ctx, S, [part.x, y0 + tall], [part.x + tall * 0.55, y0 + tall]);
    line(ctx, S, [part.x, y0 + tall * 0.55], [part.x + tall * 0.4, y0 + tall * 0.55]);
  }
  ctx.fillStyle = 'rgba(215,225,245,0.85)';
  ctx.font = '11px system-ui, sans-serif';
  ctx.textAlign = 'center';
  if (part.type !== 'wall' && (part.type !== 'eye' || part.mark)) {
    const name = part.type === 'object' ? part.name : labelOf(part);
    // Numbered to match the answer key.
    const text = part.mark ? (part.type === 'eye' ? `${part.mark}` : `${part.mark} · ${name}`) : name;
    const x = S(part.x, part.y)[0];
    let y = Math.max(S(...toWorld(part, 0, -h))[1], S(...toWorld(part, 0, h))[1]) + 15;
    const half = ctx.measureText ? ctx.measureText(text).width / 2 : text.length * 3;
    y = Math.min(y, floor);
    // Crowded labels step upwards from the bottom edge, downwards otherwise.
    const step = y + 28 > floor ? -14 : 14;
    while (labels.some(([lx, ly, lw]) => Math.abs(lx - x) < lw + half + 6 && Math.abs(ly - y) < 13)) y += step;
    labels.push([x, y, half, text]);
  }
  ctx.restore();
}

/** Where the turning handle of the selected part sits, in pixels. */
export function handleAt(view, w, h, part) {
  const S = project(view, w, h);
  const c = S(part.x, part.y);
  const at = (side) => {
    const e = S(...toWorld(part, 0, side * halfOf(part)));
    const len = Math.hypot(e[0] - c[0], e[1] - c[1]) || 1;
    return [e[0] + ((e[0] - c[0]) / len) * 30, e[1] + ((e[1] - c[1]) / len) * 30, side];
  };
  const top = at(1);
  return top[1] < 46 ? at(-1) : top;
}

export function drawBench(ctx, w, h, view, scene, options = {}) {
  const { selected = null, colours = true, tilted = false, marks = true, lit = true, picture = null, virtual = null } = options;
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = BG;
  ctx.fillRect(0, 0, w, h);
  grid(ctx, w, h, view);
  if (lit) rays(ctx, w, h, view, scene, { colours, tilted });
  const S = project(view, w, h);
  const labels = [];
  for (const part of scene.parts) draw(ctx, S, view, part, part === selected, labels, h - 22);
  ctx.save();
  ctx.font = '11px system-ui, sans-serif';
  ctx.textAlign = 'center';
  for (const [x, y, half, text] of labels) {
    ctx.fillStyle = 'rgba(11,15,22,0.82)';
    ctx.fillRect(x - half - 3, y - 10, 2 * half + 6, 13);
    ctx.fillStyle = 'rgba(225,233,250,0.95)';
    ctx.fillText(text, x, y);
  }
  ctx.restore();
  if (picture != null) {
    const [px, py] = S(picture.x, 0);
    ctx.save();
    ctx.strokeStyle = '#7ee8a8';
    ctx.fillStyle = '#7ee8a8';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(px, py - 34);
    ctx.lineTo(px, py + 34);
    ctx.stroke();
    ctx.font = '11px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(picture.real ? 'picture forms here' : 'would cross here', px, py + 48);
    ctx.restore();
  }
  if (virtual) {
    // Dashed: where the light seems to come from. No light is really there.
    ctx.save();
    ctx.strokeStyle = '#ffd36b';
    ctx.fillStyle = '#ffd36b';
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 4]);
    for (const ray of virtual.rays) line(ctx, S, [ray.x, ray.y], [virtual.x, ray.y + ray.slope * (virtual.x - ray.x)]);
    line(ctx, S, [virtual.x, virtual.base], [virtual.x, virtual.y]);
    const [px, py] = S(virtual.x, virtual.y);
    ctx.font = '11px system-ui, sans-serif';
    ctx.textAlign = 'left';
    const words = px > 4 ? 'it appears here, bigger' : '← it appears further back, bigger';
    ctx.fillText(words, Math.max(6, Math.min(w - 140, px - 10)), Math.max(56, Math.min(h - 30, py - 8)));
    ctx.restore();
  }
  if (lit && marks && selected && (selected.type === 'lens' || selected.type === 'curved')) {
    const g = selected.type === 'lens' ? lensShape(selected) : null;
    const spots = g ? [g.t / 2 + g.back, -g.t / 2 - g.front] : [-selected.f];
    ctx.save();
    ctx.strokeStyle = '#ff6fae';
    ctx.fillStyle = '#ff6fae';
    ctx.lineWidth = 2;
    ctx.font = '10px system-ui, sans-serif';
    ctx.textAlign = 'center';
    for (const u of spots) {
      const [px, py] = S(...toWorld(selected, u, 0));
      ctx.beginPath();
      ctx.arc(px, py, 4, 0, 2 * Math.PI);
      ctx.stroke();
      // The word only where it has room.
      if (!scene.parts.some((p) => Math.abs(S(p.x, p.y)[0] - px) < 26)) ctx.fillText('focus', px, py - 9);
    }
    ctx.restore();
  }
  if (selected && !selected.fixed) {
    const [px, py] = handleAt(view, w, h, selected);
    ctx.beginPath();
    ctx.arc(px, py, 9, 0, 2 * Math.PI);
    ctx.fillStyle = '#5b8cff';
    ctx.fill();
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 2;
    ctx.stroke();
  }
}

// ---------------------------------------------------------------- the eye view

/** A small repeatable random number maker, so the sky is the same every time. */
function random(seed) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
}

/** The sky around the planet: a moon and stars of many brightnesses. */
export const SKY = (() => {
  const rand = random(7);
  const points = [];
  const add = (x, y, r, rgb, need = 1) => points.push({ x, y, r, rgb, need });
  add(0.95, 0.55, 0.03, [255, 255, 255]);
  add(-1.25, -0.15, 0.025, [255, 240, 220], 3);
  add(0.5, -0.9, 0.02, [220, 235, 255], 12);
  for (let i = 0; i < 260; i++) {
    const a = rand() * 2 * Math.PI;
    const r = 0.8 + 11 * rand() ** 1.6;
    const need = Math.exp(rand() * Math.log(400)); // how much extra light it takes to see it
    add(r * Math.cos(a), r * Math.sin(a), 0.01, rand() > 0.7 ? [255, 215, 170] : [210, 225, 255], Math.max(rand() > 0.93 ? 0.5 : 1.5, need));
  }
  return points;
})();

export const EYE_FIELD = 15; // degrees from the middle of the eye view to its edge

function interpolate(rows, angle) {
  if (angle > rows.at(-1).angle + 0.3) return null;
  let i = 1;
  while (i < rows.length - 1 && rows[i].angle < angle) i++;
  const a = rows[Math.max(0, i - 1)];
  const b = rows[Math.min(rows.length - 1, i)];
  const t = b === a ? 0 : (angle - a.angle) / (b.angle - a.angle);
  const mix = (x, y) => x + (y - x) * t;
  const out = { light: Math.max(0, mix(a.light, b.light)) };
  for (const c of COLOURS) out[c] = { at: mix(a[c].at, b[c].at), blur: Math.max(0, mix(a[c].blur, b[c].blur)) };
  return out;
}

const CHANNEL = { red: (rgb) => `rgb(${rgb[0]},0,0)`, green: (rgb) => `rgb(0,${rgb[1]},0)`, blue: (rgb) => `rgb(0,0,${rgb[2]})` };

function disc(ctx, x, y, r, style, alpha) {
  ctx.globalAlpha = Math.min(1, alpha);
  ctx.fillStyle = style;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, 2 * Math.PI);
  ctx.fill();
}

/** One dot of the picture, smeared by the instrument's blur (both in pixels). */
function smear(ctx, x, y, size, blur, style, alpha) {
  const r = Math.max(0.65, size + blur / 2);
  if (blur < 1.2) return disc(ctx, x, y, r, style, alpha);
  // Spread the same light over a soft disc.
  const thin = alpha * Math.max(0.004, Math.min(1, ((size + 0.65) / r) ** 1.85));
  disc(ctx, x, y, r, style, thin * 0.7);
  disc(ctx, x, y, r * 0.55, style, thin);
}

function eyepiece(ctx, size, paint) {
  if (size < 4) return; // not on screen
  const c = size / 2;
  ctx.clearRect(0, 0, size, size);
  ctx.save();
  ctx.beginPath();
  ctx.arc(c, c, c - 1, 0, 2 * Math.PI);
  ctx.fillStyle = '#03050a';
  ctx.fill();
  ctx.clip();
  ctx.globalCompositeOperation = 'lighter';
  paint(c, (c - 1) / EYE_FIELD);
  ctx.restore();
}

function words(ctx, size, text, height = size) {
  ctx.save();
  ctx.fillStyle = '#9aa6bd';
  ctx.font = '12px system-ui, sans-serif';
  ctx.textAlign = 'center';
  text.split('\n').forEach((t, i) => {
    const half = (ctx.measureText?.(t).width ?? t.length * 6) / 2 + 4;
    ctx.fillStyle = 'rgba(3,5,10,0.85)';
    ctx.fillRect(size / 2 - half, height / 2 + i * 16 - 12, 2 * half, 16);
    ctx.fillStyle = '#9aa6bd';
    ctx.fillText(t, size / 2, height / 2 + i * 16);
  });
  ctx.restore();
}

/** Blur so wide (in pixels) that no shape survives in a view of radius c. */
const hopeless = (blur, c) => blur / 2 > c * 0.55;

function haze(ctx, c) {
  const glow = ctx.createRadialGradient(c, c, 0, c, c, c);
  glow.addColorStop(0, 'rgba(150,150,170,0.32)');
  glow.addColorStop(1, 'rgba(150,150,170,0.06)');
  ctx.globalAlpha = 1;
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 2 * c, 2 * c);
}

const GOAL = 'rgba(120,235,160,0.85)';

/** Dashed lines showing what a finished instrument would look like. */
function outline(ctx, path) {
  ctx.save();
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = 1;
  ctx.strokeStyle = GOAL;
  ctx.lineWidth = 1.3;
  ctx.setLineDash([4, 4]);
  path();
  ctx.restore();
}

/** The planet's ring and moon at the goal's magnification. */
function skyGoal(ctx, c, px, aim) {
  const m = aim.mag;
  outline(ctx, () => {
    ctx.beginPath();
    // Rotated by hand: the sky's up is the canvas's down.
    for (let i = 0; i <= 48; i++) {
      const a = (i / 48) * 2 * Math.PI;
      const x = 0.55 * Math.cos(a);
      const y = 0.16 * Math.sin(a);
      const at = [c + (x * Math.cos(0.45) - y * Math.sin(0.45)) * m * px, c - (x * Math.sin(0.45) + y * Math.cos(0.45)) * m * px];
      if (i) ctx.lineTo(...at);
      else ctx.moveTo(...at);
    }
    ctx.stroke();
    if (aim.upright) {
      ctx.setLineDash([]);
      ctx.beginPath();
      // Kept just inside the eyepiece when the true spot would fall outside it.
      const far = Math.min(1, (c - 6) / (Math.hypot(0.95, 0.55) * m * px));
      ctx.arc(c + 0.95 * m * px * far, c - 0.55 * m * px * far, 3.5, 0, 2 * Math.PI);
      ctx.stroke();
    }
  });
}

const PLANET = 0.26; // radius in degrees
const RING = { a: 0.55, b: 0.16, tilt: 0.45 };

/**
 * A banded planet with a ring, through the bench. Each color gets its own size
 * and blur from the traced rays, so fringes appear where the colors disagree.
 */
function planet(ctx, c, px, profile) {
  const bare = profile === 'bare';
  const row = bare ? null : interpolate(profile.rows, 0.25);
  if (!bare && (!row || profile.gain * row.light < 0.9)) return;
  const bright = bare ? 0.95 : Math.min(1, 0.55 + row.light * 0.45);
  for (const colour of COLOURS) {
    const channel = CHANNEL[colour];
    const at = bare ? 0.25 : (row[colour].at - profile.rows[0][colour].at) / RAD;
    const grow = Math.max(-45, Math.min(45, at / 0.25));
    const blur = bare ? 0 : (row[colour].blur / RAD) * px;
    const R = PLANET * Math.abs(grow) * px;
    if (R < 1.5) {
      smear(ctx, c, c, Math.max(0.9, R), blur, channel([240, 210, 150]), bright);
      continue;
    }
    // A soft-edged disc: the same light spread wider when it is out of focus.
    const outer = R + Math.max(0.5, blur / 2);
    const fade = ctx.createRadialGradient(c, c, Math.max(0, R - blur / 2), c, c, outer);
    fade.addColorStop(0, channel([190, 135, 90]));
    fade.addColorStop(1, channel([0, 0, 0]));
    ctx.globalAlpha = bright * Math.min(1, (R / (R + blur / 4)) ** 2);
    ctx.fillStyle = fade;
    ctx.beginPath();
    ctx.arc(c, c, outer, 0, 2 * Math.PI);
    ctx.fill();
    // Light zones between the belts wash out once the blur is as wide as they are.
    const period = ((2 * Math.PI) / 38) * Math.abs(grow) * px;
    const contrast = Math.exp(-((blur / (0.6 * period)) ** 2));
    if (contrast > 0.05) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(c, c, R, 0, 2 * Math.PI);
      ctx.clip();
      ctx.globalAlpha = bright * contrast;
      ctx.fillStyle = channel([55, 70, 55]);
      for (let k = -3; k <= 2; k++) {
        const from = (Math.PI - Math.asin(0.2) + 2 * Math.PI * k) / 38;
        const to = (Math.asin(0.2) + 2 * Math.PI * (k + 1)) / 38;
        const y0 = c - from * grow * px;
        const y1 = c - to * grow * px;
        ctx.fillRect(c - R, Math.min(y0, y1), 2 * R, Math.abs(y1 - y0));
      }
      ctx.restore();
    }
    const thick = Math.max(1, 0.035 * Math.abs(grow) * px);
    ctx.globalAlpha = bright * Math.min(1, thick / (thick + blur * 0.7));
    ctx.strokeStyle = channel([215, 200, 175]);
    ctx.lineWidth = thick + blur * 0.7;
    ctx.beginPath();
    let drawing = false;
    for (let i = 0; i <= 96; i++) {
      const a = (i / 96) * 2 * Math.PI;
      const x = RING.a * Math.cos(a);
      const y = RING.b * Math.sin(a);
      // The far side of the ring passes behind the planet.
      if (y >= 0 && Math.abs(x) < PLANET) {
        drawing = false;
        continue;
      }
      const to = [c + (x * Math.cos(RING.tilt) - y * Math.sin(RING.tilt)) * grow * px, c - (x * Math.sin(RING.tilt) + y * Math.cos(RING.tilt)) * grow * px];
      if (drawing) ctx.lineTo(...to);
      else ctx.moveTo(...to);
      drawing = true;
    }
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

/** The night sky through the bench, or with the bare eye when `profile` is 'bare'. */
export function drawSky(ctx, size, profile, aim = null) {
  let blurred = false;
  eyepiece(ctx, size, (c, px) => {
    if (aim?.mag) skyGoal(ctx, c, px, aim);
    if (!profile) return;
    if (profile !== 'bare' && hopeless((profile.rows[0].green.blur / RAD) * px, c)) {
      blurred = true;
      haze(ctx, c);
      return;
    }
    planet(ctx, c, px, profile);
    for (const s of SKY) {
      const angle = Math.hypot(s.x, s.y);
      const bare = profile === 'bare';
      const row = bare ? null : interpolate(profile.rows, angle);
      if (!bare && !row) continue;
      const light = bare ? 1 : profile.gain * row.light;
      if (light < s.need * 0.9) continue;
      const bright = s.need > 0.95 && s.r === 0.01 ? Math.min(1, 0.25 + 0.3 * Math.log10(light / s.need + 1) * 2) : Math.min(1, bare ? 0.9 : 0.55 + row.light * 0.45);
      const ux = angle ? s.x / angle : 1;
      const uy = angle ? s.y / angle : 0;
      for (const colour of COLOURS) {
        // Where this colour of this point appears, in degrees from the middle.
        const at = bare ? angle : (row[colour].at - profile.rows[0][colour].at) / RAD;
        const blur = bare ? 0 : (row[colour].blur / RAD) * px;
        const grow = bare ? 1 : Math.min(40, Math.abs(at / (angle || 0.01)));
        const size_ = s.r === 0.01 ? 0.8 : s.r * grow * px;
        smear(ctx, c + at * ux * px, c - at * uy * px, size_, blur, CHANNEL[colour](s.rgb), bright);
      }
    }
  });
  // With a goal outline in the middle, the words sit below it.
  if (!profile) words(ctx, size, 'No light reaches\nyour eye yet', aim ? size * 1.5 : size);
  else if (blurred) words(ctx, size, 'Completely\nout of focus');
}

/** The dots of the letter F, as fractions of its height, centred. */
export const LETTER = (() => {
  const dots = [];
  for (let i = 0; i <= 20; i++) dots.push([-0.25, -0.5 + i / 20]);
  for (let i = 1; i <= 12; i++) dots.push([-0.25 + i / 20, 0.5]);
  for (let i = 1; i <= 9; i++) dots.push([-0.25 + i / 20, 0.05]);
  return dots;
})();

/**
 * The object as seen: `mag` compared with holding it at reading distance
 * (negative is upside down), `blur` in arcminutes.
 */
export function drawObject(ctx, size, object, eye, aim = null) {
  let blurred = false;
  eyepiece(ctx, size, (c, px) => {
    if (aim?.mag) {
      // A box the size of the F at the goal's magnification.
      const high = (object.h / NEAR_POINT / RAD) * aim.mag * px;
      const fits = Math.min(high, c * 1.6);
      outline(ctx, () => ctx.strokeRect(c - fits * 0.33, c - fits * 0.56, fits * 0.66, fits * 1.12));
    }
    if (!eye || eye.mag == null) return;
    if (hopeless((eye.blur / 60) * px, c)) {
      blurred = true;
      haze(ctx, c);
      return;
    }
    const tall = (object.h / NEAR_POINT / RAD) * eye.mag; // degrees, signed
    const blur = (eye.blur / 60) * px;
    const fringe = Math.min(3, (eye.fringe / 60) * px);
    const dot = Math.max(0.9, Math.abs(tall) * px * 0.028);
    for (const [x, y] of LETTER) {
      const at = [c + x * tall * px, c - y * tall * px];
      smear(ctx, at[0] - fringe / 2, at[1], dot, blur, '#ff0000', 0.95);
      smear(ctx, at[0], at[1], dot, blur, '#00d060', 0.95);
      smear(ctx, at[0] + fringe / 2, at[1], dot, blur, '#0060ff', 0.95);
    }
  });
  if (!eye || eye.mag == null) words(ctx, size, 'No light reaches\nyour eye yet', aim ? size * 1.55 : size);
  else if (blurred) words(ctx, size, 'Completely\nout of focus');
}

/** The screen, seen from the front. */
export function drawScreen(ctx, w, h, screenPart, object, measured, aim = null) {
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = '#10131a';
  ctx.fillRect(0, 0, w, h);
  if (aim?.screen && object) {
    const high = aim.screen * object.h * ((h * 0.92) / screenPart.d);
    outline(ctx, () => ctx.strokeRect(w / 2 - high * 0.33, h / 2 - high * 0.56, high * 0.66, high * 1.12));
  }
  if (aim?.spot) {
    outline(ctx, () => {
      ctx.beginPath();
      const scale = Math.min((h * 0.9) / 6, (h * 0.8) / Math.max(measured?.width ?? 1, 1));
      ctx.arc(w / 2, h / 2, Math.max(3, (aim.spot / 2) * scale), 0, 2 * Math.PI);
      ctx.stroke();
    });
  }
  if (!measured) {
    words(ctx, w, 'No light through a lens\nlands on the screen yet', h);
    return;
  }
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  if (object && measured.mag != null) {
    const px = (h * 0.92) / screenPart.d; // the panel shows the whole screen
    const tall = measured.mag * object.h;
    const blur = measured.width * px;
    const dot = Math.max(0.9, Math.abs(tall) * px * 0.028);
    for (const [x, y] of LETTER) smear(ctx, w / 2 + x * tall * px, h / 2 - y * tall * px, dot, blur, '#ffd36b', 0.95);
  } else {
    // A star: magnified so a fraction of a millimetre can be seen.
    // Zoom out for a very wide spot, so its edge shows against the ring.
    const px = Math.min((h * 0.9) / 6, (h * 0.8) / Math.max(measured.width, 1));
    const core = Math.max(2.5, (measured.width / 2) * px);
    if (measured.width <= 1) {
      // The same light in a smaller dot is brighter.
      const reach = core + 10 + 14 * (1 - measured.width);
      const glow = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, reach);
      glow.addColorStop(0, 'rgba(255,236,180,0.95)');
      glow.addColorStop(1, 'rgba(255,200,90,0)');
      disc(ctx, w / 2, h / 2, reach, glow, 1);
      disc(ctx, w / 2, h / 2, core, '#fffbe8', 1);
    } else disc(ctx, w / 2, h / 2, core, '#ffe6b0', Math.max(0.16, Math.min(0.8, 0.9 / measured.width)));
    const bar = px * 6 < h * 0.5 ? 10 : 1;
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#9aa6bd';
    const length = px * (measured.width <= 1 ? 1 : bar);
    ctx.fillRect(w / 2 + 60, h - 14, length, 2);
    ctx.font = '10px system-ui, sans-serif';
    ctx.fillText(`${measured.width <= 1 ? 1 : bar} mm`, w / 2 + 64 + length, h - 10);
  }
  ctx.restore();
}

/** A shutter over a view: the player commits before seeing. */
export function drawCover(ctx, w, h) {
  ctx.clearRect(0, 0, w, h);
  ctx.save();
  ctx.fillStyle = '#1b2030';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#aab4cc';
  ctx.font = '13px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('Covered', w / 2, h / 2 - 4);
  ctx.fillText('until you look', w / 2, h / 2 + 13);
  ctx.restore();
}
