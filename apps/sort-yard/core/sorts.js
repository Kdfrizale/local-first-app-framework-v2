// Every sorting method, run on an instrumented yard that counts what it does.
//   weighings (compares): two containers put on the scale
//   moves (writes):       one container set down somewhere (a swap is two)
//   reads:                one digit read off a label (radix only)
//   spare:                most containers held outside the row at once
// With `trace`, each step is also recorded so the screen can replay it.

export function makeYard(values, { trace = false, key = (v) => v, lighter = null } = {}) {
  const a = values.slice();
  const y = {
    a,
    n: a.length,
    key,
    compares: 0,
    writes: 0,
    reads: 0,
    spare: 0,
    peak: 0,
    ops: trace ? [] : null,
    // Is value u lighter than value v? i and j say where on screen it happens.
    less(u, v, i = -1, j = -1) {
      y.compares++;
      if (trace) y.ops.push(['c', i, j]);
      return lighter ? lighter(u, v) : key(u) < key(v);
    },
    lt(i, j) {
      return y.less(a[i], a[j], i, j);
    },
    set(i, v) {
      a[i] = v;
      y.writes++;
      if (trace) y.ops.push(['w', i, v]);
    },
    swap(i, j) {
      if (i === j) return;
      const u = a[i];
      y.set(i, a[j]);
      y.set(j, u);
    },
    // A container set down off the row (buffer lane), counted as a move.
    stash() {
      y.writes++;
    },
    hold(k) {
      y.spare += k;
      if (y.spare > y.peak) y.peak = y.spare;
    },
  };
  return y;
}

function bubble(y) {
  let end = y.n;
  while (end > 1) {
    let last = 0;
    for (let i = 1; i < end; i++) {
      if (y.lt(i, i - 1)) {
        y.swap(i, i - 1);
        last = i;
      }
    }
    end = last; // everything after the last swap is already in place
  }
}

function selection(y) {
  for (let i = 0; i < y.n - 1; i++) {
    let m = i;
    for (let j = i + 1; j < y.n; j++) if (y.lt(j, m)) m = j;
    y.swap(i, m);
  }
}

function insertionRange(y, lo, hi) {
  for (let i = lo + 1; i < hi; i++) {
    const v = y.a[i];
    let j = i;
    y.hold(1);
    while (j > lo && y.less(v, y.a[j - 1], j, j - 1)) {
      y.set(j, y.a[j - 1]);
      j--;
    }
    if (j !== i) y.set(j, v);
    y.hold(-1);
  }
}
const insertion = (y) => insertionRange(y, 0, y.n);

// Insert a[i] into the sorted a[lo..i) by halving. Equal weights stay in order.
function binaryInsert(y, lo, start, hi) {
  for (let i = start; i < hi; i++) {
    const v = y.a[i];
    let l = lo;
    let r = i;
    while (l < r) {
      const m = (l + r) >> 1;
      if (y.less(v, y.a[m], i, m)) r = m;
      else l = m + 1;
    }
    if (l === i) continue;
    y.hold(1);
    for (let j = i; j > l; j--) y.set(j, y.a[j - 1]);
    y.set(l, v);
    y.hold(-1);
  }
}
const binary = (y) => binaryInsert(y, 0, 1, y.n);

// Ciura's gaps, extended by 2.25x for bigger yards.
export function shellGaps(n) {
  const gaps = [1, 4, 10, 23, 57, 132, 301, 701];
  while (gaps[gaps.length - 1] < n) gaps.push(Math.floor(gaps[gaps.length - 1] * 2.25));
  return gaps.filter((g) => g < n).reverse();
}

function shell(y) {
  for (const gap of shellGaps(y.n)) {
    for (let i = gap; i < y.n; i++) {
      const v = y.a[i];
      let j = i;
      y.hold(1);
      while (j >= gap && y.less(v, y.a[j - gap], j, j - gap)) {
        y.set(j, y.a[j - gap]);
        j -= gap;
      }
      if (j !== i) y.set(j, v);
      y.hold(-1);
    }
  }
}

