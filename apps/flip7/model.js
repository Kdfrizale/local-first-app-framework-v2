// Flip 7 scoring and game state. Pure functions, no DOM.
//
// Order of tallying (publisher's rules and FAQ): add the number cards, double
// that if holding x2, then add the + cards, then 15 for seven different numbers.
// A bust scores nothing. The game ends after a round in which someone has reached
// the target; a tie for the lead plays on.

export const NUMBERS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
export const PLUS = [2, 4, 6, 8, 10];
export const FLIP = 7;
export const FLIP_BONUS = 15;
export const DEFAULT_TARGET = 200;
export const MAX_TOTAL = 999;

export const isFlip7 = (entry) => entry?.kind === 'cards' && (entry.numbers?.length ?? 0) >= FLIP;

export function scoreOf(entry) {
  if (entry?.kind === 'total') return Math.max(0, Math.min(MAX_TOTAL, Math.round(Number(entry.points)) || 0));
  if (entry?.kind !== 'cards') return 0;
  const sum = (list) => (list ?? []).reduce((a, b) => a + b, 0);
  return sum(entry.numbers) * (entry.x2 ? 2 : 1) + sum(entry.plus) + (isFlip7(entry) ? FLIP_BONUS : 0);
}

/** How the score was made, e.g. "(3 + 7 + 12) × 2 + 4". */
export function breakdown(entry) {
  if (entry?.kind === 'bust') return 'Bust';
  if (entry?.kind === 'total') return 'Typed total';
  const numbers = [...(entry?.numbers ?? [])].sort((a, b) => a - b);
  const parts = [];
  if (numbers.length) {
    const added = numbers.join(' + ');
    parts.push(entry.x2 ? `${numbers.length > 1 ? `(${added})` : added} × 2` : added);
  }
  parts.push(...[...(entry?.plus ?? [])].sort((a, b) => a - b).map(String));
  if (isFlip7(entry)) parts.push(`${FLIP_BONUS} Flip 7`);
  return parts.join(' + ');
}

export const scoreId = (game, round, seat) => `${game}.${round}.${seat}`;

const playsIn = (seat, round) => !seat.left && (seat.from ?? 1) <= round;

/**
 * Where a game stands. `rows` are the game's score records.
 * A round is complete when everyone playing it has an entry.
 */
export function tally(game, rows) {
  const seats = game.seats ?? [];
  const target = game.target || DEFAULT_TARGET;
  const totals = new Map(seats.map((s) => [s.id, 0]));
  const rounds = new Map();
  let last = 0;
  for (const row of rows) {
    if (!row.entry || !totals.has(row.seat)) continue;
    if (!rounds.has(row.round)) rounds.set(row.round, new Map());
    rounds.get(row.round).set(row.seat, row);
    totals.set(row.seat, totals.get(row.seat) + scoreOf(row.entry));
    last = Math.max(last, row.round);
  }
  const waiting = (round) => seats.filter((s) => playsIn(s, round) && !rounds.get(round)?.has(s.id));
  const complete = last > 0 && waiting(last).length === 0;

  const active = seats.filter((s) => !s.left);
  const best = Math.max(0, ...active.map((s) => totals.get(s.id)));
  const leaders = best > 0 ? active.filter((s) => totals.get(s.id) === best) : [];
  const reached = complete && best >= target;
  const winner = reached && leaders.length === 1 ? leaders[0] : null;
  const current = winner ? last : complete ? last + 1 : Math.max(1, last);

  const dealing = seats.filter((s) => playsIn(s, current));
  return {
    target,
    totals,
    rounds,
    last,
    current,
    best,
    leaders,
    winner,
    tiedAtTarget: reached && leaders.length > 1,
    waiting: winner ? [] : waiting(current),
    // The first seat deals round 1, then the deal passes to the left.
    dealer: winner ? null : (dealing[(current - 1) % dealing.length] ?? null),
  };
}
