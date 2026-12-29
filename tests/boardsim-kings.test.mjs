// Kings Cribbage: the rules, then the app's counting against a second one written
// separately (kings-referee.mjs) and against dealing hands one by one.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lineInfo } from '../apps/board-game-sim/games/kings-cribbage/line.js';
import { emptyBoard, judge, plays, squareOptions, openSquares, boardProblems, completion, bySquare, turnOptions } from '../apps/board-game-sim/games/kings-cribbage/moves.js';
import { requirements, bestForHand, replyOdds, choose } from '../apps/board-game-sim/games/kings-cribbage/odds.js';
import { remaining, typeOf, kindOf, PER_COLOUR, TYPES, FACES } from '../apps/board-game-sim/games/kings-cribbage/tiles.js';
import { card } from '../apps/board-game-sim/games/cribbage/cards.js';
import { SAMPLE } from '../apps/board-game-sim/games/kings-cribbage/sample.js';
import { countShow } from './cribbage-referee.mjs';
import { scoreLine, judgeTurn, allTurns, turnKey } from './kings-referee.mjs';
import { makeRng } from '../apps/board-game-sim/sim/rng.js';

// boardsim-kings-full.mjs runs the same checks over many more positions.
const ROUNDS = Number(process.env.KINGS_ROUNDS || 1);
const A = 1, J = 11, Q = 12, K = 13;

/** A board from rows of face values, e.g. put(13, [[row, col, value, colour]]). */
function put(size, tiles) {
  const board = emptyBoard(size);
  for (const [r, c, v, colour = 0] of tiles) board[r * size + c] = { v, c: colour };
  return board;
}
const at = (r, c, v, colour = 0, size = 13) => ({ at: r * size + c, v, c: colour });

test('the tiles: 104, two colours, and a 6 is the same tile as a 9', () => {
  assert.equal(TYPES.length, 12);
  assert.equal(remaining().reduce((a, b) => a + b), 104);
  assert.equal(PER_COLOUR.reduce((a, b) => a + b), 52);
  assert.equal(typeOf(6), typeOf(9));
});

test('examples from the rules', () => {
  const four = put(13, [[6, 5, 4], [6, 6, 4]]);
  const beside = (tiles) => judge(four, 13, tiles);
  // A jack beside a 4 scores nothing; a jack and an ace beside it make fifteen.
  const one4 = put(13, [[6, 5, 4]]);
  assert.equal(judge(one4, 13, [at(6, 6, J)]).ok, false);
  assert.equal(judge(one4, 13, [at(6, 6, J), at(6, 7, A)]).points, 2);
  // "6 7 8 9 Q" is not allowed: the queen adds nothing.
  assert.equal(lineInfo([6, 7, 8, 9, Q]).ok, false);
  assert.equal(lineInfo([6, 7, 8, 9]).ok, true);
  // Order in the line does not matter.
  assert.equal(lineInfo([5, 3, 4]).score, lineInfo([3, 4, 5]).score);
  assert.equal(beside([at(6, 7, 7)]).ok, true); // 4 4 7 = fifteen and a pair
  assert.equal(lineInfo([3, 3, 3, 3, 3]).score, 22); // five alike 20, and they add to 15
  assert.equal(lineInfo([K, K, K, K, K]).score, 20);
  assert.equal(lineInfo([5, 5, 5, 5, J]).score, 28);
});

test('turn rules and bonuses', () => {
  const empty = emptyBoard(13);
  assert.equal(judge(empty, 13, [at(6, 6, 5)]).ok, false, 'first turn needs two');
  assert.equal(judge(empty, 13, [at(6, 6, 10), at(6, 7, 5)]).points, 12, 'fifteen and the first-turn 10');
  const board = put(13, [[6, 6, 10], [6, 7, 5]]);
  assert.match(judge(board, 13, [at(0, 0, 5), at(0, 1, 10)]).reason, /touch/);
  assert.match(judge(board, 13, [at(6, 8, 5), at(6, 10, 10)]).reason, /gap/);
  assert.match(judge(board, 13, [at(6, 8, 5), at(7, 9, 5)]).reason, /one row or one column/);
  assert.match(judge(board, 13, [at(6, 6, 5)]).reason, /already/);
  assert.equal(judge(board, 13, [at(6, 8, 5)]).points, 6, '10 5 5: two fifteens and a pair');
  const long = put(13, [[6, 1, 5], [6, 2, 5], [6, 3, 5], [6, 4, 5], [6, 5, J]]);
  assert.match(judge(long, 13, [at(6, 6, 5)]).reason, /longer than five/);
  // Four light tiles and a light fifth: +10. A dark fifth gets no bonus.
  const run = put(13, [[6, 2, 2], [6, 3, 3], [6, 4, 4], [6, 5, 5]]);
  const light = judge(run, 13, [at(6, 6, A, 0)]).points;
  assert.equal(light - judge(run, 13, [at(6, 6, A, 1)]).points, 10);
  // All five tiles in one turn: +10. (10+2+3 makes the only fifteen beside the run.)
  const five = [1, 2, 3, 4, 5].map((v, i) => at(6, i, v, i % 2));
  assert.equal(judge(empty, 13, five).points, lineInfo([1, 2, 3, 4, 5]).score + 10 + 10);
});

