// Shows a first lesson: one step on screen, one thing to tap, then Next.
import { h } from '../../lib/ui.js';
import { chip } from './cards-ui.js';
import { die, dice } from './dice.js';
import { NAMES } from '../kings-cribbage/tiles.js';
import { BASICS } from './basics.js';

// Where each lesson got to, while the app is open.
const at = {};

const tile = (v) => h('span', { class: 'rtile light' }, NAMES[v]);
const face = (item) => {
  if (item.card !== undefined) return [chip(item.card)];
  if (item.die) return [die(item.die)];
  if (item.dice) return [dice(item.dice, { small: true })];
  if (item.tile !== undefined) return [tile(item.tile)];
  if (item.line) return [h('span', { class: 'cards' }, ...item.line.map(tile))];
  if (item.cards) return [h('b', {}, item.text), h('span', { class: 'cards' }, ...item.cards.map((c) => chip(c, { small: true })))];
  return [h('b', {}, item.text)];
};

/** Put the lesson for `game` into `box`. `onDone` runs after the last step, or on skip. */
export function walk(box, game, onDone) {
  const steps = BASICS[game];
  const n = Math.min(at[game] ?? 0, steps.length - 1);
  const step = steps[n];
  let picked = [];
  let misses = 0;
  const say = h('p', { class: 'say', role: 'status' });
  const finish = () => {
    at[game] = 0;
    onDone();
  };
  const next = h('button', { type: 'button', class: 'primary wide', id: 'walk-next', onclick: () => {
    if (n + 1 === steps.length) return finish();
    at[game] = n + 1;
    walk(box, game, onDone);
  } }, n + 1 === steps.length ? 'Start level 1' : 'Next');
  next.hidden = true;

  // Unless a step asks for several, a tap replaces the last pick.
  const words = step.items.some((i) => i.text !== undefined || i.line || i.dice);
  const items = step.items.map((item, i) => h('button', { type: 'button', class: item.card !== undefined || item.tile !== undefined || item.die ? 'pickme' : 'answer-pick', 'data-walk': i, 'aria-pressed': 'false', onclick: () => {
    if (!next.hidden) return;
    picked = !step.multi ? [i] : picked.includes(i) ? picked.filter((x) => x !== i) : [...picked, i];
    for (const [k, b] of items.entries()) b.setAttribute('aria-pressed', String(picked.includes(k)));
    const result = step.check(picked);
    say.textContent = result.state === 'right' ? `✓ ${result.say}` : result.state === 'wrong' ? `✗ ${result.say}` : result.say;
    say.className = `say ${result.state}`;
    if (result.state === 'wrong') misses++;
    next.hidden = result.state !== 'right';
  } }, ...face(item)));

  box.replaceChildren(h('section', { class: 'walk' },
    h('p', { class: 'pips', 'aria-label': `Step ${n + 1} of ${steps.length}` }, ...steps.map((_, i) => h('i', { class: i < n ? 'yes' : i === n ? 'now' : '' })), h('span', {}, `Step ${n + 1} of ${steps.length}`)),
    h('h2', {}, step.title),
    h('p', {}, step.why),
    h('div', { class: 'table' },
      step.show ? h('div', { class: 'given' }, ...Object.entries(step.show).map(([name, cards]) => h('div', {}, h('small', {}, name), h('span', { class: 'cards' }, ...cards.map((c) => chip(c)))))) : null,
      step.board ? h('div', { class: 'given' }, h('div', {}, h('small', {}, 'On the board'), h('span', { class: 'cards' }, ...step.board.map(tile)))) : null,
      h('div', { class: words ? 'choices' : 'guess' }, ...items)),
    say, next,
    h('button', { type: 'button', class: 'quiet', id: 'walk-skip', onclick: finish }, 'I know this: skip')));
}
