// The example app: a checklist. It only needs store.all / insert / update /
// remove / restore / subscribe, plus the shared UI helpers.

import config from './app.config.js';
import { openStore } from './lib/store.js';
import { createSyncEngine } from './lib/sync.js';
import { createScheduler } from './lib/scheduler.js';
import { mountSyncUI } from './lib/sync-ui.js';
import { h, toast, onChange, bindText, conflictPicker } from './lib/ui.js';
import { registerServiceWorker, keepStorage } from './lib/pwa.js';

const $ = (sel) => document.querySelector(sel);

const store = await openStore(config);
const engine = createSyncEngine(store);
const scheduler = createScheduler(store, engine);
mountSyncUI({ store, engine, scheduler, pill: $('#sync') });

// ---- list rendering: keep one DOM row per item and only touch what changed ----
const rows = new Map();
let showDone = false;
let editing = null;

function createRow(id) {
  const check = h('input', { type: 'checkbox', class: 'check', onchange: () => store.update('items', id, { done: check.checked }) });
  const title = h('span', { class: 'title' });
  const note = h('span', { class: 'note' });
  const open = h('button', { type: 'button', class: 'body', onclick: () => edit(id) }, title, note);
  const node = h('li', { 'data-id': id }, check, open);
  return { node, check, title, note };
}

function fill(row, item) {
  row.check.checked = !!item.done;
  row.check.setAttribute('aria-label', `Done: ${item.title}`);
  row.title.textContent = item.title ?? '';
  const clash = store.conflicts('items', item.id).title;
  row.note.textContent = clash ? 'Renamed on two devices. Tap to choose.' : (item.note ?? '');
  row.note.classList.toggle('clash', !!clash);
  row.node.classList.toggle('done', !!item.done);
}

function place(list, items) {
  items.forEach((item, index) => {
    let row = rows.get(item.id);
    if (!row) rows.set(item.id, (row = createRow(item.id)));
    fill(row, item);
    if (list.children[index] !== row.node) list.insertBefore(row.node, list.children[index] ?? null);
  });
  while (list.children.length > items.length) list.lastElementChild.remove();
}

function render() {
  const items = [...store.all('items')].sort((a, b) => (a.created ?? 0) - (b.created ?? 0) || a.id.localeCompare(b.id));
  const open = items.filter((i) => !i.done);
  const done = items.filter((i) => i.done);
  place($('#open'), open);
  place($('#done'), showDone ? done : []);
  $('#empty').hidden = open.length > 0;
  const toggle = $('#toggle-done');
  toggle.hidden = !done.length;
  toggle.textContent = `${showDone ? 'Hide' : 'Show'} ${done.length} done`;
  toggle.setAttribute('aria-expanded', String(showDone));
  $('#count').textContent = `${open.length} open`;
}

onChange(store, () => {
  syncEditor();
  render();
});

$('#toggle-done').addEventListener('click', () => {
  showDone = !showDone;
  render();
});

$('#add').addEventListener('submit', async (event) => {
  event.preventDefault();
  const input = event.target.elements.title;
  const title = input.value.trim();
  if (!title) return;
  input.value = '';
  await store.insert('items', { title, done: false, note: '', created: Date.now() });
  keepStorage();
});

// ---- editor: saves as you type, so there is no Save button to forget ----
const editor = $('#editor');
const titleBox = $('#edit-title');
let note; // live text binding for the open item
let titleChanged = false; // only fields you actually changed get written
let saveTimer;

function edit(id) {
  editing = id;
  note = bindText(store, $('#edit-note'), 'items', id, 'note');
  syncEditor(true);
  editor.showModal();
}

function syncEditor(force = false) {
  if (!editing) return;
  const item = store.get('items', editing);
  if (!item) return editor.open && editor.close(); // deleted on another device
  // A plain field: never overwrite the box being typed in (newer edit wins).
  if (force || document.activeElement !== titleBox) titleBox.value = item.title ?? '';
  note.refresh();
  conflictPicker(store, $('#conflict'), 'items', item, 'title', 'Renamed on two devices. Which name?', (title) => {
    titleChanged = false;
    titleBox.value = title;
  });
}

function flushTitle() {
  clearTimeout(saveTimer);
  if (editing && titleChanged && titleBox.value.trim()) store.update('items', editing, { title: titleBox.value });
  titleChanged = false;
}

titleBox.addEventListener('input', () => {
  titleChanged = true;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(flushTitle, 300);
});
editor.addEventListener('close', () => {
  flushTitle();
  note?.close();
  editing = note = null;
});
document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && flushTitle());
$('#edit-close').addEventListener('click', () => editor.close());
$('#edit-delete').addEventListener('click', async () => {
  const id = editing;
  flushTitle();
  editor.close();
  await store.remove('items', id);
  toast('Deleted', 'Undo', () => store.restore('items', id));
});

render();
registerServiceWorker((apply) => toast('A new version is ready', 'Update', apply, true));
scheduler.start();