test('every line of up to five tiles counts the same as the second counter', () => {
  let lines = 0;
  const walk = (values, from) => {
    if (values.length) {
      const mine = lineInfo(values);
      const theirs = scoreLine(values);
      assert.equal(mine.score, theirs.score, values.join(' '));
      assert.equal(mine.ok, theirs.ok, values.join(' '));
      lines++;
    }
    if (values.length < 5) for (let v = from; v <= 13; v++) walk([...values, v], v);
  };
  walk([], 1);
  assert.equal(lines, 8567);
});

test('every five-tile line counts as the cribbage hand it is, without flush or jack', () => {
  let lines = 0;
  const walk = (values, from) => {
    if (values.length === 5) {
      if (values.every((v) => v === values[0])) return; // no deck of cards has five
      const seen = new Map();
      // A different suit for each copy, and the hand never all one suit.
      const cards = values.map((v) => {
        const suit = seen.get(v) ?? 0;
        seen.set(v, suit + 1);
        return { rank: v - 1, suit };
      });
      for (let i = 0; i < 5; i++) cards[i].suit = seen.get(values[i]) > 1 ? cards[i].suit : i % 4;
      // Put a card that is not a jack in the starter's place, and move the suits of
      // any jack off the starter's suit so "his nobs" cannot score.
      cards.sort((a, b) => (a.rank === 10) - (b.rank === 10));
      const starter = cards[0];
      const hand = cards.slice(1);
      let points = countShow(hand.map((c) => card(c.rank, c.suit)), card(starter.rank, starter.suit), false);
      if (hand.every((c) => c.suit === hand[0].suit)) points -= starter.suit === hand[0].suit ? 5 : 4;
      points -= hand.filter((c) => c.rank === 10 && c.suit === starter.suit).length;
      assert.equal(lineInfo(values).score, points, values.join(' '));
      lines++;
      return;
    }
    for (let v = from; v <= 13; v++) walk([...values, v], v);
  };
  walk([], 1);
  assert.equal(lines, 6188 - 13);
});

/** A position reached by legal turns, checked by the referee as it is built. */
function position(rng, size, turns, favour = 0) {
  const board = emptyBoard(size);
  const bag = [];
  remaining().forEach((n, k) => {
    for (let i = 0; i < n; i++) bag.push({ t: k >> 1, c: k & 1 });
  });
  const draw = () => {
    let i = Math.floor(rng() * bag.length);
    // favour: lean towards light tiles, so that one-colour lines turn up.
    if (bag[i].c === 1 && rng() < favour) i = Math.floor(rng() * bag.length);
    return bag.splice(i, 1)[0];
  };
  for (let turn = 0, tries = 0; turn < turns && bag.length >= 5 && tries < turns * 4; tries++) {
    const hand = Array.from({ length: 5 }, draw);
    const list = plays(board, size, hand);
    if (!list.length) {
      bag.push(...hand);
      continue;
    }
    const pick = list[Math.floor(rng() * Math.min(list.length, 6))];
    assert.equal(judgeTurn(board, size, pick.tiles), pick.points);
    for (const p of pick.tiles) board[p.at] = { v: p.v, c: p.c };
    bag.push(...hand.filter((_, i) => !pick.tiles.some((p) => p.hand === i)));
    turn++;
  }
  return { board, bag };
}
const tilesOf = (board) => board.filter(Boolean).map((b) => ({ t: typeOf(b.v), c: b.c }));

