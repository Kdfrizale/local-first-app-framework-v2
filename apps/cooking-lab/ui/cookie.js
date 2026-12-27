// Cookies: a course of orders to match, which unlocks one control at a time, and
// a free bench with all of them. In both, the cookie stays on screen.

import { h, svg, units, duration, percent, slider, chips, card, lineChart, crossSection, runningPeaks, timeline, changeBox, toast, fill } from './kit.js';
import { bake, pathAt, ovenAt, CLASSIC } from '../models/cookie.js';
import { crustColor, mix } from '../models/cook.js';
import { LEVELS, GOALS, NOT_MODELLED, judge, solved, starsFor } from '../data/cookie-course.js';
import { story, clock, reasons, movedBy } from '../models/cookie-why.js';

const copy = (x) => JSON.parse(JSON.stringify(x));
const make = (change = {}) => ({ ...copy(CLASSIC), ...change });

const describeChange = (c) => `at ${duration(c.at * 60)} ${c.key === 'oven' ? `oven to ${units.dial(c.value)}` : c.value ? 'fan on' : 'fan off'}`;

/** What the recipe changes compared with the classic one. */
export function describeCookie(r) {
  const parts = [`${r.ball} g ball`, r.start < 0 ? 'frozen' : r.start < 10 ? 'chilled' : 'room temperature', `${units.dial(r.oven)} for ${duration(r.minutes * 60)}`];
  for (const k of ['flour', 'butter', 'brown', 'white', 'egg', 'soda']) if (r[k] !== CLASSIC[k]) parts.push(`${r[k]} g ${k === 'brown' ? 'brown sugar' : k === 'white' ? 'white sugar' : k}`);
  if (r.butterState === 'melted') parts.push('melted butter');
  if (r.convection) parts.push('convection');
  for (const c of r.changes ?? []) parts.push(describeChange(c));
  return parts.join(', ');
}

// Dials written in the course text are in Fahrenheit.
const dials = (text) => (units.metric ? text.replace(/(\d+) °F/g, (_, f) => (f === '25' ? '15 °C' : units.dial(Number(f)))) : text);

const SIDE = 300 / 0.125; // 12.5 cm across the side view
const BASE = 62;

/** The outline of a cookie this wide and tall, seen from the side. */
function dome(radius, height) {
  const w = radius * 2 * SIDE;
  const hgt = Math.max(height * SIDE * 1.25, 4);
  const x = 160 - w / 2;
  const shoulder = Math.min(w * 0.16, hgt * 1.6);
  const d = `M${x} ${BASE} C${x} ${BASE - hgt} ${x + shoulder} ${BASE - hgt} ${x + shoulder * 1.4} ${BASE - hgt} L${x + w - shoulder * 1.4} ${BASE - hgt} C${x + w - shoulder} ${BASE - hgt} ${x + w} ${BASE - hgt} ${x + w} ${BASE} Z`;
  return { d, x, w };
}

/** Side view: a dome as wide and tall as the cookie, colored by how done it is. */
function side(c, frame, ghost) {
  const snap = c.result.snaps[frame];
  const p = pathAt(c, snap.t);
  const { d, x, w } = dome(p.radius, p.height);
  const base = BASE;
  const peakCentre = p.peak[c.result.mesh.centre];
  const wall = Math.max(...p.peak);
  const inside = peakCentre < 62 ? '#e9cf98' : mix('#e2b873', '#c99655', (peakCentre - 70) / 30);
  const top = crustColor(Math.max((c.material.lightness - snap.brown.top) / 70, 0.1));
  const rim = crustColor(Math.max((c.material.lightness - snap.brown.side) / 70, 0.1));
  const bottom = crustColor(Math.max((c.material.lightness - snap.brown.bottom) / 70, 0.1));
  return svg('svg', { viewBox: '0 0 320 70', class: 'section', role: 'img', 'aria-label': `Side view, ${units.length(p.radius * 2)} across, ${units.length(p.height)} thick` },
    svg('line', { x1: 0, x2: 320, y1: base + 4, y2: base + 4, class: 'tray' }),
    svg('path', { d, fill: inside, stroke: top, 'stroke-width': wall > 100 ? 5 : 2 }),
    ...[x, x + w].map((cx) => svg('circle', { cx, cy: base - 2, r: 4, fill: rim })),
    svg('line', { x1: x + 3, x2: x + w - 3, y1: base, y2: base, stroke: bottom, 'stroke-width': 4 }),
    ghost ? svg('path', { d: dome(ghost.diameter / 2, ghost.height).d, class: 'ghost-ring' }) : null);
}

/** Top view: the circle, ringed with browning. A dashed ring shows another cookie's size. */
export function topView(c, ghost) {
  const scale = 140 / 0.125;
  const r = (c.diameter / 2) * scale;
  const chipsOn = [[-0.45, -0.3], [0.2, -0.55], [0.5, 0.1], [-0.15, 0.15], [-0.55, 0.35], [0.15, 0.55]];
  const centre = c.peakCentre < 62 ? '#ecd6a3' : crustColor(Math.max(c.topColor, 0.08));
  return svg('svg', { viewBox: '0 0 150 150', class: 'section round', role: 'img', 'aria-label': `Top view, ${units.length(c.diameter)} across, ${c.colorWords}` },
    svg('circle', { cx: 75, cy: 75, r, fill: crustColor(Math.max(c.edgeColor, 0.1)) }),
    svg('circle', { cx: 75, cy: 75, r: r * 0.72, fill: centre }),
    ...chipsOn.map(([x, y]) => svg('circle', { cx: 75 + x * r, cy: 75 + y * r, r: r * 0.09, fill: '#3b2013' })),
    ghost ? svg('circle', { cx: 75, cy: 75, r: (ghost.diameter / 2) * scale, class: 'ghost-ring' }) : null);
}

