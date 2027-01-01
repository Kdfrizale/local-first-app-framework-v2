// Home, a category, a course, and every lesson by date.

import { byNewest, dayLabel } from '../lib/dates.js';
import { FOLDER, keepLocal } from '../lib/files.js';
import { categoryHash, courseHash, hasPage, keepGoing, onlyCourse } from '../lib/hub.js';
import { lessons, prefs, savePrefs, states } from '../lib/library.js';
import { strength } from '../lib/review.js';
import { h } from '../lib/ui.js';
import { loadLessons } from './loading.js';
import { marksLine } from './marks.js';
import { upLink } from './nav.js';
import { mixButton } from './quiz.js';
import { $, askForLesson, button, connection, copy, done, fold, found, go, newest, part, plural, queue, render, scheduler, store, tint, where } from './shared.js';

function emptyScreen() {
  const sample = async () => {
    const html = await (await fetch('./example.lesson.html')).text();
    await keepLocal(store, { sample: html });
    await loadLessons();
    render();
  };
  return [
    h('section', { class: 'panel' },
      h('h2', {}, connection ? 'No lessons yet' : 'Bring in your lessons'),
      connection
        ? h('p', {}, 'Lesson files saved to ', h('code', {}, FOLDER), ' in ', h('strong', {}, connection.repo), ' show up here.')
        : h('p', {}, 'Connect your private data repository. Lesson files in its ', h('code', {}, FOLDER), ' folder show up here and work offline.'),
      h('div', { class: 'stack' },
        connection ? button('Copy what to ask your AI', () => copy(askForLesson()), 'primary')
          : scheduler ? button('Connect GitHub', () => $('#sync').click(), 'primary') : null,
        button('Try a sample lesson', sample, scheduler || connection ? '' : 'primary'))),
  ];
}

// Home shows what to pick up, what is new, and every category. A category opens
// to its courses, a course to its lessons. All of it comes from the lesson files.
let alphabetical = false;
try { alphabetical = localStorage.getItem('lessons-sort') === 'az'; } catch { /* stays by use */ }
function sortByName(value) {
  alphabetical = value;
  try { localStorage.setItem('lessons-sort', value ? 'az' : 'used'); } catch { /* remembered until closed */ }
}

const pins = () => new Set(prefs(store).pins ?? []);
const pinKey = (x) => (x.subject ? `${x.subject}\n${x.name}` : x.name);
/** Pinned first, then by name or by what was used last. */
function ordered(list, byName = alphabetical) {
  const pinned = pins();
  return [...list].sort((a, b) => pinned.has(pinKey(b)) - pinned.has(pinKey(a))
    || (byName ? 0 : b.used - a.used) || a.name.localeCompare(b.name));
}
function pinButton(x) {
  const pinned = pins();
  const on = pinned.has(pinKey(x));
  return h('button', { type: 'button', class: 'pin', 'aria-pressed': String(on), onclick: async () => {
    on ? pinned.delete(pinKey(x)) : pinned.add(pinKey(x));
    await savePrefs(store, { pins: [...pinned] });
    render();
  } }, on ? '★ Pinned' : '☆ Pin');
}

const fill = (x) => h('span', { class: 'meter2' }, h('i', { style: `width:${x.total ? (x.done / x.total) * 100 : 0}%` }));
const holdsNew = (x, latest) => (latest && x.lessons.some((l) => l.id === latest.id) ? h('span', { class: 'fresh' }, 'New') : null);
export const group = (...children) => h('div', { class: 'group' }, ...children);
/** The newest lesson, while it is still to be worked through. */
function unreadNewest() {
  const l = newest(lessons(store));
  return l && !done(l) ? l : null;
}

