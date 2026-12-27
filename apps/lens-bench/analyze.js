// The instruments: fire a dense fan of rays through the bench and measure what
// arrives at the eye and on a screen.
import { trace, surfacesOf, extentOf, ARCMIN, RAD, COLOURS, EYE_PUPIL } from './optics.js';

export const NEAR_POINT = 250; // mm: the closest a typical eye focuses
const MAX_FOCUS = 1 / NEAR_POINT; // 4 dioptres, for close work
const STAR_FOCUS = 1 / 1000; // looking at the sky the eye stays almost relaxed: 1 dioptre at most
const OPTICS = new Set(['lens', 'curved', 'mirror', 'stop', 'screen', 'eye']);

/**
 * Where sample rays start. A source is { kind: 'star', angle } (degrees above the
 * horizontal that the light travels) or { kind: 'point', x, y }.
 */
export function bundle(parts, source, count) {
  const ends = parts.filter((p) => p.type !== 'object').flatMap(extentOf);
  if (!ends.length) return { rays: [], step: 0 };
  const xs = ends.map((e) => e[0]);
  const rays = [];
  if (source.kind === 'star') {
    const t = Math.tan(source.angle * RAD);
    const dx = Math.cos(source.angle * RAD);
    const dy = Math.sin(source.angle * RAD);
    // s is the height at which the ray crosses the leftmost optic.
    const xRef = Math.min(...xs);
    const ys = ends.map((e) => e[1] - (e[0] - xRef) * t);
    const lo = Math.min(...ys) - 2;
    const hi = Math.max(...ys) + 2;
    const step = (hi - lo) / (count - 1);
    const x0 = xRef - 150;
    for (let i = 0; i < count; i++) {
      const s = lo + i * step;
      rays.push({ s, x: x0, y: s - 150 * t, dx, dy });
    }
    return { rays, step };
  }
  // A nearby point: fan out over every direction that could meet a part.
  const mid = ends.reduce((m, e) => [m[0] + e[0] / ends.length, m[1] + e[1] / ends.length], [0, 0]);
  const centre = Math.atan2(mid[1] - source.y, mid[0] - source.x);
  const angles = ends.map((e) => {
    let a = Math.atan2(e[1] - source.y, e[0] - source.x) - centre;
    while (a > Math.PI) a -= 2 * Math.PI;
    while (a < -Math.PI) a += 2 * Math.PI;
    return a;
  });
  const lo = Math.max(-1.45, Math.min(...angles) - 0.01);
  const hi = Math.min(1.45, Math.max(...angles) + 0.01);
  const step = (hi - lo) / (count - 1);
  for (let i = 0; i < count; i++) {
    const s = lo + i * step;
    rays.push({ s, x: source.x, y: source.y, dx: Math.cos(centre + s), dy: Math.sin(centre + s) });
  }
  return { rays, step };
}

/** Which way is "up" for someone looking into this eye. */
function eyeFrame(eye) {
  const ax = Math.cos((eye.a ?? 0) * RAD);
  const ay = Math.sin((eye.a ?? 0) * RAD);
  let px = -ay;
  let py = ax;
  if (py < -0.2) {
    px = -px;
    py = -py;
  }
  // +1 when "up" matches the direction the tracer calls +across.
  return { ax, ay, px, py, flip: px === -ay && py === ax ? 1 : -1 };
}

/**
 * The main light gatherer: the widest lens or curved mirror. Starlight that
 * slips around it would be stopped by the tube of a real instrument.
 */
export function collectorOf(parts) {
  let best = null;
  for (const p of parts) {
    if ((p.type === 'lens' || p.type === 'curved') && (!best || p.d > best.d || (p.d === best.d && p.x < best.x))) best = p;
  }
  return best;
}

/** Trace one source in one colour; keep only light that went through an optic. */
function arrivals(surfaces, fan, colour, eye, screen, through) {
  const atEye = [];
  const onScreen = [];
  const frame = eye && eyeFrame(eye);
  fan.rays.forEach((ray, i) => {
    const { end, optics, passed } = trace(surfaces, ray.x, ray.y, ray.dx, ray.dy, colour, { path: false, through });
    if (!end || !optics || !passed) return;
    if (end.kind === 'eye' && end.part === eye) {
      atEye.push({
        i,
        s: ray.s,
        y: end.y * frame.flip,
        u: Math.atan2(end.dx * frame.px + end.dy * frame.py, end.dx * frame.ax + end.dy * frame.ay),
      });
    } else if (end.kind === 'screen' && end.part === screen) {
      onScreen.push({ i, s: ray.s, y: end.y });
    }
  });
  return { atEye, onScreen };
}

