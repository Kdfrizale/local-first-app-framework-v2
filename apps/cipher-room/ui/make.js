// "Make it": a picture of each machine at work. Tap a letter of your message to
// follow it through.
import { h, s, button, block, field } from './dom.js';
import { ALPHA, clean, num, chr, mod } from '../core/letters.js';
import { CIPHERS, keyedAlphabet, squareOf, columnOrder, playfairPairs, playfairPair, railRows, homophoneTable, ADFGX } from '../core/ciphers.js';
import { keyEditor, squareGrid } from './keys.js';
import { enigmaMachine } from './enigma-view.js';

const strip = (top, bottom, at, labels) => h('div', { class: 'strips' },
  h('div', { class: 'scroll' }, h('table', {},
    h('tbody', {},
      h('tr', {}, h('th', {}, labels[0]), ...[...top].map((c, i) => h('td', { class: i === at ? 'on' : '' }, c))),
      h('tr', {}, h('th', {}, labels[1]), ...[...bottom].map((c, i) => h('td', { class: i === at ? 'on out' : '' }, c)))))));

const VIEWS = {
  caesar: ({ key, p }) => [
    h('p', { class: 'sum' }, `${p} moves ${key.shift} along and is sent as ${chr(num(p) + key.shift)}`),
    strip(ALPHA, CIPHERS.caesar.encrypt(ALPHA, key), num(p), ['Plain', 'Sent']),
  ],
  affine: ({ key, p }) => {
    const x = num(p);
    return [
      h('p', { class: 'sum' }, `${p} is ${x}.  (${key.a} × ${x} + ${key.b}) mod 26 = ${mod(key.a * x + key.b)}  which is ${chr(key.a * x + key.b)}`),
      strip(ALPHA, CIPHERS.affine.encrypt(ALPHA, key), x, ['Plain', 'Sent']),
    ];
  },
  substitution: ({ key, p }) => [strip(ALPHA, key.alphabet, num(p), ['Plain', 'Sent'])],
  vigenere: ({ key, text, at }) => {
    const table = key.alphabet ? keyedAlphabet(key.alphabet) : ALPHA;
    const word = clean(key.key) || 'A';
    const k = word[at % word.length];
    const row = table.indexOf(k);
    const col = table.indexOf(text[at]);
    return [
      strip([...text].map((_, i) => word[i % word.length]).join(''), text, at, ['Key', 'Plain']),
      h('p', { class: 'sum' }, `Row ${k}, column ${text[at]}: ${table[(row + col) % 26]}`),
      h('div', { class: 'tabula', role: 'img', 'aria-label': 'The square of 26 alphabets' }, h('table', {}, h('tbody', {}, ...[...table].map((_, r) =>
        h('tr', { class: r === row ? 'row-on' : '' }, ...[...table].map((__, c) => h('td', { class: r === row && c === col ? 'hit' : c === col ? 'col-on' : '' }, table[(r + c) % 26]))))))),
    ];
  },
  autokey: ({ key, text, at }) => {
    const word = clean(key.key) || 'A';
    const stream = (word + text).slice(0, text.length);
    return [
      h('p', { class: 'muted' }, `The key is ${word}, and then the message itself, so it never repeats.`),
      strip(stream, text, at, ['Key', 'Plain']),
      h('p', { class: 'sum' }, `${text[at]} shifted by ${stream[at]} gives ${chr(num(text[at]) + num(stream[at]))}`),
    ];
  },
  playfair: ({ key, text, at }) => {
    const square = squareOf(key.key);
    const pairs = playfairPairs(text);
    const which = Math.min(pairs.length - 1, at >> 1);
    const [a, b] = pairs[which];
    const { rule, out } = playfairPair(square, a, b, 1);
    const lit = { [square.indexOf(a)]: 'from', [square.indexOf(b)]: 'from', [square.indexOf(out[0])]: 'to', [square.indexOf(out[1])]: 'to' };
    const RULES = { row: 'Same row: each takes the letter to its right.', column: 'Same column: each takes the letter below.', rectangle: 'A rectangle: each takes the corner in its own row.' };
    return [
      h('div', { class: 'pairs' }, ...pairs.map((pr, i) => h('span', { class: i === which ? 'on' : '' }, pr))),
      squareGrid(key.key, false, lit),
      h('p', { class: 'sum' }, `${a}${b} → ${out}`),
      h('p', { class: 'muted' }, RULES[rule]),
    ];
  },
  polybius: ({ key, p }) => {
    const sq = squareOf(key.key);
    const i = sq.indexOf(p === 'J' ? 'I' : p);
    return [squareGrid(key.key, true, { [i]: 'to' }), h('p', { class: 'sum' }, `${p} → row ${ADFGX[(i / 5) | 0]}, column ${ADFGX[i % 5]} → ${ADFGX[(i / 5) | 0]}${ADFGX[i % 5]}`)];
  },
  rail: ({ key, text, at }) => {
    const shown = text.slice(0, 26);
    const rows = railRows(shown.length, key.rails);
    const gap = 13;
    return [s('svg', { viewBox: `0 0 340 ${key.rails * 24 + 10}`, class: 'rails', role: 'img', 'aria-label': `Zigzag over ${key.rails} rails` },
      ...Array.from({ length: key.rails }, (_, r) => s('line', { x1: 0, x2: 340, y1: r * 24 + 18, y2: r * 24 + 18 })),
      s('polyline', { points: rows.map((r, i) => `${i * gap + 8},${r * 24 + 18}`).join(' ') }),
      ...[...shown].map((c, i) => s('g', {}, s('circle', { cx: i * gap + 8, cy: rows[i] * 24 + 18, r: 7, class: i === at ? 'on' : '' }), s('text', { x: i * gap + 8, y: rows[i] * 24 + 22, 'text-anchor': 'middle' }, c)))),
    h('p', { class: 'muted' }, 'Write along the zigzag, read along the rails.')];
  },
  columnar: ({ key, text, at }) => {
    const order = columnOrder(key);
    const w = order.length;
    const shown = text.slice(0, w * 9);
    const letters = key.word ? [...clean(key.word)] : [];
    return [h('div', { class: 'grid-scroll' }, h('table', { class: 'grid' },
      h('thead', {},
        letters.length ? h('tr', {}, ...letters.map((l) => h('th', {}, l))) : '',
        h('tr', {}, ...Array.from({ length: w }, (_, c) => h('th', { class: 'ord' }, String(order.indexOf(c) + 1))))),
      h('tbody', {}, ...Array.from({ length: Math.ceil(shown.length / w) }, (_, r) => h('tr', {}, ...Array.from({ length: w }, (_, c) => h('td', { class: r * w + c === at ? 'on' : '' }, shown[r * w + c] ?? ''))))))),
    h('p', { class: 'muted' }, 'Write across, then send the columns in the numbered order.')];
  },
  homophonic: ({ key, p }) => {
    const table = homophoneTable(key.key);
    return [
      h('p', { class: 'sum' }, `${p} can be sent as ${table[num(p)].join(', ')}`),
      h('div', { class: 'numbers' }, ...table.map((list, i) => h('span', { class: i === num(p) ? 'on' : '' }, h('b', {}, ALPHA[i]), ` ${list.join(' ')}`))),
    ];
  },
  hill: ({ key, text, at }) => {
    const i = at - (at % 2);
    const a = num(text[i]);
    const b = num(text[i + 1] ?? 'X');
    const [m0, m1, m2, m3] = key.m;
    return [
      h('p', { class: 'sum' }, `${text[i]}${text[i + 1] ?? 'X'} is (${a}, ${b})`),
      h('p', { class: 'sum' }, `${m0}×${a} + ${m1}×${b} = ${mod(m0 * a + m1 * b)} → ${chr(m0 * a + m1 * b)}`),
      h('p', { class: 'sum' }, `${m2}×${a} + ${m3}×${b} = ${mod(m2 * a + m3 * b)} → ${chr(m2 * a + m3 * b)}`),
      h('p', { class: 'muted' }, 'Change one letter of the pair and both sent letters change.'),
    ];
  },
  otp: ({ key, text, at, view }) => {
    const sent = CIPHERS.otp.encrypt(text, key);
    const pad = clean(key.pad);
    // Any message of the same length: the pad that "explains" it always exists.
    const other = (clean(view.decoy ?? 'RETREATATONCEANDBURNTHEMAPS') + 'X'.repeat(text.length)).slice(0, text.length);
    const fake = [...sent].map((c, i) => chr(num(c) - num(other[i]))).join('');
    return [
      strip(pad.slice(0, text.length), text, at, ['Pad', 'Plain']),
      h('h3', {}, 'Why it cannot be broken'),
      h('p', { class: 'muted' }, 'Pick any other message of the same length. There is a pad that turns the same cipher text into it, so the cipher text alone cannot say which was meant.'),
      field('A message you would like it to say', (() => {
        const box = h('input', { type: 'text', autocapitalize: 'characters' });
        box.value = view.decoy ?? 'RETREAT AT ONCE AND BURN THE MAPS';
        box.addEventListener('change', () => {
          view.decoy = box.value;
          view.refresh();
        });
        return box;
      })()),
      h('p', { class: 'muted' }, 'Same cipher text, this pad:'),
      block(fake, { class: 'small' }),
      h('p', { class: 'muted' }, 'reads:'),
      block(other, { class: 'small' }),
    ];
  },
};

