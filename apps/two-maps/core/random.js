// Seeded numbers (mulberry32): integer arithmetic only, so a puzzle code makes
// the same temple on every phone.
export function makeRandom(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const randomInt = (rng, n) => Math.floor(rng() * n);
export const pick = (rng, list) => list[randomInt(rng, list.length)];
