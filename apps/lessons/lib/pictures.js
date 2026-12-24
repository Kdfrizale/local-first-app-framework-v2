// The one diagram a lesson may carry, drawn from plain data in its manifest.
// glance.js has already checked the shape.

import { h } from './ui.js';

const node = (label, note) => h('div', { class: 'node' }, label, note ? h('small', {}, note) : null);
const arrow = (mark = '→') => h('span', { class: 'arrow', 'aria-hidden': 'true' }, mark);
const pair = (x) => [h('b', {}, x.label), h('span', {}, x.note)];

const DRAW = {
  flow: (p) => h('div', { class: 'flow' }, ...p.nodes.flatMap((n, i) => (i ? [arrow(), node(n.label, n.note)] : [node(n.label, n.note)]))),
  fan: (p) => h('div', { class: 'fan' }, h('span', { class: 'from' }, p.from), arrow(), h('ul', {}, ...p.to.map((t) => h('li', {}, t)))),
  // Four steps, read clockwise.
  loop: ({ steps: [a, b, c, d] }) => h('div', { class: 'loop' }, node(a), arrow(), node(b), arrow('↑'), h('span', {}), arrow('↓'), node(d), arrow('←'), node(c)),
  stack: (p) => h('div', { class: 'stack-pic' }, ...p.layers.map((x) => h('div', {}, ...pair(x)))),
  grid: (p) => h('div', { class: 'grid-pic' }, ...p.cells.map((x) => h('div', {}, ...pair(x)))),
  bars: (p) => {
    const top = Math.max(...p.rows.map((r) => r.value)) || 1;
    return h('div', { class: 'bars' }, ...p.rows.flatMap((r) => [h('span', {}, r.label), h('span', {}, h('i', { style: `width:${(r.value / top) * 100}%` })), h('b', {}, r.show)]));
  },
  // On a phone each row stacks, so every cell carries its column name.
  table: (p) => h('table', {}, h('thead', {}, h('tr', {}, ...p.head.map((x) => h('th', {}, x)))),
    h('tbody', {}, ...p.rows.map((r) => h('tr', {}, ...r.map((c, i) => h('td', { 'data-label': p.head[i] ?? '' }, c)))))),
  // Move letters, or any short sequence, one tile per step.
  moves: (p) => h('div', { class: 'moves' }, ...p.rows.map((r) => h('div', {}, h('span', {}, r.label), h('p', {}, ...r.moves.split(/\s+/).map((m) => h('code', {}, m)))))),
};

/** Heading and figure, or nothing. */
export const picture = (p) => (p
  ? [h('h3', { class: 'sec' }, 'The picture'), h('figure', { class: 'pic' }, p.title ? h('figcaption', {}, p.title) : null, DRAW[p.type](p), p.note ? h('p', {}, p.note) : null)]
  : []);
