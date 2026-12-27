// Shared screen pieces: units, controls, charts and the cut-open view of food.
// Styles are set through classes and element.style only, because the page's
// security policy forbids style attributes.

import { h, toast } from '../lib/ui.js';
import { cToF, fToC } from '../engine/props.js';
import { layerColor, crustColor, browned, mix } from '../models/cook.js';

export { h, toast };

/** Replace a node's children, leaving out the ones that are not there. */
export const fill = (node, ...children) => node.replaceChildren(...children.filter((c) => c != null && c !== false));

export const units = {
  metric: false,
  /** A temperature held in Celsius. */
  temp(c) {
    return this.metric ? `${Math.round(c)} °C` : `${Math.round(cToF(c))} °F`;
  },
  /** A temperature held in Fahrenheit (dial settings). */
  dial(f) {
    return this.metric ? `${Math.round(fToC(f))} °C` : `${Math.round(f)} °F`;
  },
  /** A difference of temperatures held in Celsius. */
  delta(c) {
    return this.metric ? `${Math.round(c)} °C` : `${Math.round(c * 1.8)} °F`;
  },
  length(m) {
    return this.metric ? `${(m * 100).toFixed(1)} cm` : `${(m / 0.0254).toFixed(2).replace(/\.?0+$/, '')} in`;
  },
};

export function duration(seconds) {
  const s = Math.round(seconds);
  if (s < 90) return `${s} s`;
  if (s < 5400) return `${Math.floor(s / 60)} min${s % 60 && s < 600 ? ` ${s % 60} s` : ''}`;
  const hours = Math.floor(s / 3600);
  const minutes = Math.round((s - hours * 3600) / 60);
  return `${hours} h${minutes ? ` ${minutes} min` : ''}`;
}

export const percent = (x) => `${Math.round(x * 100)}%`;

export function svg(tag, attrs = {}, ...children) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else if (v !== false && v != null) node.setAttribute(k, v);
  }
  node.append(...children.filter((c) => c != null && c !== false));
  return node;
}

let ids = 0;
export const uid = (prefix) => `${prefix}-${++ids}`;

export function slider({ label, value, min, max, step = 1, format = String, onInput, onChange }) {
  const id = uid('s');
  const out = h('output', { for: id }, format(value));
  const input = h('input', { type: 'range', id, min, max, step });
  input.value = value;
  input.addEventListener('input', () => {
    out.textContent = format(Number(input.value));
    onInput?.(Number(input.value));
  });
  input.addEventListener('change', () => onChange?.(Number(input.value)));
  return h('div', { class: 'field' }, h('div', { class: 'field-head' }, h('label', { for: id }, label), out), input);
}

export function chips({ label, value, options, onChange }) {
  const row = h('div', { class: 'chips', role: 'group', 'aria-label': label });
  for (const [v, name] of options) {
    const b = h('button', { type: 'button', class: 'chip', 'aria-pressed': String(v === value) }, name);
    b.addEventListener('click', () => {
      for (const other of row.children) other.setAttribute('aria-pressed', String(other === b));
      onChange(v);
    });
    row.append(b);
  }
  return h('div', { class: 'field' }, h('span', { class: 'field-label' }, label), row);
}

export function select({ label, value, options, onChange }) {
  const id = uid('sel');
  const node = h('select', { id });
  let group = node;
  for (const [v, name, groupName] of options) {
    if (groupName && group.label !== groupName) node.append((group = h('optgroup', { label: groupName })));
    group.append(h('option', { value: v }, name));
  }
  node.value = value;
  node.addEventListener('change', () => onChange(node.value));
  return h('div', { class: 'field' }, h('label', { for: id }, label), node);
}

export const fact = (label, value, tone) => h('div', { class: tone ? `fact ${tone}` : 'fact' }, h('span', {}, label), h('b', {}, value));

export const card = (title, ...children) => h('section', { class: 'card' }, title ? h('h2', {}, title) : null, ...children);

