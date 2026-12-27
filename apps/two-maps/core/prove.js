// "This puzzle needs both of you", proved.
//
// Take one player. Build a second temple that looks exactly the same on their
// map, holds the same things on the other map in different places, and can also
// be solved, yet no single plan wins both temples. Then that player cannot know
// a winning plan from their own map: whatever they pick fails in one of the two,
// and nothing they can see says which one they are in.
import { BOTH, compile, neighbour } from './rules.js';
import { solve, solveBoth } from './solver.js';
import { pick, randomInt } from './random.js';

export const viewOf = (puzzle, who) => ({ ...puzzle, items: puzzle.items.filter((i) => i.who === who || i.who === BOTH) });

/** What is on the other map, ignoring where: the same list in both temples. */
export const inventory = (puzzle, who) =>
  puzzle.items
    .filter((i) => i.who !== who && i.who !== BOTH)
    .map((i) => `${i.t}:${i.k ?? ''}:${i.path?.length ?? ''}`)
    .sort()
    .join(' ');

/** A random straight beat of `length` squares. */
export function randomBeat(rng, w, h, length) {
  for (;;) {
    const dir = randomInt(rng, 2) + 1; // east or south
    const path = [randomInt(rng, w * h)];
    while (path.length < length && path.at(-1) >= 0) path.push(neighbour(w, h, path.at(-1), dir));
    if (path.at(-1) >= 0) return path;
  }
}

/** Move some or all of the other player's things somewhere else. */
function shuffleOther(rng, puzzle, who, howMany) {
  const theirs = puzzle.items.filter((i) => i.who !== who && i.who !== BOTH);
  const moving = new Set();
  while (moving.size < Math.min(howMany, theirs.length)) moving.add(pick(rng, theirs));
  const used = new Set([puzzle.start, ...puzzle.items.filter((i) => !moving.has(i) && i.t !== 'ghost').map((i) => i.at)]);
  const free = [];
  for (let at = 0; at < puzzle.w * puzzle.h; at++) if (!used.has(at)) free.push(at);
  return {
    ...puzzle,
    items: puzzle.items.map((item) => {
      if (!moving.has(item)) return item;
      if (item.t === 'ghost') {
        const path = randomBeat(rng, puzzle.w, puzzle.h, item.path.length);
        return { ...item, at: path[0], path };
      }
      const at = free.splice(randomInt(rng, free.length), 1)[0];
      return { ...item, at };
    }),
  };
}

export const fairStart = (puzzle) => {
  const world = compile(puzzle);
  return world.ghosts.every((loop) => loop[0] !== puzzle.start);
};

/** Does `other` show that `who` cannot solve `puzzle` alone? */
export function isWitness(puzzle, other, who) {
  if (!fairStart(other)) return false;
  const world = compile(other);
  return !!solve(world, puzzle.budget) && !solveBoth(compile(puzzle), world, puzzle.budget);
}

/** Look for such a second temple. Null means none was found, not that none exists. */
export function findWitness(puzzle, who, rng, tries = 300) {
  const theirs = puzzle.items.filter((i) => i.who !== who && i.who !== BOTH).length;
  if (!theirs) return null;
  for (let i = 0; i < tries; i++) {
    const other = shuffleOther(rng, puzzle, who, 1 + randomInt(rng, theirs));
    if (isWitness(puzzle, other, who)) return other;
  }
  return null;
}

/** True when planning on one map alone, as if it were the whole truth, can work. */
export function soloGuessWorks(puzzle, who) {
  const mine = compile(viewOf(puzzle, who), { lenient: true });
  if (mine.chest < 0) return false; // they cannot even see where to go
  const shortest = solve(mine, puzzle.budget);
  return !!shortest && !!solveBoth(mine, compile(puzzle), shortest.length);
}
