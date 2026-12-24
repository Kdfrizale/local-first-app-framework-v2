// Small SVG charts, drawn at the exact pixel size of their box so text stays
// crisp. Every chart of one goal shares the same first and last day, and one
// cursor: touch or hover any of them and all of them read out that date.
// Shapes are styled by class (the page's security policy forbids style="").

import { toNum, fromNum, ticks, fmt, withUnit, paceAt } from './model.js';

const NS = 'http://www.w3.org/2000/svg';

function s(tag, attrs = {}, ...children) {
  const node = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v !== undefined && v !== null) node.setAttribute(k, v);
  node.append(...children.filter(Boolean));
  return node;
}

const LEFT = 44;
const RIGHT = 10;
const TOP = 14;
const BOTTOM = 22;
let serial = 0;

export const shortDay = (day, year = false) =>
  new Date(`${day}T00:00:00`).toLocaleDateString([], { month: 'short', day: 'numeric', ...(year ? { year: 'numeric' } : {}) });
/** "Mar", or "Mar ’27" when the range spans years. */
const monthName = (day, year) =>
  new Date(`${day}T00:00:00`).toLocaleDateString([], { month: 'short' }) + (year ? ` ’${day.slice(2, 4)}` : '');

const compact = (n) => (Math.abs(n) >= 10_000 ? n.toLocaleString(undefined, { notation: 'compact', maximumFractionDigits: 1 }) : fmt(n));

function frame({ width, height, from, to, lo, hi, label }) {
  const first = toNum(from);
  const days = toNum(to) - first + 1;
  const plotW = Math.max(40, width - LEFT - RIGHT);
  const plotH = height - TOP - BOTTOM;
  const marks = ticks(lo, hi);
  const [y0, y1] = [marks[0], marks.at(-1)];
  const x = (day) => LEFT + ((toNum(day) - first + 0.5) / days) * plotW;
  const y = (value) => TOP + (1 - (value - y0) / (y1 - y0)) * plotH;

  const svg = s('svg', { viewBox: `0 0 ${width} ${height}`, width, height, class: 'chart', tabindex: 0, role: 'img', 'aria-label': label });
  for (const v of marks) {
    svg.append(
      s('line', { x1: LEFT, x2: LEFT + plotW, y1: y(v), y2: y(v), class: 'grid' }),
      s('text', { x: LEFT - 6, y: y(v) + 4, class: 'tick', 'text-anchor': 'end' }, document.createTextNode(compact(v))),
    );
  }

  // Dates along the bottom: month starts for long ranges, even steps otherwise.
  const room = Math.max(2, Math.floor(plotW / 64));
  const dates = [];
  if (days > 75) {
    const months = [];
    for (let n = first; n < first + days; n++) if (fromNum(n).endsWith('-01')) months.push(fromNum(n));
    const step = Math.ceil(months.length / room);
    const years = from.slice(0, 4) !== to.slice(0, 4);
    months.forEach((day, i) => i % step === 0 && dates.push([day, monthName(day, years)]));
  } else {
    const step = Math.ceil(days / room);
    for (let n = first + days - 1; n >= first; n -= step) dates.push([fromNum(n), shortDay(fromNum(n))]);
  }
  for (const [day, text] of dates) {
    const at = Math.min(LEFT + plotW - 18, Math.max(LEFT + 18, x(day)));
    svg.append(s('text', { x: at, y: height - 6, class: 'tick', 'text-anchor': 'middle' }, document.createTextNode(text)));
  }

  const clip = `clip-${++serial}`;
  svg.append(s('clipPath', { id: clip }, s('rect', { x: LEFT, y: TOP - 8, width: plotW, height: plotH + 16 })));
  const data = s('g', { 'clip-path': `url(#${clip})` });
  svg.append(data);
  return { svg, data, x, y, y0, days, first, plotW, plotH, dayAt: (px) => fromNum(first + Math.min(days - 1, Math.max(0, Math.floor(((px - LEFT) / plotW) * days)))) };
}

/**
 * A dashed line at the target, named at one end. A line chart names it on the
 * left, where the values are still far from it; bars name it on the right.
 */
function reference(f, value, text, side = 'end') {
  const y = f.y(value);
  return [
    s('line', { x1: LEFT, x2: LEFT + f.plotW, y1: y, y2: y, class: 'target' }),
    s('text', { x: side === 'start' ? LEFT + 4 : LEFT + f.plotW, y: y < TOP + 14 ? y + 13 : y - 5, class: 'tick halo', 'text-anchor': side }, document.createTextNode(text)),
  ];
}

/** Touch, mouse and arrow keys all move the shared cursor. */
function wire(f, { snap, move, step }) {
  const at = (event) => {
    const box = f.svg.getBoundingClientRect();
    const px = ((event.clientX - box.left) / box.width) * Number(f.svg.getAttribute('width'));
    move(snap(f.dayAt(px), px));
  };
  f.svg.addEventListener('pointerdown', at);
  // A tap should not leave a focus ring behind; Tab still reaches the chart.
  f.svg.addEventListener('mousedown', (e) => e.preventDefault());
  f.svg.addEventListener('pointermove', (e) => (e.pointerType === 'mouse' || e.buttons) && at(e));
  f.svg.addEventListener('pointerleave', (e) => e.pointerType === 'mouse' && move(null));
  f.svg.addEventListener('keydown', (e) => {
    const way = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
    if (e.key === 'Escape') return move(null);
    if (!way) return;
    e.preventDefault();
    move(step(way));
  });
}

