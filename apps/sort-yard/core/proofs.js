// Checks that run both in the tests and on the Proof screen, on your own phone.
// Each compares what the yard does with something worked out another way.
import { SORTS, runSort, mulberry, shuffle, makeShape } from './sorts.js';
import { countOrders, learn, createScale, inversions, fewestSwaps, knownLighter } from './knowledge.js';

export function* arrangements(items) {
  if (items.length <= 1) {
    yield items.slice();
    return;
  }
  for (let i = 0; i < items.length; i++) {
    for (const rest of arrangements([...items.slice(0, i), ...items.slice(i + 1)])) yield [items[i], ...rest];
  }
}
const line = (n) => Array.from({ length: n }, (_, i) => i + 1);
const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
const num = (x) => x.toLocaleString('en-US');

// Fewest moves to sort by trying every move, level by level.
function bfsDepths(n, moves) {
  const start = line(n).join('');
  const depth = new Map([[start, 0]]);
  let frontier = [start];
  while (frontier.length) {
    const next = [];
    for (const s of frontier) {
      for (const [i, j] of moves) {
        const a = [...s];
        [a[i], a[j]] = [a[j], a[i]];
        const t = a.join('');
        if (!depth.has(t)) {
          depth.set(t, depth.get(s) + 1);
          next.push(t);
        }
      }
    }
    frontier = next;
  }
  return depth;
}

// Can every possible scale be beaten with `budget` more weighings?
export function solvable(below, budget, memo = new Map()) {
  const orders = countOrders(below);
  if (orders === 1) return true;
  if (orders > 2 ** budget) return false;
  const key = `${below.join(',')}:${budget}`;
  if (memo.has(key)) return memo.get(key);
  let ok = false;
  for (let i = 0; i < below.length && !ok; i++) {
    for (let j = i + 1; j < below.length && !ok; j++) {
      if (knownLighter(below, i, j) || knownLighter(below, j, i)) continue;
      const a = below.slice();
      learn(a, i, j);
      const b = below.slice();
      learn(b, j, i);
      ok = solvable(a, budget - 1, memo) && solvable(b, budget - 1, memo);
    }
  }
  memo.set(key, ok);
  return ok;
}

// Against the podium's scale, can first and second be proven in `budget` weighings?
export function podiumSolvable(n, budget) {
  const full = (1 << n) - 1;
  const memo = new Map();
  const settled = (below) => {
    for (let a = 0; a < n; a++) {
      if (below[a] !== full - (1 << a)) continue;
      for (let b = 0; b < n; b++) if (b !== a && below[b] === full - (1 << a) - (1 << b)) return true;
    }
    return false;
  };
  const go = (below, beaten, left) => {
    if (settled(below)) return true;
    if (!left) return false;
    const key = `${below.join(',')}|${beaten.join(',')}|${left}`;
    if (memo.has(key)) return memo.get(key);
    let ok = false;
    for (let i = 0; i < n && !ok; i++) {
      for (let j = i + 1; j < n && !ok; j++) {
        if (knownLighter(below, i, j) || knownLighter(below, j, i)) continue;
        const light = beaten[i] < beaten[j] ? i : j;
        const heavy = light === i ? j : i;
        const b = below.slice();
        learn(b, light, heavy);
        const w = beaten.slice();
        w[heavy] += w[light];
        w[light] = 0;
        ok = go(b, w, left - 1);
      }
    }
    memo.set(key, ok);
    return ok;
  };
  return go(new Array(n).fill(0), new Array(n).fill(1), budget);
}

function bruteOrders(below) {
  let count = 0;
  for (const order of arrangements(Array.from({ length: below.length }, (_, i) => i))) {
    const place = [];
    order.forEach((id, k) => (place[id] = k));
    if (below.every((mask, j) => place.every((p, i) => !((mask >> i) & 1) || p < place[j]))) count++;
  }
  return count;
}

