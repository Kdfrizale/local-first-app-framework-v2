// The thinking tools that sit under a key editor on the bench: counting,
// lining up, and (at a price of stars) letting the codebreaker do it.
import { h, s, button, block, letterChart, choose, drive, count, englishness, meter } from './dom.js';
import { ALPHA, ENGLISH, clean, num, mod } from '../core/letters.js';
import { CIPHERS, keyedAlphabet, columnOrder, squareOf } from '../core/ciphers.js';
import * as attack from '../core/attacks.js';
import { bombe, menu, possiblePlaces, wheelOrders } from '../core/bombe.js';
import { squareGrid } from './keys.js';
import { enigmaMachine } from './enigma-view.js';

const COMMON_PAIRS = new Set(['TH', 'HE', 'IN', 'ER', 'AN', 'RE', 'ON', 'AT', 'EN', 'ND']);

/** The message laid back on its zigzag, one colour a rail. */
function zigzag(text, rails) {
  const cycle = 2 * rails - 2;
  const rail = [...text].map((_, i) => (i % cycle < rails ? i % cycle : cycle - (i % cycle)));
  const order = [...text].map((_, i) => i).sort((a, b) => rail[a] - rail[b] || a - b);
  const plain = [];
  order.forEach((place, i) => (plain[place] = text[i]));
  const width = Math.min(48, text.length);
  const table = h('table', { class: 'zigzag', 'aria-label': `The message written on ${rails} rails` },
    h('tbody', {}, ...Array.from({ length: rails }, (_, r) => h('tr', {}, ...Array.from({ length: width }, (_, i) => h('td', { class: rail[i] === r ? `on rail-${r % 4}` : '' }, rail[i] === r ? plain[i] : '·'))))));
  return h('figure', { class: 'chart' }, h('div', { class: 'grid-scroll' }, table),
    h('figcaption', {}, 'The text as sent is poured in one rail at a time, top rail first. Read along the zigzag.'));
}

/** A button that runs a codebreaker, showing its best guess as it goes. */
export function autoButton(ctx, label, make, { show, seconds = 45 } = {}) {
  const running = ctx.runs.get(label);
  if (running) return running; // a redraw must not lose a run in progress
  const status = h('div', { class: 'run', role: 'status' });
  const box = h('div', { class: 'auto-box' });
  let controller = null;
  const name = ctx.stars ? `${label} (leaves one star)` : label;
  const start = button(name, async () => {
    if (controller) return controller.abort();
    controller = new AbortController();
    const mine = controller;
    ctx.signal.addEventListener('abort', () => mine.abort(), { once: true });
    ctx.runs.set(label, box);
    ctx.usedAuto?.();
    start.textContent = 'Stop the codebreaker';
    const bar = h('progress', { max: 1, value: 0 });
    const tries = h('p', { class: 'muted' }, 'Working…');
    const guess = h('div');
    status.replaceChildren(bar, tries, guess);
    const paint = (v) => {
      if (!v) return;
      bar.value = v.progress ?? 0;
      tries.textContent = `${count(v.tried ?? 0)} keys tried${v.stops != null ? `, ${v.stops} stops` : ''}`;
      if (v.text) guess.replaceChildren(block(v.text.slice(0, 120), { class: 'small' }), show ? show(v) : '');
    };
    const result = await drive(make(), { signal: mine.signal, seconds, onStep: paint });
    controller = null;
    ctx.runs.delete(label);
    start.textContent = name;
    if (ctx.signal.aborted) return;
    paint({ ...result, progress: result.finished ? 1 : result.progress });
    if (result.key) {
      const time = result.seconds < 1 ? 'under a second' : `${Math.round(result.seconds)} s`;
      ctx.note(`The codebreaker tried ${count(result.tried ?? 0)} keys in ${time}. Its best key is now set.`);
      ctx.setKey(result.key);
    } else tries.textContent += '. Nothing found.';
  }, { class: 'auto' });
  box.append(start, status);
  return box;
}

