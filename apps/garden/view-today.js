// Today: the sky, what the garden needs now, what is coming, and what could be
// started this week.

import { store, data, today, units, frost, sky, settings, refreshWeather, frostNotice, openSheet, closeAll } from './common.js';
import { h } from './lib/ui.js';
import * as m from './model.js';
import { CROPS, cropOf } from './crops.js';
import { art } from './art.js';
import { look } from './weather.js';
import { water, markPlanting, finishTask, harvestForm, taskForm, sowRound, stopRounds } from './actions.js';
import { plantingSheet, bedSheet, bedForm, plantingForm } from './view-beds.js';
import { cropSheet } from './view-when.js';
import { placeForm } from './view-setup.js';

function weatherCard() {
  const u = units();
  const w = sky.weather;
  const day = today();
  if (!w) {
    return h('section', { class: 'card weather' },
      h('p', {}, sky.busy ? 'Fetching your weather…' : sky.error || 'No weather yet.'),
      sky.busy ? null : h('button', { type: 'button', onclick: () => refreshWeather(true) }, 'Try again'));
  }
  const days = w.days.filter((d) => d.date >= day).slice(0, 7);
  const now = days[0];
  if (!now) return h('section', { class: 'card weather' }, h('p', {}, 'The saved weather is too old. Connect to refresh it.'), h('button', { type: 'button', onclick: () => refreshWeather(true) }, 'Refresh'));
  const past = w.days.filter((d) => d.date < day && d.date >= m.addDays(day, -7));
  const fell = past.reduce((sum, d) => sum + d.rain, 0);
  const [icon, words] = look(w.now?.code ?? now.code);
  const age = Math.round((Date.now() - sky.at) / 3_600_000);
  return h('section', { class: 'card weather', 'aria-label': 'Weather' },
    h('div', { class: 'spread' },
      h('div', { class: 'row' }, h('span', { class: 'big' }, m.temp(w.now?.temp ?? now.tmax, u)), h('span', { class: 'emoji' }, icon),
        h('div', {}, h('strong', {}, words), h('p', { class: 'muted' }, `High ${m.temp(now.tmax, u)} · Low ${m.temp(now.tmin, u)}`))),
      h('button', { type: 'button', class: 'quiet icon', 'aria-label': 'Refresh weather', onclick: () => refreshWeather(true) }, sky.busy ? '…' : '↻')),
    h('div', { class: 'week' }, ...days.map((d, i) => h('div', { class: d.tmin <= m.FROST_C ? 'frosty' : d.tmax >= m.HEAT_C ? 'hot' : null, title: look(d.code)[1] },
      h('b', {}, i === 0 ? 'Today' : m.fmtDay(d.date, { weekday: true }).split(',')[0]),
      h('span', {}, look(d.code)[0]),
      h('span', {}, m.temp(d.tmax, u)),
      h('span', { class: 'muted' }, m.temp(d.tmin, u)),
      h('span', { class: 'rainamt' }, d.rain >= 1 ? m.rainText(d.rain, u) : '')))),
    h('p', { class: 'muted' }, [
      `Rain, last 7 days: ${m.rainText(fell, u)}`,
      now.soil != null ? `soil ${m.temp(now.soil, u)}` : null,
    ].filter(Boolean).join(' · ')),
    sky.error || age >= 3 ? h('p', { class: 'muted warn-text' }, `${sky.error || 'Saved weather.'} Updated ${age < 1 ? 'under an hour' : age < 48 ? `${age} h` : `${Math.round(age / 24)} days`} ago.`) : null);
}

function actionFor(item) {
  const p = item.planting ? store.get('plantings', item.planting) : null;
  const act = (text, run) => h('button', { type: 'button', class: 'act', 'aria-label': `${text}: ${item.title}`, onclick: run }, text);
  const day = today();
  if (item.type === 'water') return act('Watered', () => water(item.bed, item.water.mm));
  if (item.type === 'start') return act('Started', () => markPlanting(p, { started: day }, 'Marked as started'));
  if (item.type === 'harden') return act('Started', () => markPlanting(p, { hardened: day }, 'Hardening off'));
  if (item.type === 'plant') return act(p.method === 'sow' ? 'Sown' : 'Planted', () => markPlanting(p, { planted: day }, 'In the ground'));
  if (item.type === 'harvest') return act('Picked', () => harvestForm({ planting: p.id }));
  if (item.type === 'task') return act('Done', () => finishTask(store.get('tasks', item.task)));
  if (item.type === 'again') return act('Sown', () => sowRound(item.again));
  return null;
}

