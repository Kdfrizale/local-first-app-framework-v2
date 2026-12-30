// Arrival times under a changing rate. A gamma renewal process runs in "expected arrivals": the next
// request comes when the rate, integrated over time, has grown by the drawn amount.

export function spikeMult(sc, sec) {
  const { at, dur, mult } = sc.spike;
  const x = (sec - at) / dur;
  return x < 0 || x > 1 ? 1 : 1 + (mult - 1) * Math.sin(Math.PI * x);
}

/** Integral of (multiplier - 1) from 0 to sec, for the half-sine spike. */
function extra(sc, sec) {
  const { at, dur, mult } = sc.spike;
  const x = Math.min(1, Math.max(0, (sec - at) / dur));
  return ((mult - 1) * dur * (1 - Math.cos(Math.PI * x))) / Math.PI;
}

/** Expected arrivals between two times (seconds) at a base rate of rps. */
export const expected = (sc, rps, from, to) => rps * (to - from + extra(sc, to) - extra(sc, from));

/** The time (seconds) by which `need` more arrivals are expected, starting at `from`. */
export function timeFor(sc, rps, from, need) {
  if (!(rps > 0)) return Infinity;
  const { at, dur, mult } = sc.spike;
  const flat = from + need / rps;
  if (mult === 1 || flat <= at) return flat;
  if (from >= at + dur) return flat;
  let lo = from, hi = from + 1;
  while (expected(sc, rps, from, hi) < need) { hi = from + (hi - from) * 2; if (hi > 1e9) return Infinity; }
  while (hi - lo > 2e-7) {
    const mid = (lo + hi) / 2;
    if (mid <= lo || mid >= hi) break;
    if (expected(sc, rps, from, mid) < need) lo = mid; else hi = mid;
  }
  return hi;
}
