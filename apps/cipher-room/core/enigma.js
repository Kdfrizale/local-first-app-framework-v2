// The German Army and Air Force Enigma (three rotors), with the historical wirings.
import { ALPHA, clean, mod } from './letters.js';

export const ROTORS = {
  I: { wiring: 'EKMFLGDQVZNTOWYHXUSPAIBRCJ', notch: 'Q' },
  II: { wiring: 'AJDKSIRUXBLHWTMCQGZNPYFVOE', notch: 'E' },
  III: { wiring: 'BDFHJLCPRTXVZNYEIWGAKMUSQO', notch: 'V' },
  IV: { wiring: 'ESOVPZJAYQUIRHXLNFTGKDCMWB', notch: 'J' },
  V: { wiring: 'VZBRGITYUPSDNHLXAWMJQOFECK', notch: 'Z' },
};
export const REFLECTORS = { B: 'YRUHQSLDPXNGOKMIEBFZCWVJAT', C: 'FVPJIAOYEDRZXWGCTKUQSBNMHL' };

const codesOf = (s) => Uint8Array.from(s, (c) => c.charCodeAt(0) - 65);
const inverse = (w) => {
  const out = new Uint8Array(26);
  w.forEach((to, from) => (out[to] = from));
  return out;
};
export const WHEELS = Object.fromEntries(Object.entries(ROTORS).map(([k, v]) => [k, { fwd: codesOf(v.wiring), back: inverse(codesOf(v.wiring)), notch: v.notch.charCodeAt(0) - 65 }]));
export const UKW = { B: codesOf(REFLECTORS.B), C: codesOf(REFLECTORS.C) };

/** Plug pairs like "AV BS" as a swap table. Throws on a letter used twice. */
export function plugboard(pairs = '') {
  const map = Uint8Array.from({ length: 26 }, (_, i) => i);
  const used = new Set();
  for (const pair of String(pairs).toUpperCase().split(/[\s,]+/).filter(Boolean)) {
    if (!/^[A-Z]{2}$/.test(pair) || pair[0] === pair[1]) throw new Error(`"${pair}" is not a pair of two different letters.`);
    const [a, b] = [pair.charCodeAt(0) - 65, pair.charCodeAt(1) - 65];
    if (used.has(a) || used.has(b)) throw new Error('A letter can only take one plug.');
    used.add(a).add(b);
    [map[a], map[b]] = [b, a];
  }
  return map;
}

/** Move the wheels one key press. `pos` is [left, middle, right] window letters as 0..25. */
export function step(pos, names) {
  if (pos[1] === WHEELS[names[1]].notch) {
    // the "double step": the middle wheel carries the left one and moves again
    pos[0] = (pos[0] + 1) % 26;
    pos[1] = (pos[1] + 1) % 26;
  } else if (pos[2] === WHEELS[names[2]].notch) {
    pos[1] = (pos[1] + 1) % 26;
  }
  pos[2] = (pos[2] + 1) % 26;
  return pos;
}

const through = (table, c, offset) => mod(table[mod(c + offset)] - offset);

export function normalize(key = {}) {
  return {
    rotors: key.rotors ?? ['I', 'II', 'III'],
    reflector: key.reflector ?? 'B',
    rings: key.rings ?? [1, 1, 1],
    start: (clean(key.start ?? 'AAA') + 'AAA').slice(0, 3),
    plugs: key.plugs ?? '',
  };
}

export function machine(key) {
  const k = normalize(key);
  const board = plugboard(k.plugs);
  const wheels = k.rotors.map((name) => WHEELS[name]);
  const ukw = UKW[k.reflector];
  const rings = k.rings.map((r) => r - 1);
  const pos = [...k.start].map((c) => c.charCodeAt(0) - 65);

  /** Press one key. Returns the lit letter and every stop the current made. */
  function press(c) {
    step(pos, k.rotors);
    const path = [c];
    let x = board[c];
    path.push(x);
    for (let i = 2; i >= 0; i--) path.push((x = through(wheels[i].fwd, x, pos[i] - rings[i])));
    path.push((x = ukw[x]));
    for (let i = 0; i < 3; i++) path.push((x = through(wheels[i].back, x, pos[i] - rings[i])));
    path.push((x = board[x]));
    return { out: x, path };
  }
  return { press, window: () => pos.map((p) => ALPHA[p]).join('') };
}

/** Enigma is its own inverse: the same settings encrypt and decrypt. */
export function run(text, key) {
  const m = machine(key);
  let out = '';
  for (const ch of clean(text)) out += ALPHA[m.press(ch.charCodeAt(0) - 65).out];
  return out;
}
