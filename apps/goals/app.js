// Goals: a scoreboard for the few things that matter. Each goal has lag measures
// (the outcome: from X to Y by a date) and lead measures (the things you do that
// move it), each logged by day and charted over time.

import config from './app.config.js';
import { openStore } from './lib/store.js';
import { createSyncEngine } from './lib/sync.js';
import { createScheduler } from './lib/scheduler.js';
import { mountSyncUI } from './lib/sync-ui.js';
import { h, toast, onChange, conflictPicker, bindText } from './lib/ui.js';
import { registerServiceWorker, keepStorage } from './lib/pwa.js';
import * as m from './model.js';
import { lagChart, leadChart, sparkline, shortDay } from './chart.js';

const $ = (sel) => document.querySelector(sel);
const today = () => m.localDay();

const store = await openStore(config);
const engine = createSyncEngine(store);
const scheduler = createScheduler(store, engine);
mountSyncUI({ store, engine, scheduler, pill: $('#sync') });

// ------------------------------------------------------------------- data ----

let indexed = null;
/** Entries by measure, rebuilt only when entries change. */
function entriesOf(measureId) {
  const all = store.all('entries');
  if (indexed?.all !== all) {
    const by = new Map();
    for (const e of all) {
      if (!by.has(e.measure)) by.set(e.measure, []);
      by.get(e.measure).push(e);
    }
    indexed = { all, by };
  }
  return indexed.by.get(measureId) ?? [];
}

const pointsOf = (measure) => m.series(measure, entriesOf(measure.id));
const byMade = (a, b) => (a.made ?? 0) - (b.made ?? 0) || (a.id < b.id ? -1 : 1);
const goals = () => [...store.all('goals')].sort(byMade);
/** A goal's measures: outcomes first, then the actions, oldest first. */
const measuresOf = (goalId) =>
  store.all('measures').filter((x) => x.goal === goalId).sort((a, b) => (a.kind === b.kind ? byMade(a, b) : a.kind === 'lag' ? -1 : 1));
const planOf = (goal) => ({ start: goal.start, deadline: goal.deadline });
const isTally = (measure) => measure.kind === 'lead' && measure.how === 'count';

/**
 * Write one day's number. The entry's id is fixed by measure and day, so two
 * devices logging the same day meet in one record.
 */
async function log(measure, day, value, note) {
  const id = m.entryId(measure.id, day);
  if (store.has('entries', id) && !store.get('entries', id)) await store.restore('entries', id);
  const extra = note === undefined ? {} : { note };
  if (isTally(measure)) {
    await store.insert('entries', { id, measure: measure.id, date: day, ...extra });
    const change = m.tidy(value - (store.get('entries', id).count ?? 0));
    if (change) await store.increment('entries', id, 'count', change);
  } else {
    await store.insert('entries', { id, measure: measure.id, date: day, value, ...extra });
  }
  keepStorage();
}

/** One more (or one less) on today's tally. */
async function tap(measure, by) {
  const day = today();
  const id = m.entryId(measure.id, day);
  navigator.vibrate?.(20);
  // An entry deleted earlier still carries its old tally, so start it over.
  if (store.has('entries', id) && !store.get('entries', id)) return log(measure, day, Math.max(0, by));
  if ((store.get('entries', id)?.count ?? 0) + by < 0) return;
  // Add to the counter, never set it: quick taps must all count.
  await store.insert('entries', { id, measure: measure.id, date: day });
  await store.increment('entries', id, 'count', by);
  keepStorage();
}

// ----------------------------------------------------------------- wording ----

const deadlineText = (goal) => {
  if (!m.isDay(goal.deadline)) return 'No deadline';
  const left = m.toNum(goal.deadline) - m.toNum(today());
  const on = shortDay(goal.deadline, !goal.deadline.startsWith(today().slice(0, 4)));
  if (left === 0) return `Due today, ${on}`;
  if (left < 0) return `Ended ${on}`;
  return `${left} day${left === 1 ? '' : 's'} left, until ${on}`;
};