function pickList(ctx, ranked, label, limit) {
  const list = h('ol', { class: 'ranked' });
  const draw = (all) => list.replaceChildren(...ranked.slice(0, all ? ranked.length : limit).map((r) =>
    h('li', {}, button('', () => ctx.setKey(r.key), { class: 'pick' }))));
  draw(false);
  const fill = () => [...list.querySelectorAll('button')].forEach((b, i) => b.replaceChildren(h('b', {}, label(ranked[i].key)), h('span', { class: 'mono' }, ranked[i].text.slice(0, 34))));
  fill();
  const more = button(`Show all ${ranked.length}`, () => {
    draw(true);
    fill();
    more.remove();
  }, { class: 'quiet' });
  return h('div', {}, list, ranked.length > limit ? more : null);
}

/** A list that has the answer in it somewhere. Opening it costs a star. */
function reveal(ctx, label, build) {
  const body = h('div');
  const open = button(ctx.stars ? `${label} (costs a star)` : label, () => {
    ctx.peek?.();
    body.replaceChildren(build());
    open.remove();
  });
  return h('div', {}, open, body);
}

const AIDS = {
  caesar: (ctx) => [
    reveal(ctx, 'Too slow? See all 26 at once', () => pickList(ctx, attack.rankShifts(ctx.input, ctx.scorer), (k) => `shift ${k.shift}`, 6)),
  ],

  affine: (ctx) => {
    const out = h('p', { class: 'muted', role: 'status' });
    // Picking the two letters is the puzzle, so nothing is filled in for you.
    ctx.view.pair ??= ['?', '?'];
    const [first, second] = ctx.view.pair;
    const solve = () => {
      const [c1, c2] = ctx.view.pair;
      if (c1 === '?' || c2 === '?') {
        out.textContent = 'Pick both letters first. Open the letter counts and look for the tallest bars.';
        return;
      }
      const key = attack.solveAffine('E', c1, 'T', c2);
      ctx.view.said = key ? `That means times ${key.a}, plus ${key.b}.` : `No key turns E into ${c1} and T into ${c2}. One of those guesses is wrong.`;
      out.textContent = ctx.view.said;
      if (key) ctx.setKey(key);
    };
    out.textContent = ctx.view.said ?? 'Read the letter counts: which two cipher letters are E and T?';
    return [
      h('div', { class: 'row wrap' }, 'If', choose(['?', ...ALPHA], first, (v) => (ctx.view.pair[0] = v), { 'aria-label': 'Cipher letter for E' }), 'stands for E and', choose(['?', ...ALPHA], second, (v) => (ctx.view.pair[1] = v), { 'aria-label': 'Cipher letter for T' }), 'for T', button('Solve', solve)),
      out,
      reveal(ctx, 'Try all 312 keys', () => pickList(ctx, attack.rankAffine(ctx.input, ctx.scorer), (k) => `×${k.a} +${k.b}`, 5)),
    ];
  },

  rail: (ctx) => [
    zigzag(ctx.input, ctx.key.rails),
    reveal(ctx, 'Too slow? See every rail count', () => pickList(ctx, attack.rankRails(ctx.input, ctx.scorer).sort((a, b) => a.key.rails - b.key.rails), (k) => `${k.rails} rails`, 11)),
  ],

  columnar: (ctx) => {
    const w = columnOrder(ctx.key).length;
    const text = ctx.preview();
    const rows = Math.min(8, Math.ceil(text.length / w));
    // Tap two column heads to swap them. Neighbours that make common pairs light up.
    const swap = (a) => {
      const b = ctx.view.held;
      ctx.view.held = b === undefined ? a : undefined;
      if (b === undefined || b === a) return ctx.redraw();
      ctx.setKey({ order: columnOrder(ctx.key).map((v) => (v === a ? b : v === b ? a : v)) });
    };
    const glow = new Set();
    let pairs = 0;
    for (let i = 0; i + 1 < text.length; i++) {
      if (i % w === w - 1 || !COMMON_PAIRS.has(text.slice(i, i + 2))) continue;
      glow.add(i).add(i + 1);
      pairs++;
    }
    const grid = h('div', { class: 'grid-scroll' }, h('table', { class: 'grid' },
      h('thead', {}, h('tr', {}, ...Array.from({ length: w }, (_, i) => h('th', {}, button(String(i + 1), () => swap(i), { class: ctx.view.held === i ? 'on' : '', 'aria-label': `Column ${i + 1}, tap two to swap` }))))),
      h('tbody', {}, ...Array.from({ length: rows }, (_, r) => h('tr', {}, ...Array.from({ length: w }, (_, c) => h('td', { class: glow.has(r * w + c) ? 'pair' : '' }, text[r * w + c] ?? '')))))));
    const paired = /^[ADFGX]+$/.test(ctx.input);
    return [
      h('p', { class: 'muted' }, paired ? 'These are halves of pairs, so no words will show here. The right order makes some pairs far commoner than others.' : 'Tap two column numbers to swap them. Read across: the right width and order make words.'),
      grid,
      paired ? '' : h('p', { class: 'muted', role: 'status' }, `Common pairs side by side (TH, HE, IN, ER and the like): ${pairs} in the whole message.`),
      paired
        ? autoButton(ctx, 'Find the order that makes sense of the pairs', () => columnsOnly(attack.breakPairsAndColumns(ctx.input, ctx.scorer)))
        : autoButton(ctx, 'Let the codebreaker try orders', () => attack.breakColumnar(ctx.input, ctx.scorer)),
      paired ? '' : h('p', { class: 'muted' }, 'Another lock underneath? Then look for the order that brings back a repeating rhythm.'),
      paired ? '' : autoButton(ctx, 'Find the order with the strongest rhythm', () => attack.breakRhythm(ctx.input, ctx.scorer)),
    ];
  },

  vigenere: (ctx) => {
    const length = clean(ctx.key.key).length || 1;
    const bars = attack.periods(ctx.input, 16);
    const top = Math.max(0.075, ...bars.map((b) => b.ic));
    const chart = h('div', { class: 'periods', role: 'group', 'aria-label': 'Key length test' }, ...bars.map((b) => {
      const bar = h('i', {});
      bar.style.setProperty('height', `${(b.ic / top) * 100}%`);
      return h('button', { type: 'button', class: b.period === length ? 'on' : '', 'aria-label': `Length ${b.period}, score ${b.ic.toFixed(3)}`, onclick: () => ctx.setKey({ ...ctx.key, key: 'A'.repeat(b.period) }) }, h('span', {}, bar), h('em', {}, String(b.period)));
    }));
    const found = attack.repeats(ctx.input);
    const kasiski = found.found.length
      ? h('ul', { class: 'plain mono' }, ...found.found.slice(0, 5).map((r) => h('li', {}, `${r.piece} again after ${r.gaps.join(', ')} letters`)))
      : h('p', { class: 'muted' }, 'No three letters repeat in this message.');

    const column = Math.min(ctx.view.column ?? 0, length - 1);
    const table = ctx.key.alphabet ? keyedAlphabet(ctx.key.alphabet) : ALPHA;
    const key = clean(ctx.key.key).padEnd(length, 'A');
    const shift = table.indexOf(key[column]);
    const letters = attack.column(ctx.input, column, length);
    const shifted = letters.map((c) => table[mod(table.indexOf(c) - shift)]).join('');
    const setLetter = (d) => ctx.setKey({ ...ctx.key, key: key.slice(0, column) + table[mod(shift + d)] + key.slice(column + 1) });
    return [
      h('h3', {}, '1. Clue: repeats'),
      kasiski,
      found.found.length ? h('p', { class: 'muted' }, 'A few repeats are pure luck. Look for the number that divides most of these gaps.') : '',
      h('h3', {}, '2. How long is the key?'),
      h('p', { class: 'muted' }, 'Tap the length you suspect. Tall bars mean each column counts like English.'),
      chart,
      h('h3', {}, '3. One column at a time'),
      h('div', { class: 'chips' }, ...Array.from({ length }, (_, i) => button(key[i], () => { ctx.view.column = i; ctx.redraw(); }, { class: i === column ? 'on' : '', 'aria-label': `Column ${i + 1}, letter ${key[i]}` }))),
      h('div', { class: 'row' }, button('◀', () => setLetter(-1), { 'aria-label': 'Previous key letter' }), h('b', { class: 'big' }, key[column]), button('▶', () => setLetter(1), { 'aria-label': 'Next key letter' }), h('span', { class: 'muted' }, `Column ${column + 1}: slide until the bars meet the dots`)),
      letterChart(shifted, { caption: `Column ${column + 1}, unshifted by ${key[column]}` }),
      button(ctx.stars ? 'Best fit for every column (leaves one star)' : 'Best fit for every column', () => (ctx.usedAuto?.(), ctx.setKey({ ...ctx.key, key: Array.from({ length }, (_, i) => attack.bestShift(ctx.input, i, length, ctx.key.alphabet).letter).join('') }))),
      autoButton(ctx, 'Let the codebreaker find the key', () => attack.breakVigenere(ctx.input, ctx.scorer, { alphabet: ctx.key.alphabet })),
    ];
  },

  autokey: (ctx) => [autoButton(ctx, 'Let the codebreaker find the starter word', () => attack.breakAutokey(ctx.input, ctx.scorer))],

  playfair: (ctx) => [
    h('p', { class: 'muted' }, 'Playfair turns pairs into pairs, so single letter counts lie. The codebreaker reshapes a square thousands of times and keeps what reads better. It needs a couple of hundred letters; on less it may miss.'),
    autoButton(ctx, 'Let the codebreaker reshape squares', () => attack.breakPlayfair(ctx.input, ctx.scorer), { seconds: 60, show: (v) => squareGrid(v.key.key) }),
  ],

  hill: (ctx) => {
    const crib = h('input', { type: 'text', autocapitalize: 'characters', 'aria-label': 'Words you believe the message starts with', placeholder: 'how it starts (optional)' });
    crib.value = ctx.view.crib ?? '';
    crib.addEventListener('input', () => (ctx.view.crib = crib.value));
    return [
      h('p', { class: 'muted' }, 'With a few known letters the matrix is simple algebra. Without them, each row can still be judged on its own.'),
      crib,
      autoButton(ctx, 'Solve for the matrix', () => attack.breakHill(ctx.input, ctx.scorer, { crib: ctx.view.crib ?? '' })),
    ];
  },

  enigma: (ctx) => {
    const holder = h('div');
    const open = button('Press keys on this machine', () => {
      ctx.view.keys = true;
      open.remove();
      holder.replaceChildren(enigmaMachine(() => ctx.key).node);
    });
    if (ctx.view.keys) {
      holder.replaceChildren(enigmaMachine(() => ctx.key).node);
      return [holder];
    }
    return [open, holder];
  },

  bombe: bombePanel,
};

