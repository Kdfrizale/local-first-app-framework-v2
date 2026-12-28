// SPOILERS. Original scenario. Format is documented in README.md.
(globalThis.SCENARIOS = globalThis.SCENARIOS || []).push({
  id: 'ward-nine',
  title: 'Ward Nine',
  teaser: 'You wake in a private sanatorium with your own signature on the admission form, and no memory of writing it.',
  length: '90 minutes',
  difficulty: 'Intermediate',
  sets: ['base', 'soa'],
  rev: 2,
  sound: 'ward',
  rounds: { standard: 14, relaxed: 17 },
  intros: {
    tam: "The man in the next bed, who seems to know you.",
    lockers: "Patients' belongings.",
    go_Bedroom2_InteriorHall: "Out of the ward.",
    nurse: "The night nurse at her station.",
    go_InteriorHall_Office: "Where patient records are kept.",
    go_InteriorHall_Study: "A room for watching.",
    go_InteriorHall_Lab: "The linen press moves. It should not.",
    files: "Three patient files. One of them may be yours.",
    keys: "Where the keys hang.",
    phono: "A record left playing.",
    ledger: "What has been given to whom. You need light.",
    go_Lab_Hall1: "Stairs down to the lower floor.",
    go_Lab_Classroom1: "Chained doors, for staff and named patients.",
    trolley: "A trolley left in a hurry.",
    go_Hall1_Basement: "Somewhere very cold.",
    bottles: "Three remedies, only one of them safe.",
    table: "A table with straps.",
    drawer: "A cold drawer with your name on it.",
    go_Basement_GeneralShop: "A door held open, toward the way out.",
    doors: "Three doors with no labels.",
    aske: "The superintendent himself."
  },
  arrivals: {
    "Night Orderly": "Rubber soles, a starched tunic, and a voice telling you gently to get back into bed.",
    "Former Patient": "A patient in a torn gown steps out, barefoot, and tilts their head at you.",
    "The Night Shift": "A lamp comes along on its own, and a moment later you can make out the nurse who is holding it.",
    "The Borrower": "The sleepers breathe in. Something uses the breath to stand up."
  },
  figures: { HiredGun: 2, Cultist: 1, Ghost: 1, Lloigor: 1 },
  tokens: ['Search', 'Interact', 'Explore', 'Person', 'Clue'],
  // Each game one answer is true for each sign. Players are shown it in private; one of them is shown a false one.
  random: { chart: ['left', 'middle', 'right'], dose: ['amber', 'blue', 'clear'], way: ['bell', 'water', 'stairs'] },

  tiles: {
    Bedroom2:     { x: 0, y: 0, r: 0, floor: 'wood', decor: [['cot', .28, .5], ['cot', .75, .5], ['lamp', .9, .2]] },
    InteriorHall: { x: 7, y: 0, r: 0, floor: 'marble', decor: [['lamp', .5, .15]] },
    Office:       { x: 14, y: 0, r: 180, floor: 'darkwood', decor: [['desk', .45, .5], ['shelf', .88, .5]] },
    Study:        { x: 14, y: 0, r: 0, floor: 'marble', decor: [['mirror', .5, .2], ['teatable', .5, .65]] },
    Lab:          { x: 7, y: -10.5, r: 180, floor: 'stone', decor: [['cabinet', .5, .2], ['desk', .5, .6], ['pipes', .5, .85]] },
    Hall1:        { x: 10.5, y: -7, r: 270, floor: 'marble', decor: [['footprints', .5, .5]] },
    Classroom1:   { x: 0, y: -10.5, r: 0, floor: 'marble', decor: [['cot', .5, .5], ['lamp', .5, .15], ['cabinet', .5, .85]] },
    Basement:     { x: 10.5, y: -17.5, r: 90, floor: 'metal', decor: [['cot', .3, .4], ['cot', .7, .4], ['puddle', .5, .8]] },
    GeneralShop:  { x: 14, y: -10.5, r: 90, floor: 'stone', decor: [['cabinet', .5, .3], ['table', .5, .65]] }
  },

  loadout: ['sedatives', 'medical_textbook', 'candles', 'lucky_rabbits_foot', 'bandages'],
  spell: 'feed_the_mind',
  itemCards: {'Your file': 'incriminating_evidence', 'Their belongings': 'circumstantial_evidence'},
  intro: [
    {"title": "Admitted", "text": "A starched sheet. A tin cup. A window with its bars painted white, as if that made them something else.\n\nAt the foot of the bed a card says VOLUNTARY, and beneath it is a signature. The hand is unmistakably your own. You have no memory of writing it."},
    {"voice": "The lamps are turned down. The night orderlies walk without speaking, and the others on the ward are only pretending to sleep.\n\nSomething brought you here. Find out what it was, and leave.", "title": "Night rounds", "text": "The lamps are turned down. The night orderlies walk without speaking, and the others on the ward are only pretending to sleep.\n\nFind out why you came here, and leave.\n\nFrom time to time each of you will be shown something in private. Compare notes. Not every pair of eyes can be trusted."}
  ],
  start: { tile: 'Bedroom2', objective: 'Find your own file.' },
  win: 'out',
  lose: 'admitted',

  reveals: {
    Bedroom2: { text: 'Ward Nine. A row of beds, one of them empty and still made up with a name card turned to the wall.', things: [['tam', 'person', 'Mr. Tam', 'tam'], ['lockers', 'search', 'Bed lockers']] },
    InteriorHall: { text: 'The long corridor. The nurse\'s station has a lamp, a bell and a woman who does not look up.', things: [['nurse', 'person', 'Night nurse', 'nurse']] },
    Office: { text: 'The registrar\'s office. Three files have been left out side by side.', things: [['files', 'interact', 'Three files'], ['keys', 'search', 'Key board']], moment: 'chart' },
    Study: { text: 'A chair, a mirror that is a window, and a phonograph still turning.', things: [['phono', 'search', 'Phonograph']] },
    Lab: { text: 'Behind the linen press, a room the floor plan leaves out.', things: [['ledger', 'search', 'Dosing ledger']], spawn: [{ type: 'HiredGun', name: 'Night Orderly' }] },
    Hall1: { text: 'The lower corridor. Wet footprints go one way only.', things: [['trolley', 'search', 'Laundry trolley']] },
    Classroom1: { text: 'A tiled theatre with one table and many seats, all recently used.', things: [['bottles', 'interact', 'Three bottles'], ['table', 'search', 'The table']], moment: 'dose' },
    Basement: { text: 'Cold drawers. One of them has your name on it, in chalk.', things: [['drawer', 'interact', 'Your drawer']], spawn: [{ type: 'Cultist', name: 'Former Patient' }] },
    GeneralShop: { text: 'The dispensary at the end of the building. Past it, three doors, and somewhere beyond one of them, night air.', things: [['doors', 'interact', 'Three doors'], ['aske', 'person', 'Dr. Aske', 'aske']], moment: 'way', objective: 'Get out.' }
  },

  exits: [
    ['Bedroom2', 'InteriorHall', 'Ward door', 'It is not locked. That is somehow worse.'],
    ['InteriorHall', 'Office', 'Registrar', 'The blind is down.'],
    ['InteriorHall', 'Study', 'Observation', 'Music, very slow.'],
    ['InteriorHall', 'Lab', 'Linen press', 'The shelves swing.'],
    ['Lab', 'Hall1', 'Back stair', 'Cold rises to meet you.'],
    ['Lab', 'Classroom1', 'Double doors', 'They flap shut behind you.', { need: 'item:Your file', locked: 'Chained. A card reads STAFF AND NAMED PATIENTS. You would need to be able to name yourself.' }],
    ['Hall1', 'Basement', 'Steel door', 'Frost on the handle.'],
    ['Basement', 'GeneralShop', 'Porter\'s door', 'Somebody has wedged it open for you.']
  ],

  puzzles: {
    ledger: { type: 'gas', title: 'The lab lamps', text: 'Get the lamps going and read the ledger.',
      solved: [{ say: 'Every patient who took the remedy stopped dreaming. Something else started using the dreams.' }, { flag: 'remedy' }, { clue: 1 }, { remove: 'ledger' }] }
  },

  nodes: {
    lockers: { title: 'Bed lockers', text: 'Small tin doors.', do: [{ say: 'Your own shoes and coat, and something in the pocket.' }, { card: 'lucky_cigarette_case' }, { remove: 'lockers' }] },
    keys: { title: 'Key board', text: 'Hooks, mostly empty.', test: { skill: 'Observation' },
      pass: [{ say: 'A key tagged DISPENSARY, and a wrench someone forgot.' }, { card: 'wrench' }, { clue: 1 }, { remove: 'keys' }],
      fail: [{ say: 'The board rattles. Footsteps pause.' }] },
    files: { title: 'Three files', text: 'Each has a photograph torn out. Which is yours? Think of what you were shown.', buttons: [
      { label: 'The left file', do: [{ node: 'fleft' }] }, { label: 'The middle file', do: [{ node: 'fmid' }] }, { label: 'The right file', do: [{ node: 'fright' }] } ] },
    fleft:  { title: 'The left file', text: 'You open it.', do: [{ item: 'Your file', if: 'chart:left' }, { say: 'It is you, in your own words: you came to find your friends.', if: 'chart:left' }, { remove: 'files', if: 'chart:left' }, { say: 'It is someone who did not leave. Reading it costs you.', if: '!chart:left' }, { harm: { horror: 1 }, if: '!chart:left' }] },
    fmid:   { title: 'The middle file', text: 'You open it.', do: [{ item: 'Your file', if: 'chart:middle' }, { say: 'It is you, in your own words: you came to find your friends.', if: 'chart:middle' }, { remove: 'files', if: 'chart:middle' }, { say: 'It is someone who did not leave. Reading it costs you.', if: '!chart:middle' }, { harm: { horror: 1 }, if: '!chart:middle' }] },
    fright: { title: 'The right file', text: 'You open it.', do: [{ item: 'Your file', if: 'chart:right' }, { say: 'It is you, in your own words: you came to find your friends.', if: 'chart:right' }, { remove: 'files', if: 'chart:right' }, { say: 'It is someone who did not leave. Reading it costs you.', if: '!chart:right' }, { harm: { horror: 1 }, if: '!chart:right' }] },
    phono: { title: 'Phonograph', text: 'You lift the needle and set it back.', test: { skill: 'Will' },
      pass: [{ say: 'Your own voice: "If you are hearing this, do not let them give you the wrong bottle."' }, { clue: 1 }, { remove: 'phono' }],
      fail: [{ say: 'The voice tells you to sit down, and you do.' }, { harm: { horror: 1 } }] },
    ledger: { title: 'Dosing ledger', text: 'Names down the side, nights across the top, and not enough light to read them by.', do: [{ puzzle: 'ledger' }] },
    trolley: { title: 'Laundry trolley', text: 'Heavy.', do: [{ say: 'Under the sheets, a length of pipe.' }, { card: 'lead_pipe' }, { remove: 'trolley' }] },
    table: { title: 'The table', text: 'Leather straps.', test: { skill: 'Observation' },
      pass: [{ say: 'Scratched in the leather: DRINK IT AWAKE.' }, { clue: 1 }, { remove: 'table' }],
      fail: [{ say: 'You find yourself measuring it against your height.' }, { harm: { horror: 1 } }] },
    bottles: { title: 'Three bottles', text: 'One clears the head. The others do not. Who trusts what they saw?', buttons: [
      { label: 'The amber bottle', do: [{ node: 'bamber' }] }, { label: 'The blue bottle', do: [{ node: 'bblue' }] }, { label: 'The clear bottle', do: [{ node: 'bclear' }] } ] },
    bamber: { title: 'Amber', text: 'You all take a swallow.', do: [{ say: 'The fog lifts. You remember the ward round, and who was missing.', if: 'dose:amber' }, { flag: 'lucid', if: 'dose:amber' }, { heal: 1, if: 'dose:amber' }, { say: 'The room lengthens.', if: '!dose:amber' }, { harmAll: { horror: 1 }, if: '!dose:amber' }, { remove: 'bottles', if: 'dose:amber' }] },
    bblue:  { title: 'Blue', text: 'You all take a swallow.', do: [{ say: 'The fog lifts. You remember the ward round, and who was missing.', if: 'dose:blue' }, { flag: 'lucid', if: 'dose:blue' }, { heal: 1, if: 'dose:blue' }, { say: 'The room lengthens.', if: '!dose:blue' }, { harmAll: { horror: 1 }, if: '!dose:blue' }, { remove: 'bottles', if: 'dose:blue' }] },
    bclear: { title: 'Clear', text: 'You all take a swallow.', do: [{ say: 'The fog lifts. You remember the ward round, and who was missing.', if: 'dose:clear' }, { flag: 'lucid', if: 'dose:clear' }, { heal: 1, if: 'dose:clear' }, { say: 'The room lengthens.', if: '!dose:clear' }, { harmAll: { horror: 1 }, if: '!dose:clear' }, { remove: 'bottles', if: 'dose:clear' }] },
    drawer: { title: 'Your drawer', text: 'Long enough for you.', test: { skill: 'Will' },
      pass: [{ say: 'Inside, only a bundle: your friends\' belongings, and a note: "All three went down. Only you came up."', if: 'item:Your file' }, { say: 'Inside, only a bundle: three strangers\' belongings, and a note in your own hand: "All three went down. Only you came up."', if: '!item:Your file' }, { item: 'Their belongings' }, { remove: 'drawer' }],
      fail: [{ say: 'You very nearly climb in.' }, { harm: { horror: 1 } }] },
    doors: { title: 'Three doors', text: 'No labels. What did you see?', buttons: [
      { label: 'Where the bell rings', do: [{ node: 'dbell' }] }, { label: 'Where water drips', do: [{ node: 'dwater' }] }, { label: 'The narrow stairs', do: [{ node: 'dstairs' }] }, { label: 'Not yet', do: [] } ] },
    dbell:   { title: 'The bell', text: 'You pull it open.', do: [{ node: 'leave', if: 'way:bell' }, { say: 'The ward again. You are back at your own bed, more tired than before.', if: '!way:bell' }, { harmAll: { horror: 1 }, if: '!way:bell' }, { spawn: { type: 'Ghost', name: 'The Night Shift' }, if: '!way:bell' }] },
    dwater:  { title: 'The water', text: 'You pull it open.', do: [{ node: 'leave', if: 'way:water' }, { say: 'The ward again. You are back at your own bed, more tired than before.', if: '!way:water' }, { harmAll: { horror: 1 }, if: '!way:water' }, { spawn: { type: 'Ghost', name: 'The Night Shift' }, if: '!way:water' }] },
    dstairs: { title: 'The stairs', text: 'You pull it open.', do: [{ node: 'leave', if: 'way:stairs' }, { say: 'The ward again. You are back at your own bed, more tired than before.', if: '!way:stairs' }, { harmAll: { horror: 1 }, if: '!way:stairs' }, { spawn: { type: 'Ghost', name: 'The Night Shift' }, if: '!way:stairs' }] },
    leave: { title: 'Night air', text: 'The garden, the wall, the road. Do you go now?', buttons: [
      { label: 'Go, and take the others', if: 'lucid', do: [{ end: 'all' }] },
      { label: 'Go', do: [{ end: 'out' }] } ] }
  },

  people: {
    tam: { name: 'Mr. Tam', role: 'Bed six', portrait: 'tam', greet: '"You again. You asked me to remind you: you are not ill."',
      topics: [
        { id: 'friends', ask: 'Did I come here with anyone?', reply: '"You did not come with anyone. You came after three."' },
        { id: 'night', ask: 'What happens at night?', test: { skill: 'Influence' },
          pass: { reply: '"They give us a remedy and then something sits on our chests and borrows us."', do: [{ clue: 1 }, { flag: 'remedy' }] },
          fail: { reply: 'He pulls the sheet up to his eyes.' } }
      ] },
    nurse: { name: 'Sister Coyle', role: 'Night nurse', portrait: 'coyle', greet: '"Back to bed."',
      topics: [
        { id: 'water', ask: 'Just a cup of water.', reply: 'She goes to fetch it, and leaves the lamp and the drawer.', do: [{ say: 'In the drawer, dressings. ~ One investigator may discard 1 facedown Damage card, and take 1 off their total in the Bag.' }] },
        { id: 'truth', if: 'remedy', ask: 'You know this is wrong.', test: { skill: 'Influence' },
          pass: { reply: 'Her hands stop. "The doctor says they are resting." She does not believe it, and tells you about the linen press that swings.', do: [{ clue: 1 }, { flag: 'coyle' }] },
          fail: { reply: 'She rings the bell.', do: [{ spawn: { type: 'HiredGun', name: 'Night Orderly' } }] } }
      ] },
    aske: { name: 'Dr. Aske', role: 'Superintendent', portrait: 'aske', greet: '"You came up so well. Most do not. Would you like to sit down and tell me what you saw?"',
      topics: [
        { id: 'what', ask: 'What are you doing to the patients?', reply: '"I took away their bad dreams. Something was grateful for the vacancy."', do: [{ clue: 1 }] },
        { id: 'stop', if: 'remedy', ask: 'Stop the remedy.', test: { skill: 'Will' },
          pass: { reply: 'He reads your face for a long time and begins, slowly, to pour the bottles away.', do: [{ flag: 'lucid' }] },
          fail: { reply: '"You are overwrought."', do: [{ harm: { horror: 1 } }] } }
      ] }
  },

  moments: {
    chart: { title: 'A photograph', text: '', visions: 'chart', options: [
      { id: 'left', sign: 'For a moment you see your own face tucked into the LEFT file.' },
      { id: 'middle', sign: 'For a moment you see your own face tucked into the MIDDLE file.' },
      { id: 'right', sign: 'For a moment you see your own face tucked into the RIGHT file.' } ] },
    dose: { title: 'A steady hand', text: '', visions: 'dose', options: [
      { id: 'amber', sign: 'You remember pouring from the AMBER bottle, and waking clear.' },
      { id: 'blue', sign: 'You remember pouring from the BLUE bottle, and waking clear.' },
      { id: 'clear', sign: 'You remember pouring from the CLEAR bottle, and waking clear.' } ] },
    way: { title: 'The way out', text: '', visions: 'way', options: [
      { id: 'bell', sign: 'You remember leaving toward the sound of a BELL.' },
      { id: 'water', sign: 'You remember leaving toward DRIPPING WATER.' },
      { id: 'stairs', sign: 'You remember leaving by the NARROW STAIRS.' } ] }
  },

  clock: [
    { at: 3, title: 'First round', text: 'Lamps move along the corridor, stopping at each door to look in.', check: { who: 'all', skill: 'Agility', actions: 1 } },
    { at: 7, title: 'A sweet smell', text: 'Something medicinal is breathing out of the vents, sweet as boiled pears.', check: { who: 'all', skill: 'Will', horror: 1 } },
    { at: 10, title: 'Something sits', text: 'Every sleeper on the ward begins to breathe in time, and something settles on all their chests at once.', effects: [{ spawn: { type: 'Lloigor', name: 'The Borrower', tile: 'InteriorHall' } }] },
    { at: -1, title: 'Morning medicine', text: 'The trolley is being loaded. Glass chinks against glass, and someone is humming as they count.' }
  ],

  events: [
    { id: 'bell', title: 'The night bell', text: 'A bell rings twice and stops. Someone has found your empty bed.', effects: [{ spawn: { type: 'HiredGun', name: 'Night Orderly', tile: 'InteriorHall' } }] },
    { id: 'face', title: 'A face at the hatch', text: 'The little hatch slides back. It is someone you know, and they are smiling.', check: { who: 'one', pick: 'Whose face?', skill: 'Will', horror: 1 } },
    { id: 'lapse', title: 'Lost time', text: 'You are holding something, your feet are cold, and you cannot say why.', check: { who: 'one', pick: 'Who lost a minute?', skill: 'Lore', horror: 1, gain: 1 } },
    { id: 'pipes', title: 'The pipes knock', text: 'Somebody, somewhere, is knocking on the pipes in a pattern. They mean to be understood.', check: { who: 'all', skill: 'Observation', gain: 1 } },
    { id: 'chill', title: 'A window bangs', text: 'It flies open, and the cold floods across the floor to your bare ankles.', check: { who: 'some', pick: 'Who is barefoot?', skill: 'Strength', damage: 1 } },
    { id: 'lull', title: 'Quiet hours', text: 'For once, only snoring. It is the most ordinary sound in the world.' }
  ],

  monsterText: {
    HiredGun: { move: 'walks 1 space to keep the nearest investigator in sight.', attacks: [{ text: 'A dart gun coughs. The needle is very long.', damage: 2, horror: 1, skill: 'Agility' }, { text: 'A weighted strap across your back.', damage: 2, horror: 0, skill: 'Strength' }], horror: [{ text: '"Back to bed," in a voice with nobody behind it.', amount: 1, skill: 'Will' }], evade: 'You slip behind a screen while the lamp turns.' },
    Cultist: { move: 'shuffles 1 space toward the nearest investigator, barefoot.', attacks: [{ text: 'A spoon, ground to a point.', damage: 2, horror: 0, skill: 'Agility' }, { text: 'Both hands close on your wrist and will not open.', damage: 1, horror: 1, skill: 'Strength' }], horror: [{ text: 'They know your name, and you do not know theirs.', amount: 1, skill: 'Will' }], evade: 'They stop to straighten a sheet.' }
  },

  // Secret goals for investigators who go Insane, written for this story.
  madness: [
    {"id": "admit", "title": "Voluntary", "text": "You signed because you are ill. You were right to sign. You win only if nobody leaves and the morning trolley finds you all.", "check": ["end:admitted"]},
    {"id":"aske","title":"The good doctor","text":"Doctor Aske has been very kind to you. You win only if you speak with him, and you leave without taking the others.","check":["did:aske","end:out"],"can":["revealed:GeneralShop","left:aske"]},
    {"id":"drawer","title":"Your own drawer","text":"You have to see whether you are already in it. You win only if you open your drawer yourself, and you all get out.","check":["did:drawer","won"],"can":["revealed:Basement","left:drawer"]},
    {"id":"bundle","title":"All that is left","text":"Something in your drawer belongs to people you cannot quite remember. Nobody else may carry it. You win only if it is in your hands when the story ends.","check":["holds:Their belongings"],"can":["revealed:Basement","!item:Their belongings"],"solo":false},
    {"id": "closed", "title": "Board it up", "text": "Getting out is not enough. This place has to die. You win only if the sanatorium is shut down for good.", "check": ["end:closed"]},
    {"id": "bedside", "title": "Lights out", "text": "It is safest in your own bed. You win only if your figure is back in Ward Nine when the story ends.", "ask": "Is {name}'s figure in Ward Nine (Bedroom 2)?"}
  ],
  variants: [{"from": "all", "if": ["remedy"], "to": "closed"}],
  endings: {
    closed: {"win": true, "title": "Struck off", "text": "At the gate you turn and count the windows, one by one, until you are certain that every bed behind them is empty.\n\nYou know what was in the bottles, and you say so, to anyone who will listen. Within the month there are boards across the windows of the sanatorium, and nobody sleeps there again."},
    all: {"win": true, "title": "Discharged", "text": "By dawn there is a line of people in nightclothes on the road to town, holding hands, and wide awake.\n\nNobody at the police station believes a word. It hardly matters. You are all outside, you all know your own names, and you do not intend to close your eyes."},
    out: {"win": true, "title": "Over the wall", "text": "You are over the wall and in the wet grass, breathing real air in great gulps.\n\nYou do not look back until the road. When you do, one window is still lit, and a lamp is moving slowly from bed to bed, to bed, to bed."},
    admitted: {"win": false, "title": "Voluntary", "text": "The morning trolley rattles in. The doctor is kind, and has a pen ready.\n\nYou have had a restless night, he says, full of strange ideas. You agree that you have. You sign again where he shows you, in a very steady hand."},
    fallen: {"win": false, "title": "Resting", "text": "Doctor Aske is pleased to report that the patients of Ward Nine are all much calmer.\n\nThey sleep soundly. They do not dream at all. Something else is doing that for them, now, and it is very grateful for the room."}
  }
});
