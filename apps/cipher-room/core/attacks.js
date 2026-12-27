// The codebreakers. No AI and no peeking at the key: each one is a classic
// method, run as a generator so the screen can show it working and stop it.
import { ALPHA, ENGLISH, mod, num, chr, clean, counts, coincidence, chiSquare, toCodes, rng, shuffle } from './letters.js';
import { CIPHERS, AFFINE_A, ADFGX, squareOf, columnOrder, keyedAlphabet, inverseMod, decryptLayers } from './ciphers.js';

/* ---------- small key spaces: just try everything ---------- */

export function rankShifts(cipher, scorer) {
  return Array.from({ length: 26 }, (_, shift) => {
    const text = CIPHERS.caesar.decrypt(cipher, { shift });
    return { key: { shift }, text, score: scorer.text(text) };
  }).sort((a, b) => b.score - a.score);
}

export function rankAffine(cipher, scorer) {
  const out = [];
  for (const a of AFFINE_A) {
    for (let b = 0; b < 26; b++) {
      const text = CIPHERS.affine.decrypt(cipher, { a, b });
      out.push({ key: { a, b }, text, score: scorer.text(text) });
    }
  }
  return out.sort((x, y) => y.score - x.score);
}

/** Solve a x + b from two guesses: "cipher letter c1 stands for plain p1". */
export function solveAffine(p1, c1, p2, c2) {
  const inv = inverseMod(mod(num(p1) - num(p2)));
  if (inv === null) return null;
  const a = mod((num(c1) - num(c2)) * inv);
  if (!AFFINE_A.includes(a)) return null;
  return { a, b: mod(num(c1) - a * num(p1)) };
}

export function rankRails(cipher, scorer) {
  return Array.from({ length: 11 }, (_, i) => {
    const key = { rails: i + 2 };
    const text = CIPHERS.rail.decrypt(cipher, key);
    return { key, text, score: scorer.text(text) };
  }).sort((a, b) => b.score - a.score);
}

/* ---------- mixed alphabets: climb towards English ---------- */

// d[cipher code] = plain code. Keep any swap that reads better; when none does,
// shake the key a little and climb again.
function* climbMap(codes, start, scorer, { restarts = 30, random, fixed = new Set() }) {
  const out = new Uint8Array(codes.length);
  const score = (d) => {
    for (let i = 0; i < codes.length; i++) out[i] = d[codes[i]];
    return scorer.codes(out);
  };
  let top = { d: start.slice(), score: score(start) };
  let tried = 0;
  let found = 0;
  const readable = (codes.length - 3) * -4.5;
  // Stop once the same best answer keeps turning up and reads like English.
  for (let round = 0; round < restarts * (top.score > readable ? 1 : 5) && found < 4; round++) {
    const d = top.d.slice();
    if (round % 4 === 3) {
      // now and then start somewhere completely different
      for (let i = 25; i > 0; i--) {
        const j = Math.floor(random() * (i + 1));
        if (!fixed.has(i) && !fixed.has(j)) [d[i], d[j]] = [d[j], d[i]];
      }
    } else if (round) {
      const shakes = 2 + (round % 7);
      for (let k = 0; k < shakes; k++) {
        const i = Math.floor(random() * 26);
        const j = Math.floor(random() * 26);
        if (!fixed.has(i) && !fixed.has(j)) [d[i], d[j]] = [d[j], d[i]];
      }
    }
    let current = score(d);
    for (let improved = true; improved; ) {
      improved = false;
      for (let i = 0; i < 26; i++) {
        for (let j = i + 1; j < 26; j++) {
          if (fixed.has(i) || fixed.has(j)) continue;
          [d[i], d[j]] = [d[j], d[i]];
          const s = score(d);
          tried++;
          if (s > current + 1e-6) {
            current = s;
            improved = true;
          } else [d[i], d[j]] = [d[j], d[i]];
        }
        yield { tried, d, score: current, progress: Math.min(0.99, (round + i / 26) / restarts) };
      }
    }
    if (current > top.score + 1e-6) {
      top = { d: d.slice(), score: current };
      found = 1;
    } else if (current > top.score - 1e-6) found++;
  }
  return { ...top, tried };
}

