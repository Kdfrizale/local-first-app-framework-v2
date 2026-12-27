// The play ("pegging"): points as each card lands, and simple policies for how a
// player chooses a card. Only ranks matter here, so hands are arrays of ranks.
import { valueOfRank } from './cards.js';

const PAIRS = [0, 0, 2, 6, 12];

/** Points for the card on top of `stack`, with `count` already including it. */
export function pegPoints(stack, count) {
  let points = count === 15 || count === 31 ? 2 : 0;
  const n = stack.length;
  const top = stack[n - 1];
  let same = 1;
  while (same < n && stack[n - 1 - same] === top) same++;
  if (same > 1) return points + PAIRS[same];
  let seen = 0;
  let low = 13;
  let high = -1;
  let run = 0;
  for (let k = 1; k <= n; k++) {
    const r = stack[n - k];
    if (seen & (1 << r)) break;
    seen |= 1 << r;
    if (r < low) low = r;
    if (r > high) high = r;
    if (k >= 3 && high - low === k - 1) run = k;
  }
  return points + run;
}

/** What scored, in words. */
export function pegReasons(stack, count) {
  const out = [];
  if (count === 15) out.push('fifteen');
  if (count === 31) out.push('31');
  const n = stack.length;
  let same = 1;
  while (same < n && stack[n - 1 - same] === stack[n - 1]) same++;
  if (same > 1) out.push(['', '', 'pair', 'three of a kind', 'four of a kind'][same]);
  else {
    const run = pegPoints(stack, count) - (count === 15 || count === 31 ? 2 : 0);
    if (run) out.push(`run of ${run}`);
  }
  return out;
}

/**
 * A pegging position. `known[p][r]` counts the cards of rank r that player p has
 * seen (own hand, own throw, the starter, everything played).
 */
export function pegState(hands, turn, known = [[], []]) {
  const state = { hands, turn, stack: [], count: 0, last: -1, pegged: [0, 0], known: [new Uint8Array(13), new Uint8Array(13)] };
  for (let p = 0; p < 2; p++) {
    for (const r of hands[p]) state.known[p][r]++;
    for (const r of known[p]) state.known[p][r]++;
  }
  return state;
}

export function cloneState(s) {
  return {
    hands: [s.hands[0].slice(), s.hands[1].slice()],
    turn: s.turn,
    stack: s.stack.slice(),
    count: s.count,
    last: s.last,
    pegged: s.pegged.slice(),
    known: [s.known[0].slice(), s.known[1].slice()],
  };
}

export const fits = (s, r) => valueOfRank(r) <= 31 - s.count;
export const canPlay = (s, p) => s.hands[p].some((r) => fits(s, r));
export const done = (s) => !s.hands[0].length && !s.hands[1].length;

/**
 * Play rank `r` for the player whose turn it is, then settle any "go", so the
 * next turn always belongs to someone who can play. Returns the points the card
 * made and the go/last-card point that followed (to the same player).
 */
export function play(s, r) {
  const p = s.turn;
  const hand = s.hands[p];
  hand.splice(hand.indexOf(r), 1);
  s.known[1 - p][r]++;
  s.stack.push(r);
  s.count += valueOfRank(r);
  s.last = p;
  const points = pegPoints(s.stack, s.count);
  s.pegged[p] += points;
  let go = 0;
  if (s.count === 31) {
    s.count = 0;
    s.stack.length = 0;
    s.turn = 1 - p;
  } else if (canPlay(s, 1 - p)) {
    s.turn = 1 - p;
  } else if (!canPlay(s, p)) {
    go = 1;
    s.pegged[p] += 1;
    s.count = 0;
    s.stack.length = 0;
    s.turn = 1 - p;
  }
  if (!s.hands[s.turn].length) s.turn = 1 - s.turn;
  return { points, go };
}

/**
 * For a position joined half way (the other hand only imagined): if the player
 * to move cannot, they say "go". Returns who got the go point, or -1.
 */
export function sayGo(s) {
  if (canPlay(s, s.turn)) return -1;
  if (canPlay(s, 1 - s.turn)) {
    s.turn = 1 - s.turn;
    return -1;
  }
  const to = s.last;
  s.pegged[to] += 1;
  s.count = 0;
  s.stack.length = 0;
  s.turn = 1 - to;
  if (!s.hands[s.turn].length) s.turn = to;
  return to;
}

const byValue = (a, b) => valueOfRank(b) - valueOfRank(a);

/** The chance a hand of `n` cards drawn from `u` unseen holds none of `m` of them. */
function noneOf(u, m, n) {
  let p = 1;
  for (let i = 0; i < n; i++) p *= Math.max(0, u - m - i) / (u - i);
  return p;
}

const replyRank = new Uint8Array(13);
const replyPoints = new Float64Array(13);
const replyValue = new Float64Array(13);

/**
 * How good playing `r` looks without knowing the other hand: the points now,
 * less what the opponent can expect to do in reply.
 */
