// The crease editor: turns touches on the sheet into edits of the pattern.

import { normalize, snap, mirrored, throughPoints, pointOntoPoint, lineOntoLine, perpendicular } from '../engine/pattern.js';
import { distToSegment, project, dist } from '../engine/geom.js';
import { viewport } from './draw.js';

/** Every piece lying on the same straight line as `piece`. */
export const collinear = (creases, piece) => creases.filter((c) => [c.a, c.b].every((p) => project(p, piece.a, piece.b).off < 1e-5));

export function nearestPiece(creases, p, radius) {
  let best = null;
  for (const c of creases) {
    const d = distToSegment(p, c.a, c.b);
    if (d <= radius && (!best || d < best.d)) best = { c, d };
  }
  return best?.c ?? null;
}

/** The pieces an edit at `p` reaches, with the mirror and whole-line settings. */
export function reached(creases, p, { mirror, whole, radius }) {
  const out = new Set();
  for (const image of mirrored({ a: p, b: p }, mirror)) {
    const hit = nearestPiece(creases, image.a, radius);
    if (!hit) continue;
    for (const c of whole ? collinear(creases, hit) : [hit]) out.add(c);
  }
  return [...out];
}

/** The constructions, as the lines they would add. */
export function construct(kind, picks, outline) {
  if (kind === 'p2p') {
    const line = pointOntoPoint(picks[0].point, picks[1].point, outline);
    return line ? [line] : [];
  }
  if (kind === 'thru') {
    const line = dist(picks[0].point, picks[1].point) > 1e-4 && throughPoints(picks[0].point, picks[1].point, outline);
    return line ? [line] : [];
  }
  if (kind === 'perp') {
    const line = perpendicular(picks[1].point, picks[0].line, outline);
    return line ? [line] : [];
  }
  const options = lineOntoLine(picks[0].line, picks[1].line, outline);
  if (options.length < 2) return options;
  // Two bisectors: take the one that carries the first touch nearest the second.
  const reflect = (p, [a, b]) => {
    const foot = project(p, a, b).point;
    return [2 * foot[0] - p[0], 2 * foot[1] - p[1]];
  };
  return [options.sort((x, y) => dist(reflect(picks[0].at, x), picks[1].at) - dist(reflect(picks[0].at, y), picks[1].at))[0]];
}

export const NEEDS = {
  p2p: ['point', 'point'],
  l2l: ['line', 'line'],
  perp: ['line', 'point'],
  thru: ['point', 'point'],
};

export const PROMPTS = {
  p2p: ['Tap the point to move', 'Tap where it should land'],
  l2l: ['Tap a line or edge to move', 'Tap the line or edge it should lie on'],
  perp: ['Tap a line or edge', 'Tap the point to fold through, square to it'],
  thru: ['Tap the first point', 'Tap the second point'],
};

/**
 * ui = { canvas, state() -> { creases, outline, tool, kind, grid, mirror, whole,
 *        build, points }, commit(creases), angle(pieces), explain(vertex),
 *        say(text), redraw() }
 * Returns { picks, preview, cursor, reset() } for painting.
 */
/** A short drag run on to both edges of the sheet, for the first levels. */
export function acrossSheet(a, b) {
  const k = 6 / dist(a, b);
  const ux = (b[0] - a[0]) * k, uy = (b[1] - a[1]) * k;
  return { a: [a[0] - ux, a[1] - uy], b: [b[0] + ux, b[1] + uy] };
}

