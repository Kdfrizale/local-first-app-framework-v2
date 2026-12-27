// The bench: any food, any chain of methods, then look inside.

import { h, svg, units, duration, percent, slider, chips, select, fact, card, lineChart, crossSection, runningPeaks, timeline, changeBox, working, actionBar, toast, fill } from './kit.js';
import { FOODS, foodById } from '../data/foods.js';
import { METHODS, methodById, defaults } from '../data/methods.js';
import { PRESETS } from '../data/presets.js';
import { MISSIONS } from '../data/missions.js';
import { cook, report, timeToReach, halfwayIndex, settingsAt, crustColor } from '../models/cook.js';
import { cToF, fToC, airPressure, boilingPointAt } from '../engine/props.js';

const STARTS = [[-18, 'Frozen'], [4, 'From the fridge'], [21, 'Room temperature']];
const ALTITUDES = [[0, 'Sea level'], [900, '3,000 ft'], [1524, '5,000 ft'], [2286, '7,500 ft'], [3048, '10,000 ft']];

const copy = (x) => JSON.parse(JSON.stringify(x));
export const planFromPreset = (id) => copy({ altitude: 0, ...PRESETS.find((p) => p.id === id).plan });

export function describeStep(step) {
  const method = methodById(step.method);
  const settings = { ...defaults(method), ...step.settings };
  const extra = method.controls.map((c) => (c.unit === 'F' ? units.dial(settings[c.key]) : c.options.find(([v]) => v === settings[c.key])?.[1])).join(', ');
  return `${method.name}${extra ? ` (${extra})` : ''}, ${duration(step.minutes * 60)}`;
}

/** Seconds into the whole cook at which a step begins. */
const stepStart = (plan, index) => plan.steps.slice(0, index).reduce((sum, st) => sum + Math.max(st.minutes, 0) * 60, 0);

/** One mid-cook change in words. */
export function describeChange(plan, change) {
  const when = duration(stepStart(plan, change.step) + change.at);
  if (change.key === 'flip-now') return `${when}: flip`;
  if (change.key === 'method') return `${when}: switch to ${methodById(change.value).name.toLowerCase()}`;
  const method = methodById(settingsAt(plan, change.step, change.at).method);
  const control = method.controls.find((c) => c.key === change.key);
  const value = control?.unit === 'F' ? units.dial(change.value) : String(control?.options?.find(([v]) => v === change.value)?.[1] ?? change.value).toLowerCase();
  return `${when}: ${(control?.label ?? change.key).toLowerCase()} to ${value}`;
}

export const describePlan = (plan) => {
  const food = foodById(plan.food);
  const start = STARTS.find(([t]) => t === plan.start)?.[1].toLowerCase() ?? units.temp(plan.start);
  const changes = (plan.changes ?? []).map((c) => describeChange(plan, c));
  return `${units.length(plan.size ?? food.size)} ${food.name.toLowerCase()}, ${start}: ${plan.steps.map(describeStep).join(' → ')}${changes.length ? `. Changed on the way: ${changes.join('; ')}` : ''}`;
};

const longest = (id) => ({ smoke: 1440, sousvide: 4320, fridge: 1440, freeze: 720, oven: 360, convection: 360, simmer: 480, pressure: 240, boil: 90, steam: 90, rest: 90, microwave: 20, fry: 20, pan: 30, broil: 30, grill: 60, airfryer: 60 }[id] ?? 120);

