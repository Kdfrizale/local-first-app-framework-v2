// Things you can do, shared by the screens. Each is one small write, with undo
// where a slip would cost something.

import { store, today, uid, openSheet, closeSheet, field, input, select, checkbox, data, units } from './common.js';
import { h, toast } from './lib/ui.js';
import * as m from './model.js';
import { cropOf } from './crops.js';

export async function water(bedId, mm, { skip = false } = {}) {
  const day = today();
  const id = m.wateringId(bedId, day);
  const before = store.get('waterings', id);
  if (store.has('waterings', id) && !before) await store.restore('waterings', id);
  // Skipping after a watering keeps what was already given.
  const total = skip ? before?.mm ?? 0 : Math.round(((before?.mm ?? 0) + mm) * 10) / 10;
  await store.insert('waterings', { id, bed: bedId, date: day, mm: total, skip });
  navigator.vibrate?.(20);
  toast(skip ? 'Skipped for today' : 'Watering logged', 'Undo', () =>
    before ? store.update('waterings', id, { mm: before.mm, skip: before.skip }) : store.remove('waterings', id));
}

export async function markPlanting(p, change, text) {
  const before = Object.fromEntries(Object.keys(change).map((k) => [k, p[k] ?? null]));
  await store.update('plantings', p.id, change);
  navigator.vibrate?.(20);
  toast(text, 'Undo', () => store.update('plantings', p.id, before));
}

/** Another round of a crop, sown today beside the last one. */
export async function sowRound(lastId) {
  const last = store.get('plantings', lastId);
  if (!last) return;
  const id = uid();
  await store.insert('plantings', { id, crop: last.crop, name: last.name ?? '', variety: last.variety ?? '', bed: last.bed ?? '', method: 'sow', plan: today(), planted: today(), made: Date.now() });
  navigator.vibrate?.(20);
  toast(`Sown. ${cropOf(last).name} is in the ground.`, 'Undo', () => store.remove('plantings', id));
}

export async function stopRounds(lastId) {
  await store.update('plantings', lastId, { noAgain: true });
  toast('No more reminders for that one', 'Undo', () => store.update('plantings', lastId, { noAgain: false }));
}

export async function finishTask(task) {
  const before = { done: task.done ?? null, next: task.next };
  await store.update('tasks', task.id, task.every ? { next: m.addDays(today(), task.every) } : { done: today() });
  navigator.vibrate?.(20);
  toast(task.every ? `Done. Next ${m.relDay(m.addDays(today(), task.every), today())}.` : 'Done', 'Undo', () => store.update('tasks', task.id, before));
}

export async function removeWithUndo(collection, id, text) {
  await store.remove(collection, id);
  toast(text, 'Undo', () => store.restore(collection, id));
}

export function taskForm(taskId) {
  const task = taskId ? store.get('tasks', taskId) : null;
  openSheet(task ? 'Reminder' : 'New reminder', () => {
    const beds = data().beds;
    return [
      h('form', { novalidate: true, onsubmit: async (e) => {
        e.preventDefault();
        const f = e.target.elements;
        const title = f.title.value.trim();
        if (!title || !m.isDay(f.next.value)) return toast('Give it a name and a date.');
        await store.insert('tasks', { id: taskId ?? uid(), title, next: f.next.value, every: Math.max(0, Math.round(Number(f.every.value)) || 0), bed: f.bed.value, done: null });
        closeSheet();
      } },
        field('What', input('title', task?.title, { placeholder: 'Fertilise, check for pests, turn compost' })),
        h('div', { class: 'pair' },
          field('First on', input('next', task?.next ?? today(), { type: 'date' })),
          field('Repeat every (days)', input('every', task?.every || '', { type: 'number', min: '0', inputmode: 'numeric', placeholder: 'once' }))),
        field('Bed', select('bed', [['', 'Whole garden'], ...beds.map((b) => [b.id, b.name])], task?.bed ?? '')),
        h('button', { type: 'submit', class: 'primary' }, 'Save')),
      task ? h('button', { type: 'button', class: 'danger', onclick: () => { closeSheet(); removeWithUndo('tasks', taskId, 'Reminder deleted'); } }, 'Delete reminder') : null,
    ];
  });
}

export function harvestForm({ planting, crop, id } = {}) {
  const old = id ? store.get('harvests', id) : null;
  openSheet(old ? 'Harvest' : 'Log a harvest', () => {
    const { plantings } = data();
    const usable = plantings.filter((p) => p.planted).sort((a, b) => cropOf(a).name.localeCompare(cropOf(b).name));
    const chosen = old?.planting ?? planting ?? usable.find((p) => p.crop === crop)?.id ?? usable[0]?.id;
    if (!old && !usable.length) return h('p', { class: 'muted' }, 'Mark something as planted first, then log what you pick from it.');
    const options = usable.map((p) => [p.id, `${cropOf(p).name}${p.variety ? ` · ${p.variety}` : ''}${p.ended ? ' (finished)' : ''}`]);
    if (old && !usable.some((p) => p.id === old.planting)) options.unshift([old.planting ?? '', cropOf(old).name]);
    const unit = old?.unit ?? localStorage.getItem('lf-garden-unit') ?? (units() === 'metric' ? 'g' : 'lb');
    return [
      h('form', { novalidate: true, onsubmit: async (e) => {
        e.preventDefault();
        const f = e.target.elements;
        const qty = Number(f.qty.value);
        if (!(qty > 0)) return toast('How much did you pick?');
        const p = store.get('plantings', f.planting.value);
        const what = p ? { planting: p.id, crop: p.crop, name: p.name ?? '', bed: p.bed ?? '' } : {};
        localStorage.setItem('lf-garden-unit', f.unit.value);
        await store.insert('harvests', { id: id ?? uid(), ...what, date: f.date.value || today(), qty, unit: f.unit.value, note: f.note.value.trim() });
        closeSheet();
        if (p && !old && f.last?.checked) await markPlanting(p, { ended: today(), outcome: 'done' }, 'Finished for the season');
      } },
        field('From', select('planting', options, chosen)),
        h('div', { class: 'pair' },
          field('How much', input('qty', old?.qty, { type: 'number', step: 'any', min: '0', inputmode: 'decimal' })),
          field('Unit', select('unit', m.HARVEST_UNITS.map((u) => [u, u]), unit))),
        field('Date', input('date', old?.date ?? today(), { type: 'date' })),
        field('Note', input('note', old?.note, { placeholder: 'Optional: taste, size, pests' })),
        old ? null : checkbox('last', 'That was the last of it', false),
        h('button', { type: 'submit', class: 'primary' }, 'Save')),
      old ? h('button', { type: 'button', class: 'danger', onclick: () => { closeSheet(); removeWithUndo('harvests', id, 'Harvest deleted'); } }, 'Delete') : null,
    ];
  });
}
