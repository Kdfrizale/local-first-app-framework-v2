// The thirteen jobs: pure game rules, no screen. Each job is started from a seed,
// changed only through `act`, and judged by `stars`. The tests play them all.
import { createScale, inversions, knownLighter, learn, fewestPossible } from './knowledge.js';
import { mulberry, shuffle, runSort, makeShape, makeYard, hybrid, killerFor } from './sorts.js';

export const LETTERS = 'ABCDEFGHIJKLMNOP';
export const nameOf = (i) => LETTERS[i] ?? String(i + 1);
const range = (n) => Array.from({ length: n }, (_, i) => i);

// A shuffled set of weights 1..n that is not already sorted and has at least `inv` pairs wrong.
function mixed(n, seed, inv = 1) {
  const rand = mulberry(seed);
  for (;;) {
    const w = shuffle(range(n).map((i) => i + 1), rand);
    if (inversions(w) >= inv) return w;
  }
}

// In order but for one pair of neighbours, and a few light ones that arrived last.
function lateRow(n, seed) {
  const rand = mulberry(seed);
  const all = range(n).map((i) => i + 1);
  const late = shuffle(all.slice(0, Math.ceil(n * 0.6)), rand).slice(0, Math.floor(n / 3));
  const w = all.filter((x) => !late.includes(x));
  const k = Math.floor(rand() * (w.length - 1));
  [w[k], w[k + 1]] = [w[k + 1], w[k]];
  return [...w, ...late];
}

// Light containers and heavy ones. The lightest is already home, one pair of
// light ones is swapped, and the heavy ones are out of place in loops.
function heavyRow(n, seed) {
  const rand = mulberry(seed);
  const lights = Math.floor(n / 2);
  const tons = shuffle(range(14).map((i) => i + 20), rand).slice(0, n - lights).sort((a, b) => a - b);
  const row = [...range(lights).map((i) => i + 1), ...tons];
  const turn = (at) => {
    const was = at.map((k) => row[k]);
    at.forEach((k, i) => { row[k] = was[(i + 1) % at.length]; });
  };
  const heavy = shuffle(range(n - lights).map((i) => i + lights), rand);
  const small = shuffle(range(lights - 1).map((i) => i + 1), rand);
  turn(small.slice(0, lights > 4 ? 3 : 2));
  turn(heavy.slice(0, 4));
  if (heavy.length > 5) turn(heavy.slice(4));
  return row;
}

// The loops of "who sits in my spot": each as the tons of its containers.
function loops(tons) {
  const home = [...tons].sort((a, b) => a - b);
  const at = new Map(home.map((t, k) => [t, k]));
  const seen = new Set();
  const out = [];
  for (let k = 0; k < tons.length; k++) {
    const loop = [];
    for (let j = k; !seen.has(j); j = at.get(tons[j])) {
      seen.add(j);
      loop.push(tons[j]);
    }
    if (loop.length > 1) out.push(loop);
  }
  return out;
}

const sum = (list) => list.reduce((a, b) => a + b, 0);
// Around a loop with its own lightest: every other container is lifted once.
const ownCost = (loop) => sum(loop) + (loop.length - 2) * Math.min(...loop);
export const loopCost = (tons) => sum(loops(tons).map(ownCost));
// The fewest tons any swaps can lift: each loop works with its own lightest,
// or borrows the lightest of the whole row, whichever is cheaper.
export function liftCost(tons) {
  const least = Math.min(...tons);
  return sum(loops(tons).map((l) => Math.min(ownCost(l), sum(l) + Math.min(...l) + (l.length + 1) * least)));
}

// Weighings two ways of not thinking would take: every pair in reading order,
// and sweep after sweep of neighbours.
export function naiveCosts(weights) {
  const n = weights.length;
  const run = (walk) => {
    const scale = createScale('fixed', n, weights);
    walk((x, y) => {
      if (scale.orders() > 1 && !knownLighter(scale.below, x, y) && !knownLighter(scale.below, y, x)) scale.weigh(x, y);
    });
    return scale.count;
  };
  return [
    run((ask) => range(n).forEach((i) => range(n).forEach((j) => { if (j > i) ask(i, j); }))),
    run((ask) => {
      const row = range(n);
      for (let p = 0; p < n; p++) {
        for (let k = 0; k + 1 < n; k++) {
          ask(row[k], row[k + 1]);
          if (weights[row[k]] > weights[row[k + 1]]) [row[k], row[k + 1]] = [row[k + 1], row[k]];
        }
      }
    }),
  ];
}

// The first row that passes the test, trying seeds in turn.
function rowWhere(n, seed, inv, test) {
  for (let k = 0; ; k++) {
    const w = mixed(n, seed + k * 1009, inv);
    if (test(w)) return w;
  }
}

const say = (ok, msg, extra = {}) => ({ ok, msg, ...extra });
const starsFor = (value, three, two) => (value <= three ? 3 : value <= two ? 2 : 1);

// The most weighings that halving ever needs to sort n, one newcomer at a time.
export const halvingCost = (n) => Array.from({ length: n }, (_, k) => Math.ceil(Math.log2(k + 1))).reduce((a, b) => a + b, 0);
// Merge sort's worst case.
export const mergeWorst = (n) => {
  const h = Math.ceil(Math.log2(n));
  return n * h - 2 ** h + 1;
};
export const topTwoCost = (n) => n + Math.ceil(Math.log2(n)) - 2;

/* ---------- a row you weigh and swap ---------- */

