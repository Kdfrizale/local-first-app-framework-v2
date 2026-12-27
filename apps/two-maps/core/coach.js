// What the game can teach from what a player was told: how close each mark was,
// what is worth asking next, and a one-minute warm-up.
import { ORANGE, BLUE, BOTH, compile, startState, step, run, neighbour, patrolLoop } from './rules.js';
import { solve, countWins } from './solver.js';
import { makeRandom } from './random.js';
import { viewOf } from './prove.js';

const same = (item, pin) => item.t === pin.t && (!['key', 'door'].includes(pin.t) || (item.k ?? 0) === (pin.k ?? 0));
/** A ghost is right only if its whole walk is. */
const exact = (item, pin) => item.at === pin.at && (pin.t !== 'ghost' || item.path.join() === pin.path.join());

/** Your map with your marks on it: what the planning preview believes. */
export function beliefOf(puzzle, who, pins) {
  const view = viewOf(puzzle, who);
  const taken = new Set(view.items.filter((i) => i.t !== 'ghost').map((i) => i.at));
  // A ghost drifts over anything, so it may share a square with something.
  const marks = pins.filter((m) => m.t !== 'note' && (m.t === 'ghost' || !taken.has(m.at)));
  return { ...view, items: [...view.items, ...marks] };
}

/**
 * Check a player's marks against the other map. For each wrong one, say how it
 * went wrong: the usual slips are one square out, letter and number swapped, and
 * a direction lost on a turned map.
 */
export function scoreMarks(puzzle, who, pins) {
  const { w, h, turn } = puzzle;
  const theirs = puzzle.items.filter((i) => i.who === 1 - who);
  const xy = (at) => [at % w, (at / w) | 0];
  const marks = pins.filter((m) => m.t !== 'note');
  const misses = [];
  for (const pin of marks) {
    const truths = theirs.filter((i) => same(i, pin));
    if (truths.some((i) => exact(i, pin))) continue;
    if (pin.t === 'ghost') {
      misses.push({ pin, how: truths.length ? 'walk' : 'none' });
      continue;
    }
    const [x, y] = xy(pin.at);
    const away = (i) => Math.abs((i.at % w) - x) + Math.abs(((i.at / w) | 0) - y);
    const near = truths.slice().sort((a, b) => away(a) - away(b))[0];
    const where = (test) => truths.find((i) => test(...xy(i.at)));
    let miss = { pin, how: 'none' };
    if (near) {
      const swapped = puzzle.labels !== false && where((a, b) => a === y && b === x);
      const turned = turn && w === h && where((a, b) => (a === w - 1 - x && b === h - 1 - y) || (a === y && b === w - 1 - x) || (a === h - 1 - y && b === x));
      const mirrored = where((a, b) => (a === w - 1 - x && b === y) || (a === x && b === h - 1 - y));
      if (away(near) === 1) miss = { pin, how: 'close', at: near.at };
      else if (swapped) miss = { pin, how: 'swapped', at: swapped.at };
      else if (turned) miss = { pin, how: 'turned', at: turned.at };
      else if (mirrored) miss = { pin, how: 'mirrored', at: mirrored.at };
      else miss = { pin, how: 'off', at: near.at, by: away(near) };
    }
    misses.push(miss);
  }
  return { total: marks.length, right: marks.length - misses.length, misses };
}

/**
 * The most useful thing to ask your partner now. It never tells what is on their
 * map, only what to talk about:
 *   { ask: 'chest' | 'lever' | 'ghost' }   { ask: 'key', k }
 *   { ask: 'square', at }   { ask: 'check', at } (a wrong mark)   { ask: 'nothing' }
 */
