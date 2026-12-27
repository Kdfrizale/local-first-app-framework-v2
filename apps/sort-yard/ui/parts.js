// Pieces the screens share: containers, the balance, the "what you know" map,
// the moving-parts animation and the replay bars.
import { h } from '../lib/ui.js';
import { knownLighter } from '../core/knowledge.js';
import { nameOf } from '../core/jobs.js';

export { h };

const NS = 'http://www.w3.org/2000/svg';
export function s(tag, attrs = {}, ...children) {
  const node = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else if (v != null && v !== false) node.setAttribute(k, v);
  }
  node.append(...children.filter((c) => c != null && c !== false));
  return node;
}

const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// One container. `label` is the weight or code if it can be read.
export function box(id, { label = '?', tag = 'button', cls = '', onclick, aria, mark, drop } = {}) {
  return h(tag, {
    class: `box c${id % 12} ${cls}`, 'data-key': `box-${id}`, type: tag === 'button' ? 'button' : null, 'data-drop': drop,
    'aria-label': aria ?? `Container ${nameOf(id)}, ${label === '?' ? 'weight unknown' : label}`, onclick,
  }, h('b', {}, nameOf(id)), h('span', {}, label), mark ? h('i', {}, mark) : null);
}

// Redraw, then slide every container from where it was to where it is now.
export function moving(root, draw) {
  const before = new Map();
  for (const el of root.querySelectorAll('[data-key]')) before.set(el.dataset.key, el.getBoundingClientRect());
  draw();
  if (still()) return;
  for (const el of root.querySelectorAll('[data-key]')) {
    const from = before.get(el.dataset.key);
    if (!from) continue;
    const to = el.getBoundingClientRect();
    const dx = from.left - to.left;
    const dy = from.top - to.top;
    if (Math.abs(dx) + Math.abs(dy) < 2) continue;
    el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], { duration: 340, easing: 'cubic-bezier(.3,.8,.3,1)' });
  }
}

// Lets the player carry a container onto anything marked data-drop. A tap still taps.
export function draggable(el, onDrop) {
  let from = null;
  let moved = false;
  let over = null;
  el.classList.add('drag');
  const under = (e) => document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-drop]') ?? null;
  const light = (next) => {
    over?.classList.remove('over');
    over = next;
    over?.classList.add('over');
  };
  const end = () => {
    from = null;
    light(null);
    el.classList.remove('dragging');
    el.style.removeProperty('transform');
  };
  el.addEventListener('pointerdown', (e) => {
    if (e.button) return;
    from = { x: e.clientX, y: e.clientY };
    moved = false;
    // Hold on to the pointer at once, or a quick flick leaves the container behind.
    try {
      el.setPointerCapture?.(e.pointerId);
    } catch { /* a pointer that is already gone */ }
  });
  el.addEventListener('pointermove', (e) => {
    if (!from) return;
    const dx = e.clientX - from.x;
    const dy = e.clientY - from.y;
    if (!moved && Math.hypot(dx, dy) < 10) return;
    if (!moved) {
      moved = true;
      el.classList.add('dragging');
    }
    el.style.setProperty('transform', `translate(${dx}px, ${dy}px)`);
    light(under(e));
  });
  el.addEventListener('pointerup', (e) => {
    if (!from) return;
    const target = moved ? under(e) : null;
    end();
    if (target && target !== el) onDrop(target.dataset.drop);
  });
  el.addEventListener('pointercancel', end);
  // A carry is not also a tap.
  el.addEventListener('click', (e) => {
    if (!moved) return;
    moved = false;
    e.stopImmediatePropagation();
    e.preventDefault();
  }, true);
  return el;
}

// The one big moment: the row hops, one container after another.
export function celebrate(root) {
  if (still()) return;
  [...root.querySelectorAll('.box')].forEach((el, i) => {
    el.animate([{ transform: 'none' }, { transform: 'translateY(-16px)' }, { transform: 'none' }], { duration: 360, delay: 40 * i, easing: 'ease-out' });
  });
}