const byFrequency = (values) => values.map((v, i) => [v, i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]).map((p) => p[1]);

function frequencyStart(codes) {
  const seen = new Array(26).fill(0);
  for (const c of codes) seen[c]++;
  const english = byFrequency(ENGLISH);
  const d = new Uint8Array(26);
  byFrequency(seen).forEach((c, rank) => (d[c] = english[rank]));
  return d;
}

export function alphabetFromMap(d) {
  const alphabet = new Array(26);
  d.forEach((p, c) => (alphabet[p] = ALPHA[c]));
  return alphabet.join('');
}

export function* breakSubstitution(cipher, scorer, { restarts = 30, known = {} } = {}) {
  const codes = toCodes(cipher);
  const start = frequencyStart(codes);
  // Letters the solver has already settled stay where they are.
  const fixed = new Set();
  for (const [c, p] of Object.entries(known)) {
    const at = num(c);
    const holder = start.indexOf(num(p));
    [start[holder], start[at]] = [start[at], start[holder]];
    fixed.add(at);
  }
  const run = climbMap(codes, start, scorer, { restarts, random: rng(cipher.slice(0, 40)), fixed });
  let step;
  while (!(step = run.next()).done) {
    const { tried, d, score, progress } = step.value;
    const key = { alphabet: alphabetFromMap(d) };
    yield { tried, progress, key, score, get text() { return CIPHERS.substitution.decrypt(cipher, key); } };
  }
  const key = { alphabet: alphabetFromMap(step.value.d) };
  return { key, text: CIPHERS.substitution.decrypt(cipher, key), score: step.value.score, tried: step.value.tried };
}

/* ---------- homophones: many numbers per letter ---------- */

export function* breakHomophonic(cipher, scorer, { iterations = 1200000, restarts = 3 } = {}) {
  const tokens = cipher.match(/\d\d/g) ?? [];
  const symbols = [...new Set(tokens)];
  const codes = tokens.map((t) => symbols.indexOf(t));
  const n = codes.length;
  const where = symbols.map(() => []);
  codes.forEach((s, i) => where[s].push(i));
  const out = new Uint8Array(n);
  const have = new Array(26).fill(0);
  const want = ENGLISH.map((f) => f * n);
  const random = rng(`h:${n}:${symbols.length}`);
  const uses = where.map((w) => w.length);
  let top = null;
  let tried = 0;
  const text = (map) => Array.from(codes, (s) => ALPHA[map[s]]).join('');
  const asKey = (map) => ({ map: Object.fromEntries(symbols.map((s, i) => [s, ALPHA[map[i]]])) });
  for (let r = 0; r < restarts; r++) {
    // Start with letters handed out in proportion to how common they are.
    const map = new Uint8Array(symbols.length);
    const bag = ENGLISH.flatMap((f, i) => new Array(Math.max(1, Math.round(f * symbols.length))).fill(i));
    shuffle(bag, random);
    symbols.forEach((_, i) => (map[i] = bag[i % bag.length]));
    have.fill(0);
    codes.forEach((s, i) => {
      out[i] = map[s];
      have[map[s]]++;
    });
    const fit = () => {
      // Without this pull towards normal letter counts, everything turns into THE.
      let penalty = 0;
      for (let i = 0; i < 26; i++) penalty += Math.abs(have[i] - want[i]);
      return scorer.codes(out) - penalty * 1.2;
    };
    const set = (s, letter) => {
      have[map[s]] -= uses[s];
      have[letter] += uses[s];
      map[s] = letter;
      for (const i of where[s]) out[i] = letter;
    };
    let current = fit();
    const t0 = Math.max(6, n / 40);
    for (let i = 0; i < iterations; i++) {
      const temperature = t0 * (1 - i / iterations) + 0.15;
      const a = Math.floor(random() * symbols.length);
      const old = map[a];
      let b = -1;
      if (random() < 0.5) {
        set(a, Math.floor(random() * 26));
      } else {
        b = Math.floor(random() * symbols.length);
        const other = map[b];
        set(a, other);
        set(b, old);
      }
      const s = fit();
      tried++;
      if (s > current || random() < Math.exp((s - current) / temperature)) current = s;
      else {
        if (b >= 0) set(b, map[a]);
        set(a, old);
      }
      if (!top || current > top.score) {
        if (!top || current > top.score + 1 || i % 50 === 0) top = { score: current, map: map.slice() };
      }
      if (i % 2000 === 0) yield { tried, progress: (r + i / iterations) / restarts, score: top.score, key: asKey(top.map), text: text(top.map) };
    }
    if (top.score > (n - 3) * -4.4) break; // reads like English already
  }
  // Finish by whole words: change one number at a time while the words get cheaper.
  if (scorer.words) {
    const map = top.map.slice();
    const judge = () => {
      const t = text(map);
      return scorer.words(t) - scorer.text(t) * 0.6;
    };
    let cost = judge();
    for (let pass = 0, improved = true; improved && pass < 4; pass++) {
      improved = false;
      for (let a = 0; a < symbols.length; a++) {
        let keep = map[a];
        for (let letter = 0; letter < 26; letter++) {
          if (letter === keep) continue;
          map[a] = letter;
          const c = judge();
          tried++;
          if (c < cost - 1e-6) [cost, keep, improved] = [c, letter, true];
        }
        map[a] = keep;
        yield { tried, progress: 0.95, score: top.score, key: asKey(map), text: text(map) };
      }
    }
    top = { map, score: top.score };
  }
  return { key: asKey(top.map), text: text(top.map), score: top.score, tried };
}

