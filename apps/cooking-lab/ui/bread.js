// The bread bench.

import { h, svg, units, duration, percent, slider, chips, fact, card, lineChart, timeline, changeBox, working, actionBar, toast, heatColor, runningPeaks, fill } from './kit.js';
import { makeBread, bakingAt, BASIC } from '../models/bread.js';
import { crustColor, browned } from '../models/cook.js';

const copy = (x) => JSON.parse(JSON.stringify(x));

const describeChange = (c) => `at ${duration(c.at * 60)} ${c.key === 'oven' ? `oven to ${units.dial(c.value)}` : c.value ? 'steam on' : 'steam off'}`;

export function describeBread(r) {
  return [`${r.water}% water`, `${r.salt}% salt`, `${r.yeast}% yeast`, r.fast ? 'high-speed mixing' : `${r.knead} min kneading`,
    `rise ${duration(r.rise * 60)} + proof ${duration(r.proof * 60)} at ${units.dial(r.riseTemp)}`,
    `bake ${duration(r.minutes * 60)} at ${units.dial(r.oven)}${r.steam ? ' with steam' : ''}`,
    ...(r.changes ?? []).map(describeChange)].join(', ');
}

/** A seeded scatter, so the same loaf always draws the same holes. */
function scatter(seed) {
  let a = seed;
  return () => {
    a = (a * 1103515245 + 12345) % 2147483648;
    return a / 2147483648;
  };
}

/** The loaf cut across: crust, crumb and holes. */
export function loafView(b) {
  const scale = 190 / 0.16;
  const tall = Math.min(Math.max(b.height * scale, 24), 130);
  const wide = Math.min(2 * b.radius * Math.sqrt(b.volume / b.proofed) * scale * 1.25, 250);
  const x = 150 - wide / 2;
  const base = 140;
  const path = (inset) => `M${x + inset} ${base - inset} C${x - wide * 0.08 + inset} ${base - tall * 1.3 + inset} ${x + wide * 1.08 - inset} ${base - tall * 1.3 + inset} ${x + wide - inset} ${base - inset} Z`;
  const crust = crustColor(Math.max(b.color, 0.06));
  const crustPx = Math.max(b.crustThickness * scale, 2.5);
  const raw = b.corePeak < 85;
  const box = svg('svg', { viewBox: '0 0 300 150', class: 'section', role: 'img', 'aria-label': `Loaf cut open: ${b.texture}, crumb ${b.crumb}, crust ${b.colorWords}` },
    svg('path', { d: path(0), fill: crust }),
    svg('path', { d: path(crustPx), fill: raw ? '#e3d3a6' : '#f4e7c3' }));
  const random = scatter(Math.round(b.volume * 1000) + b.recipe.water);
  const count = Math.round(60 + 80 * b.open);
  const midY = base - tall * 0.45;
  for (let i = 0; i < count; i++) {
    const angle = random() * Math.PI * 2;
    const far = Math.sqrt(random()) * 0.82;
    const cx = 150 + Math.cos(angle) * far * (wide / 2);
    const cy = midY + Math.sin(angle) * far * tall * 0.42;
    const size = (0.6 + random() ** 3 * 7 * b.open) * Math.min(tall / 90, 1.2);
    box.append(svg('ellipse', { cx, cy, rx: size, ry: size * (0.6 + random() * 0.3), fill: '#d9c48e' }));
  }
  if (raw) box.append(svg('ellipse', { cx: 150, cy: midY + tall * 0.08, rx: wide * 0.22, ry: tall * 0.2, fill: '#cbb888', opacity: 0.9 }));
  box.append(svg('line', { x1: 0, x2: 300, y1: base + 3, y2: base + 3, class: 'tray' }));
  return box;
}

const verdict = (b) => h('div', { class: 'facts' },
  fact('Proofed to', `${b.proofed.toFixed(1)}× the dough`),
  fact('Loaf', `${b.volume.toFixed(1)}× the dough`),
  fact('Height', units.length(b.height)),
  fact('Crumb', b.texture),
  fact('Middle', `${b.crumb} (${units.temp(b.corePeak)})`),
  fact('Crust', `${b.colorWords}, ${(b.crustThickness * 1000).toFixed(1)} mm`),
  fact('Weight lost', percent(b.weightLost)),
  fact('Gluten strength', percent(b.gluten)));

