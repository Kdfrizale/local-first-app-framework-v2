// The two Tripoly choices worth playing out: whether a dealer should trade for
// the unseen spare hand, and which suit to lead in Michigan.
import { evaluate } from '../shared/poker.js';
import { drawToFront } from '../../sim/rng.js';
import { SPACES, masksOf, payCards, michigan, deadCards, handSizes } from './rules.js';

export const DEAL = { hearts: 0, pokerShare: 1, michigan: 2, goOut: 3, split: 4 };
export const DEAL_METRICS = 5;
export const LEAD = { win: 0, lose: 1, stuck: 2, cardsLeft: 3 };
export const LEAD_METRICS = 4;

const DECK = Array.from({ length: 52 }, (_, i) => i);
const at = (name) => SPACES.indexOf(name);

/**
 * What one hand is worth in one dealing of the others. hands[0] is it. chips[] is
 * what lies on each space after everyone has paid in. Poker is a straight
 * showdown (nobody folds or raises) and Michigan is led by the poker winner.
 * Money is counted as chips collected, less the Michigan penalty.
 */
export function worth(hands, chips) {
  const n = hands.length;
  let hearts = 0;
  let sharing = 1;
  for (const space of payCards(hands[0])) {
    if (space === 'eightNineTen') {
      for (let p = 1; p < n; p++) if (payCards(hands[p]).includes(space)) sharing++;
      hearts += Math.floor(chips[at(space)] / sharing);
    } else hearts += chips[at(space)];
  }
  const values = hands.map(evaluate);
  const best = Math.max(...values);
  const winners = values.map((v, p) => (v === best ? p : -1)).filter((p) => p >= 0);
  const share = values[0] === best ? 1 / winners.length : 0;
  // A shared pot: the tied winner nearest the first player leads.
  const leader = winners.find((p) => p > 0) ?? 0;
  const { winner, left } = michigan(hands.map(masksOf), leader);
  let rummy;
  if (winner === 0) rummy = chips[at('kitty')] + left.reduce((a, b) => a + b, 0);
  else rummy = -left[0];
  return { hearts, share, poker: share * chips[at('pot')], rummy, out: winner === 0, split: sharing > 1 };
}

/** Keep your cards (option 0) or trade them, unseen, for the spare (option 1). */
export function dealSim({ hand, players, chips, choose = true }) {
  if (!(players >= 2 && players <= 9)) throw new Error('Two to nine players.');
  if (hand.length < 4 || new Set(hand).size !== hand.length) throw new Error('Enter your whole hand.');
  const rest = DECK.filter((c) => !hand.includes(c));
  const sizes = handSizes(hand.length, players);
  return {
    options: choose ? 2 : 1,
    metrics: DEAL_METRICS,
    trial(rng, out) {
      const deck = drawToFront(rest.slice(), rest.length - 1, rng);
      const others = [];
      let next = 0;
      for (let i = 0; i < players - 1; i++) others.push(deck.slice(next, (next += sizes[i])));
      const spare = deck.slice(next);
      const holdings = choose ? [hand, spare] : [hand];
      holdings.forEach((mine, option) => {
        const w = worth([mine, ...others], chips);
        out.value[option] = w.hearts + w.poker + w.rummy;
        const m = option * DEAL_METRICS;
        out.metric[m + DEAL.hearts] = w.hearts;
        out.metric[m + DEAL.pokerShare] = w.share;
        out.metric[m + DEAL.michigan] = w.rummy;
        out.metric[m + DEAL.goOut] = w.out ? 1 : 0;
        out.metric[m + DEAL.split] = w.split ? 1 : 0;
      });
      return true;
    },
  };
}

/** Checks a Michigan position and works out which suits can be led. */
export function leadPosition({ hand, played, counts, last = -1 }) {
  const seen = new Set([...hand, ...played]);
  if (seen.size !== hand.length + played.length) throw new Error('A card is marked both played and in your hand.');
  const dead = deadCards(played);
  const mine = dead.filter((c) => hand.includes(c));
  if (mine.length) throw new Error('A run would not have stopped below a card you hold. Check the cards marked played.');
  const unknown = DECK.filter((c) => !seen.has(c) && !dead.includes(c));
  const held = counts.reduce((a, b) => a + b, 0);
  if (counts.some((n) => n < 1)) throw new Error('Each other player holds at least one card, or the game is over.');
  if (held > unknown.length) throw new Error(`The others cannot hold ${held} cards: only ${unknown.length} could be in their hands.`);
  const masks = masksOf(hand);
  const suits = [0, 1, 2, 3].filter((s) => s !== last && masks[s]);
  if (!suits.length) throw new Error('You have no suit you may lead. The lead passes to your left.');
  return { suits, dead, unknown };
}

/** One option for each suit you may lead; the value is chips won or lost. */
export function leadSim(input) {
  const { hand, counts, last = -1, kitty } = input;
  const { suits, unknown } = leadPosition(input);
  const held = counts.reduce((a, b) => a + b, 0);
  return {
    options: suits.length,
    metrics: LEAD_METRICS,
    trial(rng, out) {
      const deck = drawToFront(unknown.slice(), held, rng);
      const others = [];
      let next = 0;
      for (const n of counts) others.push(masksOf(deck.slice(next, (next += n))));
      suits.forEach((suit, option) => {
        const { winner, left } = michigan([masksOf(hand), ...others.map((m) => m.slice())], 0, suit, last);
        out.value[option] = winner === 0 ? kitty + left.reduce((a, b) => a + b, 0) : -left[0];
        const m = option * LEAD_METRICS;
        out.metric[m + LEAD.win] = winner === 0 ? 1 : 0;
        out.metric[m + LEAD.lose] = winner > 0 ? 1 : 0;
        out.metric[m + LEAD.stuck] = winner < 0 ? 1 : 0;
        out.metric[m + LEAD.cardsLeft] = left[0];
      });
      return true;
    },
  };
}

export default { id: 'tripoly', sims: { deal: dealSim, lead: leadSim }, exact: {} };