function lagWords(measure, status) {
  const by = status.gap === null ? '' : m.withUnit(Math.abs(status.gap), measure.unit);
  return {
    reached: ['good', '✓ Target reached'],
    ahead: ['good', `▲ ${by} ahead of pace`],
    behind: ['bad', `▼ ${by} behind pace`],
    onpace: ['good', '● On pace'],
    late: ['bad', '! Past the deadline'],
    empty: ['plain', 'No values yet'],
    open: ['plain', `${Math.round(status.progress * 100)}% of the way`],
  }[status.state];
}

const PERIOD_NOW = { day: 'today', week: 'this week', month: 'this month' };

const leadRule = (measure) =>
  `${measure.dir === 'atMost' ? 'At most' : 'At least'} ${m.withUnit(measure.target, measure.unit)} a ${measure.period}`;

function leadNow(measure, status) {
  const { current } = status;
  const when = PERIOD_NOW[measure.period];
  const got = m.isMoney(measure.unit) ? m.withUnit(current.total, measure.unit) : m.fmt(current.total);
  if (measure.dir === 'atMost') {
    if (!current.logged) return ['plain', `Nothing logged ${when}`];
    const limit = m.isMoney(measure.unit) ? m.withUnit(measure.target, measure.unit) : m.fmt(measure.target);
    if (current.over) return ['bad', `! ${got} of ${limit} ${when}, over`];
    return ['good', `✓ ${got} of ${limit} ${when}`];
  }
  const text = `${got} of ${m.withUnit(measure.target, measure.unit)} ${when}`;
  return current.met ? ['good', `✓ ${text}`] : ['plain', text];
}

const chip = ([tone, text]) => h('span', { class: `chip ${tone}` }, text);

function progressBar(status) {
  const fill = h('span', { class: 'fill' });
  fill.style.width = `${status.progress * 100}%`;
  const bar = h('span', { class: 'progress', role: 'img', 'aria-label': `${Math.round(status.progress * 100)}% of the way` }, fill);
  if (status.expected !== null && status.pacePart !== null) {
    const mark = h('span', { class: 'mark', title: 'Where the pace line is today' });
    mark.style.left = `${status.pacePart * 100}%`;
    bar.append(mark);
  }
  return bar;
}

function statusOf(goal, measure) {
  const points = pointsOf(measure);
  const status = m.lagStatus(measure, points, { ...planOf(goal), today: today() });
  const range = measure.to - measure.from;
  status.pacePart = status.expected === null || !range ? null : Math.min(1, Math.max(0, (status.expected - measure.from) / range));
  return { points, status };
}

// --------------------------------------------------------------- scoreboard ----

function lagSummary(goal, measure) {
  const { points, status } = statusOf(goal, measure);
  return h('div', { class: 'row lag-row' },
    h('div', { class: 'row-main' },
      h('span', { class: 'row-name' }, measure.name),
      h('div', { class: 'figure' },
        h('strong', {}, m.isMoney(measure.unit) ? m.withUnit(status.current, measure.unit) : m.fmt(status.current)),
        h('span', { class: 'muted' }, m.isMoney(measure.unit)
          ? `${m.withUnit(measure.from, measure.unit)} → ${m.withUnit(measure.to, measure.unit)}`
          : `${measure.unit ? `${measure.unit} · ` : ''}${m.fmt(measure.from)} → ${m.fmt(measure.to)}`),
        points.length > 1 ? sparkline(points.slice(-30).map((p) => p.value)) : null),
      progressBar(status),
      chip(lagWords(measure, status))),
    h('button', { type: 'button', class: 'log', 'aria-label': `Log ${measure.name}`, onclick: () => openLog(measure.id) }, 'Log'));
}

