// The island-building game's board and costs, as far as choosing where to settle
// needs them. Resources are kept in this order everywhere.
export const RESOURCES = ['brick', 'wood', 'sheep', 'wheat', 'ore'];
export const DESERT = 5;
export const TERRAIN_COUNTS = [3, 4, 4, 4, 3, 1];
export const NUMBERS = [2, 3, 3, 4, 4, 5, 5, 6, 6, 8, 8, 9, 9, 10, 10, 11, 11, 12];
export const COSTS = {
  road: [1, 1, 0, 0, 0],
  settlement: [1, 1, 1, 1, 0],
  city: [0, 0, 0, 2, 3],
  card: [0, 0, 1, 1, 1],
};
export const COST_NAMES = { road: 'a road', settlement: 'a settlement', city: 'a city', card: 'a development card' };

/** How many of the 36 two-dice rolls make n. */
export const ways = (n) => (n >= 2 && n <= 12 ? 6 - Math.abs(7 - n) : 0);

// ---- the shape of the board: 19 hexes in rows of 3, 4, 5, 4 and 3 ----
const ROWS = [3, 4, 5, 4, 3];
export const WIDTH = Math.sqrt(3); // a hex of radius 1, point at the top

export const HEXES = ROWS.flatMap((count, row) => Array.from({ length: count }, (_, i) => ({
  x: (i - (count - 1) / 2) * WIDTH,
  y: (row - 2) * 1.5,
})));

const corners = new Map();
/** The 54 places to build: where they are, the hexes they touch, and their neighbours. */
export const CORNERS = [];
for (const [h, hex] of HEXES.entries()) {
  const round = [];
  for (let k = 0; k < 6; k++) {
    const a = (Math.PI / 180) * (60 * k - 90);
    const x = hex.x + Math.cos(a);
    const y = hex.y + Math.sin(a);
    const key = `${Math.round(x * 100)},${Math.round(y * 100)}`;
    if (!corners.has(key)) {
      corners.set(key, CORNERS.length);
      CORNERS.push({ x, y, hexes: [], next: new Set() });
    }
    const id = corners.get(key);
    CORNERS[id].hexes.push(h);
    round.push(id);
  }
  for (let k = 0; k < 6; k++) {
    CORNERS[round[k]].next.add(round[(k + 1) % 6]);
    CORNERS[round[(k + 1) % 6]].next.add(round[k]);
  }
}

/** Buildings must be at least two roads apart. */
export const clear = (corner, others) => others.every((o) => o !== corner && !CORNERS[o].next.has(corner));

const shuffle = (list, rng) => {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

const touching = (a, b) => Math.hypot(HEXES[a].x - HEXES[b].x, HEXES[a].y - HEXES[b].y) < WIDTH * 1.1 && a !== b;

/** A random board: [terrain, number] for each hex, with no 6 or 8 side by side. */
export function randomBoard(rng = Math.random) {
  const terrain = TERRAIN_COUNTS.flatMap((n, t) => Array(n).fill(t));
  for (let attempt = 0; ; attempt++) {
    const land = shuffle(terrain, rng);
    const numbers = shuffle(NUMBERS, rng);
    let i = 0;
    const board = land.map((t) => [t, t === DESERT ? 0 : numbers[i++]]);
    const red = board.flatMap(([, n], h) => (n === 6 || n === 8 ? [h] : []));
    if (attempt > 200 || !red.some((a) => red.some((b) => touching(a, b)))) return board;
  }
}