/** How far an order's measure is out, in words that say what to change. */
function miss(v) {
  if (v.ok) return '✓';
  const amount = v.unit === 'length' ? units.length(Math.abs(v.off)) : v.unit === 'percent' ? `${Math.max(Math.round(Math.abs(v.off) * 100), 1)}%` : '';
  return `${amount} ${v.word}`.trim();
}

/** The numbers for one cookie, against another cookie or against an order. */
function measures(c, from, verdicts) {
  const length = (key) => {
    const d = from ? c[key] - from[key] : 0;
    return Math.abs(d) < 0.0006 ? '' : `${d > 0 ? '▲' : '▼'} ${units.length(Math.abs(d))}`;
  };
  const shade = from ? c.color - from.color : 0;
  const water = from ? Math.round(c.water * 100) - Math.round(from.water * 100) : 0;
  const rows = [
    ['width', 'Wide', units.length(c.diameter), length('diameter')],
    ['thick', 'Thick', units.length(c.height), length('height')],
    ['color', 'Color', c.color < 0.06 ? 'Pale' : c.colorWords, Math.abs(shade) < 0.03 ? '' : shade > 0 ? 'darker' : 'paler'],
    ['water', 'Water left', percent(c.water), water ? `${water > 0 ? '▲' : '▼'} ${Math.abs(water)}%` : ''],
    ['middle', 'Middle', c.middle, ''],
  ];
  return h('dl', { class: 'measures' }, ...rows.map(([key, name, value, change]) => {
    const v = verdicts?.find((x) => x.key === key);
    return h('div', { class: v ? (v.ok ? 'asked met' : 'asked') : '' },
      h('dt', {}, name), h('dd', {}, value), h('dd', { class: v ? 'change verdict' : 'change' }, v ? miss(v) : verdicts ? '' : change),
      // For an asked color, yours and the order's side by side.
      v && key === 'color' && from ? h('dd', { class: 'swatches' }, svg('svg', { viewBox: '0 0 40 14', role: 'img', 'aria-label': 'Your color, then the order’s' }, svg('rect', { x: 0, y: 0, width: 19, height: 14, rx: 3, fill: crustColor(Math.max(c.topColor, 0.08)) }), svg('rect', { x: 21, y: 0, width: 19, height: 14, rx: 3, fill: crustColor(Math.max(from.topColor, 0.08)), class: 'target' }))) : null);
  }));
}

/** Half a top view: your cookie on the left, the order's on the right. */
function half(look, side_) {
  const scale = 140 / 0.11;
  const r = look.radius * scale;
  const sweep = side_ < 0 ? 0 : 1;
  const disc = (size, fill) => svg('path', { d: `M75 ${75 - size} A${size} ${size} 0 0 ${sweep} 75 ${75 + size} Z`, fill });
  const chipsOn = [[0.45, -0.45], [0.62, 0.15], [0.25, 0.5], [0.2, -0.05]];
  return svg('g', {},
    disc(r, look.rim),
    disc(r * 0.72, look.centre),
    ...chipsOn.map(([x, y]) => svg('circle', { cx: 75 + side_ * x * r, cy: 75 + y * r, r: r * 0.085, fill: '#3b2013' })));
}

/** How a cookie looks at one moment of its bake (the last frame when not given). */
function lookAt(c, frame) {
  const last = c.result.snaps.length - 1;
  if (frame == null || frame >= last) return { radius: c.diameter / 2, rim: crustColor(Math.max(c.edgeColor, 0.1)), centre: c.peakCentre < 62 ? '#ecd6a3' : crustColor(Math.max(c.topColor, 0.08)) };
  const snap = c.result.snaps[frame];
  const p = pathAt(c, snap.t);
  const tone = (L) => crustColor(Math.max((c.material.lightness - L) / 70, 0.1));
  return { radius: p.radius, rim: tone(snap.brown.side), centre: p.peak[c.result.mesh.centre] < 62 ? '#ecd6a3' : crustColor(Math.max((c.material.lightness - snap.brown.top) / 70, 0.08)) };
}

function splitView(c, order, frame) {
  const scale = 140 / 0.11;
  const gap = c.diameter - order.diameter;
  return svg('svg', { viewBox: '0 0 150 150', class: 'section split-view', role: 'img', 'aria-label': `Your cookie, left, ${units.length(c.diameter)}; the order, right, ${units.length(order.diameter)}${Math.abs(gap) < 0.0007 ? '' : gap > 0 ? '; yours is wider' : '; yours is narrower'}` },
    half(lookAt(c, frame), -1),
    half(lookAt(order), 1),
    svg('path', { d: `M75 ${75 - lookAt(order).radius * scale} A${lookAt(order).radius * scale} ${lookAt(order).radius * scale} 0 0 0 75 ${75 + lookAt(order).radius * scale}`, class: 'ghost-ring' }),
    svg('line', { x1: 75, x2: 75, y1: 4, y2: 146, class: 'divide' }),
    svg('text', { x: 4, y: 12, class: 'axis' }, 'Yours'),
    svg('text', { x: 146, y: 12, class: 'axis', 'text-anchor': 'end' }, 'Order'));
}