// The pairs search also solves the square; on the bench only the column order is wanted.
function* columnsOnly(gen) {
  let step;
  while (!(step = gen.next()).done) yield { tried: step.value.tried, progress: step.value.progress, text: '' };
  return { key: step.value.keys[1], text: '', tried: step.value.tried };
}

function menuDrawing(m) {
  const n = m.letters.length;
  const at = Object.fromEntries(m.letters.map((l, i) => [l, [150 + 120 * Math.cos((2 * Math.PI * i) / n), 150 + 120 * Math.sin((2 * Math.PI * i) / n)]]));
  return s('svg', { viewBox: '0 0 300 300', class: 'menu', role: 'img', 'aria-label': `Menu of ${n} letters and ${m.edges.length} links` },
    ...m.edges.map(({ a, b, i }) => {
      const [x1, y1] = at[a];
      const [x2, y2] = at[b];
      return s('g', {}, s('line', { x1, y1, x2, y2 }), s('text', { class: 'tick', x: (x1 * 3 + x2 * 2) / 5, y: (y1 * 3 + y2 * 2) / 5 }, String(i + 1)));
    }),
    ...m.letters.map((l) => s('g', {}, s('circle', { cx: at[l][0], cy: at[l][1], r: 13, class: l === m.test ? 'test' : '' }), s('text', { x: at[l][0], y: at[l][1] + 5, 'text-anchor': 'middle' }, l))));
}

