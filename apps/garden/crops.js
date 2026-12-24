// The crop catalogue. Pure data.
//
// Where the numbers come from:
//  * spring / fall planting windows: Virginia Cooperative Extension 426-331,
//    "Vegetable Planting Guide", zone 6b columns, written here as that table's
//    calendar dates. The table's zone 6b averages are a last spring frost about
//    April 30 and a first fall frost about October 10, so the app re-anchors each
//    window to YOUR frost dates (model.js, windowsFor).
//  * spacing: the same guide (in-row spacing).
//  * weeks to start indoors, soil temperature to sow: University of New
//    Hampshire Extension, "When to plant your vegetable garden".
//  * days to harvest: University of Missouri Extension G6201.
//  * flowers: University of Illinois Extension planting dates (same April 30
//    frost).
//  * water use (kc), root depth (root, m) and how dry the soil may get (p):
//    FAO Irrigation and Drainage Paper 56, tables 12 and 22.
//  * how long stored seed keeps (seed, years): University of Illinois Extension,
//    seed viability table.
//  * days between rounds for crops sown again (again): rules of thumb.
// Entries marked `rough: true` (most herbs, strawberry and a few others) are not
// covered by those tables; their numbers are common rules of thumb and the app
// says so.

export const FROST_BASIS = { spring: '04-30', fall: '10-10' };

const W = { // FAO-56 groups: [kc ini, mid, end]
  leaf: [0.7, 1.0, 0.95], brassica: [0.7, 1.05, 0.95], night: [0.6, 1.1, 0.85], vine: [0.5, 1.0, 0.8],
  root: [0.5, 1.05, 0.95], legume: [0.5, 1.05, 0.9], herb: [0.6, 1.0, 1.0], flower: [0.5, 1.0, 0.8],
};

// id, icon, name, extras
const c = (id, icon, name, o) => ({
  id, icon, name, kind: 'veg', spring: null, fall: null, indoor: null, soil: null, spacing: 12,
  dtm: [60, 80], hardy: 'tender', kc: W.leaf, root: 0.4, p: 0.4, keeps: false, sow: true, transplant: false, rough: false, again: 0, seed: 0, ...o,
});