/* ---------- repeating keys ---------- */

/** Average coincidence of each column, for key lengths 1..max. English is ~0.066. */
export function periods(cipher, max = 16) {
  return Array.from({ length: Math.min(max, Math.floor(cipher.length / 2)) }, (_, i) => {
    const period = i + 1;
    let sum = 0;
    for (let col = 0; col < period; col++) sum += coincidence(column(cipher, col, period));
    return { period, ic: sum / period };
  });
}
export const column = (text, col, period) => {
  const out = [];
  for (let i = col; i < text.length; i += period) out.push(text[i]);
  return out;
};

/** Kasiski's trick: repeated groups, and how far apart they landed. */
export function repeats(cipher, size = 3) {
  const seen = new Map();
  for (let i = 0; i + size <= cipher.length; i++) {
    const piece = cipher.slice(i, i + size);
    if (!seen.has(piece)) seen.set(piece, []);
    seen.get(piece).push(i);
  }
  const found = [...seen].filter(([, at]) => at.length > 1).map(([piece, at]) => ({ piece, at, gaps: at.slice(1).map((p, i) => p - at[i]) }));
  const factors = {};
  for (let f = 2; f <= 16; f++) factors[f] = found.reduce((n, r) => n + r.gaps.filter((g) => g % f === 0).length, 0);
  return { found: found.sort((a, b) => b.at.length - a.at.length || a.at[0] - b.at[0]), factors };
}

/** The key letter for one column that makes its counts look most like English. */
export function bestShift(cipher, col, period, alphabet = '') {
  const table = alphabet ? keyedAlphabet(alphabet) : ALPHA;
  const letters = column(cipher, col, period);
  let found = { shift: 0, chi: Infinity };
  for (let shift = 0; shift < 26; shift++) {
    const plain = letters.map((c) => table[mod(table.indexOf(c) - shift)]).join('');
    const chi = chiSquare(counts(plain), letters.length);
    if (chi < found.chi) found = { shift, chi };
  }
  return { letter: table[found.shift], chi: found.chi };
}

