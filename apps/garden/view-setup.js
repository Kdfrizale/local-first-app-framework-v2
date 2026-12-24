// Where the garden is, its frost dates, and how reminders reach the phone.

import { store, data, today, units, settings, saveSettings, openSheet, closeSheet, redrawSheet, onLeave, climateWatchers, field, input, select, setPlace, locateDevice, needClimate, climate, useFoundFrost } from './common.js';
import { h, toast } from './lib/ui.js';
import { searchPlaces } from './weather.js';
import * as m from './model.js';
import { cropOf } from './crops.js';
import { workflow, workflowLink, ics } from './reminders.js';

/** Use this device's position, or look a town up by name or postal code. */
function placePicker(done) {
  const status = h('p', { class: 'muted', role: 'status' });
  const results = h('ul', { class: 'pick' });
  const choose = async (place) => {
    await setPlace(place);
    done();
  };
  const locate = h('button', { type: 'button', class: 'primary', onclick: async () => {
    locate.disabled = true;
    status.textContent = 'Finding you…';
    try {
      await choose(await locateDevice());
    } catch (e) {
      status.textContent = e.message;
    }
    locate.disabled = false;
  } }, '📍 Use my location');
  const search = h('form', { novalidate: true, onsubmit: async (e) => {
    e.preventDefault();
    const q = e.target.elements.place.value.trim();
    if (!q) return;
    status.textContent = 'Searching…';
    try {
      const found = await searchPlaces(q);
      status.textContent = found.length ? '' : 'No match. Try the town name alone.';
      results.replaceChildren(...found.map((p) => h('li', {}, h('button', { type: 'button', onclick: () => choose(p) }, p.name))));
    } catch (err) {
      status.textContent = navigator.onLine ? err.message : 'You are offline. Looking places up needs a connection.';
    }
  } },
    field('Or type your town or ZIP code', input('place', '', { placeholder: 'Town or ZIP', enterkeyhint: 'search' })),
    h('button', { type: 'submit' }, 'Search'));
  return [locate, search, status, results, h('p', { class: 'muted small' }, 'Only a rounded position (about a kilometre) is saved, and sent to Open-Meteo for the weather.')];
}

export function placeForm() {
  openSheet('Where is your garden?', () => placePicker(closeSheet));
}

/** Month and day as a date box; only the month and day are kept. */
function frostField(text, key, value) {
  const year = today().slice(0, 4);
  return field(text, input(key, value ? `${year}-${value}` : '', { type: 'date', onchange: async (e) => {
    if (!m.isDay(e.target.value)) return;
    await saveSettings({ [key]: e.target.value.slice(5), frostSource: 'manual' });
  } }));
}

/** The dates in use and where they came from. Nothing here needs filling in. */
function frostInfo() {
  const s = settings();
  const year = today().slice(0, 4);
  const date = (md) => m.fmtDay(`${year}-${md}`);
  const out = h('div', { class: 'frost-info' });
  const say = (text) => out.append(h('p', { class: 'muted small' }, text));
  if (s.lat == null) {
    say('Set your place and these are looked up for you.');
    return out;
  }
  const rows = [['Last spring frost', s.frostSpring], ['First autumn frost', s.frostFall]].filter(([, md]) => md);
  if (rows.length) out.append(h('dl', { class: 'facts' }, ...rows.flatMap(([k, md]) => [h('dt', {}, k), h('dd', {}, `about ${date(md)}`)])));
  if (climate.busy) say('Looking them up from 20 years of weather near you…');
  else if (s.frostSource === 'manual') say('Changed by you.');
  else if (s.frostSource === 'history') say(`Looked up for you from ${s.frostYears} years of weather history near your garden (zone about ${s.zone}).${s.frostSafe ? ` In 9 years of 10, spring frost is over by ${date(s.frostSafe)}.` : ''}`);
  else if (s.frostSource === 'none') say('It rarely freezes here.');
  if (!climate.busy && (climate.error || !s.frostSource)) {
    say(climate.error || 'Not looked up yet.');
    out.append(h('button', { type: 'button', class: 'primary', onclick: () => needClimate(undefined, true) }, 'Try again'));
  }
  if (!climate.busy && s.frostSource === 'manual') out.append(h('button', { type: 'button', onclick: useFoundFrost }, 'Use the looked-up dates'));
  return out;
}

