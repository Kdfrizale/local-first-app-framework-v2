// What every screen needs: the store, the sync state, how the library is shaped
// as of this draw, and the small pieces screens are built from.

import { byNewest } from '../lib/dates.js';
import { FOLDER } from '../lib/files.js';
import { frameDoc } from '../lib/frame.js';
import { subjectOf } from '../lib/glance.js';
import { categories, pageOf } from '../lib/hub.js';
import { lesson, lessons, prefs, states, today } from '../lib/library.js';
import { buildQueue } from '../lib/review.js';
import { isDone, placeOf, sequences } from '../lib/sequence.js';
import { h, toast } from '../lib/ui.js';
import { here, up } from './nav.js';

export const $ = (sel) => document.querySelector(sel);
export const view = $('#view');
export const preview = document.querySelector('meta[name="library-preview"]')?.content;

// Filled in by app.js and loading.js; every importer sees the current value.
export let store = null;
export let scheduler = null;
export let connection = null; // { repo } once GitHub sync is set up
export let resolved = {}; // what an AI says it did about your flags
export let render = () => {};
export let redraw = () => {};
export function provide(values) {
  if ('store' in values) store = values.store;
  if ('scheduler' in values) scheduler = values.scheduler;
  if ('connection' in values) connection = values.connection;
  if ('resolved' in values) resolved = values.resolved;
  if ('render' in values) render = values.render;
  if ('redraw' in values) redraw = values.redraw;
}

export const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
export const go = (hash) => { location.hash = hash; };
export const part = encodeURIComponent;
// A colour per category, handed out in the order they began, so a new one never
// changes the colour of one already known.
const PALETTE = ['blue', 'orange', 'plum', 'teal', 'red'];
let colours = new Map();
// Sequences, categories, and which lessons have been worked through, as of this screen.
export let paths = new Map();
export let found = new Map();
let tried = new Set();
export const done = (l) => isDone(l, tried);
export function paint() {
  const all = lessons(store);
  paths = sequences(all);
  tried = new Set(store.all('attempts').map((a) => a.lesson));
  found = categories(all.filter((l) => l.status !== 'archived'), done);
  const began = new Map();
  for (const l of all) {
    const at = l.when?.at ?? Infinity;
    const name = subjectOf(l.manifest);
    if (!began.has(name) || at < began.get(name)) began.set(name, at);
  }
  colours = new Map([...began].sort((a, b) => a[1] - b[1] || String(a[0]).localeCompare(String(b[0]))).map(([name], i) => [name, `var(--c-${PALETTE[i % PALETTE.length]})`]));
}
/** The colour of a category, or of the category a lesson belongs to. */
export const tint = (of) => `--c:${colours.get(of?.manifest ? subjectOf(of.manifest) : of) ?? 'var(--accent)'}`;
/** "25 min", "3 hours", "2 days": how long until something is due. */
export const inTime = (ms) => (ms < 3_600_000 ? plural(Math.max(1, Math.round(ms / 60_000)), 'minute') : ms < 20 * 3_600_000 ? plural(Math.round(ms / 3_600_000), 'hour') : plural(Math.max(1, Math.round(ms / 86_400_000)), 'day'));

/** Card and question text: line breaks and `code`, never markup. */
export function rich(text, tag = 'p', cls) {
  const node = h(tag, { class: cls });
  String(text ?? '').split(/(`[^`]+`)/).forEach((bit) => {
    if (bit.startsWith('`') && bit.endsWith('`') && bit.length > 1) node.append(h('code', {}, bit.slice(1, -1)));
    else node.append(bit);
  });
  return node;
}

export const button = (text, onclick, cls) => h('button', { type: 'button', onclick, class: cls }, text);
export const link = (text, href, cls) => h('a', { href, class: cls }, text);
export const section = (title, ...children) => [h('h3', {}, title), ...children];
/** Two ways out of a finished quiz or practice: the course, or the lesson. */
export function wayOut(id) {
  const l = lesson(store, id);
  const page = l ? pageOf(found, l) : '#/';
  return [
    button(`Back to ${page === '#/' ? 'your lessons' : page.startsWith('#/course') ? l.manifest.course : subjectOf(l.manifest)}`, () => up(page), 'primary wide'),
    l ? button('Back to the lesson', () => up(`#/lesson/${part(id)}`), 'wide') : null,
  ];
}
export const copy = (text) => navigator.clipboard.writeText(text).then(() => toast('Copied'), () => toast('Copy was blocked'));