function bombePanel(ctx) {
  const view = ctx.view;
  view.crib ??= ctx.crib ?? '';
  view.at ??= 0;
  view.wheels ??= 'ALL';
  const out = h('div');
  const input = h('input', { type: 'text', autocapitalize: 'characters', 'aria-label': 'Crib: words you believe are in the message', placeholder: 'guessed words' });
  input.value = view.crib;
  const draw = () => {
    const crib = clean(view.crib);
    if (crib.length < 2 || crib.length > ctx.input.length) return out.replaceChildren(h('p', { class: 'muted' }, 'Type at least a dozen letters you believe are in the message.'));
    const places = possiblePlaces(ctx.input, crib);
    view.at = Math.min(view.at, places.length - 1);
    const fits = places[view.at].fits;
    const cipher = ctx.input.slice(view.at, view.at + crib.length);
    const slide = (d) => {
      view.at = Math.max(0, Math.min(places.length - 1, view.at + d));
      draw();
    };
    const m = menu(ctx.input, crib, view.at);
    const wheels = view.wheels === 'ALL' ? ['I', 'II', 'III', 'IV', 'V'] : view.wheels.split(' ');
    out.replaceChildren(
      h('div', { class: 'row' }, button('◀', () => slide(-1), { 'aria-label': 'Slide crib left' }), h('span', {}, `Position ${view.at + 1}`), button('▶', () => slide(1), { 'aria-label': 'Slide crib right' })),
      h('div', { class: 'align', 'aria-label': 'Crib lined up under the cipher text' }, ...[...crib].map((p, i) => h('span', { class: cipher[i] === p ? 'clash' : '' }, h('b', {}, cipher[i]), h('i', {}, p)))),
      h('p', { class: fits ? 'muted' : 'error' }, fits ? `Possible: no letter lines up with itself. The menu has ${m.loops} loops and more loops mean fewer false stops.` : 'Impossible here: Enigma never turns a letter into itself. Slide on.'),
      fits ? menuDrawing(m) : '',
      h('label', { class: 'field' }, h('span', {}, 'Wheels to test'), choose([['ALL', 'All five, any order (60 orders)'], ['I II IV', 'I, II, IV (6 orders)'], ['II IV V', 'II, IV, V (6 orders)'], ['I II III', 'I, II, III (6 orders)']], view.wheels, (v) => (view.wheels = v, draw()))),
      fits && crib.length >= 12
        ? autoButton({ ...ctx, usedAuto: null }, 'Run the bombe', () => bombeSteps(bombe(ctx.input, crib, ctx.scorer, { at: view.at, orders: wheelOrders(wheels) })), { seconds: 240 })
        : h('p', { class: 'muted' }, fits ? 'The bombe needs at least 12 letters, or nearly everything is a stop.' : ''),
    );
  };
  input.addEventListener('input', () => {
    view.crib = input.value;
    draw();
  });
  draw();
  return [h('p', { class: 'muted' }, 'Guess some words, line them up, and let the bombe rule out every setting that contradicts itself. It ignores ring settings (01 01 01).'), input, out];
}

