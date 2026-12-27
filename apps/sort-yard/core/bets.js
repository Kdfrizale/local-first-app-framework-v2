// "Place your bet": one guess after each job, about the same idea at a large
// size. Every answer is worked out here, not typed in.
import { runSort, makeShape } from './sorts.js';
import { fewestPossible, inversions } from './knowledge.js';
import { topTwoCost } from './jobs.js';

const nearest = (options, value) => options.reduce((a, b) => (Math.abs(Math.log(b / value)) < Math.abs(Math.log(a / value)) ? b : a));
const n = (x) => x.toLocaleString('en-US');
const bet = (ask, options, value, after) => ({ ask, options, answer: nearest(options, value), value, after });

export const BETS = {
  first: () => bet('10 containers. The fewest weighings any method can promise?', [10, 22, 45], fewestPossible(10), () => '10 containers have 3,628,800 line-ups, and it takes 22 halvings to get down to one.'),
  rail: () => {
    const wrong = inversions(makeShape('random', 1000, 9));
    return bet('1,000 shuffled containers, neighbour swaps only. How many swaps?', [1000, 10000, 250000], wrong, () => `This shuffle had ${n(wrong)} wrong pairs. Each swap fixes one.`);
  },
  arrivals: () => bet('A line of 1,000. Weighings to place one more?', [10, 100, 500], Math.ceil(Math.log2(1001)), () => 'Each halving cuts 1,001 gaps in two. Ten of them leave one.'),
  heavy: () => bet('1,000 painted containers. The most swaps ever needed?', [999, 10000, 500000], 999, () => 'One swap can always send a container home, and the last one is then home too.'),
  queues: () => bet('Two sorted lanes of 1,000 each. Weighings at most?', [1999, 20000, 1000000], 1999, () => 'Every weighing ships one container, and the very last needs none.'),
  mergeyard: () => {
    const w = runSort('merge', makeShape('random', 1000, 9)).compares;
    return bet('Merge sort, 1,000 shuffled containers. About how many weighings?', [9000, 50000, 500000], w, () => `A real run took ${n(w)}.`);
  },
  marker: () => {
    const w = runSort('quickFirst', makeShape('sorted', 1000)).compares;
    return bet('1,000 already in order, leftmost marker every time. Weighings?', [10000, 50000, 500000], w, () => `It took ${n(w)}: every split left one side empty.`);
  },
  podium: () => bet('1,024 containers. Weighings to prove the top two?', [1032, 2046, 10000], topTwoCost(1024), () => 'A knockout of 1,023, then only the 10 the winner beat fight for second.'),
  dock: () => bet('100 sorted stacks, zipped two at a time. How many times is everything lifted ashore?', [2, 7, 50], Math.ceil(Math.log2(100)), () => 'Seven rounds. With room to take all 100 tops at once, just one.'),
  labels: () => bet('A million containers with six-digit codes. How many passes?', [6, 20, 1000000], 6, () => 'One per digit, however many containers there are.'),
  own: () => {
    const w = (1e6 * (1e6 - 1)) / 2;
    return bet('A rigged row of a million, first marker, no way out. About how many weighings?', [2e7, 1e9, 5e11], w, () => 'Every split peels off one container, so it is a million squared, halved.');
  },
  five: () => bet('100 containers. The floor on weighings for any method?', [100, 525, 4950], fewestPossible(100), () => 'About 525, against 4,950 pairs: a good method never asks most of them.'),
};