/** A line chart with a readout that follows the pointer. Series points are [x, y]. */
export function lineChart({ series, xFormat = String, yFormat = String, vlines = [], hlines = [], label, yMin, yMax }) {
  const W = 340;
  const H = 190;
  const pad = { l: 40, r: 8, t: 8, b: 20 };
  const all = series.flatMap((s) => s.points);
  const x0 = Math.min(...all.map((p) => p[0]));
  const x1 = Math.max(...all.map((p) => p[0])) || 1;
  const ys = [...all.map((p) => p[1]), ...hlines.map((l) => l.y)];
  let lo = yMin ?? Math.min(...ys);
  let hi = yMax ?? Math.max(...ys);
  if (hi - lo < 1) hi = lo + 1;
  const room = (hi - lo) * 0.06;
  if (yMin == null) lo -= room;
  if (yMax == null) hi += room;
  const X = (x) => pad.l + ((x - x0) / (x1 - x0 || 1)) * (W - pad.l - pad.r);
  const Y = (y) => H - pad.b - ((y - lo) / (hi - lo)) * (H - pad.t - pad.b);
  const chart = svg('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart', role: 'img', 'aria-label': label ?? 'Chart' });
  for (let i = 0; i <= 4; i++) {
    const y = lo + ((hi - lo) * i) / 4;
    chart.append(svg('line', { x1: pad.l, x2: W - pad.r, y1: Y(y), y2: Y(y), class: 'grid' }));
    chart.append(svg('text', { x: pad.l - 4, y: Y(y) + 3, class: 'axis', 'text-anchor': 'end' }, yFormat(y)));
  }
  for (let i = 0; i <= 3; i++) {
    const x = x0 + ((x1 - x0) * i) / 3;
    chart.append(svg('text', { x: X(x), y: H - 6, class: 'axis', 'text-anchor': i === 0 ? 'start' : i === 3 ? 'end' : 'middle' }, xFormat(x)));
  }
  for (const v of vlines) chart.append(svg('line', { x1: X(v), x2: X(v), y1: pad.t, y2: H - pad.b, class: 'stage-line' }));
  for (const l of hlines) {
    chart.append(svg('line', { x1: pad.l, x2: W - pad.r, y1: Y(l.y), y2: Y(l.y), class: 'ref-line' }));
    chart.append(svg('text', { x: W - pad.r, y: Y(l.y) - 3, class: 'axis ref', 'text-anchor': 'end' }, l.label));
  }
  for (const s of series) {
    const d = s.points.map((p, i) => `${i ? 'L' : 'M'}${X(p[0]).toFixed(1)} ${Y(p[1]).toFixed(1)}`).join('');
    chart.append(svg('path', { d, class: `line ${s.cls}` }));
  }
  const cursor = svg('line', { y1: pad.t, y2: H - pad.b, class: 'cursor', visibility: 'hidden' });
  chart.append(cursor);
  const legend = h('div', { class: 'legend' }, ...series.map((s) => h('span', { class: `key ${s.cls}` }, s.name)));
  const readout = h('p', { class: 'readout', 'aria-live': 'off' }, 'Touch the chart to read values.');
  const at = (points, x) => points.reduce((best, p) => (Math.abs(p[0] - x) < Math.abs(best[0] - x) ? p : best), points[0]);
  const move = (event) => {
    const box = chart.getBoundingClientRect();
    if (!box.width) return;
    const px = ((event.clientX - box.left) / box.width) * W;
    const x = Math.min(Math.max(x0 + ((px - pad.l) / (W - pad.l - pad.r)) * (x1 - x0), x0), x1);
    cursor.setAttribute('x1', X(x));
    cursor.setAttribute('x2', X(x));
    cursor.setAttribute('visibility', 'visible');
    readout.textContent = `At ${xFormat(x)}: ${series.map((s) => `${s.name.toLowerCase()} ${yFormat(at(s.points, x)[1])}`).join(', ')}`;
  };
  chart.addEventListener('pointermove', move);
  chart.addEventListener('pointerdown', move);
  const marker = svg('line', { y1: pad.t, y2: H - pad.b, class: 'marker', visibility: 'hidden' });
  chart.append(marker);
  const figure = h('figure', { class: 'figure' }, legend, chart, readout);
  /** Show where the time slider is. */
  figure.mark = (x) => {
    marker.setAttribute('x1', X(x));
    marker.setAttribute('x2', X(x));
    marker.setAttribute('visibility', 'visible');
  };
  return figure;
}

/** Color for a temperature in Celsius: cold blue through to glowing. */
export function heatColor(c) {
  const stops = [[-20, '#2b4ea0'], [0, '#5f8fd6'], [30, '#c9d6e8'], [55, '#f2c65a'], [75, '#ec7a32'], [100, '#c62f2b'], [160, '#70101f'], [230, '#2a0610']];
  if (c <= stops[0][0]) return stops[0][1];
  for (let i = 1; i < stops.length; i++) {
    if (c <= stops[i][0]) return mix(stops[i - 1][1], stops[i][1], (c - stops[i - 1][0]) / (stops[i][0] - stops[i - 1][0]));
  }
  return stops.at(-1)[1];
}

/** Hottest each layer has been up to each snapshot. */
export function runningPeaks(run) {
  let peak = Float32Array.from(run.snaps[0].temps);
  return run.snaps.map((s) => (peak = peak.map((p, i) => Math.max(p, s.temps[i]))));
}