test('every turn the app finds is every turn there is, with the same points', (t) => {
  const rng = makeRng(41);
  let turns = 0;
  let coloured = 0;
  for (let round = 0; round < 40 * ROUNDS; round++) {
    const size = 7;
    const { board, bag } = position(rng, size, round % 8, round % 2 ? 0.9 : 0);
    const hand = Array.from({ length: round % 5 === 0 ? 5 : 4 }, () => bag.splice(Math.floor(rng() * bag.length), 1)[0]);
    const mine = plays(board, size, hand);
    const theirs = allTurns(board, size, hand);
    assert.deepEqual(mine.map((p) => `${turnKey(p.tiles)} = ${p.points}`).sort(), [...theirs].map(([k, p]) => `${k} = ${p.points}`).sort(), `round ${round}`);
    turns += mine.length;
    coloured += mine.filter((p) => judge(board, size, p.tiles).bonuses.some((b) => b.name === 'Five of one colour')).length;
    // The quick lookup used for the other player's hands agrees with the list.
    assert.equal(bestForHand(requirements(board, size), hand), mine[0]?.points ?? 0, `best, round ${round}`);
  }
  t.diagnostic(`${40 * ROUNDS} positions, ${turns} turns compared, ${coloured} with the colour bonus`);
  assert.ok(turns > 3000, `${turns} turns compared`);
  assert.ok(coloured > 0, 'the colour bonus came up');
});

test('the squares a tile can go on match a search of every turn', (t) => {
  const rng = makeRng(7);
  let now = 0;
  let later = 0;
  let answers = 0;
  for (let round = 0; round < 6 * ROUNDS; round++) {
    const size = 7;
    const { board, bag } = position(rng, size, 1 + (round % 7));
    // Few enough tiles that the referee can try every turn made from them.
    const supply = Array.from({ length: 6 }, () => bag.splice(Math.floor(rng() * bag.length), 1)[0]);
    const left = new Array(24).fill(0);
    for (const t of supply) left[kindOf(t.t, t.c)]++;
    const every = [...allTurns(board, size, supply).values()];
    const open = openSquares(board, size, left);
    for (let square = 0; square < size * size; square++) {
      if (board[square]) continue;
      for (const option of squareOptions(board, size, square, left)) {
        answers++;
        const using = every.filter((t) => t.tiles.some((p) => p.at === square && p.v === option.v));
        const single = using.filter((t) => t.tiles.length === 1);
        assert.equal(option.now !== null, single.length > 0, `round ${round} square ${square} value ${option.v} alone`);
        if (single.length) assert.equal(option.now, Math.max(...single.map((t) => t.points)));
        assert.equal(option.now !== null || option.later !== null, using.length > 0, `round ${round} square ${square} value ${option.v} at all`);
        if (option.later) assert.ok(judgeTurn(board, size, option.later) !== null, 'the suggested turn is legal');
        assert.equal(Boolean(open.now[square] & (1 << option.v)), option.now !== null);
        assert.equal(Boolean(open.later[square] & (1 << option.v)), option.now === null && option.later !== null);
        if (option.now !== null) now++;
        else if (option.later) later++;
      }
    }
  }
  t.diagnostic(`${6 * ROUNDS} positions, ${answers} square-and-tile answers: ${now} fit alone, ${later} only with others`);
  assert.ok(now > 40 && later > 40, `${now} alone, ${later} with others`);
});

test('a tile with a turn already started only counts what completes it', () => {
  const board = put(13, [[6, 6, 10], [6, 7, 5]]);
  const left = remaining(tilesOf(board));
  const pending = [at(5, 6, 4)];
  const options = squareOptions(board, 13, 4 * 13 + 6, left, pending);
  for (const o of options) {
    if (o.now !== null) assert.ok(judge(board, 13, [...pending, at(4, 6, o.v, o.colour)]).ok);
    if (o.later) assert.ok(judge(board, 13, o.later).ok);
  }
  assert.ok(options.some((o) => o.now !== null));
  assert.equal(completion(board, 13, [at(6, 8, 5), at(0, 0, 5)], left), null);
});

/** Every five-tile draw from a small pool, one at a time, with the referee. */
function dealEveryHand(board, size, pool) {
  const holding = Math.min(5, pool.length);
  const dist = new Map();
  let hands = 0;
  const memo = new Map();
  const walk = (from, hand) => {
    if (hand.length === holding) {
      const key = hand.map((t) => `${t.t}.${t.c}`).sort().join(' ');
      let best = memo.get(key);
      if (best === undefined) memo.set(key, (best = Math.max(0, ...[...allTurns(board, size, hand).values()].map((p) => p.points))));
      dist.set(best, (dist.get(best) ?? 0) + 1);
      hands++;
      return;
    }
    for (let i = from; i < pool.length; i++) walk(i + 1, [...hand, pool[i]]);
  };
  walk(0, []);
  return { hands, dist };
}