function* climbWord(cipher, scorer, start, decrypt, state) {
  let word = start;
  let score = scorer.text(decrypt(word));
  for (let improved = true; improved; ) {
    improved = false;
    for (let i = 0; i < word.length; i++) {
      for (const letter of ALPHA) {
        const next = word.slice(0, i) + letter + word.slice(i + 1);
        const s = scorer.text(decrypt(next));
        state.tried++;
        if (s > score + 1e-6) [word, score, improved] = [next, s, true];
      }
      yield { word, score };
    }
  }
  return { word, score };
}

function* breakKeyed(cipher, scorer, { lengths, starts, decrypt, toKey }) {
  const state = { tried: 0 };
  let top = null;
  for (const [n, length] of lengths.entries()) {
    for (const start of starts(length)) {
      const run = climbWord(cipher, scorer, start, decrypt, state);
      let step;
      while (!(step = run.next()).done) {
        const shown = top ?? step.value;
        yield { tried: state.tried, progress: n / lengths.length, score: shown.score, key: toKey(shown.word), text: decrypt(shown.word) };
      }
      // A longer key can always bend a few letters into place, so it must earn it.
      const judged = step.value.score - length * 2.2;
      if (!top || judged > top.judged) top = { ...step.value, judged };
    }
  }
  return { key: toKey(top.word), text: decrypt(top.word), score: top.score, tried: state.tried };
}

export function breakVigenere(cipher, scorer, { alphabet = '', maxPeriod = 20, lengths } = {}) {
  const toKey = (key) => (alphabet ? { key, alphabet } : { key });
  const max = Math.min(maxPeriod, Math.max(1, Math.floor(cipher.length / 4)));
  return breakKeyed(cipher, scorer, {
    lengths: lengths ?? Array.from({ length: max }, (_, i) => i + 1),
    starts: (length) => {
      const chi = Array.from({ length }, (_, col) => bestShift(cipher, col, length, alphabet).letter).join('');
      return [chi, 'E'.repeat(length)];
    },
    decrypt: (word) => CIPHERS.vigenere.decrypt(cipher, toKey(word)),
    toKey,
  });
}

export function breakAutokey(cipher, scorer, { max = 12 } = {}) {
  return breakKeyed(cipher, scorer, {
    lengths: Array.from({ length: max }, (_, i) => i + 1),
    starts: (length) => ['A'.repeat(length), 'E'.repeat(length), 'S'.repeat(length)],
    decrypt: (key) => CIPHERS.autokey.decrypt(cipher, { key }),
    toKey: (key) => ({ key }),
  });
}

/* ---------- transposition ---------- */

function* permutations(n) {
  const a = Array.from({ length: n }, (_, i) => i);
  const c = new Array(n).fill(0);
  yield a;
  for (let i = 1; i < n; ) {
    if (c[i] < i) {
      const j = i % 2 ? c[i] : 0;
      [a[i], a[j]] = [a[j], a[i]];
      yield a;
      c[i]++;
      i = 1;
    } else c[i++] = 0;
  }
}

export function* breakColumnar(cipher, scorer, { maxWidth = 9 } = {}) {
  const random = rng(`c:${cipher.slice(0, 40)}`);
  let top = { score: -Infinity };
  let tried = 0;
  const near = []; // the best few, to be judged by whole words at the end
  const consider = (order) => {
    const key = { order: [...order] };
    const text = CIPHERS.columnar.decrypt(cipher, key);
    const score = scorer.text(text);
    tried++;
    if (score > top.score) top = { key, text, score };
    if ((near.length < 24 || score > near[near.length - 1].score) && !near.some((n) => n.text === text)) {
      near.push({ key, text, score });
      near.sort((a, b) => b.score - a.score);
      if (near.length > 24) near.pop();
    }
    return score;
  };
  const widths = maxWidth - 1;
  for (let w = 2; w <= maxWidth; w++) {
    if (w <= 7) {
      for (const order of permutations(w)) {
        consider(order);
        if (tried % 200 === 0) yield { ...top, tried, progress: (w - 2) / widths };
      }
    } else {
      for (let r = 0; r < 8; r++) {
        let order = shuffle(Array.from({ length: w }, (_, i) => i), random);
        let score = consider(order);
        for (let i = 0; i < 1500; i++) {
          const next = CIPHERS.columnar.mutate({ order }, random).order;
          const s = consider(next);
          if (s >= score) [order, score] = [next, s];
          if (tried % 200 === 0) yield { ...top, tried, progress: (w - 2 + r / 8) / widths };
        }
      }
    }
  }
  return { ...wordiest(near, scorer), tried };
}