/** A sow-again nudge: do it now, plan it, or stop asking. */
function againSheet(lastId) {
  const last = store.get('plantings', lastId);
  if (!last) return;
  const crop = cropOf(last);
  openSheet(`Sow more ${crop.name.toLowerCase()}`, () => [
    h('p', {}, `The last round went in ${m.fmtDay(last.planted)}. Sowing about every ${crop.again} days keeps the harvest coming.`),
    h('button', { type: 'button', class: 'primary', onclick: () => { closeAll(); sowRound(lastId); } }, 'I sowed it today'),
    h('button', { type: 'button', onclick: () => { closeAll(); plantingForm({ crop: last.crop, bed: last.bed, variety: last.variety }); } }, 'Plan it for another day'),
    h('button', { type: 'button', class: 'quiet', onclick: () => { closeAll(); stopRounds(lastId); } }, 'Stop reminding me'),
  ]);
}

function open(item) {
  if (item.again) return againSheet(item.again);
  if (item.planting) return plantingSheet(item.planting);
  if (item.task) return taskForm(item.task);
  if (item.bed) return bedSheet(item.bed);
}

function todoRow(item) {
  const extra = item.type === 'water' ? `About ${m.volumeText(item.water.litres, units())}.` : item.type === 'frost' ? `Low ${m.temp(item.low, units())}.` : item.type === 'heat' ? `High ${m.temp(item.high, units())}.` : '';
  return h('li', { class: item.type, 'data-key': item.key },
    h('span', { class: 'emoji', 'aria-hidden': 'true' }, item.crop ? art(item.crop) : item.icon),
    h('button', { type: 'button', class: 'body', onclick: () => open(item) },
      h('span', { class: 'title' }, item.title),
      h('span', { class: 'note' }, [item.detail, extra].filter(Boolean).join(' ')),
      item.late && item.type !== 'harvest' && item.type !== 'again' ? h('span', { class: 'late' }, `${item.late} day${item.late === 1 ? '' : 's'} overdue`) : null),
    actionFor(item));
}

function comingRow(item) {
  return h('li', { 'data-key': item.key },
    h('span', { class: 'emoji', 'aria-hidden': 'true' }, item.crop ? art(item.crop) : item.icon),
    h('button', { type: 'button', class: 'body', onclick: () => open(item) },
      h('span', { class: 'title' }, item.title),
      h('span', { class: 'note' }, m.fmtDay(item.due, { weekday: true }))));
}

function welcome(s, beds, plantings) {
  if (s.lat != null && beds.length && plantings.length) return null;
  const step = (done, n, text, button, run) => h('div', { class: 'spread' },
    h('span', { class: done ? 'muted' : null }, `${done ? '✓' : n} ${text}`),
    done ? null : h('button', { type: 'button', class: 'primary', onclick: run }, button));
  return h('section', { class: 'card', 'aria-label': 'Get started' },
    h('h2', {}, 'Set up your garden'),
    step(s.lat != null, '1.', 'Say where it is, for weather and frost dates', 'Set place', placeForm),
    step(beds.length > 0, '2.', 'Add a bed or a pot', 'Add bed', () => bedForm()),
    step(plantings.length > 0, '3.', 'Plan your first plant', 'Plant', () => plantingForm()));
}

export function renderToday() {
  const d = data();
  const s = d.settings;
  const day = today();
  const { items, soon } = m.agenda(d, sky.weather, day);
  const out = [];
  out.push(welcome(s, d.beds, d.plantings));
  if (s.lat != null) out.push(weatherCard());

  out.push(h('div', { class: 'section' }, h('h2', {}, 'To do today'), h('button', { type: 'button', class: 'quiet', onclick: () => taskForm() }, '+ Reminder')));
  out.push(items.length
    ? h('ul', { class: 'todo', id: 'todo' }, ...items.map(todoRow))
    : h('p', { class: 'card muted' }, d.plantings.length || d.tasks.length ? 'Nothing needs you today. 🌿' : 'Jobs appear here once something is planned.'));

  if (soon.length) out.push(h('div', { class: 'section' }, h('h2', {}, 'Next two weeks')), h('ul', { class: 'todo', id: 'soon' }, ...soon.map(comingRow)));

  const f = frost();
  if (f.spring && f.fall) {
    const growing = new Set(d.plantings.filter((p) => !p.ended).map((p) => p.crop));
    const list = m.plantable(CROPS, f, day, 30).filter((x) => !growing.has(x.crop.id)).slice(0, 8);
    out.push(h('div', { class: 'section' }, h('h2', {}, list.some((x) => x.open) ? 'Good to start now' : 'Coming into season'), h('a', { href: '#when' }, 'All')));
    out.push(list.length
      ? h('div', { class: 'chips wrapped', id: 'now-chips' }, ...list.map((x) => h('button', { type: 'button', onclick: () => cropSheet(x.crop.id) },
          art(x.crop.id), `${x.crop.name}${x.open ? '' : ` · ${m.fmtDay(x.day)}`}`)))
      : h('p', { class: 'card muted' }, `Nothing to start for a month. ${seedNote(f, day)}`));
  } else if (s.lat != null) {
    out.push(frostNotice());
  }
  return out.filter(Boolean);
}

function seedNote(f, day) {
  const next = m.plantable(CROPS, f, day, 200)[0];
  return next ? `Next up: ${next.crop.name.toLowerCase()} on ${m.fmtDay(next.day)}.` : '';
}
