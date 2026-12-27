// What a design costs the people using it, and how much of a reading is real
// words. Both are rough guides for play, not science, and the screen says so.
import { keyedAlphabet, squareOf, columnOrder } from './ciphers.js';
import { clean, counts, coincidence, num, ALPHA } from './letters.js';

/** The shortest word that would rebuild this mixed alphabet or square. */
function wordBehind(target, build) {
  for (let n = 0; n <= target.length; n++) if (build(target.slice(0, n)) === target) return Math.max(1, n);
  return target.length;
}

const COSTS = {
  // [letters two people must share and keep secret, hand steps for each letter]
  caesar: () => [1, 1],
  affine: () => [2, 3],
  substitution: (k) => [wordBehind(k.alphabet, keyedAlphabet), 1],
  vigenere: (k) => [(clean(k.key).length || 1) + clean(k.alphabet ?? '').length, 2],
  autokey: (k) => [clean(k.key).length || 1, 2],
  playfair: (k) => [wordBehind(squareOf(k.key), squareOf), 3],
  polybius: (k) => [wordBehind(squareOf(k.key), squareOf), 1],
  rail: () => [1, 1],
  columnar: (k) => [columnOrder(k).length, 1],
  homophonic: () => [100, 1], // a table of a hundred numbers
  hill: () => [4, 6],
  otp: (k, length) => [length, 2],
  enigma: (k) => [9 + clean(k.plugs ?? '').length, 1], // a key sheet, and a machine
};

/** { secret, work, growth, machine }: what using these locks takes. */
export function costs(layers, length) {
  let secret = 0;
  let work = 0;
  let growth = 1;
  for (const { type, key } of layers) {
    const [s, w] = COSTS[type](key, length);
    secret += s;
    work += w * growth; // later locks work on a longer text
    if (type === 'polybius' || type === 'homophonic') growth *= 2;
  }
  return { secret, work, growth, machine: layers.some((l) => l.type === 'enigma') };
}

/**
 * Split a reading into words and mark the ones worth lighting up. Returns
 * { words: [[word, real]], count, share } where share is the part of the
 * letters that sits in real words: about 0.9 for English, near 0 for noise.
 */
export function readWords(text, space) {
  const words = space.split(text).words.map((w) => {
    const rank = space.rank(w);
    const real = rank !== undefined && (w.length >= 5 || (w.length === 4 && rank < 6000) || (w.length >= 2 && rank < 150));
    return [w, real];
  });
  const good = words.filter(([, real]) => real);
  return { words, count: good.length, share: good.reduce((n, [w]) => n + w.length, 0) / (text.length || 1) };
}

export const GOAL = 100; // letters that must stay secret

/** New bests from a design that held. Smaller is better, longer is better. */
export function better(record, { length, secret, work }) {
  if (length < GOAL) return { record, news: [] };
  const next = { ...record };
  const news = [];
  if (!(next.secret <= secret)) [next.secret, news[news.length]] = [secret, `smallest secret so far: ${secret}`];
  if (!(next.work <= work)) [next.work, news[news.length]] = [work, `least hand work so far: ${work}`];
  if (!(next.length >= length)) [next.length, news[news.length]] = [length, `longest message kept: ${length}`];
  return { record: next, news };
}

const realWord = (w, rank) => rank !== undefined && (w.length >= 5 || (w.length === 4 && rank < 6000) || (w.length === 3 && rank < 150));

/** A reading with gaps ('·'): real words inside the stretches filled in so far. */
export function readPartial(text, space) {
  const parts = [];
  for (const run of text.match(/[A-Z]+|[^A-Z]+/g) ?? []) {
    if (!/[A-Z]/.test(run)) parts.push([run, false]);
    else space.split(run).words.forEach((w, i) => {
      if (i) parts.push([' ', false]);
      parts.push([w, realWord(w, space.rank(w))]);
    });
  }
  return parts;
}

/**
 * What the letters placed so far say for and against themselves. `mean` is the
 * average log chance of the four-letter stretches that are completely filled in,
 * and `odd` lists stretches that English almost never has.
 */
export function evidence(text, scorer) {
  const times = (word) => text.split(word).length - 1;
  const odd = new Map();
  let sum = 0;
  let seen = 0;
  for (let i = 0; i + 4 <= text.length; i++) {
    const four = text.slice(i, i + 4);
    if (!/^[A-Z]{4}$/.test(four)) continue;
    const chance = scorer.text(four);
    sum += chance;
    seen++;
    if (chance < -8) odd.set(four, (odd.get(four) ?? 0) + 1);
  }
  const bad = [...odd.values()].reduce((a, b) => a + b, 0);
  return {
    filled: text.replace(/[^A-Z]/g, '').length,
    total: text.length,
    the: times('THE'),
    and: times('AND'),
    seen,
    mean: seen >= 5 ? sum / seen : null,
    doubt: seen >= 5 && bad / seen > 0.06,
    odd: [...odd].sort((a, b) => b[1] - a[1]).slice(0, 2),
  };
}

const LOCKS = { shift: 'Slid along the alphabet', swap: 'Swapped letter for letter', move: 'Only moved around', key: 'A repeating key' };
export const LOCK_NAMES = Object.entries(LOCKS);

/** What the counts of an unknown message say against a wrong call. */
export function against(guess, answer, text) {
  const seen = counts(text);
  const top = [...ALPHA].sort((a, b) => seen[num(b)] - seen[num(a)]).slice(0, 2).join(' and ');
  const match = coincidence([...text]).toFixed(3);
  if (guess === 'move') return `Moving letters leaves the counts alone, so E and T would still stand tall. Here the commonest letters are ${top}${answer === 'key' ? ', and every bar is flatter than English' : ''}.`;
  if (guess === 'shift') return answer === 'move' ? 'These bars already sit close to the dots without any slide, so nothing was shifted.' : 'A shift slides the whole English shape along unchanged. None of the 25 slides of these bars fits the dots.';
  if (guess === 'swap') return answer === 'move' ? 'Swapping letters would put the tall bars on unusual letters. Here they are where English puts them.' : `One fixed swap keeps English’s lumpy shape, a match score near 0.067. Here it is only ${match}.`;
  return `A repeating key mixes several alphabets and flattens the bars, sinking the match score towards 0.04. Here it is ${match}.`;
}
