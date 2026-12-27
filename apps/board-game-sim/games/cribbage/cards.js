// A card is a number 0..51: rank = card % 13 (0 is the ace, 12 the king),
// suit = floor(card / 13).

export const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
export const SUITS = ['♠', '♥', '♦', '♣'];
export const JACK = 10;
export const DECK = Array.from({ length: 52 }, (_, i) => i);

export const rankOf = (c) => c % 13;
export const suitOf = (c) => (c / 13) | 0;
export const valueOfRank = (r) => (r < 9 ? r + 1 : 10); // what it counts toward 15 and 31
export const card = (rank, suit) => suit * 13 + rank;
export const cardName = (c) => RANKS[rankOf(c)] + SUITS[suitOf(c)];

/** "5H JD 10s" -> card numbers. Used by tests and saved hands. */
export function parseCards(text) {
  return text.trim().split(/\s+/).map((word) => {
    const rank = RANKS.indexOf(word.slice(0, -1).toUpperCase().replace('T', '10'));
    const suit = 'SHDC'.indexOf(word.at(-1).toUpperCase());
    if (rank < 0 || suit < 0) throw new Error(`Not a card: ${word}`);
    return card(rank, suit);
  });
}

export const without = (cards, gone) => cards.filter((c) => !gone.includes(c));
