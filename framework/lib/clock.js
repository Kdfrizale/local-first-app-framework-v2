// Hybrid logical clock (the scheme CockroachDB uses): wall-clock time plus a
// counter, so timestamps never go backwards on a device and an edit made after
// seeing a remote change always sorts after it, even if this device's clock lags.
// Encoded as a fixed-width string, so plain string comparison orders them.

const MAX_COUNTER = 36 ** 4 - 1;

export function encode(ms, counter, node) {
  return `${ms.toString(36).padStart(9, '0')}.${counter.toString(36).padStart(4, '0')}.${node}`;
}

export function decode(ts) {
  const [ms, counter, node] = ts.split('.');
  return { ms: parseInt(ms, 36), counter: parseInt(counter, 36), node };
}

/** Next timestamp for `node`, strictly greater than `last` (the newest one seen). */
export function tick(last, node, now = Date.now()) {
  const prev = last ? decode(last) : { ms: 0, counter: 0 };
  if (now > prev.ms) return encode(now, 0, node);
  if (prev.counter >= MAX_COUNTER) return encode(prev.ms + 1, 0, node);
  return encode(prev.ms, prev.counter + 1, node);
}

export const maxTs = (a, b) => (a > b ? a : b);
