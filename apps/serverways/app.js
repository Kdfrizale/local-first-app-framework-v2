// The game: canvas, panels, sound and telemetry on top of sim.js.
import { ENTRY, WORLD_W, ENTRY_POS, REQ_TYPES, REQ_COLOR, REQ_LABEL, KIND_LABEL, KIND_ICON, KIND_HUE, BLURB, ALGO_LABEL, REASON_TEXT, defaultCfg, makeNode, graphFromPreset, WORLD_H } from './model.js';
import { SCENARIOS } from './scenarios.js';
import { VIS_HOP_MS, Sim } from './sim.js';
import { registerServiceWorker } from './lib/pwa.js';
import { toast } from './lib/ui.js';

/* ============================ icons ============================ */
// 24x24 path data shared by the DOM (toolbar) and the canvas (nodes), so they always match.

const ICON = {
  lb: { d: 'M4 7h3c3.5 0 4.5 10 8.5 10H19 M4 17h3c3.5 0 4.5-10 8.5-10H19 M16 4l3 3-3 3 M16 14l3 3-3 3' },
  service: { d: 'M7 7h10v10H7z M10 3v4 M14 3v4 M10 17v4 M14 17v4 M3 10h4 M3 14h4 M17 10h4 M17 14h4' },
  cache: { d: 'M13 2L4 14h7l-1 8 9-12h-7z', fill: true },
  db: { d: 'M4 6c0-1.7 3.6-3 8-3s8 1.3 8 3v12c0 1.7-3.6 3-8 3s-8-1.3-8-3z M4 6c0 1.7 3.6 3 8 3s8-1.3 8-3 M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3' },
  queue: { d: 'M3 13l3-8h12l3 8v6H3z M3 13h5l1 2h6l1-2h5' },
  clients: { d: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z M3 12h18 M12 3c3 3 3 15 0 18 M12 3c-3 3-3 15 0 18' },
  select: { d: 'M5 3l13 8.5-5.8 1.2L15 20l-3 1.3-3-6.5L5 18z', fill: true },
  connect: { d: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1 M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1' },
  delete: { d: 'M4 7h16 M9 7V4h6v3 M6 7l1 13h10l1-13' },
  sound: { d: 'M4 9h4l5-4v14l-5-4H4z M16 8.5a5 5 0 0 1 0 7 M18.5 6a8.5 8.5 0 0 1 0 12' },
  mute: { d: 'M4 9h4l5-4v14l-5-4H4z M17 9l5 6 M22 9l-5 6' },
  play: { d: 'M7 4l13 8-13 8z', fill: true },
  pause: { d: 'M7 5h3v14H7z M14 5h3v14h-3z', fill: true },
  stop: { d: 'M6 6h12v12H6z', fill: true },
  star: { d: 'M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z', fill: true },
  reset: { d: 'M4 12a8 8 0 1 0 2.4-5.7 M4 4v4h4' },
  chart: { d: 'M4 20V10 M10 20V4 M16 20v-7 M22 20H2' },
};

function iconSvg(name, cls = '') {
  const i = ICON[name];
  return `<svg class="ic ${cls}" viewBox="0 0 24 24" fill="${i.fill ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${i.d}"/></svg>`;
}

const pathCache = {};
function pathOf(name) {
  if (!pathCache[name]) pathCache[name] = new Path2D(ICON[name].d);
  return pathCache[name];
}

/** Draws a 24-unit icon centred on (cx, cy) at `size` pixels. */
function drawIcon(ctx2, name, cx, cy, size, color, strokeW = 2) {
  const s = size / 24;
  ctx2.save();
  ctx2.translate(cx - size / 2, cy - size / 2);
  ctx2.scale(s, s);
  ctx2.lineCap = 'round';
  ctx2.lineJoin = 'round';
  if (ICON[name].fill) { ctx2.fillStyle = color; ctx2.fill(pathOf(name)); }
  else { ctx2.strokeStyle = color; ctx2.lineWidth = strokeW / s * (s < 0.5 ? 1 : 1) * 1; ctx2.stroke(pathOf(name)); }
  ctx2.restore();
}

/* ============================ sound ============================ */
// Web Audio, synthesized. The context is unlocked by the first tap anywhere on the page,
// because browsers block audio that starts without a user gesture.

const sound = (() => {
  const KEY = 'serverways.muted';
  let muted = false;
  try { muted = localStorage.getItem(KEY) === '1'; } catch (e) { /* storage blocked */ }
  const AC = window.AudioContext || window.webkitAudioContext;
  let ctx = null, bus = null, unlocked = false;

  function ensure() {
    if (!AC) return null;
    if (!ctx) {
      ctx = new AC();
      bus = ctx.createGain();
      bus.gain.value = 0.32;
      bus.connect(ctx.destination);
    }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }

  function voice(freq, dur, v = {}) {
    if (muted) return;
    const c = ensure();
    if (!c) return;
    const t0 = c.currentTime + (v.at || 0);
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = v.type || 'triangle';
    osc.frequency.setValueAtTime(freq, t0);
    if (v.slideTo) osc.frequency.exponentialRampToValueAtTime(v.slideTo, t0 + dur);
    const peak = v.vol === undefined ? 0.4 : v.vol;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(peak, t0 + (v.attack || 0.008));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g);
    g.connect(bus);
    osc.start(t0);
    osc.stop(t0 + dur + 0.03);
  }

  return {
    available: !!AC,
    isMuted: () => muted,
    setMuted(m) {
      muted = m;
      try { localStorage.setItem(KEY, m ? '1' : '0'); } catch (e) { /* ignore */ }
      if (m && ctx) ctx.suspend();
      else if (!m) ensure();
    },
    /** Call from any user gesture. The first call plays a confirmation chime. */
    unlock() {
      const c = ensure();
      if (!c || unlocked) return;
      unlocked = true;
      [523.25, 783.99, 1046.5].forEach((f, i) => voice(f, 0.16, { vol: 0.28, at: i * 0.07 }));
    },
    select() { voice(1320, 0.035, { type: 'sine', vol: 0.12 }); },
    place() { voice(330, 0.14, { type: 'sine', slideTo: 990, vol: 0.45 }); voice(1320, 0.08, { vol: 0.18, at: 0.05 }); },
    connect() { voice(659.25, 0.09, { vol: 0.35 }); voice(987.77, 0.16, { vol: 0.35, at: 0.07 }); },
    remove() { voice(520, 0.14, { type: 'square', slideTo: 160, vol: 0.1 }); },
    tick(streak) {
      const f = 660 * Math.pow(2, Math.min(streak, 19) / 12);
      voice(f, 0.07, { vol: 0.09 });
      voice(f * 2, 0.05, { type: 'sine', vol: 0.03, at: 0.01 });
    },
    reject() { voice(170, 0.16, { type: 'sawtooth', slideTo: 95, vol: 0.07 }); },
    spike() { voice(220, 0.7, { type: 'sine', slideTo: 1100, vol: 0.28, attack: 0.05 }); voice(1760, 0.25, { vol: 0.2, at: 0.55 }); },
    milestone() { [880, 1108.7, 1318.5, 1760].forEach((f, i) => voice(f, 0.14, { vol: 0.26, at: i * 0.05 })); },
    win() {
      const arp = [523.25, 659.25, 783.99, 1046.5];
      arp.forEach((f, i) => voice(f, 0.18, { vol: 0.32, at: i * 0.08 }));
      arp.forEach(f => voice(f, 0.9, { vol: 0.12, at: 0.36 }));
      voice(2093, 0.25, { type: 'sine', vol: 0.08, at: 0.5 });
      voice(2637, 0.3, { type: 'sine', vol: 0.07, at: 0.6 });
    },
    lose() {
      [392, 330, 262].forEach((f, i) => voice(f, 0.2, { type: 'square', vol: 0.12, at: i * 0.18 }));
      voice(196, 0.6, { vol: 0.2, at: 0.56 });
    },
    next() { [659.25, 783.99, 987.77, 1318.5].forEach((f, i) => voice(f, 0.12, { vol: 0.3, at: i * 0.06 })); },
  };
})();

/* ============================ app state ============================ */

const app = {
  g: { nodes: new Map(), edges: [], nextId: 1 },
  level: 'beginner', tool: 'select', placeKind: 'service', from: null, sel: null,
  scen: SCENARIOS[0], sim: null, phase: 'design', speed: 1, acc: 0, streak: 0, bestStreak: 0, packetRate: 1, stage: 'brief', lastSim: null, diagFeedback: '',
};

const $ = id => document.getElementById(id);
const cv = $('cv');
const ctx = cv.getContext('2d');
const DPR = Math.min(1.5, window.devicePixelRatio || 1);
const NW = 160, NH = 88; // node card size in CSS px
const FONT_DISPLAY = '"Space Grotesk", "Avenir Next", system-ui, sans-serif';
const FONT_BODY = '"Inter", "Segoe UI", system-ui, sans-serif';

const STORE = 'serverways.save.v2';
function save() {
  const data = {
    nodes: [...app.g.nodes.values()].map(n => ({ id: n.id, kind: n.kind, x: n.x, y: n.y, size: n.size, cfg: n.cfg })),
    edges: app.g.edges, nextId: app.g.nextId, level: app.level, scen: app.scen.id,
  };
  try { localStorage.setItem(STORE, JSON.stringify(data)); } catch (e) { /* storage blocked */ }
}

function load() {
  try {
    const raw = localStorage.getItem(STORE);
    if (!raw) return;
    const d = JSON.parse(raw);
    const g = { nodes: new Map(), edges: d.edges, nextId: d.nextId };
    for (const s of d.nodes) {
      const legacy = s.x <= 1.5 && s.y <= 1.5;
      const n = makeNode(s.id, s.kind, legacy ? s.x * WORLD_W : s.x, legacy ? s.y * WORLD_H : s.y, s.size);
      n.cfg = Object.assign(defaultCfg(s.kind, s.size), s.cfg);
      if (s.cfg.indexCount === undefined) n.cfg.indexCount = s.cfg.indexed ? 1 : 0;
      g.nodes.set(s.id, n);
    }
    app.g = g;
    app.level = d.level;
    app.scen = SCENARIOS.find(s => s.id === d.scen) || SCENARIOS[0];
  } catch (e) { /* corrupt save: start clean */ }
}

/* ============================ geometry ============================ */

const cam = { x: 0, y: 0, z: 1, userMoved: false };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
/* World coordinates are drawn directly; the camera transform is applied to the context. */
function toPx(p) { return p; }
function worldAt(sx, sy) { return { x: cam.x + sx / cam.z, y: cam.y + sy / cam.z }; }
function fitView() {
  let w = WORLD_W * 0.9, h = WORLD_H * 0.9, cx = WORLD_W / 2, cy = WORLD_H / 2;
  const phone = stageW < 700;
  const all = [ENTRY_POS, ...app.g.nodes.values()];
  if (phone && all.length > 1) { // a phone frames what is placed, not the whole empty world
    const xs = all.map(n => n.x), ys = all.map(n => n.y);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    w = x1 - x0 + NW + 24;
    h = y1 - y0 + NH + 60;
    cx = (x0 + x1) / 2;
    cy = (y0 + y1) / 2;
  }
  cam.z = Math.max(phone ? 0.3 : 0.35, Math.min(1.25, Math.min(stageW / w, stageH / h)));
  cam.x = cx - stageW / (2 * cam.z);
  cam.y = cy - stageH / (2 * cam.z);
  cam.userMoved = false;
}
function zoomAt(sx, sy, factor) {
  const before = worldAt(sx, sy);
  cam.z = Math.max(0.3, Math.min(2.5, cam.z * factor));
  cam.x = before.x - sx / cam.z;
  cam.y = before.y - sy / cam.z;
  cam.userMoved = true;
}
function posOf(id) { return id === ENTRY ? ENTRY_POS : app.g.nodes.get(id); }
let stageW = 0, stageH = 0;

function nodeAt(x, y) {
  for (const n of app.g.nodes.values()) {
    const c = toPx(n);
    if (Math.abs(x - c.x) < NW / 2 + 6 && Math.abs(y - c.y) < NH / 2 + 6) return n;
  }
  return null;
}

function entryAt(x, y) {
  const c = toPx(ENTRY_POS);
  return Math.hypot(x - c.x, y - c.y) < 34;
}

/** Curved wire between two points: control points pull horizontally. */
function wire(a, b) {
  const dx = b.x - a.x;
  return [a, { x: a.x + dx * 0.5, y: a.y }, { x: b.x - dx * 0.5, y: b.y }, b];
}

function bez(p, t) {
  const u = 1 - t;
  return {
    x: u * u * u * p[0].x + 3 * u * u * t * p[1].x + 3 * u * t * t * p[2].x + t * t * t * p[3].x,
    y: u * u * u * p[0].y + 3 * u * u * t * p[1].y + 3 * u * t * t * p[2].y + t * t * t * p[3].y,
  };
}

function edgeAt(x, y) {
  for (let i = 0; i < app.g.edges.length; i++) {
    const p = wire(toPx(posOf(app.g.edges[i].from)), toPx(posOf(app.g.edges[i].to)));
    for (let k = 0; k <= 24; k++) {
      const q = bez(p, k / 24);
      if (Math.hypot(x - q.x, y - q.y) < 9 / cam.z) return i;
    }
  }
  return -1;
}

/* ============================ effects ============================ */

const fx = { parts: [], rings: [], texts: [], shake: 0, confetti: false };
const trails = new WeakMap();
const sprites = {};

function glowSprite(color) {
  if (sprites[color]) return sprites[color];
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, '#ffffff');
  grd.addColorStop(0.22, color);
  grd.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 64);
  sprites[color] = c;
  return c;
}

