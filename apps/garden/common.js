// What every screen shares: the store, the weather, settings, and the one
// bottom sheet (which stacks, so Back returns to where you were).

import config from './app.config.js';
import { openStore } from './lib/store.js';
import { createSyncEngine } from './lib/sync.js';
import { createScheduler } from './lib/scheduler.js';
import { mountSyncUI } from './lib/sync-ui.js';
import { h } from './lib/ui.js';
import { keepStorage } from './lib/pwa.js';
import * as m from './model.js';
import { fetchWeather, fetchClimate, roundPos } from './weather.js';

export const $ = (sel) => document.querySelector(sel);
export const store = await openStore(config);
export const engine = createSyncEngine(store);
export const scheduler = createScheduler(store, engine);
mountSyncUI({ store, engine, scheduler, pill: $('#sync') });

// --------------------------------------------------------------- settings ----

export const settings = () => store.get('garden', 'settings') ?? {};
export const saveSettings = async (values) => {
  await store.insert('garden', { id: 'settings', ...values });
  keepStorage();
};
export const units = () => settings().units ?? (/-US$/i.test(navigator.language) ? 'us' : 'metric');
export const today = () => m.localDay(new Date(), settings().tz);
export const frost = () => ({ spring: settings().frostSpring, fall: settings().frostFall });
export const data = () => ({
  settings: settings(),
  beds: [...store.all('beds')].sort((a, b) => (a.made ?? 0) - (b.made ?? 0) || (a.id < b.id ? -1 : 1)),
  plantings: store.all('plantings'),
  waterings: store.all('waterings'),
  tasks: store.all('tasks'),
  seeds: store.all('seeds'),
  harvests: store.all('harvests'),
});

// ---------------------------------------------------------------- weather ----
// A device-only cache: each device asks for its own, and the last answer serves
// offline. It is not synced.

export const sky = { weather: null, at: 0, error: '', busy: false };
let paint = () => {};
export const onRepaint = (fn) => (paint = fn);
export const repaint = () => paint();

const place = () => {
  const s = settings();
  return s.lat == null ? null : { lat: s.lat, lon: s.lon, key: `${roundPos(s.lat)},${roundPos(s.lon)}` };
};

export async function loadCachedWeather() {
  const cached = await store.getMeta('weather');
  if (cached && cached.key === place()?.key) Object.assign(sky, { weather: cached.data, at: cached.at });
}

let asking = null;
export function refreshWeather(force = false) {
  const where = place();
  if (!where) {
    Object.assign(sky, { weather: null, at: 0, error: '' });
    return Promise.resolve();
  }
  if (asking?.key === where.key) return asking.done;
  const done = (async () => {
    const cached = await store.getMeta('weather');
    if (cached?.key !== where.key) Object.assign(sky, { weather: null, at: 0 });
    const fresh = sky.weather && Date.now() - sky.at < 3_600_000 && m.localDay(new Date(sky.at), sky.weather.tz) === m.localDay(new Date(), sky.weather.tz);
    if (fresh && !force) return needClimate(where);
    sky.busy = true;
    sky.error = '';
    paint();
    try {
      const weather = await fetchWeather(where);
      if (place()?.key !== where.key) return;
      Object.assign(sky, { weather, at: Date.now() });
      await store.setMeta('weather', { key: where.key, at: sky.at, data: weather });
      if (!settings().tz) await saveSettings({ tz: weather.tz });
    } catch (e) {
      sky.error = navigator.onLine === false || e instanceof TypeError ? 'Offline. Showing the last weather seen.' : e.message;
    } finally {
      sky.busy = false;
      paint();
    }
    await needClimate(where);
  })().finally(() => (asking = null));
  asking = { key: where.key, done };
  return done;
}