// Four-letter groups barely see where a text starts and stops, so near ties are
// settled by which one splits into real words most cheaply.
function wordiest(candidates, scorer) {
  if (!scorer.words) return candidates[0];
  const judge = (c) => c.score - scorer.words(c.text) * 0.3;
  return candidates.reduce((a, b) => (judge(b) > judge(a) ? b : a));
}

/** When a repeating key sits underneath: the right order brings back its rhythm. */
export function* breakRhythm(cipher, scorer, { maxWidth = 8 } = {}) {
  const promising = [];
  let tried = 0;
  for (let w = 2; w <= maxWidth; w++) {
    for (const order of permutations(w)) {
      const text = CIPHERS.columnar.decrypt(cipher, { order });
      const rhythm = Math.max(...periods(text, 8).slice(1).map((p) => p.ic - p.period * 0.0004));
      tried++;
      if (promising.length < 150 || rhythm > promising[promising.length - 1].rhythm) {
        promising.push({ rhythm, order: [...order], text });
        promising.sort((a, b) => b.rhythm - a.rhythm);
        if (promising.length > 150) promising.pop();
      }
      if (tried % 200 === 0) yield { tried, progress: ((w - 2) / (maxWidth - 1)) * 0.6, text: '' };
    }
  }
  // Rhythm alone can be fooled by luck, so undo the simple shifts and see which one reads.
  let top = { score: -Infinity };
  for (const [i, c] of promising.entries()) {
    for (let length = 2; length <= 8; length++) {
      const key = Array.from({ length }, (_, col) => bestShift(c.text, col, length).letter).join('');
      const score = scorer.text(CIPHERS.vigenere.decrypt(c.text, { key })) - length * 2.2;
      tried++;
      if (score > top.score) top = { score, key: { order: c.order }, text: c.text };
    }
    yield { tried, progress: 0.6 + (0.4 * i) / promising.length, text: '' };
  }
  return { ...top, tried };
}

/* ---------- Playfair: reshape the square while it cools ---------- */

export function playfairDecoder(cipher) {
  const codes = toCodes(cipher.replaceAll('J', 'I').slice(0, cipher.length - (cipher.length % 2)));
  const out = new Uint8Array(codes.length);
  const at = new Uint8Array(26);
  const sq = new Uint8Array(25);
  return (square) => {
    for (let i = 0; i < 25; i++) {
      sq[i] = square.charCodeAt(i) - 65;
      at[sq[i]] = i;
    }
    for (let i = 0; i < codes.length; i += 2) {
      const a = at[codes[i]];
      const b = at[codes[i + 1]];
      const r1 = (a / 5) | 0;
      const r2 = (b / 5) | 0;
      const c1 = a - r1 * 5;
      const c2 = b - r2 * 5;
      if (r1 === r2) {
        out[i] = sq[r1 * 5 + ((c1 + 4) % 5)];
        out[i + 1] = sq[r2 * 5 + ((c2 + 4) % 5)];
      } else if (c1 === c2) {
        out[i] = sq[((r1 + 4) % 5) * 5 + c1];
        out[i + 1] = sq[((r2 + 4) % 5) * 5 + c2];
      } else {
        out[i] = sq[r1 * 5 + c2];
        out[i + 1] = sq[r2 * 5 + c1];
      }
    }
    return out;
  };
}

