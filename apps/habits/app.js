// Habits: tap to count. Shows the framework's counter CRDT (taps on two devices
// add up) and fractional positions (reordering moves only one record).

import config from './app.config.js';
import { openStore } from './lib/store.js';
import { createSyncEngine } from './lib/sync.js';
import { createScheduler } from './lib/scheduler.js';
import { mountSyncUI } from './lib/sync-ui.js';
import { h, toast, onChange, conflictPicker } from './lib/ui.js';
import { registerServiceWorker, keepStorage } from './lib/pwa.js';
import { dayKey, lastDays, streak } from './dates.js';

const $ = (sel) => document.querySelector(sel);

const store = await openStore(config);
const engine = createSyncEngine(store);
const scheduler = createScheduler(store, engine);
mountSyncUI({ store, engine, scheduler, pill: $('#sync') });

let editing = null;

// Positions compare by character code (< and >). localeCompare would mix up cases.
const byPos = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const ordered = () => [...store.all('habits')].sort((a, b) => byPos(a.pos ?? '', b.pos ?? '') || byPos(a.id, b.id));

function move(id, direction) {
  const list = ordered();
  const at = list.findIndex((x) => x.id === id);
  const to = at + direction;
  if (to < 0 || to >= list.length) return;
  const rest = list.filter((x) => x.id !== id);
  store.update('habits', id, { pos: store.between(rest[to - 1]?.pos ?? '', rest[to]?.pos ?? null) });
}

function card(habit) {
  const goal = habit.goal || 1;
  const today = dayKey(new Date());
  const count = Math.max(0, habit[today] ?? 0);
  const run = streak(habit);
  const squares = lastDays(14).map((day) => {
    const n = habit[dayKey(day)] ?? 0;
    const level = n >= goal ? 'full' : n > 0 ? 'part' : 'none';
    return h('span', { class: `day ${level}`, title: `${day.toDateString()}: ${n}` });
  });
  const clash = store.conflicts('habits', habit.id).name;
  return h('li', { 'data-id': habit.id },
    h('button', { type: 'button', class: 'body', onclick: () => edit(habit.id) },
      h('span', { class: 'title' }, habit.name),
      h('span', { class: clash ? 'note clash' : 'note' }, clash ? 'Two names. Tap to choose.' : `${count} of ${goal} today · ${run}-day streak`),
      h('span', { class: 'days', 'aria-hidden': 'true' }, ...squares)),
    count > 0 ? h('button', { type: 'button', class: 'minus', 'aria-label': `Undo one ${habit.name}`, onclick: () => store.increment('habits', habit.id, today, -1) }, '−') : '',
    h('button', { type: 'button', class: count >= goal ? 'tap met' : 'tap', 'aria-label': `Count ${habit.name}`, onclick: () => {
      navigator.vibrate?.(20);
      store.increment('habits', habit.id, today, 1);
    } }, count >= goal ? '✓' : '+'));
}

function render() {
  const habits = ordered();
  $('#habits').replaceChildren(...habits.map(card));
  $('#empty').hidden = habits.length > 0;
  const done = habits.filter((x) => (x[dayKey(new Date())] ?? 0) >= (x.goal || 1)).length;
  $('#count').textContent = habits.length ? `${done} of ${habits.length} done today` : '';
}

const editor = $('#editor');
const nameBox = $('#edit-name');
const goalBox = $('#edit-goal');

function edit(id) {
  editing = id;
  syncEditor(true);
  editor.showModal();
}

function syncEditor(force = false) {
  if (!editing) return;
  const habit = store.get('habits', editing);
  if (!habit) return editor.open && editor.close();
  if (force || document.activeElement !== nameBox) nameBox.value = habit.name ?? '';
  if (force || document.activeElement !== goalBox) goalBox.value = habit.goal || 1;
  conflictPicker(store, $('#conflict'), 'habits', habit, 'name', 'Two names for this habit. Which one?', (name) => (nameBox.value = name));
}

nameBox.addEventListener('change', () => nameBox.value.trim() && store.update('habits', editing, { name: nameBox.value.trim() }));
goalBox.addEventListener('change', () => store.update('habits', editing, { goal: Math.min(100, Math.max(1, Math.round(Number(goalBox.value)) || 1)) }));
$('#up').addEventListener('click', () => move(editing, -1));
$('#down').addEventListener('click', () => move(editing, 1));
$('#edit-close').addEventListener('click', () => {
  document.activeElement?.blur(); // commit a half-typed field
  editor.close();
});
editor.addEventListener('close', () => (editing = null));
$('#edit-delete').addEventListener('click', async () => {
  const id = editing;
  editor.close();
  await store.remove('habits', id);
  toast('Deleted', 'Undo', () => store.restore('habits', id));
});

$('#add').addEventListener('submit', async (event) => {
  event.preventDefault();
  const input = event.target.elements.name;
  const name = input.value.trim();
  if (!name) return;
  input.value = '';
  await store.insert('habits', { name, goal: 1, pos: store.between(ordered().at(-1)?.pos ?? ''), created: Date.now() });
  keepStorage();
});

onChange(store, () => {
  syncEditor();
  render();
});
// A new day starts while the app is open or in the background.
document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && render());
let shown = dayKey(new Date());
setInterval(() => {
  if (dayKey(new Date()) === shown) return;
  shown = dayKey(new Date());
  render();
}, 30_000);

render();
registerServiceWorker((apply) => toast('A new version is ready', 'Update', apply, true));
scheduler.start();
