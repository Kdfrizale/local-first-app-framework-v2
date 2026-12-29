// The parts of the bird-engine game this trainer models. The birds are made up:
// no published card, name, art or text is used.
export const FOODS = ['bug', 'seed', 'fish', 'fruit', 'mouse'];
/** The six faces of a food die; the last one is a bug or a seed. */
export const FACES = [[0], [1], [2], [3], [4], [0, 1]];
export const FACE_NAMES = ['bug', 'seed', 'fish', 'fruit', 'mouse', 'bug or seed'];
export const ROWS = ['forest', 'grass', 'water'];
export const ROW_NAMES = { forest: 'Forest', grass: 'Grassland', water: 'Wetland' };
export const ROW_GIVES = { forest: 'food', grass: 'eggs', water: 'cards' };
/** What a row's action gives with 0 to 5 birds in it, as on the player mat. */
export const MAT = { forest: [1, 1, 2, 2, 3, 3], grass: [2, 2, 3, 3, 4, 4], water: [1, 1, 2, 2, 3, 3] };
/** Eggs paid to play a bird into the 1st to 5th place of a row. */
export const EGG_COST = [0, 1, 1, 2, 2];
export const ACTIONS_PER_ROUND = [8, 7, 6, 5];

// power: what the bird does each time its row is used.
export const POWERS = { egg: 'lays an egg', tuck: 'tucks a card (1 point)', cache: 'stores a food (1 point)' };
const bird = (name, row, food, points, cap, power = null) => ({ name, row, food, points, cap, power });
export const BIRDS = [
  bird('Lantern Finch', 'forest', [1], 2, 3, 'tuck'),
  bird('Ember Jay', 'forest', [0, 3], 4, 2, 'cache'),
  bird('Moss Creeper', 'forest', [0], 3, 3),
  bird('Barrel Owl', 'forest', [4, 4], 7, 2),
  bird('Cinder Tanager', 'forest', [3], 1, 2, 'egg'),
  bird('Thimble Wren', 'forest', [1], 1, 5),
  bird('Clover Lark', 'grass', [1], 2, 4, 'egg'),
  bird('Dune Kite', 'grass', [4, 2], 6, 2),
  bird('Straw Bunting', 'grass', [1, 1], 3, 4, 'tuck'),
  bird('Flint Plover', 'grass', [0], 4, 2),
  bird('Thistle Quail', 'grass', [1, 3], 5, 5),
  bird('Copper Shrike', 'grass', [4], 2, 3, 'cache'),
  bird('Reed Piper', 'water', [0], 2, 3, 'tuck'),
  bird('Slate Heron', 'water', [2, 2], 6, 2),
  bird('Foam Dipper', 'water', [2], 3, 3),
  bird('Harbor Tern', 'water', [2, 0], 5, 2, 'tuck'),
  bird('Marsh Teal', 'water', [1], 2, 5),
  bird('Tide Osprey', 'water', [2, 2, 4], 9, 2),
];

export const needText = (food) => food.map((f) => FOODS[f]).join(' + ');