/** Rays weighted by the ring of the round beam each one stands for. */
function weigh(rays, step) {
  if (!rays.length) return rays;
  let lo = Infinity;
  let hi = -Infinity;
  for (const r of rays) {
    lo = Math.min(lo, r.s);
    hi = Math.max(hi, r.s);
  }
  const centre = (lo + hi) / 2;
  for (const r of rays) r.w = Math.abs(r.s - centre) + step / 2;
  return rays;
}

function mean(rays, of) {
  let sum = 0;
  let total = 0;
  for (const r of rays) {
    sum += r.w * of(r);
    total += r.w;
  }
  return total ? sum / total : 0;
}

const spread = (rays, of) => {
  const m = mean(rays, of);
  return 2 * Math.sqrt(mean(rays, (r) => (of(r) - m) ** 2));
};

/** How hard the eye squints (accommodates) to sharpen this bundle: 0 to 1/250. */
function focusFor(rays, most) {
  const my = mean(rays, (r) => r.y);
  const mu = mean(rays, (r) => r.u);
  const varY = mean(rays, (r) => (r.y - my) ** 2);
  if (varY < 1e-6) return 0;
  return Math.min(most, Math.max(0, mean(rays, (r) => (r.y - my) * (r.u - mu)) / varY));
}

/** Colour error between matching rays of the three colours, in radians. */
function colourSpread(by, focus) {
  const base = new Map(by.green.map((r) => [r.i, r.u - focus * r.y]));
  const diffs = [];
  for (const colour of ['red', 'blue']) {
    for (const r of by[colour]) {
      const g = base.get(r.i);
      if (g !== undefined) diffs.push({ w: r.w, d: r.u - focus * r.y - g });
    }
  }
  return 2 * Math.sqrt(mean(diffs, (r) => r.d ** 2));
}

function lookThrough(surfaces, parts, source, eye, screen, count) {
  const fan = bundle(parts, source, count);
  const through = source.kind === 'star' ? collectorOf(parts) : null;
  const eyes = {};
  const screens = {};
  for (const colour of COLOURS) {
    const a = arrivals(surfaces, fan, colour, eye, screen, through);
    eyes[colour] = weigh(a.atEye, fan.step);
    screens[colour] = weigh(a.onScreen, fan.step);
  }
  return { eyes, screens, step: fan.step };
}

const hasEye = (look) => look.eyes.green.length > 1;

/** Area of the round beam that the sampled rays stand for, in mm^2. */
const beamArea = (rays, step) => rays.reduce((a, r) => a + Math.PI * r.w * step, 0);

/**
 * Measure the bench. `scene` is { parts, sky: 'stars' | 'object' }.
 * With stars, one sits dead ahead and one a little below; with an object, its
 * middle, top and bottom are followed.
 */
