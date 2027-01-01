// Screens. Lesson files come from lib/files.js, your progress from lib/library.js,
// and lesson pages only ever run inside frames.

import config from './app.config.js';
import { openStore } from './lib/store.js';
import { createSyncEngine } from './lib/sync.js';
import { createScheduler } from './lib/scheduler.js';
import { createGitHub } from './lib/github.js';
import { mountSyncUI } from './lib/sync-ui.js';
import { h, toast, onChange } from './lib/ui.js';
import { registerServiceWorker, keepStorage } from './lib/pwa.js';
import { memoryStore } from './lib/memory-store.js';
import { carryOver } from './lib/carry-over.js';
import { FOLDER, cached, shownEntries, keepLocal, pullLessons } from './lib/files.js';
import { useFiles, fileProblems, lessons, lesson, states, prefs, savePrefs, mark, setStatus, grade, undoGrade, skipCard, addMissed, today } from './lib/library.js';
import { buildQueue, lessonCards, stateKey, strength, nextDue } from './lib/review.js';
import { schedule, label } from './lib/fsrs.js';
import { createIndex, snippet } from './lib/search.js';
import { pageText } from './lib/text.js';
import { frameDoc, widgetFile } from './lib/frame.js';
import { relatedTo } from './lib/related.js';
import { byNewest, dayLabel } from './lib/dates.js';
import { glanceOf, subjectOf } from './lib/glance.js';
import { sequences, placeOf, isDone } from './lib/sequence.js';
import { categories, hasPage, onlyCourse, categoryHash, courseHash, pageOf, keepGoing } from './lib/hub.js';
import { stepsBack, under } from './lib/trail.js';
import { picture } from './lib/pictures.js';
import { locate } from './lib/anchor.js';
import { NOTE, COLORS, tagMap, tagOf, menuTags, isFlag, readResolved, flagState, marksOf, openFlags, byMade, picked, spot, askToFix } from './lib/marks.js';
import { pickQuestions, answered, shuffle, optionOrder } from './lib/mixed.js';

const $ = (sel) => document.querySelector(sel);
const view = $('#view');
const preview = document.querySelector('meta[name="library-preview"]')?.content;

let store;
try {
  store = await openStore(config);
} catch {
  store = memoryStore(config);
}
if (!preview) await carryOver(store).catch((error) => toast(`Could not bring over your old data: ${error.message}`));

let scheduler = null;
if (preview || store.temporary) {
  $('#sync').textContent = store.temporary ? 'Preview · not saved' : 'Preview';
  $('#sync').disabled = true;
} else {
  const engine = createSyncEngine(store);
  scheduler = createScheduler(store, engine);
  mountSyncUI({ store, engine, scheduler, pill: $('#sync') });
}

// ----------------------------------------------------------- lesson files ----
let connection = null; // { repo } once GitHub sync is set up
let loadedAt = null;
let index = null;
let resolved = {}; // what an AI says it did about your flags

async function loadLessons() {
  const cache = await cached(store);
  useFiles(shownEntries(cache));
  resolved = readResolved(cache.resolved?.text);
  loadedAt = cache.checked;
  index = null;
}

let pulling = null;
/** Look for new lesson files in what the last sync saw. */
function pull(force = false) {
  pulling ??= (async () => {
    const changes = await pullLessons(store, createGitHub, { force });
    const settings = await store.getMeta('settings');
    const moved = settings?.repo !== connection?.repo;
    connection = settings ? { repo: settings.repo } : null;
    if ((await cached(store)).checked !== loadedAt) {
      await loadLessons();
      redraw();
    } else if (moved) redraw();
    return changes;
  })().finally(() => (pulling = null));
  return pulling;
}