function leadButtons(measure) {
  if (!isTally(measure)) {
    return [h('button', { type: 'button', class: 'log', 'aria-label': `Log ${measure.name}`, onclick: () => openLog(measure.id) }, 'Log')];
  }
  const count = store.get('entries', m.entryId(measure.id, today()))?.count ?? 0;
  return [
    count > 0 ? h('button', { type: 'button', class: 'round minus', 'aria-label': `Undo one ${measure.name}`, onclick: () => tap(measure, -1) }, '−') : null,
    h('button', { type: 'button', class: 'round', 'aria-label': `Add one ${measure.name}`, onclick: () => tap(measure, 1) }, '+'),
  ];
}

function leadSummary(measure) {
  const status = m.leadStatus(measure, pointsOf(measure), today());
  return h('div', { class: 'row lead-row' },
    h('div', { class: 'row-main' },
      h('span', { class: 'row-name' }, measure.name),
      chip(leadNow(measure, status)),
      status.streak > 1 ? h('span', { class: 'muted' }, `${status.streak} ${measure.period}s in a row`) : null),
    ...leadButtons(measure));
}

function goalCard(goal) {
  const measures = measuresOf(goal.id);
  return h('li', { class: 'goal', 'data-id': goal.id },
    h('button', { type: 'button', class: 'goal-head', onclick: () => go(goal.id) },
      h('span', { class: 'goal-title' }, goal.title || 'Untitled goal'),
      h('span', { class: 'muted' }, deadlineText(goal)),
      h('span', { class: 'chev', 'aria-hidden': 'true' }, '›')),
    ...measures.map((x) => (x.kind === 'lag' ? lagSummary(goal, x) : leadSummary(x))),
    measures.length ? null : h('button', { type: 'button', class: 'add-first', onclick: () => go(goal.id) }, 'Add a measure'));
}

function renderHome() {
  const list = goals();
  $('#goals').replaceChildren(...list.map(goalCard));
  $('#empty').hidden = list.length > 0;
}

// -------------------------------------------------------------- one goal ----

const RANGE_KEY = 'lf-goals-range'; // how you look at it stays on this device
let view = { range: '3m', custom: null, ...readRange() };
let cursorDay = null;
let charts = []; // [{ chart, readout }]

function readRange() {
  try {
    return JSON.parse(localStorage.getItem(RANGE_KEY)) ?? {};
  } catch {
    return {};
  }
}
function setRange(change) {
  view = { ...view, ...change };
  cursorDay = null;
  try {
    localStorage.setItem(RANGE_KEY, JSON.stringify(view));
  } catch { /* private mode */ }
  render();
}

/** Move the date every chart on the page is reading. */
function setCursor(day) {
  cursorDay = day;
  for (const { chart, readout } of charts) {
    const { when, text } = chart.cursor(day);
    readout.replaceChildren(h('span', { class: 'muted' }, when), h('strong', {}, text));
  }
}

function rangeBar(days) {
  const chips = m.RANGES.map(([value, text]) =>
    h('button', { type: 'button', class: 'range', 'aria-pressed': String(view.range === value), onclick: () => {
      // "Custom" starts from what is on screen.
      setRange(value === 'custom' && !view.custom ? { range: value, custom: days } : { range: value });
    } }, text));
  const custom = view.range === 'custom'
    ? h('div', { class: 'custom' }, ...['from', 'to'].map((edge) =>
        h('label', {}, edge === 'from' ? 'From' : 'To',
          h('input', { type: 'date', value: view.custom?.[edge] ?? days[edge], onchange: (e) => {
            const next = { ...days, ...view.custom, [edge]: e.target.value };
            if (m.isDay(next.from) && m.isDay(next.to) && next.from < next.to) setRange({ custom: next });
          } }))))
    : null;
  return h('div', { class: 'ranges' }, h('div', { class: 'range-row', role: 'group', 'aria-label': 'Dates shown' }, ...chips), custom);
}