function yardState(spec, seed) {
  const n = spec.n;
  let weights = null;
  if (spec.late) weights = lateRow(n, seed);
  else if (spec.heavy) weights = heavyRow(n, seed);
  else if (spec.tricky) weights = rowWhere(n, seed, 2, (w) => naiveCosts(w).every((c) => c > halvingCost(n)));
  else if (spec.scale === 'fixed') weights = mixed(n, seed, 2);
  const scale = createScale(spec.visible ? 'fixed' : spec.scale, n, weights);
  const s = {
    mode: 'yard', n, weights, scale, visible: !!spec.visible, neighbours: !!spec.neighbours,
    row: range(n), start: range(n), swaps: 0, tons: 0, moves: 0, done: false,
  };
  if (spec.predict) {
    // The player says how many swaps it will take before touching anything.
    s.inv = inversions(weights);
    const below = Math.min(Math.floor(mulberry(seed + 5)() * 5), Math.floor((s.inv - 1) / 2));
    s.choices = range(5).map((i) => s.inv + (i - below) * 2);
    s.guess = null;
  }
  return s;
}

function yardAct(s, a) {
  if (a.type === 'predict') {
    if (s.guess !== null || !s.choices?.includes(a.value)) return say(false, 'Pick one of the numbers.');
    s.guess = a.value;
    return say(true, `You say ${a.value}. Now put the row in order.`);
  }
  if (s.guess === null) return say(false, 'First say how many swaps it will take.');
  if (a.type === 'weigh' || a.type === 'swap') {
    const { i, j } = a;
    if (i === j || !(i >= 0 && i < s.n && j >= 0 && j < s.n)) return say(false, 'Pick two different containers.');
    if (s.neighbours && Math.abs(i - j) !== 1) return say(false, 'The rail crane only reaches two neighbours.');
    if (a.type === 'swap') {
      [s.row[i], s.row[j]] = [s.row[j], s.row[i]];
      s.swaps++;
      s.moves += 2;
      if (s.weights) s.tons += s.weights[s.row[i]] + s.weights[s.row[j]];
      return say(true, `Swapped ${nameOf(s.row[j])} and ${nameOf(s.row[i])}.`);
    }
    const x = s.row[i];
    const y = s.row[j];
    const knew = knownLighter(s.scale.below, x, y) || knownLighter(s.scale.below, y, x);
    const light = s.scale.weigh(x, y);
    const heavy = light === x ? y : x;
    return say(true, `${nameOf(light)} is lighter than ${nameOf(heavy)}.${knew ? ' You could have worked that out.' : ''}`, { light, heavy });
  }
  if (a.type === 'ship') {
    if (s.visible) {
      const wrong = s.row.some((id, k) => k && s.weights[s.row[k - 1]] > s.weights[id]);
      if (wrong) return say(false, 'Not in order yet: lightest goes on the left.');
    } else if (!s.scale.proves(s.row)) {
      for (let k = 1; k < s.n; k++) {
        const l = s.row[k - 1];
        const r = s.row[k];
        if (knownLighter(s.scale.below, r, l)) return say(false, `Your own weighings say ${nameOf(r)} is lighter than ${nameOf(l)}, but it sits to the right.`);
      }
      const left = s.scale.orders();
      if (left > 1) return say(false, `${left.toLocaleString('en-US')} line-ups still fit your weighings, so this is not proven. Weigh neighbours that have no ✓ yet.`);
      return say(false, 'You know the order now. Put the row that way.');
    }
    s.done = true;
    return say(true, 'Shipped.');
  }
  return say(false, 'That crane does not do that.');
}

/* ---------- containers arrive one at a time ---------- */

function arrivalsState(spec) {
  const n = spec.n;
  const scale = createScale('unlucky', n);
  return { mode: 'arrivals', n, scale, line: [0], next: 1, moves: 0, asks: {}, done: false };
}

// The gaps in the line where the newcomer could still belong.
export function openGaps(s) {
  const v = s.next;
  const gaps = [];
  for (let g = 0; g <= s.line.length; g++) {
    const leftOk = s.line.slice(0, g).every((id) => !knownLighter(s.scale.below, v, id));
    const rightOk = s.line.slice(g).every((id) => !knownLighter(s.scale.below, id, v));
    if (leftOk && rightOk) gaps.push(g);
  }
  return gaps;
}

function arrivalsAct(s, a) {
  if (s.done) return say(false, 'All aboard already.');
  if (a.type === 'weigh') {
    const other = s.line[a.k];
    if (other === undefined) return say(false, 'Pick a container in the line.');
    const light = s.scale.weigh(s.next, other);
    s.asks[s.next] = (s.asks[s.next] ?? 0) + 1;
    return say(true, light === s.next ? `${nameOf(s.next)} is lighter than ${nameOf(other)}.` : `${nameOf(s.next)} is heavier than ${nameOf(other)}.`, { light, heavy: light === s.next ? other : s.next });
  }
  if (a.type === 'drop') {
    const gaps = openGaps(s);
    if (gaps.length > 1) {
      return say(false, gaps.includes(a.gap) ? `It might go there, but ${gaps.length} gaps are still possible. Weigh again.` : 'Your weighings rule that gap out.');
    }
    if (gaps[0] !== a.gap) return say(false, 'Your weighings rule that gap out.');
    s.moves += s.line.length - a.gap + 1; // everything to the right shifts over
    s.line.splice(a.gap, 0, s.next);
    s.next++;
    if (s.next >= s.n) s.done = true;
    return say(true, s.done ? 'Every container is in order.' : `${nameOf(s.line[a.gap])} is in. Here comes ${nameOf(s.next)}.`);
  }
  return say(false, 'That crane does not do that.');
}

/* ---------- zipping sorted lanes ---------- */

