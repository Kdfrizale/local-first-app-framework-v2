// A second Kings Cribbage, written straight from the rules and sharing no code
// with the app's. It is slow and plain on purpose: it looks at every subset of
// tiles to count a line, and at every set of squares to find a turn.

const ten = (v) => Math.min(v, 10);

function* subsets(items, from = 0, picked = []) {
  if (picked.length) yield picked;
  for (let i = from; i < items.length; i++) yield* subsets(items, i + 1, [...picked, items[i]]);
}

/** { score, ok } for a line of face values 1..13. */
export function scoreLine(values) {
  const tiles = values.map((v, i) => ({ v, i }));
  const used = new Set();
  let score = 0;
  let longest = 0;
  let runs = [];
  for (const set of subsets(tiles)) {
    if (set.reduce((sum, t) => sum + ten(t.v), 0) === 15) {
      score += 2;
      for (const t of set) used.add(t.i);
    }
    if (set.length === 2 && set[0].v === set[1].v) {
      score += 2;
      for (const t of set) used.add(t.i);
    }
    if (set.length >= 3) {
      const ranks = set.map((t) => t.v).sort((a, b) => a - b);
      if (ranks.every((r, i) => !i || r === ranks[i - 1] + 1)) {
        if (set.length > longest) {
          longest = set.length;
          runs = [];
        }
        if (set.length === longest) runs.push(set);
      }
    }
  }
  for (const set of runs) {
    score += longest;
    for (const t of set) used.add(t.i);
  }
  return { score, ok: values.length >= 2 && values.length <= 5 && score > 0 && used.size === values.length };
}

/** Points for a turn [{ at, v, c }] on a board, or null if it breaks a rule. */
export function judgeTurn(board, size, placed) {
  if (placed.length < 1 || placed.length > 5) return null;
  const grid = [];
  for (let r = 0; r < size; r++) grid.push(board.slice(r * size, (r + 1) * size).map((t) => t && { ...t, fresh: false }));
  const spots = placed.map((p) => ({ r: Math.floor(p.at / size), c: p.at % size, p }));
  for (const { r, c, p } of spots) {
    if (grid[r][c]) return null;
    grid[r][c] = { v: p.v, c: p.c, fresh: true };
  }
  const sameRow = spots.every((s) => s.r === spots[0].r);
  const sameCol = spots.every((s) => s.c === spots[0].c);
  if (!sameRow && !sameCol) return null;
  if (sameRow) {
    const cs = spots.map((s) => s.c);
    for (let c = Math.min(...cs); c <= Math.max(...cs); c++) if (!grid[spots[0].r][c]) return null;
  } else {
    const rs = spots.map((s) => s.r);
    for (let r = Math.min(...rs); r <= Math.max(...rs); r++) if (!grid[r][spots[0].c]) return null;
  }
  const opening = board.every((t) => !t);
  if (opening && placed.length < 2) return null;
  if (!opening) {
    const touching = spots.some(({ r, c }) => [[r - 1, c], [r + 1, c], [r, c - 1], [r, c + 1]]
      .some(([rr, cc]) => grid[rr]?.[cc] && !grid[rr][cc].fresh));
    if (!touching) return null;
  }
  const columns = grid[0].map((_, c) => grid.map((row) => row[c]));
  let points = 0;
  let lines = 0;
  for (const strip of [...grid, ...columns]) {
    let line = [];
    for (const tile of [...strip, null]) {
      if (tile) {
        line.push(tile);
        continue;
      }
      if (line.length >= 2 && line.some((t) => t.fresh)) {
        const { score, ok } = scoreLine(line.map((t) => t.v));
        if (!ok) return null;
        lines++;
        points += score;
        if (line.length === 5 && line.every((t) => t.c === line[0].c)) points += 10;
      }
      line = [];
    }
  }
  if (!lines) return null;
  if (placed.length === 5) points += 10;
  if (opening) points += 10;
  return points;
}

const FACES = [[1], [2], [3], [4], [5], [6, 9], [7], [8], [10], [11], [12], [13]];
export const turnKey = (tiles) => tiles.map((t) => `${t.at}:${t.v}:${t.c}`).sort().join(' ');

/**
 * Every legal turn from a hand of [{ t, c }]: each row and column, each set of
 * its empty squares, each way of putting tiles from the hand on them.
 * Returns Map(turnKey -> { tiles, points }). Use a small board.
 */
export function allTurns(board, size, hand) {
  const found = new Map();
  const opening = board.every((t) => !t);
  for (let d = 0; d < 2; d++) {
    for (let line = 0; line < size; line++) {
      // On an empty board every position is alike: the app lists the middle one only.
      if (opening && (d || line !== Math.floor(size / 2))) continue;
      const squares = Array.from({ length: size }, (_, i) => (d ? i * size + line : line * size + i)).filter((at) => !board[at]);
      for (const set of subsets(squares)) {
        if (set.length > 5 || set.length > hand.length) continue;
        if (opening && set[0] % size !== Math.floor((size - (set.at(-1) - set[0] + 1)) / 2)) continue;
        const taken = new Array(hand.length).fill(false);
        const placed = [];
        const fill = (i) => {
          if (i === set.length) {
            const points = judgeTurn(board, size, placed);
            if (points !== null) found.set(turnKey(placed), { tiles: placed.map((p) => ({ ...p })), points });
            return;
          }
          for (let h = 0; h < hand.length; h++) {
            if (taken[h]) continue;
            taken[h] = true;
            for (const v of FACES[hand[h].t]) {
              placed.push({ at: set[i], v, c: hand[h].c });
              fill(i + 1);
              placed.pop();
            }
            taken[h] = false;
          }
        };
        fill(0);
      }
    }
  }
  return found;
}