export function whatToAsk(puzzle, who, pins) {
  const wrong = scoreMarks(puzzle, who, pins).misses[0];
  if (wrong) return { ask: 'check', at: wrong.pin.at };
  const believed = compile(beliefOf(puzzle, who, pins), { lenient: true });
  if (believed.chest < 0) return { ask: 'chest' };
  const real = compile(puzzle);
  const plan = solve(believed, puzzle.budget);
  // No way at all by what they know: the way through needs something of theirs.
  const route = plan ?? solve(real, puzzle.budget);
  // Only things they have not passed on yet are worth a question.
  const theirs = (at) => !pins.some((m) => m.at === at && m.t !== 'note') && puzzle.items.find((i) => i.who === 1 - who && i.t !== 'ghost' && i.at === at);
  if (!plan) {
    const missing = puzzle.items.find((i) => i.who === 1 - who && (i.t === 'key' || i.t === 'lever' || i.t === 'stone') && theirs(i.at));
    if (missing?.t === 'key') return { ask: 'key', k: missing.k ?? 0 };
    if (missing?.t === 'lever') return { ask: 'lever' };
    if (missing) return { ask: 'square', at: missing.at };
  }
  let a = startState(believed);
  let b = startState(real);
  for (const move of route ?? []) {
    const x = step(believed, a, move);
    const y = step(real, b, move);
    if (x.out !== y.out || x.state.at !== y.state.at) {
      if (y.why === 'ghost') return { ask: 'ghost' };
      const here = y.state.at;
      const ahead = move < 4 ? neighbour(puzzle.w, puzzle.h, here, move) : -1;
      if (y.out === 'blocked' && y.why === 'door' && ahead >= 0) {
        const door = puzzle.items.find((i) => i.t === 'door' && i.at === ahead);
        return theirs(ahead) ? { ask: 'square', at: ahead } : { ask: 'key', k: door?.k ?? 0 };
      }
      if (y.out === 'blocked' && y.why === 'gate' && ahead >= 0) return theirs(ahead) ? { ask: 'square', at: ahead } : { ask: 'lever' };
      const spot = [here, ahead, ...y.path, ...x.path].find((at) => at >= 0 && theirs(at));
      // Nothing new on the squares involved: ask about the nearest thing not yet told.
      const near = spot ?? puzzle.items.filter((i) => theirs(i.at) && i.t !== 'ghost')
        .sort((m, n) => Math.abs((m.at % puzzle.w) - (here % puzzle.w)) + Math.abs(((m.at / puzzle.w) | 0) - ((here / puzzle.w) | 0)) - Math.abs((n.at % puzzle.w) - (here % puzzle.w)) - Math.abs(((n.at / puzzle.w) | 0) - ((here / puzzle.w) | 0)))[0]?.at;
      return near === undefined ? { ask: 'nothing' } : { ask: 'square', at: near };
    }
    a = x.state;
    b = y.state;
    if (x.out !== 'ok') break;
  }
  return { ask: 'nothing' };
}

/**
 * The warm-up: the straight way looks clear on your map, a wall you cannot see
 * stops it, and a pit you can see rules out the other side.
 *   . . O . .
 *   S . # . $      the wall (#) is on Blue's map
 *   . . . . .
 */
export const WARMUP = {
  code: 'warmup',
  title: 'Warm-up',
  warmup: true,
  par: 6,
  says: { t: 'wall', at: 7 },
  puzzle: {
    w: 5, h: 3, start: 5, budget: 8, turn: 0, labels: true,
    items: [
      { t: 'chest', at: 9, who: ORANGE },
      { t: 'pit', at: 2, who: ORANGE },
      { t: 'wall', at: 7, who: BLUE },
    ],
  },
};


/** The nine signs a route seal is made of. */
export const SEALS = [
  ['chest', 0, 'stairs'], ['key', 0, 'key'], ['lever', 0, 'lever'], ['stone', 0, 'stone'], ['ghost', 0, 'ghost'],
  ['mark', 0, 'tree'], ['mark', 1, 'tower'], ['mark', 2, 'mushroom'], ['pit', 0, 'pit'],
];

/**
 * Two signs for one player's copy of a route. Each player reads theirs aloud and
 * taps the other's, so a route is walked only when both hold the same one.
 */
export function sealOf(code, plan, who) {
  let n = 0x811c9dc5;
  for (const c of `${code}|${plan.join('')}|${who}`) n = Math.imul(n ^ c.charCodeAt(0), 16777619) >>> 0;
  n = (n ^ (n >>> 15)) >>> 0;
  return [n % SEALS.length, ((n / SEALS.length) >>> 0) % SEALS.length];
}

/**
 * Whose map shows what ended an expedition: 0, 1, or BOTH for the edge of the
 * board and a route that simply ran out. Only that player is shown where.
 */