// ---------------------------------------------------------------- helpers ----
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const go = (hash) => { location.hash = hash; };
const part = encodeURIComponent;
// A colour per category, handed out in the order they began, so a new one never
// changes the colour of one already known.
const PALETTE = ['blue', 'orange', 'plum', 'teal', 'red'];
let colours = new Map();
// Sequences, categories, and which lessons have been worked through, as of this screen.
let paths = new Map();
let found = new Map();
let tried = new Set();
const done = (l) => isDone(l, tried);
function paint() {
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
const tint = (of) => `--c:${colours.get(of?.manifest ? subjectOf(of.manifest) : of) ?? 'var(--accent)'}`;
/** "25 min", "3 hours", "2 days": how long until something is due. */
const inTime = (ms) => (ms < 3_600_000 ? plural(Math.max(1, Math.round(ms / 60_000)), 'minute') : ms < 20 * 3_600_000 ? plural(Math.round(ms / 3_600_000), 'hour') : plural(Math.max(1, Math.round(ms / 86_400_000)), 'day'));

/** Card and question text: line breaks and `code`, never markup. */
function rich(text, tag = 'p', cls) {
  const node = h(tag, { class: cls });
  String(text ?? '').split(/(`[^`]+`)/).forEach((bit) => {
    if (bit.startsWith('`') && bit.endsWith('`') && bit.length > 1) node.append(h('code', {}, bit.slice(1, -1)));
    else node.append(bit);
  });
  return node;
}

const button = (text, onclick, cls) => h('button', { type: 'button', onclick, class: cls }, text);
const link = (text, href, cls) => h('a', { href, class: cls }, text);
const section = (title, ...children) => [h('h3', {}, title), ...children];
// Where we are in the history, and what lies under it.
const normal = (hash) => (hash.length > 1 ? hash : '#/');
let here = { hash: normal(location.hash), trail: history.state?.trail ?? [] };
let carry = null; // the trail for an entry about to be replaced
let wanted = null; // where an "up" move is heading
/** Move along a sequence without stacking up history, so Back leaves it. */
const step = (hash) => {
  if (hash === here.hash) return;
  carry = here.trail;
  location.replace(hash);
};
/** Back to the lesson or the home screen, never to whatever came last. */
function up(hash) {
  if (hash === here.hash) return;
  const steps = stepsBack(here.trail, hash);
  if (!steps) return step(hash);
  wanted = hash;
  history.go(steps);
}
const upLink = (text, href, cls, label) => h('a', { href, class: cls, 'data-up': true, 'aria-label': label }, text);
// The lesson and reader screens have no header, so they carry their own way out.
const missingLesson = () => [h('p', {}, 'That lesson is not here.'), upLink('Go to your lessons', '#/')];
/** Two ways out of a finished quiz or practice: the course, or the lesson. */
function wayOut(id) {
  const l = lesson(store, id);
  const page = l ? pageOf(found, l) : '#/';
  return [
    button(`Back to ${page === '#/' ? 'your lessons' : page.startsWith('#/course') ? l.manifest.course : subjectOf(l.manifest)}`, () => up(page), 'primary wide'),
    l ? button('Back to the lesson', () => up(`#/lesson/${part(id)}`), 'wide') : null,
  ];
}
const copy = (text) => navigator.clipboard.writeText(text).then(() => toast('Copied'), () => toast('Copy was blocked'));

// Keep folds open when the screen redraws under them.
const unfolded = new Set();
function fold(key, summary, children, cls) {
  const node = h('details', { class: cls, open: unfolded.has(key) }, h('summary', {}, summary), ...children);
  node.addEventListener('toggle', () => (node.open ? unfolded.add(key) : unfolded.delete(key)));
  return node;
}

let downloads;
async function saveFile(filename, data, type) {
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

function lessonFrame(l, options, cls, title) {
  const frame = h('iframe', { class: cls, title, sandbox: 'allow-scripts allow-popups allow-popups-to-escape-sandbox' });
  frame.srcdoc = frameDoc(l.html, options);
  return frame;
}
// A mention tapped inside a lesson. The spot is kept so Back returns to it.
const spots = new Map();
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

function meter(l, review) {
  const s = strength(l.manifest, review, Date.now());
  if (!s) return null;
  const pct = Math.round(s.recall * 100);
  return h('span', { class: 'meter', title: `About ${pct}% likely to recall ${plural(s.seen, 'card')} now` },
    h('span', { class: 'track' }, h('span', { class: 'fill', style: `width:${pct}%` })), `${pct}%`);
}

const widgetCard = (l, w) => h('li', { class: 'widget', style: tint(l) },
  h('a', { href: `#/widget/${part(l.id)}/${part(w.id)}` },
    h('strong', {}, w.title), h('span', { class: 'gist' }, w.about), h('span', { class: 'facts' }, `From ${l.manifest.title}`)));

/** "System design · 4 of 9", or just the course for a lesson that stands alone. */
function where(l) {
  const place = placeOf(paths, l);
  return place ? `${l.manifest.course} · ${place.at} of ${place.sequence.steps.length}` : l.manifest.course;
}
/** The most recently made lesson, unless it is archived. */
const newest = (all) => all.filter((l) => l.when && l.status !== 'archived').sort(byNewest)[0];

const askForLesson = () => `Write a lesson about [topic] for my Lessons app. Follow apps/lessons/LESSON-FORMAT.md in my local-first app repository, check the file with scripts/validate-lesson.mjs, and commit it to ${FOLDER} in my private data repository${connection ? ` (${connection.repo})` : ''}.`;

// ----------------------------------------------------------------- queue -----
function queue() {
  const p = prefs(store);
  const t = today(store);
  return buildQueue({ lessons: lessons(store), states: states(store), now: Date.now(), newPerDay: p.newPerDay, maxPerDay: p.maxPerDay, doneToday: t.cards, introducedToday: t.introduced });
}

// ---------------------------------------------------------------- screens ----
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

// ------------------------------------------------------------------- home ----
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
const isNew = (l, latest) => (l === latest || l.id === latest?.id ? h('span', { class: 'fresh' }, 'New') : null);
const holdsNew = (x, latest) => (latest && x.lessons.some((l) => l.id === latest.id) ? h('span', { class: 'fresh' }, 'New') : null);
const group = (...children) => h('div', { class: 'group' }, ...children);
/** The newest lesson, while it is still to be worked through. */
function unreadNewest() {
  const l = newest(lessons(store));
  return l && !done(l) ? l : null;
}

/** A lesson as one line. */
function row(l, { mark: sign, sub, fresh, current } = {}) {
  return h('a', { class: current ? 'row current' : 'row', href: `#/lesson/${part(l.id)}`, style: tint(l) },
    h('span', { class: 'tick', 'aria-label': done(l) ? 'Done' : null }, done(l) ? '✓' : sign ?? '•'),
    h('span', { class: 'txt' }, h('b', {}, l.manifest.title), sub ? h('small', {}, sub) : null),
    fresh ? h('span', { class: 'fresh' }, 'New') : null);
}

/** A course or a category being worked through: name, what is next, how far. */
function progressRow(x, href, sub, extra) {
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

function homeScreen() {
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

// ------------------------------------------------------ category and course ----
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
  const begun = steps.some(done);
  return group(
    ...course.lessons.map((l) => {
      const i = steps.findIndex((x) => x.id === l.id);
      return row(l, { mark: i < 0 ? null : String(i + 1), fresh: l.id === latest?.id, current: begun && l.id === next?.id });
    }),
    ...(course.sequence?.upcoming ?? []).map((title) => h('div', { class: 'row planned' }, h('span', { class: 'tick' }), h('span', { class: 'txt' }, h('b', {}, title), h('small', {}, 'Not written yet')))));
}

const gone = () => [h('p', {}, 'There is nothing here now.'), upLink('Go to your lessons', '#/')];

function subjectScreen(name) {
  const category = found.get(name);
  if (!category) return gone();
  const latest = unreadNewest();
  const only = onlyCourse(category);
  const courses = ordered(category.courses.values());
  const entry = (course) => (hasPage(course)
    ? progressRow(course, courseHash(course), null, holdsNew(course, latest))
    : row(course.lessons[0], { sub: course.name === name ? null : course.name, fresh: course.lessons[0].id === latest?.id }));
  const groups = [
    ['In progress', courses.filter((c) => c.done && c.done < c.total)],
    ['Not started', courses.filter((c) => !c.done)],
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

function courseScreen(subject, name) {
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

// ---------------------------------------------------------------- by date ----
function datesScreen() {
  const latest = unreadNewest();
  const days = new Map();
  for (const l of lessons(store).filter((x) => x.status !== 'archived').sort(byNewest)) {
    const day = l.when ? new Date(l.when.at).toDateString() : '';
    days.set(day, [...(days.get(day) ?? []), l]);
  }
  return [...days.values()].flatMap((list) => [
    h('h3', { class: 'day' }, list[0].when ? dayLabel(list[0].when.at) : 'No date'),
    group(...list.map((l) => row(l, { sub: where(l), fresh: l.id === latest?.id }))),
  ]);
}
const strengthNote = (l, review) => {
  const s = strength(l.manifest, review, Date.now());
  return s ? `${Math.round(s.recall * 100)}% remembered` : '';
};

// ----------------------------------------------------------------- lesson ----
// Which widget is open in which part, kept while the screen redraws.
const playing = new Map();

/** Widgets inside a part: a button each, the chosen one running right there. */
function playground(l, key, ids) {
  const widgets = ids.map((id) => l.manifest.widgets.find((w) => w.id === id)).filter(Boolean);
  if (!widgets.length) return [];
  const slot = h('div', { class: 'slot' });
  const buttons = widgets.map((w) => h('button', { type: 'button', 'aria-pressed': 'false', onclick: () => { playing.set(key, playing.get(key) === w.id ? null : w.id); draw(); } }, `▶ ${w.title}`));
  const draw = () => {
    const open = widgets.find((w) => w.id === playing.get(key));
    buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(widgets[i] === open)));
    slot.replaceChildren(...(open ? [lessonFrame(l, { widget: open.id, auto: true }, 'auto', open.title), link('Open on its own, or share it', `#/widget/${part(l.id)}/${part(open.id)}`, 'alone')] : []));
  };
  draw();
  return [h('div', { class: 'try' }, ...buttons), slot];
}

/** The lessons this one points at, and those that point back. */
function related(l) {
  const all = lessons(store);
  const byId = new Map(all.map((x) => [x.id, x]));
  const list = (relatedTo(all).get(l.id) ?? []).map((id) => byId.get(id)).filter(Boolean);
  if (!list.length) return null;
  return h('div', { class: 'group' }, h('h3', { class: 'sec' }, 'Related lessons'), ...list.map((x) => row(x, { sub: x.manifest.course })));
}

/** Your highlights and flags on this lesson. */
function marksFold(l) {
  const mine = marksOf(store.all('marks'), l.id);
  if (!mine.length) return null;
  const open = openFlags(mine, resolved, tags()).length;
  const words = wordsOnce();
  return fold(`${l.id}:marks`, `Your marks · ${mine.length}${open ? ` (${plural(open, 'open flag')})` : ''}`, [group(...mine.map((m) => markRow(m, words)))], 'group');
}

/** "What's inside": each part shows its gist, and opens for detail and widgets. */
function inside(l, parts) {
  if (!parts.length) return [];
  const rows = parts.map((p, i) => {
    const key = `${l.id}:part:${i}`;
    let filled = false;
    const more = h('div', { class: 'more' });
    const head = h('button', { type: 'button', class: 'head', onclick: () => { if (unfolded.has(key)) unfolded.delete(key); else unfolded.add(key); draw(); } },
      h('span', { class: 'n' }, String(i + 1)),
      h('span', {}, h('b', {}, p.title), h('span', { class: 'take' }, p.gist), p.widgets.length ? h('span', { class: 'play' }, `▶ ${plural(p.widgets.length, 'widget')}`) : null),
      h('span', { class: 'sign', 'aria-hidden': 'true' }, '›'));
    const node = h('section', { class: 'part' }, head, more);
    const draw = () => {
      const open = unfolded.has(key);
      node.toggleAttribute('data-open', open);
      head.setAttribute('aria-expanded', String(open));
      // Built on first opening, so closed parts load no widgets.
      if (open && !filled) {
        filled = true;
        more.append(...[p.points.length ? h('ul', {}, ...p.points.map((x) => rich(x, 'li'))) : null, ...playground(l, key, p.widgets)].filter(Boolean));
      }
    };
    draw();
    return node;
  });
  return [h('h3', { class: 'sec' }, 'What’s inside'), h('div', { class: 'parts' }, ...rows)];
}

/** Your own mark, which then outranks what the app would guess from reading. */
function setDone(id, value, undone) {
  const was = lesson(store, id)?.done ?? null;
  mark(store, id, { done: value });
  toast(value ? 'Marked done' : 'Marked not done', 'Undo', () => { mark(store, id, { done: was }); undone?.(); });
}

/** The bottom bar: the one done mark, the quiz and the full lesson. */
function dock(l, place) {
  const finished = done(l);
  const questions = l.manifest.questions?.length ?? 0;
  const last = store.all('attempts').filter((a) => a.lesson === l.id && !a.mixed).sort((a, b) => b.at - a.at)[0];
  const next = place?.next;
  return h('div', { class: 'dock3', style: tint(l) },
    finished && next ? h('button', { type: 'button', class: 'nextline', onclick: () => step(`#/lesson/${part(next.id)}`) }, `Next: ${next.manifest.title}  ›`) : null,
    h('div', {},
      h('button', { type: 'button', class: finished ? 'btn on' : 'btn', 'aria-pressed': String(finished), onclick: () => setDone(l.id, !finished) }, finished ? '✓ Done' : 'Mark done'),
      questions ? link(last ? `Quiz · ${last.right}/${last.total}` : 'Quiz', `#/quiz/${part(l.id)}`, 'btn') : null,
      link('Read', `#/read/${part(l.id)}`, 'btn go')));
}

function lessonScreen(id) {
  const l = lesson(store, id);
  if (!l) return missingLesson();
  const m = l.manifest;
  const g = glanceOf(m);
  const review = states(store);
  const cards = lessonCards(m, review);
  const asked = cards.filter((c) => !review.get(stateKey(id, c.id))?.off);
  const status = async (next, message) => {
    const was = l.status;
    await setStatus(store, id, next);
    keepStorage();
    if (message) toast(message, 'Undo', () => setStatus(store, id, was));
  };
  const notes = h('textarea', { rows: 3, id: 'notes', placeholder: 'Your own words stick better than the lesson’s.', 'aria-label': 'My notes' });
  notes.value = l.notes;
  let timer;
  const keep = () => { clearTimeout(timer); if (notes.value !== (lesson(store, id)?.notes ?? '')) mark(store, id, { notes: notes.value }); };
  notes.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(keep, 500); });
  notes.addEventListener('blur', keep);
  const on = l.status === 'reviewing';
  const facts = cards.map((c) => {
    const key = stateKey(id, c.id);
    const off = !!review.get(key)?.off;
    return fold(key, c.front, [rich(c.back), button(off ? 'Ask this again' : 'Stop asking this', () => skipCard(store, key, !off), 'small')], off ? 'fact off' : 'fact');
  });
  const place = placeOf(paths, l);
  const planned = place?.sequence.upcoming[0];
  const ask = () => copy(planned
    ? `Write the next lesson in my "${m.course}" sequence for the Lessons app: ${planned}`
    : `Add the next lesson to my "${m.course}" sequence in the Lessons app, after "${m.title}".`);
  const home = upLink(`‹ ${where(l)}`, pageOf(found, l), 'backc');
  return [
    h('div', { class: 'glance', style: tint(l) }, ...[
      h('div', { class: 'ltop' }, home, h('span', {}, l.when ? dayLabel(l.when.at) : '')),
      h('h2', { class: 'title' }, m.title),
      g.idea ? h('p', { class: 'idea' }, g.idea) : null,
      l.status === 'archived' ? h('section', { class: 'panel row-panel' }, h('span', {}, 'Archived. It will not ask for review.'), button('Reopen', () => status('reviewing', 'Back in review'))) : null,
      g.warning ? h('p', { class: 'warn' }, g.warning) : null,
      g.stats.length ? h('dl', { class: 'nums' }, ...g.stats.map((s) => h('div', {}, h('dt', {}, s.value), h('dd', {}, s.label)))) : null,
      g.footnote ? h('p', { class: 'fine' }, g.footnote) : null,
      ...picture(g.picture),
      ...inside(l, g.parts),
      g.loose.length ? h('div', { class: 'loose' }, h('h3', { class: 'sec' }, g.parts.length ? 'More widgets' : 'Widgets'), ...playground(l, `${id}:loose`, g.loose)) : null,
      marksFold(l),
      related(l),
      h('div', { class: 'gap' }),
      cards.length ? fold(`${id}:facts`, `${plural(cards.length, 'fact')} to remember`, [
        asked.length ? link('Practise these', `#/review/${part(id)}`, 'practise') : null,
        h('div', { class: 'facts-list' }, ...facts),
      ].filter(Boolean), 'group') : null,
      g.examples.length ? fold(`${id}:examples`, `In real systems · ${g.examples.length}`, [h('div', { class: 'examples' }, ...g.examples.map((e) => h('div', {}, h('b', {}, e.who), e.what, e.result ? h('em', {}, e.result) : null)))], 'group') : null,
      fold(`${id}:more`, 'Notes and more', [
        notes,
        cards.length && l.status !== 'archived' ? h('div', { class: 'row-panel keep' },
          h('div', {}, h('strong', {}, 'Keep it in review'), h('p', { class: 'muted' }, on ? 'Cards come back just before you would forget.' : 'Off. Nothing will remind you.')),
          meter(l, review),
          h('button', { type: 'button', class: 'switch', role: 'switch', 'aria-checked': String(on), 'aria-label': 'Keep it in review', onclick: () => status(on ? 'new' : 'reviewing') }, h('span', {}))) : null,
        ...(m.drill?.length ? [h('h4', {}, 'Questions to ask your AI next'), ...m.drill.map((d) => h('p', { class: 'drill' }, h('span', {}, d), button('Copy', () => copy(`${m.title}, drill-down: ${d}`), 'small')))] : []),
        place && !place.next ? button(planned ? `Copy a request for “${planned}”` : 'Copy a request for the next lesson', ask, 'wide') : null,
        l.status !== 'archived' ? button('Archive lesson', () => status('archived', 'Archived. It will not ask for review.'), 'wide quiet') : null,
      ].filter(Boolean), 'group'),
    ].filter(Boolean)),
    dock(l, place),
  ];
}

// Reading a lesson counts as done, so the way back is right there. It changes
// in place: redrawing would lose your spot on the page.
function readMark(l, position) {
  let value = l.done ?? true;
  const node = h('button', { type: 'button', class: 'mark', onclick: () => {
    show(!value);
    setDone(l.id, value, () => show(!value));
  } });
  const show = (next) => {
    value = next;
    node.textContent = value ? `${position} · ✓ Done` : `${position} · Mark done`;
    node.setAttribute('aria-pressed', String(value));
  };
  show(value);
  return node;
}

const along = (l, name, text) => h('button', { type: 'button', class: 'turnlink', 'aria-label': name, onclick: () => step(`#/read/${part(l.id)}`) }, text);

function turn(l) {
  const place = placeOf(paths, l);
  if (!place) return null;
  const { sequence, at, previous, next } = place;
  return h('div', { class: 'turn', role: 'navigation', style: tint(l), 'aria-label': `${sequence.course} lessons` },
    previous ? along(previous, `Previous lesson: ${previous.manifest.title}`, '‹ Previous') : h('span', {}),
    readMark(l, `${at} of ${sequence.steps.length}`),
    next ? along(next, `Next lesson: ${next.manifest.title}`, 'Next ›') : h('span', {}));
}

// Keep it in review, from the reader. Changes in place, like the done mark.
// Off leaves the cards' history alone, so on again picks up where it was.
function reviewToggle(l) {
  if (l.status === 'archived' || !lessonCards(l.manifest, states(store)).length) return null;
  let on = l.status === 'reviewing';
  const node = h('button', { type: 'button', class: 'small keeptoggle', 'aria-label': 'Keep in review', onclick: async () => {
    const was = on;
    const set = async (next) => { show(next); await setStatus(store, l.id, next ? 'reviewing' : 'new'); };
    await set(!was);
    keepStorage();
    toast(was ? 'Out of review' : 'Kept in review', 'Undo', () => set(was));
  } });
  const show = (next) => {
    on = next;
    node.textContent = on ? '✓ In review' : 'Review';
    node.setAttribute('aria-pressed', String(on));
  };
  show(on);
  return node;
}

// ------------------------------------------------------------------ marks ----
// A stretch of a lesson with one of your tags on it. The lesson frame says what
// is selected; the app shows the menu and keeps the mark.
let reading = null; // { id, frame, menu, picked, at, focus } for the lesson on screen

const tags = () => tagMap(store.all('tags'));
const dot = (color) => h('i', { class: 'dot', style: `background:${color}`, 'aria-hidden': 'true' });

function sendMarks(focus) {
  if (!reading) return;
  const all = tags();
  const shown = marksOf(store.all('marks'), reading.id).filter((m) => !isFlag(m, all) || flagState(m, resolved, all).open || m.id === focus);
  reading.frame.contentWindow?.postMessage({
    // Notes stay here: the lesson's own scripts share that frame.
    marks: shown.map(({ id, kind, quote, prefix, suffix, note }) => ({ id, quote, prefix, suffix, note: !!note, color: tagOf(all, kind).color, flag: isFlag({ kind }, all) })),
    focus,
  }, '*');
}
const dropSelection = () => {
  if (!reading) return;
  reading.picked = null;
  reading.menu.hidden = true;
  reading.frame.contentWindow?.postMessage({ clearSelection: true }, '*');
};

/** Under the end of the selection, or above its start, and always on screen. */
function placeMenu() {
  const { menu, frame, at, picked: selection } = reading ?? {};
  if (!selection || !at) return;
  menu.hidden = false;
  const inside = frame.getBoundingClientRect();
  const height = menu.offsetHeight;
  const width = menu.offsetWidth;
  let top = inside.top + at.last.bottom + 30;
  if (top + height > innerHeight - 8) top = inside.top + at.first.top - height - 12;
  if (top < 8 || top + height > innerHeight - 8) top = innerHeight - height - 16;
  menu.style.top = `${Math.max(8, top)}px`;
  menu.style.left = `${Math.max(8, Math.min(inside.left + at.last.right - width / 2, document.documentElement.clientWidth - width - 8))}px`;
}

function choose(data) {
  if (!reading) return;
  reading.picked = picked(data);
  reading.at = spot(data?.at);
  reading.text = typeof data?.text === 'string' ? data.text.slice(0, 20000) : '';
  reading.menu.hidden = true;
  if (!reading.picked) return;
  fillMenu();
  placeMenu();
}

async function addMark(kind) {
  if (!reading?.picked) return;
  const { id: lessonId, picked: selection } = reading;
  dropSelection();
  const id = await store.insert('marks', { lesson: lessonId, title: lesson(store, lessonId)?.manifest.title ?? '', kind, note: '', made: Date.now(), ...selection });
  keepStorage();
  sendMarks();
  if (kind === NOTE) return editMark(id, true);
  toast(tagOf(tags(), kind).name, 'Add note', () => editMark(id, true));
}

function fillMenu() {
  const { menu, text } = reading;
  menu.replaceChildren(
    h('div', { class: 'list' }, ...menuTags(tags()).map((tag) => h('button', { type: 'button', class: 'item', onclick: () => addMark(tag.id) }, dot(tag.color), tag.name))),
    h('div', { class: 'foot' },
      button('Copy', () => { copy(text); dropSelection(); }),
      button('Edit tags', () => { dropSelection(); editTags(); })));
}
const markMenu = () => h('div', { class: 'tagmenu', role: 'menu', 'aria-label': 'Tag the selected words', hidden: true });

/** After a change to a mark or tag: repaint the reader, or redraw the screen. */
const marksChanged = () => (document.body.dataset.screen === 'read' ? sendMarks() : render());

const closeSheets = () => document.querySelectorAll('dialog.marksheet').forEach((d) => d.close());

/** A sheet that saves as you go, with whatever closes it. */
function openSheet(label, before, ...children) {
  closeSheets();
  const dialog = h('dialog', { class: 'sheet marksheet', 'aria-label': label }, ...children);
  dialog.addEventListener('close', async () => {
    await before?.();
    dialog.remove();
    marksChanged();
  });
  document.body.append(dialog);
  dialog.showModal();
  return dialog;
}

/** One mark: its tag, your note, and what was done about it. */
function editMark(id, typing) {
  const mark = store.get('marks', id);
  if (!mark) return;
  const all = tags();
  const state = flagState(mark, resolved, all);
  let kind = mark.kind;
  let gone = false;
  let timer;
  const note = h('textarea', { rows: 4, 'aria-label': 'Note', placeholder: 'Add a note (optional)' });
  note.value = mark.note ?? '';
  const choices = [...new Set([...menuTags(all).map((t) => t.id), mark.kind])].map((x) => tagOf(all, x));
  const save = () => {
    clearTimeout(timer);
    if (!gone && store.get('marks', id)) return store.update('marks', id, { kind, note: note.value.trim() });
  };
  const chips = choices.map((tag) => h('button', { type: 'button', class: 'chip', onclick: () => { kind = tag.id; press(); save(); } }, dot(tag.color), tag.name));
  const press = () => chips.forEach((b, i) => b.setAttribute('aria-pressed', String(choices[i].id === kind)));
  press();
  note.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(save, 500); });
  const finish = async (values) => {
    await save();
    await store.update('marks', id, values);
    dialog.close();
  };
  const remove = async () => {
    gone = true;
    clearTimeout(timer);
    await store.remove('marks', id);
    dialog.close();
    toast('Removed', 'Undo', async () => { await store.restore('marks', id); marksChanged(); });
  };
  const dialog = openSheet('Your mark', save,
    h('header', {}, h('strong', {}, mark.heading || 'Your mark'), button('Done', () => dialog.close(), 'small primary')),
    h('blockquote', {}, mark.quote),
    h('div', { class: 'chips wrap' }, ...chips),
    note,
    state.reply ? h('p', { class: 'reply' }, h('b', {}, 'What your AI did: '), state.reply) : h('span', {}),
    h('div', { class: 'row-panel' },
      button('Remove', remove, 'small quiet'),
      !isFlag(mark, all) ? h('span', {})
        : state.open ? button('Mark as fixed', () => finish({ closed: Date.now() }), 'small')
          : button('Reopen flag', () => finish({ reopened: Date.now() }), 'small')));
  if (typing) note.focus();
}

