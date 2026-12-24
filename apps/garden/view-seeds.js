// The seed box: which packets you have, how old they are, and which of them can
// go in the ground now.

import { data, today, frost, uid, openSheet, closeSheet, redrawSheet, field, input, select, store } from './common.js';
import { h, toast } from './lib/ui.js';
import * as m from './model.js';
import { CROPS, cropOf } from './crops.js';
import { art } from './art.js';
import { removeWithUndo } from './actions.js';
import { cropPicker, plantingForm } from './view-beds.js';

const nameOf = (seed) => `${cropOf(seed).name}${seed.variety ? ` · ${seed.variety}` : ''}`;
const byName = (a, b) => nameOf(a).localeCompare(nameOf(b)) || (a.year ?? 0) - (b.year ?? 0);

function packetRow(seed, action) {
  const state = m.seedState(seed, today());
  return h('li', { 'data-id': seed.id },
    h('span', { class: 'emoji' }, art(cropOf(seed).id)),
    h('button', { type: 'button', class: 'body', onclick: () => seedForm({ id: seed.id }) },
      h('span', { class: 'title' }, nameOf(seed)),
      h('span', { class: 'note' }, [seed.year, seed.amount].filter(Boolean).join(' · ')),
      h('span', { class: `tag ${state.tone}` }, state.text)),
    action ?? null);
}

export function renderSeeds() {
  const seeds = [...data().seeds].sort(byName);
  if (!seeds.length) {
    return [h('p', { class: 'empty' }, 'No seed packets yet. Add the ones you have, and this shows which to sow now and which are getting old.')];
  }
  const open = new Set(m.plantable(CROPS, frost(), today(), 0).map((x) => x.crop.id));
  const ready = seeds.filter((s) => open.has(cropOf(s).id));
  return [
    ready.length ? h('div', { class: 'section' }, h('h2', {}, 'Ready to sow now')) : null,
    ready.length ? h('ul', { class: 'todo', id: 'ready-seeds' }, ...ready.map((s) => packetRow(s,
      h('button', { type: 'button', class: 'act', 'aria-label': `Sow ${nameOf(s)}`, onclick: () => plantingForm({ crop: cropOf(s).id, name: s.name, seed: s.id }) }, 'Sow')))) : null,
    h('div', { class: 'section' }, h('h2', {}, `In the box (${seeds.length})`)),
    h('ul', { class: 'todo', id: 'seeds' }, ...seeds.map((s) => packetRow(s))),
    h('details', {}, h('summary', {}, 'Testing old seed'),
      h('p', { class: 'small' }, 'Fold 10 seeds into a damp paper towel, keep it in a bag somewhere warm, and count what sprouts after a week or two. Under 6 of 10, sow thickly or buy fresh.')),
  ].filter(Boolean);
}

export function seedForm({ id, crop: preset } = {}) {
  const old = id ? store.get('seeds', id) : null;
  let cropId = old?.crop ?? preset;
  let name = old?.name ?? '';
  openSheet(() => (cropId ? (old ? 'Seed packet' : `${cropOf({ crop: cropId, name }).name} seed`) : 'Which seed?'), () => {
    if (!cropId) return cropPicker((picked, typed) => { cropId = picked; name = typed ?? ''; redrawSheet(true); });
    const year = Number(today().slice(0, 4));
    const years = Array.from({ length: 8 }, (_, i) => year + 1 - i);
    if (old?.year && !years.includes(old.year)) years.push(old.year);
    const life = cropOf({ crop: cropId }).seed;
    return [
      h('form', { novalidate: true, onsubmit: async (e) => {
        e.preventDefault();
        const f = e.target.elements;
        await store.insert('seeds', {
          id: id ?? uid(), crop: cropId, name: cropId === 'custom' ? f.customName.value.trim() || 'My seed' : '',
          variety: f.variety.value.trim(), year: Number(f.year.value) || null, amount: f.amount.value.trim(), note: f.note.value.trim(),
        });
        closeSheet();
        if (!old) toast('In the seed box');
      } },
        cropId === 'custom' ? field('Name', input('customName', name)) : null,
        field('Variety', input('variety', old?.variety, { placeholder: 'Optional' })),
        h('div', { class: 'pair' },
          field('Packed for', select('year', [...years.map((y) => [String(y), String(y)]), ['', 'Unknown']], String(old ? old.year ?? '' : year))),
          field('How much', input('amount', old?.amount, { placeholder: 'half a packet' }))),
        field('Note', input('note', old?.note, { placeholder: 'Where from, how it did' })),
        h('p', { class: 'muted small' }, life ? `Stored cool and dry, this seed usually keeps about ${life} year${life === 1 ? '' : 's'}.` : 'No shelf life on file for this one. Keep it cool and dry.'),
        h('button', { type: 'submit', class: 'primary' }, old ? 'Save' : 'Add to the box')),
      old ? h('button', { type: 'button', class: 'danger', onclick: () => { closeSheet(); removeWithUndo('seeds', id, 'Packet removed'); } }, 'Remove packet') : null,
    ];
  });
}