// The same crane, lopsided: one container to merge into a long sorted lane.
// Front to front could take as many weighings as the lane is long.
function lateOne(s) {
  const long = s.twist;
  const scale = createScale('unlucky', long + 1);
  for (let k = 1; k < long; k++) learn(scale.below, k - 1, k);
  Object.assign(s, { mode: 'arrivals', stage: 2, spent: s.scale.count, n: long + 1, scale, line: range(long), next: long, weights: null, asks: {} });
}

function mergeState(spec, seed) {
  if (spec.queues) {
    // Two lanes already in order, weights set in advance.
    const n = spec.n;
    const rand = mulberry(seed);
    for (;;) {
      const weights = shuffle(range(n).map((i) => i + 1), rand);
      const ids = range(n);
      const lanes = [ids.slice(0, n / 2), ids.slice(n / 2)].map((l) => l.sort((x, y) => weights[x] - weights[y]));
      const need = runNeed(lanes[0].map((i) => weights[i]), lanes[1].map((i) => weights[i]));
      if (need < n - 2) continue; // too easy
      const scale = createScale('fixed', n, weights);
      // Each lane's order is given: that much is known before any weighing.
      for (const lane of lanes) for (let k = 1; k < lane.length; k++) learn(scale.below, lane[k - 1], lane[k]);
      return { mode: 'merge', n, weights, scale, lanes, merging: { a: 0, b: 1, out: [] }, need, twist: spec.twist ?? 0, moves: 0, done: false };
    }
  }
  throw new Error('Unknown merge job');
}

/* ---------- which two lanes to zip next ---------- */

// Zipping sorted lanes of a and b takes at most a + b - 1 weighings.
export const zipCost = (a, b) => a + b - 1;

// The fewest weighings for any order of zipping: always join the two shortest.
export function bestZips(sizes) {
  const left = sizes.slice();
  let cost = 0;
  while (left.length > 1) {
    left.sort((x, y) => x - y);
    const [a, b] = left.splice(0, 2);
    cost += zipCost(a, b);
    left.push(a + b);
  }
  return cost;
}

function orderState(spec, seed) {
  const sets = spec.n > 12 ? spec.bigSets : spec.sets;
  const set = sets[seed % sets.length];
  const lanes = shuffle(set, mulberry(seed));
  return { mode: 'order', n: lanes.reduce((a, b) => a + b, 0), start: lanes.slice(), lanes, spent: 0, zips: [], moves: 0, done: false };
}

function orderAct(s, a) {
  if (a.type !== 'zip' || a.a === a.b || !s.lanes[a.a] || !s.lanes[a.b]) return say(false, 'Pick two different lanes.');
  const x = s.lanes[a.a];
  const y = s.lanes[a.b];
  const waiting = s.lanes.filter((_, k) => k !== a.a && k !== a.b);
  s.zips.push({ a: x, b: y, waiting });
  s.spent += zipCost(x, y);
  s.moves += x + y;
  s.lanes[Math.min(a.a, a.b)] = x + y;
  s.lanes.splice(Math.max(a.a, a.b), 1);
  if (s.lanes.length === 1) s.done = true;
  return say(true, `${x} and ${y} zipped: ${zipCost(x, y)} ${zipCost(x, y) === 1 ? 'weighing' : 'weighings'}.`, { zipped: x + y });
}

// Weighings needed to zip two sorted lists: one per container until a lane runs out.
function runNeed(a, b) {
  let i = 0;
  let j = 0;
  let c = 0;
  while (i < a.length && j < b.length) {
    c++;
    if (a[i] < b[j]) i++;
    else j++;
  }
  return c;
}

function mergeAct(s, a) {
  if (a.type === 'crane' && s.merging?.out.length >= 3) {
    let r;
    do {
      const { a: left, b: right } = s.merging;
      const [x, y] = [s.lanes[left][0], s.lanes[right][0]];
      if (!knownLighter(s.scale.below, x, y) && !knownLighter(s.scale.below, y, x)) mergeAct(s, { type: 'weigh' });
      r = mergeAct(s, { type: 'take', side: knownLighter(s.scale.below, x, y) ? 0 : 1 });
    } while (s.merging && !s.done);
    return r;
  }
  if (s.done) return say(false, 'One lane, in order. Done.');
  if (a.type === 'pick') {
    if (s.merging) return say(false, 'Finish this pair first.');
    if (a.a === a.b || !s.lanes[a.a] || !s.lanes[a.b]) return say(false, 'Pick two different lanes.');
    s.merging = { a: a.a, b: a.b, out: [] };
    return say(true, 'Weigh the two front containers.');
  }
  const m = s.merging;
  if (!m) return say(false, 'Pick two lanes to zip together.');
  const A = s.lanes[m.a];
  const B = s.lanes[m.b];
  if (a.type === 'weigh') {
    const light = s.scale.weigh(A[0], B[0]);
    const heavy = light === A[0] ? B[0] : A[0];
    return say(true, `${nameOf(light)} is lighter than ${nameOf(heavy)}.`, { light, heavy });
  }
  if (a.type === 'take') {
    const from = a.side === 0 ? A : B;
    const other = a.side === 0 ? B : A;
    if (!knownLighter(s.scale.below, from[0], other[0])) {
      return say(false, knownLighter(s.scale.below, other[0], from[0]) ? `${nameOf(other[0])} is lighter: ship it first.` : 'Weigh the two fronts first.');
    }
    m.out.push(from.shift());
    s.moves++;
    if (!A.length || !B.length) {
      const rest = A.length ? A : B;
      s.moves += rest.length;
      const zipped = [...m.out, ...rest];
      s.lanes = s.lanes.filter((_, k) => k !== m.a && k !== m.b);
      s.lanes.push(zipped);
      s.merging = null;
      if (s.lanes.length === 1 && s.twist) {
        lateOne(s);
        return say(true, 'Zipped. Now a twist: one late container, and a lane of eleven. Weigh it against any of them.', { twist: true });
      }
      if (s.lanes.length === 1) s.done = true;
      return say(true, s.done ? 'One lane, in order.' : 'That lane ran out, so the rest rolls straight on. No weighing needed.', { zipped });
    }
    return say(true, 'Shipped to the new lane.');
  }
  return say(false, 'That crane does not do that.');
}

