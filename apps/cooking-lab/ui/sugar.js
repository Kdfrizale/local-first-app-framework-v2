// The sugar pot and the soup pot.

import { h, units, duration, percent, slider, chips, fact, card, lineChart, timeline, changeBox, working, svg, fill } from './kit.js';
import { cookSugar, stageAt, POT, STAGES, syrupBoils } from '../models/sugar.js';
import { cookSoup, SOUP } from '../models/pot.js';
import { fToC, airPressure, boilingPointAt } from '../engine/props.js';

const copy = (x) => JSON.parse(JSON.stringify(x));
const ALTITUDES = [[0, 'Sea level'], [1524, '5,000 ft'], [2286, '7,500 ft'], [3048, '10,000 ft']];
const liters = (l) => (units.metric ? `${l.toFixed(2)} L` : `${(l * 1.05669).toFixed(2)} qt`);

export function mountSugar({ root, state, save }) {
  state.sugar ??= copy(POT);
  const p = state.sugar;
  const controls = h('div', { class: 'controls' });
  const results = h('div', { class: 'results' });
  root.classList.add('split');
  root.append(controls, results);
  let moment = null;
  const fresh = () => {
    p.changes = [];
    moment = null;
    run();
  };
  const range = (key, label, min, max, step, format) => slider({ label, value: p[key], min, max, step, format, onChange: (v) => { p[key] = v; fresh(); } });
  const add = (time, key, value) => {
    p.changes = (p.changes ?? []).filter((c) => !(c.key === key && Math.abs(c.at - time) < 3));
    p.changes.push({ at: Math.round(time), key, value });
    moment = time;
    run();
  };
  const changeText = (c) => `${duration(c.at)}: ${c.key === 'watts' ? `burner to ${c.value} W` : c.key === 'water' ? `add ${c.value} g water` : 'take it off the heat'}`;

  function live(s) {
    const view = h('p', { class: 'readout' });
    const chart = lineChart({
      label: 'Syrup temperature over time',
      series: [{ name: 'Syrup', cls: 'hot', points: s.track.map((x) => [x.t, x.temp]) }],
      xFormat: duration, yFormat: (v) => units.temp(v),
      hlines: [{ y: fToC(p.pull), label: 'take off' }],
    });
    const drop = 212 - syrupBoils(0, p.altitude);
    const panel = (time) => changeBox({
      time,
      rows: [slider({ label: 'Burner heat into the pan', value: s.track.findLast((x) => x.t <= time).watts, min: 300, max: 2000, step: 100, format: (v) => `${v} W`, onChange: (v) => add(time, 'watts', v) })],
      buttons: [
        h('button', { type: 'button', onclick: () => add(time, 'water', 50) }, 'Splash in 50 g water'),
        h('button', { type: 'button', onclick: () => add(time, 'off', true) }, 'Take it off here'),
      ],
      changes: (p.changes ?? []).map((change) => ({ change, text: changeText(change) })),
      onRemove: (change) => { p.changes = p.changes.filter((c) => c !== change); moment = time; run(); },
    });
    const times = s.track.map((x) => x.t);
    const draw = (i) => {
      const x = s.track[i];
      const stage = stageAt((x.temp * 9) / 5 + 32 + drop);
      view.textContent = `Syrup ${units.temp(x.temp)}, ${percent(x.share)} sugar, ${Math.round(x.water)} g water left. ${stage ? `Stage now: ${stage.name.toLowerCase()}.` : 'Still a thin syrup.'}`;
      chart.mark(x.t);
    };
    return card('Slide through the boil', view, timeline({ times, at: moment ?? times.at(-1), draw, panel }), chart);
  }

  function drawControls() {
    controls.replaceChildren(card('Sugar and water in a pan',
      range('sugar', 'Sugar', 100, 1000, 25, (v) => `${v} g`),
      range('water', 'Water', 25, 600, 25, (v) => `${v} g`),
      range('watts', 'Burner heat into the pan', 300, 2000, 100, (v) => `${v} W`),
      chips({ label: 'Take it off at', value: p.pull, options: [[232, 'Thread'], [238, 'Soft ball'], [247, 'Firm ball'], [258, 'Hard ball'], [285, 'Soft crack'], [305, 'Hard crack'], [330, 'Light caramel'], [342, 'Dark caramel']], onChange: (v) => { p.pull = v; drawControls(); fresh(); } }),
      range('pull', 'Or set the thermometer exactly', 215, 360, 1, (v) => units.dial(v)),
      chips({ label: 'Altitude', value: p.altitude, options: ALTITUDES, onChange: (v) => { p.altitude = v; fresh(); } })));
  }

  function run() {
    working(results, () => {
      const s = cookSugar(p);
      const stage = s.stage;
      const title = stage ? `${stage.name}: ${stage.use.toLowerCase()}` : 'Still a thin syrup';
      fill(results,
        card(title,
          h('div', { class: 'facts' },
            fact('Took', duration(s.seconds)),
            fact('Pulled at', units.dial(s.pulledF)),
            fact('Kept climbing to', units.dial(s.peakF)),
            fact('Water left', `${Math.round(s.waterLeft)} g`),
            fact('Water boils here at', units.dial(syrupBoils(0, p.altitude)))),
          h('p', {}, 'While there is water to boil off, the syrup cannot get much hotter than its boiling point. As water leaves, the syrup gets more concentrated and that boiling point climbs. So the thermometer is really telling you how much water is left.'),
          p.altitude ? h('p', { class: 'note-line' }, `Up here every stage arrives at a lower reading. Subtract about ${units.metric ? Math.round((212 - syrupBoils(0, p.altitude)) / 1.8) : Math.round(212 - syrupBoils(0, p.altitude))}° from recipe temperatures.`) : null,
          p.pull >= 320 ? h('p', { class: 'note-line' }, 'Past 320 °F the water is essentially gone and the sugar itself breaks down into caramel. It moves fast: seconds matter.') : null),
        live(s),
        card('The stages', h('table', {}, h('tbody', {}, ...STAGES.map((st) => h('tr', { class: stage?.name === st.name ? 'now' : '' },
          h('th', {}, st.name), h('td', {}, st.to > 500 ? `${units.dial(st.from)} and up` : `${units.dial(st.from)} to ${units.dial(st.to)}`), h('td', {}, st.use))))),
          h('p', { class: 'muted' }, 'Stage temperatures at sea level, after the Exploratorium. The last part of the climb after you take the pan off is an estimate.')),
        h('div', { class: 'actions' }, h('button', { type: 'button', onclick: () => save({ kind: 'sugar', title: `Sugar to ${title.split(':')[0].toLowerCase()}`, input: copy(p), lines: [`${p.sugar} g sugar, ${p.water} g water, ${p.watts} W`, `Pulled at ${units.dial(s.pulledF)}, reached ${units.dial(s.peakF)} in ${duration(s.seconds)}`] }) }, 'Save to notebook')));
    });
  }

  drawControls();
  run();
}