export const CHECKS = [
  {
    name: 'Every crane sorts every small row',
    how: 'All arrangements of 0 to 7 containers, for each of the 13 methods.',
    run() {
      let rows = 0;
      for (const id of Object.keys(SORTS)) {
        for (let n = 0; n <= 7; n++) {
          for (const p of arrangements(line(n))) {
            rows++;
            if (!same(runSort(id, p).a, line(n))) return [false, `${SORTS[id].name} failed on ${p.join(' ')}`];
          }
        }
      }
      return [true, `${num(rows)} rows sorted`];
    },
  },
  {
    name: 'Long rows, ties and awkward shapes',
    how: 'Rows up to 700 long: shuffled, backwards, nearly sorted, late arrivals and only four weights.',
    run() {
      let rows = 0;
      for (const id of Object.keys(SORTS)) {
        for (const n of [15, 17, 63, 64, 65, 200, 700]) {
          for (const shape of ['random', 'few', 'nearly', 'late', 'reversed', 'sorted']) {
            const p = makeShape(shape, n, 5);
            rows++;
            if (!same(runSort(id, p).a, p.slice().sort((a, b) => a - b))) return [false, `${SORTS[id].name} failed: ${shape}, ${n}`];
          }
        }
      }
      return [true, `${num(rows)} rows sorted`];
    },
  },
  {
    name: 'Stable methods keep equals in line',
    how: 'Containers carry a weight and an arrival number. Stable methods must never swap two of equal weight.',
    run() {
      const rand = mulberry(11);
      for (let t = 0; t < 120; t++) {
        const n = 2 + Math.floor(rand() * 150);
        const items = Array.from({ length: n }, (_, i) => Math.floor(rand() * 6) * 1000 + i);
        const key = (v) => Math.floor(v / 1000);
        const want = items.slice().sort((a, b) => key(a) - key(b) || a - b);
        for (const [id, s] of Object.entries(SORTS)) {
          if (s.stable && !same(runSort(id, items, { key }).a, want)) return [false, `${s.name} reordered equals`];
        }
      }
      return [true, `${Object.values(SORTS).filter((s) => s.stable).length} stable methods, 120 rows each`];
    },
  },
  {
    name: 'The counts match the mathematics',
    how: 'Selection weighs exactly n(n−1)/2 times. Bubble swaps once per wrong pair. Merge’s worst case is n⌈log n⌉ − 2^⌈log n⌉ + 1. Cycle sets each misplaced container down once.',
    run() {
      for (let n = 2; n <= 8; n++) {
        let worst = 0;
        const height = Math.ceil(Math.log2(n));
        for (const p of arrangements(line(n))) {
          if (runSort('selection', p).compares !== (n * (n - 1)) / 2) return [false, 'selection'];
          if (runSort('bubble', p).writes !== 2 * inversions(p)) return [false, 'bubble'];
          if (runSort('cycle', p).writes !== p.filter((v, i) => v !== i + 1).length) return [false, 'cycle'];
          worst = Math.max(worst, runSort('merge', p).compares);
        }
        if (worst !== n * height - 2 ** height + 1) return [false, `merge worst case at ${n}: ${worst}`];
      }
      return [true, 'every arrangement of 2 to 8'];
    },
  },
  {
    name: 'The fewest-swap pars are truly the fewest',
    how: 'Breadth-first search tries every sequence of swaps on 6 containers and agrees with both formulas used for stars.',
    run() {
      const any = [];
      const near = [];
      for (let i = 0; i < 6; i++) {
        for (let j = i + 1; j < 6; j++) {
          any.push([i, j]);
          if (j === i + 1) near.push([i, j]);
        }
      }
      const a = bfsDepths(6, any);
      const b = bfsDepths(6, near);
      for (const p of arrangements(line(6))) {
        if (a.get(p.join('')) !== fewestSwaps(p)) return [false, `any swap: ${p.join('')}`];
        if (b.get(p.join('')) !== inversions(p)) return [false, `neighbours: ${p.join('')}`];
      }
      return [true, 'all 720 rows'];
    },
  },
  {
    name: '“Orders still possible” is exact',
    how: 'The quick count is compared with writing out every order, on random sets of weighings.',
    run() {
      const rand = mulberry(3);
      for (let t = 0; t < 40; t++) {
        const scale = createScale('fixed', 7, shuffle(line(7), rand));
        for (let k = 0; k < t % 11; k++) {
          const i = Math.floor(rand() * 7);
          const j = (i + 1 + Math.floor(rand() * 6)) % 7;
          scale.weigh(i, j);
        }
        if (countOrders(scale.below) !== bruteOrders(scale.below)) return [false, 'counts differ'];
      }
      return [true, '40 random cases'];
    },
  },
  {
    name: 'Five in seven is possible, six is not',
    how: 'A full search finds a plan that wins in 7 whatever the scale says. Six cannot work: 2⁶ = 64 is fewer than 120 orders.',
    run() {
      const start = [0, 0, 0, 0, 0];
      return solvable(start, 7) && !solvable(start, 6) ? [true, 'search complete'] : [false, 'search disagrees'];
    },
  },
  {
    name: 'The podium scale forces the known minimum',
    how: 'The heaviest two of n need n + ⌈log n⌉ − 2 weighings at worst. Every plan is tried for 5 and 6 containers.',
    run() {
      for (const [n, need] of [[5, 6], [6, 7]]) {
        if (!podiumSolvable(n, need) || podiumSolvable(n, need - 1)) return [false, `${n} containers`];
      }
      return [true, '6 for five, 7 for six'];
    },
  },
];

export function runCheck(check) {
  const [ok, detail] = check.run();
  return { name: check.name, how: check.how, ok, detail };
}
