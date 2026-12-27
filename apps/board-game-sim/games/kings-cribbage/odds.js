// What the other player can do next, worked out over every hand they could be
// holding rather than a sample of them.
//
// First every legal turn on the board is boiled down to the tiles it needs (and,
// where a colour bonus is on offer, which of them must be which colour). Then
// every possible five-tile hand from the tiles not yet seen is looked up in that
// list, weighted by how many ways the bag could have dealt it.
import { lineInfo, MAX_LINE } from './line.js';
import { FACES, HAND } from './tiles.js';
import { stretches, crossing, isEmpty, FIVE_BONUS, COLOUR_BONUS, OPENING_BONUS } from './moves.js';

// One prime per (face value, colour wanted), so the product names a set of tiles.
const PRIMES = [];
for (let n = 2; PRIMES.length < 39; n++) if (PRIMES.every((p) => n % p)) PRIMES.push(n);
const code = (v, want) => PRIMES[(v - 1) * 3 + want]; // want: 0 either colour, 1 light, 2 dark

/** Map from a set of tiles to the most it can score on this board. */
export function requirements(board, size) {
  const table = new Map();
  const seen = new Set();
  const opening = isEmpty(board);
  let coloured = false;

  for (const { d, length, empty, filled } of stretches(board, size)) {
    const k = empty.length;
    if (k > HAND) continue;
    const cells = empty.map((s) => crossing(board, size, s, d));
    if (length === 1 && cells[0].lone) continue;
    if (cells.some((c) => !c.lone && c.scores.every((n) => n < 0))) continue;
    const base = filled.map((s) => board[s].v).sort((a, b) => a - b);
    const baseColour = !filled.length ? 2 : filled.every((s) => board[s].c === board[filled[0]].c) ? board[filled[0]].c : -1;
    // The order of the squares makes no difference to what the tiles must be.
    cells.sort((a, b) => signatureOf(a).localeCompare(signatureOf(b)));
    const signature = `${length}|${base}|${baseColour}|${cells.map(signatureOf).join('/')}`;
    if (seen.has(signature)) continue;
    seen.add(signature);

    const tally = new Array(14).fill(0);
    const picked = [];
    const sets = (from) => {
      if (picked.length === k) {
        const main = length === 1 ? { score: 0, ok: true } : lineInfo([...base, ...picked]);
        if (main.ok) place(0, main.score);
        return;
      }
      for (let v = from; v <= 13; v++) {
        if (!cells.some((c) => c.scores[v] >= 0)) continue;
        picked.push(v);
        tally[v]++;
        sets(v);
        picked.pop();
        tally[v]--;
      }
    };
    const given = [];
    const place = (i, score) => {
      if (i === k) return record(score);
      for (let v = 1; v <= 13; v++) {
        if (!tally[v] || cells[i].scores[v] < 0) continue;
        tally[v]--;
        given.push(v);
        place(i + 1, score + cells[i].scores[v]);
        given.pop();
        tally[v]++;
      }
    };
    const record = (lines) => {
      const score = lines + (k === HAND ? FIVE_BONUS : 0) + (opening ? OPENING_BONUS : 0);
      const wantCross = [];
      for (let i = 0; i < k; i++) if (cells[i].colour >= 0) wantCross.push(i);
      // The line along the turn earns its colour bonus if every tile in it matches.
      const mainColours = [-1];
      if (length === MAX_LINE && baseColour >= 0) mainColours.push(...(baseColour === 2 ? [0, 1] : [baseColour]));
      for (const main of mainColours) {
        for (let mask = 0; mask < 1 << wantCross.length; mask++) {
          const want = given.map(() => (main < 0 ? 0 : main + 1));
          let bonus = main < 0 ? 0 : COLOUR_BONUS;
          let clash = false;
          wantCross.forEach((i, bit) => {
            if (!(mask & (1 << bit))) return;
            const colour = cells[i].colour + 1;
            if (want[i] && want[i] !== colour) clash = true;
            want[i] = colour;
            bonus += COLOUR_BONUS;
          });
          if (clash) continue;
          let key = 1;
          for (let i = 0; i < k; i++) {
            key *= code(given[i], want[i]);
            if (want[i]) coloured = true;
          }
          if ((table.get(key) ?? 0) < score + bonus) table.set(key, score + bonus);
        }
      }
    };
    sets(1);
  }
  table.coloured = coloured;
  return table;
}

const signatureOf = (cell) => `${cell.lone ? 'x' : cell.scores.join('.')}:${cell.colour}`;

/** The ways one more tile can be used: left in hand, or played showing a face. */
function uses(table, type, colour) {
  const out = [];
  for (const v of FACES[type]) {
    out.push(code(v, 0));
    if (table.coloured) out.push(code(v, colour + 1));
  }
  return out;
}

/** The most one known hand of [{ t, c }] can score. */
export function bestForHand(table, hand) {
  let keys = [1];
  let best = 0;
  for (const tile of hand) {
    const ways = uses(table, tile.t, tile.c);
    const more = [];
    for (const key of keys) {
      for (const way of ways) {
        const next = key * way;
        const points = table.get(next);
        if (points > best) best = points;
        more.push(next);
      }
    }
    keys = keys.concat(more);
  }
  return best;
}

export function choose(n, k) {
  let out = 1;
  for (let i = 1; i <= k; i++) out = (out * (n - k + i)) / i;
  return out;
}

/**
 * The other player's best turn over every hand of `left` (a count of each of the
 * 24 kinds). Returns { hands, mean, chance: [{ points, p }], max }.
 */
export function replyOdds(board, size, left) {
  const table = requirements(board, size);
  const total = left.reduce((a, b) => a + b, 0);
  const holding = Math.min(HAND, total);
  const after = new Array(25).fill(0); // tiles of this kind or later
  for (let k = 23; k >= 0; k--) after[k] = after[k + 1] + left[k];
  const ways = uses.bind(null, table);
  const byPoints = new Map();
  const hands = choose(total, holding);

  // Kind by kind, carrying along every set of tiles the part-hand can already
  // make, so hands that start the same way share the work.
  const keys = new Float64Array(20000);
  const deal = (kind, need, weight, length, best) => {
    if (!need) {
      byPoints.set(best, (byPoints.get(best) ?? 0) + weight);
      return;
    }
    if (after[kind] < need) return;
    deal(kind + 1, need, weight, length, best);
    const more = ways(kind >> 1, kind & 1);
    let end = length;
    let top = best;
    for (let n = 1; n <= Math.min(left[kind], need); n++) {
      // Sets using this tile are built on sets from before it, including earlier copies.
      const start = end;
      for (let i = 0; i < start; i++) {
        for (const way of more) {
          const next = keys[i] * way;
          const points = table.get(next);
          if (points > top) top = points;
          keys[end++] = next;
        }
      }
      deal(kind + 1, need - n, weight * choose(left[kind], n), end, top);
    }
  };
  keys[0] = 1;
  if (holding) deal(0, holding, 1, 1, 0);
  else byPoints.set(0, 1);

  const chance = [...byPoints].sort((a, b) => a[0] - b[0]).map(([points, weight]) => ({ points, p: weight / hands }));
  return {
    hands,
    mean: chance.reduce((sum, x) => sum + x.points * x.p, 0),
    chance,
    max: chance.at(-1).points,
  };
}