export function analyze(scene, { samples = 1201, field = false } = {}) {
  const parts = scene.parts;
  const surfaces = surfacesOf(parts);
  const eye = parts.find((p) => p.type === 'eye');
  const screen = parts.find((p) => p.type === 'screen');
  const object = scene.sky === 'object' ? parts.find((p) => p.type === 'object') : null;
  const out = { eye: null, screen: null, size: sizeOf(parts) };
  if (scene.sky === 'object' && !object) return out;

  const sources = object
    ? [0, -1, 1].map((k) => ({ kind: 'point', x: object.x, y: object.y + (k * object.h) / 2 }))
    : [{ kind: 'star', angle: 0 }, { kind: 'star', angle: 0.2 }];
  const looks = sources.map((s) => lookThrough(surfaces, parts, s, eye, screen, samples));

  if (eye && hasEye(looks[0])) {
    const centre = looks[0].eyes.green;
    const focus = focusFor(centre, object ? MAX_FOCUS : STAR_FOCUS);
    const seen = (rays) => mean(rays, (r) => r.u - focus * r.y);
    const e = {
      focus: focus * 1000, // dioptres
      blur: spread(centre, (r) => r.u - focus * r.y) * ARCMIN,
      fringe: colourSpread(looks[0].eyes, focus) * ARCMIN,
      mag: null,
      gain: null,
      exitPupil: Math.max(...centre.map((r) => r.y)) - Math.min(...centre.map((r) => r.y)),
    };
    if (object) {
      const [, bottom, top] = looks;
      if (hasEye(bottom) && hasEye(top)) {
        // Light from the top of an upright picture travels downwards into the eye.
        e.mag = (seen(bottom.eyes.green) - seen(top.eyes.green)) / (object.h / NEAR_POINT);
        e.fringe = Math.max(e.fringe, colourSpread(top.eyes, focus) * ARCMIN);
      }
    } else {
      let off = looks[1];
      let angle = sources[1].angle;
      if (!hasEye(off)) {
        angle = 0.02;
        off = lookThrough(surfaces, parts, { kind: 'star', angle }, eye, screen, samples);
      }
      if (hasEye(off)) {
        e.mag = (seen(off.eyes.green) - seen(centre)) / (angle * RAD);
        e.fringe = Math.max(e.fringe, colourSpread(off.eyes, focus) * ARCMIN);
      }
      e.gain = beamArea(centre, looks[0].step) / (Math.PI * (EYE_PUPIL / 2) ** 2);
      if (field) e.field = fieldOfView(surfaces, parts, eye);
    }
    out.eye = e;
  }

  if (screen) {
    const points = looks.map((look) => {
      const all = COLOURS.flatMap((c) => look.screens[c]);
      if (look.screens.green.length < 2) return null;
      return {
        at: mean(look.screens.green, (r) => r.y),
        width: spread(look.screens.green, (r) => r.y),
        colourWidth: spread(all, (r) => r.y),
      };
    });
    if (points[0]) {
      // How wide a round beam of starlight (or of object rays) lands on the screen.
      const lit = looks[0].screens.green;
      const beam = object ? null : 2 * Math.sqrt(beamArea(lit, looks[0].step) / Math.PI);
      const s = { width: points[0].width, colourWidth: points[0].colourWidth, size: null, mag: null, beam };
      if (object && points[1] && points[2]) {
        const facing = screenFlip(screen);
        s.mag = ((points[2].at - points[1].at) * facing) / object.h;
        s.size = Math.abs(points[2].at - points[1].at);
        s.width = Math.max(...points.map((p) => p.width));
        s.colourWidth = Math.max(...points.map((p) => p.colourWidth));
      }
      out.screen = s;
    }
  }
  return out;
}

function screenFlip(screen) {
  // +1 when the screen's "across" direction points up.
  return Math.cos((screen.a ?? 0) * RAD) >= -1e-9 ? 1 : -1;
}

/** Half-angle of sky, in degrees, that still sends some light to the eye. */
export function fieldOfView(surfaces, parts, eye) {
  const through = collectorOf(parts);
  const sees = (angle) => arrivals(surfaces, bundle(parts, { kind: 'star', angle }, 301), 'green', eye, null, through).atEye.length > 0;
  let lo = 0;
  let hi = 0.1;
  while (hi < 20 && sees(hi)) {
    lo = hi;
    hi *= 1.6;
  }
  for (let i = 0; i < 8; i++) {
    const m = (lo + hi) / 2;
    if (sees(m)) lo = m;
    else hi = m;
  }
  return lo;
}

/** The box that holds the optics (not the eye, screen, walls or object). */
export function sizeOf(parts) {
  const ends = parts.filter((p) => OPTICS.has(p.type) && p.type !== 'eye' && p.type !== 'screen').flatMap(extentOf);
  if (!ends.length) return { length: 0, height: 0 };
  const xs = ends.map((e) => e[0]);
  const ys = ends.map((e) => e[1]);
  return { length: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys) };
}

/**
 * How the eye sees sky at several angles off centre, for drawing the view:
 * apparent angle, blur of each colour, and how much light survives.
 */
