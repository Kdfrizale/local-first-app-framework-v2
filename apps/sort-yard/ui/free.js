// The free yard: your own rules, any row, and every crane's cost on it.
import { SORTS, runSort } from '../core/sorts.js';
import { fewestPossible, someOrder } from '../core/knowledge.js';
import { mountJob } from './job.js';
import { h, num } from './parts.js';

export const rules = { n: 7, scale: 'fixed', neighbours: false };
let seed = 41;

export function mountFree(root, { clock } = {}) {
  const host = h('div', {});
  const seg = (label, options, value, set) => h('div', { class: 'seg', role: 'group', 'aria-label': label },
    ...options.map(([v, name]) => h('button', { type: 'button', 'aria-pressed': String(v === value), onclick: () => { set(v); mountFree(root, { clock }); } }, name)));
  const size = h('input', { type: 'range', min: 3, max: 10, step: 1, value: rules.n, 'aria-label': 'Containers', onchange: () => { rules.n = Number(size.value); mountFree(root, { clock }); } });
  root.replaceChildren(h('div', { class: 'free' },
    h('div', { class: 'dials' },
      h('label', { class: 'slider' }, h('span', {}, 'Containers ', h('b', {}, String(rules.n))), size),
      seg('Scale', [['fixed', 'Hidden'], ['unlucky', 'Unlucky'], ['visible', 'Painted']], rules.scale, (v) => (rules.scale = v)),
      seg('Crane', [[false, 'Any two'], [true, 'Neighbours']], rules.neighbours, (v) => (rules.neighbours = v)),
      h('button', { type: 'button', class: 'tonal', onclick: () => { seed++; mountFree(root, { clock }); } }, 'New row')),
    host));

  const job = {
    id: 'free', mode: 'yard', n: rules.n, visible: rules.scale === 'visible', scale: rules.scale === 'visible' ? 'fixed' : rules.scale,
    neighbours: rules.neighbours, minWrong: 1, brief: 'Sort it any way you like, then see what each crane would have done.', goal: '', hints: [], stars: () => 0,
  };
  mountJob(host, job, {
    seed, clock,
    custom: (st, after) => {
      const order = st.weights ? null : someOrder(st.scale.below);
      const start = st.start.map((id) => (st.weights ? st.weights[id] : order.indexOf(id) + 1));
      const rows = Object.entries(SORTS).map(([id, sort]) => {
        const y = runSort(id, start);
        return { name: sort.name, weighings: y.compares, reads: y.reads, moves: y.writes };
      }).sort((a, b) => a.weighings + a.reads + a.moves - b.weighings - b.reads - b.moves);
      after.replaceChildren(h('section', { class: 'reveal' },
        h('h2', {}, 'You and the cranes'),
        h('p', {}, st.visible ? `You made ${st.swaps} swaps (${st.moves} moves).` : `You: ${st.scale.count} weighings, ${st.moves} moves. No method can always do ${st.n} in fewer than ${fewestPossible(st.n)} weighings.`),
        h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, 'Crane, on your starting row'), h('th', {}, 'Weighings'), h('th', {}, 'Moves'))),
          h('tbody', {}, ...rows.map((r) => h('tr', {}, h('td', {}, r.name), h('td', {}, r.reads ? `${num(r.reads)} label reads` : num(r.weighings)), h('td', {}, num(r.moves)))))),
        order ? h('p', { class: 'muted small' }, 'The unlucky scale chose the weights as you went, so the cranes are run on the row it ended up with.') : null));
    },
  });
}