/** A lesson as one line. */
export function row(l, { mark: sign, sub, fresh, current } = {}) {
  return h('a', { class: current ? 'row current' : 'row', href: `#/lesson/${part(l.id)}`, style: tint(l) },
    h('span', { class: 'tick', 'aria-label': done(l) ? 'Done' : null }, done(l) ? '✓' : sign ?? '•'),
    h('span', { class: 'txt' }, h('b', {}, l.manifest.title), sub ? h('small', {}, sub) : null),
    fresh ? h('span', { class: 'fresh' }, 'New') : null);
}

/** A course or a category being worked through: name, what is next, how far. */
export function progressRow(x, href, sub, extra) {
  return h('a', { class: 'row course', href, style: tint(x.subject ?? x.name) },
    h('span', { class: 'txt' }, h('b', {}, x.name), sub ? h('small', {}, sub) : null, fill(x)),
    extra,
    h('span', { class: 'count' }, `${x.done} of ${x.total}`));
}

function ongoing() {
  const { begun, start } = keepGoing(found, done);
  if (!begun.length && !start) return [];
  const line = ({ course, next }) => {
    const steps = course.sequence.steps;
    return progressRow({ ...course, done: steps.filter(done).length, total: steps.length }, `#/lesson/${part(next.id)}`, `Next: ${next.manifest.title}`);
  };
  return [h('h3', { class: 'sec' }, begun.length ? 'Keep going' : 'Start here'), group(...(begun.length ? begun : [start]).map(line))];
}

function recent(live, latest) {
  return [
    h('div', { class: 'sechead' }, h('h3', { class: 'sec' }, 'Recently added'), h('a', { class: 'more', href: '#/dates' }, 'All by date ›')),
    group(...[...live].sort(byNewest).slice(0, 3).map((l) => row(l, { sub: where(l), fresh: l.id === latest?.id }))),
  ];
}

function tiles(latest) {
  const pinned = pins();
  return [
    h('div', { class: 'sechead' },
      h('h3', { class: 'sec' }, plural(found.size, 'category', 'categories')),
      found.size > 1 ? button(alphabetical ? 'A to Z ⇅' : 'Recently used ⇅', () => { sortByName(!alphabetical); render(); }, 'more') : null),
    h('div', { class: 'tiles' }, ...ordered(found.values()).map((c) => h('a', { class: 'tile', href: categoryHash(c.name), style: tint(c.name) },
      h('b', {}, `${pinned.has(c.name) ? '★ ' : ''}${c.name}`),
      h('span', { class: 'sub' }, h('small', {}, plural(c.total, 'lesson')), holdsNew(c, latest)),
      fill(c)))),
  ];
}

export function homeScreen() {
  const all = lessons(store);
  if (!all.length) return emptyScreen();
  const live = all.filter((l) => l.status !== 'archived');
  const reviewing = live.filter((l) => l.status === 'reviewing');
  const archived = all.filter((l) => l.status === 'archived');
  const due = queue().items.length;
  const latest = unreadNewest();
  const review = states(store);
  return [
    due ? button(`Review ${plural(due, 'card')}`, () => go('#/review'), 'primary wide reviewbtn') : null,
    h('a', { class: 'searchbox', href: '#/search' }, `Search ${plural(all.length, 'lesson')}`),
    mixButton(),
    marksLine(),
    ...ongoing(),
    ...(live.length ? [...recent(live, latest), ...tiles(latest)] : []),
    reviewing.length ? fold('in-review', `In review · ${reviewing.length}`, [group(...reviewing.map((l) => row(l, { sub: [where(l), strengthNote(l, review)].filter(Boolean).join(' · ') })))], 'quiet-fold') : null,
    archived.length ? fold('archived', `Archived · ${archived.length}`, [group(...archived.map((l) => row(l, { sub: where(l) })))], 'quiet-fold') : null,
  ];
}

/** These pages have no header: a trail back up, and search. */
const trailBar = (...steps) => h('div', { class: 'crumbs' },
  h('nav', { 'aria-label': 'You are here' }, ...steps.flatMap(([text, href], i) => [i ? h('span', { 'aria-hidden': 'true' }, '›') : null, upLink(i ? text : `‹ ${text}`, href)])),
  h('a', { class: 'find', href: '#/search' }, 'Search'));

