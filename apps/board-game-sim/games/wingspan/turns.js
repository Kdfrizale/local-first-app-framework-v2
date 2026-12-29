// The last few actions of a game, searched in full: every order of playing birds,
// gathering food and laying eggs, to find the most points still to be had.
//
// A position: { actions, rows: { forest, grass, water }, food: [5], dice: [6],
// hand: [bird], eggs, room } where each row is { birds, egg, tuck, cache } (how
// many of its birds have each power), `eggs` is what your birds hold and `room`
// how many more they can.
// Simplified: no rolling the feeder again, no trades on the mat, no drawing cards.
import { FACES, MAT, EGG_COST, ROWS } from './rules.js';

const less = (list, i) => list.map((n, k) => (k === i ? n - 1 : n));

/** The row's birds act: returns the points gained and the new egg counts. */
function powers(row, eggs, room) {
  const laid = Math.min(row.egg, room);
  return { points: laid + row.tuck + row.cache, eggs: eggs + laid, room: room - laid };
}

/** Every set of `picks` dice you could take, as the food and dice left over. */
function gathers(dice, food, picks) {
  const out = new Map();
  const take = (d, f, left, from) => {
    const open = left && d.some(Boolean);
    if (!open) {
      out.set(`${d}|${f}`, { dice: d, food: f });
      return;
    }
    for (let face = from; face < 6; face++) {
      if (!d[face]) continue;
      for (const one of FACES[face]) take(less(d, face), f.map((n, k) => (k === one ? n + 1 : n)), left - 1, face);
    }
  };
  take(dice, food, picks, 0);
  return [...out.values()];
}

/** The positions one action can lead to: { move, points, next }. */
export function moves(state) {
  const out = [];
  const actions = state.actions - 1;
  state.hand.forEach((bird, i) => {
    const row = state.rows[bird.row];
    const cost = EGG_COST[row.birds];
    if (cost === undefined || state.eggs < cost) return;
    const food = state.food.slice();
    for (const f of bird.food) if (--food[f] < 0) return;
    const grown = { ...row, birds: row.birds + 1 };
    if (bird.power) grown[bird.power]++;
    out.push({
      move: `play ${bird.name}`, points: bird.points - cost,
      next: { ...state, actions, food, eggs: state.eggs - cost, room: state.room + cost + bird.cap, rows: { ...state.rows, [bird.row]: grown }, hand: state.hand.filter((_, k) => k !== i) },
    });
  });
  for (const name of ROWS) {
    const row = state.rows[name];
    if (name === 'grass') {
      const laid = Math.min(MAT.grass[row.birds], state.room);
      const after = powers(row, state.eggs + laid, state.room - laid);
      out.push({ move: 'lay eggs', points: laid + after.points, next: { ...state, actions, eggs: after.eggs, room: after.room } });
    } else {
      const after = powers(row, state.eggs, state.room);
      const base = { ...state, actions, eggs: after.eggs, room: after.room };
      if (name === 'water') out.push({ move: 'draw cards', points: after.points, next: base });
      else for (const got of gathers(state.dice, state.food, MAT.forest[row.birds])) out.push({ move: 'gain food', points: after.points, next: { ...base, ...got } });
    }
  }
  return out;
}

const keyOf = (s) => `${s.actions}|${s.eggs}|${s.room}|${s.food}|${s.dice}|${s.hand.map((b) => b.name)}|${ROWS.map((r) => `${s.rows[r].birds},${s.rows[r].egg},${s.rows[r].tuck},${s.rows[r].cache}`)}`;

/** The most points still to be had, and the actions that get them. */
export function solve(state, memo = new Map()) {
  if (!state.actions) return { points: 0, line: [] };
  const key = keyOf(state);
  let best = memo.get(key);
  if (best) return best;
  best = { points: -1, line: [] };
  for (const { move, points, next } of moves(state)) {
    const rest = solve(next, memo);
    if (points + rest.points > best.points) best = { points: points + rest.points, line: [move, ...rest.line] };
  }
  memo.set(key, best);
  return best;
}

/** For each first action, the most it can end with, best first. */
export function firstMoves(state) {
  const memo = new Map();
  const out = new Map();
  for (const { move, points, next } of moves(state)) {
    const rest = solve(next, memo);
    const total = points + rest.points;
    if (!out.has(move) || total > out.get(move).total) out.set(move, { move, total, now: points, line: [move, ...rest.line] });
  }
  return [...out.values()].sort((a, b) => b.total - a.total || b.now - a.now);
}
