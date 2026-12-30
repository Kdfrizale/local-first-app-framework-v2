// The game: canvas, panels, sound and telemetry on top of sim.js.
import { ENTRY, WORLD_W, ENTRY_POS, REQ_TYPES, REQ_COLOR, REQ_LABEL, KIND_LABEL, KIND_ICON, KIND_HUE, BLURB, ALGO_LABEL, REASON_TEXT, defaultCfg, makeNode, graphFromPreset, resetRuntime, resized, costPerHour as graphCost, WORLD_H } from './model.js';
import { SCENARIOS } from './scenarios.js';
import { VIS_HOP_MS, Sim } from './sim.js';
import { registerServiceWorker, keepStorage } from './lib/pwa.js';
import { toast } from './lib/ui.js';
import { openStore } from './lib/store.js';
import { createSyncEngine } from './lib/sync.js';
import { createScheduler } from './lib/scheduler.js';
import { mountSyncUI } from './lib/sync-ui.js';
import config from './app.config.js';
import { layoutFor, toView, toWorld, wire as wireIn, frame as frameFor, freeSpot } from './layout.js';
import { SAMPLE_MS, newTele, sampleTelemetry, noteFailure } from './telemetry.js';
import { blame } from './blame.js';
import { createProgress } from './progress.js';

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
  menu: { d: 'M4 7h10 M18 7h2 M4 17h2 M10 17h10 M16 7a2 2 0 1 0-4 0 2 2 0 1 0 4 0 M10 17a2 2 0 1 0-4 0 2 2 0 1 0 4 0' },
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

// Every run has the same traffic, so a result changes only when the design does.
const RUN_SEED = 1;

const app = {
  g: { nodes: new Map(), edges: [], nextId: 1 },
  level: 'beginner', bet: null, misses: {}, ran: {}, coach: null, tool: 'select', placeKind: 'service', from: null, sel: null,
  scen: SCENARIOS[0], sim: null, phase: 'design', speed: 4, acc: 0, streak: 0, bestStreak: 0, packetRate: 1, stage: 'brief', lastSim: null, diagFeedback: '',
  culprit: null, prevRun: null,
};

const $ = id => document.getElementById(id);
const cv = $('cv');
const ctx = cv.getContext('2d');
const DPR = Math.min(1.5, window.devicePixelRatio || 1);
const FONT_DISPLAY = '"Space Grotesk", "Avenir Next", system-ui, sans-serif';
const FONT_BODY = '"Inter", "Segoe UI", system-ui, sans-serif';

const STORE = 'serverways2.save.v1';

let store = null;
try { store = await openStore(config); } catch (e) { /* IndexedDB blocked: progress lasts until the page closes */ }
const progress = createProgress(store);
let syncedDesign = ''; // the design as last written to, or read from, the synced store
let remoteWaiting = false; // another device's changes have arrived and are not on the bench yet

function snapshot() {
  return {
    nodes: [...app.g.nodes.values()].map(n => ({ id: n.id, kind: n.kind, x: n.x, y: n.y, size: n.size, cfg: n.cfg })),
    edges: app.g.edges, nextId: app.g.nextId, level: app.level, scen: app.scen.id, stage: app.stage,
  };
}

/* ---------- undo ---------- */
const undoStack = [];
let designNow = null; // the parts and wires as last saved
const partsOf = d => JSON.stringify({ nodes: d.nodes, edges: d.edges, nextId: d.nextId });
function remember(data) {
  const next = partsOf(data);
  if (designNow !== null && next !== designNow) {
    undoStack.push(designNow);
    if (undoStack.length > 60) undoStack.shift();
  }
  designNow = next;
  syncUndo();
}
/** A level that brings its own design starts a fresh history. */
function forgetUndo() {
  undoStack.length = 0;
  designNow = partsOf(snapshot());
  syncUndo();
}
function syncUndo() {
  const b = $('undoBtn');
  if (b) b.disabled = !undoStack.length || !editable();
}
function undo() {
  if (!editable() || !undoStack.length) return;
  const d = JSON.parse(undoStack.pop());
  applyParts(d);
  designNow = partsOf(snapshot());
  app.sel = app.from = app.culprit = null;
  closeSheet();
  sound.select();
  save();
  renderPanel();
  refreshHint();
}

/** `push` is false for anything the player did not do, so a new device never overwrites a synced design. */
function save({ push = true } = {}) {
  const data = snapshot();
  const json = JSON.stringify(data);
  remember(data);
  try { localStorage.setItem(STORE, json); } catch (e) { /* storage blocked */ }
  if (push && json !== syncedDesign) {
    remoteWaiting = false; // what the player just did is newer than anything waiting
    progress.saveDesign(data);
  }
  syncedDesign = json;
}

function applyParts(d) {
  const g = { nodes: new Map(), edges: d.edges, nextId: d.nextId };
  for (const s of d.nodes) {
    const legacy = s.x <= 1.5 && s.y <= 1.5;
    const n = makeNode(s.id, s.kind, legacy ? s.x * WORLD_W : s.x, legacy ? s.y * WORLD_H : s.y, s.size);
    n.cfg = Object.assign(defaultCfg(s.kind, s.size), s.cfg);
    if (s.cfg.indexCount === undefined) n.cfg.indexCount = s.cfg.indexed ? 1 : 0;
    g.nodes.set(s.id, n);
  }
  app.g = g;
}

function applyDesign(d) {
  applyParts(d);
  app.level = d.level;
  app.scen = SCENARIOS.find(s => s.id === d.scen) || SCENARIOS[0];
  app.stage = d.stage === 'fix' ? 'fix' : 'brief'; // an unfinished investigation starts again
  app.sel = null;
  app.from = null;
  app.culprit = null;
}

function load() {
  try {
    const synced = progress.design();
    const raw = synced ? null : localStorage.getItem(STORE);
    const d = synced ? structuredClone(synced) : raw && JSON.parse(raw);
    if (!d) return;
    applyDesign(d);
    syncedDesign = JSON.stringify(snapshot());
  } catch (e) { /* corrupt save: start clean */ }
}

/* ============================ geometry ============================ */

const cam = { x: 0, y: 0, z: 1, userMoved: false };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const inWorld = p => ({ x: clamp(p.x, 40, WORLD_W - 40), y: clamp(p.y, 40, WORLD_H - 40) });
let stageW = 0, stageH = 0;
let view = layoutFor(1200, 700); // left to right, or top to bottom on a tall screen (layout.js)
/* Design coordinates become view coordinates; the camera transform is applied to the context. */
function toPx(p) { return toView(view, p); }
function viewAt(sx, sy) { return { x: cam.x + sx / cam.z, y: cam.y + sy / cam.z }; }
function fitView() {
  const f = frameFor(view, stageW, stageH, [...app.g.nodes.values()]);
  cam.z = f.z;
  cam.x = f.x;
  cam.y = f.y;
  cam.userMoved = false;
  const r = $('result');
  const low = !r.hidden && r.classList.contains('low');
  const coached = Boolean($('coach').textContent);
  if (!low && !app.scen.basic && !coached) return;
  const head = app.scen.basic || coached ? headroom() : 46; // goals, and the coach under them
  const room = stageH - (low ? r.firstElementChild.offsetHeight + 20 : 16); // above the card
  const at = [ENTRY_POS, ...app.g.nodes.values(), ...(app.coach?.ghost ? [app.coach.ghost] : [])].map(toPx);
  const top = Math.min(...at.map(p => p.y)) - 34, bottom = Math.max(...at.map(p => p.y)) + view.h / 2 + 8;
  const left = Math.min(...at.map(p => p.x)) - view.w / 2 - 12, right = Math.max(...at.map(p => p.x)) + view.w / 2 + 12;
  cam.z = Math.min(f.z, Math.max(0.3, Math.min((room - head) / (bottom - top), stageW / (right - left))));
  cam.x = (left + right) / 2 - stageW / (2 * cam.z);
  const spare = low ? 0 : Math.max(0, room - head - (bottom - top) * cam.z) / 2; // centre in what is left
  cam.y = top - (head + spare) / cam.z;
}
/** Space the goals and the coach take at the top of the stage. */
let coachFoot = 112;
function headroom() {
  const el = $('coach');
  if (el.textContent) coachFoot = el.getBoundingClientRect().bottom - $('stage').getBoundingClientRect().top + 8;
  return coachFoot;
}
function zoomAt(sx, sy, factor) {
  const before = viewAt(sx, sy);
  cam.z = Math.max(0.3, Math.min(2.5, cam.z * factor));
  cam.x = before.x - sx / cam.z;
  cam.y = before.y - sy / cam.z;
  cam.userMoved = true;
}
function posOf(id) { return id === ENTRY ? ENTRY_POS : app.g.nodes.get(id); }
/** The curve between two design points, in view coordinates. */
function wire(a, b) { return wireIn(view, toPx(a), toPx(b)); }

function nodeAt(x, y) {
  for (const n of app.g.nodes.values()) {
    const c = toPx(n);
    if (Math.abs(x - c.x) < view.w / 2 + 6 && Math.abs(y - c.y) < view.h / 2 + 6) return n;
  }
  return null;
}

