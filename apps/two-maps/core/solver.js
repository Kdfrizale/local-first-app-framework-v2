// Exhaustive search. The worlds are small, so every reachable state is visited
// and "there is no such route" is a proof, not a guess.
import { startState, stateKey, step, WAIT } from './rules.js';

const movesOf = (world) => (world.ghosts.length ? [0, 1, 2, 3, WAIT] : [0, 1, 2, 3]);

const trace = (node) => {
  const plan = [];
  for (let n = node; n.parent; n = n.parent) plan.push(n.move);
  return plan.reverse();
};

/** A shortest winning plan of at most `max` moves, or null if there is none. */
export function solve(world, max = Infinity) {
  const first = startState(world);
  const seen = new Set([stateKey(first)]);
  let frontier = [{ state: first }];
  const moves = movesOf(world);
  for (let depth = 0; depth < max && frontier.length; depth++) {
    const next = [];
    for (const node of frontier) {
      for (const move of moves) {
        const r = step(world, node.state, move);
        const child = { state: r.state, move, parent: node };
        if (r.out === 'win') return trace(child);
        if (r.out !== 'ok') continue;
        const key = stateKey(r.state);
        if (seen.has(key)) continue;
        seen.add(key);
        next.push(child);
      }
    }
    frontier = next;
  }
  return null;
}

/**
 * Is there one plan of at most `max` moves that wins in both worlds? Null means
 * no plan does, whatever you try. A world that has been won stays won, because
 * the expedition there is already over.
 */
export function solveBoth(a, b, max) {
  const moves = a.ghosts.length || b.ghosts.length ? [0, 1, 2, 3, WAIT] : [0, 1, 2, 3];
  const first = { a: startState(a), b: startState(b) };
  const keyOf = (n) => `${n.a ? stateKey(n.a) : 'W'}|${n.b ? stateKey(n.b) : 'W'}`;
  const seen = new Set([keyOf(first)]);
  let frontier = [first];
  for (let depth = 0; depth < max && frontier.length; depth++) {
    const next = [];
    for (const node of frontier) {
      for (const move of moves) {
        const child = { a: null, b: null, move, parent: node };
        if (node.a) {
          const r = step(a, node.a, move);
          if (r.out === 'ok') child.a = r.state;
          else if (r.out !== 'win') continue;
        }
        if (node.b) {
          const r = step(b, node.b, move);
          if (r.out === 'ok') child.b = r.state;
          else if (r.out !== 'win') continue;
        }
        if (!child.a && !child.b) return trace(child);
        const key = keyOf(child);
        if (seen.has(key)) continue;
        seen.add(key);
        next.push(child);
      }
    }
    frontier = next;
  }
  return null;
}

/** How many different winning plans fit in the budget. */
export function countWins(world, max) {
  const memo = new Map();
  const moves = movesOf(world);
  const count = (state, left) => {
    if (!left) return 0;
    const key = `${stateKey(state)}/${left}`;
    const known = memo.get(key);
    if (known !== undefined) return known;
    let total = 0;
    for (const move of moves) {
      const r = step(world, state, move);
      if (r.out === 'win') total++;
      else if (r.out === 'ok') total += count(r.state, left - 1);
    }
    memo.set(key, total);
    return total;
  };
  return count(startState(world), max);
}
