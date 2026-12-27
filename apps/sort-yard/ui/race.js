// The race: the same row for every crane, a shared clock, and then the yard
// grown until the difference between the methods cannot be missed.
import { SORTS, runSort, makeShape, SHAPES } from '../core/sorts.js';
import { h, s, player, drawBars, num, buzz } from './parts.js';

const MAX = { square: 8192, between: 65536, nlogn: 65536, linear: 65536 };
const SIZES = [8, 16, 32, 64, 128, 256, 512, 1024, 2048, 4096, 8192, 16384, 32768, 65536];
const SERIES = ['s0', 's1', 's2', 's3'];

export const settings = { picked: ['bubble', 'insertion', 'merge', 'quick'], n: 64, shape: 'random', weigh: 1, move: 1 };

// How the cost grows: the multiplier for one doubling, measured from the last two sizes.
export function doubling(points) {
  if (points.length < 2) return null;
  // Measured across the last two doublings, so one lucky row cannot sway it.
  const a = points[Math.max(0, points.length - 3)];
  const b = points[points.length - 1];
  return (b.cost / a.cost) ** (1 / Math.log2(b.n / a.n));
}

// Stretch a measured cost to a million containers, using the growth it showed.
export function million(points) {
  const factor = doubling(points);
  if (!factor) return null;
  const last = points[points.length - 1];
  const f = factor > 3 ? (n) => n * n : factor > 2.06 ? (n) => n * Math.log2(n) : (n) => n;
  return (last.cost * f(1e6)) / f(last.n);
}

export function howLong(seconds) {
  const units = [['years', 31557600], ['days', 86400], ['hours', 3600], ['minutes', 60]];
  for (const [name, size] of units) if (seconds >= size * 2) return `${num(seconds / size)} ${name}`;
  return `${num(seconds)} seconds`;
}

// Small rows are averaged over three shuffles; big ones barely vary.
export function measureAt(id, n, shape, price) {
  const seeds = n <= 4096 ? [2, 3, 4] : [2];
  let weighings = 0;
  let moves = 0;
  for (const seed of seeds) {
    const y = runSort(id, makeShape(shape, n, seed));
    weighings += (y.compares + y.reads) / seeds.length;
    moves += y.writes / seeds.length;
  }
  return { n, cost: weighings * price.weigh + moves * price.move, weighings: Math.round(weighings), moves: Math.round(moves) };
}

