// The journal (notes with photos) and the harvest tally.

import { store, data, today, uid, openSheet, closeSheet, onLeave, field, input, select, gauge, repaint } from './common.js';
import { h, toast, bindText, pagedList } from './lib/ui.js';
import * as m from './model.js';
import { cropOf } from './crops.js';
import { harvestForm } from './actions.js';
import { art } from './art.js';
import { shrink } from './photos.js';

let tab = 'notes';
let year = null;

const cards = new WeakMap();
function noteCard(note) {
  const bed = store.get('beds', note.bed)?.name;
  const photo = note.photo ? store.get('photos', note.photo)?.data : null;
  const stamp = `${bed}|${!!photo}`;
  const known = cards.get(note);
  if (known?.stamp === stamp) return known.node;
  const node = h('button', { type: 'button', class: 'bed note-card', 'data-id': note.id, onclick: () => noteSheet(note.id) },
    h('span', { class: 'muted small' }, [m.fmtDay(note.date, { weekday: true, year: true }), bed].filter(Boolean).join(' · ')),
    photo ? h('img', { class: 'photo', src: photo, alt: '', loading: 'lazy' }) : null,
    note.text ? h('span', { class: 'note-text' }, note.text) : null);
  cards.set(note, { stamp, node });
  return node;
}

const notesList = h('div', { id: 'notes' });
notesList.style.display = 'grid';
notesList.style.gap = '0.6rem';
const notesBox = h('div', {}, notesList);
const showNotes = pagedList(notesList, noteCard, { page: 20 });

function harvestView() {
  const { harvests } = data();
  const now = Number(today().slice(0, 4));
  const years = [...new Set([now, ...harvests.map((x) => Number(x.date?.slice(0, 4)))])].filter(Boolean).sort((a, b) => b - a);
  year = years.includes(year) ? year : now;
  const totals = m.harvestTotals(harvests, year);
  const most = Math.max(1, ...totals.map((t) => t.times));
  const recent = harvests.filter((x) => x.date?.startsWith(String(year))).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 60);
  const amounts = (t) => Object.entries(t.totals).map(([u, q]) => `${q} ${u}`).join(' + ');
  return [
    years.length > 1 ? h('div', { class: 'chips' }, ...years.map((y) => h('button', { type: 'button', 'aria-pressed': String(y === year), onclick: () => { year = y; repaint(); } }, String(y)))) : null,
    totals.length
      ? h('section', { class: 'card', id: 'totals' }, h('h3', {}, `Picked in ${year}`), ...totals.map((t) => h('div', { class: 'total' },
          h('span', { class: 'emoji' }, art(t.crop.split(':')[0])),
          h('div', {}, h('p', {}, t.name), gauge(t.times / most)),
          h('strong', {}, amounts(t)))))
      : h('p', { class: 'empty' }, `Nothing picked in ${year} yet.`),
    recent.length ? h('ul', { class: 'todo', id: 'harvests' }, ...recent.map((x) => h('li', {},
      h('span', { class: 'emoji', 'aria-hidden': 'true' }, art(cropOf(x).id)),
      h('button', { type: 'button', class: 'body', onclick: () => harvestForm({ id: x.id }) },
        h('span', { class: 'title' }, `${x.qty} ${x.unit} ${cropOf(x).name.toLowerCase()}`),
        h('span', { class: 'note' }, [m.fmtDay(x.date), x.note].filter(Boolean).join(' · ')))))) : null,
  ];
}

export function renderJournal() {
  const seg = h('div', { class: 'seg', role: 'group', 'aria-label': 'Show' }, ...[['notes', '📓 Notes'], ['harvest', '🧺 Harvest']].map(([v, text]) =>
    h('button', { type: 'button', 'aria-pressed': String(v === tab), onclick: () => { tab = v; repaint(); } }, text)));
  if (tab === 'harvest') return [seg, ...harvestView().filter(Boolean)];
  const notes = [...store.all('journal')].sort((a, b) => b.date.localeCompare(a.date) || (b.made ?? 0) - (a.made ?? 0));
  queueMicrotask(() => showNotes(notes));
  return [seg, notes.length ? null : h('p', { class: 'empty' }, 'No notes yet. Record what you saw: first sprouts, pests, what you would do differently.'), notesBox].filter(Boolean);
}

export const addInJournal = () => (tab === 'harvest' ? harvestForm() : noteForm());

function noteForm() {
  let photo = '';
  openSheet('New note', () => {
    const preview = h('img', { class: 'photo', alt: 'Chosen photo', hidden: true });
    const status = h('p', { class: 'muted', role: 'status' });
    const file = h('input', { type: 'file', accept: 'image/*', name: 'file', onchange: async () => {
      if (!file.files[0]) return;
      status.textContent = 'Preparing photo…';
      try {
        photo = await shrink(file.files[0]);
        preview.src = photo;
        preview.hidden = false;
        status.textContent = '';
      } catch {
        status.textContent = 'That picture could not be read.';
      }
    } });
    const { beds } = data();
    return [h('form', { novalidate: true, onsubmit: async (e) => {
      e.preventDefault();
      const f = e.target.elements;
      const text = f.text.value.trim();
      if (!text && !photo) return toast('Write something or add a photo.');
      let photoId = '';
      if (photo) {
        photoId = uid();
        await store.insert('photos', { id: photoId, data: photo });
      }
      await store.insert('journal', { id: uid(), date: f.date.value || today(), text, bed: f.bed.value, photo: photoId, made: Date.now() });
      closeSheet();
    } },
      field('Note', h('textarea', { name: 'text', rows: '4', placeholder: 'What did you see or do?' })),
      field('Photo', file), status, preview,
      h('div', { class: 'pair' },
        field('Date', input('date', today(), { type: 'date' })),
        field('Bed', select('bed', [['', 'Whole garden'], ...beds.map((b) => [b.id, b.name])], ''))),
      h('button', { type: 'submit', class: 'primary' }, 'Save note'))];
  });
}

function noteSheet(id) {
  openSheet('Note', () => {
    const note = store.get('journal', id);
    if (!note) return null;
    const photo = note.photo ? store.get('photos', note.photo)?.data : null;
    const box = h('textarea', { rows: '6', 'aria-label': 'Note' });
    const session = bindText(store, box, 'journal', id, 'text');
    const unsubscribe = store.subscribe(() => session.refresh());
    onLeave(() => {
      unsubscribe();
      session.close();
    });
    return [
      photo ? h('img', { class: 'photo', src: photo, alt: '' }) : null,
      h('p', { class: 'muted' }, m.fmtDay(note.date, { weekday: true, year: true })),
      box,
      h('button', { type: 'button', class: 'danger', onclick: async () => {
        closeSheet();
        await store.remove('journal', id);
        // Free the picture's space once the chance to undo has passed.
        const free = note.photo ? setTimeout(() => store.update('photos', note.photo, { data: '' }), 8000) : null;
        toast('Note deleted', 'Undo', () => {
          clearTimeout(free);
          store.restore('journal', id);
        });
      } }, 'Delete note'),
    ];
  });
}