export function* breakPlayfair(cipher, scorer, { restarts = 12, perStep = 3000, seed = 1 } = {}) {
  const decode = playfairDecoder(cipher);
  const random = rng(`p:${seed}:${cipher.slice(0, 40)}`);
  let top = { score: -Infinity };
  let tried = 0;
  const n = cipher.length;
  const t0 = Math.max(8, 10 + 0.087 * (n - 84));
  const done = (s) => ({ key: { key: s }, text: CIPHERS.playfair.decrypt(cipher, { key: s }), score: top.score, tried });
  // Good enough to stop: reads about as well as ordinary English.
  const enough = (n - 3) * -4.55;
  for (let r = 0; r < restarts; r++) {
    let square = r % 3 === 2 && top.square ? top.square : CIPHERS.playfair.random(random).key;
    let score = scorer.codes(decode(square));
    let local = { square, score };
    for (let t = t0, step = 0; t > 0.1; t *= 0.93, step++) {
      for (let i = 0; i < perStep; i++) {
        const next = CIPHERS.playfair.mutate({ key: square }, random).key;
        const s = scorer.codes(decode(next));
        tried++;
        const d = s - score;
        if (d > 0 || random() < Math.exp(d / (t * 0.45))) {
          square = next;
          score = s;
          if (s > local.score) local = { square, score };
        }
        if (i % 500 === 499) {
          if (local.score > top.score) top = { square: local.square, score: local.score };
          yield { ...done(top.square), progress: (r + Math.min(1, step / 70)) / restarts };
        }
      }
    }
    if (local.score > top.score) top = { square: local.square, score: local.score };
    if (top.score > enough) break;
  }
  return done(top.square);
}

/* ---------- Hill: each row of the matrix can be attacked on its own ---------- */

export function* breakHill(cipher, scorer, { crib = '', offset = 0 } = {}) {
  const codes = toCodes(cipher.slice(0, cipher.length - (cipher.length % 2)));
  const pairs = codes.length / 2;
  const rows = [[], []];
  const known = clean(crib);
  let tried = 0;
  for (let which = 0; which < 2; which++) {
    for (let a = 0; a < 26; a++) {
      for (let b = 0; b < 26; b++) {
        const seen = new Array(26).fill(0);
        for (let i = 0; i < pairs; i++) seen[(a * codes[2 * i] + b * codes[2 * i + 1]) % 26]++;
        tried++;
        let fits = true;
        for (let i = 0; i < known.length && fits; i++) {
          const at = offset + i;
          if (at % 2 !== which || at >= codes.length) continue;
          const j = at - which;
          fits = (a * codes[j] + b * codes[j + 1]) % 26 === num(known[i]);
        }
        if (fits) rows[which].push({ a, b, chi: chiSquare(seen, pairs) });
      }
      yield { tried, progress: (which + a / 26) / 3, text: '', score: -Infinity };
    }
    rows[which].sort((x, y) => x.chi - y.chi);
  }
  let top = { score: -Infinity };
  for (const first of rows[0].slice(0, 40)) {
    for (const second of rows[1].slice(0, 40)) {
      const inverse = [first.a, first.b, second.a, second.b];
      const det = inverseMod(mod(inverse[0] * inverse[3] - inverse[1] * inverse[2]));
      if (det === null) continue;
      const m = [mod(det * inverse[3]), mod(-det * inverse[1]), mod(-det * inverse[2]), mod(det * inverse[0])];
      const text = CIPHERS.hill.decrypt(cipher, { m });
      const score = scorer.text(text);
      tried++;
      if (score > top.score) top = { key: { m }, text, score };
    }
    yield { ...top, tried, progress: 0.8 };
  }
  return { ...top, tried };
}

/* ---------- Polybius: pairs are just letters in disguise ---------- */

export function pairSymbols(cipher) {
  let out = '';
  for (let i = 0; i + 1 < cipher.length; i += 2) out += chr(Math.max(0, ADFGX.indexOf(cipher[i])) * 5 + Math.max(0, ADFGX.indexOf(cipher[i + 1])));
  return out;
}

