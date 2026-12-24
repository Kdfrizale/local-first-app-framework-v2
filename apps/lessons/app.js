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
import { buildQueue, lessonCards, stateKey, strength, interleave, forecast, nextDue } from './lib/review.js';
import { schedule, label } from './lib/fsrs.js';
import { createIndex, snippet } from './lib/search.js';
import { pageText } from './lib/text.js';
import { frameDoc, widgetFile } from './lib/frame.js';
import { byNewest, byOldest, dayLabel, shortDate } from './lib/dates.js';
import { glanceOf, subjectOf } from './lib/glance.js';
import { sequences, sequenceKey, placeOf, isDone } from './lib/sequence.js';
import { picture } from './lib/pictures.js';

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

async function loadLessons() {
  const cache = await cached(store);
  useFiles(shownEntries(cache));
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
const byCourse = (a, b) => a.manifest.course.localeCompare(b.manifest.course) || (a.manifest.order ?? Infinity) - (b.manifest.order ?? Infinity) || 0 || a.manifest.title.localeCompare(b.manifest.title);
// A colour per course, handed out in the order the courses began, so a new
// course never changes the colour of one already known.
const PALETTE = ['blue', 'orange', 'plum', 'teal', 'red'];
let colours = new Map();
// Sequences, and which lessons have been worked through, as of this screen.
let paths = new Map();
let tried = new Set();
const done = (l) => isDone(l, tried);
function paint() {
  paths = sequences(lessons(store));
  tried = new Set(store.all('attempts').map((a) => a.lesson));
  const began = new Map();
  for (const l of lessons(store)) {
    const at = l.when?.at ?? Infinity;
    const name = l.manifest.course;
    if (!began.has(name) || at < began.get(name)) began.set(name, at);
  }
  colours = new Map([...began].sort((a, b) => a[1] - b[1] || String(a[0]).localeCompare(String(b[0]))).map(([name], i) => [name, `var(--c-${PALETTE[i % PALETTE.length]})`]));
}
const tint = (course) => `--c:${colours.get(course) ?? 'var(--accent)'}`;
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

const badge = (l) => (l.status === 'reviewing' ? h('span', { class: 'badge on' }, 'In review') : l.status === 'archived' ? h('span', { class: 'badge' }, 'Archived') : null);
const counts = (m) => [m.widgets?.length ? plural(m.widgets.length, 'widget') : null, m.cards?.length ? plural(m.cards.length, 'card') : null].filter(Boolean).join(' · ');

/** A lesson in a list: its idea, what it covers and one number to remember it by. */
function lessonCard(l, review, { latest, lead } = {}) {
  const m = l.manifest;
  const g = glanceOf(m);
  const [first] = g.stats;
  const inside = [m.widgets?.length ? plural(m.widgets.length, 'widget') : null, m.questions?.length ? `${m.questions.length} quiz` : null].filter(Boolean).join(' · ');
  return h('li', { class: lead ? 'lead' : null, style: tint(m.course) },
    h('a', { href: `#/lesson/${part(l.id)}` },
      h('span', { class: 'kick' }, latest ? h('span', { class: 'new' }, 'Newest') : null, h('span', {}, where(l)), h('span', { class: 'when' }, l.when ? shortDate(l.when.at) : '')),
      h('strong', {}, m.title),
      h('span', { class: 'gist' }, g.idea),
      g.topics.length ? h('span', { class: 'tags' }, ...g.topics.map((t) => h('span', {}, t))) : null,
      h('span', { class: 'foot' },
        first ? h('b', {}, first.value) : null,
        first ? h('span', { class: 'what' }, first.label) : null,
        h('span', { class: 'side' }, badge(l) ?? (done(l) ? h('span', { class: 'badge' }, '✓ Done') : null), meter(l, review), inside ? h('span', { class: 'facts' }, inside) : null))));
}

const widgetCard = (l, w) => h('li', { class: 'widget', style: tint(l.manifest.course) },
  h('a', { href: `#/widget/${part(l.id)}/${part(w.id)}` },
    h('strong', {}, w.title), h('span', { class: 'gist' }, w.about), h('span', { class: 'facts' }, `From ${l.manifest.title}`)));

/** "System design · 4 of 9", or just the course for a lesson that stands alone. */
function where(l) {
  const place = placeOf(paths, l);
  return place ? `${l.manifest.course} · ${place.at} of ${place.sequence.steps.length}` : l.manifest.course;
}
/** One mark for each lesson of a sequence: done, here, to do, or not written yet. */
const track = (sequence, here) => h('span', { class: 'marks', 'aria-hidden': 'true' },
  ...sequence.steps.map((l) => h('i', { class: [done(l) ? 'done' : '', l.id === here ? 'here' : ''].join(' ').trim() || null })),
  ...sequence.upcoming.map(() => h('i', { class: 'planned' })));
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

const weekday = (offset) => new Date(Date.now() + offset * 86_400_000).toLocaleDateString(undefined, { weekday: 'narrow' });
function comingUp(all, review) {
  const days = forecast(all, review, Date.now());
  if (!nextDue(all, review)) return null;
  const top = Math.max(1, ...days);
  return [h('h3', {}, 'Coming up'),
    h('ol', { class: 'days', 'aria-label': 'Cards due over the next seven days' }, ...days.map((n, i) => h('li', { 'aria-label': `In ${plural(i + 1, 'day')}: ${plural(n, 'card')}` },
      h('span', { class: 'n' }, n ? String(n) : ''),
      h('span', { class: 'col' }, h('span', { style: `height:${n ? Math.max(8, (n / top) * 100) : 0}%` })),
      h('span', { class: 'd' }, weekday(i + 1)))))];
}

function todayScreen() {
  const all = lessons(store).sort(byCourse);
  if (!all.length) return emptyScreen();
  const q = queue();
  const review = states(store);
  const reviewing = all.filter((l) => l.status === 'reviewing');
  const latest = newest(all);
  // The next step of each sequence, the ones already begun first, then lessons
  // that stand alone and are still unread.
  const open = [...paths.values()]
    .map((sequence) => ({ sequence, l: sequence.steps.find((x) => !done(x) && x.status !== 'archived'), begun: sequence.steps.some(done) }))
    .filter((x) => x.l)
    .sort((x, y) => y.begun - x.begun);
  const alone = all.filter((l) => !done(l) && l.status !== 'archived' && l !== latest && !placeOf(paths, l)).sort(byNewest).map((l) => ({ l }));
  const next = [...open, ...alone].slice(0, 3);
  const due = nextDue(all, review);
  const questions = all.some((l) => l.status !== 'archived' && l.manifest.questions?.length);
  const detail = q.items.length
    ? [q.due ? `${q.due} due` : null, q.fresh ? `${q.fresh} new` : null, q.waiting ? `${q.waiting} more another day` : null].filter(Boolean).join(' · ')
    : !reviewing.length ? 'Turn on review for a lesson you want to keep.'
    : due && due > Date.now() ? `The next card is due in ${inTime(due - Date.now())}.` : 'Nothing is due right now.';
  return [
    h('section', { class: 'panel hero' },
      h('p', { class: 'big' }, q.items.length ? String(q.items.length) : reviewing.length ? '✓' : '0'),
      h('div', {},
        h('h2', {}, q.items.length ? (q.items.length === 1 ? 'card to review' : 'cards to review') : reviewing.length ? 'All caught up' : 'Nothing to review'),
        h('p', { class: 'muted' }, detail)),
      q.items.length ? button('Start review', () => go('#/review'), 'primary') : null),
    questions ? button('Quiz me on a mix', () => go('#/quiz/mix'), 'wide') : null,
    ...(next.length ? section(open.some((x) => x.begun) ? 'Continue' : 'Start here', h('ul', { class: 'cards next' }, ...next.map(({ sequence, l }) => h('li', { style: tint(l.manifest.course) },
      h('a', { href: `#/lesson/${part(l.id)}` }, h('span', { class: 'kick' }, where(l)), h('strong', {}, l.manifest.title), sequence ? track(sequence, l.id) : null))))) : []),
    ...(comingUp(all, review) ?? []),
    ...(latest ? section('Latest lesson', h('ul', { class: 'cards' }, lessonCard(latest, review, { latest: true, lead: true }))) : []),
    ...(reviewing.length ? section('In review', h('ul', { class: 'rows' }, ...reviewing.map((l) => h('li', {},
      link(l.manifest.title, `#/lesson/${part(l.id)}`), meter(l, review) ?? h('span', { class: 'muted' }, 'new'))))) : []),
  ];
}

// ---------------------------------------------------------------- lessons ----
// Lessons sit on shelves: one per subject, and inside a subject one per course.
// Both come from the lesson files, so there is nothing to file by hand.
let filter = 'all';
let shelf = 'lessons';
let subject = null;
let course = null;
let find = '';
const SORTS = { newest: 'Newest first', oldest: 'Oldest first', course: 'Course order' };
const STATUSES = { all: 'All lessons', reviewing: 'In review', new: 'Not in review', archived: 'Archived' };
// All lessons open as a timeline; one subject opens in course order.
let sortAll = 'newest';
let sortOne = 'course';
try { sortAll = SORTS[localStorage.getItem('lessons-sort')] ? localStorage.getItem('lessons-sort') : sortAll; } catch { /* stays newest */ }
const sorting = () => (subject ? sortOne : sortAll);
function sortBy(next) {
  if (subject) sortOne = next;
  else {
    sortAll = next;
    try { localStorage.setItem('lessons-sort', next); } catch { /* remembered until closed */ }
  }
}

const haystack = (l) => {
  const m = l.manifest;
  const g = glanceOf(m);
  return [m.title, m.course, subjectOf(m), g.idea, ...g.topics, ...(m.tags ?? []), ...g.parts.flatMap((p) => [p.title, p.gist, ...p.points]), ...(m.widgets ?? []).map((w) => w.title), ...g.examples.map((e) => e.who)].join(' ').toLowerCase();
};

/** Lessons (or their widgets) by date, a heading for each day. */
function timeline(shown, review, latest, order) {
  const days = new Map();
  for (const l of [...shown].sort(order === 'oldest' ? byOldest : byNewest)) {
    const day = l.when ? new Date(l.when.at).toDateString() : '';
    days.set(day, [...(days.get(day) ?? []), l]);
  }
  return [...days.values()].flatMap((list) => {
    const items = shelf === 'widgets'
      ? list.flatMap((l) => (l.manifest.widgets ?? []).map((w) => widgetCard(l, w)))
      : list.map((l) => lessonCard(l, review, { latest: l.id === latest?.id, lead: l.id === latest?.id && order === 'newest' }));
    return items.length ? [h('h3', { class: 'day' }, list[0].when ? dayLabel(list[0].when.at) : 'No date'), h('ul', { class: 'cards' }, ...items)] : [];
  });
}

function byCourseList(shown, review, latest, whole) {
  return [...new Set(shown.map((l) => sequenceKey(l.manifest)))].flatMap((key) => {
    const inCourse = shown.filter((l) => sequenceKey(l.manifest) === key);
    const { course: name } = inCourse[0].manifest;
    const sequence = shelf === 'lessons' ? paths.get(key) : null;
    const items = shelf === 'widgets'
      ? inCourse.flatMap((l) => (l.manifest.widgets ?? []).map((w) => widgetCard(l, w)))
      : inCourse.map((l) => lessonCard(l, review, { latest: l.id === latest?.id }));
    if (sequence && whole) items.push(...sequence.upcoming.map((title) => h('li', { class: 'planned' }, h('strong', {}, title), h('span', {}, 'Planned, not written yet'))));
    const resume = sequence?.steps.find((l) => !done(l) && l.status !== 'archived');
    return items.length ? [
      h('h3', { class: 'course', style: tint(name) }, name,
        h('span', {}, sequence ? `${sequence.steps.filter(done).length} of ${sequence.steps.length} done` : String(items.length)),
        resume ? link(sequence.steps.some(done) ? 'Continue' : 'Start', `#/lesson/${part(resume.id)}`, 'resume') : null),
      h('ul', { class: 'cards' }, ...items),
    ] : [];
  });
}

function libraryScreen() {
  const all = lessons(store).sort(byCourse);
  if (!all.length) return emptyScreen();
  const review = states(store);
  // Subjects with the freshest lesson come first.
  const subjects = [...new Set([...all].sort(byNewest).map((l) => subjectOf(l.manifest)))];
  if (subject && !subjects.includes(subject)) subject = course = null;
  const inSubject = all.filter((l) => !subject || subjectOf(l.manifest) === subject);
  const courses = subject ? [...new Set(inSubject.map((l) => l.manifest.course))] : [];
  if (course && !courses.includes(course)) course = null;

  const results = h('div', {});
  const show = () => {
    const terms = find.toLowerCase().split(/\s+/).filter(Boolean);
    const shown = inSubject.filter((l) => (!course || l.manifest.course === course)
      && (filter === 'all' ? l.status !== 'archived' : l.status === filter)
      && (!terms.length || terms.every((t) => haystack(l).includes(t))));
    const order = sorting();
    const list = order === 'course' ? byCourseList(shown, review, newest(all), filter === 'all' && !terms.length) : timeline(shown, review, terms.length ? null : newest(all), order);
    results.replaceChildren(...(list.length ? list : [h('p', { class: 'empty' }, shelf === 'widgets' && shown.length ? 'No widgets in these lessons.' : 'Nothing here.')]));
  };

  const press = (text, on, pick, cls, style) => h('button', { type: 'button', class: cls, style, 'aria-pressed': String(on), onclick: () => { pick(); render(); } }, text);
  const select = (id, name, options, value, pick) => {
    const node = h('select', { id, 'aria-label': name, onchange: (e) => { pick(e.target.value); render(); } }, ...Object.entries(options).map(([v, text]) => h('option', { value: v }, text)));
    node.value = value;
    return node;
  };
  const box = h('input', { type: 'search', id: 'filter', placeholder: 'Find an idea, a topic or a widget', 'aria-label': 'Filter lessons' });
  box.value = find;
  box.addEventListener('input', () => { find = box.value; show(); });
  show();
  return [
    box,
    h('div', { class: 'chips', role: 'group', 'aria-label': 'Subjects' },
      press('All', !subject, () => { subject = course = null; }, 'chip'),
      ...subjects.map((name) => press(name, subject === name, () => { subject = name; course = null; sortOne = 'course'; }, 'chip'))),
    courses.length > 1 ? h('div', { class: 'chips sub', role: 'group', 'aria-label': 'Courses' },
      press('Every course', !course, () => { course = null; }, 'chip'),
      ...courses.map((name) => press(name, course === name, () => { course = name; }, 'chip', tint(name)))) : null,
    h('div', { class: 'controls' },
      h('div', { class: 'segment' }, press('Lessons', shelf === 'lessons', () => (shelf = 'lessons')), press('Widgets', shelf === 'widgets', () => (shelf = 'widgets'))),
      select('sort', 'Sort', SORTS, sorting(), sortBy),
      select('status', 'Show', STATUSES, filter, (v) => (filter = v))),
    results,
  ];
}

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

/** "What's inside": each part shows its gist, and opens for detail and widgets. */
function inside(l, parts) {
  if (!parts.length) return [];
  const id = l.id;
  const all = h('button', { type: 'button', class: 'all' });
  const rows = parts.map((p, i) => {
    const key = `${id}:part:${i}`;
    let filled = false;
    const more = h('div', { class: 'more' });
    const head = h('button', { type: 'button', class: 'head', onclick: () => { if (unfolded.has(key)) unfolded.delete(key); else unfolded.add(key); sync(); } },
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
    return { key, node, draw };
  });
  const every = () => rows.every((r) => unfolded.has(r.key));
  const sync = () => {
    rows.forEach((r) => r.draw());
    all.textContent = every() ? 'Close all' : 'Open all';
  };
  all.onclick = () => {
    const open = !every();
    rows.forEach((r) => (open ? unfolded.add(r.key) : unfolded.delete(r.key)));
    sync();
  };
  sync();
  return [h('h3', { class: 'sec' }, `What’s inside, ${plural(parts.length, 'part')}`, parts.length > 1 ? all : null), h('div', { class: 'parts' }, ...rows.map((r) => r.node))];
}

/** Previous, "Lesson 3 of 7", next; the whole path opens underneath. */
function pathBar(l, place) {
  if (!place) return null;
  const { sequence, at, previous, next } = place;
  const key = `${l.id}:path`;
  const step = (to, mark, name) => (to
    ? h('a', { class: 'round', href: `#/lesson/${part(to.id)}`, 'aria-label': `${name}: ${to.manifest.title}` }, mark)
    : h('span', { class: 'round off', 'aria-hidden': 'true' }, mark));
  const list = h('ol', { hidden: !unfolded.has(key) },
    ...sequence.steps.map((x) => h('li', { class: x.id === l.id ? 'here' : null },
      h('a', { href: `#/lesson/${part(x.id)}`, 'aria-current': x.id === l.id ? 'step' : null }, h('span', {}, x.manifest.title), done(x) ? h('b', { 'aria-label': 'done' }, '✓') : null))),
    ...sequence.upcoming.map((title) => h('li', { class: 'planned' }, h('span', {}, title), h('small', {}, 'not written yet'))));
  const toggle = h('button', { type: 'button', class: 'now', 'aria-expanded': String(!list.hidden), onclick: () => {
    list.hidden = !list.hidden;
    if (list.hidden) unfolded.delete(key); else unfolded.add(key);
    toggle.setAttribute('aria-expanded', String(!list.hidden));
  } }, h('span', {}, `Lesson ${at} of ${sequence.steps.length}`), track(sequence, l.id));
  return h('div', { class: 'path', role: 'navigation', 'aria-label': `${sequence.course} lessons` }, step(previous, '‹', 'Previous lesson'), toggle, step(next, '›', 'Next lesson'), list);
}

/** Your own mark, which then outranks what the app would guess from reading. */
function setDone(id, value, undone) {
  const was = lesson(store, id)?.done ?? null;
  mark(store, id, { done: value });
  toast(value ? 'Marked done' : 'Marked not done', 'Undo', () => { mark(store, id, { done: was }); undone?.(); });
}

/** At the end of a lesson: mark it done and move on. */
function upNext(l, place) {
  if (!place) return [];
  const { sequence, at, next } = place;
  const planned = sequence.upcoming[0];
  const ask = () => copy(planned
    ? `Write the next lesson in my "${sequence.course}" sequence for the Lessons app: ${planned}`
    : `Add the next lesson to my "${sequence.course}" sequence in the Lessons app, after "${l.manifest.title}".`);
  return [
    h('h3', { class: 'sec' }, next ? 'Next' : planned ? 'Next, planned' : `End of ${sequence.course}, for now`),
    next
      ? h('a', { class: 'upnext', href: `#/lesson/${part(next.id)}` }, h('span', { class: 'kick' }, `Lesson ${at + 1} of ${sequence.steps.length}`), h('strong', {}, next.manifest.title), h('span', { class: 'gist' }, glanceOf(next.manifest).idea))
      : h('section', { class: 'panel row' }, h('span', {}, planned ?? 'You are on the newest lesson.'), button('Copy a request for it', ask, 'small')),
    done(l)
      ? button('Mark this lesson not done', () => setDone(l.id, false), 'wide quiet')
      : button(next ? `Mark done, go to lesson ${at + 1}` : 'Mark done', () => { setDone(l.id, true); if (next) go(`#/lesson/${part(next.id)}`); }, 'primary wide'),
  ];
}

function lessonScreen(id) {
  const l = lesson(store, id);
  if (!l) return [h('p', {}, 'That lesson is not here.'), link('Go to your lessons', '#/library')];
  const m = l.manifest;
  const g = glanceOf(m);
  const review = states(store);
  const cards = lessonCards(m, review);
  const asked = cards.filter((c) => !review.get(stateKey(id, c.id))?.off);
  const last = store.all('attempts').filter((a) => a.lesson === id).sort((a, b) => b.at - a.at)[0];
  const questions = m.questions?.length ?? 0;
  const status = async (next, message) => {
    const was = l.status;
    await setStatus(store, id, next);
    keepStorage();
    if (message) toast(message, 'Undo', () => setStatus(store, id, was));
  };
  const notes = h('textarea', { rows: 3, id: 'notes', placeholder: 'Your own words stick better than the lesson’s.' });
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
  return [
    h('div', { class: 'glance', style: tint(m.course) }, ...[
      h('p', { class: 'kick' }, h('span', {}, [subjectOf(m) === m.course ? null : subjectOf(m), m.course].filter(Boolean).join(' · ')), h('span', { class: 'when' }, l.when ? dayLabel(l.when.at) : '')),
      pathBar(l, place),
      h('p', { class: done(l) ? 'donerow is-done' : 'donerow' },
        h('span', {}, done(l) ? '✓ Done' : 'Not done yet'),
        button(done(l) ? 'Mark not done' : 'Mark done', () => setDone(id, !done(l)), 'small')),
      h('h2', { class: 'title' }, m.title),
      g.idea ? h('p', { class: 'idea' }, g.idea) : null,
      l.status === 'archived' ? h('section', { class: 'panel row' }, h('span', {}, 'Archived. It will not ask for review.'), button('Reopen', () => status('reviewing', 'Back in review'))) : null,
      g.stats.length ? h('div', { class: 'stats' }, ...g.stats.map((s) => h('div', {}, h('b', {}, s.value), h('span', {}, s.label)))) : null,
      g.footnote ? h('p', { class: 'fine' }, g.footnote) : null,
      g.warning ? h('p', { class: 'warn' }, g.warning) : null,
      !l.read && questions ? button('Guess first, then read', () => go(`#/guess/${part(id)}`), 'wide quiet') : null,
      ...picture(g.picture),
      ...inside(l, g.parts),
      g.loose.length ? h('div', { class: 'loose' }, h('h3', { class: 'sec' }, g.parts.length ? 'More widgets' : 'Widgets'), ...playground(l, `${id}:loose`, g.loose)) : null,
      ...(g.examples.length ? [h('h3', { class: 'sec' }, 'In real systems'), h('div', { class: 'examples' }, ...g.examples.map((e) => h('div', {}, h('b', {}, e.who), e.what, e.result ? h('em', {}, e.result) : null)))] : []),
      ...(cards.length ? [
        h('h3', { class: 'sec' }, 'Worth remembering', asked.length ? link('Practise these', `#/review/${part(id)}`, 'all') : null),
        l.status !== 'archived' ? h('section', { class: 'panel row' },
          h('div', {}, h('strong', {}, 'Keep it in review'), h('p', { class: 'muted' }, on ? 'Cards come back just before you would forget.' : 'Off. Nothing will remind you.')),
          meter(l, review),
          h('button', { type: 'button', class: 'switch', role: 'switch', 'aria-checked': String(on), 'aria-label': 'Keep it in review', onclick: () => status(on ? 'new' : 'reviewing') }, h('span', {}))) : null,
        h('div', { class: 'facts-list' }, ...facts),
      ] : []),
      m.drill?.length ? fold(`${id}:drill`, 'Questions to ask your AI next', m.drill.map((d) => h('p', { class: 'drill' }, h('span', {}, d), button('Copy', () => copy(`${m.title}, drill-down: ${d}`), 'small'))), 'group') : null,
      ...upNext(l, place),
      h('label', { for: 'notes' }, h('h3', { class: 'sec' }, 'My notes')),
      notes,
      l.status !== 'archived' ? button('Archive lesson', () => status('archived', 'Archived. It will not ask for review.'), 'wide quiet') : null,
    ].filter(Boolean)),
    h('div', { class: 'lessondock', style: tint(m.course) },
      questions ? link(last ? `Quiz, last time ${last.right} of ${last.total}` : `Quiz, ${plural(questions, 'question')}`, `#/quiz/${part(id)}`, 'btn go') : null,
      link('Full lesson', `#/read/${part(id)}`, 'btn')),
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

function turn(l) {
  const place = placeOf(paths, l);
  if (!place) return null;
  const { sequence, at, previous, next } = place;
  return h('div', { class: 'turn', role: 'navigation', style: tint(l.manifest.course), 'aria-label': `${sequence.course} lessons` },
    previous ? h('a', { href: `#/read/${part(previous.id)}`, 'aria-label': `Previous lesson: ${previous.manifest.title}` }, '‹ Previous') : h('span', {}),
    readMark(l, `${at} of ${sequence.steps.length}`),
    next ? h('a', { href: `#/read/${part(next.id)}`, 'aria-label': `Next lesson: ${next.manifest.title}` }, 'Next ›') : h('span', {}));
}

function readScreen(id, anchor) {
  const l = lesson(store, id);
  if (!l) return [h('p', {}, 'That lesson is not here.')];
  if (!l.read) mark(store, id, { read: Date.now() });
  return [
    h('div', { class: 'bar' }, link('‹', `#/lesson/${part(id)}`, 'round'), h('strong', {}, l.manifest.title),
      l.status === 'new' ? button('Keep it', async (e) => { e.target.hidden = true; await setStatus(store, id, 'reviewing'); toast('Added to review'); }, 'small primary') : null,
      l.manifest.questions?.length ? button('Quiz', () => go(`#/quiz/${part(id)}`), 'small') : null),
    lessonFrame(l, { anchor }, 'reader', l.manifest.title),
    turn(l),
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
      ].filter(Boolean));
    }
    index ??= buildIndex();
    const found = index(query);
    const names = new Map(lessons(store).map((l) => [l.id, l]));
    const of = (type, n) => found.filter((f) => f.type === type).slice(0, n);
    const widgets = of('widget', 6).map((f) => ({ l: names.get(f.lessonId), w: names.get(f.lessonId).manifest.widgets.find((w) => w.id === f.id) }));
    const inLessons = of('lesson', 6);
    const facts = of('card', 8);
    results.replaceChildren(...[
      ...(widgets.length ? section('Widgets', h('ul', { class: 'cards' }, ...widgets.map(({ l, w }) => widgetCard(l, w)))) : []),
      ...(inLessons.length ? section('Lessons', h('ul', { class: 'cards' }, ...inLessons.map((f) => h('li', { style: tint(names.get(f.lessonId).manifest.course) }, h('a', { href: `#/lesson/${part(f.lessonId)}` }, h('strong', {}, f.title), h('span', { class: 'muted clamp' }, snippet(f.text, query))))))) : []),
      ...(facts.length ? section('Facts', ...facts.map((f) => fold(`search:${f.lessonId}:${f.id}`, f.title, [rich(f.text), link(names.get(f.lessonId).manifest.title, `#/lesson/${part(f.lessonId)}`)], 'fact'))) : []),
      found.length ? null : h('p', { class: 'empty' }, 'No match. Try fewer or different words.'),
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
  h('a', { href: back, class: 'round', 'aria-label': 'Close' }, '✕'),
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
      button('Done', () => go(back), 'primary wide'),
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
      h('p', { class: 'eyebrow', style: tint(l.manifest.course) }, l.manifest.course),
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
function startQuiz(id) {
  let items;
  if (id === 'mix') {
    const pool = lessons(store).filter((l) => l.status !== 'archived' && (l.status === 'reviewing' || l.read));
    const from = pool.length ? pool : lessons(store).filter((l) => l.status !== 'archived');
    const all = from.flatMap((l) => (l.manifest.questions ?? []).map((q) => ({ lessonId: l.id, q, r: Math.random() })));
    items = interleave(all.sort((a, b) => a.r - b.r)).slice(0, 10);
  } else items = (lesson(store, id)?.manifest.questions ?? []).map((q) => ({ lessonId: id, q }));
  return { id, items, at: 0, results: [] };
}

function quizScreen(id) {
  if (!quiz || quiz.id !== id) quiz = startQuiz(id);
  const box = h('div', { class: 'session' });
  const back = id === 'mix' ? '#/' : `#/lesson/${part(id)}`;
  const finish = async () => {
    const right = quiz.results.filter((r) => r.score === 1).length;
    const perLesson = new Map();
    for (const r of quiz.results) {
      const p = perLesson.get(r.lessonId) ?? { right: 0, total: 0 };
      p.total++; if (r.score === 1) p.right++;
      perLesson.set(r.lessonId, p);
    }
    const missed = quiz.results.filter((r) => r.score < 1);
    const total = quiz.results.length;
    quiz = null;
    for (const [lessonId, p] of perLesson) await store.insert('attempts', { lesson: lessonId, at: Date.now(), ...p, mixed: id === 'mix' });
    for (const r of missed) await addMissed(store, r.lessonId, r.q);
    const outside = [...new Set(missed.map((r) => r.lessonId))].map((x) => lesson(store, x)).filter((l) => l && l.status !== 'reviewing');
    box.replaceChildren(
      h('section', { class: 'panel finish' },
        h('p', { class: 'big' }, `${right}/${total}`),
        missed.length ? h('p', {}, `${plural(missed.length, 'miss', 'misses')} saved as review cards.`) : h('p', {}, 'All of them.')),
      ...outside.map((l) => button(`Keep “${l.manifest.title}” in review`, async (e) => { await setStatus(store, l.id, 'reviewing'); e.target.disabled = true; }, 'wide')),
      button('Done', () => go(back), 'primary wide'));
  };
  const draw = () => {
    const item = quiz.items[quiz.at];
    if (!item) return quiz.results.length ? finish() : box.replaceChildren(h('p', {}, 'No questions yet.'), link('Back', back));
    const { q, lessonId } = item;
    const l = lesson(store, lessonId);
    const advance = () => { quiz.at++; draw(); scrollTo(0, 0); };
    const next = button(quiz.at + 1 === quiz.items.length ? 'See score' : 'Next', advance, 'primary wide');
    const dock = h('div', { class: 'dock', hidden: true }, next);
    const feedback = h('div', { class: 'answer', hidden: true, 'aria-live': 'polite' });
    let body;
    if (q.type === 'choice') {
      const opts = q.options.map((o, i) => h('button', { type: 'button', onclick: () => {
        opts.forEach((b, j) => { b.disabled = true; if (j === q.answer) b.classList.add('right'); });
        const ok = i === q.answer;
        if (!ok) opts[i].classList.add('wrong');
        quiz.results.push({ lessonId, q, score: ok ? 1 : 0 });
        feedback.replaceChildren(h('p', { class: ok ? 'good' : 'bad' }, ok ? 'Right.' : 'Not quite.'), rich(q.why));
        feedback.hidden = false;
        dock.hidden = false;
      } }, o));
      body = h('div', { class: 'choices' }, ...opts);
    } else {
      const typed = h('textarea', { rows: 4, 'aria-label': 'Your answer', placeholder: 'Write it in your own words, then compare.' });
      const compare = button('Compare with a model answer', () => {
        compare.hidden = true;
        const rate = (score) => { quiz.results.push({ lessonId, q, score }); advance(); };
        feedback.replaceChildren(rich(q.model), h('p', { class: 'muted' }, 'How did you do?'),
          h('div', { class: 'actions three' }, button('Got it', () => rate(1)), button('Partly', () => rate(0.5)), button('Missed it', () => rate(0))));
        feedback.hidden = false;
      }, 'primary wide');
      body = h('div', {}, typed, compare);
    }
    box.replaceChildren(
      focusBar(back, quiz.at, quiz.items.length, `${quiz.at + 1} of ${quiz.items.length}`),
      h('p', { class: 'eyebrow', style: tint(l.manifest.course) }, [id === 'mix' ? l.manifest.course : l.manifest.title, q.tag].filter(Boolean).join(' · ')),
      rich(q.q, 'h2', 'front'), body, feedback, dock);
  };
  draw();
  return [box];
}

// Trying to answer before reading helps what you read stick, even when the guess
// is wrong. Nothing is scored or saved.
function guessScreen(id) {
  const l = lesson(store, id);
  const items = (l?.manifest.questions ?? []).slice(0, 3);
  if (!items.length) return [h('p', {}, 'This lesson has no questions.'), link('Back', `#/lesson/${part(id)}`)];
  return [
    h('p', { class: 'eyebrow', style: tint(l.manifest.course) }, `Before you read ${l.manifest.title}`),
    h('h2', { class: 'title' }, 'Take a guess at these'),
    h('p', {}, 'Say or type an answer to each. You are not meant to know them yet; you will notice the answers as you read.'),
    ...items.map((q) => h('div', { class: 'guess' }, rich(q.q, 'h3'),
      q.options ? h('ul', { class: 'options' }, ...q.options.map((o) => rich(o, 'li'))) : null,
      h('textarea', { rows: 2, 'aria-label': 'Your guess' }))),
    button('Now read the lesson', () => go(`#/read/${part(id)}`), 'primary wide'),
  ];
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
        button('Copy what to ask your AI', () => copy(askForLesson())))),
    h('h3', {}, 'Review'),
    h('section', { class: 'panel' },
      number('retention', 'Aim to remember', 0.8, 0.97, 0.01, (v) => `${Math.round(v * 100)}%`),
      h('p', { class: 'muted' }, 'Higher means shorter gaps and more reviews.'),
      number('newPerDay', 'New cards a day', 0, 30, 1),
      number('maxPerDay', 'Most cards a day', 10, 200, 5)),
  ];
}

/** From the "new lesson" message: the list, newest at the top. */
function showNewest() {
  shelf = 'lessons';
  filter = 'all';
  subject = course = null;
  find = '';
  sortBy('newest');
  if (location.hash === '#/library') render();
  else go('#/library');
}

// ----------------------------------------------------------------- router ----
const screens = { '': todayScreen, library: libraryScreen, lesson: lessonScreen, read: readScreen, widget: widgetScreen, search: searchScreen, review: reviewScreen, quiz: quizScreen, guess: guessScreen, settings: settingsScreen };
const TITLES = { '': 'Today', library: 'Lessons', search: 'Search', settings: 'Settings' };
let current = '';
function render() {
  const [name = '', ...args] = location.hash.replace(/^#\/?/, '').split('/').map(decodeURIComponent);
  const screen = screens[name] ?? todayScreen;
  keys = null;
  paint();
  document.body.dataset.screen = name || 'today';
  const title = screens[name] ? TITLES[name] : TITLES[''];
  $('#title').textContent = title ?? '';
  $('#title').hidden = !title;
  $('#back').hidden = !!title;
  view.replaceChildren(...screen(...args).filter(Boolean));
  const tab = { '': '#/', library: '#/library', lesson: '#/library', read: '#/library', widget: '#/search', guess: '#/library', search: '#/search', settings: '#/settings' }[name] ?? '#/';
  document.querySelectorAll('nav a').forEach((a) => a.toggleAttribute('aria-current', a.getAttribute('href') === tab));
  if (current !== location.hash) { current = location.hash; scrollTo(0, 0); }
}
// Redraw, but never under someone's hands or a running frame.
function redraw(change) {
  if (['read', 'widget', 'review', 'quiz', 'guess'].includes(document.body.dataset.screen)) return;
  if (/TEXTAREA|INPUT/.test(document.activeElement?.tagName) && change?.source !== 'remote') return;
  render();
}
let moved = 0;
$('#back').addEventListener('click', () => (moved ? history.back() : go('#/library')));
// Set the hash ourselves, so links also work where the page sits inside a frame
// with a different base address.
document.addEventListener('click', (event) => {
  const href = event.target.closest?.('a[href^="#"]')?.getAttribute('href');
  if (!href) return;
  event.preventDefault();
  location.hash = href;
});
addEventListener('hashchange', () => {
  moved++;
  if (!location.hash.startsWith('#/review')) session = null;
  if (!location.hash.startsWith('#/quiz')) quiz = null;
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