function burst(x, y, color, n = 14, speed = 3) {
  if (fx.parts.length > 160) return;
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const v = speed * (0.4 + Math.random());
    fx.parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 1, color, r: 1.5 + Math.random() * 2.5 });
  }
}

function ring(x, y, color) { if (fx.rings.length < 10) fx.rings.push({ x, y, r: 8, life: 1, color }); }
function floatText(x, y, text, color) { if (fx.texts.length < 12) fx.texts.push({ x, y, text, life: 1, color }); }

function stepFx() {
  for (const p of fx.parts) { p.x += p.vx; p.y += p.vy; p.vx *= 0.93; p.vy = p.vy * 0.93 + 0.04; p.life -= 0.028; }
  fx.parts = fx.parts.filter(p => p.life > 0);
  for (const r of fx.rings) { r.r += 2.6; r.life -= 0.045; }
  fx.rings = fx.rings.filter(r => r.life > 0);
  for (const t of fx.texts) { t.y -= 0.9; t.life -= 0.02; }
  fx.texts = fx.texts.filter(t => t.life > 0);
  fx.shake *= 0.86;
  if (fx.shake < 0.05) fx.shake = 0;
}

function drawFx() {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const p of fx.parts) {
    ctx.globalAlpha = Math.max(0, p.life);
    ctx.drawImage(glowSprite(p.color), p.x - p.r * 3, p.y - p.r * 3, p.r * 6, p.r * 6);
  }
  ctx.restore();
  ctx.globalAlpha = 1;
  for (const r of fx.rings) {
    ctx.globalAlpha = Math.max(0, r.life);
    ctx.strokeStyle = r.color;
    ctx.lineWidth = 2.5 * r.life + 0.5;
    ctx.beginPath();
    ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  ctx.textAlign = 'center';
  ctx.font = `700 15px ${FONT_DISPLAY}`;
  for (const t of fx.texts) {
    ctx.globalAlpha = Math.max(0, t.life);
    ctx.fillStyle = t.color;
    ctx.fillText(t.text, t.x, t.y);
  }
  ctx.globalAlpha = 1;
  if (fx.confetti) {
    // Confetti is spawned once on a win and drifts down as a short-lived shower.
    fx.confetti = false;
    for (let i = 0; i < 50; i++) {
      const hues = ['#22d3ee', '#818cf8', '#f472b6', '#fbbf24', '#34d399'];
      fx.parts.push({ x: cam.x + (stageW * (0.2 + Math.random() * 0.6)) / cam.z, y: cam.y - 10 / cam.z, vx: (Math.random() - 0.5) * 3, vy: 1 + Math.random() * 3, life: 1.3, color: hues[i % hues.length], r: 2 + Math.random() * 2 });
    }
  }
}

let lastOkFx = 0, lastFailFx = 0;
function onRecord(type, ok, reason, at) {
  const color = REQ_COLOR[type];
  if (ok) {
    app.streak++;
    app.bestStreak = Math.max(app.bestStreak, app.streak);
    const now = performance.now();
    if (now - lastOkFx > 150) {
      lastOkFx = now;
      const e = toPx(ENTRY_POS);
      ring(e.x, e.y, color);
      floatText(e.x + 34, e.y - 18, '+1', color);
    }
    if ([10, 25, 50, 100, 200].includes(app.streak)) milestone(app.streak);
    bumpStreak();
  } else {
    app.streak = 0;
    bumpStreak();
    const p = toPx(at);
    const now = performance.now();
    if (now - lastFailFx > 120) {
      lastFailFx = now;
      burst(p.x, p.y, '#fb7185', 8, 2.2);
      ring(p.x, p.y, '#fb7185');
      floatText(p.x, p.y - 42, '✕', '#fb7185');
    }
    if (reason === 'connection_limit' || reason === 'oom' || reason === 'queue_full') fx.shake = Math.max(fx.shake, 5);
  }
}

let bannerTimer = 0;
function milestone(n) {
  const b = $('banner');
  const label = { 10: 'Streak 10', 25: 'On fire 25', 50: 'Unstoppable 50', 100: 'Legendary 100', 200: 'Untouchable 200' }[n] || `Streak ${n}`;
  b.textContent = label;
  b.classList.remove('show');
  void b.offsetWidth;
  b.classList.add('show');
  sound.milestone();
  const e = toPx(ENTRY_POS);
  burst(e.x + 30, e.y, '#f472b6', 26, 4);
}

let lastBumpAt = 0;
function bumpStreak() {
  $('m-streak').textContent = String(app.streak);
  const now = performance.now();
  if (now - lastBumpAt < 200) return;
  lastBumpAt = now;
  const box = $('streakBox');
  box.classList.remove('bump');
  void box.offsetWidth;
  box.classList.add('bump');
}

/* ============================ drawing ============================ */

function rr(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function utilOf(n) {
  if (n.kind === 'queue') return n.queue.length / Math.max(1, n.cfg.queueMax);
  if (n.kind === 'lb') return Math.min(1, n.cpu.length / Math.max(1, n.cfg.cores));
  return Math.min(1, Math.max(n.inUse / Math.max(1, n.cfg.maxConn), n.cpu.length / Math.max(1, n.cfg.cores)));
}

function loadColor(u) { return u < 0.6 ? '#34d399' : u < 0.85 ? '#fbbf24' : '#fb7185'; }

function summary(n) {
  const c = n.cfg;
  switch (n.kind) {
    case 'lb': return c.lbAlgo.replace('_', ' ');
    case 'service': return `${c.maxConn} conns`;
    case 'cache': return `${c.cacheMb} MB cache`;
    case 'db': return `${c.indexCount} ${c.indexCount === 1 ? 'index' : 'indexes'} · ${c.iops} IOPS`;
    default: return `depth ${n.queue.length}/${c.queueMax}`;
  }
}

let bgCv = null, bgKey = '';
function drawBackground() {
  const key = `${stageW}x${stageH}x${DPR}`;
  if (!bgCv || bgKey !== key) {
    bgKey = key;
    bgCv = document.createElement('canvas');
    bgCv.width = Math.round(stageW * DPR);
    bgCv.height = Math.round(stageH * DPR);
    const g2 = bgCv.getContext('2d');
    g2.scale(DPR, DPR);
    g2.fillStyle = '#0b0e1b';
    g2.fillRect(0, 0, stageW, stageH);
    const g = g2.createRadialGradient(stageW * 0.5, stageH * 0.45, 40, stageW * 0.5, stageH * 0.45, Math.max(stageW, stageH) * 0.7);
    g.addColorStop(0, 'rgba(129,140,248,0.10)');
    g.addColorStop(1, 'rgba(129,140,248,0)');
    g2.fillStyle = g;
    g2.fillRect(0, 0, stageW, stageH);
  }
  ctx.drawImage(bgCv, 0, 0, stageW, stageH);
}

function drawWires(t) {
  for (const e of app.g.edges) {
    const p = wire(toPx(posOf(e.from)), toPx(posOf(e.to)));
    const hot = app.from === e.from;
    ctx.lineCap = 'round';
    ctx.strokeStyle = hot ? 'rgba(34,211,238,0.5)' : 'rgba(148,163,255,0.22)';
    ctx.lineWidth = 6;
    ctx.beginPath(); ctx.moveTo(p[0].x, p[0].y); ctx.bezierCurveTo(p[1].x, p[1].y, p[2].x, p[2].y, p[3].x, p[3].y); ctx.stroke();
    ctx.strokeStyle = hot ? '#22d3ee' : 'rgba(165,180,252,0.55)';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 10]);
    ctx.lineDashOffset = -t / 40;
    ctx.stroke();
    ctx.setLineDash([]);
    const m = bez(p, 0.5);
    const d = bez(p, 0.52);
    const ang = Math.atan2(d.y - m.y, d.x - m.x);
    ctx.fillStyle = hot ? '#22d3ee' : 'rgba(165,180,252,0.8)';
    ctx.beginPath();
    ctx.moveTo(m.x + Math.cos(ang) * 8, m.y + Math.sin(ang) * 8);
    ctx.lineTo(m.x + Math.cos(ang + 2.4) * 6, m.y + Math.sin(ang + 2.4) * 6);
    ctx.lineTo(m.x + Math.cos(ang - 2.4) * 6, m.y + Math.sin(ang - 2.4) * 6);
    ctx.fill();
  }
}

function drawEntry(t) {
  const e = toPx(ENTRY_POS);
  const pulse = 0.5 + 0.5 * Math.sin(t / 380);
  ctx.beginPath();
  ctx.arc(e.x, e.y, 30 + pulse * 6, 0, Math.PI * 2);
  ctx.fillStyle = `rgba(52,211,153,${0.08 + pulse * 0.06})`;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(e.x, e.y, 26, 0, Math.PI * 2);
  ctx.fillStyle = '#818cf8';
  ctx.fill();
  drawIcon(ctx, 'clients', e.x, e.y, 26, '#0b0e1b', 2.2);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#c7cdf5';
  ctx.font = `600 12px ${FONT_BODY}`;
  ctx.fillText('Clients', e.x, e.y + 44);
}

