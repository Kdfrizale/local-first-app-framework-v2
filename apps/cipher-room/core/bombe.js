// The Turing-Welchman bombe, as a program. Guess a piece of the message (a crib),
// and for every wheel order and start position ask: can ANY plugboard turn these
// cipher letters into those plain ones? Almost always the guess contradicts
// itself. The few places where it does not are the "stops".
// Ring settings are taken to be 01 01 01, as in the challenges here.
import { clean, toCodes } from './letters.js';
import { WHEELS, UKW, step, run } from './enigma.js';

/** Where the crib can sit: Enigma never turns a letter into itself. */
export function possiblePlaces(cipher, crib) {
  const out = [];
  for (let at = 0; at + crib.length <= cipher.length; at++) {
    let fits = true;
    for (let i = 0; i < crib.length && fits; i++) fits = cipher[at + i] !== crib[i];
    out.push({ at, fits });
  }
  return out;
}

/** The menu: letters joined wherever the crib pairs them, numbered by position. */
export function menu(cipher, crib, at = 0) {
  const edges = [...crib].map((p, i) => ({ a: p, b: cipher[at + i], i }));
  const parent = {};
  const find = (x) => (parent[x] === x ? x : (parent[x] = find(parent[x])));
  const degree = {};
  let loops = 0;
  for (const { a, b } of edges) {
    parent[a] ??= a;
    parent[b] ??= b;
    degree[a] = (degree[a] ?? 0) + 1;
    degree[b] = (degree[b] ?? 0) + 1;
    if (find(a) === find(b)) loops++;
    else parent[find(a)] = find(b);
  }
  // Test where the most wires meet, inside the biggest connected part.
  const size = {};
  for (const x of Object.keys(degree)) size[find(x)] = (size[find(x)] ?? 0) + degree[x];
  const test = Object.keys(degree).sort((x, y) => size[find(y)] - size[find(x)] || degree[y] - degree[x])[0];
  return { edges, letters: Object.keys(degree).sort(), loops, test };
}

export function wheelOrders(set = ['I', 'II', 'III', 'IV', 'V']) {
  const out = [];
  for (const a of set) for (const b of set) for (const c of set) if (a !== b && a !== c && b !== c) out.push([a, b, c]);
  return out;
}

// The scrambler (wheels and reflector, no plugboard) at every window position.
function scramblers(names, reflector) {
  const [l, m, r] = names.map((n) => WHEELS[n]);
  const ukw = UKW[reflector];
  const table = new Uint8Array(17576 * 26);
  const pass = (t, c, o) => (t[(c + o) % 26] + 26 - o) % 26;
  let k = 0;
  for (let a = 0; a < 26; a++) {
    for (let b = 0; b < 26; b++) {
      for (let c = 0; c < 26; c++) {
        for (let x = 0; x < 26; x++) {
          let y = pass(r.fwd, x, c);
          y = pass(m.fwd, y, b);
          y = pass(l.fwd, y, a);
          y = ukw[y];
          y = pass(l.back, y, a);
          y = pass(m.back, y, b);
          table[k++] = pass(r.back, y, c);
        }
      }
    }
  }
  return table;
}