export function* breakPolybius(cipher, scorer) {
  const symbols = pairSymbols(cipher);
  const run = breakSubstitution(symbols, scorer);
  const toKey = (alphabet) => {
    const square = new Array(25).fill('');
    for (let p = 0; p < 26; p++) {
      const s = num(alphabet[p]);
      if (s < 25 && p !== 9) square[s] = ALPHA[p];
    }
    const spare = [...squareOf('')].filter((c) => !square.includes(c));
    return { key: square.map((c) => c || spare.shift()).join('') };
  };
  const show = (v) => {
    const key = toKey(v.key.alphabet);
    return { tried: v.tried, progress: v.progress, score: v.score, key, text: CIPHERS.polybius.decrypt(cipher, key) };
  };
  let step;
  while (!(step = run.next()).done) yield show(step.value);
  return show(step.value);
}

/** ADFGX-style: find the column order that makes the pairs uneven, then solve the pairs. */
export function* breakPairsAndColumns(cipher, scorer, { maxWidth = 8 } = {}) {
  const candidates = [];
  let tried = 0;
  for (let w = 2; w <= maxWidth; w++) {
    for (const order of permutations(w)) {
      const text = CIPHERS.columnar.decrypt(cipher, { order });
      const ic = coincidence(text.match(/../g) ?? []);
      tried++;
      if (candidates.length < 60 || ic > candidates[candidates.length - 1].ic) {
        candidates.push({ order: [...order], ic, text });
        candidates.sort((a, b) => b.ic - a.ic);
        if (candidates.length > 60) candidates.pop();
      }
      if (tried % 500 === 0) yield { tried, progress: ((w - 2) / maxWidth) * 0.5, text: '', score: -Infinity };
    }
  }
  // Orders that only shuffle whole pairs around tie on that count; reading decides.
  let top = { score: -Infinity };
  const tries = candidates.slice(0, 24);
  for (const [i, c] of tries.entries()) {
    const run = breakSubstitution(pairSymbols(c.text), scorer, { restarts: 6 });
    let step;
    while (!(step = run.next()).done) yield { tried: tried + step.value.tried, progress: 0.5 + i / tries.length / 2, text: top.text ?? '', score: top.score };
    tried += step.value.tried;
    if (step.value.score > top.score) top = { score: step.value.score, order: c.order, symbols: c.text, text: step.value.text };
  }
  const run = breakPolybius(top.symbols, scorer);
  let step;
  while (!(step = run.next()).done) yield { tried: tried + step.value.tried, progress: 0.98, text: step.value.text, score: step.value.score };
  return { keys: [step.value.key, { order: top.order }], text: step.value.text, score: step.value.score, tried: tried + step.value.tried };
}

/* ---------- anything stacked: turn every key at once ---------- */

export function* breakStack(cipher, layers, scorer, { iterations = 25000, restarts = 8, seed = 7 } = {}) {
  const random = rng(`s:${seed}:${cipher.slice(0, 40)}`);
  const start = () => layers.map((l) => {
    const c = CIPHERS[l.type];
    // The attacker knows the design and the key lengths, not the keys.
    return { type: l.type, key: c.random(random, l.key) };
  });
  const read = (keys) => decryptLayers(cipher, keys);
  let top = { score: -Infinity };
  let tried = 0;
  const probe = read(start());
  const t0 = Math.max(6, probe.length / 18);
  const enough = (probe.length - 3) * -4.5;
  const result = () => ({ keys: top.state.map((l) => l.key), text: read(top.state), score: top.score, tried });
  for (let r = 0; r < restarts; r++) {
    let state = start();
    let score = scorer.text(read(state));
    for (let i = 0; i < iterations; i++) {
      const at = Math.floor(random() * state.length);
      const next = state.slice();
      next[at] = { type: state[at].type, key: CIPHERS[state[at].type].mutate(state[at].key, random) };
      const s = scorer.text(read(next));
      tried++;
      const t = t0 * (1 - i / iterations) ** 2 + 0.2;
      if (s > score || random() < Math.exp((s - score) / t)) [state, score] = [next, s];
      if (score > top.score) top = { state, score };
      if (i % 300 === 0) yield { ...result(), progress: (r + i / iterations) / restarts };
    }
    if (top.score > enough) break;
  }
  return result();
}

export { keyedAlphabet, columnOrder };
