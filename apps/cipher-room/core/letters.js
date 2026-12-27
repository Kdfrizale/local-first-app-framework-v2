// Letters, English statistics and the scorer every codebreaker here relies on.

export const ALPHA = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
export const mod = (n, m = 26) => ((n % m) + m) % m;
export const num = (ch) => ch.charCodeAt(0) - 65;
export const chr = (n) => ALPHA[mod(n)];

/** A to Z only, accents folded. This is what the old cipher clerks did by hand. */
export const clean = (text) => String(text ?? '').normalize('NFKD').toUpperCase().replace(/[^A-Z]/g, '');

export const groups = (text, n = 5) => text.match(new RegExp(`.{1,${n}}`, 'g'))?.join(' ') ?? '';

/** Letter frequencies of everyday English, counted from the word list used here. */
export const ENGLISH = [0.08207, 0.01578, 0.02925, 0.03686, 0.12033, 0.02191, 0.02136, 0.05076, 0.07375, 0.00217, 0.00872, 0.04141, 0.02544, 0.07052, 0.07939, 0.01987, 0.00084, 0.05986, 0.06395, 0.0928, 0.02906, 0.01058, 0.01993, 0.00184, 0.0208, 0.00078];

export function counts(text) {
  const out = new Array(26).fill(0);
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i) - 65;
    if (c >= 0 && c < 26) out[c]++;
  }
  return out;
}

/** Index of coincidence of a list of symbols: the chance two picked at random match. */
export function coincidence(items) {
  const seen = new Map();
  for (const item of items) seen.set(item, (seen.get(item) ?? 0) + 1);
  let same = 0;
  for (const n of seen.values()) same += n * (n - 1);
  return items.length > 1 ? same / (items.length * (items.length - 1)) : 0;
}

/** How far letter counts are from English. Smaller is closer. */
export function chiSquare(letterCounts, total) {
  let sum = 0;
  for (let i = 0; i < 26; i++) {
    const expected = ENGLISH[i] * total;
    sum += (letterCounts[i] - expected) ** 2 / expected;
  }
  return sum;
}

export const toCodes = (text) => Uint8Array.from(text, (ch) => ch.charCodeAt(0) - 65);

// Four-letter-group statistics: data/quad.bin holds one byte per possible group,
// the log10 of its probability squeezed into 0..255.
const LO = -8.948522772645566;
const HI = -2.4934493967244418;

export function makeScorer(bytes) {
  if (bytes.length !== 26 ** 4) throw new Error('The letter statistics file is damaged.');
  const table = new Float32Array(bytes.length);
  for (let i = 0; i < bytes.length; i++) table[i] = LO + (bytes[i] / 255) * (HI - LO);
  /** Sum of log probabilities over codes 0..25. Higher reads more like English. */
  function codes(a, length = a.length) {
    let sum = 0;
    for (let i = 3; i < length; i++) sum += table[a[i - 3] * 17576 + a[i - 2] * 676 + a[i - 1] * 26 + a[i]];
    return sum;
  }
  const text = (s) => codes(toCodes(s));
  /** Average per group: about -4.2 for English, below -6.5 for noise. */
  const mean = (s) => (s.length > 3 ? text(s) / (s.length - 3) : -9);
  return { codes, text, mean };
}

/** Put the spaces back into solved text, using word frequencies. */
export function makeSpacer(wordList) {
  const rank = new Map(wordList.map((w, i) => [w, i]));
  // Zipf: a word's cost grows with its place in the list.
  const cost = (w) => (rank.has(w) ? Math.log((rank.get(w) + 1) * Math.log(wordList.length)) : w.length === 1 ? 14 : 9 + 3.6 * w.length);
  function split(text) {
    const best = [0];
    const from = [0];
    for (let i = 1; i <= text.length; i++) {
      best[i] = Infinity;
      for (let j = Math.max(0, i - 18); j < i; j++) {
        const c = best[j] + cost(text.slice(j, i));
        if (c < best[i]) [best[i], from[i]] = [c, j];
      }
    }
    const words = [];
    for (let i = text.length; i > 0; i = from[i]) words.unshift(text.slice(from[i], i));
    return { words, cost: best[text.length] };
  }
  const space = (text) => split(text).words.join(' ');
  space.cost = (text) => split(text).cost;
  space.split = split;
  space.rank = (word) => rank.get(word);
  return space;
}

/** Small repeatable random numbers, so a key word always gives the same result. */
export function rng(seed) {
  let a = typeof seed === 'number' ? seed >>> 0 : [...String(seed)].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0, 2166136261);
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffle(list, random) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

/** How much of `truth` a guess got, forgiving a few letters' slip at the start. */
export function recovered(guess, truth, slack = 8) {
  let top = agreement(guess, truth);
  for (let k = 1; k <= slack && top < 0.99; k++) {
    top = Math.max(top, agreement(guess.slice(k), truth) - k / truth.length, agreement(guess, truth.slice(k)) - k / truth.length);
  }
  return top;
}

/** Share of positions where two strings agree. */
export function agreement(a, b) {
  const n = Math.max(a.length, b.length);
  if (!n) return 0;
  let same = 0;
  for (let i = 0; i < n; i++) if (a[i] === b[i]) same++;
  return same / n;
}

/** A strip of alphabet laid under the message: slid along, or turned over first. */
export const mirrorRead = (text, { flip, at }) => text.replace(/[A-Z]/g, (c) => chr(flip ? at - num(c) : at + num(c)));
