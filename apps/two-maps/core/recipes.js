// The eight floors of the climb (chapters in the code). Each adds one idea;
// `must` names what a room on that floor cannot be solved without, and `story`
// is what the climbers find there.
export const CHAPTERS = [
  {
    id: 'words', story: 'The bottom of the witch’s dungeon. Time to start climbing.', name: 'First words', adds: ['wall', 'pit'],
    lesson: 'Name a square by its column letter and row number: “C4”.',
    recipes: [
      { w: 5, h: 5, wall: 4, pit: 3, par: [5, 6] },
      { w: 5, h: 5, wall: 5, pit: 4, par: [6, 7] },
      { w: 5, h: 5, wall: 5, pit: 5, par: [8, 9] },
      { w: 6, h: 6, wall: 7, pit: 6, par: [9, 11] },
    ],
  },
  {
    id: 'lock', story: 'She locked her doors. The keys are still lying about.', name: 'Lock and key', adds: ['key', 'door'],
    lesson: 'From here your satchel holds only a few marks. Ask before you tell: “Where is the sun key?”',
    recipes: [
      { w: 5, h: 5, wall: 3, pit: 2, door: 1, par: [6, 8], must: ['key'] },
      { w: 6, h: 6, wall: 7, pit: 4, door: 1, par: [10, 12], must: ['key'] },
      { w: 6, h: 6, wall: 7, pit: 5, door: 1, par: [11, 14], must: ['key'] },
      { w: 6, h: 6, wall: 9, pit: 4, door: 2, par: [12, 16], must: ['key'] },
    ],
  },
  {
    id: 'ice', story: 'Her cold store. Mind your feet.', name: 'Thin ice', adds: ['ice'],
    lesson: 'Say where you would slide to. Your partner may know what stops you. Later the grid letters go: use landmarks.',
    recipes: [
      { w: 5, h: 5, wall: 2, pit: 2, ice: 5, par: [5, 7], must: ['ice'] },
      { w: 6, h: 6, wall: 4, pit: 4, ice: 11, par: [7, 10], must: ['ice'] },
      { w: 6, h: 6, wall: 5, pit: 4, ice: 11, mark: 3, labels: false, par: [9, 12], must: ['ice'] },
      { w: 6, h: 6, wall: 5, pit: 5, ice: 10, door: 1, mark: 3, labels: false, par: [10, 14], must: ['ice', 'key'] },
    ],
  },
  {
    id: 'stone', story: 'Old cellars, full of fallen rock.', name: 'Heavy stones', adds: ['stone'],
    lesson: 'Give the order, not only the places: what has to be pushed first?',
    recipes: [
      { w: 5, h: 5, wall: 2, pit: 3, stone: 1, par: [5, 8], must: ['stone'] },
      { w: 6, h: 6, wall: 6, pit: 6, stone: 2, par: [9, 12], must: ['stone'] },
      { w: 6, h: 6, wall: 7, pit: 6, stone: 2, par: [11, 14], must: ['stone'] },
      { w: 6, h: 6, wall: 5, pit: 5, stone: 2, ice: 7, par: [9, 14], must: ['stone', 'ice'] },
    ],
  },
  {
    id: 'lever', story: 'Her clockwork gates still work.', name: 'The lever', adds: ['lever', 'gate'],
    lesson: 'Every pull swaps all gates. Ask when to pull, not only where the lever is.',
    recipes: [
      { w: 5, h: 5, wall: 2, pit: 2, gate: 2, par: [6, 9], must: ['lever'] },
      { w: 6, h: 6, wall: 7, pit: 4, gate: 2, par: [10, 13], must: ['lever'] },
      { w: 6, h: 6, wall: 7, pit: 4, gate: 3, door: 1, par: [12, 16], must: ['lever', 'key'] },
      { w: 6, h: 6, wall: 6, pit: 5, gate: 3, stone: 1, par: [11, 16], must: ['lever', 'stone'] },
    ],
  },
  {
    id: 'ghost', story: 'The night watch never sleeps. Tiptoe.', name: 'The night watch', adds: ['ghost'],
    lesson: 'Count steps out loud. The ghost moves once every time you do, and you may wait.',
    recipes: [
      { w: 5, h: 5, wall: 2, pit: 2, ghost: 1, par: [6, 8], must: ['ghost'] },
      { w: 6, h: 6, wall: 7, pit: 4, ghost: 1, beat: 4, par: [9, 13], must: ['ghost'] },
      { w: 6, h: 6, wall: 7, pit: 4, ghost: 2, par: [9, 13], must: ['ghost', 'wait'] },
      { w: 6, h: 6, wall: 6, pit: 4, ghost: 2, door: 1, mark: 3, labels: false, par: [11, 15], must: ['ghost', 'key'] },
    ],
  },
  {
    id: 'turn', story: 'The rooms twist. You no longer face the same way.', name: 'Turned maps', adds: ['mark'],
    lesson: 'Your partner’s map is turned. “Up” means nothing now: agree on north, or on a landmark.',
    recipes: [
      { w: 5, h: 5, wall: 3, pit: 2, mark: 2, turn: true, par: [5, 7] },
      { w: 6, h: 6, wall: 7, pit: 5, door: 1, mark: 3, turn: true, labels: false, par: [10, 14], must: ['key'] },
      { w: 5, h: 5, wall: 5, pit: 4, mark: 3, turn: true, labels: false, par: [8, 10] },
      { w: 6, h: 6, wall: 6, pit: 5, door: 1, mark: 3, turn: true, labels: false, par: [10, 14], must: ['key'] },
    ],
  },
  {
    id: 'deep', story: 'The last stair. You can almost smell the grass.', name: 'The last stair', adds: [],
    lesson: 'Everything at once. Decide what matters before you describe it.',
    recipes: [
      { w: 7, h: 7, wall: 9, pit: 6, door: 1, stone: 2, par: [13, 18], must: ['key', 'stone'] },
      { w: 7, h: 7, wall: 7, pit: 6, ice: 12, gate: 2, par: [12, 18], must: ['ice', 'lever'] },
      { w: 7, h: 7, wall: 9, pit: 6, ghost: 2, door: 1, mark: 3, turn: true, labels: false, par: [13, 18], must: ['ghost', 'key'] },
      { w: 7, h: 7, wall: 7, pit: 6, stone: 1, ice: 8, gate: 2, door: 1, mark: 2, turn: true, par: [14, 22], must: ['key', 'lever', 'ice'] },
    ],
  },
];
