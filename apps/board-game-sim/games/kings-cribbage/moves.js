// What may be put on the board, and what it scores.
//
// The board is an array of size*size squares, each null or { v, c }: the face
// value showing (1..13) and the colour (0 light, 1 dark). A turn is 1 to 5 new
// tiles in one row or column, with no gap once they are down, touching what is
// already there (the first turn needs at least two). Every row and column that a
// new tile is part of must be a scoring line of at most five tiles.
import { lineInfo, MAX_LINE } from './line.js';
import { FACES, HAND, NAMES, typeOf, kindOf } from './tiles.js';

export const FIVE_BONUS = 10; // all five tiles in one turn
export const COLOUR_BONUS = 10; // a five-tile line in one colour
export const OPENING_BONUS = 10; // the first turn of the game

export const emptyBoard = (size) => new Array(size * size).fill(null);
export const isEmpty = (board) => !board.some(Boolean);

/** The squares on either side of `at` along direction d (0 across, 1 down) that hold tiles. */
function neighbours(board, size, at, d) {
  const r = (at / size) | 0;
  const c = at % size;
  const out = [];
  for (const way of [-1, 1]) {
    for (let k = 1; ; k++) {
      const rr = d ? r + way * k : r;
      const cc = d ? c : c + way * k;
      if (rr < 0 || cc < 0 || rr >= size || cc >= size || !board[rr * size + cc]) break;
      out.push(rr * size + cc);
    }
  }
  return out;
}

const squareName = (at, size) => `row ${((at / size) | 0) + 1}, column ${(at % size) + 1}`;
const oneColour = (tiles) => tiles.length === MAX_LINE && tiles.every((t) => t.c === tiles[0].c);

