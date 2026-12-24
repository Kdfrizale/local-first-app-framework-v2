// When to plant: the whole catalogue on one year, anchored to your frost dates.

import { data, today, units, frost, sky, settings, openSheet, input, frostNotice } from './common.js';
import { h } from './lib/ui.js';
import * as m from './model.js';
import { CROPS, cropById, cropOf } from './crops.js';
import { plantingForm } from './view-beds.js';
import { art } from './art.js';
import { calendarLink } from './reminders.js';
import { placeForm } from './view-setup.js';

const HARDY = { tender: 'Frost kills it', half: 'Takes a light frost', hardy: 'Shrugs off frost' };
const FILTERS = [['now', 'Plant now'], ['soon', 'Next 2 months'], ['mine', 'My plants'], ['all', 'Everything']];
let filter = 'now';
let query = '';

const yearShare = (day, year) => m.daysBetween(`${year}-01-01`, day) / 365;

/** Bars for one crop: indoor starts and outdoor windows that touch this year. */
function bars(crop, f, year) {
  const out = [];
  const add = (cls, from, to, text) => {
    const a = Math.max(0, yearShare(from, year));
    const b = Math.min(1, yearShare(to, year));
    if (b <= a) return;
    out.push({ cls, a, b, text });
  };
  for (const y of [year - 1, year, year + 1]) {
    for (const w of m.windowsFor(crop, f, y)) {
      add(w.season === 'fall' ? 'k-fall' : 'k-spring', w.from, w.to, `${w.season === 'fall' ? 'autumn' : 'spring'} outside ${m.fmtDay(w.from)} to ${m.fmtDay(w.to)}`);
      if (crop.indoor) {
        const lead = Math.round((crop.indoor[0] + crop.indoor[1]) / 2) * 7;
        add('k-indoor', m.addDays(w.from, -lead), m.addDays(w.to, -lead), `indoors ${m.fmtDay(m.addDays(w.from, -lead))} to ${m.fmtDay(m.addDays(w.to, -lead))}`);
      }
    }
  }
  return out;
}

function track(crop, f, year, day) {
  const box = h('span', { class: 'tl-track', 'aria-hidden': 'true' });
  const place = (node, a, b) => {
    node.style.left = `${(a * 100).toFixed(2)}%`;
    if (b != null) node.style.width = `${((b - a) * 100).toFixed(2)}%`;
    box.append(node);
  };
  // Shade the usual frosty months at each end.
  place(h('u', {}), 0, yearShare(`${year}-${f.spring}`, year));
  place(h('u', {}), yearShare(`${year}-${f.fall}`, year), 1);
  for (const bar of bars(crop, f, year)) place(h('i', { class: bar.cls }), bar.a, bar.b);
  place(h('b', {}), yearShare(day, year));
  return box;
}

export function renderWhen() {
  const f = frost();
  const day = today();
  const year = Number(day.slice(0, 4));
  if (!f.spring || !f.fall) {
    if (settings().lat != null) return [frostNotice()];
    return [h('section', { class: 'card' },
      h('p', {}, 'Say where your garden is, and planting dates are worked out for you.'),
      h('button', { type: 'button', class: 'primary', onclick: placeForm }, 'Set place'))];
  }
  const list = h('div', { class: 'timeline', id: 'timeline' });
  const open = m.plantable(CROPS, f, day, 0);
  const soon = m.plantable(CROPS, f, day, 60);
  const mine = new Set(data().plantings.filter((p) => !p.ended).map((p) => p.crop));
  const sets = { now: open.map((x) => x.crop), soon: soon.map((x) => x.crop), mine: CROPS.filter((c) => mine.has(c.id)), all: CROPS };
  const show = () => {
    const q = query.trim().toLowerCase();
    const crops = q ? CROPS.filter((c) => c.name.toLowerCase().includes(q)) : sets[filter];
    list.replaceChildren(...crops.map((crop) => h('button', { type: 'button', class: 'tl-row', 'data-crop': crop.id,
      'aria-label': `${crop.name}. ${bars(crop, f, year).map((b) => b.text).join(', ')}`, onclick: () => cropSheet(crop.id) },
      h('span', { class: 'tl-name' }, art(crop.id), h('span', {}, crop.name)), track(crop, f, year, day))),
    crops.length ? '' : h('p', { class: 'empty' }, q ? 'No plant by that name.' : filter === 'mine' ? 'Nothing planned yet.' : 'Nothing to plant right now. Try “Next 2 months”.'));
  };
  const search = input('q', query, { type: 'search', placeholder: 'Search plants', 'aria-label': 'Search plants', oninput: (e) => { query = e.target.value; show(); } });
  const chips = h('div', { class: 'chips wrapped' }, ...FILTERS.map(([v, text]) => h('button', { type: 'button', 'aria-pressed': String(v === filter), onclick: (e) => {
    filter = v;
    query = search.value = '';
    for (const c of chips.children) c.setAttribute('aria-pressed', String(c === e.target));
    show();
  } }, `${text}${v === 'now' ? ` (${sets.now.length})` : ''}`)));
  show();
  const s = settings();
  return [
    h('p', { class: 'muted' }, `Last spring frost about ${m.fmtDay(`${year}-${f.spring}`)}, first autumn frost about ${m.fmtDay(`${year}-${f.fall}`)}${s.zone ? ` · zone ${s.zone}` : ''}.`),
    chips,
    search,
    h('div', { class: 'legend' }, ...[['k-indoor', 'Start indoors'], ['k-spring', 'Outside, spring'], ['k-fall', 'Outside, autumn'], ['k-frost', 'Frost']].map(([c, text]) => h('span', {}, h('i', { class: c }), text))),
    h('section', { class: 'card' },
      h('div', { class: 'tl-months', 'aria-hidden': 'true' }, h('div', {}, String(year)), h('div', {}, ...'JFMAMJJASOND'.split('').map((x) => h('span', {}, x)))),
      list),
  ];
}

