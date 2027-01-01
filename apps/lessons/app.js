// Lessons. This file starts the app and decides which screen to show; the screens
// are in screens/. Lesson files come from lib/files.js, your progress from
// lib/library.js, and lesson pages only ever run inside frames.

import config from './app.config.js';
import { openStore } from './lib/store.js';
import { createSyncEngine } from './lib/sync.js';
import { createScheduler } from './lib/scheduler.js';
import { mountSyncUI } from './lib/sync-ui.js';
import { toast, onChange } from './lib/ui.js';
import { registerServiceWorker } from './lib/pwa.js';
import { memoryStore } from './lib/memory-store.js';
import { FOLDER, cached, keepLocal } from './lib/files.js';
import { courseScreen, datesScreen, homeScreen, subjectScreen } from './screens/home.js';
import { lessonScreen, widgetScreen } from './screens/lesson.js';
import { loadLessons, pull, showNewest } from './screens/loading.js';
import { closeSheets, marksScreen } from './screens/marks.js';
import { homeTools, moreSheet, practiceSheet, watchSync } from './screens/menu.js';
import { restorePlace, startHistory } from './screens/nav.js';
import { endQuiz, mixScreen, quizScreen } from './screens/quiz.js';
import { leaveReader, readScreen, sendMarks } from './screens/read.js';
import { dropKeys, endSession, reviewScreen } from './screens/review.js';
import { forgetIndex, searchScreen } from './screens/search.js';
import { settingsScreen } from './screens/settings.js';
import { $, paint, part, plural, preview, provide, view } from './screens/shared.js';

let store;
try {
  store = await openStore(config);
} catch {
  store = memoryStore(config);
}
provide({ store });

let scheduler = null;
if (preview || store.temporary) {
  $('#sync').textContent = store.temporary ? 'Preview · not saved' : 'Preview';
  $('#sync').disabled = true;
  $('#sync').hidden = false; // work that is not kept has to be said
} else {
  const engine = createSyncEngine(store);
  scheduler = createScheduler(store, engine);
  mountSyncUI({ store, engine, scheduler, pill: $('#sync') });
  provide({ scheduler });
  watchSync();
}

// ----------------------------------------------------------------- router ----
const screens = { '': homeScreen, lesson: lessonScreen, read: readScreen, widget: widgetScreen, search: searchScreen, subject: subjectScreen, course: courseScreen, dates: datesScreen, marks: marksScreen, review: reviewScreen, quiz: quizScreen, mix: mixScreen, settings: settingsScreen };
const TITLES = { '': 'Lessons', search: 'Search', dates: 'By date', marks: 'Marks', settings: 'Settings' };
let current = '';
let cameFrom = null; // the lesson last on screen, so its list can show it again
function render() {
  let [name = '', ...args] = location.hash.replace(/^#\/?/, '').split('/').map(decodeURIComponent);
  if (!screens[name]) name = '';
  dropKeys();
  paint();
  if (args[0] && ['lesson', 'read', 'quiz', 'review'].includes(name)) cameFrom = args[0];
  const moved = current !== location.hash;
  const back = ['subject', 'course', 'dates'].includes(name) && moved && cameFrom ? cameFrom : null;
  document.body.dataset.screen = name === 'mix' ? 'quiz' : name || 'home';
  if (name !== 'read') leaveReader();
  if (moved) closeSheets();
  const title = TITLES[name];
  $('#title').textContent = title ?? '';
  $('#title').hidden = !title;
  $('#back').hidden = !name;
  $('#tools').hidden = !!name;
  if (!name) homeTools();
  view.replaceChildren(...screens[name](...args).filter(Boolean));
  if (moved) {
    current = location.hash;
    restorePlace();
  }
  if (back) {
    cameFrom = null;
    const spot = view.querySelector(`.group a.row[href="#/lesson/${part(back)}"]`);
    if (spot && spot.getBoundingClientRect().bottom > innerHeight) spot.scrollIntoView({ block: 'center' });
  }
}
$('#practice').addEventListener('click', practiceSheet);
$('#more').addEventListener('click', moreSheet);
// Redraw, but never under someone's hands or a running frame.
function redraw(change) {
  if (document.body.dataset.screen === 'read') return sendMarks();
  if (['widget', 'review', 'quiz'].includes(document.body.dataset.screen)) return;
  if (document.querySelector('dialog.marksheet')) return;
  if (/TEXTAREA|INPUT/.test(document.activeElement?.tagName) && change?.source !== 'remote') return;
  render();
}
provide({ render, redraw });
startHistory(() => {
  if (!location.hash.startsWith('#/review')) endSession();
  if (!/^#\/(quiz|mix)(\/|$)/.test(location.hash)) endQuiz();
  render();
});
onChange(store, (change) => {
  // Search covers what the lesson files say, which only another device can add to.
  if (change?.source !== 'local') forgetIndex();
  redraw(change);
});

provide({ connection: await store.getMeta('settings').then((s) => (s ? { repo: s.repo } : null)) });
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