const legend = (items) => h('div', { class: 'legend' }, ...items.map(([kind, text]) => h('span', {}, h('i', { class: kind, 'aria-hidden': 'true' }), text)));

function conflictDays(measure, points) {
  return points.filter((p) => store.conflicts('entries', p.entry.id).value);
}

function measureCard(goal, measure, days, width) {
  const points = pointsOf(measure);
  const readout = h('p', { class: 'readout', 'aria-live': 'polite' });
  const clashes = isTally(measure) ? [] : conflictDays(measure, points);
  let chart;
  let top;
  let keys;
  if (measure.kind === 'lag') {
    const { status } = statusOf(goal, measure);
    chart = lagChart({ measure, points, plan: planOf(goal), ...days, width, move: setCursor, label: `${measure.name} over time` });
    top = [progressBar(status), chip(lagWords(measure, status))];
    keys = m.paceAt(measure, planOf(goal), today()) === null ? null : legend([['key-line', 'Actual'], ['key-pace', 'Pace to the deadline']]);
  } else {
    const status = m.leadStatus(measure, points, today());
    // About 6 px a bar is as thin as one can be and still be picked out.
    const { bars, bucket } = m.leadBars(measure, points, days.from, days.to, today(), Math.floor((width - 54) / 6));
    chart = leadChart({ measure, bars, bucket, today: today(), ...days, width, move: setCursor, label: `${measure.name}, one bar a ${bucket}` });
    const rate = status.of ? `${status.met} of the last ${status.of} ${measure.period}s met` : `No finished ${measure.period}s yet`;
    top = [chip(leadNow(measure, status)), h('span', { class: 'muted' }, `${rate}${status.streak > 1 ? ` · ${status.streak} in a row` : ''}`)];
    keys = legend([['key-met', 'Met'], measure.dir === 'atMost' ? ['key-over', 'Over'] : ['key-short', 'Short']]);
    if (bucket !== measure.period) keys.append(h('span', {}, `Each bar is one ${bucket}’s average per ${measure.period}`));
  }
  charts.push({ chart, readout });

  return h('section', { class: `card ${measure.kind}`, 'data-id': measure.id },
    h('header', {},
      h('div', {},
        h('p', { class: 'kind' }, measure.kind === 'lag' ? 'Lag measure · the result' : 'Lead measure · what you do'),
        h('h2', {}, measure.name),
        h('p', { class: 'muted' }, measure.kind === 'lag'
          ? `From ${m.isMoney(measure.unit) ? m.withUnit(measure.from, measure.unit) : m.fmt(measure.from)} to ${m.withUnit(measure.to, measure.unit)}`
          : leadRule(measure))),
      h('button', { type: 'button', class: 'quiet', 'aria-label': `Edit ${measure.name}`, onclick: () => openMeasure(goal.id, measure.id) }, 'Edit')),
    h('div', { class: 'now' }, ...top),
    clashes.length ? h('button', { type: 'button', class: 'conflict-note', onclick: () => openLog(measure.id, clashes.at(-1).day) },
      `Two different numbers for ${shortDay(clashes.at(-1).day)}. Tap to choose.`) : null,
    readout,
    chart.node,
    keys,
    h('footer', {},
      h('button', { type: 'button', class: 'primary', 'aria-label': `Log ${measure.name}`, onclick: () => openLog(measure.id) }, 'Log'),
      isTally(measure) ? h('span', { class: 'quick' }, ...leadButtons(measure)) : null,
      h('button', { type: 'button', class: 'quiet', onclick: () => openHistory(measure.id) }, `History (${points.length})`)));
}