function drawNode(n, t) {
  const c = toPx(n);
  const x = c.x - NW / 2, y = c.y - NH / 2;
  const hue = KIND_HUE[n.kind];
  const busy = n.cpu.length + n.disk.length + n.inUse > 0;
  const sel = app.sel === n.id;
  const pending = app.from === n.id;
  // A node's state is shown in its label: stopped, draining for a restart, or marked down by the balancer.
  const state = n.down ? { text: 'stopped', col: '#fb7185' } : n.draining ? { text: 'draining', col: '#fbbf24' } : n.lbDown ? { text: 'marked down', col: '#94a3b8' } : null;

  // Glow shell
  ctx.save();
  ctx.shadowColor = state ? state.col : hue;
  ctx.shadowBlur = sel ? 24 : 0;
  rr(x, y, NW, NH, 18);
  const body = ctx.createLinearGradient(x, y, x, y + NH);
  body.addColorStop(0, '#202a55');
  body.addColorStop(1, '#141a36');
  ctx.fillStyle = body;
  ctx.fill();
  ctx.restore();

  rr(x, y, NW, NH, 18);
  ctx.lineWidth = sel ? 2.5 : 1.5;
  ctx.strokeStyle = sel ? '#ffffff' : state ? state.col : hue + 'aa';
  if (state && n.down) ctx.setLineDash([3, 5]); // a stopped node is drawn dashed
  ctx.stroke();
  ctx.setLineDash([]);

  if (pending) {
    rr(x - 7, y - 7, NW + 14, NH + 14, 22);
    ctx.setLineDash([5, 6]);
    ctx.lineDashOffset = -t / 30;
    ctx.strokeStyle = '#22d3ee';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Icon badge with a live ring when busy
  const bx = x + 14, by = y + 14, bs = 44;
  rr(bx, by, bs, bs, 13);
  ctx.fillStyle = hue + '33';
  ctx.fill();
  if (busy) {
    const p = 0.5 + 0.5 * Math.sin(t / 160);
    ctx.beginPath();
    ctx.arc(bx + bs / 2, by + bs / 2, bs / 2 + 3 + p * 5, 0, Math.PI * 2);
    ctx.strokeStyle = hue + Math.round(120 - p * 90).toString(16).padStart(2, '0');
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  drawIcon(ctx, KIND_ICON[n.kind], bx + bs / 2, by + bs / 2, 26, hue, 2.2);

  // Labels
  ctx.textAlign = 'left';
  ctx.fillStyle = '#eef0ff';
  ctx.font = `600 14px ${FONT_DISPLAY}`;
  ctx.fillText(KIND_LABEL[n.kind], x + 68, y + 31);
  ctx.fillStyle = state ? state.col : '#8d94bd';
  ctx.font = `500 11px ${FONT_BODY}`;
  ctx.fillText(state ? state.text : summary(n), x + 68, y + 49);

  // Size chip
  const chip = ['', 'S', 'M', 'L'][n.size];
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  rr(x + NW - 34, y + 10, 24, 18, 9);
  ctx.fill();
  ctx.fillStyle = '#c7cdf5';
  ctx.font = `700 11px ${FONT_DISPLAY}`;
  ctx.textAlign = 'center';
  ctx.fillText(chip, x + NW - 22, y + 23);

  // Load bar
  const u = utilOf(n);
  rr(x + 14, y + NH - 20, NW - 28, 7, 4);
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  ctx.fill();
  if (u > 0) {
    ctx.save();
    rr(x + 14, y + NH - 20, Math.max(7, (NW - 28) * u), 7, 4);
    ctx.fillStyle = loadColor(u);
    ctx.fill();
    ctx.restore();
  }
}

let vpk = [];
function drawPackets(t) {
  const s = app.sim;
  if (!s) return;
  ctx.globalCompositeOperation = 'lighter';
  vpk = vpk.filter(e => app.vclock - e.born < VIS_HOP_MS);
  for (const e of vpk) { e.total = 1; e.rem = 1 - (app.vclock - e.born) / VIS_HOP_MS; }
  const net = vpk;
  const stride = Math.max(1, Math.ceil(net.length / 350));
  for (let ti = 0; ti < net.length; ti += stride) {
    const task = net[ti];
    if (!task.from || !task.to || !task.total || !task.req.vis || task.ret) continue;
    const f = 1 - Math.max(0, task.rem) / task.total;
    const q = bez(wire(toPx(task.from), toPx(task.to)), f); // same curve as the drawn wire
    const x = q.x, y = q.y;
    const color = REQ_COLOR[task.req.type];
    let tr = trails.get(task);
    if (!tr) { tr = []; trails.set(task, tr); }
    tr.push({ x, y });
    if (tr.length > 8) tr.shift();
    if (tr.length > 1) {
      ctx.lineCap = 'round';
      ctx.strokeStyle = color;
      ctx.globalAlpha = 0.45;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(tr[0].x, tr[0].y);
      for (let i = 1; i < tr.length; i++) ctx.lineTo(tr[i].x, tr[i].y);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    ctx.drawImage(glowSprite(color), x - 14, y - 14, 28, 28);
  }
  // Work sitting on nodes: small comets in a row above the card, queued messages above too.
  for (const n of s.g.nodes.values()) {
    const c = toPx(n);
    n.cpu.filter(t => t.req.vis).slice(0, 18).forEach((task, i) => {
      const px = c.x - NW / 2 + 16 + (i % 9) * 14, py = c.y + NH / 2 + 12 + Math.floor(i / 9) * 12;
      ctx.drawImage(glowSprite(REQ_COLOR[task.req.type]), px - 7, py - 7, 14, 14);
    });
    n.queue.slice(0, 24).forEach((r, i) => {
      const px = c.x - NW / 2 + 16 + (i % 10) * 13, py = c.y - NH / 2 - 10 - Math.floor(i / 10) * 12;
      ctx.drawImage(glowSprite(REQ_COLOR[r.type]), px - 7, py - 7, 14, 14);
    });
  }
  for (const n of s.g.nodes.values()) {
    const c = toPx(n);
    n.waitQ.filter(r => r.vis).slice(0, 10).forEach((r, i) => {
      const px = c.x - NW / 2 - 18, py = c.y - NH / 2 + 22 + i * 13;
      ctx.drawImage(glowSprite(REQ_COLOR[r.type]), px - 7, py - 7, 14, 14);
    });
    if (n.waitQ.length) {
      ctx.textAlign = 'right';
      ctx.fillStyle = '#fbbf24';
      ctx.font = `600 11px ${FONT_BODY}`;
      ctx.fillText(`waiting ${n.waitQ.length}`, c.x - NW / 2 - 24, c.y - NH / 2 + 12);
    }
    if (n.kind === 'service' || n.kind === 'cache' || n.kind === 'db') {
      const full = n.inUse >= n.cfg.maxConn * 0.8;
      ctx.textAlign = 'center';
      ctx.fillStyle = full ? '#fbbf24' : '#8d94bd';
      ctx.font = `600 11px ${FONT_BODY}`;
      ctx.fillText(`${n.inUse}/${n.cfg.maxConn} connections held`, c.x, c.y - NH / 2 - 8);
    }
  }
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = 1;
}

let gridPat = null;
function drawGrid() {
  if (!gridPat) {
    const tile = document.createElement('canvas');
    tile.width = 28;
    tile.height = 28;
    const tg = tile.getContext('2d');
    tg.fillStyle = 'rgba(148,163,255,0.16)';
    tg.fillRect(0, 0, 1.6, 1.6);
    gridPat = ctx.createPattern(tile, 'repeat');
  }
  ctx.fillStyle = gridPat;
  ctx.fillRect(cam.x, cam.y, stageW / cam.z, stageH / cam.z);
}

function draw(now) {
  const shx = fx.shake ? (Math.random() - 0.5) * fx.shake : 0;
  const shy = fx.shake ? (Math.random() - 0.5) * fx.shake : 0;
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  drawBackground();
  ctx.setTransform(DPR * cam.z, 0, 0, DPR * cam.z, (-cam.x * cam.z + shx) * DPR, (-cam.y * cam.z + shy) * DPR);
  drawGrid();
  drawWires(now);
  drawEntry(now);
  for (const n of app.g.nodes.values()) drawNode(n, now);
  drawPackets(now);
  stepFx();
  drawFx();
}

/* ============================ rules and run control ============================ */

function canRun() {
  const kinds = new Set([...app.g.nodes.values()].map(n => n.kind));
  const missing = app.scen.required.filter(k => !kinds.has(k));
  if (missing.length) return `Add: ${missing.map(k => KIND_LABEL[k]).join(', ')}`;
  if (!app.g.edges.some(e => e.from === ENTRY)) return 'Connect Clients to the first component';
  return null;
}

function costPerHour() {
  let c = 0;
  for (const n of app.g.nodes.values()) {
    const k = n.cfg;
    c += k.cores * 0.04 + (k.memMb / 1024) * 0.006 + (k.iops / 1000) * 0.03 + (k.netMbps / 1000) * 0.02;
  }
  return c;
}

function addNode(kind, x, y) {
  const id = app.g.nextId++;
  app.g.nodes.set(id, makeNode(id, kind, x, y, 1));
  app.sel = id;
}

function removeNode(id) {
  app.g.nodes.delete(id);
  app.g.edges = app.g.edges.filter(e => e.from !== id && e.to !== id);
  if (app.sel === id) app.sel = null;
  if (app.from === id) app.from = null;
}

function afterEdit() { save(); renderPanel(); refreshHint(); }
function editable() { return app.phase === 'design'; }
function hint(msg) { $('hint').textContent = msg; }

function refreshHint() {
  const msgs = {
    run: 'Watch the packets. Pause to inspect a node.',
    paused: 'Paused. Resume, or Stop to edit the design.',
    done: 'Run over. Read the result, then edit or run again.',
  };
  const why = app.phase === 'design' ? canRun() : null;
  hint(app.phase === 'design' ? (why || 'Ready. Press Run to start. Drag nodes to move them, scroll to zoom.') : msgs[app.phase]);
  $('runBtn').classList.toggle('ready', app.phase === 'design' && !why);
}

function syncRunButtons() {
  const run = $('runBtn');
  const label = app.phase === 'run' ? ['pause', 'Pause'] : app.phase === 'paused' ? ['play', 'Resume'] : app.phase === 'done' ? ['reset', 'Run again'] : ['play', 'Run'];
  run.innerHTML = `${iconSvg(label[0])}<span>${label[1]}</span>`;
  $('restartBtn').hidden = app.phase === 'design';
  $('restartBtn').innerHTML = iconSvg('reset');
  const edit = $('editBtn');
  edit.hidden = app.phase === 'design';
  edit.innerHTML = `${iconSvg('stop')}<span>Stop</span>`;
}

function start() {
  const inc = app.scen.incident;
  if (inc) {
    if (app.stage === 'brief') app.stage = 'investigate';
    else if (app.stage === 'diagnose') return showDiagnosis(app.lastSim);
  }
  const why = canRun();
  if (why) return hint(why);
  if (app.level === 'beginner' && !inc) for (const n of app.g.nodes.values()) n.cfg.lbAlgo = 'least_load';
  app.sim = new Sim(app.g, app.scen, Date.now() % 1000000);
  app.sim.on('record', o => onRecord(o.type, o.ok, o.reason, o.at));
  app.sim.visRate = app.packetRate;
  app.sim.on('hop', (req, a, b) => { if (req.vis && vpk.length < 600) vpk.push({ req, from: a, to: b, born: app.vclock }); });
  app.vclock = 0;
  vpk = [];
  app.lastBucket = 0;
  tele = newTele();
  app.streak = 0;
  bumpStreak();
  resetSoundState();
  sound.select();
  app.phase = 'run';
  app.acc = 0;
  app.sel = null;
  hideResult();
  renderPanel();
  syncRunButtons();
  refreshHint();
}

function stop() {
  app.phase = 'design';
  app.sim = null;
  hideResult();
  renderPanel();
  syncRunButtons();
  refreshHint();
}

function finishRun() {
  app.phase = 'done';
  vpk = [];
  app.lastSim = app.sim;
  syncRunButtons();
  showResult();
  refreshHint();
}

/* ============================ results ============================ */

/** What to try next, by the most common failure. */
const ADVICE = {
  stale_read: 'Make writes invalidate the cache, so it stops serving old answers.',
  connection_limit: 'Callers were turned away at a full connection pool. Add nodes or size up that tier, or speed up what it waits on.',
  queue_full: 'The queue filled. Add queue workers, or add Service capacity so it drains faster.',
  oom: 'A node ran out of memory. Size it up or spread its load over more nodes.',
  incomplete_path: 'Some request type has nowhere to finish. Check the wiring: writes and uncached reads need a Database.',
  dependency_timeout: 'Services waited on something downstream. Make that tier faster: an index, a cache or a bigger node.',
  timeout: 'Requests waited in line past the client timeout. Add capacity at the busiest node.',
  deadlock: 'Writes locked the same keys in different orders. The database aborted one of each pair.',
  deadline_exceeded: 'Requests were already too old on arrival, so they were skipped.',
  node_down: 'Requests went to a stopped node. Faster health checks, or draining before a restart, shortens that window.',
  no_healthy_target: 'Every target behind the balancer was marked down at once. Keep some in rotation.',
};

/** Short, factual tips for the results card, from the run's own counters. */
function diagnose(s) {
  const tips = [];
  let busy = null;
  for (const [id, N] of Object.entries(tele.nodes)) {
    for (const [what, samples] of [['CPU', N.cpu], ['disk', N.diskU], ['network', N.nicU]]) {
      const share = samples.reduce((a, b) => a + b, 0) / Math.max(1, samples.length);
      if (!busy || share > busy.share) busy = { id, name: N.name, what, share };
    }
  }
  if (busy) tips.push(`Busiest over the whole run: ${busy.name} #${busy.id} ${busy.what}, ${Math.round(busy.share * 100)}% on average.`);
  const top = Object.entries(s.stats.reasons).sort((a, b) => b[1] - a[1])[0];
  if (top && ADVICE[top[0]]) tips.push(ADVICE[top[0]]);
  const r = s.result();
  if (!r.latOk) tips.push(`p95 was ${Math.round(r.p95)} ms against a ${s.sc.maxP95} ms limit. Open a slow trace in Telemetry to see where the time goes.`);
  if (r.win) tips.push(`It costs $${costPerHour().toFixed(2)} an hour. Try to hold the same limits with less.`);
  return tips;
}

function showResultBase() {
  const s = app.sim;
  const r = s.result();
  let stars = 0;
  if (r.win) {
    stars = r.failRate <= app.scen.maxFailRate / 2 ? 3 : 2;
    sound.win();
    fx.confetti = true;
  } else {
    sound.lose();
  }
  const top = Object.entries(s.stats.reasons)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([k, v]) => `<li><b>${v}×</b> ${REASON_TEXT[k]}</li>`)
    .join('');
  const tips = diagnose(s).map(t => `<li>${t}</li>`).join('');
  const idx = SCENARIOS.findIndex(x => x.id === app.scen.id);
  const next = r.win && idx < SCENARIOS.length - 1 ? `<button class="btn primary" data-act="next">Next scenario ${iconSvg('play')}</button>` : '';
  const starRow = [0, 1, 2].map(i => `<span class="star ${i < stars ? 'on' : ''}">${iconSvg('star')}</span>`).join('');
  $('result').innerHTML = `<div class="card">
    <p class="kicker">${r.win ? 'Held' : 'Broke'} · best streak ${app.bestStreak}</p>
    <h2>${r.win ? 'The design held the spike.' : 'The design broke under the spike.'}</h2>
    ${r.win ? `<div class="stars" aria-label="${stars} of 3 stars">${starRow}</div>` : ''}
    <p>Failure rate <b>${(r.failRate * 100).toFixed(1)}%</b> against a ${(app.scen.maxFailRate * 100).toFixed(0)}% limit, over ${r.total.toLocaleString()} requests.</p>
    ${top ? `<h3>What failed</h3><ul>${top}</ul>` : ''}
    ${dbStatsHtml(s)}
    <h3>What to take away</h3><ul>${tips}</ul>
    <div class="actions">
      <button class="btn" data-act="edit">${iconSvg('connect')}Edit design</button>
      <button class="btn primary" data-act="again">${iconSvg('reset')}Run again</button>
      ${next}
    </div>
  </div>`;
  $('result').hidden = false;
}

function showResult() {
  const inc = app.scen.incident;
  if (inc && app.stage === 'investigate') {
    app.stage = 'diagnose';
    app.diagFeedback = '';
    return showDiagnosis(app.lastSim);
  }
  showResultBase();
  if (inc) {
    const r = app.lastSim.result();
    const card = $('result').querySelector('.card');
    card.querySelector('h2').textContent = r.win ? 'Incident resolved' : 'Still open';
    card.querySelector('.kicker').textContent = `${inc.tier} incident · ${r.win ? 'resolved' : 'open'}`;
    card.insertAdjacentHTML('afterbegin', postmortemHtml(inc));
  }
}

function hideResult() { $('result').hidden = true; }

const pctTxt = v => `${(v * 100).toFixed(1)}%`;

/** Plain-language evidence from the investigation run, taken from the telemetry and counters. */
function evidenceFor(s) {
  const out = [];
  const c = s.stats.cache, tot = c.hit + c.miss;
  if (tot) {
    out.push(`Cache hit rate ${pctTxt(c.hit / tot)}`);
    if (c.stale) out.push(`${pctTxt(c.stale / tot)} of cache hits returned data older than the source`);
  }
  for (const [id, N] of Object.entries(tele.nodes)) {
    const cpu = N.cpu.filter(Number.isFinite);
    const avg = cpu.reduce((a2, b2) => a2 + b2, 0) / Math.max(1, cpu.length);
    const peak = cpu.length ? Math.max(...cpu) : 0;
    out.push(`${N.name} #${id}: average CPU ${pctTxt(avg)}, peak ${pctTxt(peak)}`);
  }
  const r = s.result();
  out.push(`Failure rate ${pctTxt(r.failRate)}, p95 ${Math.round(s.p95(10000))} ms`);
  const top = Object.entries(s.stats.reasons).sort((a2, b2) => b2[1] - a2[1])[0];
  if (top) out.push(`Most common failure: ${REASON_TEXT[top[0]]}`);
  return out;
}

function loadIncident(sc) {
  app.scen = sc;
  app.g = graphFromPreset(sc.incident.preset);
  app.sel = null;
  app.from = null;
  app.stage = 'brief';
  app.lastSim = null;
  app.diagFeedback = '';
  if (app.level === 'beginner') { app.level = 'intermediate'; syncLevel(); }
  stop();
  syncScenarios();
  save();
  showBrief();
  if (onPhone()) fitView();
}

function pick(sc) {
  sound.select();
  if (sc.incident) return loadIncident(sc);
  setScenario(sc);
}

function showBrief() {
  const inc = app.scen.incident;
  $('result').innerHTML = `<div class="card"><p class="kicker">${inc.tier} incident</p><h2>${inc.title}</h2>
    <p><b>Alert.</b> ${inc.alert}</p><p>${inc.brief}</p>${inc.timeline ? `<p><b>Timeline.</b> ${inc.timeline}</p>` : ''}<p class="muted">${inc.constraint}</p>
    <div class="actions"><button class="btn primary" data-act="investigate">${iconSvg('play')}Investigate the shipped design</button></div></div>`;
  $('result').hidden = false;
}

function showDiagnosis(s) {
  const inc = app.scen.incident;
  app.lastSim = s;
  const ev = evidenceFor(s);
  const opts = inc.diagnose.options.map((o, i) => `<button class="btn diag" data-act="diag" data-i="${i}">${o.label}</button>`).join('');
  const note = app.diagFeedback ? `<p class="note">${app.diagFeedback}</p>` : '';
  $('result').innerHTML = `<div class="card"><p class="kicker">Diagnose · ${inc.tier} incident</p><h2>${inc.title}</h2>
    <h3>Evidence from the investigation run</h3><ul>${ev.map(e => `<li>${e}</li>`).join('')}</ul>
    <h3>${inc.diagnose.question}</h3>
    <div class="actions" style="flex-direction:column;align-items:stretch">${opts}</div>${note}</div>`;
  $('result').hidden = false;
}

function answerDiagnosis(i) {
  const opt = app.scen.incident.diagnose.options[i];
  if (opt.ok) {
    app.stage = 'fix';
    app.diagFeedback = '';
    $('result').innerHTML = `<div class="card"><p class="kicker">Diagnosis confirmed</p><h2>${opt.label}</h2><p>${opt.why}</p>
      <div class="actions"><button class="btn primary" data-act="fix">${iconSvg('connect')}Design the fix</button></div></div>`;
    sound.milestone();
  } else {
    app.diagFeedback = `Not that one. ${opt.why}`;
    showDiagnosis(app.lastSim);
  }
}

function postmortemHtml(inc) {
  const pm = inc.postmortem;
  return `<div class="pm"><h3>Postmortem</h3>
    <p><b>Mechanism.</b> ${pm.mechanism}</p>
    <p><b>Fixes that address it.</b></p><ul>${pm.fixes.map(f => `<li>${f}</li>`).join('')}</ul>
    <p><b>Traps.</b></p><ul>${pm.traps.map(t => `<li>${t}</li>`).join('')}</ul></div>`;
}


function dbStatsHtml(s) {
  const d = s.stats.db, c = s.stats.cache;
  const pct = v => `${(v * 100).toFixed(1)}%`;
  const cacheTotal = c.hit + c.miss, reads = d.idxReads + d.scanReads, pool = d.poolHit + d.poolMiss;
  const writes = s.stats.byType.write.ok + s.stats.byType.write.fail;
  const rows = [
    cacheTotal ? ['Cache hit rate', pct(c.hit / cacheTotal)] : null,
    reads ? ['Reads answered by an index', pct(d.idxReads / reads)] : null,
    pool ? ['Buffer pool hit rate', pct(d.poolHit / pool)] : null,
    writes ? ['Index page writes per write', (d.idxWrites / writes).toFixed(2)] : null,
    ['Network bytes sent', `${(s.stats.net.bytes / 1048576).toFixed(1)} MB`],
  ].filter(Boolean);
  return `<h3>How the database and cache behaved</h3>${tbl(['Measure', 'Value'], rows)}`;
}

/* ============================ sound cues from events ============================ */

let prevOk = 0, prevFail = 0, lastTickAt = 0, lastRejectAt = 0, spikeFired = false;

function resetSoundState() { prevOk = 0; prevFail = 0; lastTickAt = 0; lastRejectAt = 0; spikeFired = false; }

function pumpSound(s) {
  if (!spikeFired && s.t >= app.scen.spike.at * 1000) { spikeFired = true; sound.spike(); }
  const now = performance.now();
  if (s.stats.fail > prevFail && now - lastRejectAt > 300) { sound.reject(); lastRejectAt = now; }
  if (s.stats.ok > prevOk && now - lastTickAt > 110) { sound.tick(app.streak); lastTickAt = now; }
  prevOk = s.stats.ok;
  prevFail = s.stats.fail;
}

/* ============================ HUD and panels ============================ */

function updateHud() {
  const s = app.sim;
  const total = s ? s.stats.ok + s.stats.fail : 0;
  $('m-rps').textContent = s ? s.currentRps().toFixed(0) : '–';
  $('m-ok').textContent = total ? `${((s.stats.ok / total) * 100).toFixed(1)}%` : '–';
  $('m-p95').textContent = s ? `${Math.round(s.p95())} ms` : '–';
  $('m-cost').textContent = `$${costPerHour().toFixed(2)}/hr`;
  $('m-time').textContent = s ? `${Math.max(0, app.scen.durationSec - s.t / 1000).toFixed(0)}s` : `${app.scen.durationSec}s`;
  $('types').innerHTML = REQ_TYPES.map(t => {
    const b = s ? s.stats.byType[t] : { ok: 0, fail: 0 };
    return `<span class="leg" style="color:${REQ_COLOR[t]}"><i style="background:${REQ_COLOR[t]}"></i><span style="color:#dfe3ff">${REQ_LABEL[t]}</span><b>${b.ok}</b><span class="bad">${b.fail}</span></span>`;
  }).join('');
}

function briefHtml() {
  const s = app.scen;
  const mix = REQ_TYPES.map(t => `
    <div class="mixrow"><i style="background:${REQ_COLOR[t]}"></i><span>${REQ_LABEL[t]}</span><b>${Math.round(s.mix[t] * 100)}%</b></div>
    <div class="mixbar"><b style="width:${s.mix[t] * 100}%;background:${REQ_COLOR[t]}"></b></div>`).join('');
  const req = s.required.map(k => `<span class="chip">${iconSvg(KIND_ICON[k])}${KIND_LABEL[k]}</span>`).join('');
  return `<h2>${s.name}</h2><p>${s.challenge ?? s.incident.alert}</p>
    <h3>Traffic mix</h3><div class="mix">${mix}</div>
    <h3>Must be present</h3><div class="chips">${req}</div>
    <p class="muted" style="margin-top:14px">Base ${s.baseRps} req/s, spiking ×${s.spike.mult} for ${s.spike.dur}s. Fail limit ${(s.maxFailRate * 100).toFixed(0)}%${s.maxP95 ? `, p95 under ${s.maxP95} ms` : ''}. Each packet on screen is ${s.batch > 1 ? 'a batch of ' + s.batch + ' real requests' : 'one real request'}.</p>`;
}

/** Behaviour choices a node can make. Each set is merged into the node's config. */
const BEHAVIOUR = {
  lb: [{ title: 'Health checks: how fast a dead node is taken out of rotation', options: [
    { label: 'Every 1 s, 3 misses (shipped)', set: { hbIntervalMs: 1000, hbMisses: 3 } },
    { label: 'Every 0.5 s, 2 misses', set: { hbIntervalMs: 500, hbMisses: 2 } },
    { label: 'Every 0.25 s, 2 misses', set: { hbIntervalMs: 250, hbMisses: 2 } },
  ] }],
  cache: [
    { title: 'Misses for a key that does not exist', options: [
      { label: 'Not cached (shipped)', set: { negTtlSec: 0 } },
      { label: 'Cache not-found for 60 s', set: { negTtlSec: 60 } },
    ] },
    { title: 'Restarts', options: [
      { label: 'Stop at once (shipped)', set: { drainSec: 0 } },
      { label: 'Drain for 5 s first', set: { drainSec: 5 } },
    ] },
    { title: 'Restart order in a rollout', options: [
      { label: 'Same time (shipped)', set: { restartWave: null } },
      { label: 'Wave 1', set: { restartWave: 1 } },
      { label: 'Wave 2', set: { restartWave: 2 } },
      { label: 'Wave 3', set: { restartWave: 3 } },
    ] },
  ],
  service: [{ title: 'Rule CPU per request', options: [
    { label: 'As shipped', set: { ruleCostMs: null } },
    { label: 'Rewritten (0.2 ms)', set: { ruleCostMs: 0.2 } },
  ] }],
};

function renderPanel() {
  const p = $('panel');
  const n = app.sel !== null ? app.g.nodes.get(app.sel) : undefined;
  if (!n) { p.innerHTML = briefHtml(); return; }
  const L = app.level, c = n.cfg;
  const dis = app.phase === 'design' ? '' : 'disabled';
  const field = (label, html) => `<label class="field"><span>${label}</span>${html}</label>`;
  const num = (f, v, step = 1) => `<input type="number" data-f="${f}" value="${v}" step="${step}" min="0" ${dis}>`;
  const held = n.kind === 'service' || n.kind === 'cache' || n.kind === 'db';
  const hue = KIND_HUE[n.kind];

  let h = `<div class="node-head"><div class="badge-lg" style="background:${hue}33;color:${hue}">${iconSvg(KIND_ICON[n.kind])}</div>
    <div><h2>${KIND_LABEL[n.kind]}</h2><span class="muted">Node #${n.id}</span></div></div>
    <p>${BLURB[n.kind]}</p>`;
  h += '<h3>Size</h3><div class="seg" style="display:inline-flex">' + [1, 2, 3].map(s =>
    `<button data-size="${s}" aria-pressed="${s === n.size}" ${dis}>${['', 'S', 'M', 'L'][s]}</button>`).join('') + '</div>';
  if (n.kind === 'lb' && L !== 'beginner') {
    h += '<h3>Algorithm</h3><div class="algos">' + Object.keys(ALGO_LABEL).map(a =>
      `<button class="algo" data-algo="${a}" aria-pressed="${a === c.lbAlgo}" ${dis}>${ALGO_LABEL[a]}</button>`).join('') + '</div>';
  }
  if (n.kind === 'lb' && L === 'beginner') h += '<p class="muted" style="margin-top:14px">Beginner uses least load automatically.</p>';
  if (L === 'advanced') {
    h += '<h3>Tuning</h3>';
    h += field('CPU cores', num('cores', c.cores));
    h += field('Memory MB', num('memMb', c.memMb, 128));
    h += field('Network Mbps', num('netMbps', c.netMbps, 100));
    if (held) {
      h += field('Max connections', num('maxConn', c.maxConn));
      h += field('Backlog', num('backlog', c.backlog));
    }
    if (n.kind === 'db') {
      h += field('Disk IOPS', num('iops', c.iops, 100));
      h += field('Indexes on table', num('indexCount', c.indexCount));
    }
    if (n.kind === 'cache') h += field('Cache MB', num('cacheMb', c.cacheMb, 64));
    if (n.kind === 'queue') {
      h += field('Max depth', num('queueMax', c.queueMax));
      h += field('Workers', num('workers', c.workers));
    }
  }
  if (n.kind === 'cache') {
    h += '<h3>Freshness</h3>';
    h += field('Entry TTL (seconds)', num('ttlSec', c.ttlSec, 10));
    h += field('Invalidate on write', `<input type="checkbox" data-f="invalidateOnWrite" ${c.invalidateOnWrite ? 'checked' : ''} ${dis}>`);
  }
  if (L !== 'beginner') {
    const opts = BEHAVIOUR[n.kind] || [];
    if (opts.length) {
      h += '<h3>Behaviour</h3>';
      for (const grp of opts) {
        h += `<p class="muted" style="margin:10px 0 6px">${grp.title}</p><div class="algos">` + grp.options.map(o => {
          const on = Object.keys(o.set).every(k => (c[k] ?? null) === o.set[k]);
          return `<button class="algo" data-beh-set='${JSON.stringify(o.set)}' aria-pressed="${on}" ${dis}>${o.label}</button>`;
        }).join('') + '</div>';
      }
    }
  }
  h += `<button class="btn danger danger-link" data-act="delete" ${dis}>${iconSvg('delete')}Delete node</button>`;
  if (tele.nodes[n.id]) h += miniSection(n.id);
  p.innerHTML = h;
  drawMini(n.id);
}

function setScenario(s) {
  app.scen = s;
  stop();
  syncScenarios();
  save();
}

const onPhone = () => window.matchMedia('(max-width: 700px)').matches;

function syncScenarios() {
  for (const b of document.querySelectorAll('#scens button')) {
    b.setAttribute('aria-pressed', String(b.dataset.id === app.scen.id));
  }
}

function syncLevel() {
  for (const b of document.querySelectorAll('#levels button')) b.setAttribute('aria-pressed', String(b.dataset.level === app.level));
}

function syncSound() {
  const b = $('soundBtn');
  const muted = sound.isMuted();
  b.innerHTML = iconSvg(muted ? 'mute' : 'sound');
  b.setAttribute('aria-pressed', String(!muted));
  b.title = !sound.available ? 'Audio not supported in this browser' : muted ? 'Sound off (M)' : 'Sound on (M)';
}

function setTool(tool, kind) {
  app.tool = tool;
  app.from = null;
  if (kind) app.placeKind = kind;
  for (const b of document.querySelectorAll('#rail .tool')) {
    b.classList.toggle('on', b.dataset.tool === tool && (tool !== 'place' || b.dataset.kind === app.placeKind));
  }
  if (tool === 'place') hint(`Tap empty canvas to place a ${KIND_LABEL[app.placeKind]}.`);
  else if (tool === 'connect') hint('Connect: tap the source, then the target. Clients can be a source.');
  else if (tool === 'delete') hint('Delete: tap a component or a wire.');
  else refreshHint();
}

function buildChrome() {
  $('logoMark').innerHTML = iconSvg('lb').replace('class="ic', 'style="color:#0b0e1b" class="ic');
  $('scens').innerHTML = SCENARIOS.map(s => `<button class="pill-btn" data-id="${s.id}" aria-pressed="false">${s.name}</button>`).join('');
  const tools = [
    { tool: 'select', label: 'Select', icon: 'select' },
    { grp: 'Place' },
    { tool: 'place', kind: 'lb', label: 'Balancer', icon: 'lb' },
    { tool: 'place', kind: 'service', label: 'Service', icon: 'service' },
    { tool: 'place', kind: 'cache', label: 'Cache', icon: 'cache' },
    { tool: 'place', kind: 'db', label: 'Database', icon: 'db' },
    { tool: 'place', kind: 'queue', label: 'Queue', icon: 'queue' },
    { grp: 'Wire' },
    { tool: 'connect', label: 'Connect', icon: 'connect' },
    { tool: 'delete', label: 'Delete', icon: 'delete' },
  ];
  $('rail').innerHTML = tools.map(t => t.grp
    ? `<div class="grp">${t.grp}</div>`
    : `<button class="tool" data-tool="${t.tool}" ${t.kind ? `data-kind="${t.kind}"` : ''} title="${t.label}">${iconSvg(t.icon)}<span>${t.label}</span></button>`).join('');
  $('speeds').innerHTML = [0.25, 1, 4, 16].map(s => `<button data-speed="${s}" aria-pressed="${s === app.speed}">${s}×</button>`).join('');
  $('pkts').innerHTML = [[1, 'All packets'], [0.33, '1 in 3'], [0.1, '1 in 10']]
    .map(([r, l]) => `<button data-rate="${r}" aria-pressed="${r === app.packetRate}">${l}</button>`).join('');
}

/* ============================ input ============================ */

const drag = { mode: null, node: null, origin: null, startX: 0, startY: 0, camX: 0, camY: 0, moved: false, lastDist: 0 };
const pointers = new Map();

function stagePoint(ev) {
  const r = cv.getBoundingClientRect();
  return { x: ev.clientX - r.left, y: ev.clientY - r.top };
}

/** Taps are handled on release, once we know the pointer did not drag. */
function handleTap(sx, sy) {
  const w = worldAt(sx, sy);
  const n = nodeAt(w.x, w.y);
  const onEntry = !n && entryAt(w.x, w.y);
  const id = onEntry ? ENTRY : n ? n.id : null;
  const edge = n || onEntry ? -1 : edgeAt(w.x, w.y);

  if (app.tool === 'select') {
    app.sel = n ? n.id : null;
    renderPanel();
    if (n && onPhone()) hint('Settings and charts for this component are below the canvas.');
    return;
  }
  if (!editable()) return hint('Stop the run to change the design.');

  if (app.tool === 'place') {
    if (n || onEntry || edge >= 0) return hint('Tap empty canvas to place a component.');
    addNode(app.placeKind, clamp(w.x, 40, WORLD_W - 40), clamp(w.y, 40, WORLD_H - 40));
    sound.place();
    burst(w.x, w.y, KIND_HUE[app.placeKind], 16, 3);
    afterEdit();
    return;
  }
  if (app.tool === 'connect') {
    if (id === null) { app.from = null; return refreshHint(); }
    if (app.from === null) {
      app.from = id;
      return hint('Now tap the component this one sends traffic to.');
    }
    if (id !== app.from && id !== ENTRY && !app.g.edges.some(e => e.from === app.from && e.to === id)) {
      app.g.edges.push({ from: app.from, to: id });
      sound.connect();
      const a = posOf(app.from), b = posOf(id);
      burst((a.x + b.x) / 2, (a.y + b.y) / 2, '#22d3ee', 14, 3);
    }
    app.from = null;
    afterEdit();
    return;
  }
  if (app.tool === 'delete') {
    if (n) { burst(w.x, w.y, '#fb7185', 14, 3); removeNode(n.id); }
    else if (edge >= 0) app.g.edges.splice(edge, 1);
    else return;
    sound.remove();
    afterEdit();
  }
}

cv.addEventListener('pointerdown', ev => {
  sound.unlock();
  cv.setPointerCapture(ev.pointerId);
  const p = stagePoint(ev);
  pointers.set(ev.pointerId, p);
  if (pointers.size === 2) {
    const [a, b] = [...pointers.values()];
    drag.mode = 'pinch';
    drag.moved = true;
    drag.lastDist = Math.hypot(a.x - b.x, a.y - b.y);
    return;
  }
  const w = worldAt(p.x, p.y);
  const n = nodeAt(w.x, w.y);
  drag.startX = p.x;
  drag.startY = p.y;
  drag.moved = false;
  drag.node = null;
  if (n && app.tool === 'select' && editable()) {
    drag.mode = 'node';
    drag.node = n;
    drag.origin = { x: n.x, y: n.y };
  } else {
    drag.mode = 'pan';
    drag.camX = cam.x;
    drag.camY = cam.y;
  }
});

cv.addEventListener('pointermove', ev => {
  if (!pointers.has(ev.pointerId)) return;
  const p = stagePoint(ev);
  pointers.set(ev.pointerId, p);
  if (drag.mode === 'pinch' && pointers.size >= 2) {
    const [a, b] = [...pointers.values()];
    const d = Math.hypot(a.x - b.x, a.y - b.y);
    if (drag.lastDist > 0) zoomAt((a.x + b.x) / 2, (a.y + b.y) / 2, d / drag.lastDist);
    drag.lastDist = d;
    return;
  }
  if (!drag.mode) return;
  const dx = p.x - drag.startX, dy = p.y - drag.startY;
  if (!drag.moved && Math.hypot(dx, dy) < 6) return;
  drag.moved = true;
  if (drag.mode === 'pan') {
    cam.x = drag.camX - dx / cam.z;
    cam.y = drag.camY - dy / cam.z;
    cam.userMoved = true;
  } else if (drag.mode === 'node') {
    drag.node.x = clamp(drag.origin.x + dx / cam.z, 40, WORLD_W - 40);
    drag.node.y = clamp(drag.origin.y + dy / cam.z, 40, WORLD_H - 40);
  }
});

function endPointer(ev) {
  if (!pointers.has(ev.pointerId)) return;
  pointers.delete(ev.pointerId);
  if (drag.mode === 'pinch') { drag.mode = null; return; }
  const mode = drag.mode;
  drag.mode = null;
  if (!mode) return;
  if (mode === 'node' && drag.moved) {
    app.sel = drag.node.id;
    save();
    renderPanel();
    return;
  }
  if (!drag.moved) handleTap(drag.startX, drag.startY);
  else if (mode === 'pan') save();
}

cv.addEventListener('pointerup', endPointer);
cv.addEventListener('pointercancel', endPointer);

cv.addEventListener('wheel', ev => {
  ev.preventDefault();
  const p = stagePoint(ev);
  zoomAt(p.x, p.y, Math.exp(-ev.deltaY * 0.0015));
}, { passive: false });

$('panel').addEventListener('change', ev => {
  const t = ev.target;
  const f = t.dataset.f;
  if (!f || app.sel === null || !editable()) return;
  const n = app.g.nodes.get(app.sel);
  if (!n) return;
  if (f === 'invalidateOnWrite') n.cfg.invalidateOnWrite = t.checked;
  else if (f === 'indexed') n.cfg.indexed = t.checked;
  else n.cfg[f] = Math.max(0, Number(t.value));
  afterEdit();
});

$('panel').addEventListener('click', ev => {
  const btn = ev.target.closest('button');
  if (btn && btn.dataset.act === 'openTele') {
    dash.sel = new Set([Number(btn.dataset.node)]);
    openDash();
    return;
  }
  if (!btn || app.sel === null || !editable()) return;
  const n = app.g.nodes.get(app.sel);
  if (!n) return;
  if (btn.dataset.size) {
    n.size = Number(btn.dataset.size);
    n.cfg = defaultCfg(n.kind, n.size, n.cfg.lbAlgo);
    sound.select();
    afterEdit();
  } else if (btn.dataset.algo) {
    n.cfg.lbAlgo = btn.dataset.algo;
    sound.select();
    afterEdit();
  } else if (btn.dataset.behSet) {
    Object.assign(n.cfg, JSON.parse(btn.dataset.behSet));
    sound.select();
    afterEdit();
  } else if (btn.dataset.act === 'delete') {
    burst(toPx(n).x, toPx(n).y, '#fb7185', 16, 3);
    removeNode(app.sel);
    sound.remove();
    afterEdit();
  }
});

$('result').addEventListener('click', ev => {
  const b = ev.target.closest('button');
  if (!b) return;
  const act = b.dataset.act;
  if (act === 'edit') stop();
  if (act === 'again') start();
  if (act === 'investigate') start();
  if (act === 'diag') answerDiagnosis(Number(b.dataset.i));
  if (act === 'fix') {
    app.stage = 'fix';
    hideResult();
    hint('Fix the design, then press Run.');
  }
  if (act === 'next') {
    const nxt = SCENARIOS[SCENARIOS.findIndex(x => x.id === app.scen.id) + 1];
    if (nxt) { sound.next(); pick(nxt); }
  }
});

$('rail').addEventListener('click', ev => {
  const b = ev.target.closest('.tool');
  if (!b) return;
  setTool(b.dataset.tool, b.dataset.kind);
  sound.select();
});

$('levels').addEventListener('click', ev => {
  const b = ev.target.closest('button');
  if (!b) return;
  app.level = b.dataset.level;
  syncLevel();
  save();
  renderPanel();
});

$('scens').addEventListener('click', ev => {
  const b = ev.target.closest('button');
  if (!b) return;
  const s = SCENARIOS.find(x => x.id === b.dataset.id);
  if (s && s.id !== app.scen.id) pick(s);
});

$('speeds').addEventListener('click', ev => {
  const b = ev.target.closest('button');
  if (!b) return;
  app.speed = Number(b.dataset.speed);
  for (const x of document.querySelectorAll('#speeds button')) x.setAttribute('aria-pressed', String(x === b));
});

$('zIn').addEventListener('click', () => zoomAt(stageW / 2, stageH / 2, 1.25));
$('zOut').addEventListener('click', () => zoomAt(stageW / 2, stageH / 2, 0.8));
$('zFit').addEventListener('click', () => fitView());
$('zFull').addEventListener('click', toggleFullscreen);
$('restartBtn').addEventListener('click', () => { sound.unlock(); start(); });

function toggleFullscreen() {
  if (document.fullscreenElement) document.exitFullscreen();
  else if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(() => {});
}
window.addEventListener('fullscreenchange', () => setTimeout(resize, 60));

$('dashBtn').addEventListener('click', () => (dash.open ? closeDash() : openDash()));
$('dashClose').addEventListener('click', closeDash);
$('dash').addEventListener('click', ev => { if (ev.target.id === 'dash') closeDash(); });
$('dashMetrics').addEventListener('click', ev => {
  const b = ev.target.closest('button');
  if (!b) return;
  if (b.dataset.view) dash.view = b.dataset.view;
  else { dash.metric = b.dataset.metric; dash.view = 'metrics'; }
  dash.sig = null;
  renderDashControls();
  renderDashData();
});
// Selecting a row answers at once: the row highlights and the detail below it rebuilds at the top.
for (const evName of ['pointerdown', 'click']) {
  $('traceList').addEventListener(evName, ev => {
    const b = ev.target.closest('[data-trace]');
    if (b) selectTrace(Number(b.dataset.trace));
  });
}
$('dashNodes').addEventListener('click', ev => {
  const b = ev.target.closest('button');
  if (!b) return;
  const id = Number(b.dataset.node);
  if (!dash.sel) dash.sel = new Set(Object.keys(tele.nodes).map(Number));
  if (dash.sel.has(id)) dash.sel.delete(id); else dash.sel.add(id);
  renderDashControls();
  renderDashData();
});

$('pkts').addEventListener('click', ev => {
  const b = ev.target.closest('button');
  if (!b) return;
  app.packetRate = Number(b.dataset.rate);
  if (app.sim) app.sim.visRate = app.packetRate;
  for (const x of document.querySelectorAll('#pkts button')) x.setAttribute('aria-pressed', String(x === b));
});

$('runBtn').addEventListener('click', () => {
  sound.unlock();
  if (app.phase === 'design' || app.phase === 'done') start();
  else if (app.phase === 'run') { app.phase = 'paused'; syncRunButtons(); refreshHint(); }
  else if (app.phase === 'paused') { app.phase = 'run'; syncRunButtons(); refreshHint(); }
});

$('editBtn').addEventListener('click', stop);

$('soundBtn').addEventListener('click', () => {
  sound.setMuted(!sound.isMuted());
  syncSound();
  if (!sound.isMuted()) sound.select();
});

window.addEventListener('pointerdown', () => sound.unlock(), { capture: true });
window.addEventListener('keydown', ev => {
  if (ev.target instanceof HTMLInputElement || ev.target instanceof HTMLSelectElement) return;
  if ((ev.key === 'Delete' || ev.key === 'Backspace') && editable() && app.sel !== null) {
    burst(toPx(app.g.nodes.get(app.sel)).x, toPx(app.g.nodes.get(app.sel)).y, '#fb7185', 14, 3);
    removeNode(app.sel);
    sound.remove();
    afterEdit();
  }
  if (ev.key === '+' || ev.key === '=') zoomAt(stageW / 2, stageH / 2, 1.2);
  if (ev.key === '-' || ev.key === '_') zoomAt(stageW / 2, stageH / 2, 1 / 1.2);
  if (ev.key === '0') fitView();
  if (ev.key.toLowerCase() === 'f') toggleFullscreen();
  if (ev.key.toLowerCase() === 'r') start();
  if (ev.key.toLowerCase() === 't') (dash.open ? closeDash() : openDash());
  if (ev.key === 'Escape' && dash.open) closeDash();
  if (ev.key.toLowerCase() === 'm') { sound.setMuted(!sound.isMuted()); syncSound(); }
});

/* ============================ telemetry ============================ */
// Every SAMPLE_MS of simulated time we record each node's state and system-wide figures.

const SAMPLE_MS = 250;
const pctFmt = v => `${(v * 100).toFixed(0)}%`;
const METRICS = [
  { id: 'cpu', label: 'CPU busy (measured)', fmt: pctFmt, warn: 0.9, scope: 'node' },
  { id: 'mem', label: 'Memory used', fmt: pctFmt, warn: 0.85, scope: 'node' },
  { id: 'diskU', label: 'Disk busy', fmt: pctFmt, warn: 0.9, scope: 'node' },
  { id: 'nicU', label: 'Network busy', fmt: pctFmt, warn: 0.9, scope: 'node' },
  { id: 'conns', label: 'Connections', fmt: pctFmt, warn: 1, scope: 'node' },
  { id: 'gc', label: 'GC stall', fmt: pctFmt, scope: 'node' },
  { id: 'runq', label: 'CPU run queue', fmt: v => v.toFixed(0), scope: 'node' },
  { id: 'disk', label: 'Disk queue', fmt: v => v.toFixed(0), scope: 'node' },
  { id: 'queue', label: 'Queue depth', fmt: v => v.toFixed(0), scope: 'node' },
  { id: 'offered', label: 'Offered req/s', fmt: v => v.toFixed(0), scope: 'global' },
  { id: 'done', label: 'Completed req/s', fmt: v => v.toFixed(0), scope: 'global' },
  { id: 'p95', label: 'p95 latency', fmt: v => `${v.toFixed(0)} ms`, scope: 'global' },
  { id: 'succ', label: 'Success rate', fmt: pctFmt, scope: 'global' },
];
const metricById = Object.fromEntries(METRICS.map(m => [m.id, m]));

function newTele() {
  return { t: [], nodes: {}, offered: [], done: [], p95: [], succ: [], lastOk: 0, lastFail: 0 };
}
let tele = newTele();

function sampleTelemetry(s) {
  const T = tele;
  T.t.push(s.t / 1000);
  for (const n of s.g.nodes.values()) {
    if (!T.nodes[n.id]) {
      T.nodes[n.id] = { kind: n.kind, name: KIND_LABEL[n.kind], cpu: [], mem: [], diskU: [], nicU: [], conns: [], gc: [], runq: [], disk: [], queue: [] };
    }
    const N = T.nodes[n.id];
    const memPct = n.memUsed / n.cfg.memMb;
    N.cpu.push(Math.min(1, n.busy / (n.cfg.cores * SAMPLE_MS)));
    N.diskU.push(Math.min(1, n.diskBusy / SAMPLE_MS));
    N.nicU.push(Math.min(1, n.nicBusy / SAMPLE_MS));
    N.mem.push(Math.min(1, memPct));
    N.conns.push(n.kind === 'queue' ? 0 : Math.min(1, n.inUse / Math.max(1, n.cfg.maxConn)));
    N.gc.push(memPct > 0.85 ? Math.min(0.85, (memPct - 0.85) * 5) : 0);
    N.runq.push(n.cpu.length);
    N.disk.push(n.disk.length);
    N.queue.push(n.queue.length);
    n.busy = 0; n.diskBusy = 0; n.nicBusy = 0;
  }
  const dOk = s.stats.ok - T.lastOk, dFail = s.stats.fail - T.lastFail;
  T.lastOk = s.stats.ok;
  T.lastFail = s.stats.fail;
  const tot = dOk + dFail;
  T.offered.push(s.currentRps());
  T.done.push(tot * (1000 / SAMPLE_MS));
  T.p95.push(s.p95());
  T.succ.push(tot ? dOk / tot : NaN);
}

function pts(arr) { return arr.map((v, i) => ({ t: tele.t[i], v })); }

function seriesFor(mid, ids) {
  const m = metricById[mid];
  if (m.scope === 'global') return [{ label: m.label, color: '#22d3ee', pts: pts(tele[mid]) }];
  return ids.filter(id => tele.nodes[id]).map(id => {
    const N = tele.nodes[id];
    return { label: `${N.name} #${id}`, color: KIND_HUE[N.kind], pts: pts(N[mid]) };
  });
}

function statsOf(arr) {
  const xs = arr.filter(Number.isFinite);
  if (!xs.length) return { cur: 0, avg: 0, peak: 0 };
  return { cur: xs[xs.length - 1], avg: xs.reduce((a, b) => a + b, 0) / xs.length, peak: Math.max(...xs) };
}

/** Line chart on a canvas. Hover shows a crosshair with values at that moment. */
function renderChart(c, series, opts = {}) {
  c._series = series;
  c._opts = opts;
  if (!c._hooked) {
    c._hooked = true;
    c.addEventListener('pointermove', e => {
      const r = c.getBoundingClientRect();
      c._hoverX = e.clientX - r.left;
      renderChart(c, c._series, c._opts);
    });
    c.addEventListener('pointerleave', () => { c._hoverX = null; renderChart(c, c._series, c._opts); });
  }
  const r = c.getBoundingClientRect();
  const w = Math.max(160, r.width), h = Math.max(100, r.height);
  c.width = Math.round(w * DPR);
  c.height = Math.round(h * DPR);
  const g = c.getContext('2d');
  g.setTransform(DPR, 0, 0, DPR, 0, 0);
  g.clearRect(0, 0, w, h);

  const compact = !!opts.compact;
  const pad = { l: compact ? 40 : 58, r: 14, t: compact ? 8 : 16, b: compact ? 20 : 28 };
  const pw = w - pad.l - pad.r, ph = h - pad.t - pad.b;
  const fmt = opts.fmt || (v => v.toFixed(0));
  // Optional time window (tMin..tMax) and a shaded band, used to overlay a trace's request on the charts.
  const tMin = opts.tMin ?? 0;
  let tMax = opts.tMax ?? 1, vMax = 0;
  for (const s of series) for (const p of s.pts) {
    if (Number.isFinite(p.v)) { if (opts.tMax == null) tMax = Math.max(tMax, p.t); vMax = Math.max(vMax, p.v); }
  }
  const span = Math.max(1e-9, tMax - tMin);
  const yMax = opts.yMax || Math.max(vMax * 1.15, opts.warn ? opts.warn * 1.1 : 0, 1e-6);
  const X = t => pad.l + ((t - tMin) / span) * pw;
  const Y = v => pad.t + ph - (Math.min(v, yMax) / yMax) * ph;

  g.font = `500 ${compact ? 10 : 11}px ${FONT_BODY}`;
  g.strokeStyle = 'rgba(148,163,255,0.12)';
  g.lineWidth = 1;
  g.fillStyle = '#8d94bd';
  g.textAlign = 'right';
  g.textBaseline = 'middle';
  for (let i = 0; i <= 4; i++) {
    const v = (yMax * i) / 4, y = Y(v);
    g.beginPath(); g.moveTo(pad.l, y); g.lineTo(w - pad.r, y); g.stroke();
    g.fillText(fmt(v), pad.l - 6, y);
  }
  g.textAlign = 'center';
  g.textBaseline = 'top';
  for (let i = 0; i <= 4; i++) {
    const t = tMin + (span * i) / 4;
    g.fillText(`${t.toFixed(t < 10 ? 1 : 0)}s`, X(t), h - pad.b + 6);
  }
  if (opts.warn && opts.warn <= yMax) {
    g.setLineDash([5, 5]);
    g.strokeStyle = 'rgba(251,113,133,0.6)';
    g.beginPath(); g.moveTo(pad.l, Y(opts.warn)); g.lineTo(w - pad.r, Y(opts.warn)); g.stroke();
    g.setLineDash([]);
  }

  if (opts.band) {
    const x0 = X(opts.band[0]), x1 = X(opts.band[1]);
    g.fillStyle = 'rgba(129,140,248,0.2)';
    g.fillRect(x0, pad.t, Math.max(2, x1 - x0), ph);
    g.strokeStyle = 'rgba(199,205,245,0.75)';
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(x0, pad.t); g.lineTo(x0, pad.t + ph);
    g.moveTo(x1, pad.t); g.lineTo(x1, pad.t + ph);
    g.stroke();
    g.fillStyle = '#c7cdf5';
    g.font = `600 10px ${FONT_BODY}`;
    g.textAlign = 'left';
    g.textBaseline = 'bottom';
    g.fillText('this request', x0 + 4, pad.t + ph - 4);
  }

  series.forEach((s, si) => {
    const ps = s.pts.filter(p => Number.isFinite(p.v));
    if (!ps.length) return;
    const trace = () => {
      g.beginPath();
      ps.forEach((p, i) => (i ? g.lineTo(X(p.t), Y(p.v)) : g.moveTo(X(p.t), Y(p.v))));
    };
    if (opts.fill && si === 0) {
      trace();
      g.lineTo(X(ps[ps.length - 1].t), pad.t + ph);
      g.lineTo(X(ps[0].t), pad.t + ph);
      g.closePath();
      const grd = g.createLinearGradient(0, pad.t, 0, pad.t + ph);
      grd.addColorStop(0, s.color + '55');
      grd.addColorStop(1, s.color + '00');
      g.fillStyle = grd;
      g.fill();
    }
    trace();
    g.strokeStyle = s.color;
    g.lineWidth = compact ? 1.6 : 2.2;
    g.lineJoin = 'round';
    g.shadowColor = s.color;
    g.shadowBlur = 8;
    g.stroke();
    g.shadowBlur = 0;
  });

  if (!compact && series.length > 1) {
    let x = pad.l;
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    for (const s of series) {
      g.fillStyle = s.color;
      g.fillRect(x, 7, 10, 10);
      g.fillStyle = '#c7cdf5';
      g.fillText(s.label, x + 14, 12);
      x += g.measureText(s.label).width + 34;
    }
  }

  if (c._hoverX != null) {
    const hx = Math.max(pad.l, Math.min(w - pad.r, c._hoverX));
    const t = tMin + ((hx - pad.l) / pw) * span;
    g.strokeStyle = 'rgba(238,240,255,0.35)';
    g.lineWidth = 1;
    g.beginPath(); g.moveTo(hx, pad.t); g.lineTo(hx, pad.t + ph); g.stroke();
    const rows = [];
    for (const s of series) {
      let best = null;
      for (const p of s.pts) {
        if (Number.isFinite(p.v) && (!best || Math.abs(p.t - t) < Math.abs(best.t - t))) best = p;
      }
      if (best) rows.push({ c: s.color, label: s.label, v: fmt(best.v) });
    }
    if (rows.length) {
      const bw = 210, bh = 26 + rows.length * 17;
      let bx = hx + 12;
      if (bx + bw > w - 4) bx = hx - bw - 12;
      g.fillStyle = 'rgba(12,16,34,0.95)';
      g.strokeStyle = 'rgba(148,163,255,0.3)';
      g.fillRect(bx, pad.t + 4, bw, bh);
      g.strokeRect(bx, pad.t + 4, bw, bh);
      g.textAlign = 'left';
      g.textBaseline = 'middle';
      g.fillStyle = '#eef0ff';
      g.font = `600 11px ${FONT_BODY}`;
      g.fillText(`${t.toFixed(1)} s`, bx + 10, pad.t + 16);
      rows.forEach((row, i) => {
        const y = pad.t + 16 + 17 * (i + 1);
        g.fillStyle = row.c;
        g.fillRect(bx + 10, y - 4, 8, 8);
        g.fillStyle = '#c7cdf5';
        g.font = `500 11px ${FONT_BODY}`;
        g.fillText(`${row.label}  ${row.v}`, bx + 24, y);
      });
    }
  }
}

function miniSection(id) {
  return `<h3>Live telemetry</h3>
    <p class="muted">CPU busy and memory over time. Hover for values.</p>
    <canvas id="mini" class="mini"></canvas>
    <button class="btn" style="margin-top:10px;width:100%;justify-content:center" data-act="openTele" data-node="${id}">${iconSvg('chart')}Open all charts</button>`;
}

function drawMini(id) {
  const c = $('mini');
  if (!c || !tele.nodes[id] || tele.t.length < 2) return;
  const N = tele.nodes[id];
  renderChart(c, [
    { label: 'CPU', color: '#22d3ee', pts: pts(N.cpu) },
    { label: 'Memory', color: '#818cf8', pts: pts(N.mem) },
  ], { compact: true, fmt: pctFmt, warn: 1 });
}

const dash = { metric: 'cpu', sel: null, open: false, view: 'metrics', trace: null, listSig: null, detailId: null };

const SPAN_HUE = { net: '#22d3ee', cpu: '#34d399', disk: '#fbbf24', conn_wait: '#fb7185', response: '#818cf8' };

function tbl(head, rows) {
  return `<table class="tbl"><thead><tr>${head.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
}

function summaryTable(m, sel) {
  if (m.scope === 'global') {
    const s = statsOf(tele[m.id]);
    return tbl(['Series', 'Current', 'Average', 'Peak'], [['System', m.fmt(s.cur), m.fmt(s.avg), m.fmt(s.peak)]]);
  }
  if (!sel.length) return '<p class="muted">No nodes selected.</p>';
  return tbl(['Node', 'Current', 'Average', 'Peak'], sel.map(id => {
    const N = tele.nodes[id];
    const s = statsOf(N[m.id]);
    return [`<span style="color:${KIND_HUE[N.kind]}">●</span> ${N.name} #${id}`, m.fmt(s.cur), m.fmt(s.avg), m.fmt(s.peak)];
  }));
}