// A ship carrying the finished row leaves across the yard.
export function sail(root) {
  if (still() || !root.querySelector('.box')) return;
  const cargo = h('div', { class: 'cargo-row' }, ...[...root.querySelectorAll('.box')].slice(0, 12).map((el) => h('i', { class: [...el.classList].find((c) => /^c\d+$/.test(c)) ?? 'c6' })));
  const ship = h('div', { class: 'sailing', 'aria-hidden': 'true' }, cargo, h('div', { class: 'hull' }));
  root.append(ship);
  const trip = ship.animate([{ transform: 'translateX(-105%)' }, { transform: 'translateX(0)', offset: 0.35 }, { transform: 'translateX(0)', offset: 0.6 }, { transform: 'translateX(120%)' }],
    { duration: 2200, delay: 350, easing: 'ease-in-out', fill: 'both' });
  trip.onfinish = () => ship.remove();
}

export function buzz(ms = 8) {
  try {
    navigator.vibrate?.(ms);
  } catch { /* not allowed here */ }
}

// A two-pan balance showing one weighing. Call show(left, right, heavier).
export function balance() {
  const beam = s('line', { class: 'beam', x1: 50, y1: 24, x2: 190, y2: 24 });
  const pan = (x) => {
    const load = s('g', {});
    const group = s('g', { class: 'pan' },
      s('path', { class: 'rope', d: `M${x} 24 L${x - 22} 62 M${x} 24 L${x + 22} 62` }),
      s('path', { class: 'dish', d: `M${x - 28} 62 H${x + 28}` }), load);
    return { group, load, x };
  };
  const left = pan(50);
  const right = pan(190);
  const node = s('svg', { class: 'balance', viewBox: '0 0 240 78', role: 'img', 'aria-label': 'Balance, empty' },
    s('path', { class: 'post', d: 'M120 24 V72 M98 74 H142' }), beam, left.group, right.group, s('circle', { class: 'pivot', cx: 120, cy: 24, r: 4 }));
  const load = (p, id) => {
    p.load.replaceChildren();
    if (id == null) return;
    p.load.append(
      s('rect', { class: `cargo c${id % 12}`, x: p.x - 18, y: 42, width: 36, height: 19, rx: 2 }),
      s('text', { x: p.x, y: 56, class: 'cargo-name' }, nameOf(id)),
    );
  };
  const tilt = (deg) => {
    const dy = Math.sin((deg * Math.PI) / 180) * 70;
    beam.style.setProperty('transform', `rotate(${deg}deg)`);
    left.group.style.setProperty('transform', `translateY(${-dy}px)`);
    right.group.style.setProperty('transform', `translateY(${dy}px)`);
  };
  return {
    node,
    show(a, b, heavier) {
      load(left, a);
      load(right, b);
      tilt(heavier == null ? 0 : heavier === a ? -8 : 8);
      node.setAttribute('aria-label', heavier == null ? 'Balance' : `Balance: ${nameOf(heavier)} is heavier`);
    },
  };
}

