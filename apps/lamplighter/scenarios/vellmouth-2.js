// SPOILERS. Night 2 of a three-night story. Format is documented in README.md.
(globalThis.SCENARIOS = globalThis.SCENARIOS || []).push({
  id: 'vellmouth-2',
  title: 'The Family Vault',
  teaser: 'The bell that calls the family to pay is kept with their dead.',
  length: '60 minutes',
  difficulty: 'Intermediate',
  campaign: { id: 'vellmouth', chapter: 2, name: 'The Vellmouth Inheritance' },
  sets: ['base', 'soa', 'sot'],
  rev: 2,
  sound: 'ward',
  rounds: { standard: 12, relaxed: 15 },
  intros: {
    names: "The family dead, cut into the wall.",
    stair: "Your way out, once you have what you came for.",
    go_HallStairs_InteriorHall: "Deeper into the vault.",
    niches: "Things left for the dead.",
    go_InteriorHall_ChapelMAD25: "An archway with a voice beyond it.",
    go_InteriorHall_Pharmacy: "Where the bodies were prepared.",
    sexton: "The man who tends the vault.",
    go_ChapelMAD25_Basement: "Where the family is laid away.",
    go_ChapelMAD25_InnerSanctum: "A small stiff door off the chapel.",
    salts: "Jars from the embalmer's shelf.",
    drawers: "One drawer holds something other than a body.",
    go_Basement_DungeonHall: "An iron hatch with a round socket.",
    covenant: "A written page, lit by black candles.",
    bell: "The tide bell itself."
  },
  arrivals: {
    "Mourner": "A figure in black rises from a pew, veil stuck to their face.",
    "Answering Cousin": "Something answers the bell. It is family, and it has come quickly.",
    "Cousin Obed": "Cousin Obed, dripping from the ears, and very pleased to see you.",
    "Great Uncle": "Stone grinds. A drawer slides out from the inside, and your great uncle sits up.",
    "Great Aunt": "A second drawer. Lace, pearls, and very little else holding her together.",
    "Second Cousin": "Another lid shifts. The family does like to get together.",
    "The First Vellmouth": "The candles lean away. The oldest of them all stands up without using any of its limbs."
  },
  figures: { Cultist: 2, Skeleton: 2, Wraith: 1 },
  tokens: ['Search', 'Interact', 'Explore', 'Person', 'Clue'],
  loadout: ['shotgun', 'holy_water', 'pickaxe', 'bandages', 'candles'],
  spell: 'instill_bravery',
  itemCards: { 'The tide bell': 'golden_trumpet', 'Vault seal': 'brass_key' },

  tiles: {
    HallStairs:   { x: 0, y: 0, r: 0, floor: 'stone', decor: [['footprints', .3, .5]] },
    InteriorHall: { x: 0, y: -7, r: 180, floor: 'stone', decor: [['lamp', .1, .5]] },
    ChapelMAD25:  { x: -7, y: -7, r: 0, floor: 'stone', decor: [['lectern', .25, .5], ['graves', .75, .5]] },
    Basement:     { x: 0, y: -3.5, r: 0, floor: 'metal', decor: [['cot', .3, .4], ['cot', .7, .4]] },
    Pharmacy:     { x: -7, y: -3.5, r: 270, floor: 'wood', decor: [['cabinet', .5, .25]] },
    DungeonHall:  { x: -3.5, y: -17.5, r: 90, floor: 'stone', decor: [['chain', .2, .3], ['idol', .5, .5]] },
    InnerSanctum: { x: -3.5, y: -14, r: 180, floor: 'darkwood', decor: [['lectern', .5, .5], ['lamp', .15, .5]] }
  },

  intro: [
    {"if": "c:lawyer", "title": "A letter from Mr. Abernethy", "text": "A letter waits for you, in the solicitor's neat hand. \"The first payment falls due at the spring tide,\" it reads. \"You will find the family's instrument in the vault.\"\n\nHe encloses a key to the outer door, and no good wishes."},
    {"if": "c:cousin", "title": "With Isobel", "text": "Isobel leads you along the churchyard wall in driving rain, without a lantern, because lanterns are noticed.\n\n\"Get the bell before they do,\" she whispers. \"Without it they cannot call. With it, we can answer.\""},
    {"if": "!c:lawyer", "title": "Under the churchyard", "text": "The door of the Vellmouth vault already stands open. Cold air climbs the steps to meet you."},
    {"title": "Among the family", "text": "Below the churchyard, seven generations of Vellmouths lie in their drawers, and the tide is finding its way in between them.\n\nFind the tide bell. Learn what it is for. And come back up."}
  ],
  start: { tile: 'HallStairs', objective: 'Find the tide bell.' },
  win: 'bell',
  lose: 'flooded',

  reveals: {
    HallStairs: { text: 'The vault stair ends in a passage, ankle deep. Names are cut into the walls, with dates of birth and none of death.', things: [['names', 'search', 'Carved names'], ['stair', 'interact', 'The stair up']] },
    InteriorHall: { text: 'A long gallery of niches. Someone has been keeping the lamps lit.', things: [['niches', 'search', 'Niches']] },
    ChapelMAD25: { text: 'A chapel with the pews facing the wrong way, toward a drain.', things: [['sexton', 'person', 'The sexton', 'sexton']], spawn: [{ type: 'Cultist', name: 'Mourner' }] },
    Pharmacy: { text: 'Shelves of preserving salts and worse.', things: [['salts', 'search', 'Salt jars']] },
    Basement: { text: 'Drawers for the family. Several are open from the inside.', things: [['drawers', 'search', 'The drawers']], spawn: [{ type: 'Skeleton', name: 'Great Uncle' }, { type: 'Skeleton', name: 'Great Aunt', minPlayers: 4 }] },
    InnerSanctum: { text: 'A small locked library with one book open on a stand.', things: [['covenant', 'interact', 'The covenant']] },
    DungeonHall: { text: 'The lowest room. The bell hangs from a chain over black water, green, no bigger than a fist. Something cold has been set to watch it.', things: [['bell', 'interact', 'The tide bell']], spawn: [{ type: 'Wraith', name: 'The First Vellmouth' }], objective: 'Take the bell and get out.' }
  },

  exits: [
    ['HallStairs', 'InteriorHall', 'The gallery', 'Lamps gutter as you pass.'],
    ['InteriorHall', 'ChapelMAD25', 'ChapelMAD25 arch', 'Somebody is praying backwards.'],
    ['InteriorHall', 'Pharmacy', 'Embalming room', 'A sharp smell.'],
    ['ChapelMAD25', 'Basement', 'Family drawers', 'Cold rolls out.'],
    ['ChapelMAD25', 'InnerSanctum', 'Vestry', 'The lock is old and stiff.', { test: { skill: 'Strength' }, pass: [{ remove: 'go_ChapelMAD25_InnerSanctum' }, { reveal: 'InnerSanctum' }], fail: [{ say: 'It does not give. Somewhere behind it, something shifts its weight.' }] }],
    ['Basement', 'DungeonHall', 'Iron hatch', 'The seal turns and water breathes below.', { need: 'item:Vault seal', locked: 'An iron hatch with a round socket. The sexton wears something round on a cord.' }]
  ],

  puzzles: {
    drawers: { type: 'numbers', title: 'The drawer lock', text: 'Find the number that opens it.',
      solved: [{ say: 'A heavy round seal on a loop of cord.', if: '!item:Vault seal' }, { item: 'Vault seal' }, { card: 'old_journal' }, { remove: 'drawers' }] },
    covenant: { type: 'candles', title: 'The black candles', text: 'Put them all out and read.',
      solved: [{ say: '"The bell calls them to collect. Rung at their own door, it calls them to account."' }, { flag: 'c:truth' }, { clue: 1 }, { remove: 'covenant' }] }
  },

  nodes: {
    names: { title: 'Carved names', text: 'You trace them with a finger.', test: { skill: 'Observation' },
      pass: [{ say: 'The newest names are yours.' }, { harm: { horror: 1 } }, { clue: 1 }, { remove: 'names' }],
      fail: [{ say: 'The lamp will not hold still.' }] },
    niches: { title: 'Niches', text: 'Offerings, and some things left for use.', do: [{ say: 'A heirloom blade among them.' }, { card: 'ritual_dagger' }, { remove: 'niches' }] },
    salts: { title: 'Salt jars', text: 'Grey salt in heavy glass.', do: [{ say: 'Salt steadies you.' }, { heal: 1 }, { remove: 'salts' }] },
    drawers: { title: 'The drawers', text: 'One holds a satchel, not a body. Its front carries a numbered lock.', do: [{ puzzle: 'drawers' }] },
    covenant: { title: 'The covenant', text: 'Vellmouth\'s own hand, on a page ringed by black candles. The ink only shows in the dark.', do: [{ puzzle: 'covenant' }] },
    bell: { title: 'The tide bell', text: 'It must not be allowed to swing.', test: { skill: 'Agility' },
      pass: [{ item: 'The tide bell' }, { flag: 'c:bell' }, { say: 'You muffle it with your coat. The water goes very still.' }, { remove: 'bell' }],
      fail: [{ say: 'It tolls once.' }, { spawn: { type: 'Cultist', name: 'Answering Cousin', tile: 'DungeonHall' } }, { harm: { horror: 1 } }] },
    stair: { title: 'The stair up', text: 'Rain above, and the churchyard gate.', buttons: [
      { label: 'Leave with the bell', if: 'item:The tide bell', do: [{ end: 'bell' }] },
      { label: 'Leave without it', if: 'revealed:DungeonHall', do: [{ end: 'empty' }] },
      { label: 'Not yet', do: [] } ] }
  },

  people: {
    sexton: { name: 'Mortlake', role: 'Sexton', portrait: 'mortlake', greet: '"I dug for the father and the grandfather. Never had much to put in." He is turning something round on a cord at his neck.',
      topics: [
        { id: 'where', ask: 'Where is the bell?', reply: '"Below the drawers. Behind iron."' },
        { id: 'seal', if: '!item:Vault seal', ask: 'What is that on your cord?', test: { skill: 'Influence' },
          pass: { reply: 'He lifts it over his head. "The seal for the iron. Take it. I am very tired of it."', do: [{ item: 'Vault seal' }] },
          fail: { reply: '"Family only." He smiles with too many teeth, and then will not speak of it.' } },
        { id: 'us', ask: 'Are we family?', reply: '"You are now."', do: [{ harm: { horror: 1 } }, { clue: 1 }] }
      ] }
  },

  clock: [
    { at: 4, title: 'The tide turns', text: 'Black water lifts over your ankles and tugs toward the stair down.', check: { who: 'all', skill: 'Strength', actions: 1 } },
    { at: 8, title: 'Family arrives', text: 'Lanterns bob on the stair, and somebody is calling you cousin.', effects: [{ spawn: { type: 'Cultist', name: 'Cousin Obed', tile: 'HallStairs' } }] },
    { at: -1, title: 'The water is rising', text: 'It is at your knees and it is not stopping. Do not linger.' }
  ],

  events: [
    { id: 'lamps', title: 'The lamps go out', text: 'All but one, and that one shows you only your own hands.', check: { who: 'all', skill: 'Will', horror: 1 } },
    { id: 'slip', title: 'Weed underfoot', text: 'A slick rope of weed where the step should be, and down you go.', check: { who: 'one', pick: 'Who slipped?', skill: 'Agility', damage: 1 } },
    { id: 'tap', title: 'Tapping from a drawer', text: 'Three small, polite taps from the inside. Somebody would like a word.', check: { who: 'one', pick: 'Who answers it?', skill: 'Will', horror: 2, gain: 1 } },
    { id: 'rise', title: 'Another relative', text: 'The flood heaves, and up out of it comes more family.', effects: [{ spawn: { type: 'Skeleton', name: 'Second Cousin', tile: 'InteriorHall' } }] },
    { id: 'lull', title: 'Slack water', text: 'Nothing moves. Even the drips seem to be waiting.' }
  ],

  monsterText: {
    Skeleton: { move: 'clatters 1 space toward the nearest investigator.', attacks: [{ text: 'A coffin handle, swung like a club.', damage: 2, horror: 0, skill: 'Agility' }, { text: 'Finger bones close on your wrist.', damage: 1, horror: 1, skill: 'Strength' }], horror: [{ text: 'It is wearing the family ring.', amount: 2, skill: 'Will' }], evade: 'It cannot turn quickly in the flood.' }
  },

  // Secret goals for investigators who go Insane, written for this story.
  madness: [
    {"id": "leave", "title": "Let it hang", "text": "If nobody touches it, it will never ring. You win only if you all leave the vault without the bell.", "check": ["end:empty"]},
    {"id": "bell", "title": "Little green bell", "text": "It wants to be rung, and it wants you to do it. You win only if the tide bell is in your hands when the night ends.", "check": ["holds:The tide bell"], "can": ["!item:The tide bell"], "solo": false},
    {"id": "names", "title": "Room for one more", "text": "Your date of death is missing from that wall. You win only if you read the carved names yourself, and the bell comes home with you.", "check": ["did:names", "end:bell|knowing"], "can": ["left:names"]},
    {"id": "flood", "title": "High water", "text": "The sea is owed, and you were raised to pay what you owe. You win only if the tide takes the vault before anyone leaves.", "check": ["end:flooded"]},
    {"id":"sexton","title":"The gravedigger","text":"The old gravedigger knows where you will lie. You win only if you speak with the sexton, and you leave the vault alive.","check":["did:sexton","end:bell|knowing|empty"],"can":["revealed:ChapelMAD25"]},
    {"id": "drawers", "title": "Lie still", "text": "You are so tired, and one of the drawers is your length. You win only if your figure is among the family's drawers when the night ends.", "ask": "Is {name}'s figure with the drawers (Basement)?"}
  ],
  variants: [{"from": "bell", "if": ["c:truth"], "to": "knowing"}],
  endings: {
    knowing: {"win": true, "title": "The bell, and its use", "text": "You climb into the rain with the bell wrapped tight in your coat, your hand around the clapper.\n\nYou know now what nobody was meant to learn: a bell that calls them to collect can also call them to account. All you need is their door, and the right tide."},
    bell: {"win": true, "title": "Up into the rain", "text": "You climb out of the vault into clean rain, soaked to the waist and shaking.\n\nThe bell is heavy for its size, and it wants to swing. You keep your hand around the clapper the whole way home, and none of you sleeps."},
    empty: {"win": false, "title": "Empty handed", "text": "You come up the steps with nothing but wet boots and the sound of dripping.\n\nBehind you, far down, iron creaks as someone lifts a small green bell from its chain. It does not ring. Not yet."},
    flooded: {"win": false, "title": "High water", "text": "The sea comes through the vault all at once, and takes you with it.\n\nYou are washed out through a drain at first light, coughing, alive, and empty handed. The churchyard is perfectly calm. Somewhere, somebody is very pleased."},
    fallen: {"win": false, "title": "Laid to rest", "text": "You wake in the dark, lying straight, with wood an inch above your face.\n\nIt takes all your strength to push the drawer open. The water has gone, the lamps are out, and so is the bell."}
  }
});