test('their answer, counted over every hand, matches dealing every hand', (t) => {
  const rng = makeRng(99);
  for (let round = 0; round < 2 * ROUNDS; round++) {
    const size = 7;
    const { board, bag } = position(rng, size, 2 + (round % 4), round % 2 ? 0.95 : 0);
    const pool = Array.from({ length: 8 }, () => bag.splice(Math.floor(rng() * bag.length), 1)[0]);
    const left = new Array(24).fill(0);
    for (const t of pool) left[kindOf(t.t, t.c)]++;
    const mine = replyOdds(board, size, left);
    const dealt = dealEveryHand(board, size, pool);
    assert.equal(mine.hands, dealt.hands);
    assert.equal(mine.hands, choose(8, 5));
    assert.deepEqual(mine.chance.map((c) => [c.points, Math.round(c.p * mine.hands)]), [...dealt.dist].sort((a, b) => a[0] - b[0]), `round ${round}`);
    t.diagnostic(`position ${round + 1}: all ${dealt.hands} hands give the same spread, ${dealt.dist.size} different scores`);
  }
});

test('their answer from a full bag matches random deals', (t) => {
  const rng = makeRng(5);
  for (let round = 0; round < 3 * ROUNDS; round++) {
    const { board } = position(rng, 13, 4 + (round % 5) * 5, round % 2 ? 0.9 : 0);
    const left = remaining(tilesOf(board));
    const exact = replyOdds(board, 13, left);
    assert.ok(Math.abs(exact.chance.reduce((a, c) => a + c.p, 0) - 1) < 1e-9);
    const pool = [];
    left.forEach((n, k) => {
      for (let i = 0; i < n; i++) pool.push({ t: k >> 1, c: k & 1 });
    });
    const table = requirements(board, 13);
    const deals = 4000;
    // Near the end of a game fewer than five tiles are left to hold.
    const holding = Math.min(5, pool.length);
    let sum = 0;
    let squares = 0;
    for (let i = 0; i < deals; i++) {
      for (let j = 0; j < holding; j++) {
        const x = j + Math.floor(rng() * (pool.length - j));
        [pool[j], pool[x]] = [pool[x], pool[j]];
      }
      const hand = pool.slice(0, holding);
      const best = bestForHand(table, hand);
      if (i % 40 === 0) assert.equal(best, plays(board, 13, hand)[0]?.points ?? 0, 'lookup against the list of turns');
      sum += best;
      squares += best * best;
    }
    const mean = sum / deals;
    const error = Math.sqrt((squares / deals - mean * mean) / deals);
    t.diagnostic(`${exact.hands} hands, counted ${exact.mean.toFixed(3)}, ${deals} dealt ${mean.toFixed(3)} ±${error.toFixed(3)}`);
    assert.ok(Math.abs(mean - exact.mean) < 4 * error + 1e-9, `dealt ${mean.toFixed(3)}, counted ${exact.mean.toFixed(3)}, ±${error.toFixed(3)}`);
  }
});

test('a copied-in board is checked', () => {
  assert.deepEqual(boardProblems(put(13, [[6, 6, 10], [6, 7, 5]]), 13), []);
  assert.match(boardProblems(put(13, [[0, 0, J], [0, 1, 4]]), 13)[0], /not a scoring line/);
  assert.match(boardProblems(put(13, [[0, 0, 10], [0, 1, 5], [5, 5, 10], [5, 6, 5]]), 13)[0], /not joined/);
});