/* ---------- the marker ---------- */

function partitionState(spec, seed) {
  const n = spec.n;
  // Grabbing the end container every time has to fail on this row.
  const enough = splitCost(n) + 2;
  const weights = rowWhere(n, seed, 8, (w) => leftmostCost(w) >= enough + 5 && leftmostCost([...w].reverse()) >= enough + 3);
  const rand = mulberry(seed + 99);
  // The manifest's estimate: close, not exact.
  const rough = weights.map((w) => Math.max(1, w + Math.floor(rand() * 3) - 1));
  return {
    mode: 'partition', n, weights, rough, scale: createScale('fixed', n, weights),
    groups: [range(n)], markers: [], splits: [], moves: 0, done: false,
  };
}

export function splitCost(n) {
  if (n < 2) return 0;
  const left = (n - 1) >> 1;
  return n - 1 + splitCost(left) + splitCost(n - 1 - left);
}

// Weighings if the first container of every group were always the marker.
export function leftmostCost(weights) {
  const go = (g) => {
    if (g.length < 2) return 0;
    const [m, ...rest] = g;
    return rest.length + go(rest.filter((i) => weights[i] < weights[m])) + go(rest.filter((i) => weights[i] > weights[m]));
  };
  return go(range(weights.length));
}

function partitionAct(s, a) {
  if (a.type !== 'marker') return say(false, 'Tap a container to make it the marker.');
  const k = s.groups.findIndex((g) => g.includes(a.id));
  const group = s.groups[k];
  if (!group || group.length < 2) return say(false, 'That one is already home.');
  const light = [];
  const heavy = [];
  for (const id of group) {
    if (id === a.id) continue;
    (s.scale.weigh(id, a.id) === id ? light : heavy).push(id);
    s.moves++;
  }
  s.groups.splice(k, 1, ...[light, [a.id], heavy].filter((g) => g.length));
  s.markers.push(a.id);
  s.splits.push({ id: a.id, light: light.length, heavy: heavy.length });
  if (s.groups.every((g) => g.length === 1)) s.done = true;
  return say(true, `${nameOf(a.id)} is home. ${light.length} lighter went left, ${heavy.length} heavier went right.`, { lighter: light.length, heavier: heavy.length });
}

/* ---------- heaviest and second heaviest ---------- */

function podiumState(spec) {
  return { mode: 'podium', n: spec.n, scale: createScale('champion', spec.n), moves: 0, done: false, podium: null };
}

function podiumAct(s, a) {
  if (s.done) return say(false, 'The podium is set.');
  if (a.type === 'weigh') {
    if (a.i === a.j) return say(false, 'Pick two different containers.');
    const light = s.scale.weigh(a.i, a.j);
    const heavy = light === a.i ? a.j : a.i;
    return say(true, `${nameOf(heavy)} beats ${nameOf(light)}.`, { light, heavy });
  }
  if (a.type === 'name') {
    if (!s.scale.provesHeaviest(a.first)) return say(false, `Not proven: something could still be heavier than ${nameOf(a.first)}.`);
    if (!s.scale.provesSecond(a.first, a.second)) return say(false, `${nameOf(a.first)} is the heaviest. But second place is not settled: more than one container could still be it.`);
    s.done = true;
    s.podium = [a.first, a.second];
    return say(true, 'Proven.');
  }
  return say(false, 'That crane does not do that.');
}

/* ---------- the small dock: more containers than fit ---------- */

function dockState(spec, seed) {
  const n = spec.n;
  const weights = mixed(n, seed, 20);
  return {
    mode: 'dock', n, weights, size: spec.dock, phase: 'runs', ship: range(n), dock: range(spec.dock),
    loaded: spec.dock, run: [], runs: [], fanin: null, lanes: [], out: [], trips: spec.dock, done: false,
  };
}

const lightestOf = (s, ids) => ids.reduce((best, id) => (s.weights[id] < s.weights[best] ? id : best));