export function mountBread({ root, state, save }) {
  state.bread ??= { recipe: copy(BASIC), kept: null };
  const s = state.bread;
  const controls = h('div', { class: 'controls' });
  const results = h('div', { class: 'results' });
  const bar = actionBar({ label: 'Make the loaf', controls, results, inputs: () => s.recipe, onRun: () => { s.time = null; s.previous = null; s.recipe.changes = []; run(true); } });
  root.classList.add('split');
  root.append(controls, results, bar.node);

  function drawControls() {
    const r = s.recipe;
    const range = (key, label, min, max, step, format) => slider({ label, value: r[key], min, max, step, format, onChange: (v) => (r[key] = v) });
    const grams = (pct) => `${pct}% (${Math.round(5 * pct)} g)`;
    controls.replaceChildren(
      card('Dough, for 500 g flour',
        h('p', { class: 'muted' }, 'Bakers measure everything as a share of the flour.'),
        range('water', 'Water (hydration)', 50, 90, 1, grams),
        range('salt', 'Salt', 0, 4, 0.1, grams),
        range('yeast', 'Instant yeast', 0, 3, 0.1, grams),
        chips({ label: 'Mixing', value: r.fast, options: [[false, 'By hand'], [true, 'High-speed (Chorleywood)']], onChange: (v) => (r.fast = v) }),
        range('knead', 'Kneading by hand', 0, 20, 1, (v) => `${v} min`)),
      card('Fermenting',
        range('riseTemp', 'Dough temperature', 38, 110, 1, (v) => units.dial(v)),
        range('rise', 'First rise', 0, 960, 15, (v) => duration(v * 60)),
        range('proof', 'Proof after shaping', 0, 300, 5, (v) => duration(v * 60))),
      card('Baking',
        range('oven', 'Oven', 325, 525, 5, (v) => units.dial(v)),
        range('minutes', 'Bake time', 10, 60, 1, (v) => `${v} min`),
        chips({ label: 'Steam for the first 12 minutes', value: r.steam, options: [[true, 'Steam'], [false, 'Dry']], onChange: (v) => (r.steam = v) })));
  }

  function run(scroll) {
    working(results, () => {
      const key = JSON.stringify(s.recipe);
      const b = s.cache?.key === key ? s.cache.b : makeBread(copy(s.recipe));
      s.cache = { key, b };
      draw(b);
      bar.done(`${b.crumb}, ${b.colorWords.toLowerCase()} crust`);
      if (scroll) results.scrollIntoView({ behavior: 'smooth' });
    });
  }

  // What a baker can do at a moment with the loaf in the oven.
  function controlsAt(b, time) {
    const r = s.recipe;
    const minute = Math.round((time / 60) * 2) / 2;
    const list = (r.changes ?? []).map((change) => ({ change, text: describeChange(change) }));
    const onRemove = (change) => {
      r.changes = r.changes.filter((x) => x !== change);
      again(b, time);
    };
    if (minute >= r.minutes - 0.2) {
      return changeBox({
        title: time > r.minutes * 60 + 1 ? 'Out of the oven' : 'Coming out now',
        note: 'Slide back to change the oven or the steam, or to take the loaf out early.',
        buttons: [h('button', { type: 'button', onclick: () => { r.minutes += 5; drawControls(); again(b, time); } }, 'Bake 5 minutes longer')],
        changes: list, onRemove,
      });
    }
    const now = bakingAt(r, minute);
    const change = (key, value) => {
      r.changes = (r.changes ?? []).filter((x) => !(x.key === key && Math.abs(x.at - minute) < 0.4));
      r.changes.push({ at: minute, key, value });
      again(b, time);
    };
    return changeBox({
      time,
      rows: [
        slider({ label: 'Oven', value: now.oven, min: 300, max: 525, step: 5, format: (v) => units.dial(v), onChange: (v) => change('oven', v) }),
        chips({ label: 'Steam', value: now.steam, options: [[true, 'Steam on'], [false, 'Dry']], onChange: (v) => change('steam', v) }),
      ],
      buttons: minute >= 5 ? [h('button', { type: 'button', onclick: () => { r.minutes = minute; r.changes = (r.changes ?? []).filter((x) => x.at < r.minutes); drawControls(); again(b, time); } }, 'Take it out here')] : [],
      changes: list, onRemove,
    });
  }

  function again(b, time) {
    s.time = time;
    s.previous = b.result.snaps.map((x) => [x.t, x.temps[b.result.mesh.centre]]);
    run(false);
  }

  function draw(b) {
    const { snaps, mesh } = b.result;
    const peaks = runningPeaks(b.result);
    const rings = h('div', { class: 'frame' });
    const note = h('p', { class: 'readout' });
    const bakeEnd = b.recipe.minutes * 60;
    const row = Math.floor(mesh.nz / 2);
    const centre = mesh.centre;
    const drawRings = (i) => {
      const snap = snaps[i];
      const box = svg('svg', { viewBox: '0 0 160 160', class: 'section round', role: 'img', 'aria-label': 'Slice across the loaf while baking' });
      // Drawn so the loaf grows as it springs.
      const scale = 70 / (mesh.radius * snaps.at(-1).sr);
      for (let j = mesh.nr - 1; j >= 0; j--) {
        const cell = mesh.id(j, row);
        const peak = peaks[i][cell];
        const color = snap.temps[cell] > 0 && peak < 55 ? '#d9c58f' : peak < 72 ? '#e8d9a8' : peak < 93 ? '#f0e2b8' : '#f7ecca';
        const skin = j === mesh.nr - 1 ? browned(85, snap.brown.side) : 0;
        const share = Math.max(skin, browned(85, snap.brown.cells[cell]));
        box.append(svg('circle', { cx: 80, cy: 80, r: mesh.cells[cell].r1 * snap.sr * scale, fill: share > 0.04 ? crustColor(share) : snap.water[cell] < 0.15 ? '#dcb873' : color }));
      }
      const outer = mesh.radius * snap.sr * scale;
      const skin = browned(85, snap.brown.side);
      if (skin > 0.04) box.append(svg('circle', { cx: 80, cy: 80, r: outer - 2, fill: 'none', stroke: crustColor(skin), 'stroke-width': 4 }));
      box.append(svg('circle', { cx: 80, cy: 80, r: outer + 3, fill: 'none', stroke: heatColor(snap.surfaceSide), 'stroke-width': 2 }));
      rings.replaceChildren(box);
      const core = snap.temps[centre];
      const events = core < 55 ? 'Yeast still working, gas expanding.' : core < 72 ? 'Yeast has died and starch is swelling: the crumb is setting.' : core < 93 ? 'Crumb set, still moist and a little gummy.' : 'Baked through.';
      note.textContent = `${snap.t > bakeEnd ? 'Cooling' : 'Baking'}: middle ${units.temp(core)}, surface ${units.temp(snap.surfaceSide)}${snap.chamber != null ? `, oven air ${units.temp(snap.chamber)}${b.result.program[snap.stage].settings?.steam ? ' with steam' : ''}` : ''}. ${events}`;
      chart.mark(snap.t);
    };
    const chart = lineChart({
      label: 'Loaf temperature over time',
      series: [
        { name: 'Surface', cls: 'hot', points: snaps.map((x) => [x.t, x.surfaceSide]) },
        { name: 'Middle', cls: 'core', points: snaps.map((x) => [x.t, x.temps[centre]]) },
        ...(s.previous ? [{ name: 'Middle before your change', cls: 'ghost', points: s.previous }] : []),
      ],
      xFormat: duration, yFormat: (v) => units.temp(v), vlines: b.result.program.slice(0, -1).reduce((out, st) => [...out, (out.at(-1) ?? 0) + st.seconds], []),
      hlines: [{ y: 93, label: 'baked through' }, { y: 56, label: 'yeast dies' }],
    });
    const title = `${b.crumb} loaf: ${b.texture.toLowerCase()}`;
    const live = timeline({ times: snaps.map((x) => x.t), at: s.time ?? snaps.at(-1).t, draw: drawRings, panel: (time) => controlsAt(b, time) });
    fill(results,
      card(title, h('p', { class: 'note-line' }, b.proofWords), loafView(b), verdict(b)),
      card('Watch it bake', rings, note, live, chart),
      card('The ideas at work', h('ul', { class: 'insights' },
        h('li', {}, `Yeast eats sugar and breathes out gas. It is fastest near ${units.temp(32)}, slows in the cold and dies around ${units.temp(56)}.`),
        h('li', {}, 'Gluten, the protein net made when flour gets wet, traps the gas. Kneading builds it, and so does time in a wet dough.'),
        h('li', {}, 'Salt slows the yeast. Leave it out and the dough races, then weakens.'),
        h('li', {}, 'In the oven the loaf grows until the crumb and crust set. Steam keeps the skin soft a little longer, and condenses on it while it is still cool.'),
        h('li', {}, `The crust can brown only once it is dry. The inside stays near or below ${units.temp(100)} the whole time.`),
        h('li', {}, 'In the real world: the Chorleywood process (England, 1961) mixes dough at high speed for about three minutes instead of fermenting it for hours.'),
        h('li', { class: 'muted' }, 'Heat, water and crust depth are calculated. Rising, gluten and crumb are a simplified model. Crust color comes from measured bread browning.'))),
      s.kept ? card('Side by side', h('div', { class: 'pair' }, ...[s.kept, b].map((x, i) => h('div', {}, h('p', {}, h('b', {}, i ? 'Now: ' : 'Kept: '), describeBread(x.recipe)), loafView(x), verdict(x))))) : null,
      h('div', { class: 'actions' },
        h('button', { type: 'button', onclick: () => { s.kept = b; toast('Kept. Change something and bake again.'); draw(b); } }, 'Keep to compare'),
        h('button', { type: 'button', onclick: () => save({ kind: 'bread', title, input: b.recipe, lines: [describeBread(b.recipe), `${b.proofWords}. ${b.crumb}, crust ${b.colorWords.toLowerCase()}`] }) }, 'Save to notebook')));
  }

  drawControls();
  run(false);
}