test('the sample game is a game that can really be played', (t) => {
  const { size, turns, rack } = SAMPLE;
  const board = emptyBoard(size);
  turns.forEach((turn, i) => {
    const placed = turn.tiles.map(([at, v, c]) => ({ at, v, c }));
    // Both counters accept each turn, in order, and give it the points recorded.
    assert.equal(judgeTurn(board, size, placed), turn.points, `turn ${i + 1}, second counter`);
    const mine = judge(board, size, placed);
    assert.equal(mine.ok, true, `turn ${i + 1}: ${mine.reason}`);
    assert.equal(mine.points, turn.points);
    for (const p of placed) board[p.at] = { v: p.v, c: p.c };
  });
  assert.deepEqual(boardProblems(board, size), []);
  // No more of any tile than the box holds, counting the ones in your hand.
  const left = remaining(tilesOf(board), rack.map(([type, c]) => ({ t: type, c })));
  assert.ok(left.every((n) => n >= 0), left.join(' '));
  assert.equal(rack.length, 5);
  const down = board.filter(Boolean).length;
  assert.ok(down >= 38 && down <= 56, `${down} tiles: about half way`);
  const hand = rack.map(([type, c]) => ({ t: type, c }));
  t.diagnostic(`${turns.length} turns, ${down} tiles down, ${plays(board, size, hand).length} turns open to the hand`);
});

/** What a list of turns allows on each square: "square:value" -> fewest tiles, most points. */
function allowed(turns, except = []) {
  const out = new Map();
  const skip = new Set(except.map((p) => p.at));
  for (const turn of turns) {
    for (const p of turn.tiles) {
      if (skip.has(p.at)) continue;
      const key = `${p.at}:${p.v}`;
      const have = out.get(key) ?? { tiles: 99, points: 0 };
      out.set(key, { tiles: Math.min(have.tiles, turn.tiles.length), points: Math.max(have.points, turn.points) });
    }
  }
  return out;
}
const asMap = (options) => new Map(options.flatMap((list, at) => (list ?? []).map((o) => [`${at}:${o.v}`, { tiles: o.tiles, points: o.points }])));
const sorted = (map) => [...map].sort(([a], [b]) => a.localeCompare(b));

test('every tile marked on every square, for turns of one to five tiles, matches brute force', (t) => {
  const rng = makeRng(1234);
  let entries = 0;
  let several = 0;
  let coloured = 0;
  let started = 0;
  const most = [0, 0, 0, 0, 0, 0];
  for (let round = 0; round < 8 * ROUNDS; round++) {
    const size = 7;
    const favour = round % 2 ? 0.95 : 0;
    const { board, bag } = position(rng, size, 1 + (round % 7), favour);
    if (favour) bag.sort((a, b) => a.c - b.c); // tiles of one colour, so that bonuses can happen
    const supply = favour ? bag.splice(0, 6) : Array.from({ length: 6 }, () => bag.splice(Math.floor(rng() * bag.length), 1)[0]);
    const left = new Array(24).fill(0);
    for (const tile of supply) left[kindOf(tile.t, tile.c)]++;
    const every = [...allTurns(board, size, supply).values()];
    const mine = asMap(turnOptions(board, size, left));
    assert.deepEqual(sorted(mine), sorted(allowed(every)), `round ${round}`);
    entries += mine.size;
    for (const { tiles } of mine.values()) {
      most[tiles]++;
      if (tiles > 1) several++;
    }
    coloured += every.filter((turn) => judge(board, size, turn.tiles).bonuses.some((b) => b.name === 'Five of one colour')).length;
    // With a turn already begun: only turns that keep those tiles where they are.
    const long = every.find((turn) => turn.tiles.length >= 3);
    if (!long) continue;
    const pending = long.tiles.slice(0, 1 + (round % 2));
    const rest = left.slice();
    for (const p of pending) rest[kindOf(typeOf(p.v), p.c)]--;
    const keeping = every.filter((turn) => pending.every((p) => turn.tiles.some((q) => q.at === p.at && q.v === p.v && q.c === p.c)));
    assert.deepEqual(sorted(asMap(turnOptions(board, size, rest, pending))), sorted(allowed(keeping, pending)), `round ${round}, turn begun`);
    started++;
  }
  t.diagnostic(`${8 * ROUNDS} positions, ${entries} square-and-tile marks, ${several} needing 2 or more tiles (fewest tiles 1-5: ${most.slice(1).join(', ')}), ${coloured} turns with the colour bonus, ${started} with a turn begun`);
  assert.ok(several > entries / 2, `${several} of ${entries}`);
  assert.ok(coloured > 0 && started > 0);
});