export function mountRace(root, { clock = requestAnimationFrame } = {}) {
  let run = 0;
  const lanes = h('div', { class: 'lanes-race' });
  const growth = h('div', { class: 'growth' });

  const chips = h('div', { class: 'chips', role: 'group', 'aria-label': 'Cranes, up to four' },
    ...Object.entries(SORTS).map(([id, sort]) => h('button', {
      type: 'button', class: 'chip', 'data-id': id, 'aria-pressed': String(settings.picked.includes(id)),
      onclick: () => {
        const at = settings.picked.indexOf(id);
        if (at >= 0) settings.picked.splice(at, 1);
        else settings.picked.push(id);
        while (settings.picked.length > 4) settings.picked.shift();
        for (const b of chips.children) b.setAttribute('aria-pressed', String(settings.picked.includes(b.dataset.id)));
        reset();
      },
    }, sort.name)));

  const range = (label, min, max, value, show, set) => {
    const out = h('b', {}, show(value));
    const input = h('input', { type: 'range', min, max, step: 1, value, 'aria-label': label, oninput: () => { set(Number(input.value)); out.textContent = show(Number(input.value)); reset(); } });
    return h('label', { class: 'slider' }, h('span', {}, label, ' ', out), input);
  };
  const sizes = [8, 16, 32, 64, 128, 256];
  const shapes = h('select', { 'aria-label': 'Starting row', onchange: () => { settings.shape = shapes.value; reset(); } },
    ...Object.entries(SHAPES).map(([v, name]) => h('option', { value: v, selected: v === settings.shape }, name)));

  const field = () => h('p', { class: 'label' }, `${settings.n} containers, ${SHAPES[settings.shape].toLowerCase()}. Who finishes first?`);
  const heading = h('div', {});

  function reset() {
    run++;
    heading.replaceChildren(field());
    const start = makeShape(settings.shape, settings.n, 2);
    lanes.replaceChildren(...settings.picked.map((id) => {
      const canvas = h('canvas', { class: 'bars', 'aria-hidden': 'true' });
      const info = h('p', { class: 'muted' }, SORTS[id].how);
      const place = h('span', { class: 'place' });
      const node = h('div', { class: 'lane-race', 'data-id': id }, h('header', {}, h('b', {}, SORTS[id].name), place), canvas, info);
      return node;
    }));
    for (const node of lanes.children) drawBars(node.querySelector('canvas'), start, settings.n);
    drawGrowth([]);
  }

  function race(skip = false) {
    reset();
    if (!settings.picked.length) return;
    const mine = run;
    const start = makeShape(settings.shape, settings.n, 2);
    const price = { weigh: settings.weigh, move: settings.move };
    const racers = settings.picked.map((id, k) => {
      const node = lanes.children[k];
      return { id, p: player(start, runSort(id, start, { trace: true }), price), canvas: node.querySelector('canvas'), info: node.querySelector('p'), place: node.querySelector('.place'), done: false };
    });
    const totals = racers.map((f) => f.p.total);
    // The fastest finishes in about three seconds, the slowest in no more than twenty.
    const speed = Math.max(Math.min(...totals) / 3, Math.max(...totals) / 20, 4);
    let time = skip ? Infinity : 0;
    let last = performance.now();
    let places = 0;
    const tick = (now) => {
      if (mine !== run || !lanes.isConnected) return;
      time += (Math.min(100, now - last) / 1000) * speed;
      last = now;
      for (const f of [...racers].sort((a, b) => a.p.total - b.p.total)) {
        f.p.to(time);
        drawBars(f.canvas, f.p.values, settings.n, f.p.hot, f.p.put, f.p.finished);
        f.info.textContent = `${num(f.p.weighings)} weighings · ${num(f.p.moves)} moves · crane time ${num(f.p.time)}`;
        if (f.p.finished && !f.done) {
          f.done = true;
          f.place.textContent = ['1st', '2nd', '3rd', '4th'][places++];
          buzz(12);
        }
      }
      if (racers.some((f) => !f.done)) clock(tick);
    };
    clock(tick);
  }

  // ----- the growing yard -----
  function chart(series, loglog) {
    const all = series.flatMap((x) => x.points);
    if (!all.length) return null;
    const W = 340;
    const H = 200;
    const pad = { l: 40, r: 8, t: 8, b: 22 };
    const nMax = Math.max(...all.map((p) => p.n));
    const cMax = Math.max(...all.map((p) => p.cost));
    const cMin = Math.min(...all.map((p) => p.cost));
    const x = (n) => pad.l + (W - pad.l - pad.r) * (loglog ? Math.log2(n / 8) / Math.log2(Math.max(2, nMax / 8)) : n / nMax);
    const y = (c) => H - pad.b - (H - pad.t - pad.b) * (loglog ? Math.log(c / cMin) / Math.log(Math.max(2, cMax / cMin)) : c / cMax);
    const short = (v) => (v >= 1e9 ? `${+(v / 1e9).toPrecision(2)}B` : v >= 1e6 ? `${+(v / 1e6).toPrecision(2)}M` : v >= 1e3 ? `${+(v / 1e3).toPrecision(2)}k` : String(Math.round(v)));
    return s('svg', { class: 'chart', viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': 'Cost against number of containers' },
      s('path', { class: 'axis', d: `M${pad.l} ${pad.t} V${H - pad.b} H${W - pad.r}` }),
      s('text', { x: pad.l - 4, y: pad.t + 8, class: 'r' }, short(cMax)),
      s('text', { x: pad.l - 4, y: H - pad.b, class: 'r' }, short(loglog ? cMin : 0)),
      s('text', { x: pad.l, y: H - 6 }, loglog ? '8' : '0'),
      s('text', { x: W - pad.r, y: H - 6, class: 'r' }, `${short(nMax)} containers`),
      ...series.map((line, k) => s('g', { class: SERIES[k] },
        s('polyline', { points: line.points.map((p) => `${x(p.n).toFixed(1)},${y(p.cost).toFixed(1)}`).join(' ') }),
        ...line.points.map((p) => s('circle', { cx: x(p.n), cy: y(p.cost), r: 2 })))));
  }

  let loglog = true;
  let measured = [];
  let guessed = false;
  function drawGrowth(series, busy = false) {
    measured = series;
    const table = series.length && !busy ? h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, 'Crane'), h('th', {}, 'Each doubling'), h('th', {}, 'A million containers'))),
      h('tbody', {}, ...series.map((line, k) => h('tr', {}, h('td', {}, h('i', { class: `key ${SERIES[k]}` }), SORTS[line.id].name),
        h('td', {}, `×${doubling(line.points).toFixed(1)}`), h('td', {}, howLong(million(line.points))))))) : null;
    growth.replaceChildren(...[
      h('h2', {}, 'Grow the yard'),
      guessed ? null : guess(),
      h('div', { class: 'controls' },
        h('button', { type: 'button', class: 'primary', disabled: busy || !settings.picked.length, onclick: grow }, busy ? 'Measuring…' : 'Measure up to thousands'),
        series.length ? h('button', { type: 'button', class: 'chip', 'aria-pressed': String(loglog), onclick: () => { loglog = !loglog; drawGrowth(measured); } }, 'Doubling scale') : null),
      series.length ? chart(series, loglog) : null,
      series.length ? h('p', { class: 'muted small' }, loglog ? 'On a doubling scale a straight line’s steepness is its growth: n² climbs twice as steeply as n.' : 'On a plain scale the n² methods leave the rest flat on the floor.') : null,
      table,
      table ? h('p', { class: 'muted small' }, 'Measured on real runs. “A million containers” stretches the largest run by the growth it showed, at one unit of crane time a second. It is an estimate.') : null,
    ].filter(Boolean));
  }

  function guess() {
    const at = measureAt('insertion', 64, 'random', { weigh: 1, move: 0 }).weighings;
    const next = measureAt('insertion', 128, 'random', { weigh: 1, move: 0 }).weighings;
    const out = h('p', { class: 'muted', role: 'status' });
    return h('div', { class: 'card' },
      h('p', {}, `Guess first. Insertion sort needed ${num(at)} weighings for 64 shuffled containers. How many for 128?`),
      h('div', { class: 'chips' }, ...[1, 2, 3, 4].map((k) => h('button', { type: 'button', class: 'chip', onclick: () => {
        // Real rows land a little under or over; the law they follow is four.
        const right = k === 4;
        out.textContent = `These rows took ${num(next)}, ×${(next / at).toFixed(1)}. ${right ? 'You saw it: about ×4.' : 'Twice the containers means twice as many to place, each walking twice as far: about ×4.'}`;
      } }, `about ${num(at * k)}`))),
      out);
  }

  function grow() {
    guessed = true;
    const mine = ++run;
    const price = { weigh: settings.weigh, move: settings.move };
    const series = settings.picked.map((id) => ({ id, points: [] }));
    // One measurement per turn, so the screen stays responsive on a phone.
    const todo = [];
    for (const n of SIZES) {
      for (const line of series) {
        if (n <= MAX[SORTS[line.id].growth]) todo.push([line, n]);
      }
    }
    drawGrowth(series, true);
    const step = () => {
      if (mine !== run || !growth.isConnected) return;
      const next = todo.shift();
      if (!next) return drawGrowth(series);
      const [line, n] = next;
      line.points.push(measureAt(line.id, n, settings.shape, price));
      drawGrowth(series, true);
      setTimeout(step, 0);
    };
    setTimeout(step, 30);
  }

  root.replaceChildren(h('div', { class: 'race' },
    h('p', { class: 'brief' }, 'Same containers for every crane.'),
    h('details', { class: 'settings' }, h('summary', {}, 'Change the cranes and the cargo'),
    chips,
    h('div', { class: 'dials' },
      range('Containers', 0, sizes.length - 1, sizes.indexOf(settings.n), (i) => sizes[i], (i) => (settings.n = sizes[i])),
      h('label', { class: 'slider' }, h('span', {}, 'Starting row'), shapes),
      range('Time to weigh', 1, 20, settings.weigh, (v) => v, (v) => (settings.weigh = v)),
      range('Time to move', 1, 20, settings.move, (v) => v, (v) => (settings.move = v)))),
    h('div', { class: 'controls' },
      h('button', { type: 'button', class: 'primary', onclick: () => race() }, 'Race'),
      h('button', { type: 'button', class: 'tonal', onclick: () => race(true) }, 'Skip to the finish')),
    heading,
    lanes,
    growth));
  reset();
}