export function viewProfile(scene, { samples = 601 } = {}) {
  const parts = scene.parts;
  const surfaces = surfacesOf(parts);
  const eye = parts.find((p) => p.type === 'eye');
  if (!eye) return null;
  const first = lookThrough(surfaces, parts, { kind: 'star', angle: 0 }, eye, null, samples);
  if (!hasEye(first)) return null;
  const focus = focusFor(first.eyes.green, STAR_FOCUS);
  const base = beamArea(first.eyes.green, first.step) || 1;
  const rows = [];
  for (const angle of [0, 0.1, 0.25, 0.5, 0.9, 1.5, 2.5, 4, 6, 9, 13]) {
    const look = angle ? lookThrough(surfaces, parts, { kind: 'star', angle }, eye, null, samples) : first;
    if (!hasEye(look)) break;
    const row = { angle, light: Math.min(1, beamArea(look.eyes.green, look.step) / base) };
    for (const colour of COLOURS) {
      const rays = look.eyes[colour].length ? look.eyes[colour] : look.eyes.green;
      row[colour] = { at: mean(rays, (r) => r.u - focus * r.y), blur: spread(rays, (r) => r.u - focus * r.y) };
    }
    rows.push(row);
  }
  return { rows, gain: base / (Math.PI * (EYE_PUPIL / 2) ** 2) };
}

/**
 * How far to slide one lens (along its own axis) to fix the bench. Trial
 * positions are traced coarsely, the most promising ones are then measured in
 * full, and `grade` (how many goals a measurement passes) picks between them.
 * The nearest of equally good positions wins. The eye stays where it is unless
 * the lens would run into it. Returns null when light never arrives.
 * It yields often, so a slow phone can keep responding while it searches.
 */
export function* shiftSearch(scene, part, { grade = () => 0, reach = 700 } = {}) {
  const { parts } = scene;
  const screen = parts.find((p) => p.type === 'screen');
  const eye = parts.find((p) => p.type === 'eye');
  const object = scene.sky === 'object' ? parts.find((p) => p.type === 'object') : null;
  if (!screen && !eye) return null;
  const sources = !object ? [{ kind: 'star', angle: 0 }]
    : (screen ? [0, 1, -1] : [0]).map((k) => ({ kind: 'point', x: object.x, y: object.y + (k * object.h) / 2 }));
  const ax = Math.cos((part.a ?? 0) * RAD);
  const ay = Math.sin((part.a ?? 0) * RAD);
  const along = (q) => (q.x - part.x) * ax + (q.y - part.y) * ay;
  // Neighbors on the same axis limit how far it can travel. A loose eye gives way.
  let low = -reach;
  let high = reach;
  for (const q of parts) {
    if (q === part || q.type === 'stop' || (q === eye && !q.fixed && !screen)) continue;
    if (Math.abs(-(q.x - part.x) * ay + (q.y - part.y) * ax) > 30) continue;
    if (along(q) < 0) low = Math.max(low, along(q) + 6);
    else high = Math.min(high, along(q) - 6);
  }
  const gap = eye && !eye.fixed && !screen ? along(eye) : null;
  const push = (d) => (gap != null && gap > 0 && d > gap - 8 ? d - (gap - 8) : 0);
  const slide = (p, d) => ({ ...p, x: p.x + d * ax, y: p.y + d * ay });
  const moved = (d) => parts.map((p) => (p === part ? slide(p, d) : p === eye && push(d) ? slide(p, push(d)) : p));

  const trial = (d, count) => {
    const list = moved(d);
    const at = (p) => list[parts.indexOf(p)];
    const surfaces = surfacesOf(list);
    const through = object ? null : collectorOf(list);
    const lit = sources.map((source) => {
      const fan = bundle(list, source, count);
      const got = arrivals(surfaces, fan, 'green', screen ? null : at(eye), screen ? at(screen) : null, through);
      return weigh(screen ? got.onScreen : got.atEye, fan.step);
    });
    const rays = lit[0];
    if (rays.length < 4) return null;
    if (screen) {
      if (!object) return { d, score: spread(rays, (r) => r.y), sharp: spread(rays, (r) => r.y) };
      // A picture is judged by its worst smear compared with its height.
      if (lit[1].length < 4 || lit[2].length < 4) return null;
      const tall = Math.abs(mean(lit[1], (r) => r.y) - mean(lit[2], (r) => r.y));
      const score = Math.max(...lit.map((list) => spread(list, (r) => r.y))) / Math.max(1, tall);
      return { d, score, sharp: score };
    }
    const focus = focusFor(rays, object ? MAX_FOCUS : STAR_FOCUS);
    // Prefer the position that needs the least squinting.
    const sharp = spread(rays, (r) => r.u - focus * r.y) * ARCMIN;
    return { d, score: sharp + focus * (object ? 500 : 3000), sharp };
  };

  // Coarse sweep, then keep every dip.
  const sweep = [];
  // Fine steps near where it is, wider ones far away, so the whole travel gets looked at.
  for (let d = Math.ceil(low); d <= high; d += Math.abs(d) < 120 ? 2 : 4) {
    sweep.push(trial(d, object ? 401 : 101));
    yield;
  }
  const dips = sweep.filter((t, i) => t && !(sweep[i - 1]?.score < t.score) && !(sweep[i + 1]?.score <= t.score));
  if (!dips.length) return null;
  const sharpest = [...dips].sort((a, b) => a.score - b.score).slice(0, 4);
  const nearest = [...dips].sort((a, b) => Math.abs(a.d) - Math.abs(b.d)).slice(0, 3);

  let best = null;
  const tried = new Set();
  for (const dip of new Set([...sharpest, ...nearest])) {
    // The easiest position for the eye, and the sharpest one, can differ a little.
    const fine = { score: dip, sharp: dip };
    for (let d = dip.d - 3.8; d <= dip.d + 3.8; d += 0.2) {
      if (d < low || d > high) continue;
      const t = trial(d, object ? 601 : 241);
      if (!t) continue;
      for (const key of ['score', 'sharp']) if (fine[key] === dip || t[key] < fine[key][key]) fine[key] = t;
      yield;
    }
    for (const pick of [fine.score, fine.sharp]) {
      const dx = Math.round(pick.d * 10) / 10;
      if (tried.has(dx)) continue;
      tried.add(dx);
      const measured = analyze({ ...scene, parts: moved(dx) }, { samples: 601 });
      const got = { dx, passed: grade(measured), score: pick.score, measured };
      const better = !best || got.passed > best.passed
        || (got.passed === best.passed && (got.passed ? Math.abs(got.dx) < Math.abs(best.dx) : got.score < best.score));
      if (better) best = got;
      yield;
    }
  }
  return { ...best, eyeToo: push(best.dx) > 0 };
}