export function* bombeSteps(gen) {
  let step;
  while (!(step = gen.next()).done) {
    const v = step.value;
    yield { tried: v.checked, progress: v.progress, stops: v.stops, text: v.best?.text ?? '', key: v.best };
  }
  const { best, checked, stops } = step.value;
  return { tried: checked, stops, text: best?.text ?? '', key: best ? { rotors: best.rotors, reflector: best.reflector, rings: [1, 1, 1], start: best.start, plugs: best.plugs } : null };
}

/* ---------- the letter board: assign a letter to each letter or number ---------- */

export function boardSymbols(text) {
  const tokens = /\d/.test(text) ? (text.match(/\d\d/g) ?? []) : [...text];
  const seen = new Map();
  for (const t of tokens) seen.set(t, (seen.get(t) ?? 0) + 1);
  return { tokens, numbers: /\d/.test(text), list: [...seen].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])) };
}
export const boardRead = (text, map) => boardSymbols(text).tokens.map((t) => map[t] ?? '·').join('');

/** Keep each word's tiles together, so a short word is never split over two lines. */
function inWords(tiles, breaks) {
  if (!breaks) return tiles;
  const words = [[]];
  tiles.forEach((tile, i) => {
    words.at(-1).push(tile);
    if (breaks.has(i)) words.push([]);
  });
  return words.filter((w) => w.length).map((w) => h('span', { class: 'word' }, ...w));
}

