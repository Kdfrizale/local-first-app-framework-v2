// An Enigma you can press: the current's path through plugs, wheels and
// reflector is drawn for every key.
import { h, s, button } from './dom.js';
import { ALPHA } from '../core/letters.js';
import { machine, normalize } from '../core/enigma.js';

const COLUMNS = ['Plugs', 'Right', 'Middle', 'Left', 'Reflector'];
const X = [300, 235, 170, 105, 40]; // the current goes leftwards and comes back
const y = (c) => 22 + c * 11;

export function enigmaMachine(getKey) {
  let enigma;
  let typed = '';
  let lit = '';
  const wires = h('div');
  const windows = h('div', { class: 'windows' });
  const tape = h('div', { class: 'tape' });
  const lamps = h('div', { class: 'lamps', 'aria-live': 'polite' });
  const keys = h('div', { class: 'letters' }, ...[...'QWERTZUIOASDFGHJKPYXCVBNML'].map((l) => button(l, () => press(l))));

  function drawWires(path) {
    // path: key, after plugs, R, M, L, reflector, L, M, R, after plugs
    const [c0, c1, r, m, l, u, l2, m2, r2, c9] = path ?? [];
    const out = path ? [[332, c0], [X[0], c1], [X[1], r], [X[2], m], [X[3], l], [X[4], u]] : [];
    const back = path ? [[X[4], u], [X[3], l2], [X[2], m2], [X[1], r2], [X[0], c9], [332, c9]] : [];
    const line = (points, cls) => s('polyline', { class: cls, points: points.map(([px, c]) => `${px},${y(c)}`).join(' ') });
    wires.replaceChildren(s('svg', { viewBox: '0 0 350 315', class: 'wiring', role: 'img', 'aria-label': path ? `${ALPHA[c0]} comes out as ${ALPHA[c9]}` : 'Wiring, idle' },
      ...X.map((px, i) => s('g', {}, s('rect', { x: px - 16, y: 14, width: 32, height: 288, rx: 6 }), s('text', { class: 'tick', x: px, y: 11, 'text-anchor': 'middle' }, COLUMNS[i]))),
      ...[...ALPHA].map((l, i) => s('text', { class: path && (i === c0 || i === c9) ? 'tick strong' : 'tick', x: 340, y: y(i) + 3, 'text-anchor': 'middle' }, l)),
      path ? line(out, 'go') : null,
      path ? line(back, 'back') : null));
  }

  function show() {
    const key = normalize(getKey());
    windows.replaceChildren(...[...enigma.window()].map((c, i) => h('span', {}, h('em', {}, key.rotors[i]), h('b', {}, c))));
    tape.replaceChildren(h('p', { class: 'cipher small' }, typed || 'Press keys below'), h('p', { class: 'cipher small out' }, lit));
    lamps.replaceChildren(...[...ALPHA].map((l) => h('span', { class: l === lit.at(-1) ? 'on' : '' }, l)));
  }

  function press(letter) {
    const { out, path } = enigma.press(ALPHA.indexOf(letter));
    typed += letter;
    lit += ALPHA[out];
    drawWires(path);
    show();
  }

  function reset() {
    enigma = machine(getKey());
    typed = '';
    lit = '';
    drawWires();
    show();
  }
  reset();
  const node = h('div', { class: 'enigma' }, windows, lamps, wires, tape, keys, h('div', { class: 'row' }, button('Back to the start position', reset)));
  return { node, reset };
}