/** A pot seen from the side, filled to the level left. */
export function potView(out) {
  const share = out.liters / out.input.liters;
  const level = 90 * share;
  const bubbles = out.finalTemp >= out.boil - 0.5 ? [[90, 20], [130, 34], [170, 16], [200, 40], [110, 48], [155, 52]] : [];
  return svg('svg', { viewBox: '0 0 300 120', class: 'section', role: 'img', 'aria-label': `Pot with ${percent(share)} of the liquid left` },
    svg('rect', { x: 60, y: 108 - level, width: 180, height: level, fill: '#d9a441', opacity: 0.75 }),
    ...bubbles.filter(([, y]) => y < level).map(([x, y]) => svg('circle', { cx: x, cy: 108 - y, r: 4, fill: '#fff', opacity: 0.8 })),
    svg('path', { d: 'M60 8 V108 H240 V8', class: 'outline', fill: 'none' }),
    svg('line', { x1: 60, x2: 240, y1: 18, y2: 18, class: 'ref-line' }),
    out.input.lid ? svg('line', { x1: 52, x2: 248, y1: 6, y2: 6, class: 'tray' }) : null);
}

export function mountSoup({ root, state, save }) {
  state.soup ??= copy(SOUP);
  const p = state.soup;
  const controls = h('div', { class: 'controls' });
  const results = h('div', { class: 'results' });
  root.classList.add('split');
  root.append(controls, results);
  let moment = null;
  const fresh = () => {
    p.changes = [];
    moment = null;
    run();
  };
  const range = (key, label, min, max, step, format) => slider({ label, value: p[key], min, max, step, format, onChange: (v) => { p[key] = v; fresh(); } });
  const add = (time, key, value) => {
    p.changes = (p.changes ?? []).filter((c) => !(c.key === key && Math.abs(c.at - time) < 30));
    p.changes.push({ at: Math.round(time), key, value });
    moment = time;
    run();
  };
  const changeText = (c) => `${duration(c.at)}: ${c.key === 'watts' ? `burner to ${c.value} W` : c.key === 'water' ? `add ${liters(c.value)} water` : c.value ? 'lid on' : 'lid off'}`;

  function live(out) {
    const view = h('div', {});
    const temp = lineChart({
      label: 'Pot temperature', series: [{ name: 'Liquid', cls: 'hot', points: out.track.map((x) => [x.t, x.temp]) }],
      xFormat: duration, yFormat: (v) => units.temp(v), hlines: [{ y: out.boil, label: 'boiling' }],
    });
    const level = lineChart({
      label: 'Liquid left', series: [{ name: 'Liquid left', cls: 'core', points: out.track.map((x) => [x.t, x.liters]) }],
      xFormat: duration, yFormat: liters, yMin: 0,
    });
    const times = out.track.map((x) => x.t);
    const draw = (i) => {
      const x = out.track[i];
      view.replaceChildren(potView({ ...out, liters: x.liters, finalTemp: x.temp, input: { ...out.input, lid: x.lid, liters: out.input.liters } }),
        h('p', { class: 'readout' }, `${units.temp(x.temp)}, ${liters(x.liters)} in the pot, burner ${x.watts} W, lid ${x.lid ? 'on' : 'off'}.`));
      temp.mark(x.t);
      level.mark(x.t);
    };
    const panel = (time) => {
      const x = out.track.findLast((y) => y.t <= time);
      return changeBox({
        time,
        rows: [
          slider({ label: 'Burner heat into the pot', value: x.watts, min: 0, max: 2500, step: 50, format: (v) => `${v} W`, onChange: (v) => add(time, 'watts', v) }),
          chips({ label: 'Lid', value: x.lid, options: [[false, 'Off'], [true, 'On']], onChange: (v) => add(time, 'lid', v) }),
        ],
        buttons: [h('button', { type: 'button', onclick: () => add(time, 'water', 0.5) }, `Add ${liters(0.5)} water`)],
        changes: (p.changes ?? []).map((change) => ({ change, text: changeText(change) })),
        onRemove: (change) => { p.changes = p.changes.filter((c) => c !== change); moment = time; run(); },
      });
    };
    return card('Slide through the cook', view, timeline({ times, at: moment ?? times.at(-1), draw, panel }), temp, level);
  }

  function run() {
    working(results, () => {
      const out = cookSoup(p);
      const title = out.boiledAt != null ? (out.rolling ? 'A rolling boil' : 'A simmer') : `Never boiled: ${units.temp(out.finalTemp)}`;
      results.replaceChildren(
        card(title,
          h('div', { class: 'facts' },
            fact('Boiled after', out.boiledAt != null ? duration(out.boiledAt) : 'never'),
            fact('Liquid left', liters(out.liters)),
            fact('Boiled away', percent(out.reduced)),
            fact('Salt', Number.isFinite(out.saltPerLiter) ? `${out.saltPerLiter.toFixed(1)} g per liter` : 'all crust'),
            out.collagen != null ? fact('Collagen to gelatin', `about ${percent(out.collagen)}`) : null,
            out.juiceLost != null ? fact('Juice out of the meat', `about ${percent(out.juiceLost)}`) : null,
            out.carrotSoft != null ? fact('Carrot softened', percent(out.carrotSoft)) : null),
          out.liters < 0.3 ? h('p', { class: 'safety bad' }, 'It boiled nearly dry.') : null,
          h('p', {}, 'A lid traps steam, and steam leaving an open pot carries off most of the heat. With the lid on it boils sooner and reduces far less. Turning a boiling pot up does not make it hotter, only emptier.'),
          p.salt > 0 ? h('p', { class: 'muted' }, 'Salt does not boil away, so it gets stronger as the soup reduces. Season at the end.') : null),
        live(out),
        h('div', { class: 'actions' }, h('button', { type: 'button', onclick: () => save({ kind: 'soup', title: `${title}, ${liters(out.liters)} left`, input: copy(p), lines: [`${liters(p.liters)}, ${p.watts} W, lid ${p.lid ? 'on' : 'off'}, ${duration(p.hours * 3600)}`, `Boiled away ${percent(out.reduced)}`] }) }, 'Save to notebook')));
    });
  }

  controls.replaceChildren(card('Stock or soup',
    range('liters', 'Water', 0.5, 8, 0.25, liters),
    range('watts', 'Burner heat into the pot', 150, 2500, 50, (v) => `${v} W`),
    range('hours', 'Time', 0.25, 8, 0.25, (v) => duration(v * 3600)),
    chips({ label: 'Lid', value: p.lid, options: [[false, 'Off'], [true, 'On']], onChange: (v) => { p.lid = v; fresh(); } }),
    range('width', 'Pot width', 14, 40, 1, (v) => units.length(v / 100)),
    range('salt', 'Salt', 0, 60, 1, (v) => `${v} g`),
    range('meat', 'Meat pieces', 0, 3, 0.25, (v) => (v ? units.length(v * 0.0254) : 'none')),
    range('carrot', 'Carrot pieces', 0, 2, 0.25, (v) => (v ? units.length(v * 0.0254) : 'none')),
    chips({ label: 'Altitude', value: p.altitude, options: ALTITUDES, onChange: (v) => { p.altitude = v; fresh(); } }),
    h('p', { class: 'muted' }, `Water boils at ${units.temp(boilingPointAt(airPressure(p.altitude)))} at this altitude.`)));
  run();
}