function renderGoal(goal) {
  // Measured before the page is replaced, so charts are drawn once at full size.
  const width = Math.max(240, Math.floor($('main').clientWidth - 62));
  const measures = measuresOf(goal.id);
  const first = measures.flatMap((x) => pointsOf(x).slice(0, 1).map((p) => p.day)).sort()[0];
  const deadline = measures.some((x) => x.kind === 'lag') ? goal.deadline : null;
  const days = m.rangeDays(view.range, { start: goal.start, deadline, first, today: today(), custom: view.custom });

  const focused = document.activeElement?.closest?.('#goal [data-id]')?.dataset.id;
  const wasChart = document.activeElement?.classList?.contains('chart');
  charts = [];
  const cards = measures.map((x) => measureCard(goal, x, days, width));
  $('#goal').replaceChildren(
    h('div', { class: 'goal-about' },
      h('h2', { class: 'goal-name' }, goal.title || 'Untitled goal'),
      h('p', { class: 'muted' }, deadlineText(goal)),
      goal.why ? h('p', { class: 'why' }, goal.why) : null),
    measures.length ? rangeBar(days) : h('p', { class: 'empty' }, 'Add a lag measure (the result you want) and one or two lead measures (what you will do to get it).'),
    ...cards);
  setCursor(cursorDay && cursorDay >= days.from && cursorDay <= days.to ? cursorDay : null);
  if (focused && wasChart) $(`#goal [data-id="${CSS.escape(focused)}"] .chart`)?.focus({ preventScroll: true });
}

// ----------------------------------------------------------------- routing ----

const openGoalId = () => new URLSearchParams(location.hash.slice(1)).get('g');
let pushed = false;

function go(id) {
  pushed = true;
  location.hash = new URLSearchParams({ g: id }).toString();
}
function home() {
  if (pushed) {
    pushed = false;
    history.back();
  } else location.hash = '';
}

function render() {
  const id = openGoalId();
  const goal = id ? store.get('goals', id) : null;
  $('#goal').hidden = !goal;
  $('#home').hidden = !!goal;
  $('#back').hidden = !goal;
  $('#edit-goal').hidden = !goal;
  $('#new-goal').hidden = !!goal;
  $('#new-measure').hidden = !goal;
  $('h1').textContent = 'Goals';
  document.body.classList.toggle('detail', !!goal);
  // Only the page being looked at is kept up to date; the other is emptied.
  if (goal) {
    $('#goals').replaceChildren();
    $('#empty').hidden = true;
    renderGoal(goal);
  } else {
    charts = [];
    $('#goal').replaceChildren();
    renderHome();
  }
}

window.addEventListener('hashchange', () => {
  cursorDay = null;
  if (!openGoalId()) pushed = false;
  render();
  scrollTo(0, 0);
});
$('#back').addEventListener('click', home);
$('#edit-goal').addEventListener('click', () => openGoal(openGoalId()));
$('#new-goal').addEventListener('click', () => openGoal(null));
$('#new-measure').addEventListener('click', () => openMeasure(openGoalId(), null));

// ----------------------------------------------------------------- dialogs ----

for (const button of document.querySelectorAll('[data-close]')) {
  button.addEventListener('click', () => button.closest('dialog').close());
}

const number = (input) => (input.value.trim() === '' ? NaN : Number(input.value));
const fail = (form, input, message) => {
  form.querySelector('.error').textContent = message;
  input?.focus();
};

// ---- goal ----

const goalSheet = $('#goal-sheet');
const goalForm = $('#goal-form');
let goalEdit = null; // { id, before, why }

function openGoal(id) {
  const goal = id ? store.get('goals', id) : null;
  if (id && !goal) return;
  const f = goalForm.elements;
  goalForm.reset();
  goalForm.querySelector('.error').textContent = '';
  const before = { title: goal?.title ?? '', start: goal?.start ?? today(), deadline: goal?.deadline ?? '' };
  f.title.value = before.title;
  f.start.value = before.start;
  f.deadline.value = before.deadline;
  goalEdit = { id, before, why: goal ? bindText(store, f.why, 'goals', id, 'why') : null };
  if (!goal) f.why.value = '';
  $('#goal-heading').textContent = goal ? 'Edit goal' : 'New goal';
  // "Why it matters" saves as you type, so an existing goal has nothing to cancel.
  goalSheet.querySelector('[data-close]').textContent = goal ? 'Close' : 'Cancel';
  $('#first-lag').hidden = !!goal;
  $('#goal-save').textContent = goal ? 'Save' : 'Create goal';
  $('#goal-delete').hidden = !goal;
  $('#goal-conflict').hidden = true;
  if (goal) conflictPicker(store, $('#goal-conflict'), 'goals', goal, 'title', 'Two names for this goal. Which one?', (title) => {
    f.title.value = title;
    goalEdit.before.title = title;
  });
  goalSheet.showModal();
}

goalForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const f = goalForm.elements;
  const title = f.title.value.trim();
  if (!title) return fail(goalForm, f.title, 'Give the goal a name.');
  const next = { title, start: f.start.value || today(), deadline: f.deadline.value };
  if (next.deadline && next.deadline <= next.start) return fail(goalForm, f.deadline, 'The deadline has to be after the start date.');

  if (goalEdit.id) {
    // Only what you changed: another device may have edited the rest meanwhile.
    const changed = Object.fromEntries(Object.entries(next).filter(([k, v]) => v !== goalEdit.before[k]));
    if (Object.keys(changed).length) await store.update('goals', goalEdit.id, changed);
    goalSheet.close();
    return;
  }

  // The first outcome is optional, but half of one is a mistake worth pointing out.
  const name = f.lagName.value.trim();
  const from = number(f.lagFrom);
  const to = number(f.lagTo);
  const some = name || f.lagFrom.value !== '' || f.lagTo.value !== '';
  if (some && !name) return fail(goalForm, f.lagName, 'Name what you are measuring.');
  if (some && !Number.isFinite(from)) return fail(goalForm, f.lagFrom, 'Where is it now? Enter the starting number.');
  if (some && !Number.isFinite(to)) return fail(goalForm, f.lagTo, 'Where should it get to? Enter the target.');

  const id = crypto.randomUUID();
  await store.insert('goals', { id, ...next, why: f.why.value.trim(), made: Date.now() });
  if (some) {
    await store.insert('measures', { goal: id, kind: 'lag', name, unit: f.lagUnit.value.trim(), from, to, since: next.start, made: Date.now() });
  }
  keepStorage();
  goalSheet.close();
  go(id);
});

goalSheet.addEventListener('close', () => {
  goalEdit?.why?.close();
  goalEdit = null;
  render();
});

$('#goal-delete').addEventListener('click', async () => {
  const { id } = goalEdit;
  goalSheet.close();
  home();
  await store.remove('goals', id);
  toast('Goal deleted', 'Undo', () => store.restore('goals', id));
});

// ---- measure ----

const measureSheet = $('#measure-sheet');
const measureForm = $('#measure-form');
let measureEdit = null;

const FIELDS = {
  lag: { from: 'from', to: 'to' },
  lead: { target: 'target', dir: 'dir', period: 'period', how: 'how' },
};

function showKind() {
  const kind = measureForm.elements.kind.value;
  $('#lag-fields').hidden = kind !== 'lag';
  $('#lead-fields').hidden = kind !== 'lead';
}
measureForm.addEventListener('change', (e) => e.target.name === 'kind' && showKind());

function openMeasure(goalId, id) {
  const measure = id ? store.get('measures', id) : null;
  if (id && !measure) return;
  measureForm.reset();
  measureForm.querySelector('.error').textContent = '';
  const f = measureForm.elements;
  const hasLag = measuresOf(goalId).some((x) => x.kind === 'lag');
  f.kind.value = measure?.kind ?? (hasLag ? 'lead' : 'lag');
  const before = {};
  if (measure) {
    for (const key of ['name', 'unit', ...Object.keys(FIELDS[measure.kind])]) {
      f[key].value = measure[key] ?? '';
      before[key] = f[key].value;
    }
  }
  measureEdit = { goalId, id, before };
  $('#kind-pick').hidden = !!measure;
  $('#measure-heading').textContent = measure ? `Edit ${measure.kind} measure` : 'Add a measure';
  $('#measure-save').textContent = measure ? 'Save' : 'Add';
  $('#measure-delete').hidden = !measure;
  showKind();
  measureSheet.showModal();
}

measureForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const f = measureForm.elements;
  const kind = f.kind.value;
  const name = f.name.value.trim();
  if (!name) return fail(measureForm, f.name, 'Give the measure a name.');
  const values = { name, unit: f.unit.value.trim() };
  if (kind === 'lag') {
    values.from = number(f.from);
    values.to = number(f.to);
    if (!Number.isFinite(values.from)) return fail(measureForm, f.from, 'Enter the starting number.');
    if (!Number.isFinite(values.to)) return fail(measureForm, f.to, 'Enter the target.');
  } else {
    values.target = number(f.target);
    if (!Number.isFinite(values.target) || values.target < 0 || (values.target === 0 && f.dir.value !== 'atMost')) {
      return fail(measureForm, f.target, f.dir.value === 'atMost' ? 'Enter the limit (0 or more).' : 'Enter a number above 0.');
    }
    values.dir = f.dir.value;
    values.period = f.period.value;
    values.how = f.how.value;
  }

  const { goalId, id, before } = measureEdit;
  if (!id) {
    await store.insert('measures', { ...values, goal: goalId, kind, since: today(), made: Date.now() });
  } else {
    const changed = Object.fromEntries(Object.entries(values).filter(([k, v]) => String(v) !== before[k]));
    const old = store.get('measures', id);
    // Switching how a lead measure is logged carries the days over.
    if (changed.how && old) await convert(old, changed.how);
    if (Object.keys(changed).length) await store.update('measures', id, changed);
  }
  keepStorage();
  measureSheet.close();
});

async function convert(measure, how) {
  for (const { day, value } of pointsOf(measure)) await log({ ...measure, how }, day, value);
}

$('#measure-delete').addEventListener('click', async () => {
  const { id } = measureEdit;
  measureSheet.close();
  await store.remove('measures', id);
  toast('Measure deleted', 'Undo', () => store.restore('measures', id));
});

// ---- log one day ----

const logSheet = $('#log-sheet');
const logForm = $('#log-form');
let logging = null; // { id, before }

/** Fill the form with what is already logged on the chosen day. */
function fillLog() {
  const measure = store.get('measures', logging.id);
  const f = logForm.elements;
  const day = f.date.value;
  const entry = store.get('entries', m.entryId(measure.id, day));
  const value = entry ? m.amount(measure, entry) : undefined;
  f.value.value = Number.isFinite(value) ? String(m.tidy(value)) : isTally(measure) ? '0' : '';
  f.note.value = entry?.note ?? '';
  const last = pointsOf(measure).filter((p) => p.day < day).at(-1);
  f.value.placeholder = last ? `Last: ${m.fmt(last.value)}` : '';
  logging.before = { value: f.value.value, note: f.note.value };
  $('#log-delete').hidden = !entry;
  logForm.querySelector('.error').textContent = '';
  const box = $('#log-conflict');
  box.hidden = true;
  if (entry && !isTally(measure)) {
    conflictPicker(store, box, 'entries', entry, 'value', 'Two devices logged different numbers. Which one is right?', (chosen) => {
      f.value.value = String(chosen);
      logging.before.value = f.value.value;
      box.hidden = true;
    });
  }
}

function openLog(measureId, day = today()) {
  const measure = store.get('measures', measureId);
  if (!measure) return;
  logging = { id: measureId };
  logForm.reset();
  const f = logForm.elements;
  f.date.max = today();
  f.date.value = day;
  $('#log-heading').textContent = measure.name;
  const tally = isTally(measure);
  $('#log-value-label').textContent = `${tally ? 'Total for the day' : 'Value'}${measure.unit ? ` (${measure.unit})` : ''}`;
  $('#log-minus').hidden = $('#log-plus').hidden = !tally;
  fillLog();
  logSheet.showModal();
  // A phone keyboard would cover the sheet, so only a number to type gets focus.
  if (!tally) f.value.select();
}