/** The two right-hand edges, with the gap between them drawn eight times as big. */
function edgeGap(c, order) {
  const gap = (c.diameter - order.diameter) / 2;
  const shift = Math.max(Math.min(gap * 8 * 2400, 120), -120);
  return svg('svg', { viewBox: '0 0 320 36', class: 'section', role: 'img', 'aria-label': 'Edge gap, magnified eight times' },
    svg('line', { x1: 160, x2: 160, y1: 2, y2: 18, class: 'order-edge' }),
    svg('line', { x1: 160 + shift, x2: 160 + shift, y1: 2, y2: 18, class: 'your-edge' }),
    Math.abs(shift) > 4 ? svg('line', { x1: 160, x2: 160 + shift, y1: 10, y2: 10, class: 'your-edge thin' }) : null,
    svg('text', { x: 160, y: 31, class: 'axis big', 'text-anchor': 'middle' }, `Edges, gap ×8`));
}

/** How wide each cookie was at every moment: a steep line is fast spreading, a flat one a crawl. */
function strip(c, order) {
  const a = story(c);
  const b = story(order);
  const span = Math.max(a.end, b.end);
  const width = (p) => p.radius * 2;
  const lo = Math.min(width(c.path[0]), width(order.path[0]));
  const hi = Math.max(c.diameter, order.diameter);
  const x = (t) => 6 + (308 * t) / span;
  const y = (d) => 62 - (50 * (d - lo)) / Math.max(hi - lo, 0.001);
  const line = (bake_, end, cls) => svg('polyline', { class: cls, points: bake_.path.filter((p) => p.t <= end).map((p) => `${x(p.t).toFixed(1)},${y(width(p)).toFixed(1)}`).join(' ') });
  const brown = (s, top, cls) => (s.brown == null ? null : svg('rect', { x: x(s.brown), y: top, width: x(s.end) - x(s.brown), height: 4, class: cls }));
  return h('div', { class: 'why-strip' },
    svg('svg', { viewBox: '0 0 320 90', class: 'section', role: 'img', 'aria-label': `Width over time. Yours stopped growing at ${clock(a.stop)} and ${a.brown == null ? 'did not brown' : `browned from ${clock(a.brown)}`}. The order’s stopped at ${clock(b.stop)} and ${b.brown == null ? 'did not brown' : `browned from ${clock(b.brown)}`}.` },
      svg('text', { x: 6, y: 9, class: 'axis' }, 'Width over time'),
      line(order, b.end, 'width-order'),
      line(c, a.end, 'width-yours'),
      brown(a, 67, 'browning'),
      brown(b, 73, 'browning faint'),
      svg('text', { x: 314, y: 88, class: 'axis', 'text-anchor': 'end' }, clock(span))),
    h('p', { class: 'muted' }, `Yours baked ${clock(a.end)}, the order’s ${clock(b.end)}.`),
    h('p', { class: 'legend' }, h('span', { class: 'k yours' }, 'yours'), h('span', { class: 'k theirs' }, 'order'), h('span', { class: 'k browning' }, 'browning (below)')));
}

/** The cookie that stays on screen. */
function makeStage() {
  const node = h('section', { class: 'stage card', 'aria-label': 'Your cookie', 'aria-live': 'polite' });
  return {
    node,
    show(c, { from, verdicts, caption, extra, won, order } = {}) {
      this.stop();
      node.classList.remove('baking');
      node.classList.toggle('won', !!won);
      node.classList.toggle('ordering', !!order);
      const last = c.result.snaps.length - 1;
      fill(node,
        order
          ? h('div', { class: 'stage-pics' }, splitView(c, order), h('div', {}, side(c, last, order), verdicts?.some((v) => v.key === 'width') ? edgeGap(c, order) : null))
          : h('div', { class: 'stage-pics' }, topView(c, from), side(c, last, from)),
        measures(c, order ?? from, verdicts),
        caption ? h('p', { class: 'muted' }, caption) : null,
        extra ?? null);
    },
    /** Play the bake back in about two seconds, then call `then`. Tap to skip. */
    replay(c, order, then) {
      this.stop();
      node.classList.remove('baking', 'won');
      const snaps = c.result.snaps;
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) return then();
      const picture = h('div', { class: 'stage-pics' });
      const label = h('p', { class: 'clock' });
      fill(node, picture, label);
      let k = 0;
      const steps = 36;
      const finish = () => {
        this.stop();
        then();
      };
      const tick = () => {
        const frame = Math.round((k / steps) * (snaps.length - 1));
        picture.replaceChildren(splitView(c, order, frame), side(c, frame, order));
        label.textContent = `${snaps[frame].t > c.recipe.minutes * 60 ? 'On the sheet' : 'In the oven'} ${clock(snaps[frame].t)} · tap to skip`;
        if (k++ >= steps) return finish();
        this.timer = setTimeout(tick, 60);
      };
      node.onclick = finish;
      tick();
    },
    stop() {
      clearTimeout(this.timer);
      node.onclick = null;
    },
    wait() {
      node.classList.add('baking');
    },
  };
}

/** Send a few words about a cookie to whoever the player likes. */
async function share(text, spot) {
  try {
    if (navigator.share) return await navigator.share({ text });
    await navigator.clipboard.writeText(text);
    toast('Copied, ready to paste');
  } catch (error) {
    if (error?.name === 'AbortError') return;
    // Some viewers block both: show the words to copy by hand.
    spot.append(h('textarea', { readonly: true, rows: 3, 'aria-label': 'Words to copy' }, text));
  }
}

/** What the shelf needs to draw a finished cookie again. */
const snapshot = (c) => ({ diameter: c.diameter, peakCentre: c.peakCentre, topColor: c.topColor, edgeColor: c.edgeColor, colorWords: c.colorWords });

