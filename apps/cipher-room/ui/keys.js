// One key editor for every cipher, shared by the cipher rooms, the workshop and
// the bench. `onChange` gets the new key whenever something is altered.
import { h, button, field, choose, textBox } from './dom.js';
import { ALPHA, clean, mod, mirrorRead } from '../core/letters.js';
import { CIPHERS, AFFINE_A, ADFGX, keyedAlphabet, squareOf, columnOrder, hillOk, homophoneTable } from '../core/ciphers.js';
import { plugboard } from '../core/enigma.js';
import { wheel } from './wheel.js';

export function squareGrid(word, labels = false, lit = {}) {
  const sq = squareOf(word);
  const cell = (ch, i) => h('span', { class: `cell ${lit[i] ?? ''}` }, ch);
  const grid = h('div', { class: labels ? 'square labelled' : 'square', role: 'img', 'aria-label': `Square ${sq}` });
  if (labels) grid.append(h('span', { class: 'head' }), ...[...ADFGX].map((c) => h('span', { class: 'head' }, c)));
  [...sq].forEach((ch, i) => {
    if (labels && i % 5 === 0) grid.append(h('span', { class: 'head' }, ADFGX[i / 5]));
    grid.append(cell(ch, i));
  });
  return grid;
}

export function keyEditor(type, initial, onChange, options = {}) {
  let key = structuredClone(initial);
  const root = h('div', { class: 'keys' });
  const change = (next, redraw = false) => {
    key = next;
    if (redraw) draw();
    onChange(structuredClone(key));
  };
  const stepper = (value, lo, hi, label, set, show = String) => {
    const out = h('output', {}, show(value));
    const range = h('input', { type: 'range', min: lo, max: hi, value, 'aria-label': label });
    const move = (v) => {
      const n = v > hi ? lo : v < lo ? hi : v;
      range.value = n;
      out.textContent = show(n);
      set(n);
    };
    range.addEventListener('input', () => move(Number(range.value)));
    return h('div', { class: 'stepper' }, h('span', {}, label), button('−', () => move(Number(range.value) - 1), { 'aria-label': `${label} down` }), range, button('+', () => move(Number(range.value) + 1), { 'aria-label': `${label} up` }), out);
  };

  const draws = {
    mirror: () => {
      const means = mirrorRead(ALPHA, key);
      const row = (label, letters) => h('tr', {}, h('th', {}, label), ...[...letters].map((c) => h('td', {}, c)));
      return [
        h('table', { class: 'mirror', 'aria-label': `Sent A means ${means[0]}, sent B means ${means[1]}` }, h('tbody', {}, row('Sent', ALPHA), row('Means', means))),
        h('p', { class: 'sum' }, `A means ${means[0]}, B means ${means[1]}`),
        h('div', { class: 'row wrap' },
          button('◀ Slide', () => change({ ...key, at: mod(key.at - 1) }, true), { 'aria-label': 'Slide the strip left' }),
          button('Slide ▶', () => change({ ...key, at: mod(key.at + 1) }, true), { 'aria-label': 'Slide the strip right' }),
          button(key.flip ? 'Turn it back' : 'Turn the strip over', () => change({ ...key, flip: !key.flip }, true))),
      ];
    },
    caesar: () => [wheel(key.shift, (shift) => change({ shift }), options)],
    affine: () => [
      field('Multiply by', choose(AFFINE_A, key.a, (a) => change({ ...key, a: Number(a) }, true))),
      stepper(key.b, 0, 25, 'Then add', (b) => change({ ...key, b })),
      h('div', { class: 'row' }, options.puzzle ? '' : button('Atbash', () => change({ a: 25, b: 25 }, true)), h('span', { class: 'muted' }, 'Only these 12 multipliers can be undone.')),
    ],
    substitution: () => {
      const rows = h('p', { class: 'alphabets' });
      const show = () => (rows.textContent = `Plain   ${ALPHA}\nCipher  ${key.alphabet}`);
      show();
      return [
        field('Key word', textBox('', (w) => { change({ alphabet: keyedAlphabet(w) }); show(); }, { placeholder: 'type a word' })),
        rows,
        button('Shuffle the whole alphabet', () => { change(CIPHERS.substitution.random(Math.random)); show(); }),
      ];
    },
    vigenere: () => [
      field('Key word', textBox(key.key, (w) => change({ ...key, key: clean(w) }))),
      field('Table word (optional)', textBox(key.alphabet ?? '', (w) => change(clean(w) ? { ...key, alphabet: clean(w) } : { key: key.key }), { placeholder: 'plain A to Z' })),
    ],
    autokey: () => [field('Starter word', textBox(key.key, (w) => change({ key: clean(w) })))],
    playfair: () => {
      const holder = h('div');
      const show = () => holder.replaceChildren(squareGrid(key.key));
      show();
      return [field('Key word', textBox(key.key.length === 25 ? '' : key.key, (w) => { change({ key: clean(w) }); show(); }, { placeholder: key.key })), holder];
    },
    polybius: () => {
      const holder = h('div');
      const show = () => holder.replaceChildren(squareGrid(key.key, true));
      show();
      return [field('Square word', textBox(key.key.length === 25 ? '' : key.key, (w) => { change({ key: clean(w) }); show(); }, { placeholder: key.key })), holder];
    },
    rail: () => [stepper(key.rails, 2, 12, 'Rails', (rails) => change({ rails }))],
    columnar: () => {
      const order = columnOrder(key);
      let picked = null;
      const chips = h('div', { class: 'chips', role: 'group', 'aria-label': 'Columns in the order they were sent' });
      order.forEach((col) => chips.append(button(String(col + 1), (e) => {
        const at = [...chips.children].indexOf(e.currentTarget);
        if (picked === null) {
          picked = at;
          e.currentTarget.classList.add('on');
          return;
        }
        const next = [...order];
        [next[picked], next[at]] = [next[at], next[picked]];
        change({ order: next }, true);
      })));
      const resize = (d) => {
        const n = Math.max(2, Math.min(12, order.length + d));
        change({ order: Array.from({ length: n }, (_, i) => i) }, true);
      };
      return [
        field('Key word', textBox(key.word ?? '', (w) => { if (clean(w).length > 1) change({ word: clean(w) }); }, { placeholder: 'or set the order below', onchange: () => draw() })),
        h('div', { class: 'row' }, h('span', { class: 'muted' }, `${order.length} columns`), button('Fewer', () => resize(-1)), button('More', () => resize(1))),
        h('p', { class: 'muted' }, 'Columns in the order they were sent. Tap two to swap them.'),
        chips,
      ];
    },
    homophonic: () => {
      const holder = h('div', { class: 'numbers' });
      const show = () => holder.replaceChildren(...homophoneTable(key.key).map((list, i) => h('span', {}, h('b', {}, ALPHA[i]), ` ${list.join(' ')}`)));
      show();
      return [field('Table word', textBox(key.key ?? '', (w) => { change({ key: clean(w) }); show(); })), holder];
    },
    hill: () => {
      const warn = h('p', { class: 'muted', role: 'status' });
      const boxes = key.m.map((v, i) => {
        const box = h('input', { type: 'number', min: 0, max: 25, value: v, 'aria-label': `Matrix entry ${i + 1}` });
        box.addEventListener('input', () => {
          const m = [...key.m];
          m[i] = mod(Math.floor(Number(box.value) || 0));
          key = { m };
          warn.textContent = hillOk(m) ? '' : 'This matrix cannot be undone: change a number.';
          if (hillOk(m)) onChange(structuredClone(key));
        });
        return box;
      });
      return [h('div', { class: 'matrix' }, ...boxes), warn];
    },
    otp: () => {
      const pad = h('textarea', { rows: 3, spellcheck: 'false', 'aria-label': 'The pad', oninput: () => change({ pad: clean(pad.value) }) });
      pad.value = key.pad;
      return [field('Pad', pad), button('New random pad', () => {
        const bytes = crypto.getRandomValues(new Uint8Array(400));
        // Throwing away 234 to 255 keeps every letter equally likely.
        key = { pad: [...bytes].filter((b) => b < 234).slice(0, 200).map((b) => ALPHA[b % 26]).join('') };
        change(key, true);
      })];
    },
    enigma: () => {
      const letters = [...ALPHA];
      const rings = letters.map((l, i) => [i + 1, `${String(i + 1).padStart(2, '0')} ${l}`]);
      const set = (patch) => change({ ...key, ...patch });
      const slot = (list, i, value) => list.map((v, j) => (j === i ? value : v));
      const bad = h('p', { class: 'error', role: 'status' });
      return [
        h('div', { class: 'trio' }, ...[0, 1, 2].map((i) => field(['Left wheel', 'Middle', 'Right'][i], choose(['I', 'II', 'III', 'IV', 'V'], key.rotors[i], (v) => set({ rotors: slot(key.rotors, i, v) }))))),
        h('div', { class: 'trio' }, ...[0, 1, 2].map((i) => field(`Ring ${i + 1}`, choose(rings, key.rings[i], (v) => set({ rings: slot(key.rings, i, Number(v)) }))))),
        h('div', { class: 'trio' }, ...[0, 1, 2].map((i) => field(`Start ${i + 1}`, choose(letters, key.start[i], (v) => set({ start: key.start.slice(0, i) + v + key.start.slice(i + 1) }))))),
        field('Reflector', choose(['B', 'C'], key.reflector, (v) => set({ reflector: v }))),
        field('Plugs, in pairs', textBox(key.plugs, (v) => {
          try {
            plugboard(v);
            bad.textContent = '';
            set({ plugs: v.toUpperCase() });
          } catch (e) {
            bad.textContent = e.message;
          }
        }, { placeholder: 'AV BS CG' })),
        bad,
      ];
    },
    pairs: () => [h('p', { class: 'muted' }, 'Each pair of A, D, F, G, X becomes one stand-in letter. Keep this layer, then solve the stand-ins with Alphabet.')],
  };
  function draw() {
    root.replaceChildren(...draws[type]());
  }
  draw();
  return root;
}