function frostCard() {
  const boxes = h('div', { class: 'frost-edit', hidden: true },
    h('p', { class: 'muted small' }, 'Only if your yard frosts differently, say in a low spot.'),
    h('div', { class: 'pair' },
      frostField('Last in spring', 'frostSpring', settings().frostSpring),
      frostField('First in autumn', 'frostFall', settings().frostFall)));
  const change = h('button', { type: 'button', class: 'quiet', hidden: settings().lat == null, onclick: () => {
    boxes.hidden = !boxes.hidden;
    change.textContent = boxes.hidden ? 'Change' : 'Done';
  } }, 'Change');
  return h('section', { class: 'card', id: 'frost' }, h('h3', {}, '❄️ Frost dates'), frostInfo(), boxes, change);
}

/** The lookup finishes later: refresh the card in place, without moving a date box being typed in. */
function followFrost() {
  const card = document.getElementById('frost');
  if (!card) return;
  card.querySelector('.frost-info').replaceWith(frostInfo());
  for (const box of card.querySelectorAll('input')) {
    const md = settings()[box.name];
    if (box !== document.activeElement) box.value = md ? `${today().slice(0, 4)}-${md}` : '';
  }
}

function reminderSection() {
  const box = h('section', { class: 'card' }, h('h3', {}, '🔔 Reminders on your phone'),
    h('p', { class: 'small' }, 'A web app cannot reliably wake a closed phone by itself. These two can.'),
    h('details', { id: 'daily' }, h('summary', {}, 'Daily garden list, through GitHub'), h('div', { id: 'daily-body' }, h('p', { class: 'muted' }, 'Checking sync…'))),
    h('details', {}, h('summary', {}, 'Planting dates in your calendar'),
      h('p', { class: 'small' }, 'Each planting also has its own “Remind me in Google Calendar” button. To add every coming date at once, save this file and import it at calendar.google.com (Settings, Import) on a computer.'),
      h('button', { type: 'button', onclick: exportCalendar }, 'Save calendar file')));
  fillDaily(box.querySelector('#daily-body'));
  return box;
}

async function fillDaily(into) {
  const sync = await store.getMeta('settings');
  if (!sync) return into.replaceChildren(h('p', { class: 'small' }, 'First connect your data repository: close this, then tap the status button at the top.'));
  const s = settings();
  if (s.lat == null) return into.replaceChildren(h('p', { class: 'small' }, 'First set where your garden is.'));
  const appUrl = new URL('./', location.href).href;
  const hour = s.remindHour ?? 7;
  const yaml = workflow({ appUrl, hour, timeZone: s.tz ?? Intl.DateTimeFormat().resolvedOptions().timeZone });
  const hours = Array.from({ length: 15 }, (_, i) => i + 5).map((x) => [String(x), `${((x + 11) % 12) + 1}:00 ${x < 12 ? 'am' : 'pm'}`]);
  const code = h('textarea', { class: 'code', rows: '6', readonly: true, 'aria-label': 'Workflow file' }, yaml);
  into.replaceChildren(
    h('p', { class: 'small' }, `Each morning a small job in ${sync.repo} reads your garden and the forecast. If something needs you, it opens an issue assigned to you, and GitHub notifies your phone.`),
    field('Around', select('hour', hours, String(hour), { onchange: async (e) => { await saveSettings({ remindHour: Number(e.target.value) }); fillDaily(into); } })),
    h('ol', { class: 'steps small' },
      h('li', {}, 'Install the GitHub app on your phone, sign in, and turn on notifications for assignments.'),
      h('li', {}, 'Tap the button below. GitHub opens with the file filled in; press “Commit changes”. (Sign in to GitHub in that browser.)'),
      h('li', {}, 'To test it now: in the repository, open Actions, “Garden reminders”, “Run workflow”.')),
    h('a', { class: 'button primary', id: 'add-workflow', href: workflowLink(sync.repo, sync.branch, yaml), target: '_blank', rel: 'noreferrer' }, 'Add the reminder to GitHub'),
    h('details', {}, h('summary', {}, 'See the file'), code),
    h('p', { class: 'muted small' }, `It runs the script published at ${appUrl}, with permission only to read this data and open issues. If you change the time, add the file again.`));
}

