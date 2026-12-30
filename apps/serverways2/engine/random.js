// Seeded randomness. Each cause (arrivals of one type, keys, sizes, routing, retries) has its own
// stream, so changing a design or a setting does not shift the draws of the others.
// Math.log and friends may differ in the last bit between browser engines: a seed reproduces a run
// within one engine, not necessarily across them.

export function mulberry32(seed) {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A stream named by its cause: adding a cause never moves another one. */
export function stream(seed, name) {
  let h = 0x811c9dc5 ^ Math.imul(seed | 0, 0x9e3779b1);
  for (let i = 0; i < name.length; i++) h = Math.imul(h ^ name.charCodeAt(i), 0x01000193);
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return mulberry32(h ^ (h >>> 16));
}

export function gauss(rng) {
  const u = Math.max(1e-9, rng()), v = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

export const exponential = (mean, rng) => -mean * Math.log(1 - rng());

/** Gamma(shape, 1) draw (Marsaglia and Tsang). Shape 1 is exponential, so arrivals are Poisson. */
export function gammaSample(shape, rng) {
  if (shape < 1) return gammaSample(shape + 1, rng) * Math.pow(rng(), 1 / shape);
  const d = shape - 1 / 3, c = 1 / Math.sqrt(9 * d);
  for (;;) {
    let x, v;
    do {
      const u1 = Math.max(1e-12, rng()), u2 = rng();
      x = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
      v = 1 + c * x;
    } while (v <= 0);
    v = v * v * v;
    const u = rng();
    if (u < 1 - 0.0331 * x * x * x * x) return d * v;
    if (Math.log(u) < 0.5 * x * x + d * (1 - v + Math.log(v))) return d * v;
  }
}

/** Exact discrete Zipf(s) over ranks 1..N: cumulative probabilities, built once per (N, s). */
const TABLES = new Map();
export function zipfTable(N, s) {
  const key = N + ':' + s;
  let cdf = TABLES.get(key);
  if (cdf) return cdf;
  cdf = new Float64Array(N);
  let acc = 0;
  for (let i = 1; i <= N; i++) { acc += Math.pow(i, -s); cdf[i - 1] = acc; }
  for (let i = 0; i < N; i++) cdf[i] /= acc;
  TABLES.set(key, cdf);
  return cdf;
}

/** Share of accesses that land in the top K of N Zipf-distributed pages. */
// Keys and database pages each ask for one table nearly every time: keeping it saves building its name.
let hitN, hitS, hitCdf, keyN, keyS, keyCdf;
export function zipfHit(K, N, s) {
  const n = Math.max(1, Math.round(N));
  if (n !== hitN || s !== hitS) { hitCdf = zipfTable(n, s); hitN = n; hitS = s; }
  const cdf = hitCdf;
  return cdf[Math.max(1, Math.min(Math.round(K), cdf.length)) - 1];
}

/** Key rank in 1..N for a uniform u: invert the cumulative table by binary search. */
export function zipfSample(u, N, s) {
  if (N !== keyN || s !== keyS) { keyCdf = zipfTable(N, s); keyN = N; keyS = s; }
  const cdf = keyCdf;
  let lo = 0, hi = cdf.length - 1;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (cdf[mid] < u) lo = mid + 1; else hi = mid; }
  return lo + 1;
}
