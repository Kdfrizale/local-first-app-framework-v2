// The other seat in a practice hand: both hands are dealt at the start, the app
// plays theirs and says "go" for them. Their cards are for playing only. Nothing
// here hands them to the advice, which is built by adviceInput() from what you
// can see.
import { drawToFront } from '../../sim/rng.js';
import { DECK, JACK, rankOf, valueOfRank } from './cards.js';
import { POLICIES, pegState } from './peg.js';
import { chooseSplit } from './discard.js';
import { pegTable } from './engine.js';
import { GOAL } from './position.js';

const byRank = (a, b) => rankOf(a) - rankOf(b) || a - b;

function split(six, ownCrib) {
  const s = chooseSplit(six, ownCrib, 'crib');
  return { keep: s.keep.map((i) => six[i]).sort(byRank), thrown: s.throw.map((i) => six[i]).sort(byRank) };
}

/**
 * Deal a whole hand: six each and the cut card, both sides throwing as the
 * simulator's sensible player would. Pass `mine` ({ keep, thrown }) to keep your
 * own cards and deal only the rest.
 */
export function dealPractice(rng, iDeal, mine = null) {
  const held = mine ? [...mine.keep, ...mine.thrown] : [];
  const deck = DECK.filter((c) => !held.includes(c));
  drawToFront(deck, mine ? 7 : 13, rng);
  const me = mine ?? split(deck.splice(0, 6), iDeal);
  const them = split(deck.splice(0, 6), !iDeal);
  return { keep: [...me.keep], thrown: [...me.thrown], starter: deck[0], theirs: them.keep, theirThrown: them.thrown };
}

/**
 * Their card, or a "go", at this point. Chosen from their own four, their own
 * throw, the cut card and what has been played. Your unplayed cards are not used.
 */
export function theirMove({ theirs, theirThrown, starter }, table) {
  const played = (who) => table.played.filter((e) => e.who === who).map((e) => e.rank);
  const left = theirs.map(rankOf);
  for (const r of played(1)) left.splice(left.indexOf(r), 1);
  if (!left.some((r) => valueOfRank(r) <= 31 - table.count)) return { who: 1, go: true };
  // Only the number of cards you still hold reaches their choice.
  const s = pegState([new Array(4 - played(0).length).fill(0), left], 1, [[], [...theirThrown.map(rankOf), rankOf(starter), ...played(0), ...played(1)]]);
  s.stack = table.stack.slice();
  s.count = table.count;
  return { who: 1, rank: POLICIES.careful(s) };
}

/** Play their turns until it is yours, the play ends, or someone reaches 121. */
export function advance(hand, { dealer, me = 0, them = 0, events }) {
  const list = events.slice();
  const heels = rankOf(hand.starter) === JACK ? 2 : 0;
  for (;;) {
    const table = pegTable({ keep: hand.keep, dealer, events: list });
    if (table.error || table.over || table.turn !== 1) return list;
    if (me + table.pegged[0] + (dealer ? heels : 0) >= GOAL || them + table.pegged[1] + (dealer ? 0 : heels) >= GOAL) return list;
    list.push(theirMove(hand, table));
  }
}

/** Take back your last card, along with whatever they played after it. */
export function beforeMyLastCard(events) {
  const at = events.map((e) => e.who).lastIndexOf(0);
  return at < 0 ? null : events.slice(0, at);
}

/** Everything the advice is allowed to know: nothing of their hand or throw. */
export const adviceInput = ({ keep, thrown, starter }, { dealer, me, them, events }) => ({ keep, thrown, starter, dealer, me, them, events });