// A picture of everything the weighings prove: heavier sits higher, and a line
// joins two containers only when nothing is known to sit between them.
export function knowledgeMap(scale, ids) {
  const { below } = scale;
  const list = ids ?? below.map((_, i) => i);
  const level = new Map();
  const depth = (i) => {
    if (level.has(i)) return level.get(i);
    let d = 0;
    for (const j of list) if (knownLighter(below, j, i)) d = Math.max(d, depth(j) + 1);
    level.set(i, d);
    return d;
  };
  list.forEach(depth);
  const covers = [];
  for (const low of list) {
    for (const high of list) {
      if (knownLighter(below, low, high) && !list.some((m) => knownLighter(below, low, m) && knownLighter(below, m, high))) covers.push([low, high]);
    }
  }
  const top = Math.max(0, ...level.values());
  const rows = Array.from({ length: top + 1 }, () => []);
  for (const i of list) rows[level.get(i)].push(i);
  const W = 240;
  const gap = Math.min(34, 190 / Math.max(1, top));
  const H = 30 + top * gap;
  const at = new Map();
  rows.forEach((row, d) => {
    // Sit each container near the ones below it, to keep lines from crossing.
    const lean = (i) => {
      const under = covers.filter((c) => c[1] === i).map((c) => at.get(c[0])?.[0]).filter((x) => x != null);
      return under.length ? under.reduce((a, b) => a + b, 0) / under.length : (list.indexOf(i) + 0.5) * (W / list.length);
    };
    row.sort((a, b) => lean(a) - lean(b));
    row.forEach((i, k) => at.set(i, [((k + 1) * W) / (row.length + 1), H - 15 - d * gap]));
  });
  const wide = Math.min(22, W / Math.max(...rows.map((r) => r.length), 1) - 5);
  return s('svg', { class: 'map', viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': covers.length ? `Known: ${covers.map(([a, b]) => `${nameOf(a)} under ${nameOf(b)}`).join(', ')}` : 'Nothing weighed yet' },
    ...covers.map(([a, b]) => s('line', { x1: at.get(a)[0], y1: at.get(a)[1], x2: at.get(b)[0], y2: at.get(b)[1] })),
    ...list.map((i) => s('g', {},
      s('rect', { class: `c${i % 12}`, x: at.get(i)[0] - wide / 2, y: at.get(i)[1] - 9, width: wide, height: 18, rx: 4 }),
      s('text', { x: at.get(i)[0], y: at.get(i)[1] + 4 }, nameOf(i)))));
}

// ---------- replaying a crane's steps as bars ----------

export function colors() {
  const css = getComputedStyle(document.documentElement);
  const get = (name) => css.getPropertyValue(name).trim();
  return { bar: get('--bar'), done: get('--good'), hot: get('--hot'), put: get('--primary'), ink: get('--ink'), line: get('--line') };
}

export function drawBars(canvas, values, max, hot = [], put = -1, finished = false, c = colors()) {
  const ratio = Math.min(2, window.devicePixelRatio || 1);
  const w = canvas.clientWidth || 300;
  const hgt = canvas.clientHeight || 60;
  if (canvas.width !== Math.round(w * ratio)) {
    canvas.width = Math.round(w * ratio);
    canvas.height = Math.round(hgt * ratio);
  }
  const g = canvas.getContext('2d');
  g.setTransform(ratio, 0, 0, ratio, 0, 0);
  g.clearRect(0, 0, w, hgt);
  const n = values.length;
  const step = w / n;
  const thick = Math.max(1, step - (step > 4 ? 1.5 : 0.3));
  for (let i = 0; i < n; i++) {
    const tall = Math.max(2, (values[i] / max) * (hgt - 2));
    g.fillStyle = finished ? c.done : hot.includes(i) ? c.hot : i === put ? c.put : c.bar;
    g.fillRect(i * step, hgt - tall, thick, tall);
  }
}

// Steps through a recorded run. `price` turns each step into crane time.
export function player(start, yard, price = { weigh: 1, move: 1 }) {
  const values = start.slice();
  const p = {
    values, at: 0, time: 0, weighings: 0, moves: 0, hot: [], put: -1,
    total: yard.compares * price.weigh + yard.writes * price.move + yard.reads * price.weigh,
    get finished() {
      return p.at >= yard.ops.length && p.time >= p.total - 1e-9;
    },
    // Run steps until the clock reaches `time`.
    to(time) {
      while (p.at < yard.ops.length) {
        const op = yard.ops[p.at];
        const cost = op[0] === 'c' ? price.weigh : price.move;
        if (p.time + cost > time) break;
        p.at++;
        p.time += cost;
        if (op[0] === 'c') {
          p.weighings++;
          p.hot = [op[1], op[2]];
          p.put = -1;
        } else {
          p.moves++;
          values[op[1]] = op[2];
          p.put = op[1];
          p.hot = [];
        }
      }
      // Steps with no picture (lifting aside, reading labels) still take time.
      if (p.at >= yard.ops.length && time >= p.total) {
        p.time = p.total;
        p.moves = yard.writes;
        p.weighings = yard.compares + yard.reads;
      }
    },
  };
  return p;
}

export const num = (x) => Math.round(x).toLocaleString('en-US');