export const climate = { busy: false, error: '' };
/** Called when a frost lookup starts or ends, so an open sheet can follow. */
export const climateWatchers = new Set();
const tell = () => {
  paint();
  for (const fn of climateWatchers) fn();
};
/** Frost dates for a lookup result, as saved in settings. */
const frostValues = (found) => ({
  frostSource: found.spring && found.fall ? 'history' : 'none',
  frostSpring: found.spring, frostFall: found.fall, frostSafe: found.springSafe, frostEarly: found.fallEarly,
  zone: found.zone, frostYears: found.years,
});
const NO_FROST = frostValues({ spring: null, fall: null, springSafe: null, fallEarly: null, zone: null, years: null });

let lookingFor = null;
/** Look up frost dates for the place, once, unless they were changed by hand. */
export async function needClimate(where = place(), force = false) {
  if (!where || lookingFor === where.key) return;
  const s = settings();
  if (!force && (s.frostSource === 'manual' || s.frostFor === where.key)) return;
  lookingFor = where.key;
  Object.assign(climate, { busy: true, error: '' });
  tell();
  try {
    const found = await fetchClimate(where, today());
    if (place()?.key !== where.key) return;
    if (!found.years) throw new Error('No weather history came back.');
    // The looked-up answer is kept too, so a change by hand can be undone offline.
    await saveSettings({ frostFor: where.key, frostFound: { key: where.key, ...found }, ...frostValues(found) });
  } catch {
    if (lookingFor === where.key) climate.error = 'The frost dates could not be looked up. It will try again when you are online.';
  } finally {
    // A lookup for a newer place may have taken over.
    if (lookingFor === where.key) {
      lookingFor = null;
      climate.busy = false;
      tell();
    }
  }
}

/** Go back from dates changed by hand to the looked-up ones. */
export async function useFoundFrost() {
  const where = place();
  const found = settings().frostFound;
  if (where && found?.key === where.key) await saveSettings({ frostFor: where.key, ...frostValues(found) });
  else await needClimate(where, true);
}

/** Where frost dates should be but are not: what is happening, and a retry. */
export function frostNotice() {
  const s = settings();
  const retry = () => h('button', { type: 'button', class: 'primary', onclick: () => needClimate(undefined, true) }, 'Try again');
  const text = climate.busy ? 'Looking up your frost dates from 20 years of weather near you…'
    : climate.error ? climate.error
    : s.frostSource === 'none' ? 'It rarely freezes here, so there are no frost dates to plan around.'
    : s.frostSource === 'manual' ? 'Only one frost date is filled in. Settings can put the looked-up ones back.'
    : 'Your frost dates are not looked up yet.';
  return h('section', { class: 'card', id: 'frost-notice' }, h('p', { class: 'muted' }, text),
    climate.busy || s.frostSource === 'none' || s.frostSource === 'manual' ? null : retry());
}

export async function setPlace({ lat, lon, name, tz }) {
  // Rounded before it is stored or sent: about a kilometre. Units are saved too,
  // so the phone reminder speaks the same ones.
  const at = { lat: roundPos(lat), lon: roundPos(lon) };
  const moved = place()?.key !== `${at.lat},${at.lon}`;
  // Somewhere new: the old place's frost dates no longer apply.
  await saveSettings({ ...at, place: name, tz: tz ?? null, units: units(), ...(moved ? { ...NO_FROST, frostSource: null, frostFor: null, frostFound: null } : {}) });
  climate.error = '';
  needClimate();
  refreshWeather(true);
}

export function locateDevice() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error('This browser cannot give a location. Type your town instead.'));
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => resolve({ lat: coords.latitude, lon: coords.longitude, name: 'My garden' }),
      (e) => reject(new Error(e.code === 1 ? 'Location is blocked for this app. Type your town instead.' : 'Could not find this device. Type your town instead.')),
      { timeout: 15_000, maximumAge: 600_000 },
    );
  });
}

// ------------------------------------------------------------------ sheet ----

const sheet = $('#sheet');
const stack = [];