logForm.elements.date.addEventListener('change', () => m.isDay(logForm.elements.date.value) && fillLog());
for (const [button, by] of [['#log-minus', -1], ['#log-plus', 1]]) {
  $(button).addEventListener('click', () => {
    const box = logForm.elements.value;
    box.value = String(Math.max(0, m.tidy((Number(box.value) || 0) + by)));
  });
}

logForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const measure = store.get('measures', logging.id);
  const f = logForm.elements;
  const day = f.date.value;
  const value = number(f.value);
  if (!m.isDay(day) || day > today()) return fail(logForm, f.date, 'Pick today or an earlier day.');
  if (!Number.isFinite(value)) return fail(logForm, f.value, 'Enter a number.');
  const note = f.note.value.trim();
  const id = m.entryId(measure.id, day);
  const sameNumber = f.value.value === logging.before.value && store.get('entries', id);
  const sameNote = note === logging.before.note;
  logSheet.close();
  // Write only what you changed: the number may have moved on another device.
  if (sameNumber) return sameNote ? undefined : store.update('entries', id, { note });
  await log(measure, day, value, sameNote ? undefined : note);
  toast(`Logged ${m.withUnit(value, measure.unit)}${day === today() ? '' : ` for ${shortDay(day)}`}`);
});

$('#log-delete').addEventListener('click', async () => {
  const id = m.entryId(logging.id, logForm.elements.date.value);
  logSheet.close();
  await store.remove('entries', id);
  toast('Entry deleted', 'Undo', () => store.restore('entries', id));
});

// ---- history ----

const historySheet = $('#history-sheet');
let historyOf = null;
let historyShown = 60;

function drawHistory() {
  const measure = store.get('measures', historyOf);
  if (!measure) return historySheet.close();
  const points = pointsOf(measure).reverse();
  $('#history-heading').textContent = measure.name;
  $('#history-list').replaceChildren(...points.slice(0, historyShown).map(({ day, value, entry }) =>
    h('li', {}, h('button', { type: 'button', onclick: () => openLog(measure.id, day) },
      h('span', {}, shortDay(day, true)),
      h('strong', {}, m.withUnit(value, measure.unit)),
      entry.note ? h('span', { class: 'muted' }, entry.note) : null,
      !isTally(measure) && store.conflicts('entries', entry.id).value ? h('span', { class: 'chip bad' }, 'Two numbers, tap to choose') : null))));
  $('#history-empty').hidden = points.length > 0;
  $('#history-more').hidden = points.length <= historyShown;
}

function openHistory(measureId) {
  historyOf = measureId;
  historyShown = 60;
  drawHistory();
  historySheet.showModal();
}
$('#history-more').addEventListener('click', () => {
  historyShown += 200;
  drawHistory();
});
historySheet.addEventListener('close', () => (historyOf = null));

// ------------------------------------------------------------------- live ----

onChange(store, () => {
  goalEdit?.why?.refresh();
  if (historyOf) drawHistory();
  render();
});

let resized;
let widthWas = innerWidth;
window.addEventListener('resize', () => {
  // A phone keyboard changes only the height; charts depend on the width.
  if (innerWidth === widthWas) return;
  widthWas = innerWidth;
  clearTimeout(resized);
  resized = setTimeout(render, 120);
});

// A new day starts while the app is open or in the background.
let shown = today();
const newDay = () => {
  if (today() === shown) return;
  shown = today();
  render();
};
document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && newDay());
setInterval(newDay, 30_000);

render();
registerServiceWorker((apply) => toast('A new version is ready', 'Update', apply, true));
scheduler.start();
