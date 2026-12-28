// SPOILERS. Original scenario. Format is documented in README.md.
(globalThis.SCENARIOS = globalThis.SCENARIOS || []).push({
  id: 'last-lamp',
  title: 'The Last Lamp on Cask Row',
  teaser: 'A lamplighter walked into a boarding house three nights ago. Every lamp on the street has been dark since.',
  length: '60 to 90 minutes',
  difficulty: 'Introductory',
  sets: ['base'],
  returnTile: 'RootCellar',
  sound: 'gaslamp',
  rounds: { standard: 15, relaxed: 19 },
  intros: {
    nell: "The lamplighter's daughter, waiting on the doorstep.",
    register: "The house's list of lodgers.",
    coats: "Wet coats hanging by the door.",
    toLobby: "A lit parlour, and someone at home.",
    toStairs: "The way up to the lodgers' rooms.",
    marlowe: "The landlady. It would be rude not to speak to her.",
    piano: "An upright piano, recently played.",
    toStudy: "A private room behind the parlour.",
    toLibrary: "A room of books behind fogged glass.",
    toDining: "Spoons are clinking against china in there.",
    lensbox: "A locked brass box with four turning lenses.",
    desk: "Where the household accounts are kept.",
    almanac: "The one book in the room that is still dry.",
    mirror: "A tall glass that is slow to answer.",
    sideboard: "Crockery, and something stowed behind it.",
    cellardoor: "A locked door down to the cellar.",
    runner: "Wet prints on the stair carpet.",
    toBedroom: "A guest room, locked from the outside.",
    guest: "A lodger sitting very still with his back to you.",
    wardrobe: "Old suits, and something long leaning among them.",
    coalchute: "Something may have slid down here.",
    sluice: "A rusted gate with a light beyond it. It will take effort to open.",
    dark: "Too dark to see here without a light.",
    tidelamp: "The great lamp, almost out. This is what matters now.",
    ephraim: "The man you came for."
  },
  arrivals: {
    "Supper Guest": "A chair scrapes back. A guest rises, still chewing, still humming.",
    "Second Guest": "Another napkin is folded, neatly, and another guest stands up.",
    "Mrs. Marlowe": "Mrs. Marlowe wades forward, still smiling. There is a carving knife where the teapot should be.",
    "Neighbour in Oilskin": "The door opens on a neighbour in dripping oilskins, who does not wipe their boots.",
    "Late Caller": "Somebody knocks, and lets themselves in without waiting.",
    "Bowl Bearer": "A figure comes on with a bowl held level, taking great care not to spill a drop of it.",
    "Drowned Lodger": "Water runs across the boards ahead of it. You smell it before you see it.",
    "Second Lodger": "Another wet step, and another. It is wearing a nightshirt.",
    "Tide Comer": "It comes up out of the dark on all fours, then remembers how to stand.",
    "The Tide Warden": "The water heaves, and keeps heaving, and what rises out of it has to stoop under the ceiling.",
    "The Old Keeper": "The smell of lamp oil. An old man with a long pole stands where there was nobody."
  },
  figures: { Cultist: 3, DeepOneHybrid: 2, Ghost: 1, DeepOne: 1 },
  tokens: ['Search', 'Interact', 'Explore', 'Person', 'Barricade', 'Darkness', 'Clue'],

  // Table layout in inches. x grows right, y grows up, r is degrees counter-clockwise.
  tiles: {
    EntryHall:  { x: 0,     y: 0,     r: 0,   floor: 'marble',
      decor: [['doormat', .25, .9], ['register', .2, .25], ['coats', .84, .7], ['lamp', .9, .22]] },
    Lobby:      { x: -7,    y: 0,     r: 0,   floor: 'carpet',
      decor: [['piano', .22, .17], ['teatable', .47, .47], ['armchair', .73, .34], ['sofa', .28, .76], ['fireplace', .91, .62], ['lamp', .12, .46]] },
    Study:      { x: -10.5, y: -7,    r: 90,  floor: 'darkwood',
      decor: [['shelf', .14, .36, .34], ['lensbox', .5, .3], ['desk', .5, .76]] },
    Library:    { x: -3.5,  y: -14,   r: 90,  floor: 'wood',
      decor: [['shelf', .13, .45, .62], ['shelf', .87, .45, .62], ['lectern', .5, .35], ['mirror', .5, .8]] },
    DiningRoom: { x: -3.5,  y: -7,    r: 270, floor: 'wood',
      decor: [['sideboard', .12, .32], ['dining', .55, .55]] },
    HallStairs: { x: 3.5,   y: -10.5, r: 90,  floor: 'stairs',
      decor: [['stairs', .5, .5], ['footprints', .5, .42]] },
    Bedroom1:   { x: 0,     y: -10.5, r: 0,   floor: 'wood',
      decor: [['bed', .3, .5], ['wardrobe', .86, .5], ['lamp', .57, .22]] },
    Basement:   { x: -10.5, y: -21,   r: 90,  floor: 'stone',
      decor: [['puddle', .55, .55], ['coal', .2, .25], ['pipes', .62, .12], ['barrel', .76, .78], ['barrel', .62, .86], ['puddle', .3, .72]] },
    RootCellar: { x: -3.5,  y: -21,   r: 90,  floor: 'water',
      decor: [['seawall', .1, .5], ['greatlamp', .65, .4], ['chain', .72, .68]] }
  },

  loadout: ['bullseye_lantern', '18_derringer', 'knife', 'holy_cross', 'crowbar'],
  spell: 'wither',
  intro: [
    {"title": "Vellmouth, October 1926", "text": "Ephraim Tull has lit the gas lamps of Cask Row every evening for thirty-one years. Three nights ago, he went into the Marlowe boarding house to trim the hall lamp.\n\nHe did not come out. Since that hour, not one lamp on the street will take a flame."},
    {"title": "Nell Tull", "text": "His daughter meets you on the step, with a spare key and a shawl pulled tight.\n\n\"He used to say the street was safe so long as the last lamp burned,\" she says. \"I took it for a thing you tell children. Please. Bring my father out.\"\n\nBehind the door, very faintly, someone is whistling."}
  ],
  start: { tile: 'EntryHall', objective: 'Find Ephraim Tull.' },

  reveals: {
    EntryHall: {
      text: 'The hall smells of low tide. A coat stand, a guest register on a narrow table, a staircase climbing into shadow. The hall lamp is cold.',
      tokens: ['nell', 'register', 'coats', 'toLobby', 'toStairs']
    },
    Lobby: {
      text: 'A parlour kept too warm. Every curtain is drawn and pinned. A small woman rises from the armchair with a teapot already in her hand, as though she has been listening for you.\n\n"Mrs. Marlowe," she says. "You will have tea."',
      tokens: ['marlowe', 'piano', 'toStudy', 'toLibrary', 'toDining']
    },
    Study: {
      text: 'The landlady\'s study. Rent books, a ship\'s barometer stuck at Storm, and on the blotter a brass box with four round lenses set in its lid.',
      tokens: ['lensbox', 'desk']
    },
    Library: {
      text: 'Shelves bowed with damp. The books have swollen until no one could pull them free, all but one, which lies open and perfectly dry.',
      tokens: ['almanac', 'mirror']
    },
    DiningRoom: {
      text: 'Five places are laid for supper. Each soup bowl is full to the brim with seawater, and the water in every bowl is moving toward you.\n\nSomeone in a wet oilskin stands up from the far chair.',
      tokens: ['sideboard', 'cellardoor'],
      spawn: [{ type: 'Cultist', name: 'Supper Guest' }, { type: 'Cultist', name: 'Second Guest', minPlayers: 4 }]
    },
    HallStairs: {
      text: 'Bare footprints climb the runner, still wet. They go up. None come down.',
      tokens: ['runner', 'toBedroom']
    },
    Bedroom1: {
      text: 'Room Four. The bed is made and has not been slept in for a very long while. A man in an old-fashioned collar sits at the foot of it, facing the wall.',
      tokens: ['guest', 'wardrobe']
    },
    Basement: {
      text: 'Black water covers the floor to the ankle and it is colder than water should be. Something that was once a lodger unfolds from behind the coal bin.',
      tokens: ['coalchute', 'sluice', 'dark'],
      spawn: [{ type: 'DeepOneHybrid', name: 'Drowned Lodger' }, { type: 'DeepOneHybrid', name: 'Second Lodger', minPlayers: 3 }]
    },
    RootCellar: {
      text: 'Under the house, the old sea wall. On a stone post stands a great iron lamp, and chained beneath it sits Ephraim Tull, cupping the last thumb-sized flame on Cask Row between his hands.\n\n"Shut the door behind you," he whispers. "Please. It is listening."\n\nMrs. Marlowe stands in the water to her knees, smiling. The water beside her rises and keeps rising.',
      objective: 'Feed the Tide Lamp until it blazes. Ephraim is still chained to it.',
      tokens: ['tidelamp', 'ephraim'],
      remove: ['marlowe'],
      spawn: [{ type: 'DeepOne', name: 'The Tide Warden', extraPerHero: 1, boss: true }, { type: 'Cultist', name: 'Mrs. Marlowe' }]
    }
  },

  tokenDefs: {
    nell:      { tile: 'EntryHall', type: 'person', label: 'Nell Tull', at: [0.52, 0.3], talk: 'nell' },
    register:  { tile: 'EntryHall', type: 'search', label: 'Guest register', at: [0.2, 0.25], node: 'register' },
    coats:     { tile: 'EntryHall', type: 'search', label: 'Coat stand', at: [0.8, 0.72], node: 'coats' },
    toLobby:   { tile: 'EntryHall', type: 'explore', label: 'Parlour door', door: [0, -1.75], node: 'toLobby' },
    toStairs:  { tile: 'EntryHall', type: 'explore', label: 'Staircase', door: [5.25, -3.5], node: 'toStairs' },
    marlowe:   { tile: 'Lobby', type: 'person', label: 'Mrs. Marlowe', at: [0.62, 0.4], talk: 'marlowe' },
    piano:     { tile: 'Lobby', type: 'search', label: 'Upright piano', at: [0.2, 0.2], node: 'piano' },
    toStudy:   { tile: 'Lobby', type: 'explore', label: 'Panelled door', door: [-7, -1.75], node: 'toStudy' },
    toLibrary: { tile: 'Lobby', type: 'explore', label: 'Glazed door', door: [-1.75, -7], node: 'toLibrary' },
    toDining:  { tile: 'Lobby', type: 'explore', label: 'Double doors', door: [-5.25, -7], node: 'toDining' },
    lensbox:   { tile: 'Study', type: 'interact', label: 'Brass lens box', at: [0.5, 0.3], node: 'lensbox' },
    desk:      { tile: 'Study', type: 'search', label: 'Writing desk', at: [0.5, 0.75], node: 'desk' },
    almanac:   { tile: 'Library', type: 'search', label: 'The dry book', at: [0.5, 0.35], node: 'almanac' },
    mirror:    { tile: 'Library', type: 'interact', label: 'Tall mirror', at: [0.5, 0.78], node: 'mirror' },
    sideboard: { tile: 'DiningRoom', type: 'search', label: 'Sideboard', at: [0.2, 0.3], node: 'sideboard' },
    cellardoor:{ tile: 'DiningRoom', type: 'explore', label: 'Cellar door', door: [-5.25, -14], node: 'cellardoor' },
    runner:    { tile: 'HallStairs', type: 'search', label: 'Stair runner', at: [0.5, 0.42], node: 'runner' },
    toBedroom: { tile: 'HallStairs', type: 'explore', label: 'Door to Room Four', door: [5.25, -10.5], node: 'toBedroom' },
    guest:     { tile: 'Bedroom1', type: 'person', label: 'Man on the bed', at: [0.35, 0.5], talk: 'keeper' },
    wardrobe:  { tile: 'Bedroom1', type: 'search', label: 'Wardrobe', at: [0.82, 0.5], node: 'wardrobe' },
    coalchute: { tile: 'Basement', type: 'search', label: 'Coal chute', at: [0.22, 0.25], node: 'coalchute' },
    sluice:    { tile: 'Basement', type: 'explore', label: 'Iron sluice gate', door: [-3.5, -19.25], node: 'sluice' },
    dark:      { tile: 'Basement', type: 'darkness', label: 'Darkness', at: [0.6, 0.35], node: 'dark' },
    tidelamp:  { tile: 'RootCellar', type: 'interact', label: 'The Tide Lamp', at: [0.65, 0.4], node: 'tidelamp' },
    ephraim:   { tile: 'RootCellar', type: 'person', label: 'Ephraim Tull', at: [0.72, 0.68], talk: 'ephraim' }
  },

  nodes: {
    register: { title: 'Guest register', text: 'Page after page of names in a careful hand. Every lodger signed in. Not one of them ever signed out.',
      test: { skill: 'Observation' },
      pass: [{ flag: 'register' }, { clue: 1 }, { say: 'The last line is three days old and the ink is still wet: E. Tull. Room: below.' }, { remove: 'register' }],
      fail: [{ say: 'The names swim in front of you. Blink, and try them once more.' }] },
    coats: { title: 'Coat stand', text: 'Five coats, all sodden. One is a lamplighter\'s long canvas coat.',
      do: [{ say: 'In its pocket is a stub of pencil and a note in Ephraim\'s hand: "{L1} first. Always {l1} first."' }, { flag: 'amber' }, { remove: 'coats' }] },
    toLobby:  { title: 'Parlour door', text: 'Light shows under the door.', do: [{ remove: 'toLobby' }, { reveal: 'Lobby' }] },
    toStairs: { title: 'Staircase', text: 'The third step groans. Something upstairs stops whistling.', do: [{ remove: 'toStairs' }, { reveal: 'HallStairs' }] },
    toStudy:  { title: 'Panelled door', text: 'It opens on a smell of lamp oil and old paper.', do: [{ remove: 'toStudy' }, { reveal: 'Study' }] },
    toLibrary:{ title: 'Glazed door', text: 'The glass is fogged from the far side.', do: [{ remove: 'toLibrary' }, { reveal: 'Library' }] },
    toDining: { title: 'Double doors', text: 'You hear spoons against china. Then you do not.', do: [{ remove: 'toDining' }, { reveal: 'DiningRoom' }] },
    toBedroom:{ title: 'Room Four', text: 'The key is on the outside of the lock.', do: [{ remove: 'toBedroom' }, { reveal: 'Bedroom1' }] },

    piano: { title: 'Upright piano', text: 'Someone has been picking out the same few notes.', test: { skill: 'Observation' },
      pass: [{ say: 'Behind the music stand, a wick trimmer and a folded verse: "{L1} for the harbour, {l3} for the lane..." The rest is torn away.' }, { flag: 'greenSecond' }, { remove: 'piano' }],
      fail: [{ say: 'The lid drops on your fingers. Nothing yet.' }] },

    desk: { title: 'Writing desk', text: 'Rent books, receipts, and a locked drawer that gives at the second tug.',
      do: [{ card: 'old_journal' }, { say: 'Under it lies a note: "The box answers to the lamps of the Row, in the order they are lit. Four lamps. No colour twice."' }, { remove: 'desk' }] },
    lensbox: { title: 'Brass lens box', text: 'Four lenses in the lid turn with a soft click. Set each to the right colour and the catch will give.',
      do: [{ puzzle: 'lenses' }] },
    lensboxOpen: { title: 'The box opens', noCancel: true, text: 'On red velvet lie a black iron key and a photograph: five lodgers on the front step, and a lamplighter up his ladder behind them.',
      do: [{ item: 'Cellar key' }, { clue: 1 }, { remove: 'lensbox' }] },

    almanac: { title: 'The dry book', text: 'A tide almanac, annotated by many hands over many years.', test: { skill: 'Lore' },
      pass: [{ say: '"When the Row goes dark the Warden may climb. The lamp below is fed with clean oil and a steady will. It asks a keeper, and it will keep asking." In the margin: the last lens is {l4}.' }, { flag: 'blueLast' }, { flag: 'almanac' }, { clue: 1 }, { remove: 'almanac' }],
      fail: [{ say: 'The words slide off the page like water off oilcloth. Not yet.' }] },
    mirror: { title: 'Tall mirror', text: 'Your reflection is a half second late.', test: { skill: 'Will' },
      pass: [{ say: 'Beyond your shoulder, in the glass only, an old man shields a tiny flame somewhere far below you. He looks up and shakes his head: hurry.' }, { clue: 1 }, { remove: 'mirror' }],
      fail: [{ say: 'Your reflection does not copy you. It takes a step closer.' }, { harm: { horror: 1 } }, { remove: 'mirror' }] },

    sideboard: { title: 'Sideboard', text: 'Behind the good plates stands a squat tin can.',
      do: [{ say: 'Clean lamp oil, nearly full.' }, { item: 'Lamp oil' }, { remove: 'sideboard' }] },
    cellardoor: { title: 'Cellar door', text: 'Oak, iron banded, and sweating. It is locked.',
      buttons: [
        { label: 'Unlock it with the key', if: 'item:Cellar key', do: [{ remove: 'cellardoor' }, { reveal: 'Basement' }] },
        { label: 'Put a shoulder to it', do: [{ node: 'forceDoor' }] },
        { label: 'Leave it for now', do: [] }
      ] },
    forceDoor: { title: 'Forcing the door', text: 'Every blow rings down into the dark. Successes carry over between attempts.',
      test: { skill: 'Strength', progress: 'door', total: 4 },
      pass: [{ say: 'The frame splits and the door swings in.' }, { remove: 'cellardoor' }, { reveal: 'Basement' }],
      partial: [{ say: 'The frame gives a little. The noise has been noticed.' }, { spawn: { type: 'Cultist', name: 'Neighbour in Oilskin', tile: 'DiningRoom' }, onlyIfNoMonsterOn: 'DiningRoom' }] },

    runner: { title: 'Stair runner', text: 'You follow the wet prints up with your hand.', test: { skill: 'Observation' },
      pass: [{ say: 'Caught under a stair rod is a glass bead of pure {l2}, the size of a lens. Scratched into it: II.' }, { flag: 'redNote' }, { clue: 1 }, { remove: 'runner' }],
      fail: [{ say: 'Only water. You may try again.' }] },

    wardrobe: { title: 'Wardrobe', text: 'Among the moth-eaten suits leans a long brass pole with a hooked end.',
      do: [{ say: 'Ephraim\'s lighting pole. The little pilot flame at its tip still works. While you carry it, you ignore Darkness.' }, { item: 'Lighting pole' }, { remove: 'wardrobe' }] },

    coalchute: { title: 'Coal chute', text: 'You feel about in the black water.',
      do: [{ say: 'Wedged in the chute is a spare can of lamp oil. Ephraim came prepared.', if: '!item:Lamp oil' }, { item: 'Lamp oil', if: '!item:Lamp oil' }, { say: 'Coal, rope, and a serviceable weapon.' }, { card: 'axe' }, { remove: 'coalchute' }] },
    sluice: { title: 'Iron sluice gate', text: 'A wheel rusted stiff. Behind the gate, faint as a match, an orange glow. Successes carry over between attempts.',
      test: { skill: 'Strength', progress: 'sluice', total: 3 },
      pass: [{ say: 'The wheel screams and turns.' }, { remove: 'sluice' }, { reveal: 'RootCellar' }],
      partial: [{ say: 'The wheel moves a finger\'s width.' }] },
    dark: { title: 'Darkness', text: 'You cannot see your own hands here. An investigator with a light source ignores this.',
      buttons: [
        { label: 'We have a light: remove it', do: [{ remove: 'dark' }] },
        { label: 'Leave it', do: [] }
      ] },

    tidelamp: { title: 'The Tide Lamp', text: 'The great lamp is nearly dry.',
      buttons: [
        { label: 'Pour oil and coax the flame', if: 'item:Lamp oil', do: [{ node: 'feedLamp' }] },
        { label: 'We have no oil', if: '!item:Lamp oil', do: [{ say: 'There must be clean lamp oil somewhere in this house. Search for it, and bring it here.' }] },
        { label: 'Step back', do: [] }
      ] },
    feedLamp: { title: 'Feeding the lamp', text: 'Cup the flame and do not look at the water. Successes carry over between attempts and between investigators.',
      test: { skill: 'Will', progress: 'lamp', total: { base: 2, perHero: 2, lessIf: ['truth', 1] } },
      pass: [{ node: 'ablaze' }],
      partial: [{ say: 'The flame climbs a little higher. The water hisses back from it.' }] },
    breakChain: { title: 'The chain', text: 'Old iron, but not as old as it looks. Successes carry over.',
      test: { skill: 'Strength', progress: 'chain', total: 3 },
      pass: [{ say: 'The links part. Ephraim does not stand. He keeps his hands round the flame until the lamp can stand on its own.' }, { flag: 'freed' }],
      partial: [{ say: 'One link bends.' }] },

    ablaze: { title: 'The lamp takes', noCancel: true, text: 'White light fills the cellar and runs up through the house. All along Cask Row, lamp after lamp catches. The thing in the water folds away from the glare.\n\nThe light will hold tonight. Someone must see that it holds after.',
      buttons: [
        { label: 'Take Ephraim home', if: 'freed', do: [{ end: 'home' }] },
        { label: 'Break the chain first', if: '!freed', do: [{ node: 'lastPull' }] },
        { label: 'Let him keep the lamp', do: [{ end: 'keeper' }] }
      ] },
    lastPull: { title: 'One last pull', noCancel: true, text: 'You have one chance while the light holds it back.', test: { skill: 'Strength' },
      pass: [{ flag: 'freed' }, { end: 'home' }],
      fail: [{ say: 'The chain holds. Ephraim shakes his head and settles back against the post.' }, { end: 'keeper' }] }
  },

  people: {
    nell: {
      name: 'Nell Tull', role: 'The lamplighter\'s daughter', portrait: 'nell',
      greet: 'She has not come further than the mat. "Ask me anything. Quickly."',
      topics: [
        { id: 'last', ask: 'When did you last see him?', reply: '"Tuesday, at dusk. He kissed the top of my head, which he never does, and said he had one more wick to trim."' },
        { id: 'lamps', ask: 'What did he say about the lamps?', reply: '"That there is an order to them. He made me say it as a skipping rhyme. All I kept is the start: {l1} for the harbour, first, always."', do: [{ flag: 'amber' }] },
        { id: 'marlowe', ask: 'Did he know the landlady?', reply: '"She asked him to tea every Sunday for nine years. He always said no. Until this week."' },
        { id: 'wick', ask: 'Do you have anything of his?', reply: 'She presses a coil of new wick into your hand. "He said it helps to hold something that was made to burn."', do: [{ clue: 1 }] },
        { id: 'come', ask: 'Will you come in with us?', reply: '"Someone has to stay where the street can see her. If that door shuts, I will knock until it opens."' }
      ]
    },
    marlowe: {
      name: 'Mrs. Marlowe', role: 'Landlady', portrait: 'marlowe',
      greet: '"Sit, sit. You will want something warm in you."',
      topics: [
        { id: 'where', ask: 'Where is Ephraim Tull?', reply: '"Sleeping upstairs, the poor dear. He was so very tired."' },
        { id: 'house', ask: 'How long have you kept this house?', reply: '"Since my husband went down to see about a leak." She waits, pleasantly, for a different question.' },
        { id: 'tea', ask: 'Accept the tea', reply: 'It tastes of brine. For a moment you see the room as it is, streaming with water, and one door that leads down.', do: [{ harm: { damage: 1 } }, { clue: 1 }, { flag: 'knowsCellar' }] },
        { id: 'supper', if: 'revealed:DiningRoom', ask: 'Who are your supper guests?', reply: '"My regulars. They are so very hard to get rid of."' },
        { id: 'under', if: 'knowsCellar', ask: 'What is under the house?', reply: '"The old sea wall. And what it was built to hold back."' },
        { id: 'press', if: 'asked:marlowe:where', ask: 'You are lying. Where is he really?', test: { skill: 'Influence' },
          pass: { reply: '"The tide comes up through this house," she says, and puts her fingers to her lips as if the words tasted strange. "Somebody must hold the light down there. Better him than one of mine."', do: [{ clue: 1 }, { flag: 'knowsCellar' }] },
          fail: { reply: '"Upstairs," she repeats, and smiles until you look away.' } },
        { id: 'register', if: ['register', '!item:Cellar key'], ask: 'Lay the register in her lap', test: { skill: 'Will' },
          pass: { reply: 'Her hands shake. She unpins a small black key from her collar. "Go down, then. It will be glad of the company."', do: [{ item: 'Cellar key' }, { remove: 'marlowe' }] },
          fail: { reply: 'She stares without blinking until your eyes water.', do: [{ harm: { horror: 1 } }] } }
      ]
    },
    keeper: {
      name: 'The man on the bed', role: 'A lodger in Room Four', portrait: 'keeper',
      greet: 'He speaks without turning. "I was the keeper before the lamplighter. Would you like to see what it did to my face?"',
      topics: [
        { id: 'who', ask: 'Who are you?', reply: '"I held the lamp before Tull. Before me, a woman called Harriet. It only ever asks for one at a time."' },
        { id: 'down', ask: 'Have you seen Ephraim Tull?', reply: '"Below the house. She wears the key to the cellar. Her study holds its twin in a box that likes colours. Or there is your shoulder."' },
        { id: 'turn', ask: 'Turn around. Show us.', test: { skill: 'Will' },
          pass: { reply: 'You hold your ground while he turns. "Then you can hear it," he says. "The thing in the water, the Warden. Drive it off if you like; it will only come back. The lamp is what shuts the door. Oil, and a steady heart. And whoever tends it is chained to it. That chain comes off only if someone means to take his place, or means never to let the flame go out."', do: [{ flag: 'truth' }, { clue: 1 }, { remove: 'guest' }] },
          fail: { reply: 'He turns. You cannot make yourself look. His scream fills the room.', do: [{ remove: 'guest' }, { spawn: { type: 'Ghost', name: 'The Old Keeper', tile: 'Bedroom1' } }] } }
      ]
    },
    ephraim: {
      name: 'Ephraim Tull', role: 'Lamplighter of Cask Row', portrait: 'ephraim',
      greet: '"Never mind me. Look at the lamp, not the water."',
      topics: [
        { id: 'home', ask: 'We are taking you home.', reply: '"Not while it is dark. Feed the lamp first."' },
        { id: 'needs', ask: 'What does the lamp need?', reply: '"Clean oil and a steady will. Each of you can lend some. And keep that thing busy, or keep it off you."' },
        { id: 'why', ask: 'Why did you come here?', reply: '"She said the hall lamp was smoking." He almost laughs. "It was not the hall lamp."' },
        { id: 'after', ask: 'If you leave, who keeps it?', reply: '"Nell would. God help me, she would."' },
        { id: 'chain', repeat: true, if: '!freed', ask: 'Let us break that chain.', reply: '"Try, then. But do not let the flame die while you do."', do: [{ node: 'breakChain' }] }
      ]
    }
  },

  puzzles: {
    lenses: {
      colors: ['Amber', 'Green', 'Red', 'Blue', 'White'],
      answer: ['Amber', 'Red', 'Green', 'Blue'],
      movesSkill: 'Lore',
      hints: [ { if: 'amber', text: 'Ephraim\'s note: {l1} is first.' }, { if: 'greenSecond', text: 'The verse: somewhere after the {l1} lamp comes the {l3} one.' },
               { if: 'redNote', text: 'The {l2} bead is marked II.' }, { if: 'blueLast', text: 'The almanac: the last lens is {l4}.' } ],
      solved: [{ node: 'lensboxOpen' }]
    }
  },

  // Tide clock: fires once at the start of the mythos phase of the given round.
  clock: [
    { at: 4, title: 'The whistling stops', text: 'For a long moment the whole house listens. Then water knocks in the pipes, low down.' },
    { at: 8, title: 'The tide turns', text: 'A dark stain creeps up from the skirting boards, and it smells of the harbour.', check: { who: 'all', skill: 'Will', horror: 1 } },
    { at: 11, title: 'Water in the hall', text: 'Seawater sheets across the entry floor, under the front door and all. Something comes in with it.', effects: [{ spawn: { type: 'DeepOneHybrid', name: 'Tide Comer', tile: 'EntryHall' } }] },
    { at: -1, title: 'The flame gutters', text: 'You can feel it going. The lamp has a few breaths left in it, and so, you suspect, have you.' }
  ],

  events: [
    { id: 'whistle', title: 'A tune from below', text: 'The whistling comes again, patient and sweet, from directly under your feet.', check: { who: 'one', pick: 'Who is nearest the sound?', skill: 'Will', horror: 1 } },
    { id: 'knock', title: 'A knock at the front door', text: 'Three slow knocks. Nobody answers, and the door opens anyway.', effects: [{ spawn: { type: 'Cultist', name: 'Late Caller', tile: 'EntryHall' } }] },
    { id: 'breathe', title: 'The house breathes', text: 'The walls bow inward with a wet sigh, and plaster comes down in slabs.', check: { who: 'some', pick: 'Who is standing next to a wall?', skill: 'Agility', damage: 1 } },
    { id: 'salt', title: 'Salt on the tongue', text: 'A mouthful of seawater, cold and gritty, that was never there a moment ago.', check: { who: 'one', pick: 'Who chokes on it? You choose.', skill: 'Will', horror: 1 } },
    { id: 'nell', title: 'Nell at the window', text: 'Nell taps on the glass and holds up her father\'s spare wick, stubborn as you like. Courage returns.', check: { who: 'one', pick: 'Who sees her? They gain a Clue.', gain: 1 } },
    { id: 'doors', title: 'Every door at once', text: 'Every door in the house slams together. Place a Barricade token on one open doorway of your choice. It can be moved as usual.' },
    { id: 'gutter', title: 'Lamps gutter', text: 'Your own lights shrink to blue beads, as though something has drawn a breath over them.', check: { who: 'some', pick: 'Who has no light source?', skill: 'Will', actions: 1 } },
    { id: 'steps', title: 'Bare feet', if: 'revealed:HallStairs', text: 'Wet steps hurry along the landing toward you, and stop one pace away.', check: { who: 'one', pick: 'Who is closest to the stairs?', skill: 'Observation', horror: 1, gain: 1 } },
    { id: 'climber', title: 'Up from the drain', if: 'revealed:DiningRoom', text: 'In every soup bowl the seawater swells, trembles and spills over the cloth.', effects: [{ spawn: { type: 'Cultist', name: 'Bowl Bearer', tile: 'DiningRoom' } }] },
    { id: 'undertow', title: 'Undertow', if: 'revealed:Basement', text: 'The water takes hold of your ankles and pulls. Anyone who fails moves 1 space toward the sluice gate.', check: { who: 'some', pick: 'Who is in the flooded room?', skill: 'Strength' } },
    { id: 'quiet', title: 'Nothing at all', text: 'No drip, no creak, no tune. That is somehow worse.' }
  ],

  monsterText: {
    Cultist: {
      move: 'moves 1 space toward the nearest investigator, humming the landlady\'s tune.',
      attacks: [
        { text: 'A gutting knife comes up from under the oilskin.', damage: 2, skill: 'Agility' },
        { text: 'Cold wet hands close on a throat.', damage: 2, skill: 'Strength' },
        { text: 'A tureen of brine is flung in your face.', damage: 1, horror: 1, skill: 'Agility' }
      ],
      horror: [ { text: 'The guest is smiling with far too many gums.', amount: 1, skill: 'Will' }, { text: 'They are saying your name, and you never gave it.', amount: 1, skill: 'Will' } ],
      evade: 'You twist past reaching fingers.'
    },
    DeepOneHybrid: {
      move: 'wades 2 spaces toward the nearest investigator.',
      attacks: [
        { text: 'Webbed claws rake across your coat and keep going.', damage: 2, skill: 'Agility' },
        { text: 'It drags you down until the water closes over your mouth.', damage: 2, horror: 1, skill: 'Strength' }
      ],
      horror: [ { text: 'Its face is still partly someone\'s uncle.', amount: 1, skill: 'Will' }, { text: 'The gills on its neck open and close with your own breathing.', amount: 2, skill: 'Will' } ],
      evade: 'It is slow out of the deep water, and you use that.'
    },
    Ghost: {
      move: 'passes through walls, 2 spaces toward the nearest investigator.',
      attacks: [
        { text: 'He reaches into your chest to see if it is warm.', damage: 1, horror: 2, skill: 'Will' },
        { text: 'The room fills with his last minute alive.', horror: 2, skill: 'Will' }
      ],
      horror: [ { text: 'He has turned his face toward you again.', amount: 2, skill: 'Will' } ],
      evade: 'You walk through the cold of him with your eyes shut.'
    },
    DeepOne: {
      move: 'surges 2 spaces toward whoever is nearest the lamp.',
      attacks: [
        { text: 'A clawed hand the width of a shovel sweeps you off your feet.', damage: 3, skill: 'Agility' },
        { text: 'It bellows, and the sea comes with the sound.', damage: 1, horror: 2, skill: 'Will' },
        { text: 'It tries to haul you back into the dark with it.', damage: 2, skill: 'Strength' }
      ],
      horror: [ { text: 'It stands up, and it has not finished standing up.', amount: 2, skill: 'Will' }, { text: 'Its eyes are patient. It has waited under this house for a very long time.', amount: 2, skill: 'Will' } ],
      evade: 'You duck under its arm while the lamp makes it flinch.'
    }
  },

  // Secret goals for investigators who go Insane, written for this story.
  madness: [
    {"id":"names","title":"Every name","text":"Somebody has to know what happened to every one of them. You win only if you finish holding 3 or more Clues.","check":["clues>=3"]},
    {"id": "dark", "title": "Put it out", "text": "All these years of light, and what has it been keeping out? You want to see. You win only if the last flame dies.", "check": ["end:tide"]},
    {"id":"keeper","title":"Every street needs one","text":"A lamplighter belongs with the last lamp. Let him stay where his light is. You win only if Ephraim stays on as its keeper.","check":["end:keeper|chosen"]},
    {"id":"pole","title":"The lamplighter's pole","text":"It fits your hand. It was waiting for you. You win only if you hold the lighting pole when the story ends.","check":["holds:Lighting pole"],"can":["revealed:Bedroom1","!item:Lighting pole"],"solo":false},
    {"id":"tea","title":"You will have tea","text":"Mrs. Marlowe pours it just the way your mother did. You win only if you speak with her, and the lamps are saved.","check":["did:marlowe","won"],"can":["revealed:Lobby","left:marlowe"]},
    {"id":"guest","title":"Room Four","text":"The man on the bed has been waiting for company. You win only if you speak with him, and Ephraim comes home.","check":["did:guest","end:home"],"can":["revealed:Bedroom1","left:guest"]},
    {"id":"oil","title":"Clean oil","text":"If there is oil to carry, only you can be trusted not to spill it. You win only if the lamp oil is yours when the story ends.","check":["holds:Lamp oil"],"can":["!item:Lamp oil"],"solo":false},
    {"id":"cellar","title":"Close to the flame","text":"You cannot bear to be far from the light. You win only if your figure is beside Ephraim when the story ends.","ask":"Is {name}'s figure in the same room as Ephraim (Root Cellar)?","can":["revealed:RootCellar"]}
  ],
  variants: [{"from": "keeper", "if": ["freed"], "to": "chosen"}],
  endings: {
    home: {"win": true, "title": "Home by daybreak", "text": "Nell is on the step when you bring him up. He weighs nothing at all.\n\nThe next evening Ephraim takes down his pole and lights the Row. Then, without a word, he lets himself in at the Marlowe house with a can of oil. He comes out again. He makes very sure you see him come out."},
    keeper: {"win": true, "title": "The keeper", "text": "\"Tell her the lamps are lit,\" Ephraim says. \"She will know what that means.\"\n\nShe does. Every evening at six, Nell Tull lifts her father's pole and walks Cask Row. Under the Marlowe house an old man keeps the last lamp, and the street is safe so long as it burns."},
    chosen: {"win": true, "title": "By his own hand", "text": "The chain lies broken at his feet. Ephraim looks at the stair for a long while, and then at the flame.\n\n\"Somebody must,\" he says, \"and now it is my choosing.\" On Sundays Nell carries supper down the cellar steps, and he walks her back up as far as the door."},
    tide: {"win": false, "title": "High water", "text": "The little flame goes out, with no sound whatever.\n\nSomewhere above you, Nell calls her father's name. And something climbs the cellar stairs to answer her, in very nearly his voice."},
    fallen: {"win": false, "title": "Too few to hold it", "text": "There are not enough hands left to keep the dark back.\n\nYou flee into Cask Row, where no lamp burns, and behind you the door of the Marlowe house closes on its own. The whistling starts again."}
  }
});
