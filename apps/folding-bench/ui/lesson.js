// The board for "predict" and "find the rule" levels: one big square of paper,
// one question, an answer that is shown and not just told.

import { h } from '../lib/ui.js';
import { icon } from './icons.js';
import { CALLS, CLOSE, half, reflect, rays, atMiddle, AIMS, alternate, sectors, assign, edgePoint, WILLS, foldPoint } from '../engine/lessons.js';
import { render, CAMERA } from './view3d.js';

const NS = 'http://www.w3.org/2000/svg';
/**
 * How each thing on the board looks, set on the element itself. The paper stays
 * paper-coloured in light and dark, so its inks do not change with the theme.
 */
const LOOK = {
  paper: { fill: '#f7f2e6', stroke: '#7a7263', 'stroke-width': 0.6 },
  flap: { fill: '#e6dabe', stroke: '#7a7263', 'stroke-width': 0.6 },
  'flap back': { fill: '#d9563d', stroke: '#7a7263', 'stroke-width': 0.6 },
  'crease V': { stroke: '#2253c9', 'stroke-width': 1.2, 'stroke-dasharray': '4 2.5', 'stroke-linecap': 'round' },
  'crease M': { stroke: '#c0372b', 'stroke-width': 1.2, 'stroke-dasharray': '5.5 2 0.5 2', 'stroke-linecap': 'round' },
  'crease G': { stroke: '#6d675c', 'stroke-width': 1.2, 'stroke-linecap': 'round' },
  'crease aim': { stroke: '#c8462c', 'stroke-width': 1.8, 'stroke-linecap': 'round' },
  mark: { fill: '#c8462c', stroke: '#ffffff', 'stroke-width': 0.8 },
  guess: { fill: 'none', stroke: '#d98200', 'stroke-width': 1.4 },
  gap: { stroke: '#c8462c', 'stroke-width': 1, 'stroke-dasharray': '2 2' },
  mirror: { stroke: '#8a8272', 'stroke-width': 0.6, 'stroke-dasharray': '2 2' },
  'corner one': { fill: '#f0b84a', 'fill-opacity': 0.6 },
  'corner two': { fill: '#6c8fe0', 'fill-opacity': 0.45 },
  yes: { fill: '#1f8a5b' },
  no: { fill: '#c0372b' },
  ask: { fill: '#6d675c' },
};
const dress = (el, cls) => {
  el.setAttribute('class', cls);
  for (const [k, v] of Object.entries(LOOK[cls] ?? {})) el.setAttribute(k, v);
};
const node = (tag, attrs = {}) => {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) if (k !== 'class') el.setAttribute(k, v);
  if (attrs.class) dress(el, attrs.class);
  return el;
};
const at = ([x, y]) => `${(x * 100).toFixed(2)},${(y * 100).toFixed(2)}`;
const poly = (points, attrs) => node('polygon', { points: points.map(at).join(' '), ...attrs });
const line = (a, b, attrs) => node('line', { x1: a[0] * 100, y1: a[1] * 100, x2: b[0] * 100, y2: b[1] * 100, ...attrs });
const dot = (p, r, cls) => node('circle', { cx: p[0] * 100, cy: p[1] * 100, r, class: cls });
const crease = (a, b, t) => line(a, b, { class: `crease ${t}` });
const SHEET = [[0, 0], [1, 0], [1, 1], [0, 1]];
const MIDDLE = [0.5, 0.5];
/** Calling a corner needs room around the sheet; the others can fill the board. */
const ROOMY = { x: -28, y: -28, size: 156 };
const CLOSE_UP = { x: -7, y: -7, size: 114 };
const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