/**
 * The outcome over time: actual values, the straight line to the target, and the
 * target itself. Returns { node, cursor(day) -> { when, text } }.
 */
export function lagChart({ measure, points, plan, from, to, width, move, label }) {
  const { unit } = measure;
  const inside = points.filter((p) => p.day >= from && p.day <= to);
  const before = points.filter((p) => p.day < from).at(-1);
  const after = points.find((p) => p.day > to);
  const paced = paceAt(measure, plan, from) !== null;

  const values = [measure.to, ...inside.map((p) => p.value)];
  if (paced) values.push(paceAt(measure, plan, from), paceAt(measure, plan, to));
  if (!inside.length) values.push(before ? before.value : measure.from);
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const air = (hi - lo) * 0.06;
  const f = frame({ width, height: 210, from, to, lo: lo - air, hi: hi + air, label });

  f.data.append(...reference(f, measure.to, `Target ${withUnit(measure.to, unit)}`, 'start'));

  if (paced) {
    // Flat before the start and after the deadline, straight between them.
    const corners = [from, plan.start, plan.deadline, to].filter((d) => d >= from && d <= to).sort();
    f.data.append(s('polyline', { class: 'pace', points: corners.map((d) => `${f.x(d)},${f.y(paceAt(measure, plan, d))}`).join(' ') }));
  }

  const line = [before, ...inside, after].filter(Boolean);
  if (line.length > 1) {
    const path = line.map((p, i) => `${i ? 'L' : 'M'}${f.x(p.day).toFixed(1)} ${f.y(p.value).toFixed(1)}`).join('');
    const floor = f.y(f.y0);
    f.data.append(
      s('path', { class: 'area', d: `${path}L${f.x(line.at(-1).day)} ${floor}L${f.x(line[0].day)} ${floor}Z` }),
      s('path', { class: 'line', d: path }),
    );
  }
  // Every point gets a dot while they have room to be seen apart.
  const dotted = inside.length <= f.plotW / 12 ? inside : inside.slice(-1);
  for (const p of dotted) f.data.append(s('circle', { class: 'dot', cx: f.x(p.day), cy: f.y(p.value), r: 4 }));
  const last = inside.at(-1);
  if (last) {
    const px = f.x(last.day);
    const py = f.y(last.value);
    // Above the point, unless the line arrives from above and would cross it.
    const previous = inside.at(-2);
    const under = py < TOP + 16 || (previous && previous.value > last.value && py < TOP + f.plotH - 20);
    f.data.append(s('text', { x: Math.min(px, LEFT + f.plotW - 4), y: under ? py + 18 : py - 9, class: 'value halo', 'text-anchor': px > width - 50 ? 'end' : 'middle' }, document.createTextNode(fmt(last.value))));
  }

  const hair = s('line', { class: 'hair', y1: TOP, y2: TOP + f.plotH, visibility: 'hidden' });
  const ring = s('circle', { class: 'ring', r: 6, visibility: 'hidden' });
  f.svg.append(hair, ring);

  let selected = null;
  function cursor(day) {
    selected = day;
    const on = day && day >= from && day <= to;
    hair.setAttribute('visibility', on ? 'visible' : 'hidden');
    const known = day ? points.filter((p) => p.day <= day).at(-1) : points.at(-1);
    const exact = known && known.day === day;
    ring.setAttribute('visibility', on && exact ? 'visible' : 'hidden');
    if (on) {
      hair.setAttribute('x1', f.x(day));
      hair.setAttribute('x2', f.x(day));
      if (exact) {
        ring.setAttribute('cx', f.x(day));
        ring.setAttribute('cy', f.y(known.value));
      }
    }
    if (!day) return known ? { when: `Latest, ${shortDay(known.day)}`, text: withUnit(known.value, unit) } : { when: 'No values yet', text: '' };
    const due = paceAt(measure, plan, day);
    const pace = due === null ? '' : ` · pace ${fmt(due)}`;
    if (exact) return { when: shortDay(day, true), text: `${withUnit(known.value, unit)}${pace}` };
    const was = known ? `${withUnit(known.value, unit)} as of ${shortDay(known.day)}` : 'nothing logged yet';
    return { when: shortDay(day, true), text: `${was}${pace}` };
  }

  wire(f, {
    move,
    // A finger is wide: land on a logged value when one is close.
    snap(day, px) {
      let best = day;
      let near = 14;
      for (const p of inside) {
        const d = Math.abs(f.x(p.day) - px);
        if (d < near) [best, near] = [p.day, d];
      }
      return best;
    },
    step(way) {
      const days = inside.map((p) => p.day);
      if (!days.length) return selected;
      const next = way < 0 ? days.filter((d) => d < (selected ?? '9')).at(-1) : days.find((d) => d > (selected ?? ''));
      return next ?? (way < 0 ? days[0] : days.at(-1));
    },
  });
  return { node: f.svg, cursor };
}

