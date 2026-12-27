// The rules of the temple. Everything here is deterministic, so two phones given
// the same puzzle and the same plan always agree, with no server between them.
//
// A puzzle: { w, h, start, budget, turn, labels, items: [{ t, at, who, k?, path? }] }
//   at    a square, numbered row by row from the north-west corner
//   who   0 = on the Orange map, 1 = on the Blue map, 2 = on both
//   t     wall pit ice stone key door lever gate chest ghost mark

export const ORANGE = 0;
export const BLUE = 1;
export const BOTH = 2;
export const WAIT = 4; // moves are 0 north, 1 east, 2 south, 3 west, 4 wait
export const TYPES = ['wall', 'pit', 'ice', 'stone', 'key', 'door', 'lever', 'gate', 'chest', 'ghost', 'mark'];

const DX = [0, 1, 0, -1];
const DY = [-1, 0, 1, 0];

export function neighbour(w, h, at, dir) {
  const x = (at % w) + DX[dir];
  const y = ((at / w) | 0) + DY[dir];
  return x < 0 || y < 0 || x >= w || y >= h ? -1 : y * w + x;
}

/** A ghost walks to the end of its beat and back again. */
export const patrolLoop = (path) => (path.length < 2 ? path : [...path, ...path.slice(1, -1).reverse()]);

const gcd = (a, b) => (b ? gcd(b, a % b) : a);

/**
 * Turn a puzzle into lookup tables. `lenient` is for the planning preview, which
 * only knows one map: a door or gate whose key or lever is on the other map is
 * assumed to be dealt with.
 */
export function compile(puzzle, { lenient = false } = {}) {
  const { w, h } = puzzle;
  const n = w * h;
  const world = {
    w, h, n, start: puzzle.start, chest: -1,
    wall: new Uint8Array(n), pit: new Uint8Array(n), ice: new Uint8Array(n),
    lever: new Uint8Array(n), gate: new Uint8Array(n),
    key: new Uint8Array(n), door: new Uint8Array(n), // 0 none, 1 sun, 2 moon
    stones: [], ghosts: [], period: 1,
    openDoors: 0, openGates: false,
  };
  for (const item of puzzle.items) {
    const { t, at } = item;
    if (t === 'wall' || t === 'pit' || t === 'ice' || t === 'lever' || t === 'gate') world[t][at] = 1;
    else if (t === 'key' || t === 'door') world[t][at] = 1 + (item.k ?? 0);
    else if (t === 'stone') world.stones.push(at);
    else if (t === 'chest') world.chest = at;
    else if (t === 'ghost') {
      const loop = patrolLoop(item.path);
      world.ghosts.push(loop);
      world.period = (world.period * loop.length) / gcd(world.period, loop.length);
    }
  }
  world.stones.sort((a, b) => a - b);
  if (lenient) {
    for (const k of [1, 2]) if (!world.key.includes(k)) world.openDoors |= 1 << (k - 1);
    world.openGates = !world.lever.includes(1);
  }
  return world;
}

export const startState = (world) => ({ at: world.start, keys: 0, flipped: 0, stones: world.stones, filled: [], t: 0 });

export const stateKey = (s) => `${s.at},${s.keys},${s.flipped},${s.stones.join('.')},${s.filled.join('.')},${s.t}`;

export const ghostsAt = (world, t) => world.ghosts.map((loop) => loop[t % loop.length]);

/** Can the explorer step onto this square? Stones are handled by the caller. */
function passable(world, state, at) {
  if (at < 0 || world.wall[at]) return false;
  if (world.door[at] && !((state.keys | world.openDoors) & (1 << (world.door[at] - 1)))) return false;
  if (world.gate[at] && !state.flipped && !world.openGates) return false;
  return true;
}

/** Stones rest on bare floor, ice and open pits only. */
const takesStone = (world, stones, at) =>
  at >= 0 && !world.wall[at] && !world.door[at] && !world.gate[at] && !world.key[at] && !world.lever[at] &&
  at !== world.chest && !stones.includes(at);

const isHole = (world, filled, at) => world.pit[at] === 1 && !filled.includes(at);

const insert = (list, value) => [...list, value].sort((a, b) => a - b);

/**
 * One move. Returns { out, state, path, why, pushed }:
 *   out  'ok' | 'win' | 'blocked' | 'fell' | 'caught'
 *   why  what stopped you, e.g. 'wall', 'door', 'stone'
 *   path the squares entered, in order (more than one on ice)
 */
export function step(world, state, move) {
  const { w, h } = world;
  const t = (state.t + 1) % world.period;
  const haunted = world.ghosts.length ? [...ghostsAt(world, state.t), ...ghostsAt(world, state.t + 1)] : null;
  let { at, keys, flipped, stones, filled } = state;
  const path = [];
  let pushed = null;
  const result = (out, why) => ({ out, why, path, pushed, state: { at, keys, flipped, stones, filled, t } });

  if (move === WAIT) {
    if (world.ghosts.length && ghostsAt(world, state.t + 1).includes(at)) return result('caught', 'ghost');
    return result('ok');
  }

  let next = neighbour(w, h, at, move);
  if (next >= 0 && stones.includes(next)) {
    let to = neighbour(w, h, next, move);
    if (!takesStone(world, stones, to)) return result('blocked', 'stone');
    const way = [next, to];
    stones = stones.filter((s) => s !== next);
    // A pushed stone slides on ice until something stops it.
    while (world.ice[to] && takesStone(world, stones, neighbour(w, h, to, move))) {
      to = neighbour(w, h, to, move);
      way.push(to);
    }
    const sank = isHole(world, filled, to);
    if (sank) filled = insert(filled, to);
    else stones = insert(stones, to);
    pushed = { way, sank };
  }
  if (!passable(world, state, next)) {
    const why = next < 0 ? 'edge' : world.wall[next] ? 'wall' : world.door[next] ? 'door' : 'gate';
    return result('blocked', why);
  }

  for (;;) {
    at = next;
    path.push(at);
    if (haunted?.includes(at)) return result('caught', 'ghost');
    if (isHole(world, filled, at)) return result('fell', 'pit');
    if (world.key[at]) keys |= 1 << (world.key[at] - 1);
    if (world.lever[at]) flipped ^= 1;
    if (at === world.chest) return result('win');
    if (!world.ice[at]) break;
    next = neighbour(w, h, at, move);
    // Sliding: the state may have changed under way (a key picked up mid-slide).
    if (!passable(world, { keys, flipped }, next) || stones.includes(next)) break;
  }
  return result('ok');
}

/** Play a whole plan. It stops at the first thing that ends an expedition. */
export function run(world, plan) {
  let state = startState(world);
  const steps = [];
  for (let i = 0; i < plan.length; i++) {
    const r = step(world, state, plan[i]);
    steps.push(r);
    state = r.state;
    if (r.out !== 'ok') return { out: r.out, why: r.why, at: i, steps, state };
  }
  return { out: 'short', at: plan.length, steps, state };
}