export function boardPanel(ctx) {
  const { tokens, numbers, list } = boardSymbols(ctx.input);
  const map = { ...ctx.key.map };
  const selected = ctx.view.symbol && list.some(([sym]) => sym === ctx.view.symbol) ? ctx.view.symbol : list[0]?.[0];
  const select = (sym) => {
    ctx.view.symbol = sym;
    ctx.redraw();
  };
  const assign = (letter) => {
    // In a swapped alphabet a letter is used once; numbers can share.
    if (!numbers) for (const k of Object.keys(map)) if (map[k] === letter) delete map[k];
    if (letter) map[selected] = letter;
    else delete map[selected];
    const next = list.find(([sym]) => !map[sym]);
    if (letter && next) ctx.view.symbol = next[0];
    ctx.setKey({ map });
  };
  const used = new Set(Object.values(map));
  const shown = ctx.view.whole ? tokens : tokens.slice(0, 120);
  const byFrequency = () => {
    const english = [...ALPHA].sort((a, b) => ENGLISH[num(b)] - ENGLISH[num(a)]);
    ctx.setKey({ map: Object.fromEntries(list.map(([sym], i) => [sym, english[i] ?? 'Z'])) });
  };
  const known = { ...map };
  return [
    h('p', { class: 'muted' }, `Pick a ${numbers ? 'number' : 'cipher letter'}, then the letter you think it stands for.`),
    h('div', { class: 'interline' }, ...inWords(shown.map((t) => h('button', { type: 'button', class: t === selected ? 'on' : '', 'aria-label': `${t} reads ${map[t] ?? 'unknown'}`, onclick: () => select(t) }, h('i', {}, t), h('b', {}, map[t] ?? '·'))), ctx.breaks)),
    tokens.length > 120 ? button(ctx.view.whole ? 'Show less' : `Show all ${tokens.length}`, () => { ctx.view.whole = !ctx.view.whole; ctx.redraw(); }, { class: 'quiet' }) : null,
    h('div', { class: 'picker' }, h('p', {}, h('b', {}, selected ?? ''), ' stands for:'),
    h('div', { class: 'letters' }, ...[...ALPHA].map((l) => button(l, () => assign(l), { class: used.has(l) ? 'used' : '' })), button('✕', () => assign(''), { 'aria-label': 'Clear' }))),
    h('div', { class: 'row wrap' }, button('Guess by counting', byFrequency), button('Clear all', () => ctx.setKey({ map: {} }))),
    autoButton(ctx, numbers ? 'Let the codebreaker climb' : 'Let the codebreaker climb, keeping my letters', () => numbers ? homophoneSteps(ctx) : substitutionSteps(ctx, known), { seconds: 60 }),
    h('p', { class: 'muted' }, `Every ${numbers ? 'number' : 'cipher letter'}, most frequent first:`),
    h('div', { class: 'symbols' }, ...list.map(([sym, n]) => h('button', { type: 'button', class: sym === selected ? 'on' : '', onclick: () => select(sym) }, h('b', {}, sym), h('i', {}, map[sym] ?? '·'), h('em', {}, String(n))))),
  ];
}

function* substitutionSteps(ctx, known) {
  const gen = attack.breakSubstitution(ctx.input, ctx.scorer, { known });
  const toMap = (key) => Object.fromEntries([...key.alphabet].map((c, p) => [c, ALPHA[p]]).filter(([c]) => ctx.input.includes(c)));
  let step;
  while (!(step = gen.next()).done) {
    const v = step.value;
    yield { tried: v.tried, progress: v.progress, get text() { return v.text; }, get key() { return { map: toMap(v.key) }; } };
  }
  return { ...step.value, key: { map: toMap(step.value.key) } };
}
function* homophoneSteps(ctx) {
  const gen = attack.breakHomophonic(ctx.input, ctx.scorer);
  const result = yield* gen;
  return { ...result, key: { map: result.key.map } };
}

export const aidsFor = (type, ctx) => (type === 'board' ? boardPanel(ctx) : (AIDS[type]?.(ctx) ?? []));