export function cropSheet(id, { plain = false } = {}) {
  const crop = cropById(id);
  openSheet(crop.name, () => {
    const u = units();
    const f = frost();
    const day = today();
    const year = Number(day.slice(0, 4));
    const windows = [year, year + 1].flatMap((y) => m.windowsFor(crop, f, y)).filter((w) => w.to >= day).slice(0, 2);
    const soil = sky.weather?.days.find((d) => d.date === day)?.soil;
    const fact = (k, v) => (v ? [h('dt', {}, k), h('dd', {}, v)] : []);
    const dtm = crop.dtm[1] >= 365 ? 'Perennial: the first real harvest is a year or more out' : `${crop.dtm[0]} to ${crop.dtm[1]} days`;
    const next = m.methodsFor(crop).map((method) => [method, m.nextStart(crop, method, f, day)]).filter(([, n]) => n).sort((a, b) => a[1].day.localeCompare(b[1].day))[0];
    const warm = crop.soil && soil != null && soil < m.fToC(crop.soil);
    const mine = data().plantings.filter((p) => !p.ended && cropOf(p).id === id).length;
    return [
      h('div', { class: 'row' }, h('span', { class: 'hero' }, art(id)), mine ? h('p', { class: 'tag' }, `${mine} in your garden`) : null),
      h('dl', { class: 'facts' },
        ...windows.flatMap((w) => fact(w.season === 'fall' ? 'Autumn window' : 'Spring window', `${m.fmtDay(w.from, { year: w.from.slice(0, 4) !== day.slice(0, 4) })} to ${m.fmtDay(w.to)}`)),
        ...fact('Start indoors', crop.indoor ? `${crop.indoor[0]} to ${crop.indoor[1]} weeks before planting out` : null),
        ...fact('Spacing', m.lengthText(crop.spacing, u)),
        ...fact('To harvest', dtm),
        ...fact('Frost', HARDY[crop.hardy]),
        ...fact('Sow when soil is', crop.soil ? `${m.temp(m.fToC(crop.soil), u)} or warmer` : null),
        ...fact('Family', crop.family)),
      warm ? h('p', { class: 'warn-text' }, `Your soil is about ${m.temp(soil, u)} today: still cold for sowing it.`) : null,
      crop.rough ? h('p', { class: 'muted small' }, 'Some of these numbers are common rules of thumb, not from the extension guides.') : null,
      plain ? null : h('button', { type: 'button', class: 'primary', onclick: () => plantingForm({ crop: id }) }, 'Add to my garden'),
      !plain && next ? h('a', { class: 'button', target: '_blank', rel: 'noreferrer', href: calendarLink({ title: `${next[0] === 'sow' ? 'Sow' : next[0] === 'indoors' ? 'Start' : 'Plant'} ${crop.name.toLowerCase()}`, day: next[1].day, details: `Window closes ${m.fmtDay(next[1].to)}` }) }, `📅 Remind me ${m.fmtDay(next[1].day)}`) : null,
    ];
  });
}