const saveTag = (id, values) => store.writeMany('tags', [{ id, values }], { create: true });

/** Name your tags, and say what your AI should do with each. */
function editTags() {
  const body = h('div', {});
  const draw = (fresh) => {
    const all = [...tags().values()];
    const rows = all.filter((t) => !t.off).map((tag) => {
      const off = h('button', { type: 'button', class: 'tagbtn', 'aria-label': `Remove ${tag.name}`, onclick: async () => { await saveTag(tag.id, { off: true }); draw(); } }, '✕');
      const name = h('input', { type: 'text', maxlength: 24, 'aria-label': 'Tag name' });
      name.value = tag.name;
      name.addEventListener('input', () => { if (name.value.trim()) saveTag(tag.id, { name: name.value.trim() }); });
      const ask = h('input', { type: 'text', class: 'ask', maxlength: 500, 'aria-label': 'What your AI should do', placeholder: 'What should your AI do? Blank: nothing' });
      ask.value = tag.ask;
      ask.addEventListener('input', () => saveTag(tag.id, { ask: ask.value.trim() }));
      const color = h('button', { type: 'button', class: 'tagbtn', 'aria-label': 'Change color', onclick: async () => {
        await saveTag(tag.id, { color: COLORS[(COLORS.indexOf(tag.color) + 1) % COLORS.length] });
        draw();
      } }, dot(tag.color));
      return h('div', { class: 'tagrow' }, color, name, off, ask);
    });
    const add = button('+ New tag', async () => {
      const id = `t-${crypto.randomUUID().slice(0, 8)}`;
      await saveTag(id, { name: 'New tag', color: COLORS[all.length % COLORS.length], ask: '', off: false, made: Date.now() });
      draw(id);
    }, 'wide');
    const gone = all.filter((t) => t.off);
    body.replaceChildren(...[...rows, add,
      gone.length ? h('div', { class: 'gone' }, h('span', {}, 'Not in the menu (old marks keep them):'), ...gone.map((t) => button(`+ ${t.name}`, async () => { await saveTag(t.id, { off: false }); draw(); }, 'small'))) : null,
    ].filter(Boolean));
    if (fresh) [...body.querySelectorAll('[aria-label="Tag name"]')].at(-1)?.select();
  };
  draw();
  const dialog = openSheet('Your tags', null,
    h('header', {}, h('strong', {}, 'Your tags'), button('Done', () => dialog.close(), 'small primary')),
    body);
}