test('on the full-size sample board nothing a real hand can do is left unmarked', (t) => {
  const board = emptyBoard(SAMPLE.size);
  for (const turn of SAMPLE.turns) for (const [at, v, c] of turn.tiles) board[at] = { v, c };
  const left = remaining(tilesOf(board));
  const marks = asMap(turnOptions(board, SAMPLE.size, left));
  // Every mark can be made into a real turn.
  for (const key of marks.keys()) {
    const [at, v] = key.split(':').map(Number);
    const c = left[kindOf(typeOf(v), 0)] ? 0 : 1;
    const supply = left.slice();
    supply[kindOf(typeOf(v), c)]--;
    const turn = completion(board, SAMPLE.size, [{ at, v, c }], supply);
    assert.ok(turn && judgeTurn(board, SAMPLE.size, turn) !== null, `no turn for ${key}`);
  }
  // And nothing a dealt hand can do is missing, or scores more than marked.
  const rng = makeRng(55);
  const pool = [];
  left.forEach((n, k) => {
    for (let i = 0; i < n; i++) pool.push({ t: k >> 1, c: k & 1 });
  });
  let seen = 0;
  for (let deal = 0; deal < 150 * ROUNDS; deal++) {
    const rest = pool.slice();
    const hand = Array.from({ length: 5 }, () => rest.splice(Math.floor(rng() * rest.length), 1)[0]);
    for (const [key, real] of allowed(plays(board, SAMPLE.size, hand))) {
      const mark = marks.get(key);
      assert.ok(mark, `${key} is playable but not marked`);
      assert.ok(mark.tiles <= real.tiles && mark.points >= real.points, `${key}: marked ${mark.tiles} tiles ${mark.points}, real ${real.tiles} tiles ${real.points}`);
      seen++;
    }
  }
  t.diagnostic(`${marks.size} marks all made into turns; ${seen} options from ${150 * ROUNDS} dealt hands all inside them`);
});

test('your tiles: each square shows every face you can put there, with its best turn', () => {
  const board = emptyBoard(SAMPLE.size);
  for (const turn of SAMPLE.turns) for (const [at, v, c] of turn.tiles) board[at] = { v, c };
  const hand = SAMPLE.rack.map(([type, c]) => ({ t: type, c }));
  const all = plays(board, SAMPLE.size, hand);
  const marks = bySquare(all);
  let several = 0;
  for (let at = 0; at < SAMPLE.size ** 2; at++) {
    const using = all.filter((turn) => turn.tiles.some((p) => p.at === at));
    const mark = marks.get(at);
    assert.equal(Boolean(mark), using.length > 0);
    if (!mark) continue;
    assert.equal(mark.points, Math.max(...using.map((turn) => turn.points)));
    assert.equal(mark.count, using.length);
    const faces = new Map();
    for (const turn of using) {
      const p = turn.tiles.find((q) => q.at === at);
      const have = faces.get(`${p.v}.${p.c}`) ?? { points: 0, fewest: 99 };
      faces.set(`${p.v}.${p.c}`, { points: Math.max(have.points, turn.points), fewest: Math.min(have.fewest, turn.tiles.length) });
    }
    assert.equal(mark.faces.length, faces.size);
    for (const face of mark.faces) {
      assert.deepEqual({ points: face.points, fewest: face.fewest }, faces.get(`${face.v}.${face.c}`));
      assert.ok(face.turn.tiles.some((p) => p.at === at && p.v === face.v && p.c === face.c));
      assert.ok(hand.some((tile) => tile.c === face.c && FACES[tile.t].includes(face.v)), 'a tile you hold');
    }
    if (mark.faces.every((face) => face.fewest > 1)) several++;
  }
  assert.ok(marks.size >= 10 && several > 0, `${marks.size} squares, ${several} only with several tiles`);
});

test('the marks for any tile carry the same points as judging the tile there', () => {
  const board = emptyBoard(SAMPLE.size);
  for (const turn of SAMPLE.turns) for (const [at, v, c] of turn.tiles) board[at] = { v, c };
  const left = remaining(tilesOf(board));
  const marks = openSquares(board, SAMPLE.size, left);
  let count = 0;
  for (let at = 0; at < board.length; at++) {
    for (let v = 1; v <= 13; v++) {
      const type = typeOf(v);
      const points = [0, 1].filter((c) => left[kindOf(type, c)]).map((c) => judgeTurn(board, SAMPLE.size, [{ at, v, c }])).filter((p) => p !== null);
      const mark = board[at] ? undefined : marks.alone[at]?.find((m) => m.v === v);
      assert.equal(Boolean(mark), !board[at] && points.length > 0, `square ${at}, ${v}`);
      if (mark) {
        assert.equal(mark.points, Math.max(...points));
        count++;
      }
    }
  }
  assert.ok(count > 0);
});