function healthTable(ids) {
  const cols = ['cpu', 'mem', 'diskU', 'nicU', 'conns', 'gc', 'queue'];
  return tbl(['Node', ...cols.map(c => `Peak ${metricById[c].label.toLowerCase()}`)], ids.map(id => {
    const N = tele.nodes[id];
    return [`<span style="color:${KIND_HUE[N.kind]}">●</span> ${N.name} #${id}`, ...cols.map(c => metricById[c].fmt(statsOf(N[c]).peak))];
  }));
}

function renderDashControls() {
  const m = metricById[dash.metric];
  const ids = Object.keys(tele.nodes).map(Number);
  $('dashMetrics').innerHTML = METRICS.map(x =>
    `<button class="pill-btn" data-metric="${x.id}" aria-pressed="${dash.view === 'metrics' && x.id === dash.metric}">${x.label}</button>`).join('')
    + `<button class="pill-btn" data-view="traces" aria-pressed="${dash.view === 'traces'}">Traces</button>`;
  setSideMode(dash.view === 'traces');
  if (dash.view === 'traces') return;
  if (m.scope === 'global') {
    $('dashNodes').innerHTML = '<p class="muted">System-wide metric. The node filter does not apply.</p>';
    return;
  }
  $('dashNodes').innerHTML = ids.map(id => {
    const N = tele.nodes[id];
    const on = !dash.sel || dash.sel.has(id);
    return `<button class="node-pick" data-node="${id}" aria-pressed="${on}"><i style="background:${KIND_HUE[N.kind]}"></i>${N.name} #${id}</button>`;
  }).join('') || '<p class="muted">No nodes yet. Run a scenario first.</p>';
}