const head = (x, counts) => h('div', { class: 'pagehead' },
  h('h2', {}, x.name), h('p', {}, counts), pinButton(x), fill(x));

/** The lessons of a course: a sequence numbered, with what is still to come. */
function courseLessons(course, latest) {
  const steps = course.sequence?.steps ?? [];
  const next = steps.find((l) => !done(l));
  const begun = steps.some((l) => done(l) || !!l.opened);
  return group(
    ...course.lessons.map((l) => {
      const i = steps.findIndex((x) => x.id === l.id);
      return row(l, { mark: i < 0 ? null : String(i + 1), fresh: l.id === latest?.id, current: begun && l.id === next?.id });
    }),
    ...(course.sequence?.upcoming ?? []).map((title) => h('div', { class: 'row planned' }, h('span', { class: 'tick' }), h('span', { class: 'txt' }, h('b', {}, title), h('small', {}, 'Not written yet')))));
}

const gone = () => [h('p', {}, 'There is nothing here now.'), upLink('Go to your lessons', '#/')];

export function subjectScreen(name) {
  const category = found.get(name);
  if (!category) return gone();
  const latest = unreadNewest();
  const only = onlyCourse(category);
  const courses = ordered(category.courses.values());
  const entry = (course) => (hasPage(course)
    ? progressRow(course, courseHash(course), null, holdsNew(course, latest))
    : row(course.lessons[0], { sub: course.name === name ? null : course.name, fresh: course.lessons[0].id === latest?.id }));
  const groups = [
    ['In progress', courses.filter((c) => c.begun && c.done < c.total)],
    ['Not started', courses.filter((c) => !c.begun)],
    ['Finished', courses.filter((c) => c.done === c.total)],
  ].filter(([, list]) => list.length);
  return [
    h('div', { class: 'page', style: tint(name) },
      trailBar(['Home', '#/']),
      head(category, only ? `${category.done} of ${category.total} done` : `${plural(category.courses.size, 'course')}, ${plural(category.total, 'lesson')}`),
      mixButton(name),
      ...(only
        ? [only.name === name ? null : h('h3', { class: 'sec' }, only.name), courseLessons(only, latest)]
        : groups.flatMap(([title, list]) => [h('h3', { class: 'sec' }, `${title} · ${list.length}`), group(...list.map(entry))])).filter(Boolean)),
  ];
}

export function courseScreen(subject, name) {
  const course = found.get(subject)?.courses.get(name);
  if (!course) return gone();
  return [
    h('div', { class: 'page', style: tint(subject) },
      trailBar(['Home', '#/'], [subject, categoryHash(subject)]),
      head(course, `${course.done} of ${course.total} done`),
      mixButton(subject, name),
      courseLessons(course, unreadNewest())),
  ];
}

// A few weeks' worth at a time: hundreds of rows at once are slow and unread.
const PAGE = 50;
let datesShown = PAGE;
export function datesScreen() {
  const latest = unreadNewest();
  const all = lessons(store).filter((x) => x.status !== 'archived').sort(byNewest);
  const days = new Map();
  for (const l of all.slice(0, datesShown)) {
    const day = l.when ? new Date(l.when.at).toDateString() : '';
    days.set(day, [...(days.get(day) ?? []), l]);
  }
  const older = all.length - datesShown;
  return [
    ...[...days.values()].flatMap((list) => [
      h('h3', { class: 'day' }, list[0].when ? dayLabel(list[0].when.at) : 'No date'),
      group(...list.map((l) => row(l, { sub: where(l), fresh: l.id === latest?.id }))),
    ]),
    older > 0 ? button(`Show older lessons (${older} more)`, () => { datesShown += PAGE; render(); }, 'wide') : null,
  ];
}
const strengthNote = (l, review) => {
  const s = strength(l.manifest, review, Date.now());
  return s ? `${Math.round(s.recall * 100)}% remembered` : '';
};
