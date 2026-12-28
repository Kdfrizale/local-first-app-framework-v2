// SPOILERS. Original scenario with secret allegiances. Format is documented in README.md.
(globalThis.SCENARIOS = globalThis.SCENARIOS || []).push({
  id: 'waterline',
  title: 'Below the Waterline',
  teaser: 'The night packet out of Vellmouth is taking on water, and somebody aboard wants it to.',
  length: '75 to 100 minutes',
  difficulty: 'Intermediate',
  sets: ['base', 'hj'],
  sound: 'sea',
  agendas: true,
  rounds: { standard: 14, relaxed: 17 },
  intros: {
    ashby: "The captain, who needs help and trusts nobody.",
    lifebelt: "Life-saving gear.",
    toHold: "Down to the cargo hold, where the water is.",
    toAft: "Aft, toward the lifeboats.",
    davits: "Where a lifeboat was cut loose.",
    toCrew: "Down to the crew's bunks.",
    manifest: "The list of what and who came aboard.",
    toChart: "On to the chart room.",
    milo: "A deckhand, watching your shoes.",
    locker: "A sailor's chest, perhaps with something useful.",
    toBridge: "Up to the wheelhouse.",
    wireless: "The radio, if it can be made to work.",
    charts: "The ship's course, once you have light to read it.",
    toMedical: "The surgeon's door.",
    selwyn: "The ship's surgeon, who can patch you up.",
    cabinet: "Dressings and remedies.",
    toEngine: "Down to the engines.",
    pumps: "The pumps that keep the ship afloat.",
    toSaloon: "Toward the music.",
    piano: "The piano that will not stop."
  },
  arrivals: {
    "Helmsman": "The helmsman lets go of nothing at all, because the wheel is lashed, and turns round.",
    "Off Watch": "A sailor who should be asleep comes up smiling, with salt drying white on their lips.",
    "Stoker": "A stoker wades out of the steam. The scalding does not seem to trouble them.",
    "Second Stoker": "Another shape rises beside the boiler, holding a coal shovel.",
    "The Singer": "A passenger in evening dress turns from the piano without missing a note.",
    "The Boarder": "Something long and pale clears the rail in one movement and lands without a sound."
  },
  figures: { Cultist: 3, DeepOneHybrid: 2, Warlock: 1, HuntingDeepOne: 1 },
  tokens: ['Search', 'Interact', 'Explore', 'Person', 'Clue'],

  tiles: {
    ShipDeck1:       { x: 0,    y: 0,    r: 0,   floor: 'deck',  decor: [['rail', .5, .1], ['lifebelt', .85, .5], ['barrel', .15, .7]] },
    ShipDeck2:       { x: -3.5, y: -7,   r: 90,  floor: 'deck',  decor: [['rail', .12, .5], ['boat', .5, .5]] },
    StorageHold:     { x: 0,    y: -3.5, r: 0,   sound: 'water', floor: 'wood',  decor: [['crate', .14, .35], ['crate', .26, .68], ['puddle', .55, .5], ['barrel', .84, .4]] },
    CrewBedroom:     { x: -3.5, y: 3.5,  r: 0,   floor: 'darkwood', decor: [['bunk', .2, .45], ['bunk', .68, .45], ['lamp', .9, .2]] },
    Bridge:          { x: 3.5,  y: 3.5,  r: 0,   sound: 'wireless', floor: 'wood',  decor: [['wheel', .5, .5], ['wireless', .8, .45]] },
    ChartRoom:       { x: 10.5, y: 0,    r: 270, floor: 'darkwood', decor: [['chart', .5, .5], ['lamp', .25, .2]] },
    MedicalOffice:   { x: 10.5, y: -7,   r: 90,  floor: 'marble', decor: [['cot', .5, .3], ['cabinet', .5, .76]] },
    EngineRoom:      { x: 7,    y: -14,  r: 90,  sound: 'engine', floor: 'metal', decor: [['boiler', .3, .35], ['boiler', .7, .35], ['pipes', .5, .72], ['puddle', .3, .8]] },
    DiningRoomMAD27: { x: 0,    y: -14,  r: 90,  sound: 'piano', floor: 'carpet', decor: [['dining', .55, .5], ['piano', .2, .14], ['puddle', .2, .82]] }
  },

  loadout: ['harpoon', '41_derringer', 'life_preserver', 'whiskey', 'bandages'],
  spell: 'mists_of_rlyeh',
  intro: [
    {"title": "The night packet Corvina", "text": "You bought passage from Vellmouth to avoid the coast road. The sea was flat, the bar was open, and the captain promised you land by breakfast.\n\nAn hour past the harbour light the engines stuttered, and the deck tilted a few degrees, and stayed there."},
    {"title": "Somebody opened it", "text": "A seacock does not open itself. The wireless is dead, the pumps are choked, and half the crew will not come when they are called.\n\nGet the pumps running and get a call out, before the Corvina settles. And watch who is standing beside you."}
  ],
  start: { tile: 'ShipDeck1', objective: 'Clear the pumps and send a distress call.' },

  stations: {
    pumps:    { name: 'Pumps', title: 'Work the pumps', verb: 'worked the pumps', skill: 'Strength', need: { base: 3, perHero: 3 } },
    wireless: { name: 'Wireless', title: 'Raise the coast', verb: 'sat at the wireless', skill: 'Lore', need: { base: 2, perHero: 2 } }
  },
  win: 'port',
  lose: 'sunk',

  reveals: {
    ShipDeck1: {
      text: 'The boarding deck, slick with spray. Captain Ashby stands at the rail with a lantern, counting heads and getting a different number each time.',
      tokens: ['ashby', 'lifebelt', 'toHold', 'toAft']
    },
    ShipDeck2: {
      text: 'The after deck. One lifeboat hangs level. The other has been cut loose, from the inside of the ship.',
      tokens: ['davits', 'toCrew']
    },
    StorageHold: {
      text: 'The hold. Water slaps between the crates, and somewhere under it a valve wheel is spinning very slowly, the wrong way.',
      tokens: ['manifest', 'toChart'],
      moment: 'seacock'
    },
    CrewBedroom: {
      text: 'The crew bunks. Every blanket is soaked through but one. A deckhand sits on it, knees drawn up, watching your shoes.',
      tokens: ['milo', 'locker', 'toBridge']
    },
    Bridge: {
      text: 'The wheelhouse. The wheel is lashed. The wireless set has had its valves pulled and laid out in a neat row, like fish.',
      tokens: ['wireless'],
      spawn: [{ type: 'Cultist', name: 'Helmsman' }]
    },
    ChartRoom: {
      text: 'The chart room. A course has been drawn in wet ink that ends, carefully, in the middle of nothing.',
      tokens: ['charts', 'toMedical']
    },
    MedicalOffice: {
      text: 'The surgeon\'s room. It smells of iodine and, under that, of low tide. Dr. Selwyn looks up from washing his hands. He has been washing them for some time.',
      tokens: ['selwyn', 'cabinet', 'toEngine']
    },
    EngineRoom: {
      text: 'The engine room. Black water to the shins, the boilers hissing where it touches them, and two stokers who no longer need to breathe the air.',
      tokens: ['pumps', 'toSaloon'],
      spawn: [{ type: 'DeepOneHybrid', name: 'Stoker' }, { type: 'DeepOneHybrid', name: 'Second Stoker', minPlayers: 4 }],
      moment: 'intake'
    },
    DiningRoomMAD27: {
      text: 'The saloon. The piano lid rises and falls with the swell. At the head of the long table a passenger in evening dress is singing the ship down.',
      tokens: ['piano'],
      spawn: [{ type: 'Warlock', name: 'The Singer', extraPerHero: 1 }]
    }
  },

  tokenDefs: {
    ashby:    { tile: 'ShipDeck1', type: 'person', label: 'Captain Ashby', at: [0.45, 0.4], talk: 'ashby' },
    lifebelt: { tile: 'ShipDeck1', type: 'search', label: 'Lifebelt locker', at: [0.82, 0.6], node: 'lifebelt' },
    toHold:   { tile: 'ShipDeck1', type: 'explore', label: 'Cargo hatch', door: [1.75, -3.5], node: 'toHold' },
    toAft:    { tile: 'ShipDeck1', type: 'explore', label: 'Way aft', door: [0, -1.75], node: 'toAft' },
    davits:   { tile: 'ShipDeck2', type: 'search', label: 'Lifeboat davits', at: [0.5, 0.55], node: 'davits' },
    toCrew:   { tile: 'ShipDeck2', type: 'explore', label: 'Crew ladder', door: [-1.75, 0], node: 'toCrew' },
    manifest: { tile: 'StorageHold', type: 'search', label: 'Cargo manifest', at: [0.35, 0.35], node: 'manifest' },
    toChart:  { tile: 'StorageHold', type: 'explore', label: 'Bulkhead door', door: [7, -5.25], node: 'toChart' },
    milo:     { tile: 'CrewBedroom', type: 'person', label: 'Deckhand', at: [0.4, 0.5], talk: 'milo' },
    locker:   { tile: 'CrewBedroom', type: 'search', label: 'Sea chest', at: [0.78, 0.62], node: 'locker' },
    toBridge: { tile: 'CrewBedroom', type: 'explore', label: 'Companionway', door: [3.5, 1.75], node: 'toBridge' },
    wireless: { tile: 'Bridge', type: 'interact', label: 'Wireless set', at: [0.72, 0.5], station: 'wireless' },
    charts:   { tile: 'ChartRoom', type: 'search', label: 'Chart table', at: [0.5, 0.42], node: 'charts' },
    toMedical:{ tile: 'ChartRoom', type: 'explore', label: 'Surgeon\'s door', door: [10.5, -5.25], node: 'toMedical' },
    selwyn:   { tile: 'MedicalOffice', type: 'person', label: 'Dr. Selwyn', at: [0.5, 0.32], talk: 'selwyn' },
    cabinet:  { tile: 'MedicalOffice', type: 'search', label: 'Medicine cabinet', at: [0.5, 0.68], node: 'cabinet' },
    toEngine: { tile: 'MedicalOffice', type: 'explore', label: 'Engine ladder', door: [12.25, -7], node: 'toEngine' },
    pumps:    { tile: 'EngineRoom', type: 'interact', label: 'The pumps', at: [0.5, 0.6], station: 'pumps' },
    toSaloon: { tile: 'EngineRoom', type: 'explore', label: 'Saloon stair', door: [7, -12.25], node: 'toSaloon' },
    piano:    { tile: 'DiningRoomMAD27', type: 'search', label: 'The piano', at: [0.2, 0.22], node: 'piano' }
  },

  puzzles: {
    charts: { type: 'gas', title: 'The chart room lamps', text: 'Feed the lamp lines and study the course.',
      solved: [{ say: 'It ends over the Sunken Shelf, where the coast station can still hear you if you use the old emergency wavelength.' }, { flag: 'wave' }, { clue: 1 }, { remove: 'charts' }] }
  },

  nodes: {
    toHold:    { title: 'Cargo hatch', text: 'The ladder goes down into the sound of water.', do: [{ remove: 'toHold' }, { reveal: 'StorageHold' }] },
    toAft:     { title: 'Way aft', text: 'You go hand over hand along the rail.', do: [{ remove: 'toAft' }, { reveal: 'ShipDeck2' }] },
    toCrew:    { title: 'Crew ladder', text: 'Somebody below is humming.', do: [{ remove: 'toCrew' }, { reveal: 'CrewBedroom' }] },
    toChart:   { title: 'Bulkhead door', text: 'The door drags against the weight behind it.', do: [{ remove: 'toChart' }, { reveal: 'ChartRoom' }] },
    toBridge:  { title: 'Companionway', text: 'Spray comes down the steps to meet you.', do: [{ remove: 'toBridge' }, { reveal: 'Bridge' }] },
    toMedical: { title: 'Surgeon\'s door', text: 'A tap is running.', do: [{ remove: 'toMedical' }, { reveal: 'MedicalOffice' }] },
    toEngine:  { title: 'Engine ladder', text: 'The rungs are warm, then cold.', do: [{ remove: 'toEngine' }, { reveal: 'EngineRoom' }] },
    toSaloon:  { title: 'Saloon stair', text: 'Someone is playing for an audience.', do: [{ remove: 'toSaloon' }, { reveal: 'DiningRoomMAD27' }] },
    lifebelt:  { title: 'Lifebelt locker', text: 'Cork belts, a coil of line, a tin box.', do: [{ card: 'flare_gun' }, { remove: 'lifebelt' }] },
    davits:    { title: 'Lifeboat davits', text: 'You look at how the falls were cut.', test: { skill: 'Observation' },
      pass: [{ say: 'The cuts were made with a surgical blade.' }, { flag: 'blade' }, { clue: 1 }, { remove: 'davits' }],
      fail: [{ say: 'Spray in your eyes. By the time you clear them the boat has swung out of the light.' }] },
    manifest:  { title: 'Cargo manifest', text: 'A clipboard nailed above the waterline.', test: { skill: 'Observation' },
      pass: [{ say: 'One passenger booked a piano aboard, and no cabin.' }, { flag: 'singer' }, { clue: 1 }, { remove: 'manifest' }],
      fail: [{ say: 'The ink runs under your thumb before you can read it.' }] },
    locker:    { title: 'Sea chest', text: 'Someone\'s whole life, folded small.', do: [{ say: 'A serviceable weapon under an oilskin.' }, { card: 'coal_shovel' }, { remove: 'locker' }] },
    charts:    { title: 'Chart table', text: 'A course is drawn in wet ink, but the lamp over the table has died.', do: [{ puzzle: 'charts' }] },
    cabinet:   { title: 'Medicine cabinet', text: 'Brown bottles, clean linen.',
      do: [{ say: 'Dressings and smelling salts. ~ The investigator who searched may discard 1 facedown Damage or Horror card, and take 1 off their total in the Bag.' }, { remove: 'cabinet' }] },
    piano:     { title: 'The piano', text: 'The same six notes, again and again.', test: { skill: 'Will' },
      pass: [{ say: 'You close the lid on the song. For a moment the whole ship rights itself.' }, { pot: { pumps: 2 } }, { remove: 'piano' }],
      fail: [{ say: 'You find yourself humming it.' }, { harm: { horror: 1 } }] }
  },

  people: {
    ashby: { name: 'Captain Ashby', role: 'Master of the Corvina', portrait: 'ashby', greet: '"Passengers. Good. I have run short of people I trust, so I will start on people I do not know."',
      topics: [
        { id: 'happened', ask: 'What happened?', reply: '"A seacock in the hold, opened by hand. Then the pumps choked. Then my wireless operator went for a swim."' },
        { id: 'need', ask: 'What do you need from us?', reply: '"Arms on the pumps, down in the engine room. And a clever head at the wireless, up in the wheelhouse. Both, or neither is any use."' },
        { id: 'trust', ask: 'Who do you not trust?', reply: '"Anyone who is dry."' },
        { id: 'boats', ask: 'Can we take the boats?', reply: '"Into that? Look over the side. Look how many of them are looking back."' }
      ] },
    milo: { name: 'Milo', role: 'Deckhand', portrait: 'sailor', greet: '"I did not see anything. I want that understood first."',
      topics: [
        { id: 'saw', ask: 'You saw something.', test: { skill: 'Influence' },
          pass: { reply: '"A gent with wet cuffs going down to the hold. Humming. He was not on any list."', do: [{ clue: 1 }, { flag: 'singer' }] },
          fail: { reply: 'He turns his face to the bulkhead.' } },
        { id: 'pumps', ask: 'How do we clear the pumps?', reply: '"Muscle. Weed and worse in the intake. Somebody has to put their arm in."' },
        { id: 'valves', ask: 'Do you know wireless sets?', reply: '"Enough to know valves go back in the order they came out."', do: [{ flag: 'wave' }] }
      ] },
    selwyn: { name: 'Dr. Selwyn', role: 'Ship\'s surgeon', portrait: 'selwyn', greet: '"You are not hurt. How disappointing for me, and how nice for you."',
      topics: [
        { id: 'hands', ask: 'Why are you still washing?', reply: '"Salt. It keeps coming back from underneath."' },
        { id: 'blade', if: 'blade', ask: 'Someone cut the boats with a surgical blade.', reply: '"Then someone has borrowed one of mine." He counts the roll of instruments twice, and closes it without saying the number.', do: [{ clue: 1 }] },
        { id: 'help', ask: 'Patch us up.', test: { skill: 'Influence' },
          pass: { reply: 'He works quickly and well, and does not look at what he is doing.', do: [{ say: 'The stitches are very neat. ~ Discard 1 facedown Damage or Horror card, and take 1 off your total in the Bag.' }] },
          fail: { reply: '"Later," he says, to the tap.' } }
      ] }
  },

  // Private moments: every investigator answers in turn, and both kinds of card look alike.
  moments: {
    seacock: { title: 'The valve wheel', text: 'For a moment your hands are the only ones on the wheel.',
      human: [ { label: 'Wrench it shut', text: 'It bites. The hold drains a little.', effects: [{ pot: { pumps: 1 } }] },
               { label: 'Study the marks on it', text: 'Fingerprints, webbed. ~ You gain 1 Clue.', effects: [{ clueSelf: 1 }] } ],
      hybrid: [ { label: 'Back it off a turn', text: 'Nobody hears the difference. The sea does.', effects: [{ pot: { pumps: -2 } }] },
                { label: 'Leave it be, and watch', text: 'You make sure they see you try. ~ You gain 1 Clue.', effects: [{ clueSelf: 1 }] } ] },
    intake: { title: 'The intake grating', text: 'You reach into black water to feel for the blockage.',
      human: [ { label: 'Drag the weed free', text: 'A great slimy armful comes away.', effects: [{ pot: { pumps: 1 } }] },
               { label: 'Feel for what else is there', text: 'A brass whistle, cold as a fish. ~ You gain 1 Clue.', effects: [{ clueSelf: 1 }] } ],
      hybrid: [ { label: 'Pack the grating tighter', text: 'You come up shaking your head at how bad it is.', effects: [{ pot: { pumps: -2 } }] },
                { label: 'Take what they left for you', text: 'A brass whistle, cold as a fish. ~ You gain 1 Clue.', effects: [{ clueSelf: 1 }] } ] }
  },

  // Secret goals. `met` is checked by the app when the story ends.
  goals: {
    human: [
      { id: 'careful', text: 'Bring the ship home. Also: at least once, choose the careful way at the pumps or the wireless.' },
      { id: 'clues', text: 'Bring the ship home. Also: finish holding 2 or more Clues.' },
      { id: 'unbroken', text: 'Bring the ship home. Also: finish without becoming Wounded or Insane.' },
      { id: 'worker', text: 'Bring the ship home. Also: work at the pumps or the wireless at least three times.' }
    ],
    hybrid: [
      { id: 'sink', text: 'The Corvina must not make port. Foul the work when you dare.' },
      { id: 'sinkFree', text: 'The Corvina must not make port, and you must never be locked in the brig.' }
    ]
  },

  clock: [
    { at: 3, title: 'She lists', text: 'The deck leans another few degrees. Loose things begin a slow journey to port.' },
    { at: 7, title: 'The lights dip', text: 'Every lamp aboard sinks to a red thread, waits, and recovers.', check: { who: 'all', skill: 'Will', horror: 1 } },
    { at: 10, title: 'Something climbs aboard', text: 'The hull rings, low down, then higher, then just under the rail.', effects: [{ spawn: { type: 'HuntingDeepOne', name: 'The Boarder', tile: 'ShipDeck1' } }] },
    { at: -1, title: 'Groaning iron', text: 'The Corvina gives a long complaint from end to end. She has not got another one in her.' }
  ],

  events: [
    { id: 'sea', title: 'A green sea', text: 'A wave comes over the side, whole and green, and pours down every hatch.', check: { who: 'some', pick: 'Who is out on deck?', skill: 'Agility', damage: 1 } },
    { id: 'song', title: 'Singing in the pipes', text: 'The same six notes come from every pipe at once.', check: { who: 'one', pick: 'Who is nearest a pipe?', skill: 'Will', horror: 1 } },
    { id: 'crew', title: 'The off watch', text: 'A man in streaming oilskins comes up the ladder, smiling to see you.', effects: [{ spawn: { type: 'Cultist', name: 'Off Watch', tile: 'ShipDeck1' } }] },
    { id: 'slosh', title: 'The water finds a way', text: 'You hear it behind a bulkhead, hunting for a way through. Choose one room: until the next mythos phase, walking into it ends your move.' },
    { id: 'eyes', title: 'Who was that?', text: 'Out of the corner of your eye, one of your own companions smiled with far too many teeth. Or did not.', check: { who: 'one', pick: 'Who saw it? They test their nerve.', skill: 'Observation', horror: 1, gain: 1 } },
    { id: 'pipe', title: 'A pipe bursts', text: 'A rivet goes like a gunshot and scalding steam fills the lower deck.', if: 'revealed:EngineRoom', check: { who: 'some', pick: 'Who is in the engine room?', skill: 'Agility', damage: 1 } },
    { id: 'lull', title: 'A lull', text: 'The sea flattens to oil. Nothing happens, for longer than is comfortable.' }
  ],

  monsterText: {
    Cultist: {
      move: 'walks 1 space toward the nearest investigator, quite steadily on the tilting deck.',
      attacks: [ { text: 'A boat hook swings at your ribs.', damage: 2, skill: 'Agility' }, { text: 'Cold hands try to tip you over the rail.', damage: 1, horror: 1, skill: 'Strength' } ],
      horror: [ { text: 'He salutes you, and keeps saluting.', amount: 1, skill: 'Will' } ],
      evade: 'The deck rolls your way and you go with it.'
    },
    DeepOneHybrid: {
      move: 'wades 2 spaces toward the nearest investigator.',
      attacks: [ { text: 'A coal shovel comes round without any hurry and a great deal of weight.', damage: 2, skill: 'Agility' }, { text: 'It pulls you under the oily water.', damage: 2, horror: 1, skill: 'Strength' } ],
      horror: [ { text: 'He was a man this morning. He is still wearing the man\'s cap.', amount: 1, skill: 'Will' } ],
      evade: 'You put a stanchion between you.'
    },
    Warlock: {
      move: 'drifts 1 space away from the nearest investigator, still singing.',
      attacks: [ { text: 'A note goes through your skull like a nail.', horror: 2, skill: 'Will' }, { text: 'The sea answers him through the porthole.', damage: 2, skill: 'Agility' } ],
      horror: [ { text: 'His throat opens sideways to reach the low notes.', amount: 2, skill: 'Will' } ],
      evade: 'You stop your ears and walk straight past.'
    },
    HuntingDeepOne: {
      move: 'bounds 2 spaces toward the investigator furthest from the others.',
      attacks: [ { text: 'Claws open your coat from shoulder to hip.', damage: 3, skill: 'Agility' }, { text: 'It tries to take you over the side with it.', damage: 2, horror: 1, skill: 'Strength' } ],
      horror: [ { text: 'It smells you out and turns its whole head.', amount: 2, skill: 'Will' } ],
      evade: 'You go still, and it loses you in the spray.'
    }
  },

  // Secret goals for investigators who go Insane, written for this story.
  madness: [
    {"id": "down", "title": "She belongs below", "text": "A ship is only borrowed from the sea. You win only if the Corvina is lost.", "check": ["end:sunk|adrift|lifeboats"]},
    {"id": "drift", "title": "Nobody must come", "text": "Rescuers would take you back, and you are not going back. You win only if she stays afloat and no call ever reaches the coast.", "check": ["end:adrift"]},
    {"id": "boats", "title": "Women and children", "text": "The ship is finished. Saving people is what matters. You win only if the call gets out and the Corvina goes down anyway.", "check": ["end:lifeboats"]},
    {"id":"selwyn","title":"Clean hands","text":"The surgeon is the only clean man aboard. You win only if you speak with Doctor Selwyn, and you all reach harbour.","check":["did:selwyn","end:port"],"can":["revealed:MedicalOffice","left:selwyn"]},
    {"id": "song", "title": "Six notes", "text": "You know the seventh. You win only if you sit at the piano yourself, and the Corvina reaches harbour.", "check": ["did:piano", "end:port"], "can": ["revealed:DiningRoomMAD27", "left:piano"]},
    {"id": "count", "title": "The head count", "text": "Somebody must know exactly who is what. You win only if you finish holding 3 or more Clues.", "check": ["clues>=3"]},
    {"id":"davits","title":"Mind the boat","text":"One boat is left, and you intend to be near it. You win only if your figure is on the after deck when the night ends.","ask":"Is {name}'s figure on the after deck (Ship Deck 2)?","can":["revealed:ShipDeck2"]}
  ],
  variants: [{"from": "sunk", "if": ["done:pumps"], "to": "adrift"}, {"from": "sunk", "if": ["done:wireless"], "to": "lifeboats"}],
  endings: {
    port: {"win": true, "title": "Harbour lights", "text": "A tug finds you at first light, low in the water and still afloat.\n\nCaptain Ashby stands at the gangway and shakes every hand as you go ashore. Then he looks, for a long moment, at each of you, and counts again."},
    adrift: {"win": false, "title": "Afloat and alone", "text": "The pumps hold. The Corvina will not sink, not tonight, and perhaps not ever.\n\nBut no call went out, and nobody is looking. The fog closes, the engines stay silent, and each evening there are a few more heads in the water, keeping pace."},
    lifeboats: {"win": false, "title": "Answered", "text": "Your call reaches the coast. Searchlights are already on the water when the Corvina rolls over.\n\nSome are hauled into the boats, shivering and alive. The ship is gone, and the passenger list will never quite add up. Not everyone pulled from the sea was lost in it."},
    sunk: {"win": false, "title": "She goes down", "text": "The Corvina rolls over quietly, as if settling to sleep.\n\nThe lamps burn a long while under the water. And all around you in the dark, heads come up that did not go in with you."},
    fallen: {"win": false, "title": "No hands left", "text": "There are not enough of you left to work the ship.\n\nBelow decks something begins to sing, and sounds very glad. The water climbs the stairs one step at a time, in no hurry at all."}
  }
});