// Merge sorted a[lo..mid) and a[mid..hi). Only the left part is lifted aside.
function mergeRuns(y, lo, mid, hi) {
  const left = y.a.slice(lo, mid);
  y.hold(left.length);
  for (let i = 0; i < left.length; i++) y.stash();
  let i = 0;
  let j = mid;
  let k = lo;
  while (i < left.length && j < hi) {
    // Take from the right only if strictly lighter: that keeps equal weights in order.
    if (y.less(y.a[j], left[i], j, k)) y.set(k++, y.a[j++]);
    else y.set(k++, left[i++]);
  }
  while (i < left.length) y.set(k++, left[i++]);
  y.hold(-left.length);
}

function merge(y, lo = 0, hi = y.n) {
  if (hi - lo < 2) return;
  const mid = lo + ((hi - lo) >> 1);
  merge(y, lo, mid);
  merge(y, mid, hi);
  mergeRuns(y, lo, mid, hi);
}

// Textbook quicksort with the first container as the marker (Lomuto's partition).
// Fine on a shuffled yard, terrible on one that is already in order.
function quickFirst(y) {
  const todo = [[0, y.n]];
  while (todo.length) {
    let [lo, hi] = todo.pop();
    while (hi - lo > 1) {
      const marker = y.a[lo];
      let store = lo;
      for (let i = lo + 1; i < hi; i++) {
        if (y.less(y.a[i], marker, i, lo)) y.swap(++store, i);
      }
      y.swap(lo, store);
      // Keep the shorter side for now, so the to-do list stays short.
      if (store - lo < hi - store - 1) {
        todo.push([store + 1, hi]);
        hi = store;
      } else {
        todo.push([lo, store]);
        lo = store + 1;
      }
      if (todo.length > y.peak) y.peak = todo.length;
    }
  }
}

// Random marker, three piles (lighter, equal, heavier).
function quick(y, rand = mulberry(7)) {
  const todo = [[0, y.n]];
  while (todo.length) {
    let [lo, hi] = todo.pop();
    while (hi - lo > 1) {
      const p = lo + Math.floor(rand() * (hi - lo));
      const marker = y.a[p];
      let lt = lo;
      let i = lo;
      let gt = hi;
      while (i < gt) {
        const v = y.a[i];
        if (y.less(v, marker, i, -1)) y.swap(lt++, i++);
        else if (y.less(marker, v, -1, i)) y.swap(i, --gt);
        else i++;
      }
      if (lt - lo < hi - gt) {
        todo.push([gt, hi]);
        hi = lt;
      } else {
        todo.push([lo, lt]);
        lo = gt;
      }
      if (todo.length > y.peak) y.peak = todo.length;
    }
  }
}

function sift(y, lo, root, size) {
  for (;;) {
    let child = 2 * root + 1;
    if (child >= size) return;
    if (child + 1 < size && y.lt(lo + child, lo + child + 1)) child++;
    if (!y.lt(lo + root, lo + child)) return;
    y.swap(lo + root, lo + child);
    root = child;
  }
}

function heapRange(y, lo, hi) {
  const size = hi - lo;
  for (let i = (size >> 1) - 1; i >= 0; i--) sift(y, lo, i, size);
  for (let end = size - 1; end > 0; end--) {
    y.swap(lo, lo + end);
    sift(y, lo, 0, end);
  }
}
const heap = (y) => heapRange(y, 0, y.n);

// Quicksort with its choices left open:
//   pivot     'first' | 'random' | 'three' (middle of three)
//   cutoff    stretches this short are finished by insertion (0: never)
//   fallback  'heap' switches to heapsort when the splits keep going badly
export function hybrid(y, { pivot, cutoff, fallback }, rand = mulberry(7)) {
  const limit = 2 * Math.floor(Math.log2(Math.max(2, y.n)));
  const todo = [[0, y.n, limit]];
  while (todo.length) {
    let [lo, hi, depth] = todo.pop();
    let handled = false;
    while (hi - lo > Math.max(1, cutoff)) {
      if (fallback === 'heap' && depth-- === 0) {
        y.fellBack = (y.fellBack ?? 0) + 1;
        heapRange(y, lo, hi);
        handled = true;
        break;
      }
      if (pivot === 'random') y.swap(lo, lo + Math.floor(rand() * (hi - lo)));
      else if (pivot === 'three') {
        const mid = lo + ((hi - lo) >> 1);
        // Median of three, moved to the front.
        if (y.lt(mid, lo)) y.swap(mid, lo);
        if (y.lt(hi - 1, mid)) {
          y.swap(hi - 1, mid);
          if (y.lt(mid, lo)) y.swap(mid, lo);
        }
        y.swap(lo, mid);
      }
      const marker = y.a[lo];
      let i = lo;
      let j = hi;
      for (;;) {
        do i++; while (i < hi && y.less(y.a[i], marker, i, lo));
        do j--; while (y.less(marker, y.a[j], lo, j));
        if (i >= j) break;
        y.swap(i, j);
      }
      y.swap(lo, j);
      // Put the longer side aside and keep splitting the shorter one.
      if (j - lo < hi - j - 1) {
        todo.push([j + 1, hi, depth]);
        hi = j;
      } else {
        todo.push([lo, j, depth]);
        lo = j + 1;
      }
      if (todo.length > y.peak) y.peak = todo.length;
    }
    if (!handled && cutoff > 1) insertionRange(y, lo, hi);
  }
}