function entryAt(x, y) {
  const c = toPx(ENTRY_POS);
  return Math.hypot(x - c.x, y - c.y) < 34;
}

function bez(p, t) {
  const u = 1 - t;
  return {
    x: u * u * u * p[0].x + 3 * u * u * t * p[1].x + 3 * u * t * t * p[2].x + t * t * t * p[3].x,
    y: u * u * u * p[0].y + 3 * u * u * t * p[1].y + 3 * u * t * t * p[2].y + t * t * t * p[3].y,
  };
}

function edgeAt(x, y, reach = 11) {
  for (let i = 0; i < app.g.edges.length; i++) {
    const p = wire(posOf(app.g.edges[i].from), posOf(app.g.edges[i].to));
    for (let k = 0; k <= 24; k++) {
      const q = bez(p, k / 24);
      if (Math.hypot(x - q.x, y - q.y) < reach / cam.z) return i;
    }
  }
  return -1;
}

/* ============================ effects ============================ */

const fx = { parts: [], rings: [], texts: [], shake: 0, confetti: false };
const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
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
  if (calm.matches) return;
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
    bumpStreak();
  } else {
    app.streak = 0;
    bumpStreak();
    const p = toPx(at || ENTRY_POS); // a request can fail before it reaches anything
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

/** Out of 100, never rounding up to "all of them" while some got past. */
const hitShare = c => Math.min(c.miss ? 99 : 100, Math.round((c.hit / (c.hit + c.miss)) * 100));
function summary(n) {
  if (app.scen.next) {
    const live = nextSummary(n);
    if (live) return live;
  }
  const seen = app.sim?.stats.cache;
  if (n.kind === 'cache' && seen && seen.hit + seen.miss > 50) return `answered ${hitShare(seen)}% itself`;
  const c = n.cfg;
  if (app.scen.basic) {
    if (n.kind === 'service') return `${c.cores} processors`;
    if (n.kind === 'db') return 'keeps the data';
    if (n.kind === 'cache') return 'ready answers';
    if (n.kind === 'lb') return 'shares the work';
  }
  switch (n.kind) {
    case 'lb': return c.lbAlgo.replace('_', ' ');
    case 'service': return `${c.maxConn} conns`;
    case 'cache': return `${c.cacheMb} MB cache`;
    case 'db': return `${c.indexCount} ${c.indexCount === 1 ? 'index' : 'indexes'} · ${c.iops} IOPS`;
    default: return `depth ${n.queue.length}/${c.queueMax}`;
  }
}

/** What the new levels are about, written on the card: connections in use, the line, a copy's lag. */
function nextSummary(n) {
  const s = app.sim;
  if (app.scen.id === 'next-pool' && n.kind === 'service') {
    const p = s?.wire ? [...s.wire.nodePools.values()].find(x => x.from === n) : null;
    return p ? `${p.conns.filter(c => c.streams).length}/${p.size} to database${p.queue.length ? ` · ${p.queue.length} wait` : ''}` : `${n.cfg.poolSize ?? 10} connections`;
  }
  if (app.scen.id === 'next-pileup' && n.kind === 'service') return s ? `${n.waitQ.length} in line` : null;
  if (n.cfg.replicaOf != null) {
    const c = s?.data?.of.get(n);
    return c ? `copy · ${c.seq - c.state.get(n).applied} behind` : `copy of #${n.cfg.replicaOf}`;
  }
  return null;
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
  for (const n of app.g.nodes.values()) {
    const first = n.cfg.replicaOf != null && app.g.nodes.get(n.cfg.replicaOf);
    if (!first) continue;
    const a = toPx(first), b = toPx(n);
    ctx.strokeStyle = 'rgba(129,140,248,0.8)';
    ctx.lineWidth = 2;
    ctx.setLineDash([2, 7]);
    ctx.lineDashOffset = -t / 60;
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#a5b4fc';
    ctx.font = `600 11px ${FONT_BODY}`;
    ctx.textAlign = 'center';
    ctx.fillText('copies', (a.x + b.x) / 2, (a.y + b.y) / 2 - 6);
  }
  for (const e of app.g.edges) {
    const p = wire(posOf(e.from), posOf(e.to));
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
  const NW = view.w, NH = view.h, tall = view.portrait;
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

  // Icon badge with a live ring when busy. A tall screen uses narrower cards with the text underneath.
  const bs = tall ? 32 : 44;
  const bx = tall ? c.x - bs / 2 : x + 14, by = tall ? y + 7 : y + 14;
  rr(bx, by, bs, bs, tall ? 11 : 13);
  ctx.fillStyle = hue + '33';
  ctx.fill();
  if (busy) {
    const p = 0.5 + 0.5 * Math.sin(t / 160);
    ctx.beginPath();
    ctx.arc(bx + bs / 2, by + bs / 2, bs / 2 + 2 + p * 4, 0, Math.PI * 2);
    ctx.strokeStyle = hue + Math.round(120 - p * 90).toString(16).padStart(2, '0');
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  drawIcon(ctx, KIND_ICON[n.kind], bx + bs / 2, by + bs / 2, tall ? 22 : 26, hue, 2.2);

  // Labels
  ctx.textAlign = tall ? 'center' : 'left';
  const tx = tall ? c.x : x + 68;
  ctx.fillStyle = '#eef0ff';
  ctx.font = `600 ${tall ? 15 : 14}px ${FONT_DISPLAY}`;
  ctx.fillText(KIND_LABEL[n.kind], tx, tall ? y + 55 : y + 39);
  ctx.fillStyle = state ? state.col : '#a3a9d0';
  ctx.font = `500 ${tall ? 12 : 11}px ${FONT_BODY}`;
  ctx.fillText(state ? state.text : summary(n), tx, tall ? y + 71 : y + 56, tall ? NW - 8 : NW - 74);

  // Size chip
  const chip = ['', 'S', 'M', 'L'][n.size];
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  rr(x + NW - 32, y + 9, 24, 18, 9);
  ctx.fill();
  ctx.fillStyle = '#c7cdf5';
  ctx.font = `700 11px ${FONT_DISPLAY}`;
  ctx.textAlign = 'center';
  ctx.fillText(chip, x + NW - 20, y + 22);

  // Load bar
  const u = utilOf(n);
  const barY = y + NH - (tall ? 14 : 20);
  rr(x + 14, barY, NW - 28, 7, 4);
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  ctx.fill();
  if (u > 0) {
    ctx.save();
    rr(x + 14, barY, Math.max(7, (NW - 28) * u), 7, 4);
    ctx.fillStyle = loadColor(u);
    ctx.fill();
    ctx.restore();
  }

  // After a lost run: the part to look at first
  if (app.culprit?.id === n.id) {
    rr(x - 7, y - 7, NW + 14, NH + 14, 23);
    ctx.strokeStyle = `rgba(251,113,133,${0.65 + 0.35 * Math.sin(t / 220)})`;
    ctx.lineWidth = 3;
    ctx.stroke();
    rr(c.x - 41, y + NH - 1, 82, 19, 10);
    ctx.fillStyle = '#fb7185';
    ctx.fill();
    ctx.fillStyle = '#1a0710';
    ctx.font = `700 11px ${FONT_BODY}`;
    ctx.textAlign = 'center';
    ctx.fillText('Look here', c.x, y + NH + 12);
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
    const q = bez(wire(task.from, task.to), f); // same curve as the drawn wire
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
    const glow = view.portrait ? 22 : 28;
    ctx.drawImage(glowSprite(color), x - glow / 2, y - glow / 2, glow, glow);
  }
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = 1;
}

/** The oldest `k` in one of the engine's queues. */
const first = (q, k) => q.a.slice(q.h, q.h + k);

/** Work sitting on each part: drawn after the cards, around them. */
function drawWork() {
  const s = app.sim;
  if (!s || app.phase === 'done') return;
  ctx.globalCompositeOperation = 'lighter';
  // Work sitting on nodes: small comets in a row below the card, queued messages above it.
  const NW = view.w, NH = view.h, tall = view.portrait;
  const perRow = tall ? 8 : 9;
  for (const n of s.g.nodes.values()) {
    const c = toPx(n);
    Array.from({ length: Math.min(n.cpu.length, perRow * 2) }).forEach((_, i) => {
      const px = c.x - NW / 2 + 16 + (i % perRow) * 14, py = c.y + NH / 2 + 12 + Math.floor(i / perRow) * 12;
      ctx.drawImage(glowSprite(KIND_HUE[n.kind]), px - 7, py - 7, 14, 14);
    });
    first(n.queue, 24).forEach((r, i) => {
      const px = c.x - NW / 2 + 16 + (i % perRow) * 13, py = c.y - NH / 2 - 10 - Math.floor(i / perRow) * 12;
      ctx.drawImage(glowSprite(REQ_COLOR[r.type]), px - 7, py - 7, 14, 14);
    });
  }
  for (const n of s.g.nodes.values()) {
    const c = toPx(n);
    const held = n.kind === 'service' || n.kind === 'cache' || n.kind === 'db';
    const full = held && n.inUse >= n.cfg.maxConn * 0.8;
    if (tall) { // one line above the card, so neighbours side by side do not collide
      if (held) {
        ctx.textAlign = 'center';
        ctx.fillStyle = full || n.waitQ.length ? '#fbbf24' : '#8d94bd';
        ctx.font = `600 11px ${FONT_BODY}`;
        ctx.fillText(n.waitQ.length ? `${n.inUse}/${n.cfg.maxConn} · ${n.waitQ.length} wait` : `${n.inUse}/${n.cfg.maxConn} held`, c.x, c.y - NH / 2 - 8);
      }
      continue;
    }
    first(n.waitQ, 10).forEach((r, i) => {
      const px = c.x - NW / 2 - 18, py = c.y - NH / 2 + 22 + i * 13;
      ctx.drawImage(glowSprite(REQ_COLOR[r.type]), px - 7, py - 7, 14, 14);
    });
    if (n.waitQ.length) {
      ctx.textAlign = 'right';
      ctx.fillStyle = '#fbbf24';
      ctx.font = `600 11px ${FONT_BODY}`;
      ctx.fillText(`waiting ${n.waitQ.length}`, c.x - NW / 2 - 24, c.y - NH / 2 + 12);
    }
    if (held) {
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
  if (calm.matches) { fx.shake = 0; fx.confetti = false; }
  const shx = fx.shake ? (Math.random() - 0.5) * fx.shake : 0;
  const shy = fx.shake ? (Math.random() - 0.5) * fx.shake : 0;
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  drawBackground();
  ctx.setTransform(DPR * cam.z, 0, 0, DPR * cam.z, (-cam.x * cam.z + shx) * DPR, (-cam.y * cam.z + shy) * DPR);
  drawGrid();
  drawWires(now);
  drawPackets(now);
  drawEntry(now);
  for (const n of app.g.nodes.values()) drawNode(n, now);
  drawWork();
  drawCoach(now);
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

const costPerHour = () => graphCost(app.g);

function addNode(kind, x, y) {
  const id = app.g.nextId++;
  app.g.nodes.set(id, makeNode(id, kind, x, y, 1));
  app.sel = id;
}

function removeNode(id) {
  app.g.nodes.delete(id);
  app.g.edges = app.g.edges.filter(e => e.from !== id && e.to !== id);
  for (const n of app.g.nodes.values()) if (n.cfg.replicaOf === id) n.cfg.replicaOf = null;
  if (app.sel === id) app.sel = null;
  if (app.from === id) app.from = null;
  if (app.culprit?.id === id) app.culprit = null;
}

function afterEdit() {
  save();
  renderPanel();
  refreshHint();
  if (app.scen.basic) { renderCoach(); fitView(); }
}
/* An incident's shipped design is looked at before it is touched. */
const locked = () => Boolean(app.scen.incident) && app.stage !== 'fix';
function editable() { return app.phase === 'design' && !locked(); }
const LOCKED_NOTE = 'Run it and name the cause. Then the tools unlock.';
let hintTimer;
/** A short note over the diagram. `fade` clears it after a few seconds. */
function hint(msg, fade = false) {
  clearTimeout(hintTimer);
  $('hint').textContent = msg;
  if (fade) hintTimer = setTimeout(() => ($('hint').textContent = ''), 4500);
}
const touch = () => window.matchMedia('(pointer: coarse)').matches;

function refreshHint() {
  const why = app.phase === 'design' ? canRun() : null;
  hint(app.scen.basic ? '' : why || (app.phase === 'design' && !locked() && firstTime() ? (touch() ? 'Drag to move. Pinch to zoom.' : 'Drag nodes to move them, scroll to zoom.') : ''), !why);
  $('runBtn').classList.toggle('ready', app.phase === 'design' && !why);
  $('rail').classList.toggle('locked', locked());
  syncUndo();
}

/** The how-to-move tip is for the first visit only. */
let tip = null;
function firstTime() {
  if (tip === null) {
    tip = true;
    try {
      tip = !localStorage.getItem('serverways2.tipped');
      localStorage.setItem('serverways2.tipped', '1');
    } catch (e) { /* storage blocked: show it */ }
  }
  return tip;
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
  app.sim = new Sim(app.g, app.scen, RUN_SEED);
  app.sim.on('record', o => {
    if (!o.ok) noteFailure(tele, o.at, o.w);
    onRecord(o.type, o.ok, o.reason, o.at);
  });
  app.culprit = null;
  closeSheet();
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
  for (const n of app.g.nodes.values()) resetRuntime(n); // clear the last run's load from the cards
  hideResult();
  renderPanel();
  syncRunButtons();
  refreshHint();
  updateHud();
  applyRemote();
}

/** Keep this run's figures, and any stars it won, for next time and for other devices. */
function recordRun() {
  const r = app.sim.result();
  const inc = app.scen.incident;
  const counts = r.win && (!inc || app.stage === 'fix'); // an incident is solved after its diagnosis
  app.prevRun = progress.lastRun(app.scen.id);
  if (counts) app.misses[app.scen.id] = 0;
  else if (!r.win && (!inc || app.stage === 'fix')) app.misses[app.scen.id] = (app.misses[app.scen.id] || 0) + 1;
  progress.record(app.scen.id, {
    failRate: Math.round(r.failRate * 10000) / 10000,
    p95: Math.round(r.p95),
    cost: Math.round(costPerHour() * 100) / 100,
    win: r.win,
  }, counts ? starsFor(r) : 0).then(renderLevelBtn);
  if (store) keepStorage();
}

const inBudget = () => costPerHour() <= app.scen.par + 1e-9;
const starsFor = r => (!r.win ? 0 : 1 + (r.failRate <= app.scen.margin) + inBudget());
const pts1 = v => `${+(v * 100).toFixed(2)}%`;
const money = v => `$${v.toFixed(2)}`;

/** What each star asks, whether this run met it, and by how much it missed. */
function starLines(r) {
  const sc = app.scen, cost = costPerHour();
  const row = (ok, name, text) => `<li class="${ok ? 'ok' : 'miss'}"><b>${ok ? '✓' : '✗'} ${name}</b> ${text}</li>`;
  const late = sc.maxP95 ? `, p95 ${Math.round(r.p95)} ms of ${sc.maxP95}${r.latOk ? '' : ` (${Math.round(r.p95 - sc.maxP95)} ms over)`}` : '';
  return `<ul class="goals">${row(r.win, 'Holds', `${pts1(r.failRate)} failed, limit ${pts1(sc.maxFailRate)}${late}`)}
    ${row(r.win && r.failRate <= sc.margin, 'Margin', `failures at or under ${pts1(sc.margin)}`)}
    ${row(r.win && inBudget(), 'Budget', `${money(cost)} an hour of ${money(sc.par)}${inBudget() ? '' : ` (${money(cost - sc.par)} over)`}`)}</ul>`;
}

/** One thing to try next. */
function nextGoal(r) {
  if (!r.win) return '';
  const want = [];
  if (r.failRate > app.scen.margin) want.push(`get failures to ${pts1(app.scen.margin)} or less`);
  if (!inBudget()) want.push(`take ${money(costPerHour() - app.scen.par)} an hour off`);
  return want.length ? `<p class="next">For all 3 stars: ${want.join(' and ')}.</p>` : '<p class="next">All 3 stars. Safe, with margin, on budget.</p>';
}

function nudgeHtml(r) {
  if (r.win || (app.misses[app.scen.id] || 0) < 2) return '';
  return `<details class="nudge"><summary>Stuck? A nudge</summary><p>${app.scen.nudge}</p></details>`;
}

/* A result someone else can read without the game. */
function shareText(r) {
  const stars = starsFor(r);
  return `Serverways 2, ${app.scen.basic ? '' : 'level '}${levelNo(app.scen)} "${levelName(app.scen)}": ${'★'.repeat(stars)}${'☆'.repeat(3 - stars)}. ${pts1(r.failRate)} of requests failed (limit ${pts1(app.scen.maxFailRate)}), p95 ${Math.round(r.p95)} ms, ${money(costPerHour())} an hour.`;
}
async function share() {
  const text = shareText(app.lastSim.result());
  const out = $('shareOut');
  try {
    await navigator.clipboard.writeText(text);
    out.textContent = `Copied: ${text}`;
  } catch (e) {
    out.textContent = text; // no clipboard here: select and copy it
  }
}

function finishRun() {
  app.phase = 'done';
  vpk = [];
  app.lastSim = app.sim;
  app.ran[app.scen.id] = true;
  recordRun();
  syncRunButtons();
  closeSheet();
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
  const stars = starsFor(r);
  if (r.win) {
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
  if (app.scen.basic) return showBasicResult(s, r, stars, starRow);
  app.culprit = r.win ? null : blame(s, tele, app.g);
  $('result').innerHTML = `<div class="card">
    <p class="kicker">${r.win ? 'Held' : 'Broke'}</p>
    <h2>${r.win ? 'The design held the spike.' : 'The design broke under the spike.'}</h2>
    ${r.win ? `<div class="stars" aria-label="${stars} of 3 stars">${starRow}</div>` : ''}
    ${starLines(r)}
    ${nextGoal(r)}
    <p class="muted">${r.total.toLocaleString()} requests.</p>
    ${nudgeHtml(r)}
    ${culpritHtml()}
    ${compareHtml(r)}
    ${top ? `<h3>What failed</h3><ul>${top}</ul>` : ''}
    <h3>What to take away</h3><ul>${tips}</ul>
    <details class="numbers"><summary>More numbers</summary>${dbStatsHtml(s)}</details>
    <div class="actions">
      <button class="btn" data-act="edit">${iconSvg('connect')}Edit design</button>
      <button class="btn primary" data-act="again">${iconSvg('reset')}Run again</button>
      ${r.win ? '<button class="btn" data-act="share">Copy result</button>' : ''}
      ${next}
    </div>
    <p id="shareOut" class="muted share" role="status"></p>
  </div>`;
  $('result').classList.remove('low');
  $('result').hidden = false;
}

const RECAP = `<p><b>You now know:</b></p><ul>
  <li>A <b>server</b> does the work.</li>
  <li>A <b>load balancer</b> shares it, and survives a failure.</li>
  <li>A <b>database</b> remembers.</li>
  <li>A <b>cache</b> keeps ready answers.</li>
  <li>A few <b>connections</b> can be the limit when the far end is far away.</li>
  <li>A long <b>line</b> can keep a system down after the fault is gone.</li>
  <li>A <b>copy</b> of a database answers questions, a little behind.</li></ul>`;

function showBasicResult(s, r, stars, starRow) {
  const sc = app.scen;
  const lost = `${Math.round(r.failRate * 100)} of every 100 requests were lost.`;
  const miss = r.win && stars < 3 ? starLines(r) : '';
  const nextUp = SCENARIOS[SCENARIOS.indexOf(sc) + 1];
  openCard(`<div class="card basic-result"><p class="kicker">${levelNo(sc)}</p>
    <h2>${r.win ? 'It held.' : 'It broke.'}</h2>
    ${r.win ? `<div class="stars" aria-label="${stars} of 3 stars">${starRow}</div><p>${sc.why(s)}</p><p>${sc.teaches}</p>${miss}${nextUp.basic ? '' : RECAP}${sc.real ? `<p class="muted"><b>In real life:</b> ${sc.real}</p>` : ''}`
      : `<p><b>${lost}</b> ${sc.broke(s)}</p>${nudgeHtml(r)}`}
    <div class="actions">
      ${r.win ? `<button class="btn primary" data-act="next">${nextUp.basic ? 'Next step' : 'Your first incident'} ${iconSvg('play')}</button><button class="btn" data-act="again">Replay</button>`
        : `<button class="btn primary" data-act="edit">${iconSvg('connect')}Fix it</button>`}
    </div></div>`, true);
  fitView();
}

/* ---------- the coach: one next step, lit on screen ---------- */
function coachNow() {
  if (app.phase !== 'design' || !$('result').hidden) return null;
  const sc = app.scen;
  if (sc.basic) return sc.coach({ g: app.g, tool: app.tool === 'place' ? `place:${app.placeKind}` : app.tool, from: app.from, sel: app.sel, ran: Boolean(app.ran[sc.id]) });
  if (sc.incident && app.stage === 'fix' && !undoStack.length) return { say: 'Your turn. Tap a part to change it, or tap a tool and then a wire to slot a new part in.' };
  return null;
}
function renderCoach() {
  const c = coachNow();
  app.coach = c;
  const el = $('coach');
  const say = c?.say || '';
  if (el.textContent !== say) {
    el.textContent = say;
    document.body.classList.toggle('coached', Boolean(say));
    if (say && !cam.userMoved) fitView(); // a longer line needs more room above the diagram
  }
  const lit = !c ? null : c.size && app.sel !== null ? document.querySelector(`#panel [data-size="${c.size}"]`)
    : c.tool === 'run' ? $('runBtn')
    : c.tool ? document.querySelector(c.tool.startsWith('place:') ? `#rail [data-kind="${c.tool.slice(6)}"]` : `#rail [data-tool="${c.tool}"]`) : null;
  for (const b of document.querySelectorAll('.lit')) if (b !== lit) b.classList.remove('lit');
  lit?.classList.add('lit');
  // where the coach is pointing, in stage pixels (read by the browser tests)
  const px = q => [Math.round((q.x - cam.x) * cam.z), Math.round((q.y - cam.y) * cam.z)];
  const at = [...(c?.ghost ? [px(toPx(c.ghost))] : []), ...(c?.ring || []).filter(posOf).map(id => px(toPx(posOf(id)))),
    ...(c?.wire && app.g.edges.some(e => e.from === c.wire[0] && e.to === c.wire[1]) ? [px(bez(wire(posOf(c.wire[0]), posOf(c.wire[1])), 0.5))] : [])];
  el.dataset.at = JSON.stringify(at);
}
/** Rings and a bright wire where the coach is pointing. */
function drawCoach(t) {
  const c = app.coach;
  if (!c) return;
  if (c.ghost) {
    const q = toPx(c.ghost);
    ctx.save();
    ctx.setLineDash([8, 8]);
    ctx.strokeStyle = 'rgba(250,204,21,.75)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(q.x - view.w / 2, q.y - view.h / 2, view.w, view.h, 18);
    ctx.stroke();
    ctx.fillStyle = 'rgba(250,204,21,.85)';
    ctx.font = `700 14px ${FONT_BODY}`;
    ctx.textAlign = 'center';
    ctx.fillText('Here', q.x, q.y + 5);
    ctx.restore();
  }
  const pulse = calm.matches ? 0.5 : 0.5 + 0.5 * Math.sin(t / 240);
  ctx.strokeStyle = `rgba(250,204,21,${0.55 + 0.45 * pulse})`;
  ctx.lineWidth = 3;
  if (c.wire && app.g.edges.some(e => e.from === c.wire[0] && e.to === c.wire[1])) {
    const p = wire(posOf(c.wire[0]), posOf(c.wire[1]));
    ctx.lineWidth = 6 + 4 * pulse;
    ctx.beginPath();
    ctx.moveTo(p[0].x, p[0].y);
    ctx.bezierCurveTo(p[1].x, p[1].y, p[2].x, p[2].y, p[3].x, p[3].y);
    ctx.stroke();
  }
  for (const id of c.ring || []) {
    const at = posOf(id);
    if (!at) continue;
    const q = toPx(at), grow = 6 * pulse;
    ctx.beginPath();
    if (id === ENTRY) ctx.arc(q.x, q.y, 32 + grow, 0, Math.PI * 2);
    else ctx.roundRect(q.x - view.w / 2 - 6 - grow, q.y - view.h / 2 - 6 - grow, view.w + 12 + grow * 2, view.h + 12 + grow * 2, 22);
    ctx.stroke();
  }
}

function culpritHtml() {
  const c = app.culprit;
  const n = c && app.g.nodes.get(c.id);
  if (!n) return '';
  const name = `${KIND_LABEL[n.kind]} #${n.id}`;
  return `<div class="culprit"><b>Look at ${name} first</b><p>${c.saw}. Inspect ${c.look}.</p>
    <button class="btn" data-act="inspect">${iconSvg('chart')}Show its chart</button></div>`;
}

/** This run beside the last one on this level. Lower is better in every row. */
function compareHtml(r) {
  const was = app.prevRun;
  if (!was) return '';
  const row = (label, now, before, fmt) => {
    const a = fmt(now), b = fmt(before);
    const mark = a === b ? '' : now > before ? ' <span class="up">▲</span>' : ' <span class="down">▼</span>';
    return [label, `${a}${mark}`, b];
  };
  return `<h3>Compared with your last run</h3><div class="cmp">${tbl(['', 'This run', 'Last run'], [
    row('Failed', r.failRate, was.failRate, v => `${(v * 100).toFixed(1)}%`),
    row('p95', Math.round(r.p95), was.p95, v => `${v} ms`),
    row('Cost an hour', Math.round(costPerHour() * 100) / 100, was.cost, v => `$${v.toFixed(2)}`),
  ])}</div>`;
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
    // Solved: the stars, then the story. Still open: it stays folded, because it names the fix.
    if (r.win) card.querySelector('.actions').insertAdjacentHTML('beforebegin', postmortemHtml(inc));
    else card.querySelector('.actions').insertAdjacentHTML('afterend', `<details><summary>Postmortem (gives away the fix)</summary>${postmortemHtml(inc)}</details>`);
  }
}

/** `low` leaves the diagram in sight and tappable above the card. */
function openCard(html, low = false) {
  const r = $('result');
  r.classList.toggle('low', low);
  r.innerHTML = html;
  r.hidden = false;
}
function hideResult() {
  const wasLow = !$('result').hidden && $('result').classList.contains('low');
  $('result').hidden = true;
  if (wasLow && !cam.userMoved) fitView();
}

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
    out.push(`${N.name} #${id}: processors ${pctTxt(avg)} busy on average, ${pctTxt(peak)} at worst`);
  }
  const r = s.result();
  out.push(`Failure rate ${pctTxt(r.failRate)}, p95 ${Math.round(s.p95(10000))} ms`);
  const top = Object.entries(s.stats.reasons).sort((a2, b2) => b2[1] - a2[1])[0];
  if (top) out.push(`Most common failure: ${REASON_TEXT[top[0]]}`);
  return out;
}

function loadIncident(sc, { push = true } = {}) {
  app.scen = sc;
  app.g = graphFromPreset(sc.incident.preset);
  app.sel = null;
  app.from = null;
  app.stage = 'brief';
  app.lastSim = null;
  app.diagFeedback = '';
  app.culprit = null;
  app.bet = null;
  forgetUndo();
  if (app.level === 'beginner') { app.level = 'intermediate'; syncLevel(); }
  stop();
  syncScenarios();
  save({ push });
  showBrief();
  fitView();
}

function setSpeed(x) {
  app.speed = x;
  for (const b of document.querySelectorAll('#speeds button')) b.setAttribute('aria-pressed', String(Number(b.dataset.speed) === x));
  $('speedBtn').textContent = `${x}×`;
}

/** What the screen shows follows the kind of level: a first step shows only what it uses. */
function syncMode() {
  const basic = Boolean(app.scen.basic);
  document.body.classList.toggle('basic', basic);
  document.body.classList.toggle('first', app.scen.id === 'basic-server');
  for (const b of document.querySelectorAll('#rail .tool')) {
    const t = b.dataset.tool;
    b.hidden = basic && t !== 'select' && !app.scen.tools.includes(t === 'place' ? b.dataset.kind : t);
  }
}

function loadBasic(sc, { push = true } = {}) {
  app.scen = sc;
  app.g = graphFromPreset(sc.preset);
  app.sel = null;
  app.from = null;
  app.stage = 'brief';
  app.lastSim = null;
  app.culprit = null;
  app.bet = null;
  app.prevRun = null;
  delete app.ran[sc.id];
  setSpeed(2);
  forgetUndo();
  stop();
  syncScenarios();
  setTool('select');
  save({ push });
  fitView();
}

function pick(sc) {
  sound.select();
  if (app.scen.basic && !sc.basic) setSpeed(4);
  if (sc.basic) return loadBasic(sc);
  if (sc.incident) return loadIncident(sc);
  setScenario(sc);
}

function showBrief() {
  const inc = app.scen.incident;
  openCard(`<div class="card"><p class="kicker">${inc.tier} incident</p><h2>${inc.title}</h2>
    <p class="alert-text">${inc.alert}</p>${inc.timeline ? `<p class="muted timeline">${inc.timeline}</p>` : ''}
    <p class="bet"><b>Place your bet:</b> tap the part that gives out first.</p>
    <div class="actions"><button class="btn" data-act="investigate">${iconSvg('play')}Investigate the shipped design</button>${BASICS.some(b => progress.stars(b.id)) ? '' : '<button class="btn link" data-act="basics">New to servers? Start here</button>'}</div></div>`, true);
  fitView();
}

/** How the bet placed before the run compares with what the run's counters point at. */
function betHtml(s) {
  if (!app.bet) return '';
  const found = blame(s, tele, app.g);
  const n = found && app.g.nodes.get(found.id);
  if (!n) return '';
  const right = n.kind === app.bet.kind;
  return `<p class="betline ${right ? 'yes' : 'no'}"><b>${right ? 'Good bet.' : 'Not where you bet.'}</b> You picked the ${KIND_LABEL[app.bet.kind].toLowerCase()}. ${right ? 'The run agrees' : `The run points at ${KIND_LABEL[n.kind]} #${n.id}`}: ${found.saw[0].toLowerCase()}${found.saw.slice(1)}.</p>`;
}

function showDiagnosis(s) {
  const inc = app.scen.incident;
  app.lastSim = s;
  const ev = evidenceFor(s);
  const opts = inc.diagnose.options.map((o, i) => `<button class="btn diag" data-act="diag" data-i="${i}">${o.label}</button>`).join('');
  const note = app.diagFeedback ? `<p class="note">${app.diagFeedback}</p>` : '';
  openCard(`<div class="card"><p class="kicker">Diagnose · ${inc.tier} incident</p><h2>${inc.title}</h2>
    ${betHtml(s)}
    <h3>Evidence from the investigation run</h3><ul>${ev.map(e => `<li>${e}</li>`).join('')}</ul>
    <h3>${inc.diagnose.question}</h3>
    <div class="actions" style="flex-direction:column;align-items:stretch">${opts}</div>${note}</div>`);
}

function answerDiagnosis(i) {
  const opt = app.scen.incident.diagnose.options[i];
  if (opt.ok) {
    app.stage = 'fix';
    app.diagFeedback = '';
    save();
    refreshHint();
    $('result').innerHTML = `<div class="card"><p class="kicker">Diagnosis confirmed</p><h2>${opt.label}</h2><p>${opt.why}</p><p class="muted">Rule for the fix: ${app.scen.incident.constraint}</p>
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

const SHORT_LABEL = { cache_read: 'Cached', db_read: 'Read', write: 'Write', cpu: 'CPU', webhook: 'Hook' };
function updateHud() {
  const s = app.sim;
  const total = s ? s.stats.ok + s.stats.fail : 0;
  $('m-rps').textContent = s ? s.currentRps().toFixed(0) : '–';
  $('m-ok').textContent = total ? `${((s.stats.ok / total) * 100).toFixed(1)}%` : '–';
  $('m-p95').textContent = s ? `${Math.round(s.p95())}` : '–';
  $('m-cost').textContent = `$${costPerHour().toFixed(2)}`;
  $('m-time').textContent = s ? `${Math.max(0, app.scen.durationSec - s.t / 1000).toFixed(0)}s` : `${app.scen.durationSec}s`;
  drawGoal(s, total);
  $('types').innerHTML = !s ? '' : REQ_TYPES.filter(t => app.scen.mix[t] > 0).map(t => {
    const b = s.stats.byType[t];
    return `<span class="leg" title="${REQ_LABEL[t]}"><i style="background:${REQ_COLOR[t]}"></i>${SHORT_LABEL[t]}<b>${b.ok}</b><span class="bad">${b.fail}</span></span>`;
  }).join('');
}

/* Each meter's limit sits at the same mark, so "past the mark" always means over. */
const MARK = 0.7;
function drawGoal(s, total) {
  const sc = app.scen;
  const was = progress.lastRun(sc.id);
  const meter = (name, now, limit, fmt, before) => {
    const over = now !== null && now > limit + 1e-9;
    const at = v => `${Math.min(100, (v / limit) * MARK * 100).toFixed(1)}%`;
    return `<span class="meter${over ? ' over-limit' : ''}" aria-label="${name} ${now === null ? 'not run' : fmt(now)}, limit ${fmt(limit)}">
      <span class="m-name">${name}</span><span class="m-val">${now === null ? `≤ ${fmt(limit)}` : `${over ? '▲ ' : ''}${fmt(now)}`}</span>
      <span class="m-bar"><i style="width:${now === null ? 0 : at(now)}"></i>${before === undefined ? '' : `<em style="left:${at(before)}"></em>`}<s style="left:${MARK * 100}%"></s></span></span>`;
  };
  const html = meter('Lost', total ? s.stats.fail / total : null, sc.maxFailRate, pts1, app.phase === 'design' ? was?.failRate : app.prevRun?.failRate)
    + (sc.maxP95 ? meter('Wait ms', s && total ? Math.round(s.p95()) : null, sc.maxP95, v => `${v}`, app.phase === 'design' ? was?.p95 : app.prevRun?.p95) : '')
    + (sc.id === 'basic-server' ? '' : meter('Cost ★', costPerHour(), sc.par, money))
    + '<span class="m-info" aria-hidden="true">ⓘ</span>';
  if ($('goal').innerHTML !== html) $('goal').innerHTML = html;
}

function briefHtml() {
  const s = app.scen;
  if (s.basic) {
    return `<h2>${s.name}</h2><p>${s.teaches}</p><p class="muted">Drag parts to move them. Undo takes back a change.</p>
      <h3>Stars</h3><ul class="goals"><li><b>Holds</b> lost requests ≤ ${pts1(s.maxFailRate)}</li><li><b>Margin</b> lost ≤ ${pts1(s.margin)}</li><li><b>Budget</b> ≤ ${money(s.par)} an hour</li></ul>`;
  }
  const mix = REQ_TYPES.map(t => `
    <div class="mixrow"><i style="background:${REQ_COLOR[t]}"></i><span>${REQ_LABEL[t]}</span><b>${Math.round(s.mix[t] * 100)}%</b></div>
    <div class="mixbar"><b style="width:${s.mix[t] * 100}%;background:${REQ_COLOR[t]}"></b></div>`).join('');
  const req = s.required.map(k => `<span class="chip">${iconSvg(KIND_ICON[k])}${KIND_LABEL[k]}</span>`).join('');
  const inc = s.incident;
  return `<h2>${s.name}</h2><p>${s.challenge ?? inc.alert}</p>${inc ? `<p>${inc.brief}</p>${inc.timeline ? `<p><b>Timeline.</b> ${inc.timeline}</p>` : ''}<p class="muted">${inc.constraint}</p>` : ''}
    <h3>Stars</h3><ul class="goals"><li><b>Holds</b> failures ≤ ${pts1(s.maxFailRate)}${s.maxP95 ? `, p95 ≤ ${s.maxP95} ms` : ''}</li><li><b>Margin</b> failures ≤ ${pts1(s.margin)}</li><li><b>Budget</b> ≤ ${money(s.par)} an hour</li></ul>
    <h3>Traffic mix</h3><div class="mix">${mix}</div>
    <h3>Must be present</h3><div class="chips">${req}</div>
    <p class="muted" style="margin-top:14px">Base ${s.baseRps} req/s, spiking ×${s.spike.mult} for ${s.spike.dur}s. Fail limit ${(s.maxFailRate * 100).toFixed(0)}%${s.maxP95 ? `, p95 under ${s.maxP95} ms` : ''}. Each packet on screen is ${s.batch > 1 ? 'a batch of ' + s.batch + ' real requests' : 'one real request'}.</p>`;
}

/** Behaviour choices a node can make. Each set is merged into the node's config. */
const gb = n => ({ cacheMb: n * 1024, memMb: n * 2048 });
/** The settings the lessons are about, offered at every difficulty. */
const LEVERS = {
  db: { title: 'Indexes, like a book\'s: rows are found faster, writes get slower', options: [0, 1, 2, 3, 4].map(i => ({ label: `${i}`, set: { indexCount: i } })) },
  cache: { title: 'Memory for entries', options: [1, 2, 3, 12].map(n => ({ label: `${n} GB`, set: gb(n) })) },
};
/** What a change would add to or take off the hourly cost. */
function priceTag(n, cfg) {
  const d = graphCost({ nodes: new Map([[n.id, { cfg }]]) }) - graphCost({ nodes: new Map([[n.id, n]]) });
  return Math.abs(d) < 0.005 ? '' : ` <small>${d > 0 ? '+' : '−'}${money(Math.abs(d))}</small>`;
}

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

const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const isSet = (c, set) => Object.keys(set).every(k => same(c[k], set[k]));

/** The choices offered for one part on this level. */
function leversFor(n) {
  if (!app.scen.next) return LEVERS[n.kind] ? [LEVERS[n.kind]] : [];
  const groups = [...(app.scen.levers[n.kind] || [])];
  if (app.scen.copies && n.kind === 'db' && !app.g.edges.some(e => e.to === n.id)) {
    const firsts = [...app.g.nodes.values()].filter(x => x.kind === 'db' && x.id !== n.id && x.cfg.replicaOf == null);
    if (firsts.length) groups.push({ title: 'What this database is', options: [
      { label: 'Its own database', set: { replicaOf: null } },
      ...firsts.map(x => ({ label: `A copy of Database #${x.id}`, set: { replicaOf: x.id } })),
    ] });
  }
  return groups;
}

function renderPanel() {
  const p = $('panel');
  const n = app.sel !== null ? app.g.nodes.get(app.sel) : undefined;
  const close = '<button type="button" class="btn sheet-close" data-act="closeSheet" aria-label="Close">✕</button>';
  if (!n) { p.innerHTML = close + briefHtml(); return; }
  const L = app.level, c = n.cfg;
  const dis = editable() ? '' : 'disabled';
  const field = (label, html) => `<label class="field"><span>${label}</span>${html}</label>`;
  const num = (f, v, step = 1) => `<input type="number" data-f="${f}" value="${v}" step="${step}" min="0" ${dis}>`;
  const held = n.kind === 'service' || n.kind === 'cache' || n.kind === 'db';
  const hue = KIND_HUE[n.kind];

  let h = `${close}<div class="node-head"><div class="badge-lg" style="background:${hue}33;color:${hue}">${iconSvg(KIND_ICON[n.kind])}</div>
    <div><h2>${KIND_LABEL[n.kind]}</h2><span class="muted">Node #${n.id}</span></div></div>
    <p>${BLURB[n.kind]}</p>`;
  if (!app.scen.fixedSize) h += '<h3>Size</h3><div class="seg" style="display:inline-flex">' + [1, 2, 3].map(s =>
    `<button data-size="${s}" aria-pressed="${s === n.size}" ${dis}>${['', 'S', 'M', 'L'][s]}${s === n.size ? '' : priceTag(n, resized(n, s))}</button>`).join('') + '</div>';
  for (const lever of leversFor(n)) {
    h += `<p class="muted" style="margin:12px 0 6px">${lever.title}</p><div class="levers">` + lever.options.map(o => {
      const on = isSet(c, o.set);
      return `<button class="algo" data-beh-set='${JSON.stringify(o.set)}' aria-pressed="${on}" ${dis}>${o.label}${on ? '' : priceTag(n, { ...c, ...o.set })}</button>`;
    }).join('') + '</div>';
  }
  if (app.scen.basic) {
    p.innerHTML = h;
    return;
  }
  if (n.kind === 'lb' && L !== 'beginner') {
    h += '<h3>Algorithm</h3><p class="muted">How it picks a server: taking turns, or whoever is least busy.</p><div class="algos">' + Object.keys(ALGO_LABEL).map(a =>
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
    }
    if (n.kind === 'cache') h += field('Cache MB', num('cacheMb', c.cacheMb, 64));
    if (n.kind === 'queue') {
      h += field('Max depth', num('queueMax', c.queueMax));
      h += field('Workers', num('workers', c.workers));
    }
  }
  if (n.kind === 'cache') {
    h += '<h3>Freshness</h3><p class="muted">A copy can go out of date. Say how long to keep it, and whether a change throws it away.</p>';
    h += field('Keep a copy for (seconds, its TTL)', num('ttlSec', c.ttlSec, 10));
    h += field('Throw it away when the data changes', `<input type="checkbox" data-f="invalidateOnWrite" ${c.invalidateOnWrite ? 'checked' : ''} ${dis}>`);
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
  app.stage = 'brief';
  app.culprit = null;
  app.bet = null;
  stop();
  syncScenarios();
  save();
  fitView();
}

/* On a phone the panel is a sheet over the lower half. The diagram moves so the chosen part stays in sight. */
let camBeforeSheet = null;
function openSheet() {
  if (!window.matchMedia('(max-width: 900px)').matches) return;
  document.body.classList.add('sheet-open');
  $('panel').scrollTop = 0;
  const n = app.sel !== null && app.g.nodes.get(app.sel);
  if (!n) return;
  const stage = $('stage').getBoundingClientRect(), sheet = $('panel').getBoundingClientRect();
  if (sheet.left > stage.left + 40) return; // the sheet sits beside the diagram
  const bottom = (toPx(n).y + view.h / 2 - cam.y) * cam.z;
  const room = sheet.top - stage.top - 12;
  if (bottom > room) {
    camBeforeSheet ??= { x: cam.x, y: cam.y };
    cam.y += (bottom - room) / cam.z;
  }
}
function closeSheet() {
  document.body.classList.remove('sheet-open');
  if (camBeforeSheet) Object.assign(cam, camBeforeSheet);
  camBeforeSheet = null;
}

const BASICS = SCENARIOS.filter(x => x.basic);
const levelNo = sc => (sc.basic ? `Step ${BASICS.indexOf(sc) + 1}` : SCENARIOS.filter(x => !x.basic).indexOf(sc) + 1);
const levelName = sc => { const t = sc.name.replace(/^Incident: /, ''); return t[0].toUpperCase() + t.slice(1); };
const starsHtml = n => `<span class="mini-stars" aria-label="${n} of 3 stars">${[0, 1, 2].map(i => iconSvg('star', i < n ? 'on' : '')).join('')}</span>`;

function renderLevelBtn() {
  $('levelBtn').innerHTML = `<span class="lv-name">${levelNo(app.scen)}. ${levelName(app.scen)}</span>${starsHtml(progress.stars(app.scen.id))}<span class="lv-caret">▾</span>`;
  $('goal').title = app.scen.incident ? 'Incident brief and goals' : 'Goals';
  $('goal').setAttribute('aria-label', 'Goals');
}

/** The level map: every level, its best stars, and which one is on the bench. */
function renderLevels() {
  const row = sc => `<button type="button" data-id="${sc.id}" aria-pressed="${sc.id === app.scen.id}">
    <span class="lv-num">${sc.basic ? BASICS.indexOf(sc) + 1 : levelNo(sc)}</span><span class="lv-text">${levelName(sc)}${sc.incident ? `<small>${sc.incident.tier}</small>` : ''}</span>${starsHtml(progress.stars(sc.id))}</button>`;
  $('scens').innerHTML = `<h3>First steps</h3>${BASICS.filter(x => !x.next).map(row).join('')}<h3>New in Serverways 2</h3>${BASICS.filter(x => x.next).map(row).join('')}<h3>Incidents</h3>${SCENARIOS.filter(x => x.incident).map(row).join('')}<h3>Challenges</h3>${SCENARIOS.filter(x => !x.incident && !x.basic).map(row).join('')}`;
  $('starTotal').textContent = `${SCENARIOS.reduce((a, x) => a + progress.stars(x.id), 0)} of ${SCENARIOS.length * 3} stars`;
}

function syncScenarios() {
  syncMode();
  renderLevelBtn();
  renderLevels();
}

function syncLevel() {
  for (const b of document.querySelectorAll('#levels button')) b.setAttribute('aria-pressed', String(b.dataset.level === app.level));
}

function syncSound() {
  const b = $('soundBtn');
  const muted = sound.isMuted();
  b.innerHTML = `${iconSvg(muted ? 'mute' : 'sound')} ${muted ? 'Sound off' : 'Sound on'}`;
  b.setAttribute('aria-pressed', String(!muted));
  b.title = !sound.available ? 'Audio not supported in this browser' : muted ? 'Sound off (M)' : 'Sound on (M)';
}

function setTool(tool, kind) {
  if (tool !== 'select' && locked()) return hint(LOCKED_NOTE, true);
  app.tool = tool;
  app.from = null;
  if (kind) app.placeKind = kind;
  for (const b of document.querySelectorAll('#rail .tool')) {
    b.classList.toggle('on', b.dataset.tool === tool && (tool !== 'place' || b.dataset.kind === app.placeKind));
  }
  if (tool !== 'select') closeSheet();
  if (app.scen.basic) hint('');
  else if (tool === 'place') hint(`Tap an empty spot to place a ${KIND_LABEL[app.placeKind]}.`);
  else if (tool === 'connect') hint('Connect: tap the source, then the target. Clients can be a source.');
  else if (tool === 'delete') hint('Delete: tap a component or a wire.');
  else refreshHint();
}

function buildChrome() {
  $('logoMark').innerHTML = iconSvg('lb').replace('class="ic', 'style="color:#0b0e1b" class="ic');
  $('menuBtn').innerHTML = iconSvg('menu');
  $('dashBtn').innerHTML = iconSvg('chart');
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
  $('speedBtn').textContent = `${app.speed}×`;
  $('pkts').innerHTML = [[1, 'All'], [0.33, '1 in 3'], [0.1, '1 in 10']]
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
  const w = viewAt(sx, sy);
  const n = nodeAt(w.x, w.y);
  const onEntry = !n && entryAt(w.x, w.y);
  const id = onEntry ? ENTRY : n ? n.id : null;
  const edge = n || onEntry ? -1 : edgeAt(w.x, w.y, app.tool === 'place' ? 24 : 11);

  if (n && app.scen.incident && app.stage === 'brief' && app.phase === 'design') {
    app.bet = { id: n.id, kind: n.kind };
    burst(w.x, w.y, KIND_HUE[n.kind], 14, 3);
    start();
    return hint(`Your bet: ${KIND_LABEL[n.kind]} #${n.id} gives out first. Watch.`, true);
  }
  if (app.tool === 'select') {
    app.sel = n ? n.id : null;
    renderPanel();
    if (n) openSheet();
    else closeSheet();
    return;
  }
  if (!editable()) return hint(locked() ? LOCKED_NOTE : 'Stop the run to change the design.', true);

  if (app.tool === 'place') {
    if (n || onEntry) return hint('Tap an empty spot, or a wire to slot the part into it.', true);
    const cut = edge >= 0 ? app.g.edges[edge] : null;
    const at = freeSpot(view, inWorld(toWorld(view, w)), [...app.g.nodes.values()], inWorld);
    addNode(app.placeKind, at.x, at.y);
    if (cut) {
      app.g.edges.splice(edge, 1, { from: cut.from, to: app.sel }, { from: app.sel, to: cut.to });
      sound.connect();
    }
    sound.place();
    const p = toPx(at);
    burst(p.x, p.y, KIND_HUE[app.placeKind], 16, 3);
    afterEdit();
    if (cut && !app.scen.basic) hint('Slotted into the wire.', true);
    if (app.scen.basic) setTool('select');
    return;
  }
  if (app.tool === 'connect') {
    if (id === null) { app.from = null; return refreshHint(); }
    if (app.from === null) {
      app.from = id;
      return app.scen.basic ? undefined : hint('Now tap the part this one sends traffic to.');
    }
    if (app.g.nodes.get(id)?.cfg.replicaOf != null) {
      app.from = null;
      return hint('A copy needs no wire. It follows its first database.', true);
    }
    if (id !== app.from && id !== ENTRY && !app.g.edges.some(e => e.from === app.from && e.to === id)) {
      // users have one address: a second wire from them moves the first
      const moved = app.from === ENTRY && app.g.edges.some(e => e.from === ENTRY);
      if (moved) app.g.edges = app.g.edges.filter(e => e.from !== ENTRY);
      app.g.edges.push({ from: app.from, to: id });
      if (moved) hint('Users have one address, so their wire moved here. A balancer can sit there and share.', true);
      sound.connect();
      const a = toPx(posOf(app.from)), b = toPx(posOf(id));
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
  const w = viewAt(p.x, p.y);
  const n = nodeAt(w.x, w.y);
  drag.startX = p.x;
  drag.startY = p.y;
  drag.moved = false;
  drag.node = null;
  if (n && app.tool === 'select' && editable()) {
    drag.mode = 'node';
    drag.node = n;
    drag.origin = toPx(n);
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
    Object.assign(drag.node, inWorld(toWorld(view, { x: drag.origin.x + dx / cam.z, y: drag.origin.y + dy / cam.z })));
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
    const others = [...app.g.nodes.values()].filter(n => n !== drag.node);
    Object.assign(drag.node, freeSpot(view, drag.node, others, inWorld)); // dropped on another part: slide beside it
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
  if (btn && btn.dataset.act === 'closeSheet') {
    closeSheet();
    app.sel = null;
    renderPanel();
    return;
  }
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
    n.cfg = resized(n, n.size);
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
    closeSheet();
    sound.remove();
    afterEdit();
  }
});

$('result').addEventListener('click', ev => {
  const b = ev.target.closest('button');
  if (!b) return;
  const act = b.dataset.act;
  if (act === 'edit') stop();
  if (act === 'inspect' && app.culprit) {
    const { id, metric } = app.culprit;
    stop();
    dash.metric = metric;
    dash.view = 'metrics';
    dash.sel = new Set([id]);
    openDash();
    return;
  }
  if (act === 'again') start();
  if (act === 'share') share();
  if (act === 'basics') pick(BASICS[0]);
  if (act === 'investigate') start();
  if (act === 'diag') answerDiagnosis(Number(b.dataset.i));
  if (act === 'fix') {
    app.stage = 'fix';
    stop(); // the investigation run is over: the design can be changed
    hint('');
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
  $('levelsDlg').close();
  if (s && s.id !== app.scen.id) pick(s);
});

$('levelBtn').addEventListener('click', () => {
  renderLevels();
  $('levelsDlg').showModal();
});
$('menuBtn').addEventListener('click', () => $('menuDlg').showModal());
for (const dlg of [$('levelsDlg'), $('menuDlg')]) {
  dlg.addEventListener('click', ev => { if (ev.target === dlg || ev.target.closest('[data-close]')) dlg.close(); });
}
$('goal').addEventListener('click', () => {
  app.sel = null;
  renderPanel();
  openSheet();
});

$('speedBtn').addEventListener('click', () => showSpeeds($('speeds').hidden));
function showSpeeds(open) {
  $('speeds').hidden = !open;
  $('speedBtn').setAttribute('aria-expanded', String(open));
}
window.addEventListener('pointerdown', ev => { if (!ev.target.closest('.speed')) showSpeeds(false); });
$('speeds').addEventListener('click', ev => {
  const b = ev.target.closest('button');
  if (!b) return;
  app.speed = Number(b.dataset.speed);
  for (const x of document.querySelectorAll('#speeds button')) x.setAttribute('aria-pressed', String(x === b));
  $('speedBtn').textContent = `${app.speed}×`;
  showSpeeds(false);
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
  dash.metric = b.dataset.metric;
  renderDashControls();
  renderDashData();
});
$('dashViews').addEventListener('click', ev => {
  const b = ev.target.closest('button');
  if (!b) return;
  dash.view = b.dataset.view;
  dash.listSig = null;
  renderDashControls();
  renderDashData();
});
// Selecting a row answers at once: the row highlights and the detail below it rebuilds at the top.
// A finger picks on release, because it may be scrolling the list. The list also holds still while it is
// touched, so new traces arriving cannot move a row out from under it.
let listHeld = false;
$('traceList').addEventListener('pointerdown', ev => {
  listHeld = true;
  const b = ev.target.closest('[data-trace]');
  if (b && ev.pointerType === 'mouse') selectTrace(Number(b.dataset.trace));
});
for (const evName of ['pointerup', 'pointercancel']) window.addEventListener(evName, () => setTimeout(() => (listHeld = false)));
$('traceList').addEventListener('click', ev => {
  const b = ev.target.closest('[data-trace]');
  if (b) selectTrace(Number(b.dataset.trace));
});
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
$('undoBtn').addEventListener('click', undo);

$('soundBtn').addEventListener('click', () => {
  sound.setMuted(!sound.isMuted());
  syncSound();
  if (!sound.isMuted()) sound.select();
});

window.addEventListener('pointerdown', () => sound.unlock(), { capture: true });
window.addEventListener('keydown', ev => {
  if (ev.target instanceof HTMLInputElement || ev.target instanceof HTMLSelectElement) return;
  if (document.querySelector('dialog[open]')) return;
  if (ev.key === 'Escape') { closeSheet(); showSpeeds(false); }
  if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'z') { ev.preventDefault(); return undo(); }
  if (ev.ctrlKey || ev.metaKey) return;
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

let tele = newTele();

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
  // The names of the lines, wrapped onto as many rows as the chart's width needs.
  const legend = [];
  if (!compact && series.length > 1) {
    g.font = `500 11px ${FONT_BODY}`;
    let x = 4, row = 0;
    for (const s of series) {
      const width = g.measureText(s.label).width + 26;
      if (x > 4 && x + width > w) { x = 4; row++; }
      legend.push({ s, x, y: 7 + row * 15 });
      x += width;
    }
  }
  const pad = { l: compact ? 40 : 58, r: 14, t: compact ? 8 : legend.length ? legend.at(-1).y + 22 : 16, b: compact ? 20 : 28 };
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
    g.fillText(`${t.toFixed(t < 10 || span < 8 ? 1 : 0)}s`, X(t), h - pad.b + 6);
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

  if (legend.length) {
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    g.font = `500 11px ${FONT_BODY}`;
    for (const { s, x, y } of legend) {
      g.fillStyle = s.color;
      g.fillRect(x, y, 10, 10);
      g.fillStyle = '#c7cdf5';
      g.fillText(s.label, x + 14, y + 5);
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
    `<button class="pill-btn" data-metric="${x.id}" aria-pressed="${x.id === dash.metric}">${x.label}</button>`).join('');
  for (const b of document.querySelectorAll('#dashViews button')) b.setAttribute('aria-pressed', String(b.dataset.view === dash.view));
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

/** Charts: metric and node pickers beside one chart. Traces: the list and the picked trace, scrolling apart. */
function setSideMode(traces) {
  document.querySelector('.dash-body').classList.toggle('traces', traces);
  for (const id of ['sideH1', 'sideH2', 'dashMetrics', 'dashNodes']) $(id).hidden = traces;
  $('traceList').hidden = !traces;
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
    const what = sp.n.replace('_', ' ') + (sp.a ? ` · ${sp.a}` : '') + (sp.st ? ` (${sp.st})` : '');
    return `<div class="wf-row">
      <div class="wf-name"><span>${where}</span><small>${what}</small></div>
      <div class="wf-track"><i style="left:${left.toFixed(2)}%;width:${Math.min(100 - left, width).toFixed(2)}%;background:${SPAN_HUE[sp.n] || '#94a3b8'}"></i></div>
      <div class="wf-ms">${(sp.e - sp.s).toFixed(1)} ms</div></div>`;
  }).join('');
}

function traceListHtml(list, selId) {
  const note = '<p class="muted tr-note">Every failure and slow success is kept, plus 1 in 500 other successes. The oldest roll off.</p>';
  if (!list.length) return '<p class="muted">No traces yet.</p>' + note;
  return list.map(t => `
    <button class="tr-row tr-${t.bucket}${t.id === selId ? ' on' : ''}" data-trace="${t.id}" aria-pressed="${t.id === selId}">
      <span class="tag tag-${t.bucket}">${BUCKET_LABEL[t.bucket]}</span>
      <span class="tr-main"><b>#${t.id}</b><small>${SHORT_LABEL[t.type] || t.type}</small></span>
      <span class="tr-lat">${t.lat.toFixed(0)} ms</span>
    </button>`).join('') + note;
}

function traceDetailHtml(tr, s) {
  const outcome = tr.ok ? 'succeeded' : tr.reason.replace(/_/g, ' ');
  const why = tr.bucket === 'fail' ? 'Kept because it failed.'
    : tr.bucket === 'slow' ? `Kept because it was slower than the ${s.sc.maxP95 || 500} ms target.`
    : 'Kept by 1-in-500 sampling of successful requests.';
  const cut = tr.spans.filter(sp => sp.st === 'cut').length;
  return `
    <div class="tr-head">
      <div class="tr-title"><h3>Trace #${tr.id}</h3><span class="tag tag-${tr.bucket}">${BUCKET_LABEL[tr.bucket]}</span><span class="muted">${REQ_LABEL[tr.type]} · ${outcome}</span></div>
      <div class="tr-kpis">
        <div><b>${tr.lat.toFixed(0)} ms</b><small>end to end</small></div>
        <div><b>${tr.spans.length}</b><small>spans</small></div>
        <div><b>${cut}</b><small>cut short</small></div>
        <div><b>${(tr.t0 / 1000).toFixed(2)} s</b><small>sent at</small></div>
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

/** Redraw the list without moving what is on screen: newer traces join above the reader's place. */
function fillTraceList(html) {
  const box = $('traceList');
  const top = box.scrollTop;
  const first = top > 0 && [...box.querySelectorAll('[data-trace]')].find(r => r.offsetTop + r.offsetHeight > top);
  const gap = first ? first.offsetTop - top : 0;
  box.innerHTML = html;
  const same = first && box.querySelector(`[data-trace="${first.dataset.trace}"]`);
  box.scrollTop = same ? same.offsetTop - gap : top;
}

function selectTrace(id) {
  if (dash.trace === id) return;
  dash.trace = id;
  dash.listSig = null;
  listHeld = false;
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
  if (sig !== dash.listSig && !listHeld) {
    dash.listSig = sig;
    fillTraceList(traceListHtml(list, tr ? tr.id : null));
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
  dash.detailId = null;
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
  const next = layoutFor(stageW, stageH);
  if (next !== view) cam.userMoved = false;
  view = next;
  if (!cam.userMoved) fitView();
  // The phone sheet sits just above the tools, however tall they are.
  document.body.style.setProperty('--dock-h', `${Math.max(0, Math.round(window.innerHeight - r.bottom))}px`);
}

let last = performance.now();
let lastHud = 0;
let lastDash = 0;

function frame(now) {
  const dt = Math.min(100, now - last);
  last = now;
  if (app.sim && app.phase === 'run') {
    // The engine works event by event, so the step size changes nothing about a run; a larger one
    // only spends less time between steps. A device that cannot keep up plays slower.
    const step = 10;
    const budget = performance.now() + 24;
    app.vclock += dt * app.speed;
    app.acc += dt * app.speed;
    while (app.acc >= step && app.phase === 'run') {
      app.sim.step(step);
      app.acc -= step;
      if (app.acc >= step && performance.now() > budget) { app.vclock -= app.acc; app.acc = 0; }
      const bucket = Math.floor(app.sim.t / SAMPLE_MS);
      if (bucket > app.lastBucket) { app.lastBucket = bucket; sampleTelemetry(tele, app.sim); }
      if (app.sim.t >= app.scen.durationSec * 1000) { finishRun(); break; }
    }
    if (app.phase === 'run') pumpSound(app.sim);
  }
  renderCoach();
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

/** A design that arrived from another device, taken up when nothing is in progress here. */
function applyRemote() {
  if (!remoteWaiting) return;
  if (app.phase !== 'design' || (!$('result').hidden && app.stage !== 'brief')) return;
  remoteWaiting = false;
  const d = progress.design();
  if (!d || JSON.stringify(d) === syncedDesign) return;
  applyDesign(structuredClone(d));
  syncedDesign = JSON.stringify(snapshot());
  try { localStorage.setItem(STORE, syncedDesign); } catch (e) { /* storage blocked */ }
  hideResult();
  forgetUndo();
  syncLevel();
  syncScenarios();
  renderPanel();
  refreshHint();
  updateHud();
  fitView();
}

load();
buildChrome();
if (app.scen.incident && app.g.nodes.size === 0) loadIncident(app.scen, { push: false });
if (app.scen.basic) {
  if (!app.g.nodes.size) app.g = graphFromPreset(app.scen.preset);
  setSpeed(2);
}
syncScenarios();
syncLevel();
syncRunButtons();
syncSound();
setTool('select');
resize();
forgetUndo();
if (app.scen.incident && app.stage === 'brief' && $('result').hidden) showBrief();
window.addEventListener('resize', resize);
new ResizeObserver(resize).observe($('stage'));
renderPanel();
updateHud();
requestAnimationFrame(frame);
if (store) {
  const engine = createSyncEngine(store);
  const scheduler = createScheduler(store, engine);
  mountSyncUI({ store, engine, scheduler, pill: $('sync') });
  $('sync').addEventListener('click', () => $('menuDlg').close());
  scheduler.subscribe(status => $('menuBtn').classList.toggle('alert', status.state === 'attention'));
  store.subscribe(({ source }) => {
    if (source === 'local') return;
    syncScenarios(); // stars won elsewhere
    remoteWaiting = true;
    applyRemote();
  });
} else $('sync').hidden = true;
registerServiceWorker((apply) => toast('A new version is ready', 'Update', apply, true));