const BUCKET_LABEL = { fail: 'failed', slow: 'slow', ok: 'sampled' };
const TRACE_CHARTS = [
  { id: 'cpu', label: 'CPU busy', fmt: pctFmt, warn: 0.9 },
  { id: 'mem', label: 'Memory used', fmt: pctFmt, warn: 0.85 },
  { id: 'conns', label: 'Connections', fmt: pctFmt, warn: 1 },
  { id: 'nicU', label: 'Network busy', fmt: pctFmt, warn: 0.9 },
];

/** Side panel and headings switch between the metric list and the trace list. */
function setSideMode(traces) {
  $('dashNodes').hidden = traces;
  $('traceList').hidden = !traces;
  $('sideH1').textContent = traces ? 'View' : 'Metric';
  $('sideH2').textContent = traces ? 'Kept traces' : 'Nodes';
  $('sumHead').hidden = traces;
  $('healthHead').hidden = traces;
}

/** Nodes a trace touched, read from its span labels such as "service #3". */
function traceNodeIds(tr) {
  const ids = new Set();
  for (const sp of tr.spans) for (const lab of [sp.at, sp.from]) {
    const m = /#(\d+)$/.exec(lab || '');
    if (m && tele.nodes[m[1]]) ids.add(Number(m[1]));
  }
  return [...ids];
}