// The shape of C++ std::sort: these three choices made well.
const INTRO = { pivot: 'three', cutoff: 16, fallback: 'heap' };
const intro = (y) => hybrid(y, INTRO);

// Timsort's core: find stretches already in order, grow short ones by binary
// insertion, and merge them while keeping the pile of stretches balanced.
// Real Timsort adds "galloping", which is left out here.
export function minRun(n) {
  let r = 0;
  while (n >= 64) {
    r |= n & 1;
    n >>= 1;
  }
  return n + r;
}

function tim(y) {
  const min = minRun(y.n);
  const runs = []; // [start, length]
  const mergeAt = (i) => {
    const [s1, l1] = runs[i];
    const [s2, l2] = runs[i + 1];
    mergeRuns(y, s1, s2, s2 + l2);
    runs.splice(i, 2, [s1, l1 + l2]);
  };
  const collapse = () => {
    while (runs.length > 1) {
      let i = runs.length - 2;
      const len = (k) => runs[k][1];
      // The second test is the 2015 fix: without it the rule can be broken deeper down.
      if ((i > 0 && len(i - 1) <= len(i) + len(i + 1)) || (i > 1 && len(i - 2) <= len(i - 1) + len(i))) {
        if (len(i - 1) < len(i + 1)) i--;
        mergeAt(i);
      } else if (len(i) <= len(i + 1)) mergeAt(i);
      else break;
    }
  };
  let lo = 0;
  while (lo < y.n) {
    let hi = lo + 1;
    if (hi < y.n) {
      if (y.lt(hi, lo)) {
        hi++;
        while (hi < y.n && y.lt(hi, hi - 1)) hi++;
        for (let i = lo, j = hi - 1; i < j; i++, j--) y.swap(i, j); // strictly falling: flip it
      } else {
        hi++;
        while (hi < y.n && !y.lt(hi, hi - 1)) hi++;
      }
    }
    const end = Math.min(y.n, Math.max(hi, lo + min));
    binaryInsert(y, lo, hi, end);
    runs.push([lo, end - lo]);
    collapse();
    lo = end;
  }
  while (runs.length > 1) {
    const i = runs.length - 2;
    mergeAt(i > 0 && runs[i - 1][1] < runs[i + 1][1] ? i - 1 : i);
  }
}

// Fewest possible moves: each container is set down at most once, in its own spot.
function cycle(y) {
  const { a, n } = y;
  for (let start = 0; start < n - 1; start++) {
    let item = a[start];
    let pos = start;
    for (let i = start + 1; i < n; i++) if (y.less(a[i], item, i, pos)) pos++;
    if (pos === start) continue;
    y.hold(1);
    const equalHere = (p) => !y.less(item, a[p], -1, p) && !y.less(a[p], item, p, -1);
    while (equalHere(pos)) pos++;
    let next = a[pos];
    y.set(pos, item);
    item = next;
    while (pos !== start) {
      pos = start;
      for (let i = start + 1; i < n; i++) if (y.less(a[i], item, i, -1)) pos++;
      while (pos !== start && equalHere(pos)) pos++;
      next = a[pos];
      y.set(pos, item);
      item = next;
    }
    y.hold(-1);
  }
}

// Least significant digit first, ten lanes, each a queue. No weighing at all.
// Needs labels that are whole numbers from 0 up.
function radix(y) {
  let max = 0;
  for (const v of y.a) max = Math.max(max, y.key(v));
  for (let unit = 1; unit === 1 || unit <= max; unit *= 10) {
    const lanes = Array.from({ length: 10 }, () => []);
    y.hold(y.n);
    for (const v of y.a) {
      y.reads++;
      lanes[Math.floor(y.key(v) / unit) % 10].push(v);
      y.stash();
    }
    let k = 0;
    for (const lane of lanes) for (const v of lane) y.set(k++, v);
    y.hold(-y.n);
  }
}

