// SPOILERS. Original scenario. Format is documented in README.md.
(globalThis.SCENARIOS = globalThis.SCENARIOS || []).push({
  id: 'after-hours',
  title: 'After Hours',
  teaser: 'A collector will pay well for one mask from the Ardent Museum. He was very particular that it be taken at night.',
  length: '75 minutes',
  difficulty: 'Intermediate',
  sets: ['soa', 'sot'],
  sound: 'hush',
  rounds: { standard: 13, relaxed: 16 },
  intros: {
    desk: "The night guard's desk, with the lamp still on.",
    book: "Every visitor signs it. Someone may stand out.",
    go_ExhibitEntrance_Exhibit3: "A door to the eastern wing.",
    go_ExhibitEntrance_MainExhibit: "The wide way into the heart of the building.",
    go_ExhibitEntrance_Exhibit2: "A side passage where visitors leave their coats.",
    weapons: "A glass case of old blades, poorly secured.",
    go_Exhibit3_LibraryArchives: "A door with somebody awake behind it.",
    go_Exhibit3_WarehouseMAD25: "A passage toward the back of the building and the street.",
    coat: "Someone came in out of the rain tonight and left this.",
    plaque: "It says what the great exhibit is, if you can read it.",
    go_MainExhibit_ResearchLibrary: "A light is on in there.",
    go_MainExhibit_DungeonHall: "A barred door marked STAFF ONLY, leading down.",
    ambrose: "The night porter. He knows every door in the place.",
    varga: "The curator. She knows the collection better than anyone.",
    notes: "Her working drawings, spread out on the desk.",
    case: "The case you came for, and it is not simply locked.",
    doors: "The way out to the street, when you are ready.",
    crates: "Crates waiting to be collected. Someone has been busy."
  },
  arrivals: {
    "Night Guard": "A ring of keys, a long yawn, and then the yawn stops. He has seen you.",
    "Second Guard": "Boots, quick ones, and a voice asking who left that window open.",
    "Lisle's Driver": "A man in driving gloves steps in without hurrying. He has been told how this ends.",
    "The Night Tenant": "The floorboards dip, one after another, under something that has no feet to put on them.",
    "Exhibit 40": "Inside a case, something that has been standing very still for a very long time shifts its weight.",
    "Exhibit 12": "Glass rattles. A jaw that was wired shut is no longer wired shut."
  },
  figures: { HiredGun: 3, Skeleton: 2, Lloigor: 1 },
  tokens: ['Search', 'Interact', 'Explore', 'Person', 'Clue'],

  // Noise is public. Crossing each mark brings something, once.
  noise: {
    name: 'Noise', max: 10, decay: 1,
    marks: [
      { at: 3, title: 'A torch beam', text: 'Somewhere a chair scrapes back, and keys jingle toward you.', effects: [{ spawn: { type: 'HiredGun', name: 'Night Guard', tile: 'ExhibitEntrance' } }] },
      { at: 6, title: 'The alarm wire', text: 'A bell begins, is strangled, and begins again. The collector has men of his own here, it seems.', effects: [{ spawn: { type: 'HiredGun', name: 'Second Guard', tile: 'MainExhibit' } }, { flag: 'alarm' }] },
      { at: 9, title: 'Something wakes below', text: 'Every glass case in the building cracks on the same side.', effects: [{ spawn: { type: 'Lloigor', name: 'The Night Tenant', tile: 'DungeonHall' } }] }
    ]
  },

  tiles: {
    ExhibitEntrance: { x: 0, y: 0, r: 0, floor: 'marble', decor: [['lectern', .2, .5], ['case_', .72, .35], ['lamp', .5, .15]] },
    Exhibit3:        { x: 7, y: -7, r: 270, floor: 'wood', decor: [['case_', .35, .35], ['case_', .65, .65]] },
    MainExhibit:     { x: 17.5, y: -7, r: 180, floor: 'marble', decor: [['idol', .5, .5], ['case_', .2, .25], ['case_', .8, .75]] },
    Exhibit2:        { x: -3.5, y: -7, r: 90, floor: 'wood', decor: [['coats', .5, .3], ['shelf', .2, .7]] },
    LibraryArchives: { x: 10.5, y: -17.5, r: 180, floor: 'darkwood', decor: [['shelf', .15, .5], ['desk', .6, .5]] },
    ResearchLibrary: { x: 17.5, y: -10.5, r: 90, floor: 'darkwood', decor: [['desk', .5, .35], ['shelf', .2, .75]] },
    DungeonHall:     { x: 17.5, y: -14, r: 180, floor: 'stone', decor: [['case_', .5, .5], ['chain', .2, .3]] },
    WarehouseMAD25:  { x: 3.5, y: -17.5, r: 180, floor: 'stone', decor: [['crate', .25, .4], ['crate', .7, .6], ['barrel', .85, .3]] }
  },

  loadout: ['snubnose_revolver', 'sword_cane', 'flask', 'magnifying_glass', 'sensible_shoes'],
  spell: 'binding',
  itemCards: {'The Ashen Mask': 'stone_chest', 'Vault key': 'brass_key'},
  intro: [
    {"title": "The commission", "text": "Mr. Lisle paid half in advance, in clean new notes, and pressed a floor plan into your hand. He did not offer you a chair.\n\n\"The Ashen Mask,\" he said. \"In and out before the milk carts. Quietly, if you please. The Ardent Museum is a light sleeper.\""},
    {"voice": "Midnight has come and gone. You drop from a high sill onto cold marble, and the dark takes the sound and carries it a very long way.\n\nGlass cases stand in rows, each with something in it that nobody has ever explained. Go softly.", "title": "A window left open", "text": "Midnight has come and gone. You drop from a high sill onto cold marble, and the dark takes the sound and carries it a very long way.\n\nGlass cases stand in rows, each with something in it that nobody has ever explained. Every careless noise will count against you."}
  ],
  start: { tile: 'ExhibitEntrance', objective: 'Find where the Ashen Mask is kept.' },
  win: 'clean',
  lose: 'dawn',

  reveals: {
    ExhibitEntrance: { text: 'The entrance hall. A guard\'s desk with a lamp still burning, a visitor book, and three ways into the dark.', things: [['desk', 'search', 'Guard\'s desk'], ['book', 'search', 'Visitor book']] },
    Exhibit3: { text: 'The east gallery. Weapons of people who are not in any schoolbook.', things: [['weapons', 'search', 'Weapon case']] },
    Exhibit2: { text: 'The cloakroom corridor. Forgotten umbrellas and one very wet overcoat.', things: [['coat', 'search', 'Wet overcoat']] },
    MainExhibit: { text: 'The great hall. Something very large hangs from wires overhead, and the wires are creaking.', things: [['plaque', 'search', 'Brass plaque']], spawn: [{ type: 'Skeleton', name: 'Exhibit 40' }] },
    LibraryArchives: { text: 'The records room. A night porter sits among the ledgers with his boots off and his back very straight.', things: [['ambrose', 'person', 'Night porter', 'ambrose']] },
    ResearchLibrary: { text: 'The curator\'s room. A woman looks up from a magnifying glass without any surprise at all.', things: [['varga', 'person', 'Dr. Varga', 'varga'], ['notes', 'search', 'Her notes']] },
    DungeonHall: { text: 'The lower vault. One case stands alone under a lamp that nobody lit. Inside, a grey mask is looking up.', things: [['case', 'interact', 'The glass case']], objective: 'Take the mask.' },
    WarehouseMAD25: { text: 'The loading bay. Straw, crates, and a pair of street doors barred from inside.', things: [['doors', 'interact', 'Street doors'], ['crates', 'search', 'Packing crates']] }
  },

  exits: [
    ['ExhibitEntrance', 'Exhibit3', 'East gallery', 'You ease the door on its hinges.'],
    ['ExhibitEntrance', 'MainExhibit', 'Great hall', 'Your own footsteps come back from a long way up.'],
    ['ExhibitEntrance', 'Exhibit2', 'Cloakroom', 'It smells of wet wool.'],
    ['Exhibit3', 'LibraryArchives', 'Records door', 'Someone inside is turning pages.'],
    ['Exhibit3', 'WarehouseMAD25', 'Loading passage', 'Cold air, and the smell of the street.'],
    ['MainExhibit', 'ResearchLibrary', 'Curator\'s door', 'A line of light shows under it.'],
    ['MainExhibit', 'DungeonHall', 'Cellar stair', 'The key grates, and then turns.', { need: 'item:Vault key', locked: 'A barred door marked STAFF ONLY. Someone on the night staff carries the key.' }]
  ],

  puzzles: {
    pick: { type: 'numbers', title: 'The counting lock', text: 'The clicks tell you how many wheels are right, but never which.',
      solved: [{ item: 'The Ashen Mask' }, { remove: 'case' }] },
    crates: { type: 'crates', title: 'The packing crates', text: 'Shift the others until the gilt crate reaches the door.', how: 'Slide the crates, only along their length, until the gilt one reaches the door. Tap a crate, then a lit square.',
      solved: [{ say: 'Seven crates, each the size of a mask. Six are full. You know now what he is collecting.' }, { flag: 'seven' }, { clue: 1 }, { remove: 'crates' }] }
  },

  nodes: {
    desk: { title: 'Guard\'s desk', text: 'Drawers, a thermos, a newspaper folded at the racing.', do: [{ card: 'bulletproof_vest' }, { remove: 'desk' }] },
    book: { title: 'Visitor book', text: 'Who came to look at the mask?', test: { skill: 'Observation' },
      pass: [{ say: 'The same name on forty days running, in handwriting that gets worse: A. Lisle.' }, { flag: 'lisle' }, { clue: 1 }, { remove: 'book' }],
      fail: [{ say: 'You drop the pen. It sounds like a gunshot.' }, { noise: 1 }] },
    weapons: { title: 'Weapon case', text: 'Locked, but badly.', buttons: [
      { label: 'Force the lid', do: [{ noise: 2 }, { card: 'silver_twilight_dagger' }, { remove: 'weapons' }] },
      { label: 'Ease it open', do: [{ node: 'ease' }] } ] },
    ease: { title: 'Ease it open', text: 'Slowly.', test: { skill: 'Agility' },
      pass: [{ say: 'Not a sound.' }, { card: 'silver_twilight_dagger' }, { remove: 'weapons' }],
      fail: [{ say: 'The glass ticks, then cracks.' }, { noise: 1 }] },
    coat: { title: 'Wet overcoat', text: 'Still dripping.', do: [{ say: 'In the pocket: something to see by.' }, { card: 'kerosene_lantern' }, { remove: 'coat' }] },
    plaque: { title: 'Brass plaque', text: 'You read by cupped match.', test: { skill: 'Lore' },
      pass: [{ say: '"The mask is not to be faced." Somebody has scratched underneath: CARRY IT BACKWARDS.' }, { flag: 'backwards' }, { clue: 1 }, { remove: 'plaque' }],
      fail: [{ say: 'Latin, mostly.' }] },
    notes: { title: 'Her notes', text: 'Pages of careful drawings of one mask.', test: { skill: 'Observation' },
      pass: [{ say: 'Beside one drawing she has written four figures and the words "for the case".' }, { flag: 'code' }, { clue: 1 }, { remove: 'notes' }],
      fail: [{ say: 'She moves the papers away without looking at you.' }] },
    case: { title: 'The glass case', text: 'A counting lock with four brass wheels, and a wire running from the hinge.', buttons: [
      { label: 'Dial the number', if: 'code', do: [{ item: 'The Ashen Mask' }, { say: 'The lid lifts without a whisper.' }, { remove: 'case' }] },
      { label: 'Work the lock by feel', do: [{ node: 'pick' }] },
      { label: 'Smash it', do: [{ item: 'The Ashen Mask' }, { noise: 5 }, { remove: 'case' }] } ] },
    pick: { title: 'By feel', text: 'Four brass wheels, and a faint click now and then as you turn them. You listen.', do: [{ puzzle: 'pick' }] },
    doors: { title: 'Street doors', text: 'Outside, the gas lamps and a waiting motor.', need: 'item:The Ashen Mask', locked: 'You could leave now, but you would leave empty handed.', buttons: [
      { label: 'Slip out quietly', if: 'noise<5', do: [{ end: 'clean' }] },
      { label: 'Run for it', if: '!noise<5', do: [{ end: 'loud' }] },
      { label: 'Put the mask down and go', do: [{ end: 'left' }] } ] },
    crates: { title: 'Packing crates', text: 'Addressed to Mr. Lisle, already. They are packed so tight that the one with the gilt stamp cannot be reached.', do: [{ puzzle: 'crates' }] }
  },

  people: {
    ambrose: { name: 'Ambrose', role: 'Night porter', portrait: 'ambrose', greet: '"You are not the milk. Lower your voices, he hears through the floor."',
      topics: [
        { id: 'who', ask: 'Who hears?', reply: '"The tenant. Came with the collection. We walk in our socks on his account."' },
        { id: 'key', if: ['revealed:MainExhibit', '!item:Vault key'], ask: 'We need the key to the cellar.', test: { skill: 'Influence' },
          pass: { reply: '"Take the thing out of my building and you are welcome to it."', do: [{ item: 'Vault key' }] },
          fail: { reply: '"Not for a stranger." He puts the key in his other pocket, loudly.', do: [{ noise: 1 }] } },
        { id: 'again', if: ['lisle', '!item:Vault key'], ask: 'Mr. Lisle has been here forty days running. Why?', reply: '"Looking for a way down. He sent you? Then God help you. Here is the cellar key. Do not give him what is down there."', do: [{ item: 'Vault key' }] },
        { id: 'pay', if: ['revealed:MainExhibit', '!item:Vault key'], ask: 'Offer him the money Lisle paid you.', reply: 'He counts it twice. "That will do nicely." He slides the cellar key across the ledger.', do: [{ item: 'Vault key' }, { flag: 'paid' }] }
      ] },
    varga: { name: 'Dr. Varga', role: 'Curator', portrait: 'varga', greet: '"You are the third this month. Sit, if you can do it quietly."',
      topics: [
        { id: 'mask', ask: 'What is the mask?', reply: '"A lid. It is shaped like a face so that people are careful with it."' },
        { id: 'help', ask: 'Help us get it out.', test: { skill: 'Influence' },
          pass: { reply: '"Better with you than with him." She writes four figures on your palm. "For the lock," she says.', do: [{ flag: 'code' }] },
          fail: { reply: '"Give me one reason." You cannot think of one quickly enough.' } },
        { id: 'lisle', ask: 'What does Lisle want with it?', if: 'seven', reply: '"Seven lids. Seven things that would like to get up."', do: [{ clue: 1 }, { flag: 'truth' }] }
      ] }
  },

  clock: [
    { at: 3, title: 'The hourly round', text: 'Boots on the stair above, and a swinging lantern. The night guard is nothing if not punctual.', check: { who: 'all', skill: 'Agility', actions: 1 } },
    { at: 6, title: 'The building settles', text: 'A long groan from the foundations. Or something under them turning over in its sleep.', check: { who: 'all', skill: 'Will', horror: 1 } },
    { at: 9, title: 'A motor outside', text: 'An engine idles at the kerb and dies. Somebody has arrived early to collect.', effects: [{ spawn: { type: 'HiredGun', name: 'Lisle\'s Driver', tile: 'ExhibitEntrance' } }] },
    { at: -1, title: 'Grey light', text: 'The skylights are paling and a milk cart rattles somewhere close. Do not linger.' }
  ],

  events: [
    { id: 'board', title: 'A loose board', text: 'It was silent on the way in. Now it cries out like something trodden on.', check: { who: 'one', pick: 'Who stepped on it?', skill: 'Agility', gain: 0 }, effects: [{ noise: 1 }] },
    { id: 'phone', title: 'The telephone', text: 'On the guard\'s desk the telephone begins to ring, and goes on ringing. Who would call a museum at this hour?', effects: [{ choice: 'phone' }] },
    { id: 'bones', title: 'Exhibit 12', text: 'A small card label flutters to the floor. Whatever it was labelling has no further use for it.', effects: [{ spawn: { type: 'Skeleton', name: 'Exhibit 12', tile: 'MainExhibit' } }] },
    { id: 'cold', title: 'The floor breathes', text: 'Every glass case fogs at once, from the inside. Then, slowly, they clear.', check: { who: 'some', pick: 'Who is near a case?', skill: 'Will', horror: 1 } },
    { id: 'whisper', title: 'Your own name', text: 'It comes softly from a display case, in the voice of someone who has had a long time to practise.', check: { who: 'one', pick: 'Whose name?', skill: 'Will', horror: 1, gain: 1 } },
    { id: 'lull', title: 'Perfect quiet', text: 'For once, nothing at all. You become very aware of your own shoes.' }
  ],

  choices: {
    phone: { title: 'The telephone', text: 'It is very loud.', options: [
      { label: 'Let it ring', note: 'It adds noise', do: [{ noise: 2 }] },
      { label: 'Answer it', note: 'Someone listens to the voice', do: [{ noise: 0 }], check: { who: 'one', pick: 'Who picks up?', skill: 'Will', horror: 2, gain: 1, text: 'The voice on the line is your own.' } } ] }
  },

  // Secret goals for investigators who go Insane, written for this story.
  madness: [
    {"id":"labels","title":"Read every label","text":"A museum explains everything if you read closely enough. You win only if you finish holding 3 or more Clues.","check":["clues>=3"]},
    {"id": "loud", "title": "Let them hear", "text": "The building has slept too long, and so has this city. You win only if you all leave with the mask and half the street awake to see it.", "check": ["end:loud"]},
    {"id":"mask","title":"It chose you","text":"The collector did not choose you. The mask did. You win only if the Ashen Mask is in your own hands when the night ends.","check":["holds:The Ashen Mask"],"can":["!item:The Ashen Mask"],"solo":false},
    {"id":"left","title":"Put it back","text":"Some things should stay exactly where they are. You win only if the mask is put down and left behind.","check":["end:left"]},
    {"id":"crates","title":"Your own size","text":"One of those crates is waiting for you. You must see which. You win only if you search the packing crates yourself, and the night ends without police whistles.","check":["did:crates","end:clean|left"],"can":["revealed:WarehouseMAD25","left:crates"]},
    {"id":"varga","title":"Her pupil","text":"Dr. Varga is the only person in this building who understands you. You win only if you speak with the curator, and the night ends quietly.","check":["did:varga","end:clean|left"],"can":["revealed:ResearchLibrary","left:varga"]},
    {"id":"backwards","title":"Walk it backwards","text":"Never turn your face to it. You win only if your figure is in the loading bay when the night ends.","ask":"Is {name}'s figure in the loading bay (Warehouse)?","can":["revealed:WarehouseMAD25"]}
  ],
  endings: {
    clean: {"win": true, "title": "Before the milk carts", "text": "The street is blue and empty. Mr. Lisle's motor is waiting at the kerb, and you walk straight past it.\n\nBy noon the mask lies at the bottom of the harbour, face down in the mud. Somewhere across town, a collector sits beside an empty crate, waiting. Let him wait."},
    loud: {"win": true, "title": "Whistles in the street", "text": "You burst out into the night with police whistles shrilling behind you and half the city waking to see why.\n\nYou have the mask. You also have torn coats, cut hands, and a description in the morning paper. Sleeping soundly again will take rather longer."},
    left: {"win": false, "title": "Empty handed", "text": "You set the mask down on the straw, very gently, and you walk away from it, and from the money.\n\nIt felt like the sensible thing. But someone else will be along to carry it out for him, someone who needs it more, and asks fewer questions."},
    dawn: {"win": false, "title": "Opening time", "text": "At eight o'clock a key turns, and the great doors are unlocked from outside. Daylight finds you still there.\n\nIn the confusion nobody counts the cases until noon. Several are empty. By evening, a polite gentleman with a crate has arranged for one more."},
    fallen: {"win": false, "title": "New exhibits", "text": "Whatever lives under the floor is very tidy, and very patient, and it has all the time in the world.\n\nWhen the schoolchildren file through in the morning, there are new figures in the east gallery, posed with great care, and neatly labelled. One of them appears to be listening."}
  }
});
