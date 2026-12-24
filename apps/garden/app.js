// Garden: plan beds, know when to plant for your frost dates, and water when the
// weather says so. Everything works offline; weather is kept from the last look.
// Screens are in view-*.js, the arithmetic in model.js, the plants in crops.js.

import { $, store, scheduler, settings, onRepaint, redrawSheet, loadCachedWeather, refreshWeather, needClimate, openSheet, closeAll, today } from './common.js';
import { h, toast, onChange } from './lib/ui.js';
import { registerServiceWorker } from './lib/pwa.js';
import { renderToday } from './view-today.js';
import { renderBeds, bedForm, plantingForm } from './view-beds.js';
import { renderWhen } from './view-when.js';
import { renderSeeds, seedForm } from './view-seeds.js';
import { renderJournal, addInJournal } from './view-journal.js';
import { settingsSheet } from './view-setup.js';

const VIEWS = {
  today: { title: 'Garden', render: renderToday },
  beds: { title: 'Beds', render: renderBeds, add: ['+ Add', () => openSheet('Add', () => [
    h('button', { type: 'button', class: 'primary', onclick: () => { closeAll(); plantingForm(); } }, '🌱 A plant'),
    h('button', { type: 'button', onclick: () => { closeAll(); bedForm(); } }, '🪴 A bed or pot'),
  ])] },
  when: { title: 'Calendar', render: renderWhen },
  seeds: { title: 'Seeds', render: renderSeeds, add: ['+ Add', () => seedForm()] },
  journal: { title: 'Journal', render: renderJournal, add: ['+ Add', () => addInJournal()] },
};

const current = () => (VIEWS[location.hash.slice(1)] ? location.hash.slice(1) : 'today');
let shown = null;

function render() {
  const name = current();
  const view = VIEWS[name];
  const main = $('#view');
  // Do not swap the page out from under someone typing in the search box.
  const busy = main.contains(document.activeElement) && document.activeElement.type === 'search' && shown === name;
  if (!busy) {
    main.replaceChildren(...view.render());
    if (shown !== name) window.scrollTo(0, 0);
    shown = name;
  }
  $('#title').textContent = view.title;
  const s = settings();
  $('#subtitle').textContent = name === 'today'
    ? [new Date().toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: s.tz }), s.place === 'My garden' ? null : s.place?.split(',')[0]].filter(Boolean).join(' · ')
    : '';
  const fab = $('#fab');
  fab.hidden = !view.add;
  fab.textContent = view.add?.[0] ?? '';
  for (const link of document.querySelectorAll('.tabs a')) link.toggleAttribute('aria-current', link.hash === `#${name}`);
}

onRepaint(() => {
  render();
  redrawSheet();
});
window.addEventListener('hashchange', () => {
  closeAll();
  render();
});
$('#fab').addEventListener('click', () => VIEWS[current()].add?.[1]());
$('#setup').addEventListener('click', () => settingsSheet());

let lastPlace = `${settings().lat},${settings().lon}`;
onChange(store, () => {
  render();
  redrawSheet();
  // The place may have arrived from another device.
  const now = `${settings().lat},${settings().lon}`;
  if (now !== lastPlace) {
    lastPlace = now;
    refreshWeather(true);
  }
});

const wake = () => {
  if (document.visibilityState !== 'visible') return;
  refreshWeather();
  render();
};
document.addEventListener('visibilitychange', wake);
window.addEventListener('online', () => {
  refreshWeather();
  needClimate();
});
let day = today();
setInterval(() => {
  if (today() === day) return;
  day = today();
  render();
  refreshWeather();
}, 60_000);

await loadCachedWeather();
render();
registerServiceWorker((apply) => toast('A new version is ready', 'Update', apply, true));
scheduler.start();
refreshWeather();