/** Message box, key editor, live output and the picture, for one cipher. */
export function maker(type, { sample }) {
  const cipher = CIPHERS[type];
  let key = cipher.fresh();
  if (type === 'otp') key = { pad: 'WMCEQZKRTYPLAHXNDVOJFBGSIUQPWMZNXBCVLKAJHSGDFYTRQOPEIWUEMZNXGHTR' };
  let text = clean(sample);
  let at = 0;
  const view = {};
  const root = h('div', { class: 'maker' });
  const out = h('div');
  const letters = h('div', { class: 'follow', role: 'group', 'aria-label': 'Tap a letter to follow it' });
  const picture = h('div', { class: 'picture' });
  const machine = type === 'enigma' ? enigmaMachine(() => key) : null;

  function draw() {
    if (machine) {
      out.replaceChildren(h('h3', {}, 'Sent'), block(cipher.encrypt(text, key)));
      return;
    }
    at = Math.min(at, Math.max(0, text.length - 1));
    letters.replaceChildren(...[...text.slice(0, 40)].map((c, i) => button(c, () => { at = i; draw(); }, { class: i === at ? 'on' : '' })));
    out.replaceChildren(h('h3', {}, 'Sent'), block(text ? cipher.encrypt(text, key) : ''));
    view.refresh = draw;
    picture.replaceChildren(...(text ? VIEWS[type]({ key, text, at, p: text[at], view }) : []));
    requestAnimationFrame(() => picture.querySelectorAll('.strips .scroll, .tabula').forEach((box) => {
      const hit = box.querySelector('td.hit, td.on');
      if (!hit) return;
      const outer = box.getBoundingClientRect();
      const cell = hit.getBoundingClientRect();
      if (cell.right > outer.right || cell.left < outer.left + 50) box.scrollLeft += cell.left - outer.left - outer.width / 2;
      if (cell.bottom > outer.bottom || cell.top < outer.top) box.scrollTop += cell.top - outer.top - outer.height / 2;
    }));
  }

  const message = h('textarea', { rows: 2, spellcheck: 'false', 'aria-label': 'Your message' });
  message.value = sample;
  message.addEventListener('input', () => {
    text = clean(message.value);
    draw();
  });
  const editor = keyEditor(type, key, (next) => {
    key = next;
    machine?.reset();
    draw();
  }, { dir: 1, letter: text[0] ?? 'A' });
  // Enigma has eleven settings: keep them folded so the machine comes first.
  const controls = h('div', { class: 'maker-controls' }, field('Your message', message),
    machine ? h('details', { class: 'settings' }, h('summary', {}, 'Settings: wheels, rings, start and plugs'), editor) : editor);
  root.append(controls);
  if (machine) root.append(h('div', { class: 'follow-box' }, h('h3', {}, 'Press the keys'), machine.node, out));
  else root.append(h('div', { class: 'follow-box' }, out, h('p', { class: 'muted' }, 'Tap a letter to follow it through the machine.'), letters, picture));
  draw();
  return root;
}

