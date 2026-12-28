// SPOILERS. Original scenario. Format is documented in README.md.
(globalThis.SCENARIOS = globalThis.SCENARIOS || []).push({
  id: 'green-mouth',
  title: 'The Green Mouth',
  teaser: 'Dr. Blaine took eleven people up the Ysa river. The porters came back. They will take you as far as the last camp.',
  length: '2 hours',
  difficulty: 'Hard',
  sets: ['base', 'pots'],
  sound: 'jungle',
  rounds: { standard: 16, relaxed: 20 },
  intros: {
    teo: "Your head porter. He will not go further, but he will talk.",
    tent: "What is left of the camp. There may be supplies.",
    go_Clearing2_Antechamber: "The only path in under the trees.",
    carving: "A picture story in stone, out of order.",
    go_Antechamber_PoolChamber: "A low opening leading deeper.",
    pool: "Still water with something lying in it.",
    go_PoolChamber_StorageChamber: "A dry corridor off the pool room.",
    go_PoolChamber_BurialChamber: "Steps to somewhere that smells of the dead.",
    boxes: "The expedition's own stores.",
    jars: "Old sealed jars. Food, or something else.",
    go_StorageChamber_ThroneChamber: "A grand passage, built to impress.",
    body: "One of the expedition, by the look of him.",
    niche: "A weapon, guarded by little flames.",
    seat: "A great stone chair hiding something in its side.",
    go_ThroneChamber_SunlitChamber: "A way toward daylight.",
    go_ThroneChamber_CrackedChamber: "A broken passage sloping down.",
    crack: "Something caught in a split in the floor.",
    go_CrackedChamber_AltarChamber: "A heavy jade door, shut fast.",
    blaine: "The woman you came to find.",
    mouth: "What all of this was built around."
  },
  arrivals: {
    "The Greeter": "Something lifts its head from the water and bows, politely, from the neck down.",
    "Dropper": "Leaves whisper overhead. Then there is weight on the floor where there was none.",
    "Doorward": "What you took for a carved pillar opens its eyes and steps off its plinth.",
    "Ragged Surveyor": "A man in the remains of a field jacket, still carrying his instruments, smiling at nothing.",
    "Her Favourite": "A dry rustle, a flash of green feathers, and something very long is between you and the door.",
    "The Old One": "Feathers the colour of new leaves, coil after coil, and it has not finished arriving."
  },
  figures: { SerpentPerson: 2, FeatheredSerpent: 1, TempleGuardian: 1, Cultist: 2 },
  tokens: ['Search', 'Interact', 'Explore', 'Person', 'Clue'],

  supplies: {
    base: 4, perHero: 1, drain: 1,
    starve: { title: 'Nothing left', text: 'The last tin went yesterday, or the day before.', who: 'all', skill: 'Strength', damage: 1 }
  },
  camp: { every: 3, id: 'camp' },

  tiles: {
    Clearing2:      { x: 0, y: 0, r: 0, floor: 'grass', decor: [['trees', .2, .2], ['crate', .5, .6], ['trees', .85, .8]] },
    Antechamber:    { x: 0, y: -7, r: 0, floor: 'stone', decor: [['puddle', .5, .5], ['trees', .15, .4]] },
    PoolChamber:    { x: 0, y: -17.5, r: 90, floor: 'water', decor: [['idol', .5, .5]] },
    StorageChamber: { x: -3.5, y: -17.5, r: 90, floor: 'stone', decor: [['crate', .5, .3], ['barrel', .5, .7]] },
    BurialChamber:  { x: 7, y: -17.5, r: 90, floor: 'stone', decor: [['cot', .5, .5]] },
    ThroneChamber:  { x: -3.5, y: -10.5, r: 270, floor: 'stone', decor: [['idol', .5, .3], ['lamp', .2, .7], ['lamp', .8, .7]] },
    CrackedChamber: { x: -7, y: -3.5, r: 0, floor: 'stone', decor: [['puddle', .3, .7], ['chain', .7, .4]] },
    AltarChamber:   { x: -7, y: 0, r: 0, floor: 'stone', decor: [['idol', .5, .5], ['lamp', .15, .5]] },
    SunlitChamber:  { x: -7, y: -3.5, r: 270, floor: 'grass', decor: [['desk', .5, .5], ['lamp', .2, .2]] }
  },

  loadout: ['machete', '38_revolver', 'survival_pack', 'antivenom', 'pith_helmet'],
  spell: 'call_the_storm',
  itemCards: {'Jade key': 'silver_key', 'The green stone': 'grotesque_stone', 'Broken keystone': 'cult_sigil'},
  intro: [
    {"title": "The last camp", "text": "Three weeks up the river, the porters set the loads down on the bank and will not carry them one step further. They do not argue. They simply sit.\n\nTeo, who speaks for them, says they will wait five days, or six if the fishing is good. He does not say what happens after that."},
    {"title": "The green wall", "text": "Ahead of you the forest closes like a door. Somewhere inside it, Dr. Blaine walked in with a full expedition, and has sent out nothing since.\n\nYour food will not last long, and the air smells of warm earth, as though something underneath it is breathing."}
  ],
  start: { tile: 'Clearing2', objective: 'Pick up Dr. Blaine\'s trail.' },
  win: 'home',
  lose: 'swallowed',

  reveals: {
    Clearing2: { text: 'The last camp. Cold ashes, a torn tent, and a path that goes in under the trees like a throat.', things: [['teo', 'person', 'Teo', 'teo'], ['tent', 'search', 'Torn tent']] },
    Antechamber: { text: 'Dressed stone under the moss. Somebody built here, and built low.', things: [['carving', 'search', 'Carved lintel']] },
    PoolChamber: { text: 'A round room around black water. Coins, buttons and a pair of spectacles lie on the steps.', things: [['pool', 'interact', 'The black water']], spawn: [{ type: 'SerpentPerson', name: 'The Greeter' }] },
    StorageChamber: { text: 'Jars to the ceiling, and among them the expedition\'s own boxes, stacked with great care.', things: [['boxes', 'search', 'Expedition boxes'], ['jars', 'search', 'Sealed jars']] },
    BurialChamber: { text: 'Shelves of the dead, and one of them recent. He still has his boots on.', things: [['body', 'search', 'The surveyor'], ['niche', 'search', 'Offering niche']] },
    ThroneChamber: { text: 'A stone seat too long for a man. Someone has been sitting in it. The dust says so.', things: [['seat', 'interact', 'The long seat']], spawn: [{ type: 'TempleGuardian', name: 'Doorward', extraPerHero: 0 }] },
    CrackedChamber: { text: 'The floor is split and warm air breathes up through it, in and out.', things: [['crack', 'search', 'The split floor']], spawn: [{ type: 'Cultist', name: 'Ragged Surveyor' }] },
    SunlitChamber: { text: 'A shaft of real daylight falls on a folding desk, a woman writing, and a great many snakes, asleep.', things: [['blaine', 'person', 'Dr. Blaine', 'blaine']], objective: 'Decide what to do about the mouth.' },
    AltarChamber: { text: 'The Green Mouth. A ring of stone teeth round a hole with no bottom, and a slot the shape of a keystone beside it.', things: [['mouth', 'interact', 'The Mouth']] }
  },

  exits: [
    ['Clearing2', 'Antechamber', 'The trail', 'The light goes green, then brown.'],
    ['Antechamber', 'PoolChamber', 'Low doorway', 'You stoop. Everything here is made for something that slides.'],
    ['PoolChamber', 'StorageChamber', 'Dry passage', 'Your boots echo.'],
    ['PoolChamber', 'BurialChamber', 'Narrow stair', 'It smells of old spice.'],
    ['StorageChamber', 'ThroneChamber', 'Processional way', 'Carved coils run along both walls, leading you.'],
    ['ThroneChamber', 'SunlitChamber', 'Thread of light', 'You follow the daylight.'],
    ['ThroneChamber', 'CrackedChamber', 'Sunken way', 'The stones shift underfoot.'],
    ['CrackedChamber', 'AltarChamber', 'Jade door', 'The jade key sits in it like a tooth in a jaw.', { need: 'item:Jade key', locked: 'A green stone door with a small square socket. Somebody has the piece that fits it.' }]
  ],

  puzzles: {
    seat: { type: 'sigils', title: 'The stone drum', text: 'Turn the signs until the hollow opens.',
      solved: [{ say: 'The jade key, on a braided cord.', if: '!item:Jade key' }, { item: 'Jade key' }, { say: 'A map of the temple, drawn on skin. You gain your bearings.' }, { clue: 1 }, { remove: 'seat' }] },
    carving: { type: 'seal', title: 'The carved lintel', text: 'Set the stones in order to read the carving.',
      solved: [{ say: 'The last figure in the line holds a square green stone, and the hole closes before them.' }, { flag: 'keystone' }, { clue: 1 }, { remove: 'carving' }] },
    niche: { type: 'candles', title: 'The ringed niche', text: 'Put out every flame before you reach in.',
      solved: [{ say: 'You take it without touching the trigger stone.' }, { card: 'timeworn_brand' }, { remove: 'niche' }] }
  },

  nodes: {
    tent: { title: 'Torn tent', text: 'Slashed from the inside.', do: [{ supplies: 2 }, { say: 'Under the canvas, tinned meat. ~ You gain 2 supplies.' }, { remove: 'tent' }] },
    carving: { title: 'Carved lintel', text: 'A lintel of carved stones that slide in their frame. Somebody has scrambled them.', do: [{ puzzle: 'carving' }] },
    pool: { title: 'The black water', text: 'Something square glints two feet down.', test: { skill: 'Will' },
      pass: [{ say: 'Your arm comes back with a small jade key, and with all its fingers.' }, { item: 'Jade key' }, { remove: 'pool' }],
      fail: [{ say: 'The water takes hold of your wrist.' }, { harm: { damage: 1, horror: 1 } }] },
    boxes: { title: 'Expedition boxes', text: 'Stencilled BLAINE, and unopened.', do: [{ supplies: 3 }, { say: 'Biscuit, quinine, rope, and her notes. ~ You gain 3 supplies.' }, { card: 'expedition_log' }, { remove: 'boxes' }] },
    jars: { title: 'Sealed jars', text: 'Wax and clay.', buttons: [
      { label: 'Break one open', do: [{ node: 'jar' }] } ] },
    jar: { title: 'What is inside', text: 'You crack the wax.', test: { skill: 'Observation' },
      pass: [{ say: 'Dried fruit, centuries old and somehow sweet. ~ You gain 2 supplies.' }, { supplies: 2 }, { remove: 'jars' }],
      fail: [{ say: 'Not food.' }, { harm: { horror: 1 } }, { remove: 'jars' }] },
    body: { title: 'The surveyor', text: 'His notebook is buttoned into his shirt.', do: [{ say: '"She sits with them now. She says they are only hungry. She has the green stone."' }, { flag: 'stone' }, { clue: 1 }, { remove: 'body' }] },
    niche: { title: 'Offering niche', text: 'A blade lies where it was left, ringed by small flames that have no business still burning.', do: [{ puzzle: 'niche' }] },
    seat: { title: 'The long seat', text: 'A hollow under one arm, closed by a stone drum carved with signs.', do: [{ puzzle: 'seat' }] },
    crack: { title: 'The split floor', text: 'Something green wedged in the gap.', test: { skill: 'Strength' },
      pass: [{ say: 'A square green stone, snapped in half. It was cut to fit something.' }, { item: 'Broken keystone' }, { remove: 'crack' }],
      fail: [{ say: 'The floor exhales in your face.' }, { harm: { horror: 1 } }] },
    mouth: { title: 'The Mouth', text: 'It is waiting to be fed or shut.', buttons: [
      { label: 'Set the green stone and leave', if: 'item:The green stone', do: [{ node: 'ending' }] },
      { label: 'Force in the broken half', if: 'item:Broken keystone', do: [{ node: 'force' }] },
      { label: 'Not yet', do: [] } ] },
    force: { title: 'The broken half', text: 'It will take all of you to hold it while it seats.', test: { skill: 'Strength', progress: 'seal', total: { base: 1, perHero: 1 } },
      pass: [{ flag: 'halfseal' }, { end: 'sealed' }], partial: [{ say: 'It grinds in an inch and sticks. Put your shoulder to it again.' }, { harm: { horror: 1 } }] },
    ending: { title: 'The green stone', text: 'The stone teeth close a little, expecting it.', buttons: [
      { label: 'Seal it, and take Blaine home', if: 'freed', do: [{ end: 'home' }] },
      { label: 'Seal it, and leave her', if: '!freed', do: [{ end: 'sealed' }] } ] }
  },

  people: {
    teo: { name: 'Teo', role: 'Head porter', portrait: 'teo', greet: '"Six days. I told her the same."',
      topics: [
        { id: 'why', ask: 'Why will your men not go on?', reply: '"Because the birds stop. When the birds stop, we stop."' },
        { id: 'trail', ask: 'What did she say before she went?', test: { skill: 'Influence' },
          pass: { reply: '"That the door is jade and wants a jade key. That she dreamed where it was: in water."', do: [{ clue: 1 }] },
          fail: { reply: 'He looks at the trees for a long while instead.' } },
        { id: 'food', ask: 'Spare us some food.', reply: '"Take the dried fish. You will need it more than us."', do: [{ supplies: 2 }] }
      ] },
    blaine: { name: 'Dr. Blaine', role: 'Expedition leader', portrait: 'blaine', greet: '"Speak softly. They have only just gone to sleep, and I have been so busy."',
      topics: [
        { id: 'holding', if: ['!stone', '!item:The green stone'], ask: 'What are you holding so carefully?', reply: '"The way to close it, or to keep it fed. A square green stone." It stays in her hand.', do: [{ flag: 'stone' }] },
        { id: 'stone', if: ['stone', '!item:The green stone'], ask: 'Give us the green stone.', test: { skill: 'Influence' },
          pass: { reply: 'She weighs it, and weeps, and gives it over.', do: [{ item: 'The green stone' }] },
          fail: { reply: '"And starve them? No."', do: [{ spawn: { type: 'FeatheredSerpent', name: 'Her Favourite', tile: 'SunlitChamber' } }] } },
        { id: 'home', ask: 'Come home with us.', test: { skill: 'Will' },
          pass: { reply: 'She looks at the daylight for a long time. "My sister will have kept my room."', do: [{ say: 'She presses a square green stone into your hand.', if: '!item:The green stone' }, { flag: 'freed' }, { item: 'The green stone' }] },
          fail: { reply: '"I am home."' } },
        { id: 'crew', ask: 'Where are the others?', reply: '"Fed," she says, and then hears herself.', do: [{ clue: 1 }, { harm: { horror: 1 } }] },
        { id: 'take', if: ['stone', '!item:The green stone'], ask: 'Take the stone from her.', reply: 'It takes two of you. The snakes wake.', do: [{ item: 'The green stone' }, { spawn: { type: 'FeatheredSerpent', name: 'Her Favourite', tile: 'SunlitChamber' } }] }
      ] }
  },

  choices: {
    camp: { title: 'Night comes down', text: 'It comes all at once here. You can stop and eat, or keep walking by lantern.', options: [
      { label: 'Make camp', note: 'Costs 2 supplies. Everyone rests.', if: 'supplies>1', do: [{ supplies: -2 }, { heal: 1 }] },
      { label: 'Push on', note: 'Free, but the dark gets at you', do: [], check: { who: 'all', skill: 'Will', horror: 1, text: 'Things pace you just outside the light.' } } ] }
  },

  clock: [
    { at: 4, title: 'The birds stop', text: 'All of them, together, in the middle of a note. The porters warned you about this.', check: { who: 'all', skill: 'Will', horror: 1 } },
    { at: 8, title: 'The river rises', text: 'Brown water creeps into the stores without a sound, and spoils what it touches.', effects: [{ supplies: -2 }] },
    { at: 12, title: 'Something long', text: 'A dry sound of scales on stone, a very great length of them, taking its time.', effects: [{ spawn: { type: 'FeatheredSerpent', name: 'The Old One', tile: 'ThroneChamber' } }] },
    { at: -1, title: 'The ground swallows', text: 'Everything leans one way, as if the ground were a plate being tipped. Whatever you came to do, it is very nearly too late to do it.' }
  ],

  events: [
    { id: 'fever', title: 'Fever', text: 'The sweat on your neck turns cold, and the trees begin to lean in and out.', check: { who: 'one', pick: 'Who is shivering?', skill: 'Strength', damage: 1 } },
    { id: 'rot', title: 'Damp gets in', text: 'A tin has swelled and burst. Whatever was inside is now very much alive.', effects: [{ supplies: -1 }] },
    { id: 'darts', if: 'revealed:Antechamber', title: 'A step that sinks', text: 'Underfoot, a stone gives by the width of a finger. Click.', check: { who: 'one', pick: 'Who stepped?', skill: 'Agility', damage: 2 } },
    { id: 'coils', if: 'revealed:Antechamber', title: 'Something overhead', text: 'A shower of leaves, a long hiss, and something drops between you.', effects: [{ spawn: { type: 'SerpentPerson', name: 'Dropper', tile: 'Antechamber' } }] },
    { id: 'mimic', title: 'A friendly voice', text: 'One of you calls cheerfully from up ahead, while standing right beside you.', check: { who: 'one', pick: 'Who goes to look?', skill: 'Observation', horror: 1, gain: 1 } },
    { id: 'lull', title: 'Rain', text: 'Warm rain comes down, loud on every leaf. For a while it is only rain.' }
  ],

  // Secret goals for investigators who go Insane, written for this story.
  madness: [
    {"id":"survey","title":"Finish the survey","text":"Nobody has ever written this place down properly, and you will. You win only if you finish holding 3 or more Clues.","check":["clues>=3"]},
    {"id":"leaveher","title":"She is where she belongs","text":"Dr. Blaine smiled at the snakes the way you smile at family. You win only if the Mouth is shut with the green stone and she is left behind.","check":["end:sealed"],"can":["revealed:SunlitChamber","stone"]},
    {"id":"feed","title":"They are only hungry","text":"Everything in a forest eats, and who are you to stop it? You win only if whatever lies under this one is fed and never shut away.","check":["end:swallowed"]},
    {"id": "larder", "title": "The last tin", "text": "You will not go hungry out here. Not you. You win only if 4 or more supplies are left when the story ends, and you are still standing.", "check": ["supplies>3"]},
    {"id":"stone","title":"Green is yours","text":"It is warm, like something that was waiting for your hand. You win only if you hold the green stone when the story ends.","check":["holds:The green stone"],"can":["stone","!item:The green stone"],"solo":false},
    {"id":"pool","title":"Under the water","text":"Something under the black water said your name, kindly. You win only if you put your own arm in the pool, and the Mouth is closed.","check":["did:pool","won"],"can":["revealed:PoolChamber","left:pool"]},
    {"id":"half","title":"Leave a door ajar","text":"It must sleep, but it must not die. You will want to come back. You win only if the Mouth is held by the broken half.","check":["end:cracked"],"can":["item:Broken keystone"]},
    {"id":"throne","title":"The long seat","text":"Your legs are tired and the seat was made for someone very like you. You win only if your figure is in the Throne Chamber when the story ends.","ask":"Is {name}'s figure in the Throne Chamber?","can":["revealed:ThroneChamber"]}
  ],
  variants: [{"from": "sealed", "if": ["halfseal"], "to": "cracked"}],
  endings: {
    home: {"win": true, "title": "Downriver", "text": "The stone seats with a sound you feel in your teeth, and the warm breathing stops.\n\nTeo has waited seven days. He counts you, counts again, finds one more than he expected, and pushes off without a word. Dr. Blaine does not look back once. You are glad of that."},
    sealed: {"win": true, "title": "The Mouth is shut", "text": "The stone takes, and the warm breathing stops. You walk out into the noise of birds, and you walk out without her.\n\nBehind you, in a shaft of daylight, a woman sits very still among sleeping snakes, writing. You did what you came to do. It does not feel like it."},
    cracked: {"win": true, "title": "Half a seal", "text": "The broken stone grinds home and holds. The breathing does not stop, but it grows faint, and slow, and far away.\n\nYou mark the place on no map. In a year, or ten, someone will need to come back with the other half. You all take care not to say who."},
    swallowed: {"win": false, "title": "Fed", "text": "The floor tips gently, the way a plate is tipped, and you slide, with everything you carried, toward the only way down.\n\nThe forest is very quiet afterwards. On the riverbank Teo looks up once, as if he heard his name, and then goes back to his fishing."},
    fallen: {"win": false, "title": "No one comes back", "text": "The green takes you one at a time, without hurry, and without any great cruelty.\n\nOn the sixth day the porters load the canoes. Teo leaves a tin of biscuit on the bank, just in case, and when he looks back it has already gone."}
  }
});