/**
 * Open a sheet on top of any open one. `body(close)` returns its nodes. A `live`
 * sheet is redrawn when data changes (but never while you are typing in it).
 */
export function openSheet(title, body, { live = false } = {}) {
  stack.push({ title, body, live });
  draw(true);
  if (!sheet.open) sheet.showModal();
}

function draw(top) {
  const page = stack.at(-1);
  if (!page) return;
  const nodes = page.body();
  if (nodes === null) return closeSheet(); // what it showed is gone
  $('#sheet-title').textContent = typeof page.title === 'function' ? page.title() : page.title;
  $('#sheet-back').hidden = stack.length < 2;
  const scrolled = sheet.scrollTop;
  const plot = sheet.querySelector('.plot-wrap');
  const at = plot && [plot.scrollLeft, plot.scrollTop];
  $('#sheet-body').replaceChildren(...[nodes].flat().filter(Boolean));
  sheet.scrollTop = top ? 0 : scrolled;
  // A big bed stays where it was scrolled to while squares are tapped.
  if (!top && at) sheet.querySelector('.plot-wrap')?.scrollTo(...at);
}

const typing = () => sheet.contains(document.activeElement) && /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName) && !['checkbox', 'radio', 'file'].includes(document.activeElement.type);

/** Redraw the top sheet. `force` is for a sheet that changes its own contents. */
export function redrawSheet(force = false) {
  if (sheet.open && (force || (stack.at(-1)?.live && !typing()))) draw(false);
}

const leaving = new Set();
/** Run when the top sheet goes away (to save a half-typed note). */
export const onLeave = (fn) => leaving.add({ depth: stack.length, fn });
function left(depth) {
  for (const item of [...leaving]) {
    if (item.depth <= depth) continue;
    leaving.delete(item);
    item.fn();
  }
}

export function closeSheet() {
  document.activeElement?.blur(); // commit a half-typed field
  stack.pop();
  left(stack.length);
  if (stack.length) draw(true);
  else sheet.close();
}
export function closeAll() {
  document.activeElement?.blur();
  stack.length = 0;
  left(0);
  if (sheet.open) sheet.close();
}
$('#sheet-back').addEventListener('click', closeSheet);
$('#sheet-close').addEventListener('click', closeAll);
// The phone's back gesture steps back one sheet at a time.
sheet.addEventListener('cancel', (event) => {
  if (stack.length < 2) return;
  event.preventDefault();
  closeSheet();
});
sheet.addEventListener('close', () => {
  // The back gesture or Escape closes the dialog itself.
  if (sheet.open) return;
  stack.length = 0;
  left(0);
  $('#sheet-body').replaceChildren();
});

// ------------------------------------------------------------------ bits ----

export const uid = () => crypto.randomUUID();

/** A <label> with its control. */
export const field = (text, control) => h('label', {}, text, control);
export const input = (name, value, attrs = {}) => {
  const node = h('input', { name, autocomplete: 'off', ...attrs });
  if (value != null) node.value = value;
  return node;
};
export function select(name, options, value, attrs = {}) {
  const node = h('select', { name, ...attrs }, ...options.map(([v, text]) => h('option', { value: v }, text)));
  if (value != null) node.value = value;
  return node;
}
export function checkbox(name, text, checked, attrs = {}) {
  const box = h('input', { type: 'checkbox', name, ...attrs });
  box.checked = !!checked;
  return h('label', { class: 'check-row' }, box, text);
}
/** Set CSS from script: the page's security policy forbids style attributes. */
export function styled(node, styles) {
  Object.assign(node.style, styles);
  return node;
}
export const gauge = (share, dry) => {
  const node = h('div', { class: dry ? 'gauge dry' : 'gauge', role: 'img', 'aria-label': `${Math.round(share * 100)}%` }, styled(h('i', {}), { width: `${Math.round(Math.max(0.03, Math.min(1, share)) * 100)}%` }));
  return node;
};
