// SPOILERS. Original scenario with secret allegiances. Format is documented in README.md.
(globalThis.SCENARIOS = globalThis.SCENARIOS || []).push({
  id: 'black-cargo',
  title: 'The Black Cargo',
  teaser: 'Something aboard the Meridian is calling to the sea. It has to go over the side, and not everyone wants it to.',
  length: '75 to 100 minutes',
  difficulty: 'Intermediate',
  sets: ['base', 'hj'],
  sound: 'deep',
  agendas: true,
  rounds: { standard: 14, relaxed: 17 },
  intros: {
    iris: "The purser who sent for you. Start here.",
    ropes: "Deck gear, and perhaps something to defend yourself with.",
    toLounge: "Into the first class quarters.",
    cards: "A game abandoned in the middle of a hand.",
    toBaths: "Steps down to the ship's baths.",
    water: "The water is leaning toward something.",
    toChart: "Where the officers keep their charts.",
    toSurgery: "The ship's surgery.",
    toGalley: "The kitchens, by the sound and the steam.",
    ward: "Chalk and a compass, everything needed to draw a ward.",
    chest: "A locked sea chest under the chart table.",
    cabinet: "A medicine cabinet somebody was anxious to keep shut.",
    stove: "The ship's stove, burning with nobody watching it.",
    toBunks: "The stewards' sleeping quarters.",
    steward: "A steward, fully dressed, counting aloud.",
    toHold: "A ladder down to the cargo.",
    crate: "A crate stamped with a port that sank long ago.",
    toDeck: "A hatch up to the stern.",
    winch: "The crane that loads the hold."
  },
  arrivals: {
    "Second Mate": "He buttons his jacket, takes up a marlinspike, and wishes you a good evening.",
    "Night Steward": "A white jacket, a silver tray, and nothing on the tray that anyone ordered.",
    "Cook": "The cook turns from the stove, still holding the cleaver, and steam comes off them in sheets.",
    "Porter": "Somebody very wide in a porter's cap ducks under the beam. The cap is soaked through.",
    "The Consignee": "A neat figure with a bundle of papers steps out from between the crates, licking a pencil.",
    "The Collector": "The air folds like a wet newspaper, and something steps through the crease."
  },
  figures: { Cultist: 3, DeepOneHybrid: 2, DimensionalShambler: 1, Warlock: 1 },
  tokens: ['Search', 'Interact', 'Explore', 'Person', 'Clue'],
  random: { idol: ['chart', 'medical', 'hold'] },

  tiles: {
    ShipDeck5:     { x: 0,    y: 0,     r: 0,   floor: 'deck',  decor: [['rail', .5, .1], ['crate', .82, .55], ['lifebelt', .14, .6]] },
    LoungeCar:     { x: 3.5,  y: -3.5,  r: 270, floor: 'carpet', decor: [['sofa', .5, .22], ['teatable', .5, .6], ['lamp', .8, .85]] },
    Pool:          { x: 7,    y: -10.5, r: 270, sound: 'water', floor: 'marble', decor: [['bath', .5, .5]] },
    ChartRoom:     { x: 7,    y: -3.5,  r: 270, floor: 'darkwood', decor: [['chart', .5, .5], ['lamp', .25, .2]] },
    MedicalOffice: { x: 0,    y: -17.5, r: 0,   floor: 'marble', decor: [['cot', .3, .5], ['cabinet', .76, .5]] },
    DiningCar2:    { x: 7,    y: -14,   r: 0,   sound: 'fire', floor: 'wood',  decor: [['table', .3, .5], ['fireplace', .88, .5], ['barrel', .6, .25]] },
    CrewBedroom:   { x: 7,    y: -14,   r: 90,  floor: 'darkwood', decor: [['bunk', .5, .22], ['bunk', .5, .74]] },
    StorageHold:   { x: 10.5, y: 0,     r: 270, floor: 'wood',  decor: [['crate', .35, .2], ['crate', .65, .42], ['barrel', .4, .75]] },
    ShipDeck1:     { x: 14,   y: 0,     r: 270, floor: 'deck',  decor: [['rail', .88, .5], ['winch', .45, .55]] }
  },

  loadout: ['38_revolver', 'crowbar', 'kerosene_lantern', 'pocket_watch', 'sturdy_luggage'],
  spell: 'storm_of_spirits',
  itemCards: {'The green figure': 'mysterious_idol'},
  intro: [
    {"title": "The steamer Meridian", "text": "The cable reached you at supper, and it was very short. COME ABOARD. CARGO IS NOT WHAT WAS DECLARED.\n\nIt was signed by a purser named Iris Vane, who has never in her life been accused of having an imagination."},
    {"title": "What she found", "text": "Three nights out of Vellmouth, the sea began to keep pace with the ship. Somewhere aboard is a small green figure that the water wants back, and would like to collect in person.\n\nFind it, ward it, and put it over the side where the drop is deep."}
  ],
  start: { tile: 'ShipDeck5', objective: 'Find the figure the sea is calling.' },

  stations: {
    ward:  { name: 'Ward', title: 'Chalk the ward', verb: 'worked on the ward', skill: 'Lore', need: { base: 1, perHero: 2 } },
    winch: { name: 'Winch', title: 'Swing it over the side', verb: 'hauled at the winch', skill: 'Strength', need: { base: 2, perHero: 2 }, needs: 'item:The green figure', needsText: 'Nothing to put over the side yet. Bring the figure here.' }
  },
  win: 'deep',
  lose: 'taken',

  reveals: {
    ShipDeck5: {
      text: 'The forward deck. The sea on this side is higher than the sea on the other. A woman in a purser\'s jacket waits under the lamp.',
      tokens: ['iris', 'ropes', 'toLounge']
    },
    LoungeCar: {
      text: 'The first class lounge. Cards dealt, drinks poured, chairs pushed back all at once.',
      tokens: ['cards', 'toBaths']
    },
    Pool: {
      text: 'The ship\'s baths. The water stands at a slope that the deck does not share, pointing aft like a finger.',
      tokens: ['water', 'toChart', 'toSurgery', 'toGalley'],
      moment: 'tilt'
    },
    ChartRoom: {
      text: 'The chart room, and a locked sea chest under the table.',
      tokens: ['ward', 'chest'],
      spawn: [{ type: 'Cultist', name: 'Second Mate' }]
    },
    MedicalOffice: {
      text: 'The surgery. A cabinet stands with its doors tied shut with bandage.',
      tokens: ['cabinet']
    },
    DiningCar2: {
      text: 'The galley. Every pot is full of seawater and every pot is boiling.',
      tokens: ['stove', 'toBunks'],
      spawn: [{ type: 'DeepOneHybrid', name: 'Cook' }]
    },
    CrewBedroom: {
      text: 'The stewards\' bunks. A man lies on the top bunk, fully dressed, saying numbers.',
      tokens: ['steward', 'toHold']
    },
    StorageHold: {
      text: 'The hold. Crates from a dozen ports, and one stamped with a port that sank in 1868.',
      tokens: ['crate', 'toDeck'],
      spawn: [{ type: 'Warlock', name: 'The Consignee', extraPerHero: 1 }, { type: 'DeepOneHybrid', name: 'Porter', minPlayers: 4 }],
      moment: 'manifest'
    },
    ShipDeck1: {
      text: 'The stern deck and the cargo winch. Below the rail there is no bottom to look for.',
      tokens: ['winch']
    }
  },

  tokenDefs: {
    iris:     { tile: 'ShipDeck5', type: 'person', label: 'Iris Vane', at: [0.45, 0.45], talk: 'iris' },
    ropes:    { tile: 'ShipDeck5', type: 'search', label: 'Deck lockers', at: [0.78, 0.55], node: 'ropes' },
    toLounge: { tile: 'ShipDeck5', type: 'explore', label: 'Lounge door', door: [1.75, -3.5], node: 'toLounge' },
    cards:    { tile: 'LoungeCar', type: 'search', label: 'Card table', at: [0.5, 0.55], node: 'cards' },
    toBaths:  { tile: 'LoungeCar', type: 'explore', label: 'Stair to the baths', door: [1.75, -10.5], node: 'toBaths' },
    water:    { tile: 'Pool', type: 'interact', label: 'The slanting water', at: [0.5, 0.5], node: 'water' },
    toChart:  { tile: 'Pool', type: 'explore', label: 'Officers\' passage', door: [5.25, -10.5], node: 'toChart' },
    toSurgery:{ tile: 'Pool', type: 'explore', label: 'Surgery door', door: [1.75, -17.5], node: 'toSurgery' },
    toGalley: { tile: 'Pool', type: 'explore', label: 'Galley hatch', door: [7, -15.75], node: 'toGalley' },
    ward:     { tile: 'ChartRoom', type: 'interact', label: 'Chalk and compass', at: [0.5, 0.34], station: 'ward' },
    chest:    { tile: 'ChartRoom', type: 'search', label: 'Sea chest', at: [0.5, 0.7], node: 'chest' },
    cabinet:  { tile: 'MedicalOffice', type: 'search', label: 'Tied cabinet', at: [0.72, 0.5], node: 'cabinet' },
    stove:    { tile: 'DiningCar2', type: 'search', label: 'Galley stove', at: [0.78, 0.5], node: 'stove' },
    toBunks:  { tile: 'DiningCar2', type: 'explore', label: 'Stewards\' door', door: [8.75, -14], node: 'toBunks' },
    steward:  { tile: 'CrewBedroom', type: 'person', label: 'Steward', at: [0.5, 0.45], talk: 'steward' },
    toHold:   { tile: 'CrewBedroom', type: 'explore', label: 'Hold ladder', door: [8.75, -7], node: 'toHold' },
    crate:    { tile: 'StorageHold', type: 'search', label: 'The 1868 crate', at: [0.5, 0.55], node: 'crate' },
    toDeck:   { tile: 'StorageHold', type: 'explore', label: 'Stern hatch', door: [10.5, -1.75], node: 'toDeck' },
    winch:    { tile: 'ShipDeck1', type: 'interact', label: 'Cargo winch', at: [0.5, 0.5], station: 'winch' }
  },

  puzzles: {
    chest: { type: 'seal', title: 'The chest lid', text: 'Put the inlay back together and the lock gives.',
      solved: [{ say: 'Wrapped in a signal flag: a small green figure, heavier than it looks.', if: 'idol:chart' }, { item: 'The green figure', if: 'idol:chart' }, { say: 'Tied to its neck is a cargo label, signed for at one this morning, in Iris Vane\'s neat hand.', if: 'idol:chart' }, { say: 'Old charts and a bottle. Not what you are after, though one chart is worth keeping.', if: '!idol:chart' }, { card: 'map_of_the_ley_lines', if: '!idol:chart' }, { remove: 'chest' }] }
  },

  nodes: {
    toLounge:  { title: 'Lounge door', text: 'Music, then none.', do: [{ remove: 'toLounge' }, { reveal: 'LoungeCar' }] },
    toBaths:   { title: 'Stair to the baths', text: 'The handrail is wet all the way down.', do: [{ remove: 'toBaths' }, { reveal: 'Pool' }] },
    toChart:   { title: 'Officers\' passage', text: 'A light is on.', do: [{ remove: 'toChart' }, { reveal: 'ChartRoom' }] },
    toSurgery: { title: 'Surgery door', text: 'It smells of carbolic.', do: [{ remove: 'toSurgery' }, { reveal: 'MedicalOffice' }] },
    toGalley:  { title: 'Galley hatch', text: 'Something is boiling over.', do: [{ remove: 'toGalley' }, { reveal: 'DiningCar2' }] },
    toBunks:   { title: 'Stewards\' door', text: 'Someone inside is counting.', do: [{ remove: 'toBunks' }, { reveal: 'CrewBedroom' }] },
    toHold:    { title: 'Hold ladder', text: 'Cold air comes up.', do: [{ remove: 'toHold' }, { reveal: 'StorageHold' }] },
    toDeck:    { title: 'Stern hatch', text: 'You push it up into the wind.', do: [{ remove: 'toDeck' }, { reveal: 'ShipDeck1' }] },
    ropes:     { title: 'Deck lockers', text: 'Line, flares, a gaff.', do: [{ card: 'harpoon' }, { remove: 'ropes' }] },
    cards:     { title: 'Card table', text: 'You turn over the hands.', test: { skill: 'Observation' },
      pass: [{ say: 'The same card in every hand, and a note on the back of a score sheet.' }, { flag: 'note' }, { clue: 1 }, { remove: 'cards' }],
      fail: [{ say: 'Just cards, face up and meaning nothing. You are reading them too fast.' }] },
    water:     { title: 'The slanting water', text: 'You follow where it points.', test: { skill: 'Will' },
      pass: [{ say: 'It points at the chart room.', if: 'idol:chart' }, { say: 'It points at the surgery.', if: 'idol:medical' }, { say: 'It points at the hold, aft and below.', if: 'idol:hold' }, { flag: 'compass' }, { clue: 1 }, { remove: 'water' }],
      fail: [{ say: 'You lean too far, and something leans up to meet you.' }, { harm: { horror: 1 } }] },
    chest:     { title: 'Sea chest', text: 'The lid is inlaid with sliding tiles, badly out of order. The lock is worked by the picture.', do: [{ puzzle: 'chest' }] },
    cabinet:   { title: 'Tied cabinet', text: 'You unwind the bandage.',
      do: [{ say: 'Between the bottles sits a small green figure, sweating salt water.', if: 'idol:medical' }, { item: 'The green figure', if: 'idol:medical' }, { say: 'Tied to its neck is a cargo label, signed for at one this morning, in Iris Vane\'s neat hand.', if: 'idol:medical' }, { say: 'Dressings. ~ Discard 1 facedown Damage or Horror card, and take 1 off your total in the Bag.', if: '!idol:medical' }, { remove: 'cabinet' }] },
    stove:     { title: 'Galley stove', text: 'You damp the fire.', do: [{ say: 'Behind the coal scuttle, something useful.' }, { card: 'meat_cleaver' }, { remove: 'stove' }] },
    crate:     { title: 'The 1868 crate', text: 'The nails come out too easily.',
      do: [{ say: 'Packed in black weed: a small green figure. It is warm.', if: 'idol:hold' }, { item: 'The green figure', if: 'idol:hold' }, { say: 'Tied to its neck is a cargo label, signed for at one this morning, in Iris Vane\'s neat hand.', if: 'idol:hold' }, { say: 'Weed, and the shape of something that used to be in it.', if: '!idol:hold' }, { remove: 'crate' }] }
  },

  people: {
    iris: { name: 'Iris Vane', role: 'Purser', portrait: 'nell', greet: '"You came. I was not sure the cable went out. I was not sure what would answer it."',
      topics: [
        { id: 'what', ask: 'What are we looking for?', reply: '"A figure you could close your hand round. Green stone. Somebody moved it after I saw it."' },
        { id: 'where', ask: 'Where could it be?', reply: '"The chart room chest, the surgery, or the hold. Only one. The water in the baths knows which."' },
        { id: 'then', ask: 'And when we have it?', reply: '"Chalk the ward in the chart room so it stops calling, then swing it off the stern on the cargo winch. Both."' },
        { id: 'who', if: 'asked:iris:what', ask: 'Who moved it?', reply: '"Someone who could walk the ship at night without being remarked. That is a short list, and you are on it now."' },
        { id: 'signed', if: 'item:The green figure', ask: 'Someone signed for it in your name.', reply: '"That is my writing. It is not my doing. At one this morning I was in my cabin with a chair against the door, counting the knocks." She looks at her own hand for a long moment. "Whatever moved it has been practising me."' }
      ] },
    steward: { name: 'The steward', role: 'First class steward', portrait: 'sailor', greet: '"Forty one. Forty two. Please do not interrupt the count."',
      topics: [
        { id: 'count', ask: 'What are you counting?', reply: '"Passengers. There are more than we sold tickets for. Some are using the others\' faces."' },
        { id: 'wake', ask: 'Wake up, man.', test: { skill: 'Influence' },
          pass: { reply: 'He focuses on you. "The winch wants more than one pair of hands. So does the chalk."', do: [{ clue: 1 }] },
          fail: { reply: '"Forty one," he says again, and begins over.' } }
      ] }
  },

  moments: {
    tilt: { title: 'A voice in the water', text: 'The water says your name, only to you.',
      human: [ { label: 'Refuse to listen', text: 'You keep your eyes on the tiles. ~ You gain 1 Clue.', effects: [{ clueSelf: 1 }] },
               { label: 'Splash it apart', text: 'The voice breaks up, and the ward will draw easier.', effects: [{ pot: { ward: 1 } }] } ],
      hybrid: [ { label: 'Answer it', text: 'It tells you where the chalk is weakest.', effects: [{ pot: { ward: -2 } }] },
                { label: 'Pretend you did not hear', text: 'You keep your eyes on the tiles. ~ You gain 1 Clue.', effects: [{ clueSelf: 1 }] } ] },
    manifest: { title: 'The winch chain', text: 'You pass the winch chain where it runs through the hold.',
      human: [ { label: 'Grease the chain', text: 'It will run sweetly.', effects: [{ pot: { winch: 1 } }] },
               { label: 'Read the old manifest', text: 'You learn who shipped it. ~ You gain 1 Clue.', effects: [{ clueSelf: 1 }] } ],
      hybrid: [ { label: 'Loosen a link', text: 'It will not show until there is weight on it.', effects: [{ pot: { winch: -2 } }] },
                { label: 'Read the old manifest', text: 'Your grandfather\'s name. ~ You gain 1 Clue.', effects: [{ clueSelf: 1 }] } ] }
  },

  goals: {
    human: [
      { id: 'careful', text: 'Put the figure over the side. Also: at least once, choose the careful way at the ward or the winch.' },
      { id: 'bearer', text: 'Put the figure over the side. Also: be the one carrying it when it goes.' },
      { id: 'clues', text: 'Put the figure over the side. Also: finish holding 2 or more Clues.' },
      { id: 'unbroken', text: 'Put the figure over the side. Also: finish without becoming Wounded or Insane.' }
    ],
    hybrid: [
      { id: 'sink', text: 'The figure must reach its owners. Do not let it go over the side warded.' },
      { id: 'bearer', text: 'The figure must reach its owners, and you must be the one carrying it at the end.' }
    ]
  },

  // The one carrying the figure feels it.
  burden: { item: 'The green figure', title: 'The figure stirs', text: 'It is heavier than it was. Whoever carries it can hear the sea answering.', check: { who: 'carrier', skill: 'Will', horror: 1 } },

  clock: [
    { at: 3, title: 'A following sea', text: 'The wake behind you is far wider than this ship could make.' },
    { at: 7, title: 'Knocking', text: 'Someone knocks on the hull from outside, well below the waterline. Three times, politely.', check: { who: 'all', skill: 'Will', horror: 1 } },
    { at: 10, title: 'It comes through', text: 'The air aboard creases like folded cloth, and something steps out of the fold.', effects: [{ spawn: { type: 'DimensionalShambler', name: 'The Collector', tile: 'ShipDeck5' } }] },
    { at: -1, title: 'The sea stands up', text: 'On every side the horizon is higher than the deck. It will not wait politely much longer.' }
  ],

  events: [
    { id: 'spray', title: 'Spray through the ports', text: 'Salt water spurts in where there is no crack. It is warm.', check: { who: 'some', pick: 'Who is near a porthole?', skill: 'Agility', damage: 1 } },
    { id: 'faces', title: 'Borrowed faces', text: 'A passenger passes you in the corridor wearing a face you know very well, and nods.', check: { who: 'one', pick: 'Whose face was it? They test.', skill: 'Will', horror: 1 } },
    { id: 'steward', title: 'Night service', text: 'A steward arrives with a silver tray, a folded napkin and a knife.', effects: [{ spawn: { type: 'Cultist', name: 'Night Steward', tile: 'ShipDeck5' } }] },
    { id: 'doors', title: 'Every door at once', text: 'Every door aboard swings and slams together. Choose one open doorway: until the next mythos phase, going through it takes your whole move.' },
    { id: 'whisper', title: 'A whisper behind you', text: 'One of your companions says something low and quick. When you turn, their lips are still.', check: { who: 'one', pick: 'Who was listening?', skill: 'Observation', horror: 1, gain: 1 } },
    { id: 'lull', title: 'A lull', text: 'The engines beat on, steady as a clock. Nothing happens, which is its own sort of event.' }
  ],

  monsterText: {
    Cultist: {
      move: 'walks 1 space toward whoever is carrying the figure, or the nearest investigator.',
      attacks: [ { text: 'A marlinspike, aimed with care.', damage: 2, skill: 'Agility' }, { text: 'Hands go through your pockets while another takes your throat.', damage: 1, horror: 1, skill: 'Strength' } ],
      horror: [ { text: 'He apologises for the trouble, in a voice full of water.', amount: 1, skill: 'Will' } ],
      evade: 'You slip past while he is still being polite.'
    },
    DeepOneHybrid: {
      move: 'lurches 2 spaces toward whoever is carrying the figure, or the nearest investigator.',
      attacks: [ { text: 'A cleaver, and no hesitation at all.', damage: 2, skill: 'Agility' }, { text: 'It hugs you hard and begins to walk toward the rail.', damage: 2, horror: 1, skill: 'Strength' } ],
      horror: [ { text: 'Its eyes do not close when it blinks.', amount: 1, skill: 'Will' } ],
      evade: 'It is clumsy on dry boards.'
    },
    Warlock: {
      move: 'glides 1 space toward the figure.',
      attacks: [ { text: 'He reads your name from a bill of lading and you cannot move.', horror: 2, skill: 'Will' }, { text: 'Weed tightens round your legs and drags.', damage: 2, skill: 'Strength' } ],
      horror: [ { text: 'He has signed for you already.', amount: 2, skill: 'Will' } ],
      evade: 'You tear your own name out of the air and run.'
    },
    DimensionalShambler: {
      move: 'vanishes and reappears beside whoever is carrying the figure.',
      attacks: [ { text: 'An arm comes out of nowhere at the height of your head.', damage: 3, skill: 'Agility' }, { text: 'For a heartbeat you are somewhere with no air.', horror: 3, skill: 'Will' } ],
      horror: [ { text: 'You can see it from the front and the back at once.', amount: 2, skill: 'Will' } ],
      evade: 'You step where it has just been.'
    }
  },

  // Secret goals for investigators who go Insane, written for this story.
  madness: [
    {"id": "aboard", "title": "It stays", "text": "You did not come all this way to throw it away. You win only if the green figure never goes over the side.", "check": ["!done:winch"]},
    {"id": "mine", "title": "Hold it close", "text": "Hand it to no one. You win only if you are holding the green figure at the end, and it has never gone overboard.", "check": ["holds:The green figure", "!done:winch"]},
    {"id": "bare", "title": "No chalk", "text": "Circles and chalk are an insult to it. You win only if it is returned bare, with no ward completed.", "check": ["end:unwarded"]},
    {"id":"iris","title":"Her cable","text":"Iris Vane sent for you, and only you. You win only if you speak with her, and the figure goes safely into the deep.","check":["did:iris","end:deep"]},
    {"id":"cards","title":"Deal me in","text":"Those hands were never finished, and yours was winning. You win only if you search the card table yourself, and the figure goes into the deep.","check":["did:cards","end:deep"],"can":["revealed:LoungeCar","left:cards"]},
    {"id": "rail", "title": "Lookout", "text": "Somebody must watch the sea, every minute. You win only if your figure is on the forward deck when the night ends.", "ask": "Is {name}'s figure on the forward deck (Ship Deck 5)?"}
  ],
  variants: [{"from": "taken", "if": ["done:winch"], "to": "unwarded"}, {"from": "taken", "if": ["done:ward"], "to": "warded"}],
  endings: {
    deep: {"win": true, "title": "Into the deep", "text": "The figure drops without a splash, turning over once in the lamplight before the black water takes it.\n\nThe sea lies down, all at once, as if it had never meant anything by it. Iris Vane writes in the log: cargo lost overboard. She underlines lost."},
    warded: {"win": false, "title": "Held, for now", "text": "The chalk holds. The sea beats at the ward all night, and cannot find what it came for.\n\nBut the figure is still aboard when the Meridian makes port. It is unloaded with the rest of the cargo, signed for, and sent inland. That night, it begins to rain."},
    unwarded: {"win": false, "title": "Returned with thanks", "text": "Over the side it goes, bare, with no chalk to close behind it.\n\nThe sea takes it gratefully. Then it rises a little further, to see who had been holding it, and it keeps your faces, so as to know you next time."},
    taken: {"win": false, "title": "Collected", "text": "The water comes over the rail in one smooth piece, and takes what it came for.\n\nThen, finding itself already aboard, it takes the rest of the Meridian as interest. There is not even wreckage."},
    fallen: {"win": false, "title": "No one to stop it", "text": "With too few of you left standing, the little green figure finds other hands.\n\nThey are gentle, patient hands, with something between the fingers. You watch them carry it away, and you cannot make yourself get up."}
  }
});