function waterfallRows(tr) {
  const total = Math.max(1, tr.lat);
  return tr.spans.map(sp => {
    const left = Math.min(100, (sp.s / total) * 100);
    const width = Math.max(0.6, ((sp.e - sp.s) / total) * 100);
    const where = sp.n === 'net' ? `${sp.from} → ${sp.at}` : sp.at;
    const what = sp.n + (sp.a ? ` · ${sp.a}` : '') + (sp.st ? ` (${sp.st})` : '');
    return `<div class="wf-row">
      <div class="wf-name"><span>${where}</span><small>${what}</small></div>
      <div class="wf-track"><i style="left:${left.toFixed(2)}%;width:${Math.min(100 - left, width).toFixed(2)}%;background:${SPAN_HUE[sp.n] || '#94a3b8'}"></i></div>
      <div class="wf-ms">${(sp.e - sp.s).toFixed(1)} ms</div></div>`;
  }).join('');
}

function traceListHtml(list, selId) {
  const note = '<p class="muted tr-note">Every failure and slow success is kept, plus 1 in 500 other successes. The oldest roll off.</p>';
  if (!list.length) return note + '<p class="muted">No traces yet.</p>';
  return note + list.map(t => `
    <button class="tr-row${t.id === selId ? ' on' : ''}" data-trace="${t.id}" aria-pressed="${t.id === selId}">
      <span class="tag tag-${t.bucket}">${BUCKET_LABEL[t.bucket]}</span>
      <span class="tr-main"><b>#${t.id}</b><small>${t.type}</small></span>
      <span class="tr-lat">${t.lat.toFixed(0)} ms</span>
    </button>`).join('');
}

