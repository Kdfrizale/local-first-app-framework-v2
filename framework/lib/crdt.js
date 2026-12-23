// The CRDT types. All are state-based: merge(a, b) is commutative, associative
// and idempotent, so devices can sync in any order, any number of times.
//
// A record cell is [value, timestamp] or [value, timestamp, extra]:
//   register   newest value wins, AND values written without seeing each other
//              are kept as `alt` until someone picks one (nothing is lost)
//   'text'     a Yjs sequence CRDT (base64): concurrent typing is interleaved
//   'count'    { device: [added, removed] }: concurrent increments all count
//   'set'      { tag: item | null }: observed-remove set, a concurrent add wins

import * as Y from './vendor/yjs.js';

export const TYPES = ['text', 'count', 'set'];
const KEY = 't';

/** JSON with sorted keys, so equal data always produces identical bytes. */
export function stableStringify(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null';
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  const keys = Object.keys(value).filter((k) => value[k] !== undefined).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${stableStringify(value[k])}`).join(',')}}`;
}

export const typeOfCell = (cell) => (typeof cell[2] === 'string' ? cell[2] : 'register');
const later = (a, b) => (a > b ? a : b);
const nodeOf = (ts) => ts.split('.')[2] ?? '';

// ---------------------------------------------------------------- register ----
// A multi-value register. `seen` records, per device, the newest write that some
// later write replaced. A value survives a merge unless the other side had seen
// it and moved on.

const dots = (cell) => [[cell[0], cell[1]], ...(cell[2]?.alt ?? [])];
const seenBy = (cell) => cell[2]?.seen ?? {};

function registerCell(entries, seen) {
  entries.sort((a, b) => (a[1] !== b[1] ? (a[1] < b[1] ? 1 : -1) : stableStringify(a[0]) < stableStringify(b[0]) ? 1 : -1));
  const [[value, ts], ...alt] = entries;
  if (!alt.length && !Object.keys(seen).length) return [value, ts];
  return [value, ts, alt.length ? { seen, alt } : { seen }];
}

/** A new write. It replaces every value this device can currently see. */
export function writeRegister(cell, value, ts) {
  if (!cell) return [value, ts];
  const seen = { ...seenBy(cell) };
  for (const [, t] of dots(cell)) seen[nodeOf(t)] = later(seen[nodeOf(t)] ?? '', t);
  return registerCell([[value, ts]], seen);
}

export function mergeRegister(a, b) {
  const inA = new Set(dots(a).map((d) => d[1]));
  const inB = new Set(dots(b).map((d) => d[1]));
  const alive = (mine, theirs, theirSeen) => mine.filter(([, t]) => theirs.has(t) || !(t <= (theirSeen[nodeOf(t)] ?? '')));
  const byTs = new Map();
  for (const d of [...alive(dots(a), inB, seenBy(b)), ...alive(dots(b), inA, seenBy(a))]) {
    const have = byTs.get(d[1]);
    if (!have || stableStringify(d[0]) > stableStringify(have[0])) byTs.set(d[1], d);
  }
  const seen = { ...seenBy(a) };
  for (const [node, t] of Object.entries(seenBy(b))) seen[node] = later(seen[node] ?? '', t);
  return registerCell([...byTs.values()], seen);
}

/** Other values that were written concurrently with the one shown. */
export function alternatives(cell) {
  if (!cell || typeOfCell(cell) !== 'register') return [];
  const shown = stableStringify(cell[0]);
  const found = new Map((cell[2]?.alt ?? []).map(([v]) => [stableStringify(v), v]));
  found.delete(shown);
  return [...found.values()];
}

// -------------------------------------------------------------------- text ----

export function toBase64(bytes) {
  let out = '';
  for (let i = 0; i < bytes.length; i += 0x8000) out += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(out);
}
export const fromBase64 = (b64) => Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0));

export function docFrom(b64) {
  const doc = new Y.Doc();
  if (b64) Y.applyUpdate(doc, fromBase64(b64));
  return doc;
}
export const encodeDoc = (doc) => toBase64(Y.encodeStateAsUpdate(doc));
export const docText = (doc) => doc.getText(KEY).toString();
export const textOfDoc = (doc) => doc.getText(KEY);

const highSurrogate = (c) => c >= 0xd800 && c <= 0xdbff;

/**
 * Turn "the box now says `next`" into one delete plus one insert, so that
 * untouched characters keep their identity (and so survive a merge). The caret,
 * when known, disambiguates repeated letters.
 */
export function spliceDoc(doc, next, cursor) {
  const text = doc.getText(KEY);
  const prev = text.toString();
  if (prev === next) return false;
  const max = Math.min(prev.length, next.length);
  const sameStart = (limit) => {
    let n = 0;
    while (n < limit && prev[n] === next[n]) n++;
    return n;
  };
  const sameEnd = (limit) => {
    let n = 0;
    while (n < limit && prev[prev.length - 1 - n] === next[next.length - 1 - n]) n++;
    return n;
  };
  let start = sameStart(max);
  let end = sameEnd(max - start);
  if (cursor !== undefined) {
    // Typing only changes what is left of the caret. Trust that reading unless it
    // would throw away more of the old text than the plain one does.
    const tail = sameEnd(Math.min(max, next.length - cursor));
    const head = sameStart(max - tail);
    if (head + tail >= start + end) [start, end] = [head, tail];
  }
  // Never cut an emoji (a surrogate pair) in half.
  if (start && highSurrogate(prev.charCodeAt(start - 1))) start--;
  if (end && highSurrogate(prev.charCodeAt(prev.length - end - 1))) end--;
  doc.transact(() => {
    if (prev.length - start - end) text.delete(start, prev.length - start - end);
    if (next.length - start - end) text.insert(start, next.slice(start, next.length - end));
  });
  return true;
}

