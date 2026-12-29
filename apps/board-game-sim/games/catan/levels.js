// What each island level asks: a board, three places to build, and one question.
import { CORNERS, COSTS, clear, randomBoard, ways } from './rules.js';
import { production, rollsToBuild } from './odds.js';

export const LEVEL_IDS = [['most', 'Count the dots'], ['settle', 'Second settlement'], ['city', 'City plan']];
export const GOALS = {
  most: 'Which spot earns the most cards?',
  settle: 'Which second spot builds your next settlement soonest?',
  city: 'Which second spot builds your first city soonest?',
};

/** Rolls out of 36 that give a card, counting each touching hex. */
export const pips = (board, corner) => CORNERS[corner].hexes.reduce((s, h) => s + ways(board[h][1]), 0);

const pickFrom = (list, rng) => list[Math.floor(rng() * list.length)];

/** Three corners, no two next to each other or to any in `taken`. */
function three(board, taken, rng, atLeast) {
  const chosen = [];
  for (let attempt = 0; attempt < 200 && chosen.length < 3; attempt++) {
    const c = Math.floor(rng() * CORNERS.length);
    if (clear(c, [...taken, ...chosen]) && pips(board, c) >= atLeast) chosen.push(c);
  }
  return chosen.length === 3 ? chosen : null;
}

export function dealMost(rng = Math.random) {
  for (;;) {
    const board = randomBoard(rng);
    const corners = three(board, [], rng, 4);
    if (!corners) continue;
    const [first, second] = corners.map((c) => pips(board, c)).sort((a, b) => b - a);
    if (first - second >= 2) return { board, mine: [], corners };
  }
}

/** `cost` is 'settlement' or 'city'. Often the spot with the most dots is not the answer. */
export function dealSecond(cost, rng = Math.random) {
  const trap = rng() < 0.6;
  let spare = null;
  for (let attempt = 0; attempt < 300; attempt++) {
    const board = randomBoard(rng);
    const good = CORNERS.map((_, c) => c).filter((c) => pips(board, c) >= 8);
    if (!good.length) continue;
    const first = pickFrom(good, rng);
    const corners = three(board, [first], rng, 4);
    if (!corners) continue;
    const rolls = corners.map((c) => rollsToBuild(production(board, [first, c]), COSTS[cost]));
    const order = rolls.map((_, i) => i).sort((a, b) => rolls[a] - rolls[b]);
    if (rolls[order[1]] < rolls[order[0]] * 1.12) continue; // too close to teach anything
    spare = { board, mine: [first], corners };
    const most = Math.max(...corners.map((c) => pips(board, c)));
    if ((pips(board, corners[order[0]]) < most) === trap) return spare;
  }
  return spare;
}
