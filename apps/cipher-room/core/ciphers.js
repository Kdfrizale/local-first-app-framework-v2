// Every cipher as data: how to lock, how to unlock, how to guess a key and how
// to nudge one. Layers are just a list of { type, key }.
import { ALPHA, ENGLISH, clean, mod, num, chr, rng, shuffle } from './letters.js';
import * as enigma from './enigma.js';

export const AFFINE_A = [1, 3, 5, 7, 9, 11, 15, 17, 19, 21, 23, 25];
export const inverseMod = (a, m = 26) => {
  for (let x = 1; x < m; x++) if (mod(a * x, m) === 1) return x;
  return null;
};
export const ADFGX = 'ADFGX';

/** 26 letter alphabet that starts with the key word, then the rest in order. */
export const keyedAlphabet = (word) => [...new Set(clean(word) + ALPHA)].join('');
/** 25 letters for a 5 by 5 square: J shares I's cell. */
export const squareOf = (word) => [...new Set(clean(word).replaceAll('J', 'I') + 'ABCDEFGHIKLMNOPQRSTUVWXYZ')].join('');

const perLetter = (text, fn) => {
  let out = '';
  for (let i = 0; i < text.length; i++) out += chr(fn(num(text[i]), i));
  return out;
};

const pick = (random, n) => Math.floor(random() * n);
const randomWord = (random, length) => Array.from({ length }, () => ALPHA[pick(random, 26)]).join('');
const swapChars = (s, i, j) => {
  const a = [...s];
  [a[i], a[j]] = [a[j], a[i]];
  return a.join('');
};
const swapTwo = (s, random) => swapChars(s, pick(random, s.length), pick(random, s.length));
const log2fact = (n) => Array.from({ length: n }, (_, i) => Math.log2(i + 1)).reduce((a, b) => a + b, 0);

/* Playfair */
function playfairPairs(text) {
  const t = text.replaceAll('J', 'I');
  const pairs = [];
  for (let i = 0; i < t.length; ) {
    const a = t[i];
    let b = t[i + 1];
    if (b === undefined || b === a) {
      b = a === 'X' ? 'Q' : 'X';
      i += 1;
    } else i += 2;
    pairs.push(a + b);
  }
  return pairs;
}
export function playfairPair(square, a, b, dir) {
  const i = square.indexOf(a);
  const j = square.indexOf(b);
  const [r1, c1, r2, c2] = [(i / 5) | 0, i % 5, (j / 5) | 0, j % 5];
  if (r1 === r2) return { rule: 'row', out: square[r1 * 5 + mod(c1 + dir, 5)] + square[r2 * 5 + mod(c2 + dir, 5)] };
  if (c1 === c2) return { rule: 'column', out: square[mod(r1 + dir, 5) * 5 + c1] + square[mod(r2 + dir, 5) * 5 + c2] };
  return { rule: 'rectangle', out: square[r1 * 5 + c2] + square[r2 * 5 + c1] };
}
export { playfairPairs };