export function mountBench({ root, state, save }) {
  state.bench ??= { plan: planFromPreset('chicken'), mode: 'food', kept: null, guess: null, mission: 'chicken' };
  const s = state.bench;
  const controls = h('div', { class: 'controls' });
  const results = h('div', { class: 'results' });
  // The goal and how the last cook did against it, kept at the top.
  const goalNode = h('div', {});
  const missed = new Set();
  // The player's yes or no before a goal cook: will this one meet it?
  let bet = null;
  const active = () => {
    const mission = MISSIONS.find((m) => m.id === s.mission);
    return mission && s.plan.food === planFromPreset(mission.preset).food ? mission : null;
  };
  const bar = actionBar({
    label: 'Cook it', controls, results, inputs: () => s.plan,
    onRun: () => {
      if (active() && bet == null && s.cache?.key !== JSON.stringify(copy(s.plan))) {
        toast('Guess first: will this cook meet the goal?');
        goalNode.scrollIntoView({ behavior: 'smooth', block: 'center' });
        return;
      }
      s.time = null;
      s.previous = null;
      run(true);
    },
  });
  root.classList.add('split');
  root.append(controls, results, bar.node);

  function stepCard(step, index) {
    const method = methodById(step.method);
    const settings = { ...defaults(method), ...step.settings };
    const rows = method.controls.map((c) => (c.unit === 'F'
      ? slider({ label: c.label, value: settings[c.key], min: c.min, max: c.max, step: c.step, format: (v) => units.dial(v), onChange: (v) => (step.settings[c.key] = v) })
      : chips({ label: c.label, value: settings[c.key], options: c.options, onChange: (v) => (step.settings[c.key] = v) })));
    const minutes = h('input', { type: 'number', min: 0.25, max: longest(method.id), step: 'any', inputmode: 'decimal', 'aria-label': `Minutes for step ${index + 1}` });
    minutes.value = step.minutes;
    minutes.addEventListener('change', () => {
      step.minutes = Math.min(Math.max(Number(minutes.value) || 0.25, 0.25), longest(method.id));
      minutes.value = step.minutes;
    });
    return h('li', { class: 'step' },
      h('div', { class: 'step-head' },
        h('b', {}, `${index + 1}`),
        select({ label: 'Method', value: method.id, options: METHODS.map((m) => [m.id, m.name, m.group]), onChange: (v) => { s.plan.steps[index] = { method: v, minutes: methodById(v).minutes, settings: {} }; s.plan.changes = (s.plan.changes ?? []).filter((c) => c.step !== index); drawControls(); } }),
        h('label', { class: 'minutes' }, 'Minutes', minutes),
        s.plan.steps.length > 1 ? h('button', { type: 'button', class: 'quiet remove', 'aria-label': `Remove step ${index + 1}`, onclick: () => { s.plan.steps.splice(index, 1); s.plan.changes = (s.plan.changes ?? []).filter((c) => c.step !== index).map((c) => (c.step > index ? { ...c, step: c.step - 1 } : c)); drawControls(); } }, '✕') : null),
      rows[0] ?? null,
      rows.length > 1 ? h('details', { open: step.more ?? false, ontoggle: (e) => (step.more = e.target.open) }, h('summary', {}, 'More settings'), ...rows.slice(1)) : null,
      h('details', {}, h('summary', {}, `How ${method.name.toLowerCase()} works`),
        h('p', {}, method.how), h('p', {}, h('b', {}, 'Temperature limit: '), method.ceiling), h('p', {}, h('b', {}, 'Good for: '), method.good),
        method.real ? h('p', {}, h('b', {}, 'In the real world: '), method.real) : null,
        h('p', { class: 'muted' }, method.h)));
  }

  function drawControls() {
    const plan = s.plan;
    const food = foodById(plan.food);
    plan.size ??= food.size;
    const preset = select({
      label: 'Try a classic', value: '', options: [['', 'Pick one to load it…'], ...PRESETS.map((p) => [p.id, p.name])],
      onChange: (id) => { if (!id) return; s.plan = planFromPreset(id); s.mission = 'free'; s.guess = null; s.time = null; s.previous = null; drawControls(); run(); },
    });
    controls.replaceChildren(
      card(null,
        chips({ label: 'Goal', value: s.mission, options: [...MISSIONS.map((m) => [m.id, m.name]), ['free', 'Free cooking']], onChange: (v) => {
          s.mission = v;
          const mission = MISSIONS.find((m) => m.id === v);
          if (mission) { s.plan = planFromPreset(mission.preset); s.guess = null; s.time = null; s.previous = null; s.cache = null; }
          bet = null;
          drawControls();
          if (mission) wait();
          else { fill(goalNode); run(); }
        } }),
        goalNode,
        preset,
        select({ label: 'Food', value: food.id, options: FOODS.map((f) => [f.id, f.name]), onChange: (v) => { plan.food = v; plan.size = foodById(v).size; plan.changes = []; drawControls(); } }),
        slider({ label: food.sizeName === 'thickness' ? 'Thickness' : 'Width', value: plan.size, min: food.min, max: food.max, step: 0.00127, format: (v) => units.length(v), onChange: (v) => (plan.size = v) }),
        chips({ label: 'Starts', value: plan.start, options: STARTS, onChange: (v) => (plan.start = v) })),
      h('details', { class: 'card', open: plan.altitude > 0 },
        h('summary', {}, 'Altitude'),
        select({ label: 'Altitude', value: String(plan.altitude), options: ALTITUDES.map(([v, n]) => [String(v), `${n} (water boils at ${units.temp(boilingPointAt(airPressure(v)))})`]), onChange: (v) => (plan.altitude = Number(v)) })),
      card('Steps',
        h('ol', { class: 'steps-list' }, ...plan.steps.map(stepCard)),
        h('button', { type: 'button', onclick: () => { plan.steps.push({ method: 'rest', minutes: 5, settings: {} }); drawControls(); } }, 'Add a step')),
      h('details', { class: 'card', open: s.guess != null },
        h('summary', {}, 'Guess first (optional)'),
        slider({ label: 'Hottest the middle will get', value: s.guess ?? 135, min: 0, max: 300, step: 1, format: (v) => units.dial(v), onChange: (v) => (s.guess = v) }),
        h('p', { class: 'muted' }, 'Move it, then cook and see how close you were.')));
    bar.check();
  }

  function run(scroll) {
    working(results, () => {
      const plan = copy(s.plan);
      // Coming back to the tab should not cook the same plan again.
      const key = JSON.stringify(plan);
      const result = s.cache?.key === key ? s.cache.result : cook(plan);
      s.cache = { key, result };
      const r = report(result);
      draw(result, r);
      const goal = goalFor(result, r);
      drawGoal(goal, key, bet);
      bet = null;
      bar.done(goal ? (goal.won ? 'Goal met ✓' : `Goal: ${goal.misses[0]}`) : `Middle ${units.temp(r.centrePeak)}, ${r.crust > 0.06 ? r.crustWords.toLowerCase() : 'no browning'}`);
      if (scroll) results.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }

  /** A goal before anything has been cooked: what is asked, and the guess. */
  function wait() {
    const mission = active();
    if (!mission) return fill(goalNode);
    fill(results, card('Nothing cooked yet', h('p', { class: 'muted' }, 'Set the method, heat and time, guess whether it will meet the goal, then cook.')));
    fill(goalNode, h('div', { class: 'mission', 'aria-live': 'polite' },
      h('ul', { class: 'goal' }, ...mission.checks.map(([name]) => h('li', {}, `○ ${name}`))),
      chips({ label: 'Will this cook meet the goal?', value: bet, options: [[true, 'Yes, it will'], [false, 'No, it will miss']], onChange: (v) => (bet = v) }),
      mission.note ? h('p', { class: 'muted' }, mission.note) : null));
    bar.done('Guess, then cook');
  }

  function drawGoal(goal, key, called) {
    if (!goal) return fill(goalNode);
    if (!goal.won) missed.add(`${goal.mission.id} ${key}`);
    const tries = [...missed].filter((x) => x.startsWith(`${goal.mission.id} `)).length;
    fill(goalNode, h('div', { class: goal.won ? 'mission won' : 'mission', 'aria-live': 'polite' },
      goal.won ? h('h3', {}, 'Goal met!') : null,
      called == null ? null : h('p', { class: 'calls' }, h('span', { class: called === goal.won ? 'yes' : 'no' }, called === goal.won ? '✓ You called it' : `✗ You guessed it would ${called ? 'work' : 'miss'}`)),
      h('ul', { class: 'goal' }, ...goal.lines.map((l) => h('li', { class: l.miss ? '' : 'yes' }, l.miss ? `○ ${l.miss}` : `✓ ${l.name}`))),
      !goal.won && tries >= 2 ? h('p', { class: 'hint' }, `Hint: ${goal.mission.wetHint && s.plan.steps.some((st) => ['sousvide', 'simmer', 'boil', 'steam', 'pressure'].includes(st.method)) ? goal.mission.wetHint : goal.mission.hint}`) : h('p', { class: 'muted' }, goal.won ? 'Can you get there with a different method?' : 'Change the method, heat or time, then cook again.'),
      goal.mission.note ? h('p', { class: 'muted' }, goal.mission.note) : null,
      chips({ label: 'Next cook: will it meet the goal?', value: null, options: [[true, 'Yes, it will'], [false, 'No, it will miss']], onChange: (v) => (bet = v) })));
  }

  /** How the chosen goal went, if this cook is of that goal's food. */
  function goalFor(result, r) {
    const mission = MISSIONS.find((m) => m.id === s.mission);
    if (!mission || result.plan.food !== planFromPreset(mission.preset).food) return null;
    const lines = mission.checks.map(([name, check]) => ({ name, miss: check(r, (d) => units.delta(d)) }));
    const misses = lines.filter((l) => l.miss).map((l) => l.miss);
    return { mission, lines, misses, won: !misses.length };
  }

  // What the cook can reach for at a moment: a change from here on.
  function controlsAt(result, time) {
    const plan = s.plan;
    let from = 0;
    const index = plan.steps.findIndex((st) => {
      const length = Math.max(st.minutes, 0) * 60;
      if (time < from + length - 0.5) return true;
      from += length;
      return false;
    });
    const list = (plan.changes ?? []).map((change) => ({ change, text: describeChange(plan, change) }));
    const onRemove = (change) => {
      plan.changes = plan.changes.filter((c) => c !== change);
      again(result, time);
    };
    if (index < 0) return changeBox({ title: 'The cook is over here', note: 'Slide back to any moment to change the heat, flip it or stop early.', changes: list, onRemove });
    const at = Math.max(Math.round(time - from), 0);
    const { method, settings } = settingsAt(plan, index, at);
    const change = (key, value) => {
      plan.changes ??= [];
      plan.changes = plan.changes.filter((c) => !(c.step === index && c.key === key && Math.abs(c.at - at) < 3));
      if (at < 3 && key === 'method') plan.steps[index] = { ...plan.steps[index], method: value, settings: {} };
      else if (at < 3 && key !== 'flip-now') plan.steps[index].settings = { ...plan.steps[index].settings, [key]: value };
      else plan.changes.push({ step: index, at, key, value });
      again(result, time);
    };
    const info = methodById(method);
    const rows = [
      select({ label: 'Method', value: method, options: METHODS.map((m) => [m.id, m.name, m.group]), onChange: (v) => change('method', v) }),
      ...info.controls.map((c) => (c.unit === 'F'
        ? slider({ label: c.label, value: settings[c.key], min: c.min, max: c.max, step: c.step, format: (v) => units.dial(v), onChange: (v) => change(c.key, v) })
        : chips({ label: c.label, value: settings[c.key], options: c.options, onChange: (v) => change(c.key, v) }))),
    ];
    const buttons = [
      info.controls.some((c) => c.key === 'flip') ? h('button', { type: 'button', onclick: () => change('flip-now', true) }, 'Flip it now') : null,
      at > 10 ? h('button', { type: 'button', onclick: () => {
        plan.steps[index].minutes = Math.round((at / 60) * 100) / 100;
        plan.changes = (plan.changes ?? []).filter((c) => c.step !== index || c.at < at);
        again(result, time);
      } }, 'End this step here') : null,
    ].filter(Boolean);
    return changeBox({ time, rows, buttons, changes: list, onRemove });
  }

  // Cook again after a change, staying on the same moment.
  function again(result, time) {
    s.time = time;
    s.previous = result.snaps.map((x) => [x.t, x.temps[result.mesh.centre]]);
    drawControls();
    run(false);
  }

  function draw(result, r) {
    const { mesh, snaps, food } = result;
    const c = mesh.centre;
    const mid = halfwayIndex(mesh);
    const peaks = runningPeaks(result);
    const frame = h('div', { class: 'frame' });
    const now = h('p', { class: 'readout' });
    let index = snaps.length - 1;
    const flips = result.program.some((p) => p.flipEvery || p.flipAt.length);
    const disc = result.shapeName === 'disc';
    const around = (snap) => (snap.pan ? `, pan ${units.temp(snap.pan.centre)} under it and ${units.temp(snap.pan.edge)} at the edge`
      : snap.bath != null ? `, liquid ${units.temp(snap.bath)}`
        : snap.chamber != null ? `, oven air ${units.temp(snap.chamber)}` : '');
    const drawFrame = (i) => {
      index = i;
      frame.replaceChildren(crossSection(result, peaks, i, s.mode));
      const snap = snaps[i];
      const faces = disc
        ? `${flips ? 'side that started down' : 'bottom face'} ${units.temp(snap.surfaceBottom)}, ${flips ? 'the other' : 'top face'} ${units.temp(snap.surfaceTop)}`
        : `surface ${units.temp(snap.surfaceSide ?? snap.surfaceTop)}`;
      now.textContent = `Middle ${units.temp(snap.temps[c])}, ${faces}${around(snap)}. ${result.program[snap.stage].label}.`;
      chart.mark(snap.t);
    };
    const ends = result.program.slice(0, -1).reduce((out, st) => [...out, (out.at(-1) ?? 0) + st.seconds], []);
    const line = (name, cls, value) => ({ name, cls, points: snaps.filter((x) => value(x) != null).map((x) => [x.t, value(x)]) });
    const chart = lineChart({
      label: 'Temperature over time',
      series: [
        ...(disc
          ? [line(flips ? 'Side that started down' : 'Bottom face', 'hot', (x) => x.surfaceBottom), line(flips ? 'The other side' : 'Top face', 'warm', (x) => x.surfaceTop)]
          : [line('Surface', 'hot', (x) => x.surfaceSide ?? x.surfaceTop), line('Halfway in', 'warm', (x) => x.temps[mid])]),
        line('Middle', 'core', (x) => x.temps[c]),
        ...(snaps.some((x) => x.pan) ? [line('Pan under it', 'pan', (x) => x.pan?.centre)] : []),
        ...(s.previous ? [{ name: 'Middle before your change', cls: 'ghost', points: s.previous }] : []),
      ],
      xFormat: duration, yFormat: (v) => units.temp(v), vlines: ends,
    });

    const shrunk = r.narrower > 0.015 || r.thinner > 0.015;
    const facts = h('div', { class: 'facts' },
      fact('Middle, at the end', units.temp(r.centreNow)),
      fact('Middle, hottest', units.temp(r.centrePeak)),
      ...r.lines.map(([a, b]) => fact(a, b)),
      food.browning ? fact('Crust color', r.crustWords) : null,
      r.crustDepth > 0.0002 ? fact('Dried crust', `${(r.crustDepth * 1000).toFixed(1)} mm`) : null,
      fact('Weight lost', percent(r.weightLost)),
      shrunk ? fact('Shrank', `${percent(r.narrower)} across, ${percent(r.thinner)} thick`) : null,
      r.fatOut > 0.0005 ? fact('Fat rendered out', `${Math.round(r.fatOut * 1000)} g (${percent(r.fatLost)} of it)`) : null);

    let guess = null;
    if (s.guess != null) {
      const off = Math.abs(cToF(r.centrePeak) - s.guess);
      guess = h('p', { class: 'note-line' }, `You predicted ${units.dial(s.guess)}; the middle reached ${units.temp(r.centrePeak)}. ${off <= 5 ? 'Spot on.' : off <= 20 ? 'Close.' : 'A surprise worth looking into: scrub through the time slider to see why.'}`);
    }

    let safety = null;
    if (r.safe) {
      const need = units.dial(r.safe.need);
      safety = h('p', { class: r.safe.ok ? 'safety ok' : 'safety bad' },
        r.safe.ok ? `Reached the USDA minimum of ${need} for ${r.safe.what} all the way through.` : `Below the USDA minimum: the coolest spot reached ${units.dial(r.safe.got)}, and USDA says ${need} for ${r.safe.what}.`,
        r.safe.rest ? ` USDA also asks for a ${r.safe.rest} minute rest.` : '');
    } else if (food.safe?.note) safety = h('p', { class: 'safety' }, food.safe.note);

    const bands = r.bands ? h('div', {},
      h('h3', {}, 'How much of it is what'),
      doneBar(r.bands),
      h('ul', { class: 'band-list' }, ...r.bands.map((b) => h('li', {}, swatch(b.color), `${b.name}: ${percent(b.share)}`))),
      h('p', { class: 'muted' }, `Juice squeezed out of the muscle: about ${percent(r.juiceLost)} (measured values for 30 minutes at temperature).${r.collagen > 0.05 ? ` Collagen turned to gelatin: about ${percent(r.collagen)} (estimate).` : ''}`)) : null;

    const title = `${food.name}: ${units.temp(r.centrePeak)} in the middle`;
    const live = timeline({
      times: snaps.map((x) => x.t),
      at: s.time ?? result.total,
      draw: drawFrame,
      panel: (time) => controlsAt(result, time),
    });
    fill(results,
      card(title,
        safety, guess,
        h('div', { class: 'view-toggle' }, chips({ label: 'Show', value: s.mode, options: [['food', 'What you would see'], ['heat', 'Temperature']], onChange: (v) => { s.mode = v; drawFrame(index); } })),
        frame,
        now,
        live),
      card('Temperature over time', chart),
      card('Result', facts, bands),
      card('What happened', h('ul', { class: 'insights' }, ...insights(result, r).map((t) => h('li', {}, t)))),
      s.kept ? compareCard(s.kept, result, r) : null,
      h('div', { class: 'actions' },
        h('button', { type: 'button', onclick: () => { s.kept = summary(result, r); toast('Kept. Change something and cook again to compare.'); draw(result, r); } }, 'Keep to compare'),
        h('button', { type: 'button', onclick: () => save({ kind: 'bench', title, input: result.plan, lines: [describePlan(result.plan), `Middle ${units.temp(r.centrePeak)}, crust ${r.crustWords.toLowerCase()}, weight lost ${percent(r.weightLost)}`] }) }, 'Save to notebook')));
  }

  const summary = (result, r) => ({
    text: describePlan(result.plan), centre: result.snaps.map((x) => [x.t, x.temps[result.mesh.centre]]),
    peak: r.centrePeak, lost: r.weightLost, crust: r.crustWords, bands: r.bands,
  });

  function compareCard(kept, result, r) {
    const c = result.mesh.centre;
    return card('Side by side',
      h('p', {}, h('b', {}, 'Kept: '), kept.text),
      h('p', {}, h('b', {}, 'Now: '), describePlan(result.plan)),
      lineChart({
        label: 'Middle temperature of both cooks',
        series: [
          { name: 'Kept', cls: 'warm', points: kept.centre },
          { name: 'Now', cls: 'core', points: result.snaps.map((x) => [x.t, x.temps[c]]) },
        ],
        xFormat: duration, yFormat: (v) => units.temp(v),
      }),
      kept.bands && r.bands ? h('div', {}, doneBar(kept.bands), doneBar(r.bands)) : null,
      h('table', {}, h('tbody', {},
        row('', 'Kept', 'Now'),
        row('Middle, hottest', units.temp(kept.peak), units.temp(r.centrePeak)),
        row('Crust', kept.crust, r.crustWords),
        row('Weight lost', percent(kept.lost), percent(r.weightLost)))),
      h('button', { type: 'button', class: 'quiet', onclick: () => { s.kept = null; draw(result, r); } }, 'Stop comparing'));
  }

  drawControls();
  // A goal not yet cooked waits for a guess; anything already cooked comes back.
  if (active() && s.cache?.key !== JSON.stringify(copy(s.plan))) wait();
  else run(false);
}

const row = (...cells) => h('tr', {}, ...cells.map((x, i) => h(i ? 'td' : 'th', {}, x)));
export const swatch = (color) => svg('svg', { viewBox: '0 0 10 10', class: 'swatch', 'aria-hidden': 'true' }, svg('rect', { width: 10, height: 10, rx: 3, fill: color }));

export function doneBar(bands) {
  const bar = svg('svg', { viewBox: '0 0 100 8', preserveAspectRatio: 'none', class: 'bar', role: 'img', 'aria-label': bands.map((b) => `${b.name} ${percent(b.share)}`).join(', ') });
  let x = 0;
  for (const b of bands) {
    bar.append(svg('rect', { x, y: 0, width: b.share * 100, height: 8, fill: b.color }));
    x += b.share * 100;
  }
  return bar;
}

/** Plain sentences about what the numbers show. */
export function insights(result, r) {
  const out = [];
  const { snaps, plan, mesh } = result;
  const stages = result.program;
  const c = mesh.centre;
  const heated = stages.filter((st) => !['Rest on the counter', 'Refrigerate', 'Freeze'].includes(st.label));
  const last = stages.at(-1);
  if (stages.length > 1 && last.label === 'Rest on the counter') {
    const before = stages.slice(0, -1).reduce((a, st) => a + st.seconds, 0);
    const at = snaps.filter((x) => x.t <= before + 1e-6).at(-1).temps[c];
    const rise = Math.max(...snaps.filter((x) => x.t >= before).map((x) => x.temps[c])) - at;
    if (rise > 1) out.push(`Carryover cooking: the middle rose another ${units.delta(rise)} after it came off the heat, because the hotter outside kept feeding it. Pull food early by about that much.`);
    else out.push('Little carryover here: the food was thin or gently heated, so there was not much extra heat stored near the surface.');
  }
  if (plan.start < -1) {
    const thawed = timeToReach(result, -1, c);
    out.push(thawed == null ? 'The middle never finished thawing. Melting ice takes as much heat as warming water by 144 °F.' : `The middle stayed frozen for ${duration(thawed)}. Melting ice takes as much heat as warming the same water by about 144 °F.`);
  }
  if (r.bands) {
    const raw = r.centrePeak;
    const outer = Math.max(...r.bands.map((b) => (b.name === 'Well done' || b.name === 'Firm and drier' || b.name === 'Dry and chalky' ? b.share : 0)));
    if (outer > 0.3 && cToF(raw) < 150) out.push(`${percent(outer)} of it is past the doneness of the middle. A fierce heat source builds a wide gray band; lower heat (or sous vide) narrows it.`);
  }
  const open = (st) => st.chamber || st.pan || st.microwave || st.top?.open || st.bottom?.open;
  const wetStage = heated.some(open);
  const boiling = boilingPointAt(airPressure(plan.altitude ?? 0));
  if (wetStage && r.crust > 0.06) out.push(`A crust formed because the surface dried out and climbed past ${units.temp(boiling)}. While it was wet it could not brown.`);
  const pan = snaps.filter((x) => x.pan);
  if (pan.length > 2) {
    const low = Math.min(...pan.map((x) => x.pan.centre));
    const drop = pan[0].pan.centre - low;
    if (drop > 8) out.push(`The pan cooled when the food landed: the patch under it fell by ${units.delta(drop)}, to ${units.temp(low)}. Metal stores heat and the burner can only refill it so fast, which is why a heavy pan and a hot preheat sear better.`);
  }
  if (r.narrower > 0.03) out.push(`It shrank ${percent(r.narrower)} across. That is the volume of the water and fat that left, and muscle draws in more across than through.`);
  if (r.fatOut > 0.001) out.push(`${Math.round(r.fatOut * 1000)} g of fat melted and ran out.`);
  if (heated.length && heated.every((st) => !open(st))) out.push('No browning: the surface stayed wet or sealed, so it never got hot enough for the reactions that brown food.');
  if (stages.some((st) => st.microwave)) out.push('Microwaves put energy a centimeter or so below the surface, but surface air is cool, so nothing browns. A real microwave is patchier than this model, which assumes the waves arrive evenly.');
  if (stages.some((st) => st.label === 'Barbecue or smoker') && result.total > 4 * 3600) out.push('Watch the middle line flatten partway through: that is the stall. Juice squeezed to the surface evaporates and holds it far below the smoker temperature. Try it without the water pan, or wrap it (use a simmer step) to see the difference.');
  if (result.food.id === 'egg') out.push('The white and yolk set at different temperatures and the heat arrives from outside in, so time and temperature together decide the texture.');
  if (r.softened != null) out.push('Vegetables soften as heat dissolves the pectin gluing their cells together. Hotter does it much faster, so a pressure cooker or boiling water beats a low oven.');
  if (result.shapeName !== 'disc' || result.plan.size > 0.03) out.push('Doubling the thickness makes the middle take far more than twice as long (up to four times). Try it with the size slider.');
  return out;
}

export { crustColor, fToC };