const CONTROLS = ['minutes', 'oven', 'start', 'butter', 'flour', 'butterState', 'sugar', 'egg', 'soda', 'ball', 'convection'];
const changesFrom = (r) => Object.keys(CLASSIC).filter((k) => k !== 'changes' && r[k] !== CLASSIC[k]).length;

export function mountCookie({ root, state, store, save }) {
  state.cookie ??= {};
  const s = state.cookie;
  s.recipe ??= make();
  s.view ??= 'course';
  s.orders ??= {};
  s.trays ??= {};
  s.calls ??= {};
  s.count ??= {};
  s.fault ??= {};

  const done = new Map(store.all('progress').filter((p) => p.id.startsWith('cookie-')).map((p) => [p.id.slice(7), p]));
  s.step ??= done.size && LEVELS.every((x) => done.has(x.id)) ? LEVELS.length : Math.max(LEVELS.findIndex((x) => !done.has(x.id)), 0);

  function record(id, right, more) {
    const values = { right, at: Date.now(), ...more };
    done.set(id, values);
    if (store.has('progress', `cookie-${id}`)) store.update('progress', `cookie-${id}`, values);
    else store.insert('progress', { id: `cookie-${id}`, ...values });
  }

  // Baking takes a moment, so wait for a control to settle, and remember results.
  const ovenful = new Map();
  const baked = (recipe) => {
    const key = JSON.stringify(recipe);
    if (!ovenful.has(key)) {
      if (ovenful.size > 40) ovenful.delete(ovenful.keys().next().value);
      ovenful.set(key, bake(copy(recipe)));
    }
    return ovenful.get(key);
  };
  let timer = 0;
  let gone = false;
  let seen = null;
  const stage = makeStage();
  function soon(run, wait = 200) {
    clearTimeout(timer);
    stage.wait();
    timer = setTimeout(() => {
      if (!gone) run();
    }, wait);
  }

  // One control, the same in the course and on the bench. `set` is told after
  // the recipe has changed, with how long to wait before baking.
  function control(key, r, set) {
    const range = (label, value, min, max, step, format, apply) => slider({ label, value, min, max, step, format, onInput: (v) => { apply(v); set(350); }, onChange: (v) => { apply(v); set(50); } });
    const number = (name, label, min, max, step, format) => range(label, r[name], min, max, step, format, (v) => (r[name] = v));
    const pick = (name, label, options) => chips({ label, value: r[name], options, onChange: (v) => { r[name] = v; set(50); } });
    const grams = (v) => `${v} g`;
    switch (key) {
      case 'minutes': return number('minutes', 'Time in the oven', 4, 22, 0.5, (v) => duration(v * 60));
      case 'oven': return number('oven', 'Oven', 275, 450, 5, (v) => units.dial(v));
      case 'start': return pick('start', 'Dough starts', [[-18, 'Frozen'], [4, 'Chilled'], [21, 'Room temp']]);
      case 'butter': return number('butter', 'Butter', 0, 340, 5, grams);
      case 'flour': return number('flour', 'Flour', 150, 450, 5, grams);
      case 'butterState': return pick('butterState', 'Butter goes in', [['creamed', 'Creamed soft'], ['melted', 'Melted']]);
      case 'sugar': {
        const total = r.brown + r.white;
        return range('Share of the sugar that is brown', total ? Math.round((r.brown / total) * 100) : 0, 0, 100, 5, (v) => `${v}%`, (v) => {
          r.brown = Math.round((total * v) / 100);
          r.white = total - r.brown;
        });
      }
      case 'brown': return number('brown', 'Brown sugar', 0, 330, 5, grams);
      case 'white': return number('white', 'White sugar', 0, 330, 5, grams);
      case 'egg': return number('egg', 'Egg', 0, 200, 5, grams);
      case 'soda': return number('soda', 'Baking soda', 0, 12, 0.5, grams);
      case 'ball': return number('ball', 'Ball of dough', 15, 120, 5, grams);
      case 'convection': return pick('convection', 'Fan', [[false, 'Still oven'], [true, 'Fan on']]);
      case 'rest': return number('rest', 'Left on the hot sheet', 0, 15, 1, (v) => `${v} min`);
      default: return null;
    }
  }

  const switcher = chips({ label: 'Cookies', value: s.view, options: [['course', 'Step by step'], ['bench', 'Free bench']], onChange: (v) => { s.view = v; show(); } });
  switcher.classList.add('switcher');
  const panel = h('div', { class: 'panel' });
  root.classList.add('cookie-lab');
  root.append(switcher, stage.node, panel);

  const refresh = () => show();
  function show() {
    clearTimeout(timer);
    stage.stop();
    if (s.view === 'bench') bench();
    else if (s.step >= LEVELS.length) goals();
    else level();
  }

  // ---- the course ----

  function go(i) {
    s.step = i;
    show();
    scrollTo(0, 0);
  }

  function dots() {
    const open = (i) => i === 0 || done.has(LEVELS[i - 1].id) || (i < LEVELS.length && done.has(LEVELS[i].id));
    return h('nav', { class: 'dots', 'aria-label': 'Orders' }, ...[...LEVELS, { id: 'goals', title: 'Challenges' }].map((x, i) => h('button', {
      type: 'button',
      class: done.get(x.id)?.right ? 'done' : '',
      'aria-current': i === s.step ? 'step' : 'false',
      'aria-label': `${i < LEVELS.length ? `Order ${i + 1}: ` : ''}${x.title}`,
      disabled: !open(i),
      onclick: () => go(i),
    }, i < LEVELS.length ? String(i + 1) : '★')));
  }

  function level() {
    const L = LEVELS[s.step];
    const i = s.step;
    const target = baked(make(L.target));
    const fault = L.faults?.[(s.fault[L.id] ??= Math.floor(Math.random() * L.faults.length)) % L.faults.length];
    const trays = (s.trays[L.id] ??= [make(fault ? fault.start : L.start)]);
    const r = (s.orders[L.id] ??= copy(trays.at(-1)));
    const calls = (s.calls[L.id] ??= { right: 0, total: 0 });
    let guess = {};
    // From the sixth order on, the call says how much as well as which way.
    const sized = i >= 5;
    const names = { width: 'width', thick: 'height', color: 'color', water: 'moisture' };
    const words = { width: ['Narrower', 'Wider'], thick: ['Flatter', 'Taller'], color: ['Paler', 'Darker'], water: ['Drier', 'Moister'] };
    const next = i + 1 < LEVELS.length ? `Next: ${LEVELS[i + 1].title}` : 'Next: challenges';

    const current = () => baked(trays.at(-1));
    const show = () => {
      const c = current();
      const rule = L.rule ? h('p', { class: L.rule.keeps(trays.at(-1)) ? 'rule met' : 'rule' }, `${L.rule.keeps(trays.at(-1)) ? '✓' : '○'} ${L.rule.text}`) : null;
      stage.show(c, { order: target, verdicts: judge(L, c, target), extra: rule, won: solved(L, trays.at(-1), c, target) });
    };

    // What the last tray taught.
    const result = h('div', { class: 'result-card' });
    function report(called) {
      const c = current();
      const verdicts = judge(L, c, target);
      const won = solved(L, trays.at(-1), c, target);
      // Trays are counted for good: starting over does not wipe them.
      const baking = s.count[L.id] ?? trays.length - 1;
      const misses = verdicts.filter((v) => !v.ok);
      if (trays.length < 2) return fill(result);
      const why = won ? [dials(L.why)] : reasons(misses, c, target, baked(trays.at(-2))).map(dials);
      const suspect = fault && s.suspect?.[L.id];
      if (won && suspect) why.unshift(suspect === fault.id ? `✓ You suspected the right thing: ${fault.name.toLowerCase()}.` : `The culprit was ${fault.name.toLowerCase()}, not what you first suspected.`);
      if (!won && L.rule && !L.rule.keeps(trays.at(-1))) why.push(`The order also asks: ${L.rule.text.toLowerCase()}.`);
      fill(result, card(won ? `${'★'.repeat(starsFor(baking, calls))}${'☆'.repeat(3 - starsFor(baking, calls))} Order matched!` : `Tray ${baking}: ${misses.map((v) => miss(v)).join(', ') || 'close'}`,
        called ? h('p', { class: 'calls' }, ...called.map((x) => h('span', { class: x.right ? 'yes' : x.close ? 'close' : 'no' }, `${x.right ? '✓' : x.close ? '◐' : '✗'} ${x.name}: ${x.right ? 'you called it' : x.close ? `right way, but ${x.size}` : x.was}`))) : null,
        strip(c, target),
        ...why.map((t) => h('p', {}, t)),
        won ? h('p', { class: 'muted' }, 'Three stars: matched within two trays with most calls right.') : null,
        !won && baking >= 3 ? h('p', { class: 'hint' }, `Hint: ${L.hint}`) : null,
        won ? h('div', { class: 'actions' },
          h('button', { type: 'button', class: 'primary', onclick: () => go(i + 1) }, next),
          h('button', { type: 'button', onclick: () => share(`I matched the “${L.title}” cookie order in ${baking} tray${baking === 1 ? '' : 's'}: ${describeCookie(trays.at(-1))}. (Cooking Lab, a simulation)`, result) }, 'Share')) : null));
    }

    // The call and the Bake button, with a shortcut to them that stays in reach.
    seen?.disconnect();
    const commit = h('div', { class: 'commit' });
    const jump = h('button', { type: 'button', class: 'primary jump', hidden: true, onclick: () => commit.scrollIntoView({ behavior: 'smooth', block: 'end' }) }, 'Call it and bake ↓');
    // The shortcut steps aside once the call itself is on screen.
    if ('IntersectionObserver' in globalThis) {
      seen = new IntersectionObserver(([entry]) => jump.classList.toggle('seen', entry.isIntersecting), { threshold: 0.3 });
      seen.observe(commit);
    }
    const options = ([less, more]) => (sized
      ? [[-2, `Much ${less.toLowerCase()}`], [-1, `A bit ${less.toLowerCase()}`], [0, 'Same'], [1, `A bit ${more.toLowerCase()}`], [2, `Much ${more.toLowerCase()}`]]
      : [[-1, less], [0, 'Same'], [1, more]]);
    function drawCommit() {
      const changed = JSON.stringify(r) !== JSON.stringify(trays.at(-1));
      const suspected = !fault || s.suspect?.[L.id] != null;
      const called = suspected && L.match.every((k) => guess[k] != null);
      jump.hidden = !changed;
      fill(commit,
        card(changed ? 'Call it, then bake' : 'Change something',
          changed ? h('div', {}, ...L.match.map((key) => chips({ label: `Next tray’s ${names[key]}, against this one`, value: guess[key], options: options(words[key]), onChange: (v) => { guess[key] = v; drawCommit(); } })))
            : h('p', { class: 'muted' }, 'Pick what to change above, then say what it will do.'),
          h('button', { type: 'button', class: 'primary wide bake', disabled: !(changed && called), onclick: bakeTray }, changed && !suspected ? 'Name the culprit first' : changed && !called ? 'Call it first' : `Bake tray ${(s.count[L.id] ?? 0) + 1}`)));
    }

    function bakeTray() {
      const before = current();
      stage.wait();
      const recipe = copy(r);
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (gone) return;
        const after = baked(recipe);
        const called = L.match.map((key) => {
          const by = movedBy(key, before, after);
          const way = sized ? by : Math.sign(by);
          const size = Math.abs(by) > 1 ? 'much more than that' : 'only a little';
          const still = key === 'width' || key === 'thick' ? 'it barely changed' : 'it stayed about the same';
          return { name: names[key], right: guess[key] === way, close: guess[key] !== way && Math.sign(guess[key]) === Math.sign(way) && way !== 0, size, was: way === 0 ? still : `it came out ${words[key][way < 0 ? 0 : 1].toLowerCase()}` };
        });
        calls.total += called.length;
        calls.right += called.reduce((n, x) => n + (x.right ? 1 : x.close ? 0.5 : 0), 0);
        s.count[L.id] = (s.count[L.id] ?? 0) + 1;
        trays.push(recipe);
        guess = {};
        const c = current();
        const won = solved(L, recipe, c, target);
        fill(result);
        stage.node.scrollIntoView({ block: 'nearest' });
        stage.replay(c, target, () => {
          if (gone) return;
          if (won) {
            const stars = starsFor(s.count[L.id], calls);
            if (stars > (done.get(L.id)?.stars ?? 0)) record(L.id, true, { stars, cookie: snapshot(c) });
          }
          show();
          report(called);
          drawCommit();
          drawNav();
          result.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        });
      }, 30);
    }

    const controls = () => {
      // Always in recipe order, so the place of a control never gives the answer away.
      // From the sixth order every control met so far is out on the table.
      const known = CONTROLS.filter((k) => LEVELS.slice(0, i + 1).some((x) => x.controls.includes(k)));
      const front = sized ? known : known.filter((k) => L.controls.includes(k));
      const earlier = known.filter((k) => !front.includes(k));
      const set = () => drawCommit();
      return card('The recipe',
        ...front.map((key) => control(key, r, set)),
        earlier.length ? h('details', { open: s.more ?? false, ontoggle: (e) => (s.more = e.target.open) },
          h('summary', {}, `More controls (${earlier.length})`),
          ...earlier.map((key) => control(key, r, set))) : null,
        h('div', { class: 'actions' },
          h('button', { type: 'button', class: 'quiet', onclick: () => { s.orders[L.id] = copy(trays.at(-1)); refresh(); } }, '↶ Undo changes'),
          h('button', { type: 'button', class: 'quiet', onclick: () => { delete s.orders[L.id]; delete s.trays[L.id]; if (fault) { s.fault[L.id] += 1; delete s.suspect?.[L.id]; delete s.count[L.id]; delete s.calls[L.id]; toast('A new friend, with a new fault'); } refresh(); } }, '↺ Start over')));
    };

    const suspects = () => card('What did it?', chips({ label: 'Your first suspect', value: s.suspect?.[L.id], options: L.faults.map((f) => [f.id, f.name]), onChange: (v) => { if (trays.length < 2) (s.suspect ??= {})[L.id] = v; drawCommit(); } }));

    const nav = h('div', { class: 'actions steps-nav' });
    function drawNav() {
      const open = done.has(L.id);
      fill(nav,
        i ? h('button', { type: 'button', onclick: () => go(i - 1) }, 'Back') : null,
        open
          ? h('button', { type: 'button', class: 'quiet', onclick: () => go(i + 1) }, next)
          : h('button', { type: 'button', class: 'quiet skip', onclick: () => { record(L.id, false); go(i + 1); } }, 'Skip'));
    }

    fill(panel,
      dots(),
      h('div', { class: 'order' },
        h('h2', {}, `${i + 1}. ${L.title}`),
        h('p', {}, L.story ?? `Bake a cookie with the order’s ${L.match.map((k) => names[k]).join(' and ')}.`),
        h('p', { class: L.estimate ? 'badge estimate' : 'badge' }, L.estimate ? 'Spread is an estimate' : 'Calculated from heat and water')),
      result,
      fault ? suspects() : null,
      controls(),
      jump,
      commit,
      nav);
    stage.stop();
    show();
    report(null);
    drawCommit();
    drawNav();
  }

  function shelf() {
    const got = LEVELS.map((L) => ({ L, record: done.get(L.id) })).filter((x) => x.record?.cookie);
    if (!got.length) return null;
    return card(`Your shelf: ${got.reduce((n, x) => n + x.record.stars, 0)} of ${LEVELS.length * 3} stars`,
      h('div', { class: 'shelf' }, ...got.map(({ L, record: x }) => h('button', { type: 'button', 'aria-label': `${L.title}, ${x.stars} stars`, onclick: () => go(LEVELS.indexOf(L)) },
        topView(x.cookie), h('span', {}, '★'.repeat(x.stars))))));
  }

  function goals() {
    s.goal ??= GOALS.find((g) => !done.get(`goal-${g.id}`))?.id ?? GOALS[0].id;
    const goal = GOALS.find((g) => g.id === s.goal);
    const first = () => make(goal.id === 'frozen' ? { start: -18 } : {});
    const r = (s.challenge ??= first());
    // What is on the tray now: nothing is shown before it has been called and baked.
    let shown = (s.tray ??= copy(r));
    let call = null;
    const outcome = h('div', { class: 'outcome' });
    const commit = h('div', { class: 'commit' });
    const tally = () => (s.count[`goal-${goal.id}`] ?? 0);

    function live(baking) {
      const c = baked(shown);
      const met = goal.checks.map(([, test]) => test(c));
      const won = met.every(Boolean);
      const count = changesFrom(shown);
      const best = done.get(`goal-${goal.id}`)?.best;
      if (won && baking != null && (best == null || count < best)) record(`goal-${goal.id}`, true, { best: count });
      stage.show(c, { from: baked(make()), won: won && baking != null, extra: h('ul', { class: 'goal' }, ...goal.checks.map(([name, , miss_], n) => h('li', { class: met[n] ? 'yes' : '' }, met[n] ? `✓ ${dials(name)}` : `○ ${dials(name)}: ${miss_(c)}`))) });
      const record_ = done.get(`goal-${goal.id}`);
      const passed = met.filter(Boolean).length;
      fill(outcome, baking != null
        ? card(won ? 'Done!' : `Tray ${tally()}: ${passed} of ${met.length}`,
          h('p', { class: 'calls' }, h('span', { class: baking === passed ? 'yes' : 'no' }, baking === passed ? `✓ You called ${passed}` : `✗ You called ${baking}, it passed ${passed}`)),
          won ? h('p', {}, `${count} setting${count === 1 ? '' : 's'} changed from the classic, in ${tally()} tray${tally() === 1 ? '' : 's'}. Your fewest changes: ${record_.best}. A baker’s par is 3 trays.`) : null,
          won ? h('div', { class: 'actions' }, h('button', { type: 'button', onclick: () => share(`I baked a “${goal.title}” cookie: ${describeCookie(shown)}. (Cooking Lab, a simulation)`, outcome) }, 'Share')) : null)
        : record_ ? h('p', { class: 'muted' }, `Solved before with ${record_.best} changes.`) : null);
    }

    function drawCommit() {
      const changed = JSON.stringify(r) !== JSON.stringify(shown);
      fill(commit, card(changed ? 'Call it, then bake' : 'Change something',
        changed
          ? chips({ label: 'How many of the goals will this tray pass?', value: call, options: Array.from({ length: goal.checks.length + 1 }, (_, n) => [n, n === goal.checks.length ? 'All' : String(n)]), onChange: (v) => { call = v; drawCommit(); } })
          : h('p', { class: 'muted' }, 'Pick what to change above, then say how it will do.'),
        h('button', { type: 'button', class: 'primary wide bake', disabled: !(changed && call != null), onclick: bakeTray }, changed && call == null ? 'Call it first' : `Bake tray ${tally() + 1}`)));
    }

    function bakeTray() {
      const called = call;
      stage.wait();
      clearTimeout(timer);
      const recipe = copy(r);
      timer = setTimeout(() => {
        if (gone) return;
        s.count[`goal-${goal.id}`] = tally() + 1;
        shown = s.tray = recipe;
        call = null;
        // chips count from 0, so keep the call apart from "nothing baked yet"
        live(called);
        drawCommit();
        stage.node.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      }, 30);
    }

    const set = () => drawCommit();
    fill(panel,
      dots(),
      shelf(),
      card('Challenges',
        h('p', {}, 'No single right answer. The dashed cookie is the classic.'),
        chips({ label: 'Goal', value: s.goal, options: GOALS.map((g) => [g.id, done.get(`goal-${g.id}`) ? `${g.title} ✓` : g.title]), onChange: (v) => { s.goal = v; delete s.challenge; delete s.tray; show(); } }),
        ...CONTROLS.map((key) => control(key, r, set)),
        h('button', { type: 'button', class: 'quiet', onclick: () => { delete s.challenge; delete s.tray; show(); } }, '↺ Restart')),
      commit,
      outcome,
      h('p', { class: 'muted' }, NOT_MODELLED));
    live(null);
    drawCommit();
  }

  // ---- the free bench ----

  function bench() {
    const controls = h('div', {});
    const results = h('div', { class: 'results' });

    const set = (wait) => soon(() => {
      s.time = null;
      s.previous = null;
      s.recipe.changes = [];
      run();
    }, wait);

    function run() {
      const c = baked(s.recipe);
      stage.show(c, { from: s.kept ?? baked(make()), caption: `Dashed: ${s.kept ? 'the cookie you kept' : 'the classic cookie'}` });
      draw(c);
    }

    const group = (key, title, names) => h('details', { class: 'card', open: s.open?.[key] ?? key === 'bake', ontoggle: (e) => ((s.open ??= {})[key] = e.target.open) },
      h('summary', {}, title), ...names.map((n) => control(n, s.recipe, set)));

    function drawControls() {
      fill(controls,
        group('bake', 'Bake: size, heat and time', ['ball', 'start', 'oven', 'minutes', 'convection', 'rest']),
        group('dough', 'Dough: ingredients', ['flour', 'butter', 'butterState', 'brown', 'white', 'egg', 'soda']),
        h('button', { type: 'button', class: 'quiet', onclick: () => { s.recipe = make(); s.time = null; s.previous = null; show(); } }, 'Back to the classic recipe'));
    }

    // What a baker can do at a moment with the tray in the oven.
    function controlsAt(c, time) {
      const r = s.recipe;
      const minute = Math.round((time / 60) * 10) / 10;
      const list = (r.changes ?? []).map((change) => ({ change, text: describeChange(change) }));
      const onRemove = (change) => {
        r.changes = r.changes.filter((x) => x !== change);
        again(c, time);
      };
      if (minute >= r.minutes - 0.05) {
        return changeBox({
          title: time > r.minutes * 60 + 1 ? 'Out of the oven' : 'Coming out now',
          note: 'Slide back to turn the oven up or down, or to take the tray out early.',
          buttons: [h('button', { type: 'button', onclick: () => { r.minutes += 1; drawControls(); again(c, time); } }, 'Leave it in 1 more minute')],
          changes: list, onRemove,
        });
      }
      const now = ovenAt(r, minute);
      const change = (key, value) => {
        r.changes = (r.changes ?? []).filter((x) => !(x.key === key && Math.abs(x.at - minute) < 0.15));
        if (minute < 0.15) r[key] = value;
        else r.changes.push({ at: minute, key, value });
        drawControls();
        again(c, time);
      };
      return changeBox({
        time,
        rows: [
          slider({ label: 'Oven', value: now.oven, min: 250, max: 475, step: 5, format: (v) => units.dial(v), onChange: (v) => change('oven', v) }),
          chips({ label: 'Fan', value: now.convection, options: [[false, 'Still oven'], [true, 'Fan on']], onChange: (v) => change('convection', v) }),
        ],
        buttons: [h('button', { type: 'button', onclick: () => { r.minutes = Math.max(minute, 0.5); r.changes = (r.changes ?? []).filter((x) => x.at < r.minutes); drawControls(); again(c, time); } }, 'Take it out here')],
        changes: list, onRemove,
      });
    }

    function again(c, time) {
      s.time = time;
      s.previous = c.result.snaps.map((x) => [x.t, x.temps[c.result.mesh.centre]]);
      soon(run, 30);
    }

    function draw(c) {
      const view = h('div', { class: 'frame' });
      const inside = h('div', { class: 'frame' });
      const note = h('p', { class: 'readout' });
      const { mesh, snaps } = c.result;
      const centre = mesh.centre;
      const peaks = runningPeaks(c.result);
      const times = snaps.map((x) => x.t);
      const bakeEnd = c.recipe.minutes * 60;
      let index = snaps.length - 1;
      const drawFrame = (i) => {
        index = i;
        const snap = snaps[i];
        view.replaceChildren(side(c, i));
        inside.replaceChildren(crossSection(c.result, peaks, i, s.mode ?? 'food'));
        const p = pathAt(c, snap.t);
        note.textContent = `${snap.t > bakeEnd ? 'On the sheet' : 'In the oven'}: ${units.length(p.radius * 2)} across, middle ${units.temp(snap.temps[centre])}, top ${units.temp(snap.surfaceTop)}, rim ${units.temp(snap.surfaceSide)}${snap.chamber != null ? `, oven ${units.temp(snap.chamber)}` : ''}`;
        chart.mark(snap.t);
      };
      const chart = lineChart({
        label: 'Cookie temperature over time',
        series: [
          { name: 'Top', cls: 'hot', points: snaps.map((x) => [x.t, x.surfaceTop]) },
          { name: 'Rim', cls: 'warm', points: snaps.map((x) => [x.t, x.surfaceSide]) },
          { name: 'Middle', cls: 'core', points: snaps.map((x) => [x.t, x.temps[centre]]) },
          ...(s.previous ? [{ name: 'Middle before your change', cls: 'ghost', points: s.previous }] : []),
        ],
        xFormat: duration, yFormat: (v) => units.temp(v), vlines: c.result.program.slice(0, -1).reduce((out, st) => [...out, (out.at(-1) ?? 0) + st.seconds], []),
      });
      const title = `${units.length(c.diameter)} cookie, ${c.middle.toLowerCase()}`;
      const live = timeline({ times, at: s.time ?? times.at(-1), draw: drawFrame, panel: (time) => controlsAt(c, time) });
      fill(results,
        card('Watch it bake', view, inside,
          chips({ label: 'Slice shows', value: s.mode ?? 'food', options: [['food', 'What you would see'], ['heat', 'Temperature']], onChange: (v) => { s.mode = v; drawFrame(index); } }),
          note, live),
        card('Inside the cookie', chart,
          h('ul', { class: 'insights' },
            h('li', {}, `Butter melts between about ${units.temp(10)} and ${units.temp(36)}: that is when the dough starts to run.`),
            h('li', {}, `Egg and starch set from about ${units.temp(80)} in this sugary dough: that is when it stops.`),
            h('li', {}, `Baking soda gives off gas as it warms, and water turns to steam at ${units.temp(100)}: that is the puff.`),
            h('li', {}, 'Browning needs a dry surface, so the thin rim and the bottom color first.'),
            h('li', { class: 'muted' }, 'Heat and water here are calculated. Spread, puff and set are estimates tuned to home cookies.'))),
        h('div', { class: 'actions' },
          h('button', { type: 'button', onclick: () => { s.kept = c; toast('Kept. Change something and compare.'); run(); } }, 'Keep to compare'),
          s.kept ? h('button', { type: 'button', onclick: () => { s.kept = null; run(); } }, 'Compare with classic') : null,
          h('button', { type: 'button', onclick: () => save({ kind: 'cookie', title, input: c.recipe, lines: [describeCookie(c.recipe), `${c.middle}, edges ${c.edge.toLowerCase()}, ${c.colorWords.toLowerCase()}`] }) }, 'Save to notebook')),
        h('p', { class: 'safety' }, 'Raw dough is not safe to eat: the FDA warns that raw flour and raw eggs can carry harmful bacteria.'),
        h('p', { class: 'muted' }, NOT_MODELLED));
    }

    drawControls();
    fill(panel, controls, results);
    run();
  }

  show();
  return () => {
    gone = true;
    stage.stop();
    clearTimeout(timer);
  };
}
