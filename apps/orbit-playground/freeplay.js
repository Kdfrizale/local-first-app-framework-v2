// Free play: build your own system. A setup is the same shape as a mission's
// "system" and "start", with no goals.
import { h } from './lib/ui.js';
import { BODIES } from './bodies.js';
import { checkMission } from './goals.js';

const EARTH_MU = BODIES.earth.mu;
const planets = ['mercury', 'venus', 'earth', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune'];
const MENU = { sun: planets, earth: ['moon'], jupiter: ['io', 'europa', 'ganymede', 'callisto'] };

const pick = (ids, phases) => ids.map((id, i) => ({ id, phase: phases?.[i] ?? (i * 137) % 360 }));

export const PRESETS = [
  {
    id: 'whole', name: 'The whole solar system', note: 'Eight planets. Go anywhere.',
    center: 'sun', bodies: pick(planets), start: { type: 'with', body: 'earth' }, days: 4000,
  },
  {
    id: 'near-moon', name: 'Earth and Moon', note: 'Try figure eights and repeat flybys.',
    center: 'earth', bodies: [{ id: 'moon', phase: 110 }], start: { type: 'orbit', body: 'earth', altitude: 300 }, days: 60,
  },
  {
    id: 'jovian', name: "Jupiter's four big moons", note: 'Bounce between them and save fuel.',
    center: 'jupiter', bodies: pick(MENU.jupiter, [20, 140, 250, 330]), start: { type: 'orbit', body: 'jupiter', altitude: 700_000 }, days: 120,
  },
  {
    id: 'two-moons', name: 'A second moon, going backwards', note: 'Not real. See what it does to your orbit.',
    center: 'earth', bodies: [{ id: 'moon', phase: 60 }, { id: 'custom-1', name: 'Rogue', mu: 40_000, radius: 3000, a: 200_000, phase: 200, dir: -1, color: '#c79bff' }],
    start: { type: 'orbit', body: 'earth', altitude: 300 }, days: 60,
  },
];

/** A setup as something the flight screen can fly: a mission with no goals. */
export function asMission(id, setup) {
  return {
    id, free: true, title: setup.name, group: 'free', brief: setup.note ?? 'Your own system. No goals and no fuel limit.',
    system: { center: setup.center, bodies: setup.bodies }, start: setup.start, days: setup.days, budget: 20, goals: [], stars: [],
  };
}

const usable = (setup) => checkMission({ ...asMission('setup', setup), goals: [{ type: 'distance', km: 1 }], brief: 'x' });

/** The builder sheet. Calls onDone(setup) with a checked setup. */
export function openSetupEditor(initial, onDone) {
  const setup = structuredClone(initial);
  const sheet = h('dialog', { class: 'sheet builder', 'aria-label': 'Build a system' });
  const error = h('p', { class: 'error', role: 'alert' });

  const chosen = (id) => setup.bodies.find((b) => b.id === id);
  const unit = () => (setup.center === 'sun' ? [1e6, 'million km'] : [1e3, 'thousand km']);

  function field(label, input) {
    return h('label', { class: 'field' }, h('span', {}, label), input);
  }

  function bodyRow(id) {
    const own = chosen(id);
    const base = BODIES[id];
    const body = { ...base, ...own };
    const custom = !base;
    const box = h('input', {
      type: 'checkbox', class: 'check',
      onchange: () => {
        if (box.checked) setup.bodies.push({ id, phase: Math.floor(Math.random() * 360) });
        else setup.bodies = setup.bodies.filter((b) => b.id !== id);
        draw();
      },
    });
    box.checked = !!own;
    const title = h('div', { class: 'bodyhead' }, h('label', { class: 'pick' }, box, h('i', { style: null, class: 'swatch' }), body.name));
    title.querySelector('.swatch').style.background = body.color;
    if (!own) return h('li', {}, title);
    const [size, name] = unit();
    const number = (value, step, apply) => {
      const input = h('input', { type: 'number', step, min: '0', inputmode: 'decimal', onchange: () => {
        const v = Number(input.value);
        if (v > 0) apply(v);
        draw();
      } });
      input.value = value;
      return input;
    };
    const heaviness = custom ? own.mu / EARTH_MU : (own.mu ?? base.mu) / base.mu;
    const angle = h('input', { type: 'range', min: '0', max: '359', oninput: () => (own.phase = Number(angle.value)) });
    angle.value = own.phase ?? 0;
    const back = h('input', { type: 'checkbox', class: 'check', onchange: () => (own.dir = back.checked ? -1 : 1) });
    back.checked = own.dir === -1;
    return h('li', {}, title, h('div', { class: 'bodyfields' },
      field(`Distance, ${name}`, number(+((own.a ?? base.a) / size).toFixed(3), 'any', (v) => (own.a = v * size))),
      field(custom ? 'Mass, × Earth' : 'Mass, × real', number(+heaviness.toFixed(3), 'any', (v) => {
        own.mu = v * (custom ? EARTH_MU : base.mu);
        if (custom) own.radius = Math.round(6371 * Math.cbrt(v));
      })),
      field('Starting angle', angle),
      h('label', { class: 'pick' }, back, 'Goes backwards')));
  }

  function draw() {
    // moons need their planet; drop any whose planet is gone
    setup.bodies = setup.bodies.filter((b) => {
      const parent = b.parent ?? BODIES[b.id]?.parent;
      return !parent || parent === setup.center || setup.bodies.some((p) => p.id === parent);
    });
    // nearest first, and planets before their moons
    setup.bodies.sort((a, b) => Number(!!BODIES[a.id]?.parent && BODIES[a.id].parent !== setup.center) - Number(!!BODIES[b.id]?.parent && BODIES[b.id].parent !== setup.center));

    const name = h('input', { autocomplete: 'off', maxlength: '40', oninput: () => (setup.name = name.value) });
    name.value = setup.name;
    const center = h('select', { onchange: () => {
      setup.center = center.value;
      setup.bodies = [];
      setup.start = { type: 'orbit', body: setup.center, altitude: setup.center === 'sun' ? 50e6 : 1000 };
      setup.days = { sun: 2000, earth: 60, jupiter: 120 }[setup.center];
      draw();
    } }, ...['sun', 'earth', 'jupiter'].map((id) => h('option', { value: id }, BODIES[id].name)));
    center.value = setup.center;

    const places = [setup.center, ...setup.bodies.map((b) => b.id)];
    const label = (id) => BODIES[id]?.name ?? chosen(id)?.name ?? id;
    const options = places.flatMap((id) => [
      ...(id === setup.center ? [] : [['with', id, `Beside ${label(id)}`]]),
      ['orbit', id, `Circling ${label(id)}`],
    ]);
    const start = h('select', { onchange: () => {
      const [type, body] = start.value.split(':');
      setup.start = { type, body, altitude: setup.start.altitude ?? 1000 };
      draw();
    } }, ...options.map(([type, id, text]) => h('option', { value: `${type}:${id}` }, text)));
    start.value = `${setup.start.type}:${setup.start.body}`;
    if (!start.value) {
      setup.start = { type: 'orbit', body: setup.center, altitude: setup.center === 'sun' ? 50e6 : 1000 };
      start.value = `orbit:${setup.center}`;
    }
    const height = h('input', { type: 'number', min: '100', step: 'any', inputmode: 'numeric', onchange: () => (setup.start.altitude = Math.max(100, Number(height.value) || 1000)) });
    height.value = setup.start.altitude ?? 1000;
    const days = h('input', { type: 'number', min: '1', max: '20000', inputmode: 'numeric', onchange: () => (setup.days = Math.min(20_000, Math.max(1, Number(days.value) || 100))) });
    days.value = setup.days;

    const customs = setup.bodies.filter((b) => !BODIES[b.id]);
    const add = h('button', { type: 'button', onclick: () => {
      let n = 1;
      while (chosen(`custom-${n}`)) n++;
      const sun = setup.center === 'sun';
      setup.bodies.push({
        id: `custom-${n}`, name: `Planet ${n}`, mu: sun ? 10 * EARTH_MU : BODIES.moon.mu, radius: sun ? 13_000 : 1700,
        a: sun ? 300e6 : setup.center === 'earth' ? 150_000 : 900_000, phase: Math.floor(Math.random() * 360), color: '#c79bff',
      });
      draw();
    } }, 'Add a made-up one');

    sheet.replaceChildren(
      h('header', {}, h('h2', {}, 'Build a system'), h('button', { type: 'button', class: 'quiet', onclick: () => sheet.close() }, 'Close')),
      field('Name', name),
      field('In the middle', center),
      h('ul', { class: 'bodies' }, ...MENU[setup.center].map(bodyRow), ...customs.map((b) => bodyRow(b.id))),
      add,
      field('You start', start),
      ...(setup.start.type === 'orbit' ? [field('Height above it, km', height)] : []),
      field('Days to fly', days),
      error,
      h('button', { type: 'button', class: 'primary', onclick: () => {
        setup.name = setup.name.trim() || 'My system';
        const problems = usable(setup);
        if (problems.length) return (error.textContent = problems[0]);
        sheet.close();
        onDone(setup);
      } }, 'Fly it'));
  }

  draw();
  sheet.addEventListener('close', () => sheet.remove());
  document.body.append(sheet);
  sheet.showModal();
}