/** The same search, run to the end at once. */
export function bestShift(scene, part, options) {
  const search = shiftSearch(scene, part, options);
  let step = search.next();
  while (!step.done) step = search.next();
  return step.value;
}

/** The lens you would turn to focus: the last one before the screen or the eye. */
export function focusLens(parts) {
  const end = parts.find((p) => p.type === 'screen') ?? parts.find((p) => p.type === 'eye');
  if (!end) return null;
  const ax = Math.cos((end.a ?? 0) * RAD);
  const ay = Math.sin((end.a ?? 0) * RAD);
  let best = null;
  let near = Infinity;
  for (const p of parts) {
    if (p.type !== 'lens') continue;
    const d = Math.hypot(end.x - p.x, end.y - p.y);
    // In front of it: the light reaches the lens first.
    if ((end.x - p.x) * ax + (end.y - p.y) * ay > -30 && d < near) {
      best = p;
      near = d;
    }
  }
  return best;
}

/**
 * What the light is doing where it arrives, from the on-axis source. For a
 * screen: `beyond` is how far past the screen the rays are (or would be) in the
 * smallest dot, negative when they crossed in front of it. For an eye: `bend` is
 * how strongly the eye would have to focus, in dioptres; negative means the
 * light is closing in, which no eye can use. Null when too little arrives.
 */
