// SPOILERS. Original scenario. Format is documented in README.md.
(globalThis.SCENARIOS = globalThis.SCENARIOS || []).push({
  id: 'house-turns',
  title: 'The House Turns Over',
  teaser: 'Mrs. Ashcombe has not woken in nine days. Her house has been very restless since.',
  length: '90 minutes',
  difficulty: 'Intermediate',
  sets: ['base', 'btt', 'soa'],
  rev: 2,
  sound: 'dream',
  rounds: { standard: 14, relaxed: 17 },
  intros: {
    daughter: "Miss Ashcombe, who has been sitting up with her mother.",
    clocks: "No two agree. That may mean something.",
    go_Lobby_Bedroom2: "Where the sleeper lies.",
    go_Lobby_Kitchen: "The kitchen. Someone is still at work.",
    go_Lobby_LibraryMAD23: "The family's books, and somebody among them.",
    go_Lobby_Attic: "A small door at the top of the house.",
    go_Lobby_Basement: "Steps down under the house.",
    sleeper: "She is talking in her sleep.",
    vanity: "Her dressing table, with her own things on it.",
    go_Bedroom2_Bedroom1: "A second bedroom, made ready.",
    bread: "Dough that has risen far too many times.",
    cook: "The cook, who cannot seem to stop.",
    desk2: "Her writing desk, locked with a row of little signs.",
    chair: "A rocking chair that has not stopped rocking.",
    toys: "Old toys, and whatever else was put away with them.",
    soil: "Fresh digging in the cellar floor.",
    spare: "A bed that has been warmed for a guest.",
    stand: "A lullaby left open, with a bar missing.",
    go_ParkPond_Hall1: "The only way on from the pond.",
    marks: "A child's height, measured year by year.",
    go_Alley1_ChapelMAD25: "The end of the lane, where music is playing.",
    glass: "A mirror that is not keeping up with you.",
    other: "Someone who looks like the sleeper, only young."
  },
  arrivals: {
    "The Footman": "A footman in full livery, eyes shut, asks to take your coats. He does not wait for an answer.",
    "The Housemaid": "She comes down the passage in her nightdress, fast asleep, with something from the kitchen.",
    "The Gardener": "Soil falls from his sleeves. He has been digging a long while and does not care to be stopped.",
    "Your Reflection": "One of you in the glass does not stop when you do.",
    "The Nurse": "A starched apron, a smell of warm milk, and no feet under the hem.",
    "The Late Hour": "Every corner of the room grows sharper than a corner can be, and something long unhooks itself from one."
  },
  figures: { Thrall: 2, Cultist: 2, Ghost: 1, HuntingHorror: 1 },
  tokens: ['Search', 'Interact', 'Explore', 'Person', 'Clue'],
  // Each pair is one piece of cardboard, turned over during play.
  flips: [['Attic', 'ParkPond'], ['Bedroom1', 'Alley1']],

  tiles: {
    Lobby:        { x: 0, y: 0, r: 0, floor: 'marble', decor: [['stairs', .5, .5], ['lamp', .12, .2]] },
    Bedroom2:     { x: 10.5, y: -10.5, r: 180, floor: 'carpet', decor: [['bed', .5, .5]] },
    Kitchen:      { x: -3.5, y: -7, r: 90, floor: 'stone', decor: [['table', .5, .4], ['fireplace', .5, .85]] },
    LibraryMAD23: { x: 10.5, y: 3.5, r: 270, floor: 'darkwood', decor: [['shelf', .5, .2], ['armchair', .5, .65]] },
    Attic:        { x: 7, y: 0, r: 180, floor: 'wood', decor: [['teatable', .5, .35], ['armchair', .5, .7]] },
    Basement:     { x: 3.5, y: -7, r: 270, floor: 'stone', decor: [['barrel', .25, .3], ['crate', .7, .7]] },
    Bedroom1:     { x: 7, y: -3.5, r: 0, floor: 'wood', decor: [['bed', .4, .5], ['wardrobe', .85, .5]] },
    ParkPond:     { x: 0, y: 7, r: 0, floor: 'water', decor: [['lectern', .5, .5], ['lamp', .2, .2], ['lamp', .8, .8]] },
    Hall1:        { x: -3.5, y: 0, r: 90, floor: 'carpet', decor: [['mirror', .5, .3]] },
    Alley1:       { x: 7, y: -3.5, r: 0, floor: 'stone', decor: [['footprints', .5, .2], ['chain', .8, .7]] },
    ChapelMAD25:  { x: 14, y: 3.5, r: 270, floor: 'stone', decor: [['bed', .5, .3], ['lamp', .2, .75], ['lamp', .8, .75]] }
  },

  loadout: ['razor', '25_automatic', 'candles', 'fine_clothes', 'blackjack'],
  spell: 'arcane_insight',
  itemCards: {'Her ring': 'membership_ring', 'Her winding key': 'gold_key', 'The unsent letter': 'old_journal'},
  intro: [
    {"title": "Nine days", "text": "Mrs. Ashcombe lay down for an afternoon rest, and has not woken in nine days. The doctor has given up. Her daughter has not.\n\n\"She talks,\" Miss Ashcombe says at the door, her eyes red from watching. \"She says the house is looking for her things.\""},
    {"title": "After the clock strikes", "text": "You step inside, and every clock in the hall strikes at once. Behind you the front door swings shut, and will not open again.\n\nFind what the sleeper has lost. Be warned: some of it may not be anywhere you can walk to while you are awake."}
  ],
  start: { tile: 'Lobby', objective: 'See the sleeper, and learn what she is missing.' },
  win: 'wake',
  lose: 'kept',

  reveals: {
    Lobby: { text: 'A tall hall. Every clock in it has stopped at a different hour, and one is running backwards.', things: [['daughter', 'person', 'Miss Ashcombe', 'daughter'], ['clocks', 'search', 'The clocks']] },
    Bedroom2: { text: 'She lies on top of the covers, hands folded, lips moving.', things: [['sleeper', 'interact', 'The sleeper'], ['vanity', 'search', 'Dressing table']], objective: 'Learn what the sleeper is missing.' },
    Kitchen: { text: 'Bread has been set to rise nine times and never baked.', things: [['bread', 'search', 'Bread crock'], ['cook', 'person', 'The cook', 'cook']] },
    LibraryMAD23: { text: 'Every book is shelved spine inward.', things: [['desk2', 'search', 'Writing desk']], spawn: [{ type: 'Cultist', name: 'The Footman' }] },
    Attic: { text: 'An attic nursery kept just as it was. A rocking chair, still moving.', things: [['chair', 'interact', 'Rocking chair'], ['toys', 'search', 'Toy box']] },
    Basement: { text: 'The cellar. Somebody has been digging with their hands.', things: [['soil', 'search', 'Turned earth']], spawn: [{ type: 'Thrall', name: 'The Gardener' }] },
    Bedroom1: { text: 'The spare room. The bed is turned down, and warm, and waiting.', things: [['spare', 'interact', 'The warm bed']] },
    ParkPond: { text: 'The nursery is gone. You are standing on the underside of it: a still pond under a sky with no stars, and a music stand on the water.', things: [['stand', 'interact', 'Music stand']], spawn: [{ type: 'Ghost', name: 'The Nurse' }] },
    Alley1: { text: 'The bed, the washstand, all gone. A narrow lane runs where the spare room was, with a child\'s height marks up the wall, going far above your head.', things: [['marks', 'search', 'Height marks']] },
    Hall1: { text: 'A corridor of mirrors that are each a few seconds behind.', things: [['glass', 'search', 'The slow mirror']], spawn: [{ type: 'Thrall', name: 'Your Reflection', minPlayers: 3 }] },
    ChapelMAD25: { text: 'A chapel the house does not have. A second Mrs. Ashcombe lies here, younger, awake, and very unwilling to leave.', things: [['other', 'interact', 'The other sleeper']], objective: 'Give back what was lost, or let her stay.' }
  },

  exits: [
    ['Lobby', 'Bedroom2', 'Her bedroom', 'You knock, out of habit.'],
    ['Lobby', 'Kitchen', 'Kitchen door', 'It smells of yeast.'],
    ['Lobby', 'LibraryMAD23', 'Library', 'Somebody is inside, breathing fast.'],
    ['Lobby', 'Attic', 'Attic', 'The handle is small and low.'],
    ['Lobby', 'Basement', 'Cellar door', 'Earth on the steps.'],
    ['Bedroom2', 'Bedroom1', 'Dressing door', 'A lamp is lit for someone.'],
    ['ParkPond', 'Hall1', 'A door that was not there', 'You go through sideways, as one does in dreams.'],
    ['Alley1', 'ChapelMAD25', 'The far end', 'You hear an organ with one note held.']
  ],

  puzzles: {
    desk2: { type: 'sigils', title: 'The desk lock', text: 'Set the signs and try the lid.',
      solved: [{ say: 'Fifty drafts of one letter, all beginning "My dear Tom".' }, { flag: 'tom' }, { clue: 1 }, { remove: 'desk2' }] },
    glass: { type: 'seal', title: 'The slow mirror', text: 'Make the reflection whole and it will look away.',
      solved: [{ say: 'You wait until it looks away, and take a sealed letter from its side.' }, { item: 'The unsent letter' }, { remove: 'glass' }] }
  },

  nodes: {
    clocks: { title: 'The clocks', text: 'You put your ear to them.', test: { skill: 'Observation' },
      pass: [{ say: 'The backwards one is counting toward the night she was nineteen.' }, { flag: 'nineteen' }, { clue: 1 }, { remove: 'clocks' }],
      fail: [{ say: 'They tick over one another until you lose your place.' }] },
    sleeper: { title: 'The sleeper', text: 'You bend to catch the words.', test: { skill: 'Will' },
      pass: [{ say: '"Ring in the dough. Key where I rocked. The letter I never sent is behind the glass."' }, { flag: 'told' }, { objective: 'Find her ring, her winding key and the letter.', if: '!revealed:ChapelMAD25' }, { clue: 1 }, { remove: 'sleeper' }],
      fail: [{ say: 'Her eyes open. There is nothing behind them.' }, { harm: { horror: 1 } }] },
    vanity: { title: 'Dressing table', text: 'Combs, pins, a faded photograph.', do: [{ say: 'A vial of her salts. ~ One investigator may discard 1 facedown Horror card, and take 1 off their total in the Bag.' }, { remove: 'vanity' }] },
    bread: { title: 'Bread crock', text: 'The dough sighs as you press it.', do: [{ say: 'A thin gold ring comes up on your finger.' }, { item: 'Her ring' }, { remove: 'bread' }] },
    desk2: { title: 'Writing desk', text: 'Locked. Where the keyhole should be there is a row of little turning signs.', do: [{ puzzle: 'desk2' }] },
    chair: { title: 'Rocking chair', text: 'It would be easy to sit, and close your eyes.', buttons: [
      { label: 'Close your eyes', do: [{ remove: 'chair' }, { flip: ['Attic', 'ParkPond'] }] } ] },
    toys: { title: 'Toy box', text: 'Under the lid, a tin soldier and worse.', test: { skill: 'Observation' },
      pass: [{ say: 'Something heavy and useful.' }, { card: 'lead_pipe' }, { remove: 'toys' }],
      fail: [{ say: 'The jack in the box has a real face.' }, { harm: { horror: 1 } }, { remove: 'toys' }] },
    soil: { title: 'Turned earth', text: 'Fingers first.', test: { skill: 'Strength' },
      pass: [{ say: 'A biscuit tin of old letters, all signed Tom. The last one is black edged.' }, { flag: 'lost' }, { clue: 1 }, { remove: 'soil' }],
      fail: [{ say: 'Something in the earth takes your hand.' }, { harm: { damage: 1 } }] },
    spare: { title: 'The warm bed', text: 'Only for a moment.', buttons: [
      { label: 'Lie down', do: [{ remove: 'spare' }, { flip: ['Bedroom1', 'Alley1'] }] } ] },
    stand: { title: 'Music stand', text: 'A lullaby, with one bar missing.', test: { skill: 'Lore' },
      pass: [{ say: 'You hum the missing bar, and a winding key falls out of the air.' }, { item: 'Her winding key' }, { remove: 'stand' }],
      fail: [{ say: 'You hum it wrong. The room objects.' }, { harm: { horror: 1 } }] },
    marks: { title: 'Height marks', text: 'The last one has a date.', test: { skill: 'Observation' },
      pass: [{ say: 'The day she stopped growing up and started waiting.' }, { clue: 1 }, { say: 'Behind the loose board there, a weapon.' }, { card: 'enchanted_blade' }, { remove: 'marks' }],
      fail: [{ say: 'The marks climb as you watch.' }] },
    glass: { title: 'The slow mirror', text: 'Your reflection is still arriving, a piece at a time, in all the wrong places.', do: [{ puzzle: 'glass' }] },
    other: { title: 'The other sleeper', text: '"Out there I am old," she says, "and in here nobody has died."', buttons: [
      { label: 'Give her everything back', if: 'item:Her ring', do: [{ node: 'give' }] },
      { label: 'Let her stay', do: [{ end: 'stay' }] },
      { label: 'Not yet', do: [] } ] },
    give: { title: 'Everything back', text: 'She looks at what you hold.', buttons: [
      { label: 'The ring and the key', if: 'item:Her winding key', do: [{ node: 'give2' }] },
      { label: 'Something is missing', if: '!item:Her winding key', do: [{ say: '"There was a little key too, that wound the music. I cannot go back without it."' }] } ] },
    give2: { title: 'Ring and key', text: 'She holds them in her lap.', buttons: [
      { label: 'Read her what she wrote', if: 'item:The unsent letter', do: [{ end: 'wake' }] },
      { label: 'Something is still missing', if: '!item:The unsent letter', do: [{ say: '"There was something I meant to say, and I wrote it down. It is behind a glass."' }] } ] }
  },

  people: {
    daughter: { name: 'Miss Ashcombe', role: 'Her daughter', portrait: 'daughter', greet: '"Please do not sleep here. That is how the housemaid went."',
      topics: [
        { id: 'how', ask: 'How did it begin?', reply: '"She found an old letter and could not finish reading it."' },
        { id: 'rooms', ask: 'What has changed in the house?', reply: '"The nursery and the spare room. If you close your eyes in them, they are not the same rooms."' },
        { id: 'tom', ask: 'Who was Tom?', if: 'tom', reply: 'She is quiet. "Not my father."', do: [{ clue: 1 }] }
      ] },
    cook: { name: 'Mrs. Pratt', role: 'The cook', portrait: 'pratt', greet: '"I knead it and it rises and I knead it."',
      topics: [
        { id: 'saw', ask: 'What have you seen?', test: { skill: 'Influence' },
          pass: { reply: '"The mistress, walking, at twenty years old. She went to the chapel. We have no chapel."', do: [{ clue: 1 }] },
          fail: { reply: 'She punches the dough.' } },
        { id: 'tea', ask: 'Sit down. Rest.', reply: '"Bless you." She makes you something strong first.', do: [{ heal: 1 }] }
      ] }
  },

  clock: [
    { at: 4, title: 'The first chime', text: 'A clock strikes, and the house rolls a little in its sleep.', check: { who: 'all', skill: 'Agility', damage: 1 } },
    { at: 8, title: 'Something at the corners', text: 'Where two walls meet, something long and winged begins to unfold.', effects: [{ spawn: { type: 'HuntingHorror', name: 'The Late Hour', tile: 'Lobby' } }] },
    { at: 11, title: 'Heavy eyelids', text: 'It is so very warm, and there are so many soft places to sit.', check: { who: 'all', skill: 'Will', actions: 1, horror: 1 } },
    { at: -1, title: 'The last clock', text: 'Every clock strikes at once and keeps on striking. Do not leave anything undone.' }
  ],

  events: [
    { id: 'nod', title: 'You nod off', text: 'Only for a second. In that second somebody tucks a blanket round your knees.', check: { who: 'one', pick: 'Who closed their eyes?', skill: 'Will', horror: 2 } },
    { id: 'tilt', title: 'The floor tips', text: 'The whole floor rolls like a sleeper turning over, and the furniture slides with it.', check: { who: 'some', pick: 'Who is near furniture?', skill: 'Agility', damage: 1 } },
    { id: 'maid', title: 'The housemaid', text: 'She comes walking with her eyes shut, humming, and carrying a carving knife.', effects: [{ spawn: { type: 'Cultist', name: 'The Housemaid', tile: 'Lobby' } }] },
    { id: 'dream', title: 'Her dream', text: 'For a moment you are nineteen, barefoot, and waiting for somebody at a window.', check: { who: 'one', pick: 'Who remembers?', skill: 'Lore', horror: 1, gain: 1 } },
    { id: 'song', title: 'A lullaby', text: 'From under the floor, a woman is singing. Your eyelids want very much to oblige her.', check: { who: 'all', skill: 'Will', horror: 1 } },
    { id: 'lull', title: 'Stillness', text: 'The house holds its breath. Somewhere upstairs, a sleeper sighs.' }
  ],

  monsterText: {
    Cultist: { move: 'walks 1 space toward the nearest investigator with its eyes shut.', attacks: [{ text: 'A kitchen knife, held as if to carve.', damage: 2, horror: 0, skill: 'Agility' }, { text: 'Arms round your neck, still fast asleep.', damage: 1, horror: 1, skill: 'Strength' }], horror: [{ text: 'It is snoring gently as it comes.', amount: 1, skill: 'Will' }], evade: 'It does not wake as you go by.' }
  },

  // Secret goals for investigators who go Insane, written for this story.
  madness: [
    {"id":"stay","title":"Do not wake her","text":"Whatever she is dreaming, it is kind. Who would drag her back to being old? You win only if Mrs. Ashcombe is left to sleep.","check":["end:stay"]},
    {"id":"ring","title":"With this ring","text":"The ring was always meant for you. You win only if you hold her ring when the story ends.","check":["holds:Her ring"],"can":["told","!item:Her ring"],"solo":false},
    {"id":"letter","title":"Return to sender","text":"Nobody else is fit to read it. You win only if you hold the unsent letter when the story ends.","check":["holds:The unsent letter"],"can":["told","!item:The unsent letter"],"solo":false},
    {"id":"bed","title":"Just five minutes","text":"The spare bed was turned down for you. You win only if you are the one who lies in it, and she wakes.","check":["did:spare","end:wake|whole"],"can":["revealed:Bedroom1","left:spare"]},
    {"id":"kept","title":"Guests","text":"You have never been anywhere so soft and warm. Why would anyone leave? You win only if the last clock strikes with all of you still in the house.","check":["end:kept"]},
    {"id":"daughter","title":"The daughter","text":"Miss Ashcombe should hear it from you and nobody else. You win only if you speak with her, and her mother wakes.","check":["did:daughter","end:wake|whole"]},
    {"id": "bedside", "title": "At her side", "text": "If she stirs, yours must be the first face. You win only if your figure is beside the sleeper's bed when the story ends.", "ask": "Is {name}'s figure in her bedroom (Bedroom 2)?"}
  ],
  variants: [{"from": "wake", "if": ["lost"], "to": "whole"}],
  endings: {
    whole: {"win": true, "title": "The whole story", "text": "She opens her eyes and asks for tea, and then she asks you to stay, because you already know his name.\n\nShe tells her daughter all of it, the summer, the letters, the black edged one. When she has finished, she cries, and then she laughs. Every clock in the house agrees on the hour."},
    wake: {"win": true, "title": "Morning", "text": "Mrs. Ashcombe opens her eyes, blinks at the daylight, and asks for tea.\n\nThen she asks her daughter to sit, because there is somebody she would like to tell her about. You see yourselves out. The front door opens at the first touch."},
    stay: {"win": true, "title": "Let her sleep", "text": "You close the chapel door softly, so as not to disturb her. She will not wake, and she is smiling.\n\nThe front door opens for you at once. Miss Ashcombe reads your faces on the step, and nods, and goes back upstairs to sit beside the bed."},
    kept: {"win": false, "title": "Guests", "text": "The last clock stops. Down every corridor, lamps are lit, and beds are being turned down, one for each of you.\n\nIt would be rude not to stay. You tell yourself you will only close your eyes for a moment, and the house tells you that of course you will."},
    fallen: {"win": false, "title": "Sound asleep", "text": "The house settles, warm and comfortable, with all of you in it.\n\nMiss Ashcombe finds you in the morning, in chairs and on the stairs, breathing slowly. She draws the curtains, and goes to send for another doctor."}
  }
});
