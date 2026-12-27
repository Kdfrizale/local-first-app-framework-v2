// The 104 tiles: two card decks, one light and one dark. A 6 tile turned round
// is a 9, so those sixteen are one kind of tile with two faces.

export const TYPES = ['A', '2', '3', '4', '5', '6/9', '7', '8', '10', 'J', 'Q', 'K'];
export const COLOURS = ['light', 'dark'];
export const PER_COLOUR = [4, 4, 4, 4, 4, 8, 4, 4, 4, 4, 4, 4];
export const HAND = 5;

// A face value is a rank 1..13 (ace 1, jack 11, queen 12, king 13).
export const NAMES = ['', 'A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
const TYPE_OF = [-1, 0, 1, 2, 3, 4, 5, 6, 7, 5, 8, 9, 10, 11];
export const typeOf = (v) => TYPE_OF[v];
export const FACES = [[1], [2], [3], [4], [5], [6, 9], [7], [8], [10], [11], [12], [13]];
export const countFor15 = (v) => (v > 10 ? 10 : v);

/** A kind is a type and a colour, 0..23. */
export const kindOf = (type, colour) => type * 2 + colour;

/** How many of each kind are not in any of the given lists of tiles ({ t, c }). */
export function remaining(...used) {
  const left = Array.from({ length: 24 }, (_, k) => PER_COLOUR[k >> 1]);
  for (const list of used) for (const tile of list) left[kindOf(tile.t, tile.c)]--;
  return left;
}