function hash32(s) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193) >>> 0;
  return h || 1;
}

/**
 * The starting state for text that already exists as a plain string. It is
 * deterministic, so two devices converting the same value do not duplicate it.
 */
export function seedText(value) {
  const doc = new Y.Doc();
  doc.clientID = hash32(value);
  if (value) doc.getText(KEY).insert(0, value);
  return encodeDoc(doc);
}

/** Does `b64` already include everything in `other`? */
export function textContains(b64, other) {
  const doc = docFrom(b64);
  let changed = false;
  doc.on('update', () => (changed = true));
  Y.applyUpdate(doc, fromBase64(other));
  return !changed;
}

/**
 * Yjs replicas with the same content can encode to different bytes. Keeping the
 * remote's bytes when we add nothing is what stops two devices from committing
 * back and forth forever.
 */
export function mergeText(local, incoming) {
  if (local === incoming || textContains(incoming, local)) return incoming;
  if (textContains(local, incoming)) return local;
  return toBase64(Y.mergeUpdates([fromBase64(local), fromBase64(incoming)]));
}

/** A plain string in a field that has since become 'text' (never overwrite it). */
export const asText = (cell) => (cell[2] === 'text' ? cell : [seedText(String(cell[0] ?? '')), cell[1], 'text']);

// ------------------------------------------------------------ counter, set ----

export function mergeCount(local, incoming) {
  const out = { ...local };
  for (const [node, [up, down]] of Object.entries(incoming)) {
    const [u, d] = out[node] ?? [0, 0];
    out[node] = [Math.max(u, up), Math.max(d, down)];
  }
  return out;
}

export const countOf = (value) => Object.values(value).reduce((sum, [up, down]) => sum + up - down, 0);

export function mergeSet(local, incoming) {
  const out = { ...local };
  // A removal (null) beats the add it observed; adds it never saw have other tags.
  for (const [tag, item] of Object.entries(incoming)) if (!(tag in out) || item === null) out[tag] = item;
  return out;
}

export function setItems(value) {
  const items = new Map();
  for (const item of Object.values(value)) if (item !== null) items.set(stableStringify(item), item);
  return [...items.keys()].sort().map((k) => items.get(k));
}

// ------------------------------------------------------------------- cells ----

export function mergeCell(local, incoming) {
  const types = [typeOfCell(local), typeOfCell(incoming)];
  const ts = later(local[1], incoming[1]);
  if (types.includes('text')) return [mergeText(asText(local)[0], asText(incoming)[0]), ts, 'text'];
  if (types[0] !== types[1]) return local[1] > incoming[1] ? local : incoming;
  if (types[0] === 'count') return [mergeCount(local[0], incoming[0]), ts, 'count'];
  if (types[0] === 'set') return [mergeSet(local[0], incoming[0]), ts, 'set'];
  return mergeRegister(local, incoming);
}

export function isValidCell(cell) {
  if (!Array.isArray(cell) || typeof cell[1] !== 'string' || cell.length < 2) return false;
  const [value, , extra] = cell;
  if (typeof extra === 'string') {
    if (!TYPES.includes(extra)) return false;
    return extra === 'text' ? typeof value === 'string' : typeof value === 'object' && value !== null;
  }
  return extra === undefined || (typeof extra === 'object' && extra !== null && typeof extra.seen === 'object');
}

const textCache = new WeakMap();

/** The value your app sees for a stored cell. */
export function valueOf(cell) {
  if (!cell) return undefined;
  if (cell[2] === 'count') return countOf(cell[0]);
  if (cell[2] === 'set') return setItems(cell[0]);
  if (cell[2] !== 'text') return cell[0];
  if (!textCache.has(cell)) textCache.set(cell, docText(docFrom(cell[0])));
  return textCache.get(cell);
}

// ------------------------------------------------------------------- order ----
// Fractional indexing: a list position is a string, and there is always another
// string between two of them, so moving one item rewrites only that item.

const DIGITS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';

function midpoint(a, b) {
  if (b !== null) {
    let n = 0;
    while ((a[n] ?? '0') === b[n]) n++;
    if (n) return b.slice(0, n) + midpoint(a.slice(n), b.slice(n));
  }
  const low = a ? DIGITS.indexOf(a[0]) : 0;
  const high = b !== null ? DIGITS.indexOf(b[0]) : DIGITS.length;
  if (high - low > 1) return DIGITS[Math.round((low + high) / 2)];
  if (b !== null && b.length > 1) return b[0];
  return DIGITS[low] + midpoint(a.slice(1), null);
}

/**
 * A position after `before` and ahead of `after` (either may be empty). A random
 * tail keeps two offline devices from picking the very same position.
 */
export function keyBetween(before = '', after = null, random = Math.random) {
  if (after !== null && before >= after) return keyBetween(before, null, random);
  const key = midpoint(before, after || null);
  if (after?.startsWith(key)) return key;
  const digit = () => DIGITS[1 + Math.floor(random() * (DIGITS.length - 1))];
  return key + digit() + digit();
}

export { Y };