addEventListener('message', (event) => {
  if (!reading || event.source !== reading.frame.contentWindow) return;
  const data = event.data;
  if (data?.marksReady) {
    sendMarks(reading.focus);
    reading.focus = null;
  } else if (data && typeof data === 'object' && 'picked' in data) choose(data.picked);
  else if (data?.moved) {
    reading.at = spot(data.moved) ?? reading.at;
    placeMenu();
  } else if (typeof data?.openMark === 'string' && store.get('marks', data.openMark)) editMark(data.openMark);
});
addEventListener('resize', placeMenu);

/** The words of a lesson as it stands, to say when a marked passage has changed. */
function pageWords(html) {
  const page = new DOMParser().parseFromString(html, 'text/html');
  page.querySelectorAll('script, style, noscript, template').forEach((n) => n.remove());
  return page.body.textContent;
}

/** A mark in a list: tap to read it where it is. */
function markRow(mark, words) {
  const l = lesson(store, mark.lesson);
  const all = tags();
  const tag = tagOf(all, mark.kind);
  const { reply } = flagState(mark, resolved, all);
  // Words inside a widget are drawn by its script, so they cannot be checked here.
  const moved = l && !mark.widget && !locate(words(l), mark);
  return h('div', { class: 'markrow' },
    h('a', { href: l ? `#/read/${part(l.id)}/mark~${part(mark.id)}` : '#/marks' },
      h('span', { class: 'kind' }, dot(tag.color), tag.name, mark.heading ? h('em', {}, mark.heading) : null),
      h('q', { class: 'clamp' }, mark.quote),
      mark.note ? h('span', { class: 'note' }, mark.note) : null,
      reply ? h('span', { class: 'reply' }, reply) : null,
      moved ? h('small', {}, reply ? 'The passage has been rewritten.' : 'The lesson has changed and this passage is gone.') : null),
    h('button', { type: 'button', class: 'small', 'aria-label': 'Edit this mark', onclick: () => editMark(mark.id) }, '⋯'));
}
function wordsOnce() {
  const seen = new Map();
  return (l) => {
    if (!seen.has(l.id)) seen.set(l.id, pageWords(l.html));
    return seen.get(l.id);
  };
}