function dockAct(s, a) {
  // After one stack by hand, and three tops by hand, the crane can finish the routine.
  if (a.type === 'crane' && s.phase === 'runs' && s.runs.length) {
    while (s.phase === 'runs') dockAct(s, { type: 'unload', id: lightestOf(s, s.dock) });
    return say(true, 'Three sorted stacks. Now zip them into one.');
  }
  if (a.type === 'finish' && s.phase === 'zip' && s.out.length >= 3) {
    const lanes = s.lanes;
    let r;
    do {
      const fronts = s.lanes.filter((l) => l.length).map((l) => l[0]);
      const best = lightestOf(s, fronts);
      r = dockAct(s, { type: 'take', lane: s.lanes.findIndex((l) => l[0] === best) });
    } while (!s.done && s.lanes === lanes);
    return r;
  }
  if (s.phase === 'runs') {
    if (a.type !== 'unload' || !s.dock.includes(a.id)) return say(false, 'Send back the lightest container on the dock.');
    const best = lightestOf(s, s.dock);
    if (a.id !== best) return say(false, `${nameOf(a.id)} is not the lightest on the dock.`);
    s.dock = s.dock.filter((id) => id !== a.id);
    s.run.push(a.id);
    s.trips++;
    if (s.dock.length) return say(true, 'Back to the ship.');
    s.runs.push(s.run);
    s.run = [];
    if (s.loaded < s.n) {
      s.dock = range(Math.min(s.size, s.n - s.loaded)).map((k) => s.loaded + k);
      s.loaded += s.dock.length;
      s.trips += s.dock.length;
      return say(true, 'One sorted stack is back aboard. Next load.');
    }
    s.phase = 'choose';
    return say(true, 'Three sorted stacks. Now zip them into one.');
  }
  if (s.phase === 'choose') {
    if (a.type !== 'fanin' || (a.k !== 2 && a.k !== 3)) return say(false, 'Zip two stacks at a time, or all three?');
    s.fanin = a.k;
    s.phase = 'zip';
    s.lanes = s.runs.splice(0, a.k).map((r) => r.slice());
    return say(true, 'Only the top of each stack comes onto the dock. Take the lightest.');
  }
  if (s.phase === 'zip') {
    const lane = s.lanes[a.lane];
    if (a.type !== 'take' || !lane?.length) return say(false, 'Take the top of one stack.');
    const fronts = s.lanes.filter((l) => l.length).map((l) => l[0]);
    if (lane[0] !== lightestOf(s, fronts)) return say(false, 'A lighter container is on top of another stack.');
    s.out.push(lane.shift());
    s.trips += 2; // onto the dock and back
    if (s.lanes.some((l) => l.length)) return say(true, 'Loaded.');
    if (s.runs.length) {
      s.lanes = [s.out, s.runs.shift()];
      s.out = [];
      return say(true, 'Those two are one stack. Now zip it with the last one: every container comes ashore again.');
    }
    s.done = true;
    s.phase = 'done';
    return say(true, 'One sorted ship.');
  }
  return say(false, 'The ship has sailed.');
}

/* ---------- lanes by label, no scale ---------- */

function radixState(spec, seed) {
  const rand = mulberry(seed);
  const all = [];
  for (let x = 0; x < 4; x++) for (let y = 0; y < 4; y++) all.push(x * 10 + y);
  const codes = shuffle(all, rand).slice(0, spec.n);
  return { mode: 'radix', n: spec.n, codes, row: range(spec.n), digit: null, at: 0, lanes: [[], [], [], []], passes: 0, history: [], moves: 0, done: false };
}

export const digitOf = (code, digit) => (digit === 0 ? Math.floor(code / 10) : code % 10);

function radixAct(s, a) {
  if (s.done) return say(false, 'Sorted.');
  if (a.type === 'digit') {
    if (s.digit !== null) return say(false, 'Finish this pass first.');
    if (a.digit !== 0 && a.digit !== 1) return say(false, 'Choose the first or the second digit.');
    s.digit = a.digit;
    s.at = 0;
    return say(true, `Deal the front container into the lane matching its ${a.digit === 0 ? 'first' : 'second'} digit.`);
  }
  if (s.digit === null) return say(false, 'Choose which digit to read first.');
  const drop = () => {
    const id = s.row[s.at++];
    s.lanes[digitOf(s.codes[id], s.digit)].push(id);
    s.moves++;
  };
  if (a.type === 'drop') {
    const want = digitOf(s.codes[s.row[s.at]], s.digit);
    if (a.lane !== want) return say(false, `Its ${s.digit === 0 ? 'first' : 'second'} digit is ${want}.`);
    drop();
  } else if (a.type === 'rest') {
    while (s.at < s.n) drop();
  } else return say(false, 'That crane does not do that.');
  if (s.at < s.n) return say(true, 'In the lane.');
  s.moves += s.n;
  s.row = s.lanes.flat();
  s.lanes = [[], [], [], []];
  s.passes++;
  s.history.push(s.digit);
  s.digit = null;
  s.done = s.row.every((id, k) => !k || s.codes[s.row[k - 1]] <= s.codes[id]);
  return say(true, s.done ? 'Sorted, and nothing was ever weighed.' : 'Collected, lane 0 first. Look at the row: what is in order now?', { collected: true });
}

/* ---------- build your own quicksort ---------- */

export const CHOICES = {
  pivot: { name: 'Marker', what: 'who splits the pile', options: [['first', 'First one'], ['random', 'Roll dice'], ['three', 'Middle of 3']] },
  cutoff: { name: 'Short stretches', what: 'how to finish small piles', options: [[0, 'Keep splitting'], [16, 'Insert under 16'], [64, 'Insert under 64']] },
  fallback: { name: 'If splits go badly', what: 'the way out', options: [['none', 'Carry on'], ['heap', 'Switch to heap']] },
};
export const CARGO = ['Shuffled', 'In order', 'Backwards', 'Four weights', 'Saboteur'];
const BUILD_N = 2000;

// One crane design against five cargoes. The last is built to hurt it: the
// attacker knows the rules of the crane but not how its dice will fall.
export function trial(cfg) {
  const rows = ['random', 'sorted', 'reversed', 'few'].map((shape) => makeShape(shape, BUILD_N, 3));
  rows.push(killerFor((y) => hybrid(y, cfg, mulberry(99)), BUILD_N));
  const costs = rows.map((row) => {
    const y = makeYard(row);
    hybrid(y, cfg, mulberry(7));
    return y.compares + y.writes;
  });
  return { cfg: { ...cfg }, costs, worst: Math.max(...costs) };
}

export function allDesigns() {
  const out = [];
  for (const [pivot] of CHOICES.pivot.options) for (const [cutoff] of CHOICES.cutoff.options) for (const [fallback] of CHOICES.fallback.options) out.push({ pivot, cutoff, fallback });
  return out;
}