export function arrivalOf(scene) {
  const { parts } = scene;
  const screen = parts.find((p) => p.type === 'screen');
  const eye = parts.find((p) => p.type === 'eye');
  const object = scene.sky === 'object' ? parts.find((p) => p.type === 'object') : null;
  if ((!screen && !eye) || (scene.sky === 'object' && !object)) return null;
  const source = object ? { kind: 'point', x: object.x, y: object.y } : { kind: 'star', angle: 0 };
  const fan = bundle(parts, source, 601);
  const surfaces = surfacesOf(parts);
  const through = object ? null : collectorOf(parts);
  if (screen) {
    // Stand the screen aside and follow the rays' last straight stretch.
    const lines = [];
    fan.rays.forEach((ray) => {
      const { pts, optics, passed, end } = trace(surfaces, ray.x, ray.y, ray.dx, ray.dy, 'green', { through });
      if (!optics || !passed || end?.part !== screen) return;
      const [x0, y0] = pts.at(-2);
      const [x1, y1] = pts.at(-1);
      if (Math.abs(x1 - x0) < 1e-9) return;
      lines.push({ s: ray.s, y: y1, slope: (y1 - y0) / (x1 - x0) });
    });
    if (lines.length < 4) return null;
    weigh(lines, fan.step);
    const my = mean(lines, (r) => r.y);
    const ms = mean(lines, (r) => r.slope);
    const spreadOut = mean(lines, (r) => (r.slope - ms) ** 2);
    if (spreadOut < 1e-10) return null;
    return { beyond: (-mean(lines, (r) => (r.y - my) * (r.slope - ms)) / spreadOut) * screenFlip(screen) };
  }
  const got = arrivals(surfaces, fan, 'green', eye, null, through);
  const rays = weigh(got.atEye, fan.step);
  if (rays.length < 4) return null;
  const my = mean(rays, (r) => r.y);
  const mu = mean(rays, (r) => r.u);
  const varY = mean(rays, (r) => (r.y - my) ** 2);
  if (varY < 1e-6) return null;
  return { bend: (mean(rays, (r) => (r.y - my) * (r.u - mu)) / varY) * 1000 };
}

/**
 * Where the main lens or mirror, on its own, gathers a star into a picture: its
 * x, and whether the light really crosses there. It doesn't when another lens or
 * mirror stands in the way first. Null when there is no such point.
 */
export function pictureOf(parts) {
  const main = collectorOf(parts);
  if (!main || main.f <= 0 || (main.a ?? 0) % 180 !== 0) return null;
  const dish = main.type === 'curved';
  const { pts, optics } = trace(surfacesOf([main]), dish ? main.x - 200 : main.x - 200, main.y + 0.5, 1, 0);
  if (!optics) return null;
  const [x0, y0] = pts.at(-2);
  const [x1, y1] = pts.at(-1);
  if (Math.abs(y1 - y0) < 1e-9) return null;
  const x = x0 - ((y0 - main.y) * (x1 - x0)) / (y1 - y0);
  const blocked = parts.some((p) => p !== main && (p.type === 'lens' || p.type === 'mirror' || p.type === 'curved')
    && Math.abs(p.y - main.y) < 20 && (p.x - main.x) * (x - p.x) > 0);
  return { x, real: !blocked };
}

/**
 * For a lens held close to an object: where the eye believes it sees the top of
 * it, found by following two rays from the tip and running them backwards.
 * Null unless that place is on the object's side of the lens (a virtual image).
 */
export function virtualOf(scene) {
  const object = scene.parts.find((p) => p.type === 'object');
  const lenses = scene.parts.filter((p) => p.type === 'lens');
  if (scene.sky !== 'object' || !object || lenses.length !== 1 || !scene.parts.some((p) => p.type === 'eye')) return null;
  const [glass] = lenses;
  if (glass.x <= object.x) return null;
  const surfaces = surfacesOf([glass]);
  const top = object.y + object.h / 2;
  const lines = [-1.5, 1.5].map((aim) => {
    const angle = Math.atan2(glass.y + aim - top, glass.x - object.x);
    const { pts, optics } = trace(surfaces, object.x, top, Math.cos(angle), Math.sin(angle));
    if (!optics) return null;
    const [x0, y0] = pts.at(-2);
    const [x1, y1] = pts.at(-1);
    return { x: x0, y: y0, slope: (y1 - y0) / (x1 - x0) };
  });
  if (lines.includes(null) || Math.abs(lines[0].slope - lines[1].slope) < 1e-9) return null;
  const [a, b] = lines;
  const x = (b.y - a.y + a.slope * a.x - b.slope * b.x) / (a.slope - b.slope);
  if (x >= glass.x) return null;
  const y = a.y + a.slope * (x - a.x);
  const taller = (y - glass.y) / (top - glass.y || 1);
  return { x, y, base: glass.y + (object.y - object.h / 2 - glass.y) * taller, lens: glass, rays: lines };
}