export function* bombe(cipherText, cribText, scorer, { at = 0, orders = wheelOrders(), reflector = 'B' } = {}) {
  const cipher = clean(cipherText);
  const crib = clean(cribText);
  const m = menu(cipher, crib, at);
  const test = m.test.charCodeAt(0) - 65;
  const links = Array.from({ length: 26 }, () => []);
  for (const { a, b, i } of m.edges) {
    const x = a.charCodeAt(0) - 65;
    const y = b.charCodeAt(0) - 65;
    links[x].push([y, i]);
    links[y].push([x, i]);
  }
  const live = new Uint8Array(676); // wire (letter, partner): "this letter is plugged to that one"
  const stack = new Int16Array(676);
  const where = new Int32Array(crib.length);
  let onTest = 0;
  const flood = (guess) => {
    live.fill(0);
    let top = 0;
    onTest = 0;
    const power = (letter, partner) => {
      const w = letter * 26 + partner;
      if (live[w]) return;
      live[w] = 1;
      stack[top++] = w;
      if (letter === test) onTest++;
    };
    power(test, guess);
    while (top && onTest < 26) {
      const w = stack[--top];
      const letter = (w / 26) | 0;
      const partner = w % 26;
      power(partner, letter); // Welchman's diagonal board: plugs work both ways
      for (const [other, i] of links[letter]) power(other, table[where[i] + partner]);
    }
  };
  let table;
  const stops = [];
  let checked = 0;
  const total = orders.length * 17576;
  const pos = [0, 0, 0];
  for (const names of orders) {
    table = scramblers(names, reflector);
    for (let start = 0; start < 17576; start++) {
      pos[0] = (start / 676) | 0;
      pos[1] = ((start / 26) | 0) % 26;
      pos[2] = start % 26;
      for (let k = 0; k < at; k++) step(pos, names);
      for (let i = 0; i < crib.length; i++) {
        step(pos, names);
        where[i] = (pos[0] * 676 + pos[1] * 26 + pos[2]) * 26;
      }
      checked++;
      flood(0);
      if (onTest < 26) {
        // Try each partner the current did not rule out.
        const lit = live.slice(test * 26, test * 26 + 26);
        const lively = onTest;
        const guesses = lively === 1 ? [0] : [...lit.keys()].filter((g) => !lit[g]);
        for (const guess of guesses) {
          flood(guess);
          const plugs = consistent(live);
          if (plugs) stops.push({ rotors: names, reflector, start: String.fromCharCode(65 + ((start / 676) | 0), 65 + (((start / 26) | 0) % 26), 65 + (start % 26)), plugs });
        }
      }
      if (checked % 400 === 0) yield { checked, total, progress: checked / total, stops: stops.length, wheels: names };
    }
  }
  // Fill in the plugs the crib never touched, and let English pick the winner.
  let top = null;
  const limit = stops.slice(0, 400);
  for (const [i, stop] of limit.entries()) {
    const done = completePlugs(cipher, stop, scorer, 4);
    if (!top || done.score > top.score) top = done;
    yield { checked: total, total, progress: 0.99, stops: stops.length, testing: i + 1, best: top };
  }
  if (top) top = completePlugs(cipher, top, scorer, 13);
  return { stops: stops.length, checked: total, best: top };
}

// A set of live wires is a believable plugboard only if no letter has two partners.
function consistent(live) {
  const map = new Int8Array(26).fill(-1);
  for (let a = 0; a < 26; a++) {
    for (let b = 0; b < 26; b++) {
      if (!live[a * 26 + b]) continue;
      if (map[a] >= 0) return null;
      map[a] = b;
    }
  }
  return map;
}

const plugText = (map) => {
  const out = [];
  map.forEach((b, a) => b > a && out.push(String.fromCharCode(65 + a, 65 + b)));
  return out.join(' ');
};

export function completePlugs(cipher, stop, scorer, rounds = 13) {
  const map = Array.from({ length: 26 }, (_, i) => i);
  const known = new Set();
  if (typeof stop.plugs === 'string') {
    for (const [a, b] of stop.plugs.split(' ').filter(Boolean)) {
      map[a.charCodeAt(0) - 65] = b.charCodeAt(0) - 65;
      map[b.charCodeAt(0) - 65] = a.charCodeAt(0) - 65;
    }
    stop.known?.forEach((k) => known.add(k));
  } else {
    stop.plugs.forEach((b, a) => {
      if (b < 0) return;
      map[a] = b;
      map[b] = a;
      known.add(a).add(b);
    });
  }
  const key = { rotors: stop.rotors, reflector: stop.reflector, rings: [1, 1, 1], start: stop.start };
  const codes = toCodes(cipher);
  // Scrambler for each letter once, then trying plugs is only table lookups.
  const table = scramblers(stop.rotors, stop.reflector);
  const pos = [...stop.start].map((c) => c.charCodeAt(0) - 65);
  const where = Array.from(codes, () => {
    step(pos, stop.rotors);
    return (pos[0] * 676 + pos[1] * 26 + pos[2]) * 26;
  });
  const out = new Uint8Array(codes.length);
  const score = () => {
    for (let i = 0; i < codes.length; i++) out[i] = map[table[where[i] + map[codes[i]]]];
    return scorer.codes(out);
  };
  let current = score();
  for (let r = 0; r < rounds; r++) {
    let move = null;
    for (let a = 0; a < 26; a++) {
      for (let b = a + 1; b < 26; b++) {
        if (known.has(a) || known.has(b) || map[a] !== a || map[b] !== b) continue;
        map[a] = b;
        map[b] = a;
        const s = score();
        if (s > current + 2) [current, move] = [s, [a, b]];
        map[a] = a;
        map[b] = b;
      }
    }
    if (!move) break;
    map[move[0]] = move[1];
    map[move[1]] = move[0];
  }
  const plugs = plugText(map);
  return { ...key, plugs, known: [...known], score: current, text: run(cipher, { ...key, plugs }) };
}