/** The food cut open at one moment. mode is 'food' or 'heat'. */
export function crossSection(run, peaks, index, mode) {
  const snap = run.snaps[index];
  const { mesh } = run;
  const peak = peaks[index];
  const color = (i) => {
    if (mode === 'heat') return heatColor(snap.temps[i]);
    const view = { ...run, cells: { ...run.cells, yolk: snap.yolk, green: snap.green } };
    return layerColor(view, i, peak[i], snap.brown.cells[i], snap.water[i]);
  };
  const material = (i) => run.materials[run.materialIndex[i]];
  // How brown an open face is, as a color, or null while it is not.
  const crust = (j) => {
    if (mode === 'heat') return null;
    const share = browned(material(mesh.bounds[j].cell).lightness ?? 70, snap.brown.faces[j]);
    return share > 0.04 ? crustColor(share) : null;
  };
  if (mesh.kind === 'sphere') {
    const R = 70;
    const scale = R / mesh.radius;
    const box = svg('svg', { viewBox: '0 0 160 160', class: 'section round', role: 'img', 'aria-label': 'Cut through the middle of the food' });
    for (let i = mesh.cells.length - 1; i >= 0; i--) box.append(svg('circle', { cx: 80, cy: 80, r: mesh.cells[i].r1 * snap.sr * scale, fill: color(i) }));
    const skin = crust(0);
    if (skin) box.append(svg('circle', { cx: 80, cy: 80, r: R * snap.sr - 2, fill: 'none', stroke: skin, 'stroke-width': 4 }));
    box.append(svg('circle', { cx: 80, cy: 80, r: R, class: 'outline start' }));
    return box;
  }
  // A slice down through the middle. Very thin food is drawn taller than life.
  const W = 320;
  // Fit the widest and tallest the food ever gets (a cookie spreads).
  const wide = mesh.radius * 2 * Math.max(1, ...run.snaps.map((s) => s.sr));
  const tall = mesh.length * Math.max(1, ...run.snaps.map((s) => s.sz));
  let xScale = (W - 16) / wide;
  let y = xScale;
  if (tall * y < 56) y = 56 / tall;
  if (tall * y > 150) xScale = y = 150 / tall;
  const panRow = snap.pan ? 16 : 0;
  const H = tall * y + 16 + panRow;
  const base = H - 8 - panRow;
  const box = svg('svg', { viewBox: `0 0 ${W} ${H}`, class: 'section', role: 'img', 'aria-label': 'Slice down through the middle of the food' });
  const Z = (z) => base - (snap.flipped ? mesh.length - z : z) * snap.sz * y;
  const X = (r) => W / 2 + r * snap.sr * xScale;
  const rect = (r0, r1, z0, z1, fill) => svg('rect', { x: X(r0), y: Math.min(Z(z0), Z(z1)), width: X(r1) - X(r0) + 0.5, height: Math.abs(Z(z1) - Z(z0)) + 0.5, fill });
  mesh.cells.forEach((c, i) => {
    const fill = color(i);
    box.append(rect(c.r0, c.r1, c.z0, c.z1, fill), rect(-c.r1, -c.r0, c.z0, c.z1, fill));
  });
  mesh.bounds.forEach((bound, j) => {
    const fill = crust(j);
    if (!fill) return;
    const c = mesh.cells[bound.cell];
    if (bound.side === 'side') {
      for (const at of [X(mesh.radius) - 4, X(-mesh.radius)]) box.append(svg('rect', { x: at, y: Math.min(Z(c.z0), Z(c.z1)), width: 4, height: Math.abs(Z(c.z1) - Z(c.z0)) + 0.5, fill }));
    } else {
      const edge = bound.side === 'top' ? mesh.length : 0;
      const at = Z(edge) - (Z(edge) < Z(mesh.length / 2) ? 0 : 4);
      for (const [r0, r1] of [[c.r0, c.r1], [-c.r1, -c.r0]]) box.append(svg('rect', { x: X(r0), y: at, width: X(r1) - X(r0) + 0.5, height: 4, fill }));
    }
  });
  // The size it started at.
  box.append(svg('rect', { x: W / 2 - mesh.radius * xScale, y: base - mesh.length * y, width: 2 * mesh.radius * xScale, height: mesh.length * y, class: 'outline start' }));
  if (y > xScale * 1.05) box.append(svg('text', { x: W - 8, y: 9, class: 'axis', 'text-anchor': 'end' }, `height stretched ${Math.round(y / xScale)}×`));
  if (snap.pan) {
    for (let i = 0; i < 12; i++) {
      const share = Math.abs(i - 5.5) / 5.5;
      box.append(svg('rect', { x: 4 + i * 26, y: base + 3, width: 26.5, height: 8, fill: heatColor(snap.pan.centre + (snap.pan.edge - snap.pan.centre) * share ** 2) }));
    }
    box.append(svg('text', { x: W / 2, y: H - 2, class: 'axis', 'text-anchor': 'middle' }, `pan ${units.temp(snap.pan.centre)} under the food`));
  }
  return box;
}