function traceDetailHtml(tr, s) {
  const outcome = tr.ok ? 'succeeded' : tr.reason.replace(/_/g, ' ');
  const why = tr.bucket === 'fail' ? 'Kept because it failed.'
    : tr.bucket === 'slow' ? `Kept because it was slower than the ${s.sc.maxP95 || 500} ms target.`
    : 'Kept by 1-in-500 sampling of successful requests.';
  const cut = tr.spans.filter(sp => sp.st === 'cut').length;
  return `
    <div class="tr-head">
      <div class="tr-title"><h3>Trace #${tr.id}</h3><span class="tag tag-${tr.bucket}">${BUCKET_LABEL[tr.bucket]}</span><span class="muted">${tr.type} · ${outcome}</span></div>
      <div class="tr-kpis">
        <div><b>${tr.lat.toFixed(0)} ms</b><small>end to end</small></div>
        <div><b>${tr.spans.length}</b><small>spans</small></div>
        <div><b>${cut}</b><small>cut short</small></div>
        <div><b>${(tr.t0 / 1000).toFixed(2)} s</b><small>sent at, simulated time</small></div>
      </div>
      <p class="muted">${why}</p>
    </div>
    <h3>Where the time went</h3>
    <div class="wf">${waterfallRows(tr)}</div>
    <h3>Telemetry during this request</h3>
    <p class="muted tr-note">Lines are the nodes this request touched. The shaded band is the request's time window. Telemetry samples every 250 ms, so a very short trace falls inside one sample.</p>
    <div class="tc-grid">
      ${TRACE_CHARTS.map(c => `<div><h5>${c.label}</h5><canvas id="tc-${c.id}" class="chart chart-sm"></canvas></div>`).join('')}
    </div>`;
}