// Three rounds. Each one needs a different part.
export const ROUNDS = [
  {
    name: 'Make even the worst cargo cost under 45,000 steps.', dice: true,
    test: (r) => r.worst < 45000,
  },
  {
    name: 'The auditor bans dice. Worst cargo under 125,000 steps.', dice: false,
    test: (r) => r.worst < 125000,
  },
  {
    name: 'Night traffic. No dice, worst under 125,000, and In order and Backwards under 15,000.', dice: false,
    test: (r) => r.worst < 125000 && r.costs[1] < 15000 && r.costs[2] < 15000,
  },
];

function buildState() {
  return { mode: 'build', n: BUILD_N, cfg: { pivot: 'first', cutoff: 0, fallback: 'none' }, tries: [], round: 0, call: null, hits: 0, done: false };
}

function buildAct(s, a) {
  if (a.type === 'set') {
    if (!CHOICES[a.key]?.options.some(([v]) => v === a.value)) return say(false, 'No such part.');
    if (a.value === 'random' && !ROUNDS[s.round].dice) return say(false, 'No dice in this round.');
    s.cfg = { ...s.cfg, [a.key]: a.value };
    return say(true, '');
  }
  if (a.type === 'call') {
    if (!CARGO[a.cargo]) return say(false, 'No such cargo.');
    s.call = a.cargo;
    return say(true, '');
  }
  if (a.type === 'test') {
    if (s.call === null) return say(false, 'First call it: which cargo will cost this crane most?');
    const r = trial(s.cfg);
    r.round = s.round;
    r.call = s.call;
    r.hit = r.costs[s.call] >= r.worst * 0.99;
    r.passed = ROUNDS[s.round].test(r);
    s.tries.push(r);
    s.hits += r.hit ? 1 : 0;
    s.call = null;
    const worst = CARGO[r.costs.indexOf(r.worst)];
    const called = r.hit ? 'You called it.' : `The worst was ${worst.toLowerCase()}.`;
    if (!r.passed) return say(true, `${called} Not within this round’s rule yet.`, { result: r });
    s.round++;
    if (s.round === ROUNDS.length) {
      s.done = true;
      return say(true, `${called} All three rounds passed.`, { result: r });
    }
    if (!ROUNDS[s.round].dice && s.cfg.pivot === 'random') s.cfg = { ...s.cfg, pivot: 'first' };
    return say(true, `${called} Round passed. ${ROUNDS[s.round].name}`, { result: r });
  }
  if (a.type === 'keep' && s.round) {
    s.done = true;
    return say(true, 'Kept what you built.');
  }
  return say(false, 'Choose the parts, then test.');
}

/* ---------- the list ---------- */

