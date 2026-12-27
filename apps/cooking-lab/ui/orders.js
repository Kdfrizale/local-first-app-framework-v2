// Orders for the bread, sugar and soup benches: change the recipe, call what
// will happen, run it, and read why from the run.

import { h, svg, units, percent, slider, chips, card, toast, fill } from './kit.js';
import { KITCHEN } from '../data/kitchen-orders.js';
import { starsFor } from '../data/cookie-course.js';
import { makeBread, BASIC } from '../models/bread.js';
import { cookSugar, POT, STAGES } from '../models/sugar.js';
import { cookSoup, SOUP } from '../models/pot.js';
import { loafView } from './bread.js';
import { potView } from './sugar.js';

const copy = (x) => JSON.parse(JSON.stringify(x));
const temps = (text) => (units.metric ? text.replace(/(\d+) to (\d+) °F/g, (_, a, b) => `${units.dial(Number(a))} to ${units.dial(Number(b))}`).replace(/(\d+) °F/g, (_, f) => units.dial(Number(f))) : text);
const quarts = (l) => (units.metric ? `${l.toFixed(1)} L` : `${(l * 1.05669).toFixed(1)} qt`);

/** The syrup's peak against the candy stages. */
function gauge(s) {
  const from = 220;
  const to = 340;
  const x = (f) => 10 + (300 * (Math.min(Math.max(f, from), to) - from)) / (to - from);
  return svg('svg', { viewBox: '0 0 320 70', class: 'section', role: 'img', 'aria-label': `Pulled at ${units.dial(s.pulledF)}, peaked at ${units.dial(s.peakF)}` },
    ...STAGES.filter((st) => st.from < to).map((st, i) => svg('rect', { x: x(st.from), y: 20, width: Math.max(x(Math.min(st.to, to)) - x(st.from) - 1, 1), height: 14, class: i % 2 ? 'band b' : 'band' })),
    svg('line', { x1: x(s.pulledF), x2: x(s.pulledF), y1: 16, y2: 38, class: 'your-edge thin' }),
    svg('path', { d: `M${x(s.peakF)} 34 l-7 12 h14 z`, class: 'peak' }),
    svg('text', { x: x(s.pulledF), y: 12, class: 'axis big', 'text-anchor': 'middle' }, 'pulled'),
    svg('text', { x: x(s.peakF), y: 64, class: 'axis big', 'text-anchor': 'middle' }, `peak ${units.dial(s.peakF)}`));
}

const range = (label, r, key, min, max, step, format, set) => slider({ label, value: r[key], min, max, step, format, onInput: (v) => { r[key] = v; set(); }, onChange: (v) => { r[key] = v; set(); } });
const pick = (label, r, key, options, set) => chips({ label, value: r[key], options, onChange: (v) => { r[key] = v; set(); } });

const BENCHES = {
  bread: {
    verb: 'Bake it',
    run: (r) => makeBread({ ...BASIC, ...r, changes: [] }),
    recipe: () => ({ ...copy(BASIC), changes: [] }),
    picture: (b) => loafView(b),
    numbers: (b) => [['Rise', `${b.volume.toFixed(1)}×`], ['Middle', b.crumb], ['Crust', b.colorWords]],
    controls: {
      water: (r, set) => range('Water (share of the flour)', r, 'water', 50, 85, 1, (v) => `${v}%`, set),
      knead: (r, set) => range('Kneading by hand', r, 'knead', 0, 20, 1, (v) => `${v} min`, set),
      yeast: (r, set) => range('Yeast (share of the flour)', r, 'yeast', 0, 2.5, 0.25, (v) => `${v}%`, set),
      rise: (r, set) => range('First rise', r, 'rise', 15, 240, 15, (v) => `${v} min`, set),
      proof: (r, set) => range('Proof after shaping', r, 'proof', 10, 180, 10, (v) => `${v} min`, set),
      oven: (r, set) => range('Oven', r, 'oven', 350, 500, 5, (v) => units.dial(v), set),
      minutes: (r, set) => range('Time in the oven', r, 'minutes', 15, 55, 1, (v) => `${v} min`, set),
      steam: (r, set) => pick('Steam at the start', r, 'steam', [[true, 'Steam'], [false, 'Dry oven']], set),
    },
  },
  sugar: {
    verb: 'Boil it',
    run: (r) => cookSugar({ ...r, changes: [] }),
    recipe: () => ({ ...copy(POT), changes: [] }),
    picture: (s) => gauge(s),
    numbers: (s, r) => [['Pulled', units.dial(r.pull)], ['Sets like', s.stage?.name ?? 'Thin syrup'], ['Took', `${(s.seconds / 60).toFixed(1)} min`]],
    controls: {
      pull: (r, set) => range('Take it off at', r, 'pull', 215, 340, 1, (v) => units.dial(v), set),
      watts: (r, set) => range('Burner heat into the pan', r, 'watts', 300, 2000, 100, (v) => `${v} W`, set),
      water: (r, set) => range('Water', r, 'water', 50, 400, 25, (v) => `${v} g`, set),
    },
  },
  soup: {
    verb: 'Cook it',
    run: (r) => cookSoup({ ...r, changes: [] }),
    recipe: () => ({ ...copy(SOUP), changes: [] }),
    picture: (o) => potView(o),
    numbers: (o) => [['Left', quarts(o.liters)], ['Salt', Number.isFinite(o.saltPerLiter) ? `${o.saltPerLiter.toFixed(1)} g/L` : 'crust'], ['Collagen', o.collagen == null ? 'no meat' : percent(o.collagen)]],
    controls: {
      hours: (r, set) => range('Time', r, 'hours', 0.5, 8, 0.5, (v) => `${v} h`, set),
      watts: (r, set) => range('Burner heat into the pot', r, 'watts', 150, 2500, 50, (v) => `${v} W`, set),
      liters: (r, set) => range('Water to start', r, 'liters', 1, 8, 0.5, quarts, set),
      salt: (r, set) => range('Salt', r, 'salt', 0, 60, 1, (v) => `${v} g`, set),
      lid: (r, set) => pick('Lid', r, 'lid', [[false, 'Lid off'], [true, 'Lid on']], set),
    },
  },
};