/** Charts show a padded window around the request, with the request's own span shaded. */
function renderTraceCharts(tr) {
  const ids = traceNodeIds(tr);
  const t0 = tr.t0 / 1000, t1 = (tr.t0 + tr.lat) / 1000;
  const margin = Math.max(0.5, tr.lat / 1000);
  const a = Math.max(0, t0 - margin), b = t1 + margin;
  for (const c of TRACE_CHARTS) {
    const cv = document.getElementById(`tc-${c.id}`);
    if (!cv) continue;
    const series = ids.map(id => {
      const N = tele.nodes[id];
      return { label: `${N.name} #${id}`, color: KIND_HUE[N.kind], pts: pts(N[c.id]).filter(p => p.t >= a && p.t <= b) };
    });
    renderChart(cv, series, { fmt: c.fmt, warn: c.warn, yMax: 1, tMin: a, tMax: b, band: [t0, t1] });
  }
}

function selectTrace(id) {
  if (dash.trace === id) return;
  dash.trace = id;
  dash.listSig = null;
  renderTraces();
}

function renderTraces() {
  const s = app.sim || app.lastSim;
  $('bigChart').hidden = true;
  $('dashEmpty').hidden = true;
  $('healthTable').innerHTML = '';
  setSideMode(true);
  if (!s) {
    $('traceList').innerHTML = '';
    $('dashTable').innerHTML = '<p class="muted">Run a scenario to collect traces.</p>';
    $('dashSub').textContent = 'Traces are kept for each run';
    dash.listSig = null;
    dash.detailId = null;
    return;
  }
  const T = s.traces;
  const list = [...T.fail, ...T.slow, ...T.ok].sort((a, b) => b.id - a.id);
  $('dashSub').textContent = `Kept ${T.kept} of ${T.seen} finished requests · about ${s.traceKb().toFixed(0)} KB of trace data · ${s.inFlightSpans()} spans in flight`;
  // The selection stays while new traces arrive, and falls back to the newest only if it has rolled out of the rings.
  let tr = list.find(t => t.id === dash.trace) || null;
  if (!tr && list.length) { tr = list[0]; dash.trace = tr.id; }
  const sig = list.map(t => t.id).join(',') + '|' + (tr ? tr.id : '');
  if (sig !== dash.listSig) {
    dash.listSig = sig;
    $('traceList').innerHTML = traceListHtml(list, tr ? tr.id : null);
  }
  if (!tr) {
    dash.detailId = null;
    $('dashTable').innerHTML = '<p class="muted">No traces kept yet. Failures and slow requests are kept automatically; run a scenario to see them.</p>';
    return;
  }
  if (dash.detailId !== tr.id) {
    dash.detailId = tr.id;
    $('dashTable').innerHTML = traceDetailHtml(tr, s);
    const main = document.querySelector('.dash-main');
    if (main) main.scrollTop = 0;
    const head = $('dashTable').querySelector('.tr-head');
    if (head) head.classList.add('flash');
  }
  renderTraceCharts(tr);
}

function renderDashData() {
  if (dash.view === 'traces') return renderTraces();
  const m = metricById[dash.metric];
  const ids = Object.keys(tele.nodes).map(Number);
  const sel = dash.sel ? ids.filter(id => dash.sel.has(id)) : ids;
  const has = tele.t.length > 1;
  $('dashEmpty').hidden = has;
  $('bigChart').hidden = !has;
  if (!has) { $('dashTable').innerHTML = ''; $('healthTable').innerHTML = ''; return; }
  renderChart($('bigChart'), seriesFor(dash.metric, sel), { fmt: m.fmt, warn: m.warn, fill: true });
  $('dashTable').innerHTML = summaryTable(m, sel);
  $('healthTable').innerHTML = healthTable(ids);
  $('dashSub').textContent = `${tele.t.length} samples over ${tele.t[tele.t.length - 1].toFixed(1)} s of simulated time`;
}

function openDash() {
  dash.open = true;
  $('dash').hidden = false;
  renderDashControls();
  renderDashData();
}

function closeDash() {
  dash.open = false;
  $('dash').hidden = true;
}

/* ============================ loop ============================ */

function resize() {
  const r = $('stage').getBoundingClientRect();
  stageW = r.width;
  stageH = r.height;
  cv.width = Math.round(stageW * DPR);
  cv.height = Math.round(stageH * DPR);
  if (!cam.userMoved) fitView();
}

let last = performance.now();
let lastHud = 0;
let lastDash = 0;

function frame(now) {
  const dt = Math.min(100, now - last);
  last = now;
  if (app.sim && app.phase === 'run') {
    // Always 1 ms a step, so a run ends the same at every speed. When the device cannot keep up
    // with the chosen speed, playback slows down instead of the steps getting coarser.
    const step = 1;
    const budget = performance.now() + 24;
    app.vclock += dt * app.speed;
    app.acc += dt * app.speed;
    while (app.acc >= step && app.phase === 'run') {
      app.sim.step(step);
      app.acc -= step;
      if (app.acc >= step && performance.now() > budget) { app.vclock -= app.acc; app.acc = 0; }
      const bucket = Math.floor(app.sim.t / SAMPLE_MS);
      if (bucket > app.lastBucket) { app.lastBucket = bucket; sampleTelemetry(app.sim); }
      if (app.sim.t >= app.scen.durationSec * 1000) { finishRun(); break; }
    }
    if (app.phase === 'run') pumpSound(app.sim);
  }
  draw(now);
  if (now - lastHud > 200) {
    updateHud();
    lastHud = now;
    if (dash.open && now - lastDash > 600) { lastDash = now; renderDashData(); }
    if (app.sel !== null) drawMini(app.sel);
  }
  requestAnimationFrame(frame);
}

/* ============================ boot ============================ */

load();
if (app.scen.incident && app.g.nodes.size === 0) loadIncident(app.scen);
buildChrome();
syncScenarios();
syncLevel();
syncRunButtons();
syncSound();
$('dashBtn').innerHTML = iconSvg('chart');
setTool('select');
$('scens').querySelector(`[data-id="${app.scen.id}"]`).setAttribute('aria-pressed', 'true');
resize();
window.addEventListener('resize', resize);
renderPanel();
refreshHint();
requestAnimationFrame(frame);
// The phone layout pins the controls to the bottom; the page leaves room for however tall they are.
new ResizeObserver(([e]) => document.body.style.setProperty('--dock-h', `${Math.ceil(e.target.offsetHeight)}px`))
  .observe(document.querySelector('.dock'));
if (onPhone()) $('scens').querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: 'nearest', inline: 'center' });
registerServiceWorker((apply) => toast('A new version is ready', 'Update', apply, true));