// Keep folds open when the screen redraws under them.
export const unfolded = new Set();
export function fold(key, summary, children, cls) {
  const node = h('details', { class: cls, open: unfolded.has(key) }, h('summary', {}, summary), ...children);
  node.addEventListener('toggle', () => (node.open ? unfolded.add(key) : unfolded.delete(key)));
  return node;
}

let downloads;
export async function saveFile(filename, data, type) {
  const blob = new Blob([data], { type });
  if (preview && window.claude?.use) {
    downloads ??= await window.claude.use('downloads');
    if (downloads) return downloads.save({ filename, data: blob }).catch(() => toast('The file was not saved'));
    return toast('This preview cannot save files. The installed app can.');
  }
  const a = h('a', { href: URL.createObjectURL(blob), download: filename });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export function lessonFrame(l, options, cls, title) {
  const frame = h('iframe', { class: cls, title, sandbox: 'allow-scripts allow-popups allow-popups-to-escape-sandbox' });
  frame.srcdoc = frameDoc(l.html, options);
  return frame;
}
// A mention tapped inside a lesson. The spot is kept so Back returns to it.
export const spots = new Map();
addEventListener('message', (event) => {
  const id = event.data?.openLesson;
  if (typeof id !== 'string') return;
  const from = [...document.querySelectorAll('iframe')].find((f) => f.contentWindow === event.source);
  if (!from) return;
  if (!lesson(store, id)) return toast('That lesson is not here');
  if (from.classList.contains('reader') && Number.isFinite(event.data.y)) spots.set(here.hash, event.data.y);
  go(`#/read/${part(id)}`);
});
addEventListener('message', (event) => {
  const height = event.data?.lessonHeight;
  if (!Number.isFinite(height)) return;
  for (const frame of document.querySelectorAll('iframe.auto')) {
    if (frame.contentWindow === event.source) frame.style.height = `${Math.min(height, 6000) + 2}px`; // its own border
  }
});

export const widgetCard = (l, w) => h('li', { class: 'widget', style: tint(l) },
  h('a', { href: `#/widget/${part(l.id)}/${part(w.id)}` },
    h('strong', {}, w.title), h('span', { class: 'gist' }, w.about), h('span', { class: 'facts' }, `From ${l.manifest.title}`)));

/** "System design · 4 of 9", or just the course for a lesson that stands alone. */
export function where(l) {
  const place = placeOf(paths, l);
  return place ? `${l.manifest.course} · ${place.at} of ${place.sequence.steps.length}` : l.manifest.course;
}
/** The most recently made lesson, unless it is archived. */
export const newest = (all) => all.filter((l) => l.when && l.status !== 'archived').sort(byNewest)[0];

export const askForLesson = () => `Write a lesson about [topic] for my Lessons app. Follow apps/lessons/LESSON-FORMAT.md in my local-first app repository, check the file with scripts/validate-lesson.mjs, and commit it to ${FOLDER} in my private data repository${connection ? ` (${connection.repo})` : ''}.`;

export function queue() {
  const p = prefs(store);
  const t = today(store);
  return buildQueue({ lessons: lessons(store), states: states(store), now: Date.now(), newPerDay: p.newPerDay, maxPerDay: p.maxPerDay, doneToday: t.cards, introducedToday: t.introduced });
}
