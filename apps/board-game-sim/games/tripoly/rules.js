// Tripoly (three games in one): the hearts pay cards, a round of poker, then
// Michigan rummy. Cards are numbers as in cribbage/cards.js. In Michigan the two
// is lowest and the ace highest, and each suit is kept as a bit per card.

export const HEARTS = 1; // suit number in cards.js: spades, hearts, diamonds, clubs
export const SPACES = ['ace', 'king', 'queen', 'jack', 'ten', 'kingQueen', 'eightNineTen', 'kitty', 'pot'];
export const SPACE_NAMES = ['A♥', 'K♥', 'Q♥', 'J♥', '10♥', 'K-Q ♥', '8-9-10', 'Kitty', 'Pot'];

/** Where a card stands in Michigan: two is 0, ace is 12. */
export const step = (c) => ((c % 13) + 12) % 13;
export const cardAt = (suit, at) => suit * 13 + ((at + 1) % 13);

export function masksOf(cards) {
  const masks = [0, 0, 0, 0];
  for (const c of cards) masks[(c / 13) | 0] |= 1 << step(c);
  return masks;
}

export const sizeOfMask = (m) => {
  let n = 0;
  for (; m; m &= m - 1) n++;
  return n;
};

/** Which pay spaces these cards take, apart from the pot and kitty. */
export function payCards(cards) {
  const m = masksOf(cards);
  const has = (suit, at) => (m[suit] >> at) & 1;
  const out = [];
  // ace, king, queen, jack, ten of hearts are steps 12 down to 8
  for (let i = 0; i < 5; i++) if (has(HEARTS, 12 - i)) out.push(SPACES[i]);
  if (has(HEARTS, 11) && has(HEARTS, 10)) out.push('kingQueen');
  if (m.some((mask) => (mask & (0b111 << 6)) === 0b111 << 6)) out.push('eightNineTen');
  return out;
}

/** The suit a player leads when nobody is choosing for them: their longest one. */
export function usualLead(masks, last) {
  let best = -1;
  let size = 0;
  let lowest = 99;
  for (let s = 0; s < 4; s++) {
    if (s === last || !masks[s]) continue;
    const n = sizeOfMask(masks[s]);
    const low = 31 - Math.clz32(masks[s] & -masks[s]);
    if (n > size || (n === size && low < lowest)) {
      best = s;
      size = n;
      lowest = low;
    }
  }
  return best;
}

/**
 * Plays Michigan out. hands[p] is player p's four suit masks (changed in place),
 * players sit in number order, `leader` starts, leading `suit` if given (else by
 * habit) and never `last`. Returns { winner: player or -1, left: [cards held] }.
 */
export function michigan(hands, leader, suit = -1, last = -1, lead = usualLead, log = null) {
  const n = hands.length;
  const left = hands.map((h) => h.reduce((sum, m) => sum + sizeOfMask(m), 0));
  for (let p = 0; p < n; p++) if (!left[p]) return { winner: p, left };
  let from = leader;
  let wanted = suit;
  for (;;) {
    // Whoever's turn it is to lead, or the first to their left who can change suit.
    let player = -1;
    for (let k = 0; k < n && player < 0; k++) {
      const q = (from + k) % n;
      if (hands[q].some((m, s) => s !== last && m)) player = q;
    }
    if (player < 0) return { winner: -1, left };
    const s = wanted >= 0 && player === leader && wanted !== last && hands[player][wanted] ? wanted : lead(hands[player], last);
    wanted = -1;
    let at = 31 - Math.clz32(hands[player][s] & -hands[player][s]); // their lowest
    let holder = player;
    while (holder >= 0) {
      hands[holder][s] &= ~(1 << at);
      log?.push([holder, cardAt(s, at)]);
      if (--left[holder] === 0) return { winner: holder, left };
      from = holder;
      at++;
      holder = -1;
      for (let q = 0; q < n && at <= 12; q++) {
        if (hands[q][s] & (1 << at)) {
          holder = q;
          break;
        }
      }
    }
    last = s;
  }
}

/**
 * Cards that cannot be in anyone's hand: every run is over when you come to
 * lead, so the card after the end of one is in the spare hand.
 */
export function deadCards(played) {
  const m = masksOf(played);
  const out = [];
  for (let s = 0; s < 4; s++) {
    for (let at = 0; at < 12; at++) if ((m[s] >> at) & 1 && !((m[s] >> (at + 1)) & 1)) out.push(cardAt(s, at + 1));
  }
  return out;
}

/** How many cards the other hands and the spare get, given the number you hold. */
export function handSizes(mine, players) {
  const rest = 52 - mine;
  const hands = players; // the other players and the spare
  return Array.from({ length: hands }, (_, i) => Math.floor(rest / hands) + (i < rest % hands ? 1 : 0));
}