export function causeOf(puzzle, plan, result) {
  if (result.out === 'win' || result.out === 'short' || result.why === 'edge') return { who: BOTH };
  const move = plan[result.at];
  let at = result.state.at;
  if (result.out === 'blocked') at = neighbour(puzzle.w, puzzle.h, at, move);
  const item = (square) => puzzle.items.find((i) => i.at === square && i.t !== 'ghost' && i.t !== 'mark');
  if (result.why === 'ghost') {
    const ghost = puzzle.items.find((i) => {
      if (i.t !== 'ghost') return false;
      const loop = patrolLoop(i.path);
      return [result.at, result.at + 1].some((t) => loop[t % loop.length] === at);
    });
    return { who: ghost?.who ?? BOTH, at, item: ghost };
  }
  let cause = item(at);
  if (result.why === 'stone') {
    const beyond = neighbour(puzzle.w, puzzle.h, at, move);
    cause = (beyond >= 0 && item(beyond)) || puzzle.items.find((i) => i.t === 'stone');
  }
  return { who: cause?.who ?? BOTH, at, item: cause };
}

/**
 * How many marks each player may carry: the fewest true ones found that make
 * their shortest believed route succeed, plus `spare`. Returns [orange, blue].
 */
export function satchelSizes(puzzle, spare = 1) {
  const real = compile(puzzle);
  return [ORANGE, BLUE].map((who) => {
    const all = puzzle.items.filter((i) => i.who === 1 - who && i.t !== 'mark').map((i) => ({ ...i, who }));
    const wins = (marks) => {
      const plan = solve(compile(beliefOf(puzzle, who, marks), { lenient: true }), puzzle.budget);
      return !!plan && run(real, plan).out === 'win';
    };
    const rng = makeRandom(7 + who);
    let fewest = all.length;
    // Drop marks one at a time while the rest still do, in several orders.
    for (let round = 0; round < 8; round++) {
      let marks = all.slice();
      const order = all.map((item) => [rng(), item]).sort((x, y) => x[0] - y[0]).map((x) => x[1]);
      for (const item of order) {
        const fewer = marks.filter((m) => m !== item);
        if (wins(fewer)) marks = fewer;
      }
      fewest = Math.min(fewest, marks.length);
    }
    return Math.max(2, fewest + spare);
  });
}

/** For each map, the one thing that ruled out the most routes. */
export function whatMattered(puzzle) {
  const all = countWins(compile(puzzle), puzzle.budget);
  return [ORANGE, BLUE].map((who) => {
    let best = null;
    puzzle.items.forEach((item, n) => {
      if (item.who !== who || !['wall', 'pit', 'ice', 'ghost', 'stone'].includes(item.t)) return;
      const without = { ...puzzle, items: puzzle.items.filter((_, i) => i !== n) };
      const ruled = countWins(compile(without), puzzle.budget) - all;
      if (ruled > 0 && (!best || ruled > best.ruled)) best = { item, ruled };
    });
    return best && { who, ...best };
  }).filter(Boolean);
}

/** A square in words: its grid name, or where it lies from the nearest landmark. */
export function placeName(puzzle, at) {
  const { w, labels } = puzzle;
  const [x, y] = [at % w, (at / w) | 0];
  if (labels !== false) return `${'ABCDEFG'[x]}${y + 1}`;
  const marks = puzzle.items.filter((i) => i.t === 'mark');
  const away = (m) => Math.abs((m.at % w) - x) + Math.abs(((m.at / w) | 0) - y);
  const mark = marks.sort((a, b) => away(a) - away(b))[0];
  if (!mark) return `the square ${y + 1} from the north, ${x + 1} from the west`;
  const name = `the ${['tree', 'tower', 'mushroom'][(mark.k ?? 0) % 3]}`;
  const dx = x - (mark.at % w);
  const dy = y - ((mark.at / w) | 0);
  const parts = [];
  if (dy) parts.push(`${Math.abs(dy)} ${dy < 0 ? 'north' : 'south'}`);
  if (dx) parts.push(`${Math.abs(dx)} ${dx < 0 ? 'west' : 'east'}`);
  return parts.length ? `the square ${parts.join(' and ')} of ${name}` : name;
}

