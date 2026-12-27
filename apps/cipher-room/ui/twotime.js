// Two messages locked with the same pad. Subtracting one from the other removes
// the pad, and a guessed word in one message then spells out the other.
import { h, button, block } from './dom.js';
import { clean, chr, num } from '../core/letters.js';
import { CIPHERS } from '../core/ciphers.js';

export function twoTimeBench({ challenge, state, scorer, onSolved }) {
  const a = clean(challenge.plain);
  const b = clean(challenge.plain2);
  const key = { pad: challenge.pad };
  const c1 = CIPHERS.otp.encrypt(a, key);
  const c2 = CIPHERS.otp.encrypt(b, key);
  const n = Math.min(c1.length, c2.length);
  const diff = Array.from({ length: n }, (_, i) => num(c1[i]) - num(c2[i])); // = plain 1 - plain 2
  state.one ??= Array(n).fill('');
  state.side ??= 0;
  state.at ??= 0;
  state.crib ??= '';
  const root = h('div', { class: 'bench' });
  const view = h('div');
  const input = h('input', { type: 'text', autocapitalize: 'characters', 'aria-label': 'A word you guess is in one of the messages' });
  input.value = state.crib;
  input.addEventListener('input', () => {
    state.crib = input.value;
    draw();
  });
  const range = h('input', { type: 'range', min: 0, max: n - 1, value: state.at, 'aria-label': 'Where the guess sits' });
  range.addEventListener('input', () => {
    state.at = Number(range.value);
    draw();
  });
  const slider = h('div', { class: 'row' }, button('◀', () => slide(-1), { 'aria-label': 'Slide left' }), range, button('▶', () => slide(1), { 'aria-label': 'Slide right' }));
  let last = 0;
  const slide = (d) => {
    state.at = Math.max(0, Math.min(last, state.at + d));
    draw();
  };
  const other = (crib, at, side) => [...crib].map((c, i) => chr(side === 0 ? num(c) - diff[at + i] : num(c) + diff[at + i])).join('');
  let done = false;

  function draw() {
    const crib = clean(state.crib).slice(0, n);
    last = Math.max(0, n - crib.length);
    state.at = Math.min(state.at, last);
    range.max = last;
    range.value = state.at;
    const reveal = crib ? other(crib, state.at, state.side) : '';
    const two = state.one.map((c, i) => (c ? chr(num(c) - diff[i]) : ''));
    const line = (letters, label, active) => h('div', { class: 'padline' },
      h('b', {}, label),
      h('p', {}, ...letters.map((c, i) => h('span', { class: crib && i >= state.at && i < state.at + crib.length ? (active ? 'guess' : 'shown') : '' }, crib && i >= state.at && i < state.at + crib.length ? (active ? crib : reveal)[i - state.at] : c || '·'))));
    const spots = crib.length >= 3
      ? Array.from({ length: last + 1 }, (_, at) => {
        const text = other(crib, at, state.side);
        return { at, text, score: text.length > 3 ? scorer.mean(text) : [...text].reduce((s, c) => s + 'ETAOINSHRDLU'.includes(c), 0) / text.length };
      }).sort((x, y) => y.score - x.score).slice(0, 6)
      : [];
    view.replaceChildren(
      h('div', { class: 'row wrap' }, h('span', {}, 'The guess is in'), button('message 1', () => { state.side = 0; draw(); }, { class: state.side === 0 ? 'on' : '' }), button('message 2', () => { state.side = 1; draw(); }, { class: state.side === 1 ? 'on' : '' })),
      line(state.one, 'Message 1', state.side === 0),
      line(two, 'Message 2', state.side === 1),
      h('div', { class: 'row wrap' },
        button('Pin it here', () => {
          const first = state.side === 0 ? crib : reveal;
          [...first].forEach((c, i) => (state.one[state.at + i] = c));
          draw();
        }, { class: 'primary' }),
        button('Erase here', () => {
          for (let i = 0; i < crib.length; i++) state.one[state.at + i] = '';
          draw();
        }),
        button('Start over', () => {
          state.one.fill('');
          draw();
        }, { class: 'quiet' })),
      spots.length ? h('p', { class: 'muted' }, 'Places where the other message reads most like English:') : '',
      spots.length ? h('div', { class: 'chips' }, ...spots.map((s) => button(`${s.at + 1}: ${s.text}`, () => { state.at = s.at; draw(); }))) : '',
    );
    const right = state.one.filter((c, i) => c === a[i]).length;
    if (!done && right / n >= 0.85) {
      done = true;
      onSolved?.(state);
    }
  }

  root.append(
    h('h3', {}, 'Message 1'), block(c1, { class: 'small' }),
    h('h3', {}, 'Message 2'), block(c2, { class: 'small' }),
    h('p', { class: 'muted' }, '1. Type a word you expect. 2. Slide it until the other line turns into English. 3. Pin it, then grow the words from both ends.'),
    input,
    slider,
    view,
  );
  draw();
  return root;
}
