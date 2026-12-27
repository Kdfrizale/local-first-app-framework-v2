// Saved experiments, with room for what you saw in your own kitchen.

import { h, card, toast } from './kit.js';
import { bindText, onChange } from '../lib/ui.js';

export function mountNotebook({ root, store, go }) {
  const list = h('div', {});
  root.classList.add('read');
  root.append(list);
  const rows = new Map();

  function row(run) {
    const note = h('textarea', { rows: 3, placeholder: 'What happened when you tried it for real?', 'aria-label': 'Your note' });
    const binding = bindText(store, note, 'runs', run.id, 'note');
    const node = card(run.title,
      h('p', { class: 'muted' }, new Date(run.created).toLocaleDateString()),
      ...String(run.lines ?? '').split('\n').map((line) => h('p', {}, line)),
      note,
      h('div', { class: 'actions' },
        h('button', { type: 'button', onclick: () => go(run.kind, JSON.parse(run.input)) }, 'Open it again'),
        h('button', { type: 'button', class: 'danger', onclick: async () => { await store.remove('runs', run.id); toast('Removed', 'Undo', () => store.restore('runs', run.id)); } }, 'Remove')));
    return { node, binding };
  }

  function render() {
    const runs = [...store.all('runs')].sort((a, b) => (b.created ?? 0) - (a.created ?? 0));
    for (const [id, r] of rows) {
      if (!runs.some((x) => x.id === id)) {
        r.binding.close();
        rows.delete(id);
      }
    }
    for (const run of runs) {
      if (!rows.has(run.id)) rows.set(run.id, row(run));
      else rows.get(run.id).binding.refresh();
    }
    const nodes = runs.map((x) => rows.get(x.id).node);
    if (!nodes.length) list.replaceChildren(h('p', { class: 'empty' }, 'Nothing saved yet. Use “Save to notebook” after an experiment.'));
    else if (nodes.length !== list.children.length || nodes.some((n, i) => list.children[i] !== n)) list.replaceChildren(...nodes);
  }

  const stop = onChange(store, render);
  render();
  return () => {
    stop();
    for (const r of rows.values()) r.binding.close();
    rows.clear();
  };
}