/** Marks under a heading for each lesson. */
function byLesson(list, words) {
  const groups = new Map();
  for (const m of list) groups.set(m.lesson, [...(groups.get(m.lesson) ?? []), m]);
  return [...groups].flatMap(([id, items]) => {
    const l = lesson(store, id);
    return [h('h4', { style: l ? tint(l) : '' }, l ? link(l.manifest.title, `#/lesson/${part(id)}`) : `${items[0].title || id} (lesson removed)`), group(...items.map((m) => markRow(m, words)))];
  });
}

function sortedMarks() {
  const all = [...store.all('marks')].sort(byMade);
  const known = tags();
  const flags = openFlags(all, resolved, known);
  return {
    flags,
    notes: all.filter((m) => !isFlag(m, known)),
    fixed: all.filter((m) => isFlag(m, known) && !flags.includes(m)),
  };
}

function marksScreen() {
  const { flags, notes, fixed } = sortedMarks();
  const words = wordsOnce();
  const edit = button('Edit tags', editTags, 'wide');
  if (!flags.length && !notes.length && !fixed.length) return [h('p', { class: 'empty' }, 'Nothing yet. While reading, hold a word to select it, then pick a tag.'), edit];
  return [
    h('h3', {}, `Open flags · ${flags.length}`),
    flags.length ? button('Copy what to ask your AI', () => copy(askToFix(connection?.repo)), 'primary wide') : h('p', { class: 'muted' }, 'Nothing waiting for your AI.'),
    ...byLesson(flags, words),
    ...(notes.length ? [h('h3', {}, `Notes and other tags · ${notes.length}`), ...byLesson(notes, words)] : []),
    fixed.length ? fold('fixed-flags', `Fixed · ${fixed.length}`, byLesson(fixed, words), 'quiet-fold') : null,
    edit,
  ];
}

/** The way into your marks from home. */
function marksLine() {
  const { flags, notes, fixed } = sortedMarks();
  const sub = [flags.length && plural(flags.length, 'open flag'), notes.length && plural(notes.length, 'note'), fixed.length && `${fixed.length} fixed`].filter(Boolean).join(' · ');
  if (!sub) return null;
  return group(h('a', { class: 'row', href: '#/marks' }, h('span', { class: 'tick' }, '⚑'), h('span', { class: 'txt' }, h('b', {}, 'Flags and notes'), h('small', {}, sub))));
}

function readScreen(id, anchor) {
  const l = lesson(store, id);
  if (!l) return missingLesson();
  if (!l.read) mark(store, id, { read: Date.now() });
  const focus = anchor?.startsWith('mark~') ? anchor.slice(5) : null;
  const frame = lessonFrame(l, { anchor: focus ? undefined : anchor, y: returning && !focus ? spots.get(here.hash) : 0, marks: true }, 'reader', l.manifest.title);
  const menu = markMenu();
  reading = { id, frame, menu, focus, picked: null, at: null, text: '' };
  return [
    h('div', { class: 'bar', style: tint(l) }, upLink(`‹ ${l.manifest.course}`, pageOf(found, l), 'backc'), h('span', { class: 'space' }),
      reviewToggle(l),
      l.manifest.questions?.length ? button('Quiz', () => go(`#/quiz/${part(id)}`), 'small') : null),
    frame,
    turn(l),
    menu,
  ];
}

function widgetScreen(id, widgetId) {
  const l = lesson(store, id);
  const w = l?.manifest.widgets?.find((x) => x.id === widgetId);
  if (!w) return [h('p', {}, 'That widget is not here.'), link('Search', '#/search')];
  const share = async () => {
    const name = `${w.id}.widget.html`;
    const html = widgetFile(l.html, w.id);
    const file = new File([html], name, { type: 'text/html' });
    if (!preview && navigator.canShare?.({ files: [file] })) {
      try { return await navigator.share({ files: [file], title: w.title }); } catch (e) { if (e.name === 'AbortError') return; }
    }
    saveFile(name, html, 'text/html');
  };
  return [
    h('div', { class: 'explain' },
      h('h2', { class: 'title' }, w.title),
      h('p', { class: 'muted' }, w.about),
      lessonFrame(l, { widget: w.id, auto: true }, 'auto', w.title),
      button('Share', share, 'wide share'),
      h('p', { class: 'muted' }, 'From ', link(l.manifest.title, `#/read/${part(id)}/${part(w.id)}`))),
  ];
}