export const JOBS = [
  {
    id: 'first', title: 'First weighing', concept: 'A weighing is a question', teaser: 'Four containers, one balance', mode: 'yard', n: 4, scale: 'fixed', tricky: true,
    bigger: 6,
    brief: 'Line them up, lightest to heaviest.',
    hints: ['Tap two containers, then Weigh.', 'Watch the “Line-ups left” count: a good weighing cuts it in half.', 'Sort two, sort the other two, then compare the two lightest.'],
    par: (s) => ({ unit: 'weighing', used: s.scale.count, three: halvingCost(s.n), two: halvingCost(s.n) + 1 }),
    reveal: {
      name: 'Comparison sorting',
      text: 'Four containers can line up in 24 ways. Each weighing has two answers, so five weighings can tell apart 32 cases but four can only tell 16. No method, however clever, always sorts four in four weighings.',
      sorts: ['binary', 'merge'], facts: ['java', 'python'],
    },
  },
  {
    id: 'rail', title: 'Night shift on the rail', concept: 'One swap fixes one wrong pair', teaser: 'A crane that only reaches next door', mode: 'yard', n: 7, scale: 'fixed', visible: true, neighbours: true, late: true, predict: true,
    bigger: 10,
    brief: 'Only neighbours can swap. Call the number of swaps first.',
    hints: ['A wrong pair is any two containers with the heavier one on the left, however far apart.', 'For each container, count the lighter ones somewhere to its right.', 'Every useful swap fixes exactly one wrong pair, so add those counts up.'],
    facts3: (s) => `This row had ${s.inv} wrong pairs. You called ${s.guess} and made ${s.swaps} swaps.`,
    reveal: {
      name: 'Inversions',
      text: 'A neighbour swap changes the order of exactly one pair. So the number of wrong pairs (inversions) is exactly how many swaps a neighbour-only method needs when it never swaps a right pair. Bubble sort and insertion sort both make that many. They differ in how many questions they ask: watch both on your row.',
      sorts: ['insertion', 'bubble'], facts: ['cpp', 'bubble'],
    },
  },
  {
    id: 'arrivals', title: 'One at a time', concept: 'Halve what is possible', teaser: 'They arrive one at a time', mode: 'arrivals', n: 8,
    bigger: 11,
    brief: 'Slot each newcomer into the line.',
    hints: ['The lit gaps are where the newcomer could still go.', 'Which container, weighed now, leaves the fewest gaps in the worse case?', 'Always weigh against the middle of the lit stretch.'],
    par: (s) => ({ unit: 'weighing', used: s.scale.count, three: halvingCost(s.n), two: halvingCost(s.n) + 4 }),
    reveal: {
      name: 'Binary insertion',
      text: 'Weighing the middle of the possible stretch halves it, so a line of 1,000 needs only 10 weighings to place a newcomer. Shifting containers to make room is still slow: the weighings got cheap, the moves did not.',
      sorts: ['binary', 'insertion'], facts: ['python', 'timsort'],
    },
  },
  {
    id: 'heavy', title: 'Heavy lifting', concept: 'The price of a move picks the method', teaser: 'Every ton costs fuel', mode: 'yard', n: 8, visible: true, heavy: true,
    bigger: 11,
    brief: 'A swap burns fuel for every ton it lifts.',
    hints: ['Follow the loop: who is in the spot that this one belongs in?', 'Around a loop, which container should be the one that moves again and again?', 'The 1t container is home. It can leave for a while, do some carrying, and come back.'],
    par: (s) => {
      const tons = s.start.map((i) => s.weights[i]);
      return { unit: 'ton', used: s.tons, three: liftCost(tons), two: loopCost(tons) };
    },
    facts3: (s) => `The cheapest way for this row lifts ${liftCost(s.start.map((i) => s.weights[i]))} tons. You lifted ${s.tons}.`,
    reveal: {
      name: 'Cycle sort, with a fuel bill',
      text: 'Follow “who sits in my spot” and the row breaks into loops. Working round a loop with its lightest container lifts each of the others once. For a heavy loop it can pay to borrow the lightest container of the whole row, even one already home. The order you end with is the same; what a move costs decides how to get there.',
      sorts: ['selection', 'cycle'], facts: ['writes'],
    },
  },
  {
    id: 'queues', title: 'Two queues', concept: 'Zip when alike, jump when lopsided', teaser: 'Two lanes, already in order', mode: 'merge', n: 8, queues: true, twist: 11,
    bigger: 12,
    brief: 'Both lanes are in order. Make one.',
    hints: ['The lightest of all is at the front of one lane or the other.', 'For the late one: you are not tied to the front. Which single weighing rules out half of the lane?'],
    // The twist asks for halving: four weighings find a place among twelve.
    par: (s) => ({ unit: 'weighing', used: (s.spent ?? 0) + s.scale.count, three: s.need + 4, two: s.need + 7 }),
    reveal: {
      name: 'Merging, and galloping',
      text: 'Zipping front to front sends a container with every weighing: unbeatable when the lanes are alike, and zipping pairs, then pairs of pairs, is merge sort. When one lane is far longer, asking the front again and again is wasteful: jump into the middle instead. Timsort has a version of this: when one run keeps winning it starts galloping, looking 1, 3, 7, 15 places ahead and then halving inside the last jump.',
      sorts: ['merge', 'binary'], facts: ['java', 'rocksdb'],
    },
  },
  {
    id: 'mergeyard', title: 'The merge yard', concept: 'Shortest two first', teaser: 'Lanes of uneven length', mode: 'order', n: 12,
    sets: [[6, 1, 2, 1, 2], [1, 5, 1, 3, 2], [7, 1, 1, 2, 1]],
    bigSets: [[9, 1, 3, 1, 2, 4, 1, 3], [1, 8, 2, 1, 5, 3, 2, 2], [10, 2, 1, 1, 4, 2, 3, 1]],
    bigger: 24,
    brief: 'Sorted lanes of different lengths. The crane zips; you choose which two.',
    hints: ['A container is weighed again every time its lane is zipped.', 'Which lane do you want zipped the fewest times?', 'Join the two shortest lanes. Then look again.'],
    par: (s) => ({ unit: 'weighing', used: s.spent, three: bestZips(s.start), two: bestZips(s.start) + 3 }),
    reveal: {
      name: 'Merge order (Huffman’s rule)',
      text: 'A lane pays again each time it is zipped, so the long ones should join last. Always zipping the two shortest is provably the cheapest order, the rule Huffman found for building codes. Databases tidying their sorted files face the same choice. Timsort faces it with one catch: it may only join neighbouring stretches, so that equal items keep their order.',
      sorts: ['tim', 'merge'], facts: ['python', 'timsort', 'rocksdb'],
    },
  },
  {
    id: 'marker', title: 'The marker', concept: 'A good split is half and half', teaser: 'Split the yard', mode: 'partition', n: 9,
    bigger: 12,
    brief: 'Tap a marker: lighter go left, heavier right.',
    hints: ['After a split the marker never moves again.', 'A very light or very heavy marker leaves almost everything on one side.', 'Choose the one whose rough weight is in the middle of its group.'],
    par: (s) => ({ unit: 'weighing', used: s.scale.count, three: splitCost(s.n) + 2, two: splitCost(s.n) + 6 }),
    facts3: (s) => `Perfect halves every time would take ${splitCost(s.n)} weighings. Always taking the leftmost container on this row would have taken ${leftmostCost(s.weights)}.`,
    reveal: {
      name: 'Quicksort',
      text: 'With middle markers the groups halve each time, giving about n log n weighings. With the lightest as marker every time, the work grows with n squared. Real libraries pick the marker from a sample and switch to a safe method if the splits keep going badly.',
      sorts: ['quick', 'quickFirst', 'intro'], facts: ['cpp', 'go', 'java'],
    },
  },
  {
    id: 'podium', title: 'The podium', concept: 'Keep what the losers told you', teaser: 'Heaviest, and runner-up', mode: 'podium', n: 8,
    bigger: 12,
    brief: 'Prove the heaviest and the second heaviest.',
    hints: ['Run a knockout, like a tennis draw.', 'Who could possibly be second? Only someone who lost to the champion directly.', 'A knockout finds the champion. Then only those it beat directly are left for second.'],
    par: (s) => ({ unit: 'weighing', used: s.scale.count, three: topTwoCost(s.n), two: topTwoCost(s.n) + 2 }),
    reveal: {
      name: 'Tournament and heapsort',
      text: 'A knockout remembers who lost to whom, so the runner-up is among only the few the champion beat: three out of eight. Heapsort keeps that tournament standing and repairs one path after each winner leaves. Finding just the top few never needs a full sort.',
      sorts: ['heap'], facts: ['topn', 'cpp'],
    },
  },
  {
    id: 'dock', title: 'The small dock', concept: 'When it does not fit', teaser: 'More cargo than room', mode: 'dock', n: 12, dock: 4,
    brief: 'Sort the ship with room for only four ashore.',
    hints: ['Sort what fits and put it back as a stack.', 'Sorted stacks can be zipped with only the tops ashore.', 'The dock has room for the tops of all three at once.'],
    par: (s) => ({ unit: 'lift', used: s.trips, three: 48, two: 64 }),
    reveal: {
      name: 'External merge sort',
      text: 'Make sorted runs as big as memory, then merge as many at once as memory allows. Each extra pass reads and writes everything again, so databases merge wide. This is what happens when a sort does not fit in work memory.',
      sorts: ['merge'], facts: ['postgres', 'rocksdb'],
    },
  },
  {
    id: 'labels', title: 'No scale', concept: 'Read, do not compare', teaser: 'The balance is broken', mode: 'radix', n: 9,
    brief: 'No scale. Deal by digit into lanes.',
    hints: ['Containers keep their order inside a lane.', 'Whatever you do last decides the order most strongly.', 'Read the second digit first, then the first.'],
    par: (s) => ({ unit: 'pass', used: s.passes, three: 2, two: 3 }),
    reveal: {
      name: 'Radix sort',
      text: 'Lanes keep arrival order (they are stable), so sorting by the last digit and then the first leaves ties on the first digit already arranged. No two containers are ever compared, so the n log n limit for weighing does not apply. The price: it needs short keys and spare room.',
      sorts: ['radix'], facts: ['cards', 'nvidia', 'postgres'],
    },
  },
  {
    id: 'five', title: 'Five in seven', concept: 'Every question must split evenly', teaser: 'The hard one', mode: 'yard', n: 5, scale: 'unlucky',
    brief: 'Five containers, seven weighings.',
    hints: ['120 possible line-ups, and 2 × 2 × 2 × 2 × 2 × 2 × 2 = 128. There is almost no slack.', 'Start with two pairs, then compare the two heavier ones. That makes a chain of three.', 'Place the fifth into the chain first, at its middle. Then place the last loose one.'],
    par: (s) => ({ unit: 'weighing', used: s.scale.count, three: 7, two: 8 }),
    reveal: {
      name: 'Merge-insertion (Ford and Johnson, 1959)',
      text: 'Seven is the floor, and only a plan where every question splits the remaining line-ups nearly in half reaches it. The trick is to insert each loose container into a chain whose length is one less than a power of two.',
      sorts: ['binary', 'merge'], facts: ['knuth'],
    },
  },
  {
    id: 'dispatch', title: 'Dispatcher', concept: 'The best method depends on the job', teaser: 'Five customers', mode: 'dispatch', n: 0,
    brief: 'Send the right crane to each cargo.',
    hints: [],
    reveal: {
      name: 'No single winner',
      text: 'What is scarce decides: weighings, moves, spare room, worst case, or order of arrival. Library sorts are mixtures for exactly this reason.',
      sorts: ['intro', 'tim', 'radix'], facts: ['cpp', 'java', 'go', 'v8'],
    },
  },
  {
    id: 'own', title: 'Build your own crane', concept: 'Survive the worst day', teaser: 'Design it yourself', mode: 'build', n: 0,
    brief: 'Build a quicksort from parts. Three rounds, five cargoes.',
    hints: ['Look at which cargo is your worst, then ask which part it punishes.', 'A saboteur who knows your rule can build the row that breaks it. Dice, or a way out, can stop that.', 'Ordered rows are cheap when short stretches are finished by insertion and the marker is not the end one.'],
    reveal: {
      name: 'Dice, or a way out',
      text: 'A fixed rule for the marker can always be attacked. Random markers make the attack fail by luck you control; a fallback to heapsort caps the damage even when the rule is known. Short stretches finished by insertion help on ordered rows and cost a little or a lot on shuffled ones. Real libraries combine these.',
      sorts: ['intro', 'quick', 'heap'], facts: ['cpp', 'go', 'java'],
    },
  },
];