export function createEditor(ui, signal) {
  const { canvas } = ui;
  const view = { picks: [], preview: [], cursor: null };
  let down = null;

  const locate = (e) => {
    const box = canvas.getBoundingClientRect();
    const { outline, reserve, foot } = ui.state();
    const port = viewport(box.width, box.height, outline, reserve, foot);
    const screen = [e.clientX - box.left, e.clientY - box.top];
    return { screen, p: port.toPaper(screen), reach: (px) => px / port.scale };
  };
  const snapped = (at, s) => snap(at.p, s.creases, s.outline, s.grid, at.reach(14));
  const lines = (a, b, s) => mirrored({ ...(s.across && dist(a, b) > 1e-4 ? acrossSheet(a, b) : { a, b }), t: s.kind, deg: 180 }, s.mirror);
  const add = (list, s) => {
    const before = s.creases.length;
    // Where one crease is the whole answer, the next try takes the last one's place.
    const next = normalize([...s.creases.filter((c) => !s.replace || c.lock), ...list], s.outline);
    if (JSON.stringify(next) === JSON.stringify(s.creases) || (!next.length && !before)) return ui.say('That line runs along the edge or is already there');
    ui.commit(next);
  };

  function sweep(at, s) {
    const hits = reached(down.creases, at.p, { mirror: s.mirror, whole: s.whole, radius: at.reach(12) });
    for (const c of hits) down.erased.add(c);
  }

  function pick(at, s) {
    const need = NEEDS[s.build][view.picks.length];
    if (need === 'point') {
      view.picks.push({ point: snapped(at, s).p, at: at.p });
    } else {
      const edges = s.outline.map((a, i) => ({ a, b: s.outline[(i + 1) % s.outline.length] }));
      const hit = nearestPiece([...s.creases, ...edges], at.p, at.reach(18));
      if (!hit) return ui.say('Tap on a line or an edge');
      view.picks.push({ line: [hit.a, hit.b], at: project(at.p, hit.a, hit.b).point });
    }
    if (view.picks.length < 2) return ui.say(PROMPTS[s.build][1]);
    const made = construct(s.build, view.picks, s.outline);
    view.picks = [];
    ui.say(PROMPTS[s.build][0]);
    if (!made.length) return ui.say('No crease comes out of those two. Try others.');
    add(made.flatMap(([a, b]) => lines(a, b, s)), s);
  }

  function tap(at, s) {
    if (s.tool === 'build') return pick(at, s);
    if (s.tool === 'why') {
      const hit = s.points.map((v) => ({ v, d: dist(v.p, at.p) })).sort((a, b) => a.d - b.d)[0];
      return ui.explain(hit && hit.d < at.reach(26) ? hit.v : null);
    }
    const hits = reached(s.creases, at.p, { mirror: s.mirror, whole: s.whole, radius: at.reach(16) });
    if (s.tool === 'angle') return ui.angle(hits.filter((c) => c.t !== 'G'));
    if (!hits.length) return ui.say('Tap right on a crease');
    if (hits.every((c) => c.lock)) return ui.say('That one is fixed');
    const changed = new Set(hits.filter((c) => !c.lock));
    if (s.tool === 'flip') {
      const to = [...changed][0].t === 'M' ? 'V' : 'M';
      ui.commit(normalize(s.creases.map((c) => (changed.has(c) ? { ...c, t: to, path: undefined } : c)), s.outline));
    }
  }

  canvas.addEventListener('pointerdown', (e) => {
    if (down || e.button > 0) return;
    canvas.setPointerCapture?.(e.pointerId);
    const s = ui.state();
    const at = locate(e);
    down = { id: e.pointerId, at, moved: false, creases: s.creases, erased: new Set(), start: snapped(at, s).p };
    if (s.tool === 'line') view.cursor = snapped(at, s);
    if (s.tool === 'erase') sweep(at, s);
    ui.redraw();
  }, { signal });

  canvas.addEventListener('pointermove', (e) => {
    const s = ui.state();
    const at = locate(e);
    if (down && down.id === e.pointerId) {
      down.moved ||= Math.hypot(at.screen[0] - down.at.screen[0], at.screen[1] - down.at.screen[1]) > 10;
      if (s.tool === 'erase') sweep(at, s);
    }
    if (s.tool === 'line') {
      view.cursor = snapped(at, s);
      const from = down && down.moved ? down.start : view.picks[0]?.point;
      view.preview = from ? lines(from, view.cursor.p, s) : [];
    }
    ui.redraw();
  }, { signal });

  canvas.addEventListener('pointerup', (e) => {
    if (!down || down.id !== e.pointerId) return;
    const s = ui.state();
    const at = locate(e);
    const gesture = down;
    down = null;
    view.cursor = null;
    view.preview = [];
    if (s.tool === 'line') {
      const end = snapped(at, s).p;
      const from = gesture.moved ? gesture.start : view.picks[0]?.point;
      if (!from) {
        view.picks = [{ point: end }];
        ui.say('Now tap where the crease ends');
      } else {
        view.picks = [];
        ui.say(dist(from, end) > 1e-4 ? '' : 'Same spot twice, so no crease. Drag, or tap two different points.');
        if (dist(from, end) > 1e-4) add(lines(from, end, s), s);
      }
    } else if (s.tool === 'erase') {
      const gone = new Set([...gesture.erased].filter((c) => !c.lock));
      if (gone.size) ui.commit(normalize(s.creases.filter((c) => !gone.has(c)), s.outline));
      else if (gesture.erased.size) ui.say('That one is fixed');
    } else if (!gesture.moved) {
      tap(at, s);
    }
    ui.redraw();
  }, { signal });

  const cancel = () => {
    down = null;
    view.cursor = null;
    view.preview = [];
    ui.redraw();
  };
  canvas.addEventListener('pointercancel', cancel, { signal });
  canvas.addEventListener('pointerleave', () => {
    if (down) return;
    view.cursor = null;
    view.preview = [];
    ui.redraw();
  }, { signal });

  view.erasing = () => (down ? [...down.erased] : []);
  view.reset = () => {
    view.picks = [];
    view.preview = [];
    view.cursor = null;
    down = null;
  };
  return view;
}
