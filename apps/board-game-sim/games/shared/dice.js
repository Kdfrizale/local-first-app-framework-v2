// A die drawn with plain boxes, so it looks the same on every phone.
import { h } from '../../lib/ui.js';

// Which of the nine places hold a pip, for faces 1 to 6.
const PIPS = [[], [4], [2, 6], [2, 4, 6], [0, 2, 6, 8], [0, 2, 4, 6, 8], [0, 2, 3, 5, 6, 8]];

/** A die showing `v`, or a blank one waiting to be rolled. */
export function die(v, { small = false } = {}) {
  return h('span', { class: `die${small ? ' small' : ''}${v ? '' : ' blank'}`, 'data-die': v || 0, role: 'img', 'aria-label': v ? `die showing ${v}` : 'die to be rolled' },
    ...Array.from({ length: 9 }, (_, i) => h('i', { class: v && PIPS[v].includes(i) ? 'on' : '' })));
}

export const dice = (values, opts) => h('span', { class: 'dice' }, ...values.map((v) => die(v, opts)));