export const CROPS = [
  c('arugula', '🥬', 'Arugula', { again: 14, family: 'brassica', spring: ['03-15', '05-15'], fall: ['08-15', '09-20'], spacing: 4, dtm: [30, 45], hardy: 'half', root: 0.3, p: 0.3, keeps: true, rough: true }),
  c('asparagus', '🌱', 'Asparagus', { seed: 3, family: 'asparagus', spring: ['04-01', '05-01'], spacing: 15, dtm: [730, 800], hardy: 'hardy', kc: [0.5, 0.95, 0.3], root: 1.2, p: 0.45, keeps: true, sow: false, transplant: true }),
  c('bean-bush', '🫘', 'Bush beans', { again: 21, seed: 3, family: 'legume', spring: ['05-05', '06-25'], fall: ['06-25', '07-25'], spacing: 3, dtm: [50, 60], soil: 60, kc: W.legume, root: 0.5, p: 0.45, keeps: true }),
  c('bean-pole', '🫘', 'Pole beans', { seed: 3, family: 'legume', spring: ['05-05', '06-25'], fall: ['06-25', '07-01'], spacing: 8, dtm: [60, 70], soil: 60, kc: W.legume, root: 0.6, p: 0.45, keeps: true }),
  c('bean-lima', '🫘', 'Lima beans', { seed: 3, family: 'legume', spring: ['05-10', '06-20'], fall: ['06-20', '07-10'], spacing: 5, dtm: [70, 80], soil: 65, kc: W.legume, root: 0.6, p: 0.45, keeps: true }),
  c('beet', '🌱', 'Beets', { again: 21, seed: 4, family: 'beet', spring: ['03-20', '05-01'], fall: ['08-01', '09-01'], spacing: 3, dtm: [55, 65], soil: 45, hardy: 'half', kc: W.root, root: 0.6, p: 0.5 }),
  c('broccoli', '🥦', 'Broccoli', { seed: 3, family: 'brassica', spring: ['04-01', '05-10'], fall: ['07-20', '08-20'], indoor: [4, 6], spacing: 18, dtm: [70, 80], hardy: 'hardy', kc: W.brassica, root: 0.4, p: 0.45, sow: false, transplant: true }),
  c('brussels', '🥬', 'Brussels sprouts', { seed: 4, family: 'brassica', fall: ['07-20', '08-01'], indoor: [4, 6], spacing: 21, dtm: [90, 110], hardy: 'hardy', kc: W.brassica, root: 0.4, p: 0.45, keeps: true, sow: false, transplant: true, rough: true }),
  c('cabbage', '🥬', 'Cabbage', { seed: 4, family: 'brassica', spring: ['04-01', '05-10'], fall: ['07-20', '08-20'], indoor: [4, 6], spacing: 15, dtm: [70, 80], hardy: 'hardy', kc: W.brassica, root: 0.5, p: 0.45, sow: false, transplant: true }),
  c('cauliflower', '🥦', 'Cauliflower', { seed: 4, family: 'brassica', spring: ['04-01', '04-20'], fall: ['07-10', '08-10'], indoor: [4, 6], spacing: 18, dtm: [65, 75], hardy: 'half', kc: W.brassica, root: 0.4, p: 0.45, sow: false, transplant: true }),
  c('carrot', '🥕', 'Carrots', { again: 21, seed: 3, family: 'carrot', spring: ['03-20', '05-01'], fall: ['07-10', '08-01'], spacing: 2, dtm: [70, 85], soil: 60, hardy: 'half', kc: W.brassica, root: 0.5, p: 0.35 }),
  c('chard', '🥬', 'Swiss chard', { seed: 4, family: 'beet', spring: ['03-20', '05-10'], fall: ['07-10', '09-01'], indoor: [4, 6], spacing: 9, dtm: [55, 65], hardy: 'half', root: 0.5, p: 0.3, keeps: true, transplant: true }),
  c('collard', '🥬', 'Collards', { seed: 5, family: 'brassica', spring: ['03-10', '05-01'], fall: ['07-10', '09-01'], indoor: [4, 6], spacing: 15, dtm: [85, 95], hardy: 'hardy', kc: W.brassica, root: 0.5, p: 0.45, keeps: true, transplant: true }),
  c('corn', '🌽', 'Sweet corn', { again: 14, seed: 2, family: 'grass', spring: ['04-20', '07-10'], spacing: 9, dtm: [70, 85], soil: 60, kc: [0.3, 1.15, 1.05], root: 0.8, p: 0.5 }),
  c('cucumber', '🥒', 'Cucumber', { seed: 5, family: 'cucurbit', spring: ['05-01', '06-10'], fall: ['06-10', '07-10'], indoor: [3, 4], spacing: 15, dtm: [65, 70], soil: 70, kc: W.vine, root: 0.7, p: 0.5, keeps: true, transplant: true }),
  c('eggplant', '🍆', 'Eggplant', { seed: 4, family: 'nightshade', spring: ['05-10', '07-10'], indoor: [8, 10], spacing: 21, dtm: [80, 90], kc: W.night, root: 0.7, p: 0.45, keeps: true, sow: false, transplant: true }),
  c('garlic', '🧄', 'Garlic', { family: 'allium', fall: ['09-01', '10-01'], spacing: 6, dtm: [240, 270], hardy: 'hardy', kc: [0.7, 1.0, 0.7], root: 0.3, p: 0.3, rough: true }),
  c('kale', '🥬', 'Kale', { seed: 4, family: 'brassica', spring: ['03-10', '05-01'], fall: ['07-10', '09-01'], indoor: [4, 6], spacing: 12, dtm: [50, 65], hardy: 'hardy', kc: W.brassica, root: 0.5, p: 0.45, keeps: true, transplant: true }),
  c('kohlrabi', '🥬', 'Kohlrabi', { seed: 3, family: 'brassica', spring: ['03-20', '05-01'], fall: ['07-20', '09-01'], indoor: [4, 6], spacing: 5, dtm: [55, 65], hardy: 'hardy', kc: W.brassica, root: 0.4, p: 0.45, transplant: true }),
  c('leek', '🧅', 'Leeks', { seed: 2, family: 'allium', spring: ['04-01', '05-01'], fall: ['07-10', '08-20'], indoor: [8, 10], spacing: 5, dtm: [100, 130], hardy: 'hardy', kc: [0.7, 1.05, 0.95], root: 0.3, p: 0.3, sow: false, transplant: true, rough: true }),
  c('lettuce', '🥬', 'Leaf lettuce', { again: 14, seed: 6, family: 'lettuce', spring: ['04-01', '05-20'], fall: ['08-10', '09-20'], indoor: [4, 5], spacing: 4, dtm: [35, 50], hardy: 'half', root: 0.3, p: 0.3, keeps: true, transplant: true }),
  c('lettuce-head', '🥬', 'Head lettuce', { again: 14, seed: 6, family: 'lettuce', spring: ['04-01', '05-20'], fall: ['07-20', '09-10'], indoor: [4, 5], spacing: 8, dtm: [55, 80], hardy: 'half', root: 0.3, p: 0.3, transplant: true }),
  c('muskmelon', '🍈', 'Cantaloupe', { seed: 5, family: 'cucurbit', spring: ['05-01', '07-01'], indoor: [3, 4], spacing: 30, dtm: [80, 90], soil: 70, kc: [0.5, 0.95, 0.65], root: 0.9, p: 0.45, transplant: true }),
  c('mustard', '🥬', 'Mustard greens', { again: 14, seed: 4, family: 'brassica', spring: ['03-10', '05-01'], fall: ['08-01', '09-20'], spacing: 6, dtm: [30, 40], hardy: 'half', root: 0.3, p: 0.4, keeps: true }),
  c('okra', '🌿', 'Okra', { seed: 2, family: 'mallow', spring: ['05-10', '07-10'], spacing: 15, dtm: [55, 60], soil: 70, kc: [0.5, 1.0, 0.9], root: 0.7, p: 0.45, keeps: true }),
  c('onion', '🧅', 'Onions', { seed: 1, family: 'allium', spring: ['03-10', '05-10'], indoor: [8, 10], spacing: 3, dtm: [100, 120], hardy: 'hardy', kc: [0.7, 1.05, 0.75], root: 0.3, p: 0.3, sow: false, transplant: true }),
  c('pea', '🫛', 'Peas', { seed: 3, family: 'legume', spring: ['03-10', '04-10'], spacing: 3, dtm: [65, 75], hardy: 'hardy', kc: [0.5, 1.15, 1.1], root: 0.6, p: 0.35, keeps: true }),
  c('cowpea', '🫛', 'Southern peas', { family: 'legume', spring: ['05-20', '07-20'], spacing: 4, dtm: [75, 85], soil: 65, kc: [0.4, 1.05, 0.6], root: 0.6, p: 0.45, keeps: true }),
  c('pepper', '🫑', 'Sweet pepper', { seed: 2, family: 'nightshade', spring: ['05-10', '07-10'], indoor: [8, 10], spacing: 18, dtm: [70, 80], kc: [0.6, 1.05, 0.9], root: 0.5, p: 0.3, keeps: true, sow: false, transplant: true }),
  c('hot-pepper', '🌶️', 'Hot pepper', { seed: 2, family: 'nightshade', spring: ['05-10', '07-10'], indoor: [8, 10], spacing: 15, dtm: [75, 95], kc: [0.6, 1.05, 0.9], root: 0.5, p: 0.3, keeps: true, sow: false, transplant: true }),
  c('potato', '🥔', 'Potatoes', { family: 'nightshade', spring: ['03-20', '06-01'], spacing: 12, dtm: [100, 120], hardy: 'half', kc: [0.5, 1.15, 0.75], root: 0.4, p: 0.35 }),
  c('pumpkin', '🎃', 'Pumpkin', { seed: 4, family: 'cucurbit', spring: ['05-10', '07-01'], indoor: [3, 4], spacing: 36, dtm: [100, 115], soil: 70, kc: W.vine, root: 1.0, p: 0.35, transplant: true }),
  c('radish', '🌱', 'Radishes', { again: 14, seed: 5, family: 'brassica', spring: ['03-10', '05-20'], fall: ['08-10', '10-01'], spacing: 1, dtm: [25, 35], hardy: 'half', kc: [0.7, 0.9, 0.85], root: 0.3, p: 0.3 }),
  c('rutabaga', '🌱', 'Rutabaga', { seed: 4, family: 'brassica', fall: ['07-20', '08-10'], spacing: 5, dtm: [90, 100], hardy: 'hardy', kc: [0.5, 1.1, 0.95], root: 0.5, p: 0.5, rough: true }),
  c('spinach', '🥬', 'Spinach', { again: 14, seed: 3, family: 'beet', spring: ['03-10', '04-20'], fall: ['08-20', '10-01'], spacing: 4, dtm: [40, 50], hardy: 'hardy', root: 0.3, p: 0.2, keeps: true }),
  c('zucchini', '🥒', 'Zucchini / summer squash', { seed: 4, family: 'cucurbit', spring: ['05-05', '06-10'], fall: ['06-10', '08-10'], indoor: [3, 4], spacing: 27, dtm: [50, 65], soil: 70, kc: [0.5, 0.95, 0.75], root: 0.6, p: 0.5, keeps: true, transplant: true, rough: true }),
  c('winter-squash', '🎃', 'Winter squash', { seed: 4, family: 'cucurbit', spring: ['05-05', '07-01'], indoor: [3, 4], spacing: 36, dtm: [95, 110], soil: 70, kc: W.vine, root: 1.0, p: 0.35, transplant: true }),
  c('sweet-potato', '🍠', 'Sweet potatoes', { family: 'morning-glory', spring: ['05-15', '07-01'], spacing: 10, dtm: [100, 150], soil: 65, kc: [0.5, 1.15, 0.65], root: 1.0, p: 0.65, sow: false, transplant: true }),
  c('tomato', '🍅', 'Tomato', { seed: 4, family: 'nightshade', spring: ['05-10', '06-10'], fall: ['06-10', '07-10'], indoor: [6, 8], spacing: 24, dtm: [65, 80], kc: [0.6, 1.15, 0.8], root: 0.7, p: 0.4, keeps: true, sow: false, transplant: true }),
  c('turnip', '🌱', 'Turnips', { again: 21, seed: 4, family: 'brassica', spring: ['03-20', '05-01'], fall: ['08-01', '09-10'], spacing: 3, dtm: [50, 60], hardy: 'half', kc: [0.5, 1.1, 0.95], root: 0.5, p: 0.5 }),
  c('watermelon', '🍉', 'Watermelon', { seed: 4, family: 'cucurbit', spring: ['05-15', '07-01'], indoor: [3, 4], spacing: 42, dtm: [80, 95], soil: 70, kc: [0.4, 1.0, 0.75], root: 0.8, p: 0.4, transplant: true, rough: true }),

  c('basil', '🌿', 'Basil', { kind: 'herb', family: 'mint', spring: ['05-14', '06-30'], indoor: [6, 8], spacing: 10, dtm: [50, 70], soil: 65, kc: W.herb, root: 0.3, p: 0.35, keeps: true, transplant: true, rough: true }),
  c('parsley', '🌿', 'Parsley', { seed: 1, kind: 'herb', family: 'carrot', spring: ['04-10', '05-15'], indoor: [9, 10], spacing: 8, dtm: [70, 90], hardy: 'hardy', kc: W.herb, root: 0.3, p: 0.4, keeps: true, transplant: true, rough: true }),
  c('cilantro', '🌿', 'Cilantro', { again: 21, kind: 'herb', family: 'carrot', spring: ['04-15', '05-30'], fall: ['08-15', '09-15'], spacing: 6, dtm: [40, 55], hardy: 'half', kc: W.herb, root: 0.3, p: 0.3, keeps: true, rough: true }),
  c('dill', '🌿', 'Dill', { again: 21, kind: 'herb', family: 'carrot', spring: ['04-20', '06-15'], spacing: 10, dtm: [50, 70], hardy: 'half', kc: W.herb, root: 0.4, p: 0.4, keeps: true, rough: true }),
  c('chives', '🌿', 'Chives', { kind: 'herb', family: 'allium', spring: ['04-01', '05-15'], indoor: [8, 10], spacing: 8, dtm: [80, 90], hardy: 'hardy', kc: W.herb, root: 0.3, p: 0.4, keeps: true, transplant: true, rough: true }),
  c('mint', '🌿', 'Mint', { kind: 'herb', family: 'mint', spring: ['04-15', '06-15'], spacing: 18, dtm: [70, 90], hardy: 'hardy', kc: [0.6, 1.15, 1.1], root: 0.4, p: 0.4, keeps: true, sow: false, transplant: true, rough: true }),
  c('oregano', '🌿', 'Oregano', { kind: 'herb', family: 'mint', spring: ['05-01', '06-15'], indoor: [8, 10], spacing: 12, dtm: [80, 95], hardy: 'half', kc: W.herb, root: 0.3, p: 0.5, keeps: true, sow: false, transplant: true, rough: true }),
  c('rosemary', '🌿', 'Rosemary', { kind: 'herb', family: 'mint', spring: ['05-10', '06-30'], spacing: 24, dtm: [90, 120], hardy: 'half', kc: W.herb, root: 0.5, p: 0.55, keeps: true, sow: false, transplant: true, rough: true }),
  c('thyme', '🌿', 'Thyme', { kind: 'herb', family: 'mint', spring: ['05-01', '06-15'], indoor: [8, 10], spacing: 10, dtm: [80, 95], hardy: 'hardy', kc: W.herb, root: 0.3, p: 0.55, keeps: true, sow: false, transplant: true, rough: true }),
  c('strawberry', '🍓', 'Strawberries', { kind: 'fruit', family: 'rose', spring: ['04-01', '05-01'], spacing: 12, dtm: [60, 400], hardy: 'hardy', kc: [0.4, 0.85, 0.75], root: 0.2, p: 0.2, keeps: true, sow: false, transplant: true, rough: true }),

  c('calendula', '🌼', 'Calendula', { kind: 'flower', family: 'aster', spring: ['05-01', '06-15'], indoor: [5, 6], spacing: 10, dtm: [50, 60], hardy: 'half', kc: W.flower, root: 0.3, p: 0.4, keeps: true, transplant: true }),
  c('cosmos', '🌸', 'Cosmos', { kind: 'flower', family: 'aster', spring: ['05-05', '06-15'], indoor: [5, 8], spacing: 12, dtm: [60, 90], kc: W.flower, root: 0.4, p: 0.5, keeps: true, transplant: true }),
  c('marigold', '🌼', 'Marigold', { kind: 'flower', family: 'aster', spring: ['05-10', '06-15'], indoor: [5, 6], spacing: 10, dtm: [50, 60], kc: W.flower, root: 0.3, p: 0.4, keeps: true, transplant: true }),
  c('nasturtium', '🌺', 'Nasturtium', { kind: 'flower', family: 'nasturtium', spring: ['05-10', '06-01'], spacing: 10, dtm: [55, 65], kc: W.flower, root: 0.3, p: 0.4, keeps: true }),
  c('sunflower', '🌻', 'Sunflower', { kind: 'flower', family: 'aster', spring: ['04-15', '06-15'], indoor: [3, 4], spacing: 12, dtm: [70, 100], kc: [0.35, 1.1, 0.35], root: 0.8, p: 0.45, transplant: true }),
  c('zinnia', '🌸', 'Zinnia', { kind: 'flower', family: 'aster', spring: ['05-15', '06-15'], indoor: [5, 8], spacing: 10, dtm: [60, 75], kc: W.flower, root: 0.3, p: 0.45, keeps: true, transplant: true }),
];

const byId = new Map(CROPS.map((x) => [x.id, x]));

/** A planting's crop: from the catalogue, or a plain stand-in for one you named. */
export function cropOf(planting) {
  return byId.get(planting?.crop) ?? c('custom', '🪴', planting?.name || 'My plant', { kind: 'other', family: 'other', transplant: true, root: 0.3, keeps: true, rough: true });
}
export const cropById = (id) => byId.get(id);
export const FAMILY_NAMES = {
  nightshade: 'tomato family', brassica: 'cabbage family', cucurbit: 'squash family', legume: 'bean family',
  allium: 'onion family', carrot: 'carrot family', beet: 'beet family', lettuce: 'lettuce family', aster: 'daisy family', mint: 'mint family',
};