// ----------------------------------------------------------------- search ----
let query = '';
function buildIndex() {
  const docs = [];
  for (const l of lessons(store)) {
    const m = l.manifest;
    docs.push({ type: 'lesson', lessonId: l.id, title: m.title, tags: [m.course, ...(m.tags ?? [])], text: `${m.summary ?? ''} ${pageText(l.html)} ${l.notes}` });
    for (const w of m.widgets ?? []) docs.push({ type: 'widget', lessonId: l.id, id: w.id, title: w.title, tags: [...(w.tags ?? []), ...(m.tags ?? [])], text: `${w.about} ${m.title}` });
    for (const c of m.cards ?? []) docs.push({ type: 'card', lessonId: l.id, id: c.id, title: c.front, tags: m.tags, text: c.back });
  }
  return createIndex(docs);
}
/** All widgets, newest lessons first, built only when opened. */
function everyWidget() {
  const all = lessons(store).sort(byNewest).flatMap((l) => (l.manifest.widgets ?? []).map((w) => [l, w]));
  if (!all.length) return null;
  const list = h('ul', { class: 'cards' });
  const node = fold('all-widgets', `All widgets · ${all.length}`, [list], 'quiet-fold');
  const fill = () => { if (node.open && !list.childElementCount) list.append(...all.map(([l, w]) => widgetCard(l, w))); };
  node.addEventListener('toggle', fill);
  fill();
  return node;
}
function searchScreen() {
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
    const of = (type, n) => hits.filter((f) => f.type === type).slice(0, n);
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
      ...(widgets.length ? section('Widgets', h('ul', { class: 'cards' }, ...widgets.map(({ l, w }) => widgetCard(l, w)))) : []),
      ...(inLessons.length ? section('Lessons', h('ul', { class: 'cards' }, ...inLessons.map((f) => h('li', { style: tint(names.get(f.lessonId)) }, h('a', { href: `#/lesson/${part(f.lessonId)}` }, h('strong', {}, f.title), h('span', { class: 'muted clamp' }, snippet(f.text, query))))))) : []),
      ...(facts.length ? section('Facts', ...facts.map((f) => fold(`search:${f.lessonId}:${f.id}`, f.title, [rich(f.text), link(names.get(f.lessonId).manifest.title, `#/lesson/${part(f.lessonId)}`)], 'fact'))) : []),
      hits.length || pages.length ? null : h('p', { class: 'empty' }, 'No match. Try fewer or different words.'),
    ].filter(Boolean));
  };
  box.addEventListener('input', run);
  run();
  if (!query) queueMicrotask(() => box.focus());
  return [box, results];
}

// ----------------------------------------------------------------- review ----
let session = null;
let keys = null;

function startSession(only) {
  const review = states(store);
  let items;
  if (only) {
    // Practising one lesson: every card, due or not. Also works when archived.
    const l = lesson(store, only);
    items = l ? lessonCards(l.manifest, review).map((card) => ({ key: stateKey(l.id, card.id), lessonId: l.id, card })).filter((i) => !review.get(i.key)?.off) : [];
  } else items = queue().items;
  return { only: only ?? null, items: [...items], total: items.length, done: new Set(), history: [] };
}

const focusBar = (back, value, max, right) => h('div', { class: 'focusbar' },
  upLink('✕', back, 'round', 'Close'),
  h('progress', { max, value }),
  h('span', { class: 'muted' }, right));

function reviewScreen(only) {
  if (!session || session.only !== (only ?? null) || (!session.items.length && !session.history.length)) session = startSession(only);
  const box = h('div', { class: 'session' });
  const back = only ? `#/lesson/${part(only)}` : '#/';

  // Put the last answer back, and show that card again.
  const undo = async () => {
    const step = session.history.pop();
    if (!step) return;
    keys = null;
    await undoGrade(store, step.undo);
    session.items = step.items;
    session.done = step.done;
    draw();
  };

  const done = () => {
    const n = session.done.size;
    const forgot = session.history.filter((s) => s.rating === 1).length;
    const sure = session.history.filter((s) => s.confidence === 'sure');
    const due = nextDue(lessons(store), states(store));
    box.replaceChildren(...[
      h('section', { class: 'panel finish' },
        h('p', { class: 'big' }, n ? '✓' : '0'),
        h('h2', {}, n ? 'Done for now' : 'Nothing to review'),
        n ? h('p', {}, `${plural(n, 'card')} reviewed${forgot ? `, ${plural(forgot, 'retry', 'retries')}` : ''}.`) : h('p', { class: 'muted' }, 'Cards come from lessons you keep in review.'),
        sure.length ? h('p', {}, `When you said you knew it, you were right ${sure.filter((s) => s.rating > 1).length} of ${sure.length} times.`) : null,
        due && due > Date.now() ? h('p', { class: 'muted' }, `Next card due in ${inTime(due - Date.now())}.`) : null),
      ...(only ? wayOut(only) : [button('Done', () => up('#/'), 'primary wide')]),
      session.history.length ? button('Undo last answer', undo, 'wide quiet') : null,
    ].filter(Boolean));
  };

  const draw = () => {
    keys = null;
    const item = session.items[0];
    if (!item) return done();
    const l = lesson(store, item.lessonId);
    const card = item.card;
    const typed = h('textarea', { rows: 2, 'aria-label': 'Your answer', placeholder: 'Say it, or type it here first' });
    const numberBox = card.kind === 'number' ? h('input', { type: 'text', inputmode: 'decimal', 'aria-label': 'Your estimate', placeholder: `Your estimate${card.unit ? ` in ${card.unit}` : ''}` }) : null;
    const answer = h('div', { class: 'answer', hidden: true });
    const reveal = h('div', { class: 'dock actions three' });
    const grades = h('div', { class: 'dock actions grades', hidden: true });
    const after = h('div', { class: 'after', hidden: true });
    const show = (confidence) => {
      let verdict = null;
      let suggested = null;
      if (numberBox) {
        const guess = Number(numberBox.value.replace(/[, $%]/g, ''));
        if (guess > 0) {
          const off = Math.max(guess / card.answer, card.answer / guess);
          suggested = off <= 1.1 ? 3 : off <= (card.tolerance ?? 2) ? 2 : 1;
          verdict = h('p', { class: suggested === 1 ? 'bad' : 'good' }, off <= 1.1 ? 'Spot on.' : `${off.toFixed(1)}× ${guess > card.answer ? 'high' : 'low'}${suggested === 1 ? '.' : ', close enough.'}`);
        }
      }
      const w = card.widget && l.manifest.widgets?.find((x) => x.id === card.widget);
      answer.replaceChildren(...[verdict, rich(card.back),
        h('p', { class: 'muted' }, `From ${l.manifest.title}. `, w ? link(`Play with “${w.title}”`, `#/widget/${part(l.id)}/${part(w.id)}`) : link('Reread', `#/read/${part(l.id)}${card.section ? `/${part(card.section)}` : ''}`))].filter(Boolean));
      answer.hidden = false;
      after.hidden = false;
      reveal.hidden = true;
      typed.hidden = !typed.value;
      typed.readOnly = true;
      if (numberBox) numberBox.readOnly = true;
      const now = Date.now();
      const before = store.get('review', item.key);
      const rate = async (rating) => {
        keys = null;
        const step = { rating, confidence, items: [...session.items], done: new Set(session.done) };
        step.undo = await grade(store, { key: item.key, rating, confidence });
        session.history.push(step);
        session.items.shift();
        // Forgotten cards come round again until recalled once.
        if (rating === 1) session.items.splice(Math.min(3, session.items.length), 0, item);
        else session.done.add(item.key);
        draw();
      };
      grades.replaceChildren(...['Forgot', 'Hard', 'Good', 'Easy'].map((text, i) => {
        const next = schedule(before, i + 1, now, prefs(store).retention);
        return h('button', { type: 'button', class: `g${i + 1}${suggested === i + 1 ? ' suggested' : ''}`, onclick: () => rate(i + 1) }, h('b', {}, text), h('small', {}, label(next.due - now)));
      }));
      grades.hidden = false;
      keys = { 1: () => rate(1), 2: () => rate(2), 3: () => rate(3), 4: () => rate(4) };
    };
    if (numberBox) {
      reveal.className = 'dock actions';
      reveal.append(button('Check', () => show(), 'primary wide'));
      numberBox.addEventListener('keydown', (e) => e.key === 'Enter' && show());
    } else {
      reveal.append(button('I know it', () => show('sure'), 'primary'), button('Not sure', () => show('unsure')), button('No idea', () => show('none')));
      keys = { ' ': () => show('unsure') };
    }
    after.append(button('Stop asking this card', async () => {
      await skipCard(store, item.key, true);
      session.items = session.items.filter((i) => i.key !== item.key);
      session.total--;
      draw();
      toast('You will not be asked that again', 'Undo', async () => {
        await skipCard(store, item.key, false);
        if (!session || !box.isConnected) return;
        session.items.unshift(item);
        session.total++;
        draw();
      });
    }, 'small quiet'));
    box.replaceChildren(...[
      focusBar(back, session.done.size, Math.max(1, session.total), `${session.items.length} left`),
      h('p', { class: 'eyebrow', style: tint(l) }, l.manifest.course),
      rich(card.front, 'h2', 'front'),
      card.options ? h('ul', { class: 'options' }, ...card.options.map((o) => rich(o, 'li'))) : null,
      numberBox ?? typed,
      answer, after,
      session.history.length ? button('Undo last answer', undo, 'small quiet undo') : null,
      reveal, grades,
    ].filter(Boolean));
  };
  draw();
  return [box];
}
addEventListener('keydown', (event) => {
  if (!keys?.[event.key] || /INPUT|TEXTAREA|BUTTON/.test(event.target.tagName)) return;
  event.preventDefault();
  keys[event.key]();
});