/** A time slider plus whatever belongs to the moment it is on. */
export function timeline({ times, at = times.at(-1), draw, panel }) {
  let start = 0;
  times.forEach((t, i) => {
    if (Math.abs(t - at) < Math.abs(times[start] - at)) start = i;
  });
  const box = h('div', {});
  const show = (i) => {
    draw(i);
    fill(box, ...[panel?.(times[i], i)].flat());
  };
  return h('div', { class: 'timeline' }, scrubber(times, show, start), box);
}

/** The controls a cook has at one moment, and the changes already made. */
export function changeBox({ time, title, rows = [], buttons = [], changes = [], onRemove, note }) {
  return h('div', { class: 'change-box' },
    h('h3', {}, title ?? `Change it from ${duration(time)}`),
    h('p', { class: 'muted' }, note ?? 'Slide the time, then change something. Everything before that moment stays as it was.'),
    ...rows,
    buttons.length ? h('div', { class: 'actions' }, ...buttons) : null,
    changes.length ? h('ul', { class: 'change-list' }, ...changes.map((c) => h('li', {}, h('span', {}, c.text), h('button', { type: 'button', class: 'quiet', 'aria-label': `Undo: ${c.text}`, onclick: () => onRemove(c.change) }, 'Undo')))) : null);
}

/** A time slider with play, driving whatever draws a frame. */
export function scrubber(times, draw, start = times.length - 1) {
  let index = start;
  let timer = null;
  const input = h('input', { type: 'range', min: 0, max: times.length - 1, step: 1, 'aria-label': 'Time into the cook' });
  const out = h('output', {});
  const play = h('button', { type: 'button', class: 'play' }, 'Play');
  const show = (i) => {
    index = i;
    input.value = i;
    out.textContent = duration(times[i]);
    draw(i);
  };
  const stop = () => {
    clearInterval(timer);
    timer = null;
    play.textContent = 'Play';
  };
  play.addEventListener('click', () => {
    if (timer) return stop();
    if (index >= times.length - 1) show(0);
    play.textContent = 'Pause';
    timer = setInterval(() => {
      if (!input.isConnected || index >= times.length - 1) return stop();
      show(Math.min(index + Math.max(1, Math.round(times.length / 80)), times.length - 1));
    }, 70);
  });
  input.addEventListener('input', () => {
    stop();
    show(Number(input.value));
  });
  show(index);
  return h('div', { class: 'scrubber' }, play, input, out);
}

let waiting = 0;
let flag = null;

/** Run slow work after the screen has had a chance to say it is working. */
export function working(node, run) {
  node.classList.add('busy');
  if (!waiting++) document.body.append((flag = h('div', { class: 'cooking', role: 'status' }, 'Cooking…')));
  requestAnimationFrame(() => setTimeout(() => {
    try {
      run();
    } catch (error) {
      console.error(error);
      toast('Something went wrong in that run');
    } finally {
      node.classList.remove('busy');
      if (!--waiting) flag.remove();
    }
  }, 0));
}

/**
 * The bar along the bottom of a bench: the last result in a few words, and the
 * button that cooks. It says so when the settings no longer match the result.
 */
export function actionBar({ label, controls, inputs, onRun, results }) {
  const summary = h('button', { type: 'button', class: 'quiet summary', onclick: () => results.scrollIntoView({ behavior: 'smooth' }) }, 'Cooking…');
  const button = h('button', { type: 'button', class: 'primary cook', onclick: onRun }, label);
  const node = h('div', { class: 'bar-run' }, summary, button);
  let cooked = null;
  let text = '';
  const check = () => setTimeout(() => {
    const stale = cooked != null && JSON.stringify(inputs()) !== cooked;
    node.classList.toggle('stale', stale);
    results.classList.toggle('old', stale);
    summary.textContent = stale ? 'Settings changed' : text;
    button.textContent = stale ? `${label} again` : label;
  }, 0);
  for (const type of ['input', 'change', 'click']) controls.addEventListener(type, check);
  return {
    node,
    check,
    /** The result on screen now belongs to these inputs. */
    done(words) {
      cooked = JSON.stringify(inputs());
      text = words;
      check();
    },
  };
}