/** Judges a turn: [{ at, v, c }]. Returns { ok, reason } or { ok, points, lines, bonuses }. */
export function judge(board, size, placed) {
  const no = (reason) => ({ ok: false, reason });
  if (!placed.length) return no('Nothing placed yet.');
  if (placed.length > HAND) return no('A turn is at most five tiles.');
  const next = board.slice();
  for (const p of placed) {
    if (next[p.at]) return no('That square already has a tile.');
    next[p.at] = { v: p.v, c: p.c };
  }
  const rows = new Set(placed.map((p) => (p.at / size) | 0));
  const cols = new Set(placed.map((p) => p.at % size));
  if (rows.size > 1 && cols.size > 1) return no('The tiles of one turn must be in one row or one column.');
  const d = rows.size === 1 ? 0 : 1;
  const step = d ? size : 1;
  const at = placed.map((p) => p.at).sort((a, b) => a - b);
  for (let s = at[0]; s <= at.at(-1); s += step) if (!next[s]) return no('The tiles leave a gap.');
  const opening = isEmpty(board);
  if (opening && placed.length < 2) return no('The first turn needs at least two tiles.');
  if (!opening && !placed.some((p) => neighbours(board, size, p.at, 0).length || neighbours(board, size, p.at, 1).length)) {
    return no('A turn must touch a tile already on the board.');
  }

  const lines = [];
  const seen = new Set();
  for (const p of placed) {
    for (const dir of [0, 1]) {
      const cells = [p.at, ...neighbours(next, size, p.at, dir)].sort((a, b) => a - b);
      if (cells.length < 2) continue;
      const key = `${dir}:${cells[0]}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const tiles = cells.map((s) => next[s]);
      const text = tiles.map((t) => NAMES[t.v]).join(' ');
      const where = dir ? `down column ${(p.at % size) + 1}` : `across row ${((p.at / size) | 0) + 1}`;
      if (cells.length > MAX_LINE) return no(`The line ${where} would be longer than five tiles.`);
      const info = lineInfo(tiles.map((t) => t.v));
      if (!info.ok) {
        return no(info.score ? `In ${text} (${where}) not every tile helps to score.` : `${text} (${where}) scores nothing.`);
      }
      lines.push({ cells, dir, score: info.score, info, colour: oneColour(tiles) ? COLOUR_BONUS : 0 });
    }
  }
  if (!lines.length) return no(`The tile at ${squareName(placed[0].at, size)} joins no line.`);
  const bonuses = [];
  const colour = lines.reduce((sum, l) => sum + l.colour, 0);
  if (colour) bonuses.push({ name: 'Five of one colour', points: colour });
  if (placed.length === HAND) bonuses.push({ name: 'All five tiles', points: FIVE_BONUS });
  if (opening) bonuses.push({ name: 'First turn', points: OPENING_BONUS });
  const points = lines.reduce((sum, l) => sum + l.score, 0) + bonuses.reduce((sum, b) => sum + b.points, 0);
  return { ok: true, points, lines, bonuses };
}

/**
 * Every place a turn could go: a stretch of up to five squares that would be a
 * whole line once its empty squares are filled. A single new tile is listed once,
 * under "across". `forced` squares, if given, must be among the empty ones.
 */
export function stretches(board, size, forced = []) {
  const opening = isEmpty(board);
  const out = [];
  const perpendicular = new Map();
  const touches = (at, d) => {
    const key = at * 2 + d;
    let n = perpendicular.get(key);
    if (n === undefined) perpendicular.set(key, (n = neighbours(board, size, at, d).length > 0));
    return n;
  };
  for (let d = 0; d < 2; d++) {
    const step = d ? size : 1;
    for (let line = 0; line < size; line++) {
      // On an empty board every position is as good as any other: offer the middle only.
      if (opening && !forced.length && (d || line !== size >> 1)) continue;
      const base = d ? line : line * size;
      for (let a = 0; a < size; a++) {
        if (a > 0 && board[base + (a - 1) * step]) continue;
        for (let b = a; b < Math.min(size, a + MAX_LINE); b++) {
          if (b + 1 < size && board[base + (b + 1) * step]) continue;
          const empty = [];
          const filled = [];
          for (let i = a; i <= b; i++) {
            const s = base + i * step;
            (board[s] ? filled : empty).push(s);
          }
          if (!empty.length || (empty.length === 1 && d === 1)) continue;
          if (forced.some((s) => !empty.includes(s))) continue;
          if (opening) {
            if (empty.length < 2) continue;
            if (!forced.length && a !== (size - (b - a + 1)) >> 1) continue;
          } else if (!filled.length && !empty.some((s) => touches(s, 1 - d))) continue;
          out.push({ d, length: b - a + 1, empty, filled });
        }
      }
    }
  }
  return out;
}

/**
 * For one empty square of a stretch: the crossing line through it. `allow(v)` is
 * that line's score with value v there, 0 when there is no crossing line, or -1
 * when v may not go there. `colour` is the colour that would earn the crossing
 * line its bonus, or -1.
 */
export function crossing(board, size, at, d) {
  const others = neighbours(board, size, at, 1 - d).map((s) => board[s]);
  const scores = new Int16Array(14).fill(others.length ? -1 : 0);
  if (others.length && others.length < MAX_LINE) {
    const values = others.map((t) => t.v);
    for (let v = 1; v <= 13; v++) {
      const info = lineInfo([...values, v]);
      if (info.ok) scores[v] = info.score;
    }
  }
  const colour = others.length === MAX_LINE - 1 && others.every((t) => t.c === others[0].c) ? others[0].c : -1;
  return { scores, lone: !others.length, colour };
}

const keyOf = (tiles) => tiles.map((t) => t.at * 32 + t.v * 2 + t.c).sort((a, b) => a - b).join(',');

/** Every legal turn that can be made from a hand of [{ t, c }], best first. */
export function plays(board, size, hand) {
  const found = new Map();
  for (const stretch of stretches(board, size)) {
    const { d, length, empty, filled } = stretch;
    if (empty.length > hand.length) continue;
    const cross = empty.map((s) => crossing(board, size, s, d));
    const base = filled.map((s) => board[s].v);
    const chosen = [];
    const taken = new Array(hand.length).fill(false);
    const fill = (i) => {
      if (i === empty.length) {
        // A lone tile's own row is no line: its points are all in the crossing one.
        if (length === 1) {
          if (cross[0].lone) return;
        } else if (!lineInfo([...base, ...chosen.map((t) => t.v)]).ok) return;
        const key = keyOf(chosen);
        if (found.has(key)) return;
        const turn = chosen.map((t) => ({ ...t }));
        const result = judge(board, size, turn);
        if (result.ok) found.set(key, { tiles: turn, points: result.points });
        return;
      }
      for (let h = 0; h < hand.length; h++) {
        if (taken[h]) continue;
        taken[h] = true;
        for (const v of FACES[hand[h].t]) {
          if (cross[i].scores[v] < 0) continue;
          chosen.push({ at: empty[i], v, c: hand[h].c, hand: h });
          fill(i + 1);
          chosen.pop();
        }
        taken[h] = false;
      }
    };
    fill(0);
  }
  return [...found.values()].sort((a, b) => b.points - a.points || a.tiles.length - b.tiles.length || keyOf(a.tiles).localeCompare(keyOf(b.tiles)));
}

/**
 * Can a legal turn be completed that includes all of `placed` ([{ at, v, c }]),
 * using `left` (a count for each of the 24 kinds, not counting `placed`)?
 * Returns the whole turn, or null.
 */
export function completion(board, size, placed, left) {
  const forced = placed.map((p) => p.at);
  if (placed.length > HAND || forced.some((s) => board[s])) return null;
  const want = new Map(placed.map((p) => [p.at, p]));
  const supply = left.slice();
  const list = stretches(board, size, forced).sort((a, b) => a.empty.length - b.empty.length);
  for (const { d, length, empty, filled } of list) {
    if (empty.length > HAND) continue;
    const cross = empty.map((s) => crossing(board, size, s, d));
    if (empty.some((s, i) => want.has(s) && cross[i].scores[want.get(s).v] < 0)) continue;
    const base = filled.map((s) => board[s].v).concat(placed.map((p) => p.v));
    const free = empty.map((s, i) => ({ s, scores: cross[i].scores, lone: cross[i].lone })).filter((f) => !want.has(f.s));
    const chosen = [];
    const fill = (i) => {
      if (i === free.length) {
        if (length === 1) return cross[0].lone ? null : [...placed];
        return lineInfo([...base, ...chosen.map((t) => t.v)]).ok ? [...placed, ...chosen] : null;
      }
      for (let v = 1; v <= 13; v++) {
        if (free[i].scores[v] < 0) continue;
        const type = typeOf(v);
        const c = supply[kindOf(type, 0)] > 0 ? 0 : supply[kindOf(type, 1)] > 0 ? 1 : -1;
        if (c < 0) continue;
        supply[kindOf(type, c)]--;
        chosen.push({ at: free[i].s, v, c });
        const done = fill(i + 1);
        chosen.pop();
        supply[kindOf(type, c)]++;
        if (done) return done;
      }
      return null;
    };
    const turn = fill(0);
    if (turn) return turn;
  }
  return null;
}

/**
 * For one empty square: what each face value could do there, as the next tile of
 * the turn holding `pending`. `left` counts the tiles not on the board or in
 * `pending`. Each entry: { v, count, now: points if the turn is legal as it then
 * stands, or null, later: a turn that would make it legal, or null, why }.
 */
export function squareOptions(board, size, at, left, pending = []) {
  const out = [];
  for (let v = 1; v <= 13; v++) {
    const type = typeOf(v);
    const count = left[kindOf(type, 0)] + left[kindOf(type, 1)];
    const entry = { v, count, now: null, later: null, why: '' };
    out.push(entry);
    if (!count) {
      entry.why = 'None left';
      continue;
    }
    let best = null;
    let worst = null; // to notice when the colour of the tile changes the points
    for (const c of [0, 1]) {
      if (!left[kindOf(type, c)]) continue;
      const result = judge(board, size, [...pending, { at, v, c }]);
      if (result.ok) {
        if (!best || result.points > best.points) best = { ...result, c };
        if (!worst || result.points < worst.points) worst = result;
      } else entry.why ||= result.reason;
    }
    if (best) {
      entry.now = best.points;
      entry.colour = best.c;
      entry.colourMatters = worst.points !== best.points;
      continue;
    }
    for (const c of [0, 1]) {
      if (!left[kindOf(type, c)] || entry.later) continue;
      const supply = left.slice();
      supply[kindOf(type, c)]--;
      entry.later = completion(board, size, [...pending, { at, v, c }], supply);
    }
  }
  return out;
}

/**
 * For every empty square, every face value that can go there in some legal turn
 * of one to five tiles (including `pending`), made from the tiles in `left`:
 * [{ v, tiles: the fewest such a turn needs, points: the most one can score }].
 *
 * Every turn is covered without listing them one by one: which tiles go in a
 * line matters, their order along it does not, and empty squares with the same
 * crossing line are interchangeable.
 */
export function turnOptions(board, size, left, pending = []) {
  const out = new Array(size * size).fill(null);
  if (isEmpty(board)) return out; // the first turn may start anywhere
  const fixed = new Map(pending.map((p) => [p.at, p]));
  const found = new Array(size * size);
  const done = new Map(); // what a stretch allows, by everything that decides it

  for (const { d, length, empty, filled } of stretches(board, size, [...fixed.keys()])) {
    const free = empty.filter((at) => !fixed.has(at));
    const k = free.length;
    if (!k || empty.length > HAND) continue;
    const cross = new Map(empty.map((at) => [at, crossing(board, size, at, d)]));
    if (length === 1 && cross.get(empty[0]).lone) continue;
    if ([...fixed].some(([at, p]) => cross.get(at).scores[p.v] < 0)) continue;

    const down = [...filled.map((at) => board[at]), ...fixed.values()]; // already in the line
    const base = down.map((t) => t.v).sort((a, b) => a - b);
    const baseColour = !down.length ? 2 : down.every((t) => t.c === down[0].c) ? down[0].c : -1;
    let ready = 0; // points the pending tiles already make across the line
    for (const [at, p] of fixed) {
      const c = cross.get(at);
      ready += c.scores[p.v] + (c.colour === p.c ? COLOUR_BONUS : 0);
    }

    const groups = new Map(); // squares that no tile can tell apart
    for (const at of free) {
      const key = signatureOf(cross.get(at));
      if (!groups.has(key)) groups.set(key, { key, cell: cross.get(at), squares: [] });
      groups.get(key).squares.push(at);
    }
    const list = [...groups.values()].sort((a, b) => a.key.localeCompare(b.key));
    const signature = `${length}|${base}|${baseColour}|${ready}|${list.map((g) => `${g.key}*${g.squares.length}`).join('/')}`;

    let allows = done.get(signature);
    if (!allows) done.set(signature, (allows = waysToFill(list, k, { length, base, baseColour, ready, left, placed: fixed.size })));
    list.forEach((group, g) => {
      for (const at of group.squares) {
        const here = (found[at] ??= []);
        allows[g].forEach((option, v) => {
          if (!option) return;
          const tiles = k + fixed.size;
          const have = here[v];
          if (!have) here[v] = { v, tiles, points: option };
          else {
            have.tiles = Math.min(have.tiles, tiles);
            have.points = Math.max(have.points, option);
          }
        });
      }
    });
  }
  found.forEach((here, at) => {
    const list = here.filter(Boolean);
    if (list.length) out[at] = list;
  });
  return out;
}

const signatureOf = (cell) => `${cell.lone ? 'x' : cell.scores.join('.')}:${cell.colour}`;

/** For each group of squares, the most points a turn can make with each value on one of them. */
function waysToFill(groups, k, { length, base, baseColour, ready, left, placed }) {
  const best = groups.map(() => new Array(14).fill(0));
  const spare = FACES.map((_, type) => left[kindOf(type, 0)] + left[kindOf(type, 1)]);
  const room = groups.map((g) => g.squares.length);
  const picked = [];
  const where = [];

  const pick = (from) => {
    if (picked.length === k) {
      const main = length === 1 ? { score: 0, ok: true } : lineInfo([...base, ...picked]);
      if (main.ok) share(0, main.score + ready);
      return;
    }
    for (let v = from; v <= 13; v++) {
      const type = typeOf(v);
      if (!spare[type] || !groups.some((g) => g.cell.scores[v] >= 0)) continue;
      spare[type]--;
      picked.push(v);
      pick(v);
      picked.pop();
      spare[type]++;
    }
  };

  // Which group each picked value goes to; equal values are not swapped round.
  const share = (i, lines) => {
    if (i === k) {
      const points = lines + bonuses() + (k + placed === HAND ? FIVE_BONUS : 0);
      for (let j = 0; j < k; j++) best[where[j]][picked[j]] = Math.max(best[where[j]][picked[j]], points);
      return;
    }
    const v = picked[i];
    for (let g = i && picked[i - 1] === v ? where[i - 1] : 0; g < groups.length; g++) {
      if (!room[g] || groups[g].cell.scores[v] < 0) continue;
      room[g]--;
      where.push(g);
      share(i + 1, lines + groups[g].cell.scores[v]);
      where.pop();
      room[g]++;
    }
  };

  // The most the colour bonuses can add, choosing colours the box still holds.
  const bonuses = () => {
    const across = [];
    for (let i = 0; i < k; i++) if (groups[where[i]].cell.colour >= 0) across.push(i);
    const whole = length === MAX_LINE && baseColour >= 0;
    if (!whole && !across.length) return 0;
    const mains = [-1, ...(whole ? (baseColour === 2 ? [0, 1] : [baseColour]) : [])];
    let most = 0;
    for (const main of mains) {
      for (let mask = 0; mask < 1 << across.length; mask++) {
        const want = new Array(k).fill(main);
        let points = main < 0 ? 0 : COLOUR_BONUS;
        let ok = true;
        across.forEach((i, bit) => {
          if (!(mask & (1 << bit))) return;
          const colour = groups[where[i]].cell.colour;
          if (want[i] >= 0 && want[i] !== colour) ok = false;
          want[i] = colour;
          points += COLOUR_BONUS;
        });
        if (!ok || points <= most) continue;
        const need = new Map();
        for (let i = 0; i < k; i++) {
          if (want[i] < 0) continue;
          const kind = kindOf(typeOf(picked[i]), want[i]);
          need.set(kind, (need.get(kind) ?? 0) + 1);
        }
        if ([...need].every(([kind, n]) => n <= left[kind])) most = points;
      }
    }
    return most;
  };

  pick(1);
  return best;
}

/**
 * The marks for the whole board: `alone[at]` the faces that can go there as the
 * turn stands plus that one tile, `every[at]` the faces that can go there in any
 * turn (see turnOptions). `now` and `later` are the same as bit sets.
 */
export function openSquares(board, size, left, pending = []) {
  const taken = new Set(pending.map((p) => p.at));
  const now = new Array(size * size).fill(0);
  const later = new Array(size * size).fill(0);
  const alone = new Array(size * size).fill(null); // [{ v, points, only }] where `now`
  const every = turnOptions(board, size, left, pending);
  const single = new Set(stretches(board, size, [...taken]).flatMap((s) => s.empty));
  for (let at = 0; at < size * size; at++) {
    if (board[at] || taken.has(at)) continue;
    if (single.has(at)) {
      for (let v = 1; v <= 13; v++) {
        const type = typeOf(v);
        const results = [0, 1].filter((c) => left[kindOf(type, c)])
          .map((c) => ({ c, result: judge(board, size, [...pending, { at, v, c }]) }))
          .filter((x) => x.result.ok)
          .sort((a, b) => b.result.points - a.result.points);
        if (!results.length) continue;
        now[at] |= 1 << v;
        (alone[at] ??= []).push({ v, points: results[0].result.points, only: results.at(-1).result.points === results[0].result.points ? null : results[0].c });
      }
    }
    for (const o of every[at] ?? []) if (!(now[at] & (1 << o.v))) later[at] |= 1 << o.v;
  }
  return { now, later, alone, every };
}

/** What is wrong with a board that was copied in by hand, as a list of sentences. */
export function boardProblems(board, size) {
  const problems = [];
  const reached = new Set();
  const queue = [];
  for (let d = 0; d < 2; d++) {
    for (let line = 0; line < size; line++) {
      let run = [];
      for (let i = 0; i <= size; i++) {
        const at = d ? i * size + line : line * size + i;
        if (i < size && board[at]) {
          run.push(board[at].v);
          continue;
        }
        const where = d ? `Column ${line + 1}` : `Row ${line + 1}`;
        if (run.length > MAX_LINE) problems.push(`${where}: a line is longer than five tiles.`);
        else if (run.length > 1 && !lineInfo(run).ok) problems.push(`${where}: ${run.map((v) => NAMES[v]).join(' ')} is not a scoring line.`);
        run = [];
      }
    }
  }
  const first = board.findIndex(Boolean);
  if (first >= 0) {
    queue.push(first);
    reached.add(first);
    while (queue.length) {
      const at = queue.pop();
      for (const d of [0, 1]) {
        for (const next of neighbours(board, size, at, d)) {
          if (!reached.has(next)) {
            reached.add(next);
            queue.push(next);
          }
        }
      }
    }
    if (reached.size < board.filter(Boolean).length) problems.push('Some tiles are not joined to the others.');
  }
  return problems;
}

/**
 * From a list of turns, what you can do through each square: every tile face
 * that can sit there (`faces`, each with its best turn and the fewest tiles any
 * turn needs to put it there), and the best of them at the top level.
 */
export function bySquare(turns) {
  const out = new Map(); // at -> { at, v, c, points, turn, count, faces: [] }
  const better = (turn, have) => turn.points > have.points || (turn.points === have.points && turn.tiles.length < have.turn.tiles.length);
  for (const turn of turns) {
    for (const t of turn.tiles) {
      let square = out.get(t.at);
      if (!square) out.set(t.at, (square = { at: t.at, count: 0, byFace: new Map() }));
      square.count++;
      const key = t.v * 2 + t.c;
      const face = square.byFace.get(key);
      if (!face) square.byFace.set(key, { v: t.v, c: t.c, points: turn.points, turn, fewest: turn.tiles.length });
      else {
        face.fewest = Math.min(face.fewest, turn.tiles.length);
        if (better(turn, face)) Object.assign(face, { points: turn.points, turn });
      }
    }
  }
  for (const square of out.values()) {
    square.faces = [...square.byFace.values()].sort((a, b) => b.points - a.points || a.fewest - b.fewest || a.v - b.v || a.c - b.c);
    delete square.byFace;
    const { v, c, points, turn } = square.faces[0];
    Object.assign(square, { v, c, points, turn });
  }
  return out;
}
