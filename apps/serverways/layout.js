// Where things are drawn. A design is stored left to right (clients on the left). A tall
// screen shows the same design top to bottom, so the stored design, the simulator and
// other devices never change; only the picture does.
import { ENTRY_POS, WORLD_H } from './model.js';

const WIDE = { portrait: false, w: 172, h: 88 };
const TALL = { portrait: true, w: 136, h: 92 };
const ACROSS = 0.85; // world up-down becomes screen left-right
const DOWN = 0.6; // world left-right becomes screen up-down
const READABLE = 0.7; // a tall screen never shrinks cards below this; drag to see the rest

/** A narrow stage that is not much wider than tall reads top to bottom. */
export const layoutFor = (stageW, stageH) => (stageW < 720 && stageH > stageW * 0.8 ? TALL : WIDE);

export const toView = (layout, p) => (layout.portrait ? { x: (p.y - WORLD_H / 2) * ACROSS, y: p.x * DOWN } : { x: p.x, y: p.y });
export const toWorld = (layout, q) => (layout.portrait ? { x: q.y / DOWN, y: q.x / ACROSS + WORLD_H / 2 } : { x: q.x, y: q.y });

/** The curve of a wire: it leaves along the direction of travel. */
export function wire(layout, a, b) {
  if (layout.portrait) {
    const dy = (b.y - a.y) / 2;
    return [a, { x: a.x, y: a.y + dy }, { x: b.x, y: b.y - dy }, b];
  }
  const dx = (b.x - a.x) / 2;
  return [a, { x: a.x + dx, y: a.y }, { x: b.x - dx, y: b.y }, b];
}

/**
 * Zoom and top-left corner that frame the design. A tall screen keeps the clients near the
 * top and never zooms so far in that the next component has nowhere to go.
 */
export function frame(layout, stageW, stageH, nodes) {
  const all = [ENTRY_POS, ...nodes].map((n) => toView(layout, n));
  const xs = all.map((p) => p.x), ys = all.map((p) => p.y);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  if (layout.portrait) {
    const headroom = 46; // screen pixels kept clear for the goal
    const top = y0 - 34;
    const w = Math.max(x1 - x0 + layout.w + 16, 390);
    const h = Math.max(y1 - top + layout.h / 2 + 30, 500);
    const z = Math.max(READABLE, Math.min(1.2, stageW / w, (stageH - headroom) / h));
    return { z, x: (x0 + x1) / 2 - stageW / (2 * z), y: top - headroom / z };
  }
  const w = nodes.length ? x1 - x0 + layout.w + 60 : 900;
  const h = Math.max(y1 - y0 + layout.h + 120, 460);
  const z = Math.max(0.3, Math.min(1.25, stageW / w, stageH / h));
  return { z, x: (x0 + x1) / 2 - stageW / (2 * z), y: (y0 + y1) / 2 - stageH / (2 * z) };
}

export const overlaps = (layout, a, b) => Math.abs(a.x - b.x) < layout.w + 6 && Math.abs(a.y - b.y) < layout.h + 6;
const onEntry = (layout, a, e) => Math.abs(a.x - e.x) < layout.w / 2 + 34 && Math.abs(a.y - e.y) < layout.h / 2 + 34;

/** The nearest spot to `p` (world) where a card covers no other card and not the clients. */
export function freeSpot(layout, p, others, clamp = (q) => q) {
  const taken = others.map((n) => toView(layout, n));
  const entry = toView(layout, ENTRY_POS);
  const want = toView(layout, p);
  const free = (q) => !onEntry(layout, q, entry) && !taken.some((t) => overlaps(layout, q, t));
  if (free(want)) return { x: p.x, y: p.y };
  const step = 24;
  for (let r = 1; r <= 20; r++) {
    const ring = [];
    for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) if (Math.max(Math.abs(i), Math.abs(j)) === r) ring.push({ x: want.x + i * step, y: want.y + j * step });
    ring.sort((a, b) => Math.hypot(a.x - want.x, a.y - want.y) - Math.hypot(b.x - want.x, b.y - want.y));
    for (const q of ring) {
      const world = clamp(toWorld(layout, q));
      if (free(toView(layout, world))) return world;
    }
  }
  return { x: p.x, y: p.y };
}