/**
 * A lead measure as bars, one per period (or the average per period when the
 * range is long), with the target drawn across.
 */
export function leadChart({ measure, bars, bucket, today, from, to, width, move, label }) {
  const { unit, target } = measure;
  const hi = Math.max(target, ...bars.map((b) => b.value)) * 1.12 || 1;
  const f = frame({ width, height: 150, from, to, lo: 0, hi, label });
  const base = f.y(0);

  const slot = f.plotW / f.days;
  const spans = bars.map((bar) => {
    const left = Math.max(LEFT, f.x(bar.start) - slot / 2);
    const right = Math.min(LEFT + f.plotW, f.x(bar.end) + slot / 2);
    // A week cut off by the edge gets a narrower bar, but never a sliver.
    const span = right - left;
    const full = (toNum(bar.end) - toNum(bar.start) + 1) * slot;
    const wide = Math.max(Math.min(5, full), Math.min(24, span - Math.min(2, span * 0.25)));
    const x = Math.min(LEFT + f.plotW - wide, Math.max(LEFT, (left + right) / 2 - wide / 2));
    const top = Math.min(f.y(bar.value), bar.logged ? base - 2 : base);
    const r = Math.min(4, wide / 2, base - top);
    const kind = bar.met ? 'met' : bar.over ? 'over' : 'short';
    // Rounded at the data end, square on the baseline.
    const d = `M${x} ${base}V${top + r}q0 ${-r} ${r} ${-r}h${wide - 2 * r}q${r} 0 ${r} ${r}V${base}Z`;
    const node = base > top ? s('path', { class: `bar ${kind}`, d }) : null;
    if (node) f.data.append(node);
    return { bar, node, center: x + wide / 2 };
  });

  f.data.append(...reference(f, target, `${measure.dir === 'atMost' ? 'Limit' : 'Goal'} ${withUnit(target, unit)}`));

  const hair = s('line', { class: 'hair', y1: TOP, y2: TOP + f.plotH, visibility: 'hidden' });
  f.svg.append(hair);

  const named = (bar) => {
    if (bucket === 'day') return shortDay(bar.start, true);
    if (bucket === 'week') return `Week of ${shortDay(bar.start)}`;
    return new Date(`${bar.start}T00:00:00`).toLocaleDateString([], { month: 'long', year: 'numeric' });
  };
  let selected = null;
  function cursor(day) {
    selected = day;
    for (const { node } of spans) node?.classList.remove('on');
    const on = day && day >= from && day <= to;
    hair.setAttribute('visibility', on ? 'visible' : 'hidden');
    if (on) {
      hair.setAttribute('x1', f.x(day));
      hair.setAttribute('x2', f.x(day));
    }
    const found = day ? spans.find((sp) => day >= sp.bar.start && day <= sp.bar.end) : spans.at(-1);
    if (!found) return { when: day ? shortDay(day, true) : 'Nothing yet', text: day ? 'not tracked' : '' };
    if (day) found.node?.classList.add('on');
    const { bar } = found;
    const when = named(bar);
    if (!bar.logged && measure.dir === 'atMost') return { when, text: 'nothing logged' };
    const amount = withUnit(bar.value, unit);
    if (bar.averaged) return { when, text: `${amount} a ${measure.period} on average · ${bar.hit} of ${bar.count} met` };
    const running = today >= bar.start && today <= bar.end;
    const verdict = bar.met ? '✓ met' : bar.over ? 'over the limit' : measure.dir === 'atMost' ? '' : running ? 'so far' : 'short';
    return { when, text: verdict ? `${amount} · ${verdict}` : amount };
  }

  wire(f, {
    move,
    snap: (day) => day,
    step(way) {
      const at = spans.findIndex((sp) => selected && selected >= sp.bar.start && selected <= sp.bar.end);
      const next = spans[at < 0 ? spans.length - 1 : Math.min(spans.length - 1, Math.max(0, at + way))];
      if (!next) return selected;
      return next.bar.start > from ? next.bar.start : from;
    },
  });
  return { node: f.svg, cursor };
}

/** A bare trend line for a card: no axes, the last value marked. */
export function sparkline(values, { width = 120, height = 34 } = {}) {
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const x = (i) => (values.length === 1 ? width - 5 : 4 + (i / (values.length - 1)) * (width - 9));
  const y = (v) => (hi === lo ? height / 2 : 4 + (1 - (v - lo) / (hi - lo)) * (height - 8));
  const svg = s('svg', { viewBox: `0 0 ${width} ${height}`, width, height, class: 'spark', 'aria-hidden': 'true' });
  if (values.length > 1) svg.append(s('polyline', { class: 'line', points: values.map((v, i) => `${x(i)},${y(v)}`).join(' ') }));
  svg.append(s('circle', { class: 'dot', cx: x(values.length - 1), cy: y(values.at(-1)), r: 4 }));
  return svg;
}