export const jobById = (id) => JOBS.find((j) => j.id === id);

// Stars come from the same meter the screen shows while you play.
export function starsOf(job, s) {
  if (job.mode === 'dispatch') return s.right >= 5 ? 3 : s.right >= 4 ? 2 : 1;
  if (job.mode === 'build') return Math.max(1, s.round);
  if (job.predict) {
    // Each neighbour swap fixes or breaks one wrong pair, so any extra shows.
    const wasted = s.swaps + inversions(s.row.map((i) => s.weights[i])) > s.inv;
    return wasted ? 1 : s.guess === s.inv ? 3 : 2;
  }
  const m = job.par(s);
  return starsFor(m.used, m.three, m.two);
}
for (const job of JOBS) job.stars ??= (s) => starsOf(job, s);

const STATES = { yard: yardState, arrivals: arrivalsState, merge: mergeState, partition: partitionState, podium: podiumState, dock: dockState, radix: radixState, order: orderState, build: buildState };
const ACTS = { yard: yardAct, arrivals: arrivalsAct, merge: mergeAct, partition: partitionAct, podium: podiumAct, dock: dockAct, radix: radixAct, order: orderAct, build: buildAct };

export function startJob(job, seed = 1) {
  return STATES[job.mode](job, seed);
}

export function act(state, action) {
  if (state.done) return say(false, 'This job is finished.');
  return ACTS[state.mode](state, action);
}

export { fewestPossible };