export function carefulScore(s, r) {
  const p = s.turn;
  const known = s.known[p];
  const hand = s.hands[p];
  const theirs = s.hands[1 - p].length;
  const count = s.count + valueOfRank(r);
  s.stack.push(r);
  const now = pegPoints(s.stack, count);
  let risk = 0;
  if (count < 31 && theirs) {
    let unseen = 0;
    for (let k = 0; k < 13; k++) unseen += 4 - known[k];
    let n = 0;
    for (let q = 0; q < 13; q++) {
      if (known[q] >= 4 || count + valueOfRank(q) > 31) continue;
      const after = count + valueOfRank(q);
      s.stack.push(q);
      const points = pegPoints(s.stack, after);
      // What I could then make back with another of my cards.
      let back = 0;
      let skipped = false;
      for (const mine of hand) {
        if (mine === r && !skipped) {
          skipped = true;
          continue;
        }
        const total = after + valueOfRank(mine);
        if (total > 31) continue;
        s.stack.push(mine);
        back = Math.max(back, pegPoints(s.stack, total));
        s.stack.pop();
      }
      s.stack.pop();
      // Keep replies sorted by what they would score.
      let at = n++;
      while (at && replyPoints[at - 1] < points) {
        replyRank[at] = replyRank[at - 1];
        replyPoints[at] = replyPoints[at - 1];
        replyValue[at] = replyValue[at - 1];
        at--;
      }
      replyRank[at] = q;
      replyPoints[at] = points;
      replyValue[at] = points - 0.7 * back;
    }
    let better = 0;
    let none = 1;
    for (let i = 0; i < n; i++) {
      better += 4 - known[replyRank[i]];
      const next = noneOf(unseen, better, theirs);
      risk += (none - next) * replyValue[i];
      none = next;
    }
  }
  s.stack.pop();
  let score = now - risk + valueOfRank(r) * 0.012; // shed high cards first
  // Low cards are what win the go and reach 31 later.
  if (!now && r < 3 && hand.length > 1) score -= 0.15;
  return score;
}

export const POLICIES = {
  random(s, rng) {
    const legal = s.hands[s.turn].filter((r) => fits(s, r));
    return legal[Math.floor(rng() * legal.length)];
  },
  greedy(s) {
    let best;
    let points = -1;
    for (const r of s.hands[s.turn].slice().sort(byValue)) {
      if (!fits(s, r)) continue;
      s.stack.push(r);
      const got = pegPoints(s.stack, s.count + valueOfRank(r));
      s.stack.pop();
      if (got > points) {
        best = r;
        points = got;
      }
    }
    return best;
  },
  careful(s) {
    const hand = s.hands[s.turn];
    let best;
    let top = -Infinity;
    let only = true;
    for (const r of hand) {
      if (!fits(s, r)) continue;
      if (best === undefined) best = r;
      else if (r !== best) only = false;
    }
    if (only) return best;
    for (let i = 0; i < hand.length; i++) {
      const r = hand[i];
      if (!fits(s, r) || hand.indexOf(r) !== i) continue;
      const score = carefulScore(s, r);
      if (score > top) {
        top = score;
        best = r;
      }
    }
    return best;
  },
};

/**
 * Play the position out. `need` is how many points each player is from winning;
 * the play stops the moment one gets there. Returns that player, or -1.
 */
export function playOut(s, policies, rng, need = [Infinity, Infinity]) {
  while (!done(s)) {
    const p = s.turn;
    play(s, policies[p](s, rng));
    if (s.pegged[p] >= need[p]) return p;
  }
  return -1;
}

/**
 * Follow a real game from what was seen. `events` are { who, rank } for a card
 * and { who, go: true } when a player cannot go; `left` is how many cards each
 * held. A player with no cards, or whose hand is known (`hands`) and has nothing
 * that fits, passes without being told to.
 */
export function follow(events, first, { left = [4, 4], hands = [] } = {}) {
  const s = { stack: [], played: [], count: 0, turn: first, last: -1, passed: [false, false], left: left.slice(), pegged: [0, 0], goes: [], log: [], over: false, error: '' };
  const mine = hands.map((h) => h && h.slice());
  const reset = () => {
    s.count = 0;
    s.stack = [];
    s.passed = [false, false];
  };
  const goPoint = () => {
    if (s.count && s.last >= 0) {
      s.pegged[s.last] += 1;
      s.log.push({ who: s.last, go: true, points: 1 });
    }
    s.turn = 1 - s.last;
    reset();
  };
  const stuck = (p) => !s.left[p] || s.passed[p] || (mine[p] && !mine[p].some((r) => valueOfRank(r) <= 31 - s.count));
  const settle = () => {
    // A hand that is known passes by itself: note it, unless that player laid the last card.
    if (!s.over && s.count && s.left[s.turn] && !s.passed[s.turn] && mine[s.turn] && s.last !== s.turn && stuck(s.turn)) s.log.push({ who: s.turn, pass: true });
    if (!s.left[0] && !s.left[1]) {
      if (s.count) goPoint();
      s.over = true;
      return;
    }
    if (stuck(s.turn)) {
      s.passed[s.turn] = true;
      if (stuck(1 - s.turn)) {
        goPoint();
        settle();
      } else s.turn = 1 - s.turn;
    }
  };
  settle();
  for (const event of events) {
    if (s.over || event.who !== s.turn) {
      s.error = 'The cards are out of turn.';
      break;
    }
    const p = event.who;
    if (event.go) {
      s.goes.push({ who: p, count: s.count, after: s.played.filter((c) => c.who === p).length });
      s.passed[p] = true;
      if (!(s.last === p && s.passed[1 - p])) s.log.push({ who: p, pass: true });
    } else {
      const total = s.count + valueOfRank(event.rank);
      if (total > 31 || !s.left[p]) {
        s.error = 'That card does not fit under 31.';
        break;
      }
      s.stack.push(event.rank);
      s.count = total;
      s.last = p;
      s.left[p]--;
      if (mine[p]) mine[p].splice(mine[p].indexOf(event.rank), 1);
      const points = pegPoints(s.stack, s.count);
      s.pegged[p] += points;
      s.played.push({ who: p, rank: event.rank, count: s.count, stack: s.stack.slice() });
      s.log.push({ who: p, rank: event.rank, count: s.count, points, reasons: pegReasons(s.stack, s.count) });
      if (s.count === 31) {
        reset();
        s.turn = 1 - p;
      } else if (!s.passed[1 - p]) s.turn = 1 - p;
    }
    settle();
  }
  return s;
}