// ------------------------------------------------------------------- quiz ----
let quiz = null;
const askedNow = () => new Map(store.all('asked').map((r) => [r.id, r]));
const withOrder = (items) => items.map((item) => ({ ...item, order: item.q.type === 'choice' ? optionOrder(item.q) : null }));

/** One lesson's questions: as written the first time, shuffled after that. */
function startQuiz(id) {
  const items = (lesson(store, id)?.manifest.questions ?? []).map((q) => ({ lessonId: id, q }));
  const asked = askedNow();
  const again = items.some((i) => asked.has(stateKey(id, i.q.id)));
  return { key: id, items: withOrder(again ? shuffle(items) : items), at: 0, results: [] };
}

/** Lessons you have worked through, in a category or course or anywhere. */
const mixPool = (subject, course) => lessons(store).filter((l) => l.status !== 'archived' && done(l) && l.manifest.questions?.length
  && (!subject || subjectOf(l.manifest) === subject) && (!course || l.manifest.course === course));
const mixHash = (subject, course) => ['#/mix', subject, course].filter(Boolean).map((x, i) => (i ? part(x) : x)).join('/');

function mixButton(subject, course) {
  if (mixPool(subject, course).length < 2) return null;
  return button(subject ? 'Mixed quiz from what you have read' : 'Mixed quiz', () => go(mixHash(subject, course)), 'wide');
}

function startMix(subject, course) {
  const items = pickQuestions({ lessons: mixPool(subject, course), asked: askedNow(), now: Date.now() });
  return { key: mixHash(subject, course), items: withOrder(items), at: 0, results: [] };
}

function quizScreen(id) {
  if (!quiz || quiz.key !== id) quiz = startQuiz(id);
  return runQuiz(`#/lesson/${part(id)}`, () => wayOut(id));
}

function mixScreen(subject, course) {
  const key = mixHash(subject, course);
  if (!quiz || quiz.key !== key) quiz = startMix(subject, course);
  const back = course ? courseHash({ subject, name: course }) : subject ? categoryHash(subject) : '#/';
  const another = () => { quiz = null; render(); scrollTo(0, 0); };
  return runQuiz(back, () => [button('Another mixed quiz', another, 'primary wide'), button('Done', () => up(back), 'wide')], true);
}

function runQuiz(back, ways, mixed = false) {
  const run = quiz;
  const box = h('div', { class: 'session' });
  const finish = async () => {
    const right = run.results.filter((r) => r.score === 1).length;
    const perLesson = new Map();
    for (const r of run.results) {
      const p = perLesson.get(r.lessonId) ?? { right: 0, total: 0 };
      p.total++; if (r.score === 1) p.right++;
      perLesson.set(r.lessonId, p);
    }
    const missed = run.results.filter((r) => r.score < 1);
    const total = run.results.length;
    quiz = null;
    for (const [lessonId, p] of perLesson) await store.insert('attempts', { lesson: lessonId, at: Date.now(), ...p, mixed });
    for (const r of missed) await addMissed(store, r.lessonId, r.q);
    const outside = [...new Set(missed.map((r) => r.lessonId))].map((x) => lesson(store, x)).filter((l) => l && l.status !== 'reviewing');
    const keep = async (e) => { e.target.disabled = true; for (const l of outside) await setStatus(store, l.id, 'reviewing'); };
    box.replaceChildren(...[
      h('section', { class: 'panel finish' },
        h('p', { class: 'big' }, `${right}/${total}`),
        missed.length ? h('p', {}, `${plural(missed.length, 'miss', 'misses')} saved as review cards.`) : h('p', {}, 'All of them.')),
      outside.length ? button(outside.length === 1 ? `Keep “${outside[0].manifest.title}” in review` : `Keep those ${outside.length} lessons in review`, keep, 'wide') : null,
      ...ways(),
    ].filter(Boolean));
  };
  const draw = () => {
    const item = run.items[run.at];
    if (!item) return run.results.length ? finish() : box.replaceChildren(h('p', {}, 'No questions yet.'), upLink('Back', back));
    const { q, lessonId, order } = item;
    const l = lesson(store, lessonId);
    const answer = (score) => {
      run.results.push({ lessonId, q, score });
      const key = stateKey(lessonId, q.id);
      store.writeMany('asked', [{ id: key, values: answered(store.get('asked', key), score, Date.now()) }], { create: true });
    };
    const advance = () => { run.at++; draw(); scrollTo(0, 0); };
    const next = button(run.at + 1 === run.items.length ? 'See score' : 'Next', advance, 'primary wide');
    const dock = h('div', { class: 'dock', hidden: true }, next);
    const feedback = h('div', { class: 'answer', hidden: true, 'aria-live': 'polite' });
    let body;
    if (q.type === 'choice') {
      const opts = order.map((i) => h('button', { type: 'button', onclick: (e) => {
        opts.forEach((b, j) => { b.disabled = true; if (order[j] === q.answer) b.classList.add('right'); });
        const ok = i === q.answer;
        if (!ok) e.currentTarget.classList.add('wrong');
        answer(ok ? 1 : 0);
        feedback.replaceChildren(h('p', { class: ok ? 'good' : 'bad' }, ok ? 'Right.' : 'Not quite.'), rich(q.why));
        feedback.hidden = false;
        dock.hidden = false;
      } }, q.options[i]));
      body = h('div', { class: 'choices' }, ...opts);
    } else {
      const typed = h('textarea', { rows: 4, 'aria-label': 'Your answer', placeholder: 'Write it in your own words, then compare.' });
      const compare = button('Compare with a model answer', () => {
        compare.hidden = true;
        const rate = (score) => { answer(score); advance(); };
        feedback.replaceChildren(rich(q.model), h('p', { class: 'muted' }, 'How did you do?'),
          h('div', { class: 'actions three' }, button('Got it', () => rate(1)), button('Partly', () => rate(0.5)), button('Missed it', () => rate(0))));
        feedback.hidden = false;
      }, 'primary wide');
      body = h('div', {}, typed, compare);
    }
    box.replaceChildren(
      focusBar(back, run.at, run.items.length, `${run.at + 1} of ${run.items.length}`),
      h('p', { class: 'eyebrow', style: tint(l) }, [l.manifest.title, q.tag].filter(Boolean).join(' · ')),
      rich(q.q, 'h2', 'front'), body, feedback, dock);
  };
  draw();
  return [box];
}

