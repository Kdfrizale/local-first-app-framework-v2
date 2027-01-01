// Search over lessons, widgets and facts.

import { byNewest } from '../lib/dates.js';
import { categoryHash, courseHash, hasPage } from '../lib/hub.js';
import { lessons } from '../lib/library.js';
import { createIndex, snippet } from '../lib/search.js';
import { pageTextCache } from '../lib/texts.js';
import { h } from '../lib/ui.js';
import { group, progressRow } from './home.js';
import { button, fold, found, link, part, rich, section, store, tint, widgetCard } from './shared.js';

let query = '';
let index = null;
/** After the lessons change. */
export const forgetIndex = () => { index = null; };

let texts = null; // the words of each page, kept on the device between starts
const readText = () => (texts ??= pageTextCache(store));
let warming = 0;
/** Read the pages in quiet moments, so the first search does not have to. */
export async function warmSearch() {
  const turn = ++warming;
  const cache = readText();
  await cache.load();
  const all = lessons(store);
  let at = 0;
  const idle = globalThis.requestIdleCallback ?? ((work) => setTimeout(() => {
    const end = Date.now() + 8;
    work({ timeRemaining: () => Math.max(0, end - Date.now()) });
  }, 30));
  const slice = (deadline) => {
    if (turn !== warming) return;
    do {
      if (at < all.length) cache.of(all[at++]);
      // Saved along the way, so closing the app early does not lose the work.
      if (at % 100 === 0 || at === all.length) cache.keep(all).catch(() => { /* a later start reads them again */ });
    } while (at < all.length && deadline.timeRemaining() > 4);
    if (at < all.length) idle(slice);
  };
  if (all.length) idle(slice);
}

function buildIndex() {
  const docs = [];
  for (const l of lessons(store)) {
    const m = l.manifest;
    docs.push({ type: 'lesson', lessonId: l.id, title: m.title, tags: [m.course, ...(m.tags ?? [])], text: `${m.summary ?? ''} ${readText().of(l)} ${l.notes}` });
    for (const w of m.widgets ?? []) docs.push({ type: 'widget', lessonId: l.id, id: w.id, title: w.title, tags: [...(w.tags ?? []), ...(m.tags ?? [])], text: `${w.about} ${m.title}` });
    for (const c of m.cards ?? []) docs.push({ type: 'card', lessonId: l.id, id: c.id, title: c.front, tags: m.tags, text: c.back });
  }
  return createIndex(docs);
}
// How many widgets "All widgets" shows, and which kinds of result are shown in full.
const PAGE = 40;
let widgetsShown = PAGE;
const inFull = new Set();
let searched = '';

/** All widgets, newest lessons first, built only when opened. */
function everyWidget() {
  const all = lessons(store).sort(byNewest).flatMap((l) => (l.manifest.widgets ?? []).map((w) => [l, w]));
  if (!all.length) return null;
  const list = h('ul', { class: 'cards' });
  const next = button('', () => { widgetsShown += PAGE; fill(); }, 'wide');
  const node = fold('all-widgets', `All widgets · ${all.length}`, [list, next], 'quiet-fold');
  function fill() {
    if (!node.open) return;
    list.append(...all.slice(list.childElementCount, widgetsShown).map(([l, w]) => widgetCard(l, w)));
    const left = all.length - list.childElementCount;
    next.textContent = `Show more widgets (${left} left)`;
    next.hidden = !left;
  }
  node.addEventListener('toggle', fill);
  fill();
  return node;
}
export function searchScreen() {
  const results = h('div', {});
  const box = h('input', { type: 'search', id: 'q', placeholder: 'Half remember it? Type what you can', 'aria-label': 'Search lessons, widgets and facts', autocomplete: 'off' });
  box.value = query;
  const tags = new Map();
  for (const l of lessons(store)) for (const tag of l.manifest.tags ?? []) tags.set(tag, (tags.get(tag) ?? 0) + 1);
  const common = [...tags].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([tag]) => tag);
  const run = () => {
    query = box.value;
    if (!query.trim()) {
      return results.replaceChildren(...[
        h('p', { class: 'muted' }, 'Finds lessons, single widgets and single facts.'),
        common.length ? h('div', { class: 'chips wrap' }, ...common.map((tag) => button(tag, () => { box.value = tag; run(); }, 'chip'))) : null,
        everyWidget(),
      ].filter(Boolean));
    }
    index ??= buildIndex();
    const hits = index(query);
    const names = new Map(lessons(store).map((l) => [l.id, l]));
    if (query !== searched) {
      searched = query;
      inFull.clear();
    }
    const total = (type) => hits.filter((f) => f.type === type).length;
    const of = (type, n) => hits.filter((f) => f.type === type).slice(0, inFull.has(type) ? undefined : n);
    const rest = (type, shown, what) => (total(type) > shown.length ? button(`Show all ${total(type)} ${what}`, () => { inFull.add(type); run(); }, 'wide') : null);
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    const matches = (text) => words.every((w) => text.toLowerCase().includes(w));
    const hubs = [...found.values()].filter((c) => matches(c.name)).slice(0, 4);
    const courses = [...found.values()].flatMap((c) => [...c.courses.values()])
      .filter((c) => c.name !== c.subject && hasPage(c) && matches(`${c.subject} ${c.name}`)).slice(0, 6);
    const pages = [
      ...hubs.map((c) => progressRow(c, categoryHash(c.name), 'Category')),
      ...courses.map((c) => progressRow(c, courseHash(c), c.subject)),
    ];
    const widgets = of('widget', 6).map((f) => ({ l: names.get(f.lessonId), w: names.get(f.lessonId).manifest.widgets.find((w) => w.id === f.id) }));
    const inLessons = of('lesson', 6);
    const facts = of('card', 8);
    results.replaceChildren(...[
      ...(pages.length ? section('Categories and courses', group(...pages)) : []),
      ...(widgets.length ? section('Widgets', h('ul', { class: 'cards' }, ...widgets.map(({ l, w }) => widgetCard(l, w))), rest('widget', widgets, 'widgets')) : []),
      ...(inLessons.length ? section('Lessons', h('ul', { class: 'cards' }, ...inLessons.map((f) => h('li', { style: tint(names.get(f.lessonId)) }, h('a', { href: `#/lesson/${part(f.lessonId)}` }, h('strong', {}, f.title), h('span', { class: 'muted clamp' }, snippet(f.text, query)))))), rest('lesson', inLessons, 'lessons')) : []),
      ...(facts.length ? section('Facts', ...facts.map((f) => fold(`search:${f.lessonId}:${f.id}`, f.title, [rich(f.text), link(names.get(f.lessonId).manifest.title, `#/lesson/${part(f.lessonId)}`)], 'fact')), rest('card', facts, 'facts')) : []),
      hits.length || pages.length ? null : h('p', { class: 'empty' }, 'No match. Try fewer or different words.'),
    ].filter(Boolean));
  };
  box.addEventListener('input', run);
  run();
  if (!query) queueMicrotask(() => box.focus());
  return [box, results];
}