export function lessonPage({ dialog, solve, onward, buzz, signal, colour }) {
  let level = null;
  let state = null;
  let board = null;
  let spin = 0; // cancels an animation that is no longer wanted
  let view = ROOMY;

  const reduced = () => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  /** Run `draw(t)` with t going from 0 to 1. */
  function animate(draw, then) {
    const mine = ++spin;
    if (reduced()) { draw(1); then?.(); return; }
    let from = null;
    const tick = (now) => {
      if (mine !== spin || signal.aborted) return;
      from ??= now;
      const t = Math.min(1, (now - from) / 700);
      draw(t * t * (3 - 2 * t));
      if (t < 1) requestAnimationFrame(tick);
      else then?.();
    };
    requestAnimationFrame(tick);
  }

  /** Where on the paper a touch landed. */
  function where(e) {
    const r = board.getBoundingClientRect();
    const s = Math.min(r.width, r.height) || 1;
    const x = view.x + ((e.clientX - r.left - (r.width - s) / 2) / s) * view.size;
    const y = view.y + ((e.clientY - r.top - (r.height - s) / 2) / s) * view.size;
    return [x / 100, y / 100];
  }

  const shuffled = (n) => {
    const list = Array.from({ length: n }, (_, i) => i);
    for (let i = n - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [list[i], list[j]] = [list[j], list[i]];
    }
    return list;
  };

  /** A small 3D picture of the real fold, with what it did. */
  function proof(dirs, types) {
    const canvas = h('canvas', { class: 'proof-fold', role: 'img', 'aria-label': 'The point folded in 3D' });
    canvas.width = 720;
    canvas.height = 360;
    const words = h('p', { class: 'muted' }, 'Folding it…');
    const mine = ++spin;
    setTimeout(() => {
      if (mine !== spin || signal.aborted) return;
      const { mesh, X, miss } = foldPoint(dirs, types);
      const centre = [0, 1, 2].map((k) => {
        let lo = Infinity, hi = -Infinity;
        for (let i = k; i < X.length; i += 3) { lo = Math.min(lo, X[i]); hi = Math.max(hi, X[i]); }
        return (lo + hi) / 2;
      });
      render(canvas.getContext('2d'), 720, 360, { mesh, X, centre, camera: { ...CAMERA, zoom: 1.7 }, paper: colour(), creases: true, stress: null, load: null });
      words.textContent = miss < 10 ? 'Folded in 3D: it closes flat.' : `Folded in 3D: it jams, with creases ${miss.toFixed(0)}° short of closed.`;
    }, 30);
    return h('div', { class: 'proof' }, canvas, words);
  }

  /** The size of each corner, written in it. */
  function labelCorners(dirs) {
    const sorted = [...dirs].sort((a, b) => a - b);
    sectors(dirs).forEach((s, i) => {
      const a = ((sorted[i] + s / 2) * Math.PI) / 180;
      const text = node('text', { x: 50 + 21 * Math.cos(a), y: 50 + 21 * Math.sin(a) + 2, 'text-anchor': 'middle', 'font-size': 6, 'font-weight': 600, fill: '#4a453c' });
      text.textContent = `${Math.round(s)}°`;
      board.append(text);
    });
  }

  function fresh() {
    spin++;
    state = { turn: 0, hits: 0, done: false };
    if (level.kind === 'flip') Object.assign(state, { types: level.dirs.map(() => 'V'), found: [], tries: [], need: level.need, wrong: false, tapped: false });
    if (level.kind === 'will') state.order = shuffled(WILLS.length);
    if (level.kind === 'call') state.guess = null;
    if (level.kind === 'aim') Object.assign(state, { dir: null, shown: null });
    if (level.kind === 'will') state.said = null;
    paint();
  }

  function win() {
    state.done = true;
    buzz([12, 50, 24]);
    solve(level);
    paint();
  }

  // ---- call the corner ---------------------------------------------------------
  function paintCall(parts) {
    const r = CALLS[state.turn % CALLS.length];
    const stay = half(SHEET, r.a, r.b, -r.moving);
    const move = half(SHEET, r.a, r.b, r.moving);
    const flap = poly(move, { class: 'flap' });
    const spot = dot(r.corner, 3, 'mark');
    board.append(poly(stay, { class: 'paper' }), flap, crease(r.a, r.b, 'V'), spot);
    const off = state.guess && Math.hypot(state.guess[0] - r.lands[0], state.guess[1] - r.lands[1]);
    const good = state.guess && off <= CLOSE;
    /** The moving part part-way over: what a point on it looks like from above. */
    const over = (p, t) => {
      const m = reflect(p, r.a, r.b);
      const k = (1 - Math.cos(Math.PI * t)) / 2;
      return [p[0] + (m[0] - p[0]) * k, p[1] + (m[1] - p[1]) * k];
    };
    const pose = (t) => {
      flap.setAttribute('points', move.map((p) => at(over(p, t))).join(' '));
      dress(flap, t > 0.5 ? 'flap back' : 'flap');
      const s = over(r.corner, t);
      spot.setAttribute('cx', s[0] * 100);
      spot.setAttribute('cy', s[1] * 100);
    };
    if (state.guess) {
      board.append(dot(state.guess, 3.6, 'guess'));
      if (state.played) pose(1);
      const show = () => board.append(line(state.guess, r.lands, { class: 'gap' }), line(r.corner, r.lands, { class: 'mirror' }), dot(r.lands, 3, 'mark'));
      if (state.played) show();
      else animate(pose, () => { state.played = true; show(); });
    }
    parts.status = !state.guess ? `Tap the spot. ${state.hits} of ${level.need} called.`
      : good ? `${off < 0.025 ? 'Spot on.' : 'Close enough.'} ${state.hits} of ${level.need}.`
        : `Off by ${off.toFixed(2)} of a side. The dot crosses the crease at a right angle and goes as far again.`;
    parts.tone = state.guess ? (good ? 'good' : 'bad') : '';
    parts.tap = (p) => {
      if (state.guess || state.done) return;
      state.guess = p;
      state.played = false;
      if (Math.hypot(p[0] - r.lands[0], p[1] - r.lands[1]) <= CLOSE) state.hits++;
      buzz(8);
      paint();
      if (state.hits >= level.need) win();
    };
    if (state.guess && !state.done) parts.buttons.push(button(good ? 'Next' : 'Try another', 'primary', 'lesson-next', () => { state.turn++; state.guess = null; spin++; paint(); }));
  }

  // ---- which ones fold ---------------------------------------------------------
  function paintFlip(parts) {
    const { dirs } = level;
    const now = atMiddle(dirs, state.types);
    board.append(poly(SHEET, { class: 'paper' }));
    rays(dirs, state.types).forEach((c) => board.append(crease(c.a, c.b, c.t)));
    if (level.angles) labelCorners(dirs);
    board.append(dot(MIDDLE, 2.8, state.tapped ? (now.ok ? 'yes' : 'no') : 'ask'));
    const mostly = (letter) => state.found.some((key) => [...key].filter((t) => t === letter).length > key.length / 2);
    // Both ways round must be seen, or the rule could be "more valleys".
    const missing = level.both && state.found.length >= state.need ? (!mostly('M') ? 'mountains' : !mostly('V') ? 'valleys' : null) : null;
    const asking = state.found.length >= state.need && !missing && !state.done;
    parts.status = state.done ? level.done
      : asking ? level.ask
        : !state.tapped ? (state.wrong ? 'Not that. Find one more mix that folds and look again.' : 'All valleys will not fold. Tap a crease.')
          : missing ? `Now find one that folds with more ${missing} than ${missing === 'mountains' ? 'valleys' : 'mountains'}.`
            : `${now.ok ? 'Folds flat' : 'Jams'}: ${count(now.M, 'mountain')}, ${count(now.V, 'valley')}. ${state.found.length} of ${state.need} found.`;
    if (missing && state.tapped) parts.status = `${now.ok ? 'Folds flat' : 'Jams'}: ${count(now.M, 'mountain')}, ${count(now.V, 'valley')}. Still needed: one that folds with more ${missing}.`;
    parts.tone = state.done || (state.tapped && now.ok) ? 'good' : state.tapped && !asking ? 'bad' : '';
    parts.tap = (p) => {
      if (asking || state.done) return;
      const dir = (Math.atan2(p[1] - 0.5, p[0] - 0.5) * 180) / Math.PI;
      const i = dirs.map((d, n) => [Math.abs(((dir - d + 540) % 360) - 180), n]).sort((a, b) => a[0] - b[0])[0][1];
      state.types[i] = state.types[i] === 'M' ? 'V' : 'M';
      const v = atMiddle(dirs, state.types);
      const key = state.types.join('');
      state.tapped = true;
      state.tries = [{ key, ...v }, ...state.tries.filter((t) => t.key !== key)].slice(0, 6);
      if (v.ok && !state.found.includes(key)) state.found.push(key);
      buzz(v.ok ? 14 : 6);
      paint();
    };
    const list = state.tries.length ? h('ul', { class: 'tally' }, ...state.tries.map((t) => h('li', { class: t.ok ? 'yes' : 'no' }, h('b', {}, `${t.M}M ${t.V}V`), t.ok ? ' folds' : ' jams'))) : null;
    parts.extra = [state.tapped && !state.done && proof(dirs, [...state.types]), list].filter(Boolean);
    if (asking) {
      parts.buttons.push(...level.quiz.map((q) => button(q.label, 'tonal', `quiz-${q.id}`, () => {
        if (q.right) return win();
        state.wrong = true;
        state.need++;
        state.tapped = false;
        buzz(30);
        paint();
      })));
    }
  }

  // ---- aim the last crease -----------------------------------------------------
  function paintAim(parts) {
    const r = AIMS[state.turn];
    const dir = state.dir;
    const all = dir === null ? r.dirs : [...r.dirs, dir];
    const sums = dir === null ? null : alternate(all);
    const reveal = r.shows ? dir !== null : state.shown !== null;
    const miss = sums && Math.abs(sums[0] - 180);
    const good = dir !== null && miss < 0.5 && (r.shows || state.shown !== null);
    board.append(poly(SHEET, { class: 'paper' }));
    if (dir !== null) {
      // Every other corner gets the same colour, so each sum can be seen.
      const sorted = [...all].sort((a, b) => a - b);
      sectors(all).forEach((s, i) => {
        const points = [MIDDLE];
        for (let k = 0; k <= 12; k++) {
          const a = ((sorted[i] + (s * k) / 12) * Math.PI) / 180;
          points.push([0.5 + 0.2 * Math.cos(a), 0.5 + 0.2 * Math.sin(a)]);
        }
        board.append(poly(points, { class: i % 2 ? 'corner two' : 'corner one' }));
      });
    }
    const types = good ? assign(all) : null;
    r.dirs.forEach((d, i) => board.append(crease(MIDDLE, edgePoint(d), types?.[i] ?? 'G')));
    if (dir !== null) board.append(crease(MIDDLE, edgePoint(dir), types?.[3] ?? 'aim'), dot(edgePoint(dir), 3, 'guess'));
    board.append(dot(MIDDLE, 2.4, good ? 'yes' : reveal ? 'no' : 'ask'));
    const words = sums && `Coloured corners: ${sums[0].toFixed(0)}° and ${sums[1].toFixed(0)}°.`;
    parts.status = good ? `Folds flat. ${words}`
      : dir === null ? (r.shows ? 'Drag around the middle until both colours add up to the same.' : 'No numbers this time. Aim it, then press Fold it.')
        : reveal ? `${words}${r.shows ? '' : ` Off by ${miss.toFixed(0)}°. Aim again.`}` : 'Happy with it?';
    parts.tone = good ? 'good' : reveal && !r.shows ? 'bad' : '';
    if (good || (reveal && !r.shows && !state.dragging)) parts.extra = [proof(all, types ?? all.map((_, i) => (i ? 'V' : 'M')))];
    /** Snap onto the exact answer when close enough. */
    const settle = (slack) => {
      if (Math.abs(alternate([...r.dirs, state.dir])[0] - 180) > slack) return false;
      state.dir = r.answer;
      return true;
    };
    const solved = () => {
      state.hits++;
      buzz(14);
      if (state.hits >= AIMS.length) return win();
      paint();
    };
    const aim = (p) => {
      if (state.done || state.locked) return;
      const d = ((Math.atan2(p[1] - 0.5, p[0] - 0.5) * 180) / Math.PI + 360) % 360;
      if (r.dirs.some((o) => Math.abs(((d - o + 540) % 360) - 180) < 6)) return;
      state.dir = d;
      state.shown = null;
      paint();
    };
    parts.tap = (p) => { state.dragging = true; aim(p); };
    parts.move = (p) => state.dragging && aim(p);
    parts.up = () => {
      state.dragging = false;
      if (r.shows && state.dir !== null && !state.locked && !state.done && settle(4)) {
        state.locked = true;
        solved();
      }
    };
    if (!r.shows && dir !== null && !state.locked) {
      parts.buttons.push(button('Fold it', 'primary', 'lesson-fold', () => {
        state.shown = true;
        if (settle(5)) { state.locked = true; return solved(); }
        buzz(30);
        paint();
      }));
    }
    if (state.locked && !state.done) parts.buttons.push(button('Next', 'primary', 'lesson-next', () => { state.turn++; state.dir = null; state.shown = null; state.locked = false; paint(); }));
  }

  // ---- will it fold ------------------------------------------------------------
  function paintWill(parts) {
    const r = WILLS[state.order[state.turn % WILLS.length]];
    const truth = atMiddle(r.dirs, r.types);
    board.append(poly(SHEET, { class: 'paper' }));
    rays(r.dirs, r.types).forEach((c) => board.append(crease(c.a, c.b, c.t)));
    labelCorners(r.dirs);
    board.append(dot(MIDDLE, 2.8, state.said === null ? 'ask' : truth.ok ? 'yes' : 'no'));
    const right = state.said === truth.ok;
    if (state.said !== null) parts.extra = [proof(r.dirs, r.types)];
    parts.status = state.said === null ? `Will it fold flat? ${state.hits} of ${level.need} in a row.`
      : `${right ? 'Right.' : 'Not this time.'} ${truth.ok ? 'It folds flat: all three rules hold.' : truth.why}`;
    parts.tone = state.said === null ? '' : right ? 'good' : 'bad';
    const say = (answer, label, id) => button(label, 'tonal', id, () => {
      state.said = answer;
      state.hits = answer === truth.ok ? state.hits + 1 : 0;
      buzz(answer === truth.ok ? 14 : 30);
      if (state.hits >= level.need) return win();
      paint();
    });
    if (state.said === null) parts.buttons.push(say(true, 'Folds', 'say-yes'), say(false, 'Jams', 'say-no'));
    else if (!state.done) parts.buttons.push(button('Next', 'primary', 'lesson-next', () => { state.turn++; state.said = null; paint(); }));
  }

  const button = (label, cls, id, onclick) => h('button', { type: 'button', class: cls, id, onclick }, label);
  const PAINT = { call: paintCall, flip: paintFlip, aim: paintAim, will: paintWill };
  let handlers = {};

  /** One square of paper that stays put; only what is drawn on it changes. */
  function newBoard() {
    view = level.kind === 'call' ? ROOMY : CLOSE_UP;
    const svg = node('svg', { viewBox: `${view.x} ${view.y} ${view.size} ${view.size}`, class: 'board', role: 'img', 'aria-label': 'The paper' });
    svg.addEventListener('pointerdown', (e) => {
      try { svg.setPointerCapture?.(e.pointerId); } catch { /* a synthetic pointer */ }
      handlers.tap?.(where(e));
    });
    svg.addEventListener('pointermove', (e) => handlers.move?.(where(e)));
    svg.addEventListener('pointerup', () => handlers.up?.());
    return svg;
  }

  function paint() {
    board.replaceChildren();
    const parts = { buttons: [], status: '', tone: '' };
    PAINT[level.kind](parts);
    handlers = parts;
    const rest = [
      h('p', { class: `guess-say ${parts.tone}`, id: 'lesson-status', role: 'status' }, parts.status),
      ...(parts.extra ?? []),
      state.done && h('p', { class: 'lesson' }, h('strong', {}, 'Solved. '), level.lesson),
      state.done && level.real && h('p', { class: 'real' }, h('strong', {}, 'Try it with real paper: '), level.real),
      h('div', { class: 'row' },
        ...parts.buttons,
        state.done && button('Next puzzle', 'primary', 'lesson-onward', () => { dialog.close(); onward(level); }),
        state.done && button('Play again', 'quiet', 'lesson-again', fresh)),
    ].filter(Boolean);
    dialog.querySelector('.after').replaceChildren(...rest);
  }

  return {
    show(next) {
      level = next;
      board = newBoard();
      dialog.replaceChildren(
        h('header', {}, h('h2', {}, level.title), h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Close', onclick: () => { spin++; dialog.close(); } }, icon('close'))),
        h('p', { class: 'muted why' }, level.why),
        h('p', { class: 'goal' }, level.goal),
        board,
        h('div', { class: 'after' }));
      dialog.showModal();
      fresh();
    },
  };
}