// --------------------------------------------------------------- settings ----
function settingsScreen() {
  const p = prefs(store);
  const number = (key, text, min, max, step, show = (v) => v) => {
    const out = h('output', {}, String(show(p[key])));
    const input = h('input', { type: 'range', id: key, min, max, step, value: p[key], oninput: (e) => (out.textContent = String(show(+e.target.value))), onchange: (e) => savePrefs(store, { [key]: +e.target.value }) });
    return h('label', { for: key, class: 'setting' }, h('span', {}, text, out), input);
  };
  const problems = fileProblems();
  const count = plural(lessons(store).length, 'lesson');
  const check = async (e) => {
    e.target.disabled = true;
    try {
      await scheduler.now();
      const changes = await pull(true);
      const bits = changes ? ['added', 'updated', 'removed'].filter((k) => changes[k]).map((k) => `${changes[k]} ${k}`) : [];
      toast(scheduler.status.state === 'synced' ? (bits.length ? `Lessons: ${bits.join(', ')}` : 'No changes') : 'Could not sync. See the status at the top.');
    } catch (error) {
      toast(error.message);
    }
    e.target.disabled = false;
  };
  return [
    h('h3', {}, 'Your lessons'),
    h('section', { class: 'panel' },
      connection
        ? h('p', {}, `${count} from `, h('code', {}, FOLDER), ' in ', h('strong', {}, connection.repo), '.')
        : h('p', {}, `${count} on this device. Connect your private data repository to bring in the files in its `, h('code', {}, FOLDER), ' folder.'),
      problems.length ? h('div', { class: 'problems' }, h('strong', {}, `${plural(problems.length, 'file')} could not be read`),
        ...problems.map((x) => h('p', {}, h('code', {}, x.path), ` ${x.errors[0]}`))) : null,
      h('div', { class: 'stack' },
        connection ? button('Check for new lessons', check, 'primary') : scheduler ? button('Connect GitHub', () => $('#sync').click(), 'primary') : null,
        connection && scheduler ? button('Sync and GitHub connection', () => $('#sync').click()) : null,
        button('Copy what to ask your AI', () => copy(askForLesson())))),
    h('h3', {}, 'Marking'),
    h('section', { class: 'panel' },
      h('p', {}, 'Hold a word while reading, drag to what you want, then pick a tag.'),
      h('div', { class: 'stack' }, button('Edit tags', editTags))),
    h('h3', {}, 'Review'),
    h('section', { class: 'panel' },
      number('retention', 'Aim to remember', 0.8, 0.97, 0.01, (v) => `${Math.round(v * 100)}%`),
      h('p', { class: 'muted' }, 'Higher means shorter gaps and more reviews.'),
      number('newPerDay', 'New cards a day', 0, 30, 1),
      number('maxPerDay', 'Most cards a day', 10, 200, 5)),
  ];
}

/** From the "new lesson" message: the list by date, newest at the top. */
function showNewest() {
  if (here.hash === '#/dates') render();
  else go('#/dates');
}

// ----------------------------------------------------------------- router ----
const screens = { '': homeScreen, library: homeScreen, lesson: lessonScreen, read: readScreen, widget: widgetScreen, search: searchScreen, subject: subjectScreen, course: courseScreen, dates: datesScreen, marks: marksScreen, review: reviewScreen, quiz: quizScreen, mix: mixScreen, settings: settingsScreen };
const TITLES = { '': 'Lessons', library: 'Lessons', search: 'Search', dates: 'By date', marks: 'Marks', settings: 'Settings' };
let current = '';
let cameFrom = null; // the lesson last on screen, so its list can show it again
const places = new Map(); // how far down each page was, for coming back to it
let returning = false;
function render() {
  let [name = '', ...args] = location.hash.replace(/^#\/?/, '').split('/').map(decodeURIComponent);
  if (!screens[name]) name = '';
  if (name === 'library') name = '';
  keys = null;
  paint();
  if (args[0] && ['lesson', 'read', 'quiz', 'review'].includes(name)) cameFrom = args[0];
  const moved = current !== location.hash;
  const back = ['subject', 'course', 'dates'].includes(name) && moved && cameFrom ? cameFrom : null;
  document.body.dataset.screen = name === 'mix' ? 'quiz' : name || 'home';
  if (name !== 'read') reading = null;
  if (moved) closeSheets();
  const title = TITLES[name];
  $('#title').textContent = title ?? '';
  $('#title').hidden = !title;
  $('#back').hidden = !name;
  $('#tools').hidden = !!name;
  $('#tools [href="#/search"]').hidden = !name && lessons(store).length > 0; // home has a search box
  view.replaceChildren(...screens[name](...args).filter(Boolean));
  if (moved) {
    current = location.hash;
    scrollTo(0, (returning && places.get(here.hash)) || 0);
    returning = false;
  }
  if (back) {
    cameFrom = null;
    const spot = view.querySelector(`.group a.row[href="#/lesson/${part(back)}"]`);
    if (spot && spot.getBoundingClientRect().bottom > innerHeight) spot.scrollIntoView({ block: 'center' });
  }
}
// Redraw, but never under someone's hands or a running frame.
function redraw(change) {
  if (document.body.dataset.screen === 'read') return sendMarks();
  if (['widget', 'review', 'quiz'].includes(document.body.dataset.screen)) return;
  if (document.querySelector('dialog.marksheet')) return;
  if (/TEXTAREA|INPUT/.test(document.activeElement?.tagName) && change?.source !== 'remote') return;
  render();
}
history.scrollRestoration = 'manual';
history.replaceState({ trail: here.trail }, '');
$('#back').addEventListener('click', () => up('#/'));
// Set the hash ourselves, so links also work where the page sits inside a frame
// with a different base address.
document.addEventListener('click', (event) => {
  const a = event.target.closest?.('a[href^="#"]');
  if (!a) return;
  event.preventDefault();
  if (a.hasAttribute('data-up')) up(a.getAttribute('href'));
  else location.hash = a.getAttribute('href');
});
addEventListener('hashchange', () => {
  // A new entry has no trail yet; one we return to already has its own.
  places.set(here.hash, scrollY);
  returning = !!history.state?.trail;
  if (!history.state?.trail) history.replaceState({ trail: carry ?? under(here.trail, here.hash) }, '');
  carry = null;
  here = { hash: normal(location.hash), trail: history.state.trail };
  if (wanted) {
    const target = wanted;
    wanted = null;
    if (here.hash !== target) return step(target);
  }
  if (!location.hash.startsWith('#/review')) session = null;
  if (!/^#\/(quiz|mix)(\/|$)/.test(location.hash)) quiz = null;
  render();
});
onChange(store, (change) => {
  index = null;
  redraw(change);
});

connection = await store.getMeta('settings').then((s) => (s ? { repo: s.repo } : null));
// The preview ships with lessons beside it; the installed app gets them from sync.
if (preview && !Object.keys((await cached(store)).entries).length) {
  try {
    const names = await (await fetch(`${preview}/index.json`)).json();
    const files = await Promise.all(names.map(async (name) => [`${FOLDER}${name}`, { html: await (await fetch(`${preview}/${name}`)).text() }]));
    await keepLocal(store, { entries: Object.fromEntries(files), checked: 1 });
  } catch { /* starting empty is fine */ }
}
await loadLessons();
render();

if (!preview && !store.temporary) {
  registerServiceWorker((apply) => toast('A new version is ready', 'Update', apply, true));
  // After each sync, pick up lesson files that were added or changed.
  scheduler.subscribe((status) => {
    if (status.state !== 'synced' && status.state !== 'local') return;
    pull().then((r) => r?.added && toast(`${plural(r.added, 'new lesson')} arrived`, 'Show', showNewest)).catch(() => toast('Some lessons could not be downloaded. Will try again.'));
  });
  scheduler.start();
}