function calendarEvents() {
  const d = data();
  const day = today();
  const events = [];
  for (const p of d.plantings.filter((x) => !x.ended)) {
    const crop = cropOf(p);
    const name = crop.name.toLowerCase();
    const s = m.stage(p);
    if (s === 'planned') events.push({ key: `p-${p.id}`, due: p.plan, title: `${p.method === 'sow' ? 'Sow' : p.method === 'indoors' ? 'Start' : 'Plant'} ${name}` });
    if (s !== 'growing' && p.method === 'indoors') events.push({ key: `t-${p.id}`, due: m.groundDay(p, crop), title: `Transplant ${name}` });
    events.push({ key: `h-${p.id}`, due: m.harvestWindow(p, crop).from, title: `Check ${name} for harvest` });
  }
  for (const t of d.tasks.filter((x) => !x.done)) events.push({ key: `r-${t.id}`, due: t.next, title: t.title, every: t.every });
  return events.filter((e) => e.every || e.due >= day);
}

function exportCalendar() {
  const events = calendarEvents();
  if (!events.length) return toast('Nothing coming up to add yet.');
  const url = URL.createObjectURL(new Blob([ics(events)], { type: 'text/calendar' }));
  h('a', { href: url, download: 'garden.ics' }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function settingsSheet() {
  openSheet('Garden settings', () => {
    const s = settings();
    const moving = h('details', { open: s.lat == null }, h('summary', {}, s.lat == null ? 'Set your place' : 'Change place'), ...placePicker(() => redrawSheet(true)));
    return [
      h('section', { class: 'card' },
        h('h3', {}, '📍 Place'),
        s.lat != null ? h('p', {}, `${s.place} `, h('span', { class: 'muted' }, `(${s.lat}, ${s.lon})`)) : null,
        moving),
      frostCard(),
      h('section', { class: 'card' },
        h('h3', {}, 'Units'),
        h('div', { class: 'seg' }, ...[['us', '°F, inches, gallons'], ['metric', '°C, mm, litres']].map(([v, text]) =>
          h('button', { type: 'button', 'aria-pressed': String(units() === v), onclick: async () => { await saveSettings({ units: v }); redrawSheet(true); } }, text)))),
      reminderSection(),
      h('details', {}, h('summary', {}, 'Where the advice comes from'),
        h('ul', { class: 'small' },
          ...[
            ['Planting windows and spacing: Virginia Cooperative Extension 426-331', 'https://pubs.ext.vt.edu/426/426-331/426-331.html'],
            ['Indoor starts and soil temperature: University of New Hampshire Extension', 'https://extension.unh.edu/resource/growing-vegetables-when-plant-your-vegetable-garden-fact-sheet'],
            ['Days to harvest: University of Missouri Extension G6201', 'https://extension.missouri.edu/publications/g6201/2'],
            ['Flowers: University of Illinois Extension', 'https://extension.illinois.edu/sites/default/files/2024-01/Veggie%20Annual%20planting%20dates%202020.pdf'],
            ['Watering method: FAO Irrigation and Drainage Paper 56', 'https://www.fao.org/4/X0490e/x0490e0e.htm'],
            ['Weather data: Open-Meteo.com (CC BY 4.0)', 'https://open-meteo.com/'],
          ].map(([text, href]) => h('li', {}, h('a', { href, target: '_blank', rel: 'noreferrer' }, text)))),
        h('p', { class: 'muted small' }, 'Herbs and a few crops use common rules of thumb and say so. Watering is an estimate: a finger in the soil is still the best check.')),
    ];
  });
  const unsubscribe = store.subscribe(followFrost);
  climateWatchers.add(followFrost);
  onLeave(() => {
    unsubscribe();
    climateWatchers.delete(followFrost);
  });
}