/* Transposition */
export function railRows(length, rails) {
  const period = 2 * (rails - 1);
  return Array.from({ length }, (_, i) => {
    const p = i % period;
    return p < rails ? p : period - p;
  });
}
function railOrder(length, rails) {
  const rows = railRows(length, rails);
  return rows.map((r, i) => [r, i]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map((p) => p[1]);
}
/** The order the columns are read: alphabetical order of the key word. */
export const wordOrder = (word) => [...clean(word)].map((c, i) => [c, i]).sort((a, b) => a[0].localeCompare(b[0]) || a[1] - b[1]).map((p) => p[1]);
export const columnOrder = (key) => key.order ?? wordOrder(key.word || 'AB');

function columnar(text, order, undo) {
  const w = order.length;
  const n = text.length;
  const source = [];
  for (const col of order) for (let i = col; i < n; i += w) source.push(i);
  // source[k] = place in the plain text of the k-th letter sent
  const out = new Array(n);
  source.forEach((i, k) => {
    if (undo) out[i] = text[k];
    else out[k] = text[i];
  });
  return out.join('');
}

/* Homophonic: one hundred numbers shared out by how common each letter is. */
export function homophoneTable(word) {
  const share = ENGLISH.map((f) => Math.max(1, Math.round(f * 100)));
  let total = share.reduce((a, b) => a + b, 0);
  while (total !== 100) {
    const i = share.indexOf(Math.max(...share));
    share[i] += total > 100 ? -1 : 1;
    total += total > 100 ? -1 : 1;
  }
  const numbers = shuffle(Array.from({ length: 100 }, (_, i) => String(i).padStart(2, '0')), rng(`homophones:${clean(word)}`));
  let at = 0;
  return share.map((n) => numbers.slice(at, (at += n)).sort());
}

/* Hill 2 by 2 */
export const hillDet = (m) => mod(m[0] * m[3] - m[1] * m[2]);
export const hillOk = (m) => inverseMod(hillDet(m)) !== null;
export function hillInverse(m) {
  const d = inverseMod(hillDet(m));
  if (d === null) return null;
  return [mod(d * m[3]), mod(-d * m[1]), mod(-d * m[2]), mod(d * m[0])];
}
export function hillApply(text, m) {
  let out = '';
  for (let i = 0; i + 1 < text.length; i += 2) {
    const x = num(text[i]);
    const y = num(text[i + 1]);
    out += chr(m[0] * x + m[1] * y) + chr(m[2] * x + m[3] * y);
  }
  return out;
}

export const CIPHERS = {
  caesar: {
    name: 'Caesar shift',
    fresh: () => ({ shift: 3 }),
    random: (r) => ({ shift: 1 + pick(r, 25) }),
    mutate: (k, r) => ({ shift: mod(k.shift + (r() < 0.5 ? 1 : pick(r, 26))) }),
    encrypt: (t, k) => perLetter(t, (p) => p + k.shift),
    decrypt: (c, k) => perLetter(c, (x) => x - k.shift),
    bits: () => Math.log2(26),
    describe: (k) => `shift ${k.shift}`,
  },
  affine: {
    name: 'Affine',
    fresh: () => ({ a: 5, b: 8 }),
    random: (r) => ({ a: AFFINE_A[1 + pick(r, AFFINE_A.length - 1)], b: pick(r, 26) }),
    mutate: (k, r) => (r() < 0.5 ? { a: AFFINE_A[pick(r, AFFINE_A.length)], b: k.b } : { a: k.a, b: pick(r, 26) }),
    encrypt: (t, k) => perLetter(t, (p) => k.a * p + k.b),
    decrypt: (c, k) => {
      const inv = inverseMod(k.a) ?? 1;
      return perLetter(c, (x) => inv * (x - k.b));
    },
    bits: () => Math.log2(312),
    describe: (k) => (k.a === 25 && k.b === 25 ? 'Atbash' : `times ${k.a}, plus ${k.b}`),
  },
  substitution: {
    name: 'Mixed alphabet',
    fresh: () => ({ alphabet: keyedAlphabet('ZEBRAS') }),
    random: (r) => ({ alphabet: shuffle([...ALPHA], r).join('') }),
    mutate: (k, r) => ({ alphabet: swapTwo(k.alphabet, r) }),
    encrypt: (t, k) => perLetter(t, (p) => num(k.alphabet[p])),
    decrypt: (c, k) => {
      let out = '';
      for (const ch of c) {
        const i = k.alphabet.indexOf(ch);
        out += i < 0 ? ch : ALPHA[i];
      }
      return out;
    },
    bits: () => log2fact(26),
    describe: (k) => `alphabet ${k.alphabet}`,
  },
  vigenere: {
    name: 'Vigenère',
    fresh: () => ({ key: 'LEMON' }),
    random: (r, k) => ({ ...k, key: randomWord(r, k?.key?.length || 6) }),
    mutate: (k, r) => {
      const i = pick(r, k.key.length);
      return { ...k, key: k.key.slice(0, i) + ALPHA[pick(r, 26)] + k.key.slice(i + 1) };
    },
    // `alphabet` is a word that reorders the whole table (the Kryptos sculpture uses it).
    encrypt: (t, k) => tableau(t, k, 1),
    decrypt: (c, k) => tableau(c, k, -1),
    bits: (k) => (clean(k.key).length || 1) * Math.log2(26),
    describe: (k) => `key ${clean(k.key)}${k.alphabet ? `, table ${clean(k.alphabet)}` : ''}`,
  },
  autokey: {
    name: 'Autokey',
    fresh: () => ({ key: 'QUEEN' }),
    random: (r, k) => ({ key: randomWord(r, k?.key?.length || 5) }),
    mutate: (k, r) => CIPHERS.vigenere.mutate(k, r),
    encrypt: (t, k) => {
      const stream = (clean(k.key) || 'A') + t;
      return perLetter(t, (p, i) => p + num(stream[i]));
    },
    decrypt: (c, k) => {
      let stream = clean(k.key) || 'A';
      let out = '';
      for (let i = 0; i < c.length; i++) {
        const p = chr(num(c[i]) - num(stream[i]));
        out += p;
        stream += p;
      }
      return out;
    },
    bits: (k) => (clean(k.key).length || 1) * Math.log2(26),
    describe: (k) => `starter word ${clean(k.key)}`,
  },
  playfair: {
    name: 'Playfair',
    fresh: () => ({ key: 'MONARCHY' }),
    random: (r) => ({ key: shuffle([...squareOf('')], r).join('') }),
    mutate: (k, r) => ({ key: mutateSquare(squareOf(k.key), r) }),
    encrypt: (t, k) => {
      const sq = squareOf(k.key);
      return playfairPairs(t).map((p) => playfairPair(sq, p[0], p[1], 1).out).join('');
    },
    decrypt: (c, k) => {
      const sq = squareOf(k.key);
      let out = '';
      for (let i = 0; i + 1 < c.length; i += 2) {
        const a = c[i] === 'J' ? 'I' : c[i];
        const b = c[i + 1] === 'J' ? 'I' : c[i + 1];
        out += playfairPair(sq, a, b, -1).out;
      }
      return out;
    },
    bits: () => log2fact(25),
    describe: (k) => `square ${squareOf(k.key)}`,
  },
  polybius: {
    name: 'Polybius square (ADFGX)',
    fresh: () => ({ key: 'PAINVIN' }),
    random: (r) => ({ key: shuffle([...squareOf('')], r).join('') }),
    mutate: (k, r) => ({ key: swapTwo(squareOf(k.key), r) }),
    encrypt: (t, k) => {
      const sq = squareOf(k.key);
      let out = '';
      for (const ch of t.replaceAll('J', 'I')) {
        const i = sq.indexOf(ch);
        out += ADFGX[(i / 5) | 0] + ADFGX[i % 5];
      }
      return out;
    },
    decrypt: (c, k) => {
      const sq = squareOf(k.key);
      let out = '';
      for (let i = 0; i + 1 < c.length; i += 2) {
        const row = ADFGX.indexOf(c[i]);
        const col = ADFGX.indexOf(c[i + 1]);
        out += row < 0 || col < 0 ? 'Z' : sq[row * 5 + col];
      }
      return out;
    },
    bits: () => log2fact(25),
    describe: (k) => `square ${squareOf(k.key)}`,
  },
  rail: {
    name: 'Rail fence',
    fresh: () => ({ rails: 3 }),
    random: (r) => ({ rails: 2 + pick(r, 8) }),
    mutate: (k, r) => ({ rails: 2 + pick(r, 10) }),
    encrypt: (t, k) => railOrder(t.length, k.rails).map((i) => t[i]).join(''),
    decrypt: (c, k) => {
      const out = new Array(c.length);
      railOrder(c.length, k.rails).forEach((i, n) => (out[i] = c[n]));
      return out.join('');
    },
    bits: () => Math.log2(10),
    describe: (k) => `${k.rails} rails`,
  },
  columnar: {
    name: 'Columns',
    fresh: () => ({ word: 'ZEBRA' }),
    random: (r, k) => ({ order: shuffle(Array.from({ length: k ? columnOrder(k).length : 6 }, (_, i) => i), r) }),
    mutate: (k, r) => {
      const order = [...columnOrder(k)];
      const i = pick(r, order.length);
      const j = pick(r, order.length);
      if (r() < 0.5) [order[i], order[j]] = [order[j], order[i]];
      else order.splice(j, 0, order.splice(i, 1)[0]);
      return { order };
    },
    encrypt: (t, k) => columnar(t, columnOrder(k), false),
    decrypt: (c, k) => columnar(c, columnOrder(k), true),
    bits: (k) => log2fact(columnOrder(k).length),
    describe: (k) => (k.word ? `key word ${clean(k.word)}` : `column order ${k.order.map((i) => i + 1).join(' ')}`),
  },
  homophonic: {
    name: 'Homophones',
    numbers: true, // the output is numbers, so nothing can be stacked on top
    fresh: () => ({ key: 'ROSSIGNOL' }),
    random: (r) => ({ key: randomWord(r, 8) }),
    encrypt: (t, k) => {
      const table = homophoneTable(k.key);
      const random = rng(`pick:${clean(k.key)}:${t.length}`);
      return [...t].map((ch) => table[num(ch)][Math.floor(random() * table[num(ch)].length)]).join(' ');
    },
    decrypt: (c, k) => {
      // `map` is a codebreaker's guess, number by number, instead of the real table.
      const back = k.map ? new Map(Object.entries(k.map)) : new Map(homophoneTable(k.key).flatMap((list, i) => list.map((n) => [n, ALPHA[i]])));
      return (c.match(/\d\d/g) ?? []).map((n) => back.get(n) ?? '?').join('');
    },
    bits: () => 100 * Math.log2(26),
    describe: (k) => `number table from the word ${clean(k.key)}`,
  },
  hill: {
    name: 'Hill (matrix)',
    fresh: () => ({ m: [3, 3, 2, 5] }),
    random: (r) => {
      let m;
      do m = [pick(r, 26), pick(r, 26), pick(r, 26), pick(r, 26)];
      while (!hillOk(m));
      return { m };
    },
    mutate: (k, r) => {
      let m;
      do {
        m = [...k.m];
        m[pick(r, 4)] = pick(r, 26);
      } while (!hillOk(m));
      return { m };
    },
    encrypt: (t, k) => hillApply(t.length % 2 ? `${t}X` : t, k.m),
    decrypt: (c, k) => hillApply(c, hillInverse(k.m) ?? [1, 0, 0, 1]),
    bits: () => Math.log2(157248),
    describe: (k) => `matrix ${k.m.join(' ')}`,
  },
  otp: {
    name: 'One-time pad',
    fresh: () => ({ pad: '' }),
    random: (r, k) => ({ pad: randomWord(r, k?.pad?.length || 80) }),
    encrypt: (t, k) => perLetter(t, (p, i) => p + num(padAt(k, i))),
    decrypt: (c, k) => perLetter(c, (x, i) => x - num(padAt(k, i))),
    bits: (k, length = 0) => length * Math.log2(26),
    describe: () => 'a random pad as long as the message',
  },
  enigma: {
    name: 'Enigma',
    fresh: () => ({ rotors: ['I', 'II', 'III'], reflector: 'B', rings: [1, 1, 1], start: 'KEY', plugs: 'AV BS CG' }),
    random: (r) => {
      const rotors = shuffle(['I', 'II', 'III', 'IV', 'V'], r).slice(0, 3);
      const letters = shuffle([...ALPHA], r);
      return {
        rotors,
        reflector: 'B',
        rings: [1, 1, 1],
        start: randomWord(r, 3),
        plugs: Array.from({ length: 6 }, (_, i) => letters[2 * i] + letters[2 * i + 1]).join(' '),
      };
    },
    encrypt: (t, k) => enigma.run(t, k),
    decrypt: (c, k) => enigma.run(c, k),
    // 60 wheel orders x 17,576 start positions x 150,738,274,937,250 ten-plug boards
    bits: () => Math.log2(60 * 17576 * 150738274937250),
    describe: (k) => `wheels ${k.rotors.join(' ')}, start ${k.start}${k.plugs ? `, plugs ${k.plugs}` : ''}`,
  },
};

function tableau(text, key, dir) {
  const table = key.alphabet ? keyedAlphabet(key.alphabet) : ALPHA;
  const shifts = [...(clean(key.key) || 'A')].map((c) => table.indexOf(c));
  let out = '';
  for (let i = 0; i < text.length; i++) out += table[mod(table.indexOf(text[i]) + dir * shifts[i % shifts.length])];
  return out;
}

function padAt(key, i) {
  const pad = clean(key.pad);
  if (i < pad.length) return pad[i];
  return ALPHA[Math.floor(rng(`pad:${pad}:${i}`)() * 26)]; // a longer message gets more pad
}

// Besides swapping two letters, sometimes swap whole rows or columns, or flip the
// square: a search stuck on a nearly right square needs those moves.
function mutateSquare(sq, r) {
  const x = r();
  if (x < 0.9) return swapTwo(sq, r);
  const a = [...sq];
  const i = pick(r, 5);
  const j = pick(r, 5);
  if (x < 0.92) for (let c = 0; c < 5; c++) [a[i * 5 + c], a[j * 5 + c]] = [a[j * 5 + c], a[i * 5 + c]];
  else if (x < 0.94) for (let c = 0; c < 5; c++) [a[c * 5 + i], a[c * 5 + j]] = [a[c * 5 + j], a[c * 5 + i]];
  else if (x < 0.96) return a.map((_, n) => a[(4 - ((n / 5) | 0)) * 5 + (n % 5)]).join('');
  else if (x < 0.98) return a.map((_, n) => a[((n / 5) | 0) * 5 + (4 - (n % 5))]).join('');
  else return a.reverse().join('');
  return a.join('');
}

export const encryptLayers = (plain, layers) => layers.reduce((t, l) => CIPHERS[l.type].encrypt(t, l.key), clean(plain));
export const decryptLayers = (cipher, layers) => layers.reduceRight((t, l) => CIPHERS[l.type].decrypt(t, l.key), cipher);
