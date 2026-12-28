// SPOILERS. Original scenario. Format is documented in README.md.
(globalThis.SCENARIOS = globalThis.SCENARIOS || []).push({
  id: 'night-mail',
  title: 'The Night Mail',
  teaser: 'Your train has stopped calling at stations. The line it is running on was torn up years ago.',
  length: '90 minutes',
  difficulty: 'Intermediate',
  sets: ['base', 'hj'],
  sound: 'rail',
  agendas: true,
  rounds: { standard: 14, relaxed: 17 },
  intros: {
    gane: "The only other passenger left in your carriage.",
    racks: "Luggage nobody has claimed.",
    go_PassengerCar1_Carboose: "Back toward the end of the train.",
    go_PassengerCar1_DiningCar2: "Forward, toward the front of the train.",
    log: "The guard sleeps here. He may keep notes.",
    tail: "The lamp that marks the end of the train.",
    urn: "Something hot, if your nerves need it.",
    menu: "A place has been set aside for someone.",
    go_DiningCar2_LoungeCar: "On to the next carriage forward.",
    sayle: "The train's guard, in his braided cap.",
    bar: "A locked drinks cabinet with number wheels.",
    go_LoungeCar_FreightCar1: "The mail van, locked. It is Post Office property.",
    wire: "A telegraph key, tapping by itself.",
    quill: "The mail sorter, buried in letters.",
    sacks: "Mail sacks and crates, stacked to the roof.",
    go_FreightCar1_Engine: "Over the coal to the engine.",
    wheel: "The brake. Stopping a train takes many hands.",
    cab: "Where the driver kept his things."
  },
  arrivals: {
    "Sleepless Diner": "A diner lays down a fork, dabs their mouth, and gets to their feet with red eyes.",
    "Ticketless Man": "A man with no ticket and no luggage blocks the corridor, swaying with the train.",
    "Stoker": "A stoker climbs up black to the elbows, water running out of the coal dust.",
    "Second Stoker": "The second stoker follows, dragging the shovel along the boards.",
    "The Inspector": "\"Tickets,\" says a voice, pleasantly, and the lamps turn the wrong colour.",
    "The Collector": "The carriage lurches. When it steadies, there is one passenger more, and it is mostly arms.",
    "The Night Sorter": "Letters drift off the floor. A man in sleeve garters is sorting them, and you can see the wall through him."
  },
  figures: { Cultist: 3, DeepOneHybrid: 2, Ghost: 1, Warlock: 1, DimensionalShambler: 1 },
  tokens: ['Search', 'Interact', 'Explore', 'Person', 'Clue'],
  tableNote: 'Leave room: the train runs about 42 inches in a straight line.',

  // Rear to front. The last three never come loose.
  train: ['Carboose', 'PassengerCar1', 'DiningCar2', 'LoungeCar', 'FreightCar1', 'Engine'],
  keep: ['LoungeCar', 'FreightCar1', 'Engine'],
  drop: { title: 'The car goes', text: 'The floor behind you drops away into the dark. Anyone who was in a lost car has one chance to leap. Move their figure into the nearest car still on the table.', who: 'some', pick: 'Who was in a lost car?', skill: 'Agility', damage: 2 },

  tiles: {
    Carboose:      { x: 0, y: 0,  r: 90, floor: 'darkwood', decor: [['lamp', .2, .2], ['bunk', .55, .6]] },
    PassengerCar1: { x: 0, y: 7,  r: 90, floor: 'carpet', decor: [['seats', .5, .3], ['seats', .5, .7]] },
    DiningCar2:    { x: 0, y: 14, r: 90, floor: 'wood', decor: [['table', .5, .28], ['table', .5, .7], ['lamp', .8, .5]] },
    LoungeCar:     { x: 0, y: 21, r: 90, floor: 'carpet', decor: [['sofa', .5, .25], ['teatable', .5, .68]] },
    FreightCar1:   { x: 0, y: 28, r: 90, sound: 'wireless', floor: 'wood', decor: [['sacks', .45, .3], ['desk', .55, .7]] },
    Engine:        { x: 0, y: 35, r: 90, sound: 'fire', floor: 'metal', decor: [['boiler', .5, .3], ['coal', .5, .72]] }
  },

  loadout: ['18_derringer', 'crowbar', 'kerosene_lantern', 'bandages', 'lucky_cigarette_case'],
  spell: 'shriveling',
  itemCards: {'Van key': 'old_keys'},
  intro: [
    {"title": "The 11:40 from Vellmouth", "text": "It is the last train out of Vellmouth, and the only one that carries the post. Rain streaks the glass. Your compartment is warm, the lamp is low, and somewhere up front the mail van rocks along behind the engine.\n\nYou fall asleep to the sound of the wheels, certain you will wake in the city."},
    {"title": "A branch line", "text": "You wake because the rhythm has changed. The signs sliding past name villages that are on no map sold this century. Then the lamps of the last village drift by, far below the surface of black water.\n\nSomebody aboard this train has posted something that wants delivering. Get to the front, and stop it."}
  ],
  start: { tile: 'PassengerCar1', objective: 'Find the guard, then get to the front of the train.' },

  stations: {
    brakes: { name: 'Brakes', title: 'Haul on the brake wheel', verb: 'fought the brake wheel', skill: 'Strength', need: { base: 3, perHero: 3 } },
    signal: { name: 'Signal', title: 'Wire the signal box', verb: 'worked the telegraph', skill: 'Lore', need: { base: 2, perHero: 2 } }
  },
  win: 'stopped',
  lose: 'terminus',

  reveals: {
    PassengerCar1: {
      text: 'Your carriage. Six seats, one other passenger still in hers, knitting by a lamp that sways the wrong way on the bends.',
      things: [['gane', 'person', 'Old passenger', 'gane'], ['racks', 'search', 'Luggage racks']]
    },
    Carboose: {
      text: 'The last car. The back door bangs open on rails that end a few yards behind, and keep ending as you watch.',
      things: [['log', 'search', 'Guard\'s bunk'], ['tail', 'search', 'Tail lamp']]
    },
    DiningCar2: {
      text: 'The dining car. Every table is laid, every chair is pushed back, and the soup is still warm.',
      things: [['urn', 'search', 'Tea urn'], ['menu', 'search', 'Head table']],
      spawn: [{ type: 'Cultist', name: 'Sleepless Diner' }]
    },
    LoungeCar: {
      text: 'The lounge. A guard in a braided cap sits very upright with a ticket punch, punching the same ticket again and again.',
      things: [['sayle', 'person', 'The guard', 'sayle'], ['bar', 'search', 'Drinks cabinet']],
      objective: 'Open the mail van and reach the engine.',
      moment: 'window'
    },
    FreightCar1: {
      text: 'The mail van. Sacks to the roof, a sorting desk, and a telegraph key tapping by itself. A sorter looks up from a pile of letters that are all addressed in the same hand.',
      things: [['wire', 'interact', 'Telegraph key', { station: 'signal' }], ['quill', 'person', 'The sorter', 'quill'], ['sacks', 'search', 'The sacks']],
      spawn: [{ type: 'Warlock', name: 'The Inspector', extraPerHero: 1 }]
    },
    Engine: {
      text: 'The footplate. No driver. The firebox roars green at the edges, and two stokers feed it with their bare hands.',
      things: [['wheel', 'interact', 'Brake wheel', { station: 'brakes' }], ['cab', 'search', 'Driver\'s locker']],
      spawn: [{ type: 'DeepOneHybrid', name: 'Stoker' }, { type: 'DeepOneHybrid', name: 'Second Stoker', minPlayers: 4 }],
      objective: 'Stop the train: work the brakes and switch the points.',
      moment: 'firebox'
    }
  },

  exits: [
    ['PassengerCar1', 'Carboose', 'Rear door', 'The back of the train is that way, for now.'],
    ['PassengerCar1', 'DiningCar2', 'Forward door', 'You cross the gangway with the sleepers flashing by under your feet.'],
    ['DiningCar2', 'LoungeCar', 'Next gangway', 'The buffers clash. You time your step.'],
    ['LoungeCar', 'FreightCar1', 'Mail van door', 'The key turns. Paper dust and cold air.', { need: 'item:Van key', locked: 'Locked, with a brass plate: Post Office property. The guard will have the key.' }],
    ['FreightCar1', 'Engine', 'Over the tender', 'You climb across the coal with your head down.']
  ],

  puzzles: {
    bar: { type: 'numbers', title: 'The cabinet lock', text: 'Find the combination.',
      solved: [{ say: 'A stiff one steadies you. ~ The investigator who opened it may discard 1 facedown Horror card, and take 1 off their total in the Bag.' }, { remove: 'bar' }] },
    menu: { type: 'gas', title: 'The car lamps', text: 'Feed every lamp in the dining car, then read what you found.',
      solved: [{ say: 'A railway map with one line inked over an old scar. There is a set of points before the viaduct.' }, { flag: 'points' }, { clue: 1 }, { remove: 'menu' }] },
    sacks: { type: 'crates', title: 'The mail car', text: 'Shift the load until the old sack, marked in gold, reaches the door.', how: 'Slide the load, only along its length, until the gold sack reaches the door. Tap a piece, then a lit square.',
      solved: [{ say: 'Hundreds of letters to the drowned, waiting years. You find the signal box code on the back of one.' }, { pot: { signal: 2 } }, { remove: 'sacks' }] }
  },

  nodes: {
    racks:  { title: 'Luggage racks', text: 'Other people\'s bags, packed for somewhere else.', do: [{ card: 'sturdy_luggage' }, { remove: 'racks' }] },
    log:    { title: 'Guard\'s bunk', text: 'A notebook under the pillow.', test: { skill: 'Observation' },
      pass: [{ say: 'The last entry: "Parcel for Innsby, to be delivered by hand. Told him the town is drowned. He said then we shall go there."' }, { flag: 'parcel' }, { clue: 1 }, { remove: 'log' }],
      fail: [{ say: 'The writing crawls. Look again if you dare to wait.' }] },
    tail:   { title: 'Tail lamp', text: 'Red glass and a full reservoir.', do: [{ card: 'bullseye_lantern' }, { remove: 'tail' }] },
    urn:    { title: 'Tea urn', text: 'Hot, sweet, and nobody else is going to drink it.', do: [{ heal: 1 }, { remove: 'urn' }] },
    menu:   { title: 'Head table', text: 'A place card, and under it a folded note. The car is too dark to read it.', do: [{ puzzle: 'menu' }] },
    bar:    { title: 'Drinks cabinet', text: 'Good brandy, behind a little lock with number wheels.', do: [{ puzzle: 'bar' }] },
    sacks:  { title: 'The sacks', text: 'Mail sacks and crates, wedged to the roof. One sack at the back is far older than the rest.', do: [{ puzzle: 'sacks' }] },
    cab:    { title: 'Driver\'s locker', text: 'His coat is still warm.', do: [{ say: 'A heavy spanner, and something to brace it with.' }, { card: 'wrench' }, { pot: { brakes: 1 } }, { remove: 'cab' }] }
  },

  people: {
    gane: { name: 'Mrs. Gane', role: 'Passenger', portrait: 'gane', greet: '"Sit down, dear, you have gone pale. We are only late."',
      topics: [
        { id: 'late', ask: 'Late for what?', reply: '"Someone is waiting at the end of the line. They have been very patient."' },
        { id: 'saw', ask: 'Did you see anyone go forward?', test: { skill: 'Influence' },
          pass: { reply: '"A gentleman with a parcel under his arm, wet through, on a dry night. He asked the guard which car held the post."', do: [{ clue: 1 }, { flag: 'parcel' }] },
          fail: { reply: 'She counts her stitches, and will not be interrupted.' } },
        { id: 'come', ask: 'Come forward with us.', reply: '"At my age? No. Take these." She gives you something from her bag.', do: [{ card: 'holy_cross' }] }
      ] },
    sayle: { name: 'Guard Sayle', role: 'Guard of the Night Mail', portrait: 'sayle', greet: '"Tickets."',
      topics: [
        { id: 'ticket', ask: 'Show him your ticket.', reply: 'He punches it, reads it, and goes white. "This says Innsby. Who sold you this?"' },
        { id: 'key', ask: 'We need the key to the mail van.', reply: '"If you mean to stop her, have it, and the blessing of the company." He does not get up.', do: [{ item: 'Van key' }] },
        { id: 'stop', ask: 'How do we stop the train?', reply: '"Brakes on the engine to slow her. The telegraph in the van to have the points thrown before the viaduct. One without the other is no good."' },
        { id: 'why', ask: 'Why are you still sitting there?', test: { skill: 'Will' },
          pass: { reply: 'He looks down at the chair, and at what is holding him to it. "Do not look, sir. Just go."', do: [{ clue: 1 }] },
          fail: { reply: 'He punches the ticket again.', do: [{ harm: { horror: 1 } }] } }
      ] },
    quill: { name: 'Miss Quill', role: 'Mail sorter', portrait: 'quill', greet: '"I sort what comes. I never used to read them."',
      topics: [
        { id: 'parcel', if: 'parcel', ask: 'Where is the parcel for Innsby?', reply: '"The Inspector has it on his person. It does not matter now. It is the delivering that counts."' },
        { id: 'help', ask: 'Help us with the telegraph.', test: { skill: 'Influence' },
          pass: { reply: 'She flexes her fingers. "My Morse is better than yours."', do: [{ pot: { signal: 2 } }] },
          fail: { reply: '"And if he hears me?" She goes back to the letters.' } }
      ] }
  },

  moments: {
    window: { title: 'Your reflection', text: 'In the black window your reflection has its hand on the emergency cord.',
      human: [ { label: 'Look away', text: 'You keep your eyes on the floor boards, and see a dropped punch card. ~ You gain 1 Clue.', effects: [{ clueSelf: 1 }] },
               { label: 'Pull the cord with it', text: 'Somewhere underneath, a brake block bites.', effects: [{ pot: { brakes: 2 } }] } ],
      hybrid: [ { label: 'Nod to it', text: 'It smiles, and unhooks something underneath.', effects: [{ pot: { brakes: -2 } }] },
                { label: 'Look away', text: 'You keep your eyes on the floor boards, and see a dropped punch card. ~ You gain 1 Clue.', effects: [{ clueSelf: 1 }] } ] },
    firebox: { title: 'The firebox', text: 'The regulator is within reach, and everyone else is busy.',
      human: [ { label: 'Ease it back', text: 'The beat of the wheels drops a fraction.', effects: [{ pot: { brakes: 2 } }] },
               { label: 'Study the green flame', text: 'It burns salt. ~ You gain 1 Clue.', effects: [{ clueSelf: 1 }] } ],
      hybrid: [ { label: 'Open it wider', text: 'The engine sings.', effects: [{ pot: { brakes: -2 } }] },
                { label: 'Study the green flame', text: 'It burns like home. ~ You gain 1 Clue.', effects: [{ clueSelf: 1 }] } ] }
  },

  goals: {
    human: [
      { id: 'careful', text: 'Stop the train. Also: at least once, choose the careful way while you work to stop her.' },
      { id: 'clues', text: 'Stop the train. Also: finish holding 2 or more Clues.' },
      { id: 'unbroken', text: 'Stop the train. Also: finish without becoming Wounded or Insane.' },
      { id: 'worker', text: 'Stop the train. Also: work to stop her at least three times.' }
    ],
    hybrid: [
      { id: 'sink', text: 'The Night Mail must reach the end of its line. Foul the work when you dare.' },
      { id: 'sinkFree', text: 'The Night Mail must reach the end of its line, and you must never be locked up.' }
    ]
  },

  clock: [
    { at: 3, title: 'A coupling groans', text: 'Behind you iron strains against iron, and something in the dark takes up the slack.', effects: [{ dropRear: true }] },
    { at: 5, title: 'The water meadows', text: 'The train runs out across a flood with no embankment under it. The windows fog from outside.', check: { who: 'all', skill: 'Will', horror: 1 } },
    { at: 7, title: 'Another coupling', text: 'A bang like a slammed vault. The line is collecting what it is owed, one car at a time.', effects: [{ dropRear: true }] },
    { at: 9, title: 'Something boards', text: 'The roof dents, one step at a time, working toward the front.', effects: [{ spawn: { type: 'DimensionalShambler', name: 'The Collector', tile: 'rear' } }] },
    { at: 11, title: 'The last coupling', text: 'A long shriek of metal, and then the sound of something being left behind.', effects: [{ dropRear: true }] },
    { at: -1, title: 'A whistle ahead', text: 'Far up the line, something answers your own. It is much closer than anything should be.' }
  ],

  events: [
    { id: 'jolt', title: 'A violent jolt', text: 'The whole train leaps on a broken rail, and every loose thing leaps with it.', check: { who: 'all', skill: 'Agility', damage: 1 } },
    { id: 'tunnel', title: 'A tunnel', text: 'Black, and the roar of walls close by. In it, someone breathes against your ear.', check: { who: 'one', pick: 'Who felt it?', skill: 'Will', horror: 1 } },
    { id: 'tickets', title: 'Tickets please', text: 'A passenger who was not there a moment ago would like to see your papers.', effects: [{ spawn: { type: 'Cultist', name: 'Ticketless Man', tile: 'rear' } }] },
    { id: 'post', title: 'A letter for you', text: 'It drops from the rack into a lap, addressed in handwriting you have not seen since childhood.', check: { who: 'one', pick: 'Whose lap?', skill: 'Observation', horror: 1, gain: 1 } },
    { id: 'sorter', title: 'A grey woman', text: 'A woman in an old Post Office apron walks in through the wall, frowning at an envelope.', if: 'revealed:LoungeCar', effects: [{ spawn: { type: 'Ghost', name: 'The Night Sorter', tile: 'LoungeCar' } }] },
    { id: 'whisper', title: 'A whisper', text: 'One of your companions murmurs the name of a station. Later they will swear they did not.', check: { who: 'one', pick: 'Who was listening?', skill: 'Observation', horror: 1, gain: 1 } },
    { id: 'lull', title: 'Smooth running', text: 'For a full minute the wheels sound perfectly ordinary. It is a lovely minute.' }
  ],

  // Secret goals for investigators who go Insane, written for this story.
  madness: [
    {"id": "terminus", "title": "Somebody is waiting", "text": "You remember now who you posted it to, and why. They are at the bottom, with the lamps lit. You win only if this train is never brought safely to a halt.", "check": ["end:terminus|halted"]},
    {"id":"sacks","title":"Dead letters","text":"One of those letters is in your own handwriting. You did not write it yet. You win only if you go through the mail sacks yourself, and the train is stopped.","check":["did:sacks","end:stopped|returned"],"can":["revealed:FreightCar1","left:sacks"]},
    {"id": "key", "title": "Post Office property", "text": "A van key is a sacred trust, and you are the only one aboard fit to hold it. You win only if the Van key is yours when the night ends.", "check": ["holds:Van key"], "can": ["!item:Van key"], "solo": false},
    {"id":"gane","title":"Knit one","text":"The old woman in your carriage has been making something in your size. You win only if you speak with Mrs. Gane again, and the parcel is returned or the train runs to the end of the line.","check":["did:gane","end:returned|terminus"],"can":["parcel","left:gane"]},
    {"id":"footplate","title":"The driver","text":"Someone ought to be at the very front, driving this train, and it is going to be you. You win only if your figure is standing in the Engine when the night ends.","ask":"Is {name}'s figure in the Engine?"},
    {"id": "clues", "title": "Timetable", "text": "If you can only learn the whole timetable, it will all make sense. You win only if you finish holding 3 or more Clues.", "check": ["clues>=3"]}
  ],
  variants: [{"from": "stopped", "if": ["parcel"], "to": "returned"}, {"from": "terminus", "if": ["done:brakes"], "to": "halted"}],
  endings: {
    stopped: {"win": true, "title": "A siding at dawn", "text": "The points clank over, the brakes scream, and the Night Mail runs up a grassed siding and dies with a long sigh.\n\nWhen the steam clears there is birdsong, and no water anywhere. The rails behind you are brown with rust. They have not carried a train in thirty years."},
    returned: {"win": true, "title": "Return to sender", "text": "The engine shudders to rest on the old siding as the sky turns grey. Before you climb down, you find the parcel, addressed by hand to a town that lies under the sea.\n\nYou write two words across it, and leave it on the last sleeper. Far off, something sighs. It does not follow you home."},
    halted: {"win": false, "title": "Stranded on the span", "text": "The brakes hold. With a shriek of iron the train stops, halfway along a viaduct in the middle of the sea.\n\nThe line ahead was never switched, and the line behind you is already gone. The lamps below are very patient. Sooner or later, one of you will want to climb down."},
    terminus: {"win": false, "title": "Delivered", "text": "The Night Mail runs out along a viaduct that ends in open sea, and it does not slow.\n\nFor a moment the carriages hang in the air, all their windows lit. Then comes the cold, and at the bottom a platform, where someone has been waiting a very long time for the post."},
    fallen: {"win": false, "title": "Nobody left to ride", "text": "One by one you stop fighting it. The seats are soft, and the wheels say sleep, sleep, sleep.\n\nThe train goes on quite comfortably without you awake. By morning your compartment is empty, the lamp still burning, and your ticket punched."}
  }
});