// growth: 'square' methods are kept to smaller yards in the race.
export const SORTS = {
  bubble: { name: 'Bubble', run: bubble, growth: 'square', stable: true, how: 'Swap neighbours that are the wrong way round, pass after pass.' },
  insertion: { name: 'Insertion', run: insertion, growth: 'square', stable: true, how: 'Slide each new container left until it fits.' },
  binary: { name: 'Binary insertion', run: binary, growth: 'square', stable: true, how: 'Find each new container\'s gap by halving, then shift.' },
  selection: { name: 'Selection', run: selection, growth: 'square', stable: false, how: 'Find the lightest left, swap it into place, repeat.' },
  cycle: { name: 'Cycle', run: cycle, growth: 'square', stable: false, how: 'Count where each belongs and set it down there once.' },
  shell: { name: 'Shell', run: shell, growth: 'between', stable: false, how: 'Insertion sort over wide gaps first, then narrower ones.' },
  merge: { name: 'Merge', run: merge, growth: 'nlogn', stable: true, how: 'Sort each half, then zip the halves together.' },
  quickFirst: { name: 'Quick, first marker', run: quickFirst, growth: 'square', stable: false, how: 'Split around the first container, then sort each side.' },
  quick: { name: 'Quick, random marker', run: quick, growth: 'nlogn', stable: false, how: 'Split around a random container into three piles.' },
  heap: { name: 'Heap', run: heap, growth: 'nlogn', stable: false, how: 'Stack a tournament, take the winner, repair, repeat.' },
  intro: { name: 'Introsort', run: intro, growth: 'nlogn', stable: false, how: 'Quicksort with two safety nets.' },
  tim: { name: 'Timsort', run: tim, growth: 'nlogn', stable: true, how: 'Keep the stretches already in order and merge them. (The real one also has a shortcut called galloping.)' },
  radix: { name: 'Radix', run: radix, growth: 'linear', stable: true, how: 'Deal into lanes by the last digit, collect, then the next digit.' },
};

export function runSort(id, values, options) {
  const y = makeYard(values, options);
  SORTS[id].run(y);
  return y;
}

export function mulberry(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffle(list, rand) {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export const SHAPES = {
  random: 'Shuffled',
  nearly: 'Nearly sorted',
  late: 'Late arrivals',
  reversed: 'Backwards',
  few: 'Four kinds',
  sorted: 'In order',
};

// The starting row for a race. Weights are whole numbers from 1.
export function makeShape(shape, n, seed = 1) {
  const rand = mulberry(seed * 1000 + n);
  const line = Array.from({ length: n }, (_, i) => i + 1);
  if (shape === 'sorted') return line;
  if (shape === 'reversed') return line.reverse();
  if (shape === 'few') return line.map(() => 1 + Math.floor(rand() * 4));
  if (shape === 'nearly') {
    // Every container is within a few places of home: shuffle inside blocks of four.
    const out = [];
    for (let i = 0; i < n; i += 4) out.push(...shuffle(line.slice(i, i + 4), rand));
    return out;
  }
  if (shape === 'late') {
    // All in order except the newest few, which landed at the end.
    const late = Math.min(10, Math.max(1, n >> 3));
    const picked = new Set(shuffle(line, rand).slice(0, late));
    return [...line.filter((v) => !picked.has(v)), ...shuffle([...picked], rand)];
  }
  return shuffle(line, rand);
}

// McIlroy's trick ("A Killer Adversary for Quicksort", 1999): run the crane and
// decide each weight only when it is asked about, always as unhelpfully as
// possible. The row that comes out is the worst one for that crane's rules.
export function killerFor(sort, n) {
  const weight = new Array(n).fill(n);
  let set = 0;
  let suspect = -1;
  const lighter = (x, y) => {
    if (weight[x] === n && weight[y] === n) weight[x === suspect ? x : y] = set++;
    if (weight[x] === n) suspect = x;
    else if (weight[y] === n) suspect = y;
    return weight[x] < weight[y];
  };
  sort(makeYard(Array.from({ length: n }, (_, i) => i), { lighter }));
  return weight.map((w) => (w === n ? set++ : w) + 1);
}