export function mountOrders({ root, name, state, store }) {
  const bench = BENCHES[name];
  const { orders } = KITCHEN[name];
  const s = (state[`orders-${name}`] ??= { step: 0, drafts: {}, runs: {}, calls: {}, count: {} });
  // Kept here as well as in the store, which writes a moment later.
  const solved = new Map(store.all('progress').filter((p) => p.id.startsWith(`k-${name}-`)).map((p) => [p.id.slice(name.length + 3), p]));
  const done = () => solved;
  function record(id, stars) {
    const key = `k-${name}-${id}`;
    const values = { right: true, stars, at: Date.now() };
    solved.set(id, values);
    if (store.has('progress', key)) store.update('progress', key, values);
    else store.insert('progress', { id: key, ...values });
  }
  const results = new Map();
  const ran = (recipe) => {
    const key = JSON.stringify(recipe);
    if (!results.has(key)) results.set(key, bench.run(copy(recipe)));
    return results.get(key);
  };
  const stage = h('section', { class: 'stage card', 'aria-label': 'Your result', 'aria-live': 'polite' });
  const panel = h('div', { class: 'panel' });
  root.classList.add('cookie-lab', 'kitchen-orders');
  root.append(stage, panel);
  let gone = false;
  let timer = 0;

  function draw() {
    const i = s.step;
    const order = orders[i];
    const start = { ...bench.recipe(), ...order.start };
    const last = () => (s.runs[order.id] ??= copy(start));
    const r = (s.drafts[order.id] ??= copy(last()));
    const calls = (s.calls[order.id] ??= { right: 0, total: 0 });
    let call = null;
    const feedback = h('div', { class: 'result-card' });
    const commit = h('div', { class: 'commit' });

    function show() {
      const got = ran(last());
      const met = order.checks.map(([, ok]) => ok(got, last()));
      stage.classList.remove('baking');
      stage.classList.toggle('won', met.every(Boolean));
      fill(stage,
        h('div', { class: 'kitchen-picture' }, bench.picture(got)),
        h('dl', { class: 'measures three' }, ...bench.numbers(got, last()).map(([k, v]) => h('div', {}, h('dt', {}, k), h('dd', {}, v)))),
        h('ul', { class: 'goal' }, ...order.checks.map(([label, , miss], n) => h('li', { class: met[n] ? 'yes' : '' }, met[n] ? `✓ ${label}` : `○ ${label}: ${miss(got)}`))));
    }

    function drawCommit() {
      const changed = JSON.stringify(r) !== JSON.stringify(last());
      fill(commit, card(changed ? 'Call it, then run it' : 'Change something',
        changed ? chips({ label: order.call.label, value: call, options: [[-1, order.call.words[0]], [0, 'About the same'], [1, order.call.words[1]]], onChange: (v) => { call = v; drawCommit(); } })
          : h('p', { class: 'muted' }, 'Change the recipe above, then say what it will do.'),
        h('button', { type: 'button', class: 'primary wide bake', disabled: !(changed && call != null), onclick: go }, changed && call == null ? 'Call it first' : bench.verb)));
    }

    function report(before) {
      const got = ran(last());
      const met = order.checks.map(([, ok]) => ok(got, last()));
      const won = met.every(Boolean);
      const tries = s.count[order.id] ?? 0;
      if (!before) return fill(feedback, done().has(order.id) ? h('p', { class: 'muted' }, `Solved before: ${'★'.repeat(done().get(order.id).stars)}`) : null);
      const d = order.call.of(got) - order.call.of(before.result);
      const way = Math.abs(d) <= order.call.same ? 0 : Math.sign(d);
      const word = way === 0 ? 'about the same' : order.call.words[way < 0 ? 0 : 1].toLowerCase();
      const stars = starsFor(tries, calls);
      if (won && stars > (done().get(order.id)?.stars ?? 0)) record(order.id, stars);
      fill(feedback, card(won ? `${'★'.repeat(stars)}${'☆'.repeat(3 - stars)} Order done!` : `Run ${tries}: not yet`,
        h('p', { class: 'calls' }, h('span', { class: before.call === way ? 'yes' : 'no' }, before.call === way ? `✓ You called it: ${word}` : `✗ It came out ${word}`)),
        ...order.tell(got, last()).filter(Boolean).map((t) => h('p', {}, temps(t))),
        won ? h('p', { class: 'muted' }, 'Three stars: done within two runs with your calls right.') : null,
        won ? h('p', {}, h('b', {}, temps(order.why))) : tries >= 3 ? h('p', { class: 'hint' }, `Hint: ${temps(order.hint)}`) : null));
    }

    function go() {
      const before = { result: ran(last()), call };
      const recipe = copy(r);
      stage.classList.add('baking');
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (gone) return;
        const got = ran(recipe);
        const d = order.call.of(got) - order.call.of(before.result);
        calls.total += 1;
        calls.right += before.call === (Math.abs(d) <= order.call.same ? 0 : Math.sign(d)) ? 1 : 0;
        // Tries are counted for good: starting over does not wipe them.
        s.count[order.id] = (s.count[order.id] ?? 0) + 1;
        s.runs[order.id] = recipe;
        call = null;
        show();
        report(before);
        drawCommit();
        drawNav();
        feedback.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      }, 60);
    }

    const nav = h('div', { class: 'actions steps-nav' });
    function drawNav() {
      fill(nav,
        i ? h('button', { type: 'button', onclick: () => move(i - 1) }, 'Back') : null,
        i + 1 < orders.length
          ? h('button', { type: 'button', class: done().has(order.id) ? 'primary' : 'quiet', onclick: () => move(i + 1) }, done().has(order.id) ? `Next: ${orders[i + 1].title}` : 'Skip')
          : h('p', { class: 'muted' }, done().size === orders.length ? 'Every order done. Try the free bench.' : ''));
    }

    const set = () => drawCommit();
    fill(panel,
      h('nav', { class: 'dots', 'aria-label': 'Orders' }, ...orders.map((o, n) => h('button', { type: 'button', class: done().has(o.id) ? 'done' : '', 'aria-current': n === i ? 'step' : 'false', 'aria-label': `Order ${n + 1}: ${o.title}`, onclick: () => move(n) }, String(n + 1)))),
      h('div', { class: 'order' }, h('h2', {}, order.title), h('p', {}, temps(order.ask))),
      feedback,
      card('The recipe',
        ...order.controls.map((key) => bench.controls[key](r, set)),
        h('button', { type: 'button', class: 'quiet', onclick: () => { s.drafts[order.id] = copy(start); s.runs[order.id] = copy(start); draw(); } }, '↺ Start over')),
      commit,
      nav);
    stage.classList.add('baking');
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (gone) return;
      show();
      report(null);
      drawCommit();
      drawNav();
    }, 30);
  }

  function move(i) {
    s.step = i;
    draw();
    scrollTo(0, 0);
  }

  draw();
  return () => {
    gone = true;
    clearTimeout(timer);
  };
}

/** A bench with its orders in front and the free bench one tap away. */
export function withOrders(name, free) {
  return ({ root, state, store, ...rest }) => {
    const key = `view-${name}`;
    const box = h('div', {});
    let leave = null;
    const show = () => {
      leave?.();
      const inner = h('div', {});
      box.replaceChildren(inner);
      leave = state[key] === 'free' ? free({ root: inner, state, store, ...rest }) : mountOrders({ root: inner, name, state, store });
    };
    const switcher = chips({ label: 'Mode', value: state[key] ?? 'orders', options: [['orders', 'Orders'], ['free', 'Free bench']], onChange: (v) => { state[key] = v; show(); } });
    switcher.classList.add('switcher');
    root.append(switcher, box);
    show();
    return () => leave?.();
  };
}
