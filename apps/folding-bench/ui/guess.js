// The "Guess first" sheet: a crease pattern, three shapes, one of them true.

import { h } from '../lib/ui.js';
import { ROUNDS, choices, shapeOf } from '../engine/guess.js';
import { outlineOf } from '../engine/pattern.js';
import { icon, thumbnail, silhouette } from './icons.js';

export function guessPage({ dialog, watch, best, record, buzz }) {
  let index = 0;
  let streak = 0;
  let turn = null; // { right, list, picked }

  const deal = () => {
    turn = { ...choices(index), picked: null };
    paint();
  };

  // Easiest first; once through them all, in any order.
  let played = 0;
  function advance() {
    played++;
    index = played < ROUNDS.length ? played : (index + 1 + Math.floor(Math.random() * (ROUNDS.length - 1))) % ROUNDS.length;
  }

  function pick(round) {
    if (turn.picked) return;
    turn.picked = round;
    const good = round === turn.right;
    streak = good ? streak + 1 : 0;
    if (good) record(streak);
    buzz(good ? [12, 50, 24] : 30);
    paint();
  }

  function paint() {
    const { right, list, picked } = turn;
    const good = picked === right;
    dialog.replaceChildren(...[
      h('header', {}, h('h2', {}, 'Guess first'), h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Close', onclick: () => dialog.close() }, icon('close'))),
      h('p', { class: 'muted' }, `Fold on these creases. What shape is left?${streak ? `  Streak ${streak}.` : ''}${best() > streak ? `  Best ${best()}.` : ''}`),
      h('div', { class: 'guess-pattern', 'data-round': right.id }, thumbnail(shapeOf(right).creases, outlineOf('square'))),
      h('div', { class: 'guess-choices' }, ...list.map((r) => h('button', {
        type: 'button',
        class: picked && r === right ? 'right' : picked === r ? 'wrong' : '',
        'data-choice': r.id,
        'aria-label': `Shape ${list.indexOf(r) + 1}`,
        onclick: () => pick(r),
      }, silhouette(shapeOf(r).shapes)))),
      picked && h('p', { class: `guess-say ${good ? 'good' : 'bad'}`, role: 'status' }, h('strong', {}, good ? 'Yes. ' : 'Not that one. '), right.why),
      picked && h('div', { class: 'row' },
        h('button', { type: 'button', class: 'primary', id: 'guess-next', onclick: () => { advance(); deal(); } }, 'Next'),
        h('button', { type: 'button', class: 'tonal', id: 'guess-watch', onclick: () => { dialog.close(); watch(right); } }, 'Watch it fold')),
    ].filter(Boolean));
  }

  return {
    show() {
      dialog.showModal();
      if (turn?.picked) advance();
      deal();
    },
  };
}
