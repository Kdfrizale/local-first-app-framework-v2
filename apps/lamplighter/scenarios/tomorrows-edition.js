// SPOILERS. Original scenario. Format is documented in README.md.
(globalThis.SCENARIOS = globalThis.SCENARIOS || []).push({
  id: 'tomorrows-edition',
  title: 'Tomorrow\'s Edition',
  teaser: 'The evening paper is dated tomorrow. It reports your deaths, names the house and the hour, and says one of you did it.',
  length: '90 minutes',
  difficulty: 'Intermediate',
  sets: ['base', 'soa'],
  sound: 'gaslamp',
  rounds: { standard: 14, relaxed: 17 },
  intros: {
    quill: "The landlady, holding the same paper you have.",
    mat: "Another edition, just pushed through the door.",
    go_EntryHall_HallStairs: "Up toward the smell of gas.",
    go_EntryHall_DiningRoom: "Where supper was laid.",
    go_EntryHall_Study: "A back room with somebody at a typewriter.",
    hooks: "The house keys hang here, or used to.",
    go_HallStairs_Bedroom1: "The lodger's room, where the hissing is.",
    go_HallStairs_Attic: "A ladder up into the roof.",
    mantel: "A loud clock, running fast.",
    supper: "A meal nobody has touched.",
    go_DiningRoom_Basement: "A locked door down to the cellar, with a thumping beyond.",
    crale: "A reporter who knows a great deal about tonight.",
    copy: "What has been typed in this room.",
    varney: "A man in his shirtsleeves, lying on the floor.",
    window: "The gas is on and the window will not open.",
    coat: "His pockets may say what he has been doing.",
    files: "Old editions, bundled by night.",
    hatbox: "A box with a reporter's name on it, wedged behind others.",
    cases: "The printer's metal letters.",
    go_Basement_PrintingPress: "Toward the machine that is shaking the floor.",
    press: "Where tomorrow is being printed."
  },
  arrivals: {
    "A Subscriber": "Newspapers slide from the stacks. Somebody very thin and very faded has been reading up there.",
    "Compositor": "A compositor looks up from the type, inked to the elbows, and reaches for something heavy.",
    "Night Foreman": "The foreman takes the pencil from behind their ear and tells you this floor is staff only.",
    "Night Compositor": "Another leather apron steps out of the dark by the press, without a word.",
    "News Vendor": "A vendor with an empty satchel stands in the doorway, crying a headline with your name in it.",
    "The Stop Press": "A thin tittering, high up, and the loose sheets on the floor all lift at once."
  },
  figures: { Cultist: 3, Ghost: 1, StarVampire: 1 },
  tokens: ['Search', 'Interact', 'Explore', 'Person', 'Clue'],

  tiles: {
    EntryHall:     { x: 0,    y: 0,    r: 0,   floor: 'darkwood', decor: [['lamp', .2, .3], ['coats', .8, .4]] },
    HallStairs:    { x: 7,    y: 0,    r: 0,   floor: 'wood',     decor: [['coats', .25, .35]] },
    DiningRoom:    { x: 3.5,  y: 0,    r: 90,  sound: 'fire', floor: 'carpet', decor: [['table', .5, .55], ['fireplace', .5, .12]] },
    Study:         { x: 10.5, y: -7,   r: 180, floor: 'darkwood', decor: [['desk', .35, .5], ['shelf', .82, .5]] },
    Bedroom1:      { x: 14,   y: -7,   r: 90,  floor: 'wood',     decor: [['cot', .35, .5], ['lamp', .8, .3]] },
    Attic:         { x: 17.5, y: 7,    r: 270, floor: 'wood',     decor: [['crate', .25, .35], ['shelf', .75, .7], ['crate', .7, .25]] },
    Basement:      { x: 3.5,  y: 14,   r: 0,   floor: 'stone',    decor: [['crate', .3, .4], ['barrel', .75, .6], ['shelf', .5, .15]] },
    PrintingPress: { x: 10.5, y: 10.5, r: 0,   sound: 'engine', floor: 'stone', decor: [['winch', .4, .5], ['desk', .78, .5]] }
  },

  loadout: ['38_revolver', 'crowbar', 'bullseye_lantern', 'pocket_watch', 'magnifying_glass'],
  spell: 'instill_bravery',
  itemCards: { 'Cellar key': 'old_keys', 'The paid notice': 'incriminating_evidence', 'Crale\'s notebook': 'old_journal' },

  intro: [
    { title: 'The evening paper', text: 'At seven o\'clock a boy sells you the evening paper on the corner of Orrery Street. You are nearly past him before you see the date. It is tomorrow\'s.\n\nDEATHS AT NUMBER FOURTEEN. Police say nobody broke in, and that one of the callers did it. The names printed beneath are yours.' },
    { title: 'By our staff reporter', text: 'The column is signed E. Crale. It gives the house, the hour, a little before the milk is left, and the first to die: a lodger, Mr. Varney, by gas, in an upstairs room.\n\nYou could walk away. The paper says that you did not. Number fourteen is just across the road, and its door is on the latch.' }
  ],
  start: { tile: 'EntryHall', objective: 'Find Mr. Varney before the paper does.' },
  win: 'retracted',
  lose: 'extra',

  reveals: {
    EntryHall: { text: 'A narrow hall, a hat stand, one gas jet turned low. A woman in a shawl holds another copy of your paper, and is reading it very slowly.', things: [['quill', 'person', 'The landlady', 'quill'], ['mat', 'search', 'Paper on the mat']] },
    HallStairs: { text: 'The stairs. A row of hooks with keys on them, and over everything, faintly, the smell of gas.', things: [['hooks', 'search', 'Key hooks']] },
    DiningRoom: { text: 'Supper is still laid and nobody has eaten it. The clock on the mantel ticks much louder than it should.', things: [['mantel', 'interact', 'The mantel clock'], ['supper', 'search', 'Supper table']] },
    Study: { text: 'A back room with a typewriter, a green lamp and a chair pushed back. The chair is warm. A woman sits in it who was not there when you opened the door.', things: [['crale', 'person', 'The reporter', 'crale'], ['copy', 'search', 'Her typed copy']] },
    Bedroom1: { text: 'The lodger\'s room. The gas is hissing, the window is painted shut and a man in his shirtsleeves lies beside the bed.', things: [['varney', 'person', 'Mr. Varney', 'varney'], ['window', 'interact', 'Window and gas tap'], ['coat', 'search', 'His coat']] },
    Attic: { text: 'Under the roof, bundles of old newspapers reach the rafters, each tied with string and labelled by the night.', things: [['files', 'search', 'Back numbers'], ['hatbox', 'search', 'A reporter\'s box']], spawn: [{ type: 'Ghost', name: 'A Subscriber' }] },
    Basement: { text: 'The cellar. Cases of metal type, reams of blank paper, and the floor trembling with something heavy at work next door.', things: [['cases', 'search', 'Type cases']], spawn: [{ type: 'Cultist', name: 'Compositor' }] },
    PrintingPress: { text: 'A printing press runs by itself in the dark, stacking tomorrow neatly on the flagstones. Its last page is still in the works.', things: [['press', 'interact', 'The press']], objective: 'Take the last page and set it yourselves.', spawn: [{ type: 'Cultist', name: 'Night Foreman', extraPerHero: 1 }] }
  },

  exits: [
    ['EntryHall', 'HallStairs', 'The stairs', 'Each step complains, and the gas grows stronger.'],
    ['EntryHall', 'DiningRoom', 'Dining room', 'Cutlery, a cold joint, and a ticking you could hear from here.'],
    ['EntryHall', 'Study', 'Back study', 'Behind the door, someone is typing. It stops.'],
    ['HallStairs', 'Bedroom1', 'Lodger\'s door', 'The handle is greasy with ink.'],
    ['HallStairs', 'Attic', 'Attic ladder', 'Old paper rustles above you.'],
    ['DiningRoom', 'Basement', 'Cellar door', 'The key turns, and the thumping gets louder.', { need: 'item:Cellar key', locked: 'The cellar door is locked. The landlady keeps the house keys, or used to hang them on the stairs.' }],
    ['Basement', 'PrintingPress', 'Press room', 'You push through a curtain of hanging proofs.']
  ],

  puzzles: {
    hatbox: { type: 'crates', title: 'The attic stack', text: 'Shift the boxes until that one reaches the hatch.', how: 'Slide the boxes, only along their length, until the gold one reaches the hatch. Tap a box, then a lit square.', exit: 'Hatch',
      solved: [{ item: 'Crale\'s notebook' }, { say: 'Her notebook. The last entry reads: "The press favours whoever has found out the most. Carry this and it will favour you a little more." STOP PRESS: MISSING NOTEBOOK FOUND.' }, { remove: 'hatbox' }] }
  },

  nodes: {
    mat: { title: 'The paper on the mat', text: 'Fresh, and still tacky.', do: [{ say: 'Your names again, in the same order. Under them, in small type: "Continued when read."' }, { clue: 1 }, { remove: 'mat' }] },
    hooks: { title: 'Key hooks', text: 'Most of the labels have faded.', test: { skill: 'Observation' },
      pass: [{ item: 'Cellar key' }, { remove: 'hooks' }],
      fail: [{ say: 'Keys for rooms that the house does not seem to have. Look again when your eyes have settled.' }] },
    mantel: { title: 'The mantel clock', text: 'The paper gives an hour. This clock is hurrying toward it.', test: { skill: 'Lore' },
      pass: [{ say: 'You stop the pendulum and hold it until it gives up. STOP PRESS: HOUR OF TRAGEDY NOT YET KNOWN.' }, { flag: 'stopped' }, { delay: 2 }, { remove: 'mantel' }],
      fail: [{ say: 'The pendulum swings straight through your fingers.' }, { harm: { horror: 1 } }] },
    supper: { title: 'Supper table', text: 'Places are laid for you.', do: [{ say: 'Beside your plate, something a careful host might leave for a guest who was going to need it.' }, { card: 'bandages' }, { remove: 'supper' }] },
    copy: { title: 'Her typed copy', text: 'Page after page, with her corrections in blue pencil.', test: { skill: 'Lore' },
      pass: [{ say: 'Across the top of every sheet: NOTHING IS NEWS UNTIL IT IS READ. You begin to see how the paper works.' }, { flag: 'rule' }, { clue: 1 }, { remove: 'copy' }],
      fail: [{ say: 'The words crawl when you try to hold them still.' }] },
    window: { title: 'Window and gas tap', text: 'The room swims.', buttons: [
      { label: 'Break the window', if: '!dead', do: [{ node: 'smash' }] },
      { label: 'Stand in the doorway', if: 'dead', do: [{ say: 'There is nothing left to do for him. The tap turns easily now.' }, { remove: 'window' }] },
      { label: 'Leave it', do: [] } ] },
    smash: { title: 'Break the window', text: 'The frame is painted shut.', test: { skill: 'Strength' },
      pass: [{ flag: 'saved' }, { say: 'Glass, cold air, a cough. He breathes. Downstairs the front door, which you closed behind you, swings wide to let in the draught. STOP PRESS: LODGER SURVIVES. KILLER NOW INSIDE NUMBER FOURTEEN.' }, { spawn: { type: 'StarVampire', name: 'The Stop Press', tile: 'EntryHall' } }, { remove: 'window' }],
      fail: [{ say: 'The pane holds, and you take a lungful.' }, { harm: { damage: 1 } }] },
    coat: { title: 'His coat', text: 'A decent coat, lately brushed.', test: { skill: 'Observation' },
      pass: [{ item: 'The paid notice' }, { say: 'A receipt from a newspaper counter, dated a week ago: PAID, ONE NOTICE, FRONT PAGE, NAMES TO FOLLOW. It is made out to A. Varney.' }, { flag: 'buyer' }, { clue: 1 }, { remove: 'coat' }],
      fail: [{ say: 'Tobacco, a comb, lining. Try the other pocket.' }] },
    files: { title: 'Back numbers', text: 'The top bundle is dated a year ago tonight.', do: [{ morgue: true }, { clue: 1 }, { remove: 'files' }] },
    hatbox: { title: 'A reporter\'s box', text: 'E. CRALE is inked on one box, at the very back of a jammed stack.', do: [{ puzzle: 'hatbox' }] },
    cases: { title: 'Type cases', text: 'Thousands of letters, each the wrong way round.', do: [{ say: 'Somebody has left a dagger among the capitals, its blade black with ink.' }, { card: 'ritual_dagger' }, { remove: 'cases' }] },
    press: { title: 'The press', text: 'The last page sits in its iron frame, going round.', buttons: [
      { label: 'Haul out the frame', if: '!forme', do: [{ node: 'forme' }] },
      { label: 'Set the last page', if: 'forme', do: [{ edition: true }] },
      { label: 'Step back', do: [] } ] },
    forme: { title: 'Haul out the frame', text: 'It does not mean to let go.', test: { skill: 'Strength' },
      pass: [{ flag: 'forme' }, { say: 'The frame comes free in a spray of ink. The page in it is entirely blank. STOP PRESS: LAST PAGE AWAITS COPY. Use the press again when you are ready to write it.' }],
      fail: [{ say: 'The rollers catch your sleeve.' }, { harm: { damage: 1 } }] }
  },

  people: {
    quill: { name: 'Mrs. Quill', role: 'Landlady', portrait: 'nell', greet: '"It says here you come to the door. It says I let you in. I don\'t remember doing it."',
      topics: [
        { id: 'crale', ask: 'Who is E. Crale?', reply: '"She had the back study. We buried her a year ago tonight. I still hear the machine."', do: [{ clue: 1 }] },
        { id: 'varney', ask: 'Where is Mr. Varney?', reply: '"Upstairs. Came in pleased with himself and said he was not to be disturbed till morning."' },
        { id: 'key', if: ['revealed:DiningRoom', '!item:Cellar key'], ask: 'We need the cellar key.', test: { skill: 'Influence' },
          pass: { reply: '"If it stops that thumping, take it."', do: [{ item: 'Cellar key' }] },
          fail: { reply: '"It isn\'t mine to lend to people in the newspaper." You might try the hooks on the stairs.' } }
      ] },
    crale: { name: 'Edith Crale', role: 'Staff reporter, deceased', portrait: 'marlowe', greet: '"I\'m a year dead and still filing. Don\'t look at me like that. Somebody has to."',
      topics: [
        { id: 'who', ask: 'You wrote that one of us did it.', reply: '"I write what is handed in. That was handed in, and paid for."', do: [{ clue: 1 }] },
        { id: 'stop', ask: 'How do we stop the paper?', reply: '"Take the last page out of my old press and set your own. It will not set a line it can\'t make true. It likes a writer who has done some finding out."' },
        { id: 'how', ask: 'How can a paper know what has not happened?', test: { skill: 'Influence' },
          pass: { reply: '"Because people read it. Did you think ink could do anything by itself? Nothing unread has ever happened."', do: [{ flag: 'rule' }] },
          fail: { reply: '"Read your paper," she says, and goes back to typing.' } },
        { id: 'buyer', ask: 'Show her the receipt. Who paid?', if: 'item:The paid notice', reply: '"Varney, at my counter. He was due, you see. He bought a front page with other names on it to go in his place."', do: [{ flag: 'truth' }, { clue: 1 }] }
      ] },
    varney: { name: 'Mr. Varney', role: 'Lodger', portrait: 'ephraim', greet: 'He lies beside the bed. If he can be roused at all, it is not in this air.',
      topics: [
        { id: 'awake', ask: 'Are you all right?', if: 'saved', reply: '"You opened it. You fool. It was only ever waiting for someone to let it in to help."' },
        { id: 'why', ask: 'Why is your name first?', if: 'saved', reply: '"Because the others were meant to be instead of it," he says, and then hears himself.', do: [{ clue: 1 }] },
        { id: 'own', ask: 'Did you buy that front page?', if: ['saved', 'buyer|asked:crale:who'], test: { skill: 'Influence' },
          pass: { reply: '"I paid. Other names for mine. She said a page has to have somebody on it."', do: [{ flag: 'truth' }, { flag: 'buyer' }] },
          fail: { reply: 'His eyes slide away, and nothing comes of it.' } }
      ] }
  },

  choices: {
    ed2: { title: 'A second edition', text: 'It slides under the nearest door, folded, headline inward.', options: [
      { label: 'Read it aloud', note: 'You will learn something', do: [{ say: 'PRINTERS SEEN AT NUMBER FOURTEEN. Boots on the step, exactly as you say the words.' }, { spawn: { type: 'Cultist', name: 'Night Compositor', tile: 'EntryHall' } }], check: { who: 'one', pick: 'Who reads it aloud?', skill: 'Observation', gain: 2, text: 'Read on for what it lets slip.' } },
      { label: 'Burn it unread', do: [{ say: 'It curls and blackens. You wait for whatever it was. Nothing at all arrives.' }] } ] },
    ed3: { title: 'The late final', text: 'Another one. The ink is so wet that it drips.', options: [
      { label: 'Read it aloud', note: 'Everyone hears it', do: [{ say: 'CEILINGS FALL AT ORRERY STREET. Plaster dust begins before you reach the full stop.' }], check: { who: 'all', skill: 'Agility', damage: 1, gain: 1, text: 'Get clear.' } },
      { label: 'Feed it to the gas', do: [{ say: 'Ash. The ceiling stays where it is.' }] } ] },
    ed4: { title: 'Special edition', text: 'ONE OF THEM, says what you can see of it. The rest is folded under.', options: [
      { label: 'Read who', note: 'It may name one of you', do: [{ say: 'The column is full of small true things about every one of you, and stops just short of a name.' }], check: { who: 'one', pick: 'Who unfolds it?', skill: 'Will', horror: 2, gain: 2, text: 'You find yourself in it.' } },
      { label: 'Tear it up unread', do: [{ say: 'The pieces stay blank on the floor.' }] } ] }
  },

  clock: [
    { at: 2, title: 'The paper rewrites itself', text: 'The column in your hand has moved while you were not looking.', effects: [{ say: 'CALLERS ARRIVE AT NUMBER FOURTEEN. LODGER STILL LYING UPSTAIRS.', if: '!saved' }, { say: 'LODGER RECOVERS. CALLERS WILL NOT.', if: 'saved' }] },
    { at: 3, title: 'Something on the mat', text: 'The letter flap bangs.', effects: [{ choice: 'ed2' }] },
    { at: 5, title: 'The first death', text: 'Upstairs, the hissing changes its note.', effects: [{ say: 'DEATH AT NUMBER FOURTEEN CONFIRMED. LODGER FOUND BY GAS. OTHERS TO FOLLOW.', if: '!saved' }, { flag: 'dead', if: '!saved' }, { say: 'LODGER SPARED, say the proofs, in a tone of real disappointment.', if: 'saved' }] },
    { at: 7, title: 'The late final', text: 'The letter flap again.', effects: [{ choice: 'ed3' }] },
    { at: 10, title: 'Special edition', text: 'A boy is crying it in the street, though there is no boy.', effects: [{ choice: 'ed4' }] },
    { at: -1, title: 'The presses roll', text: 'A milk cart rattles somewhere near. Under your feet the press finds its full speed.' }
  ],

  events: [
    { id: 'boy', title: 'Paper boy', text: 'A knock, and a thin voice on the step calling headlines that have not happened yet.', effects: [{ spawn: { type: 'Cultist', name: 'News Vendor', tile: 'EntryHall' } }] },
    { id: 'ink', title: 'Ink through the ceiling', text: 'It falls in slow black drops, and where they land they spell.', check: { who: 'some', pick: 'Who looks up?', skill: 'Will', horror: 1 } },
    { id: 'obit', title: 'A short notice', text: 'On an inside page, in three neat lines, somebody you know is remembered.', check: { who: 'one', pick: 'Whose notice is it?', skill: 'Will', horror: 1, gain: 1 } },
    { id: 'gas', title: 'The gas dips', text: 'Every jet in the house sinks to a blue bead, and stays there while you hold your breath.', check: { who: 'some', pick: 'Who is on their feet in the dark?', skill: 'Agility', damage: 1 } },
    { id: 'keys', title: 'Typing', text: 'Somewhere below, keys clatter in a rush and stop, very deliberately, on one word.', check: { who: 'one', pick: 'Who listens?', skill: 'Observation', gain: 1 } },
    { id: 'lull', title: 'No news', text: 'For a full minute nothing happens to anybody. It is not worth a single line.' }
  ],

  // The blank last page: every investigator writes a line in private and only one is printed.
  edition: {
    favour: 'Crale\'s notebook',
    fail: 'extra',
    text: 'The last page is blank. Each of you will write it, alone, and the press will print one line only. It will not set a line that it cannot make true.',
    lines: [
      { id: 'nobody', text: 'NOBODY DIES AT NUMBER FOURTEEN', note: 'Only true if Mr. Varney is breathing and you have learned how the press works', need: ['saved', 'rule'], to: 'retracted' },
      { id: 'buyer', text: 'VARNEY BOUGHT THEIR DEATHS', if: 'buyer', note: 'Only true if somebody has confirmed who paid for it', need: ['truth'], to: 'retracted' },
      { id: 'culprit', text: 'THE KILLER WAS {name}', name: true, note: 'The press will always print a culprit', to: 'culprit' },
      { id: 'byline', text: '{me} REPORTS FOR THIS PAPER FROM TONIGHT', note: 'The press will always take on a writer', to: 'byline' }
    ]
  },

  monsterText: {
    Cultist: {
      move: 'walks 1 space toward the nearest investigator, holding the paper open.',
      attacks: [ { text: 'A composing stick swung like a cosh.', damage: 2, skill: 'Agility' }, { text: 'Inky fingers hold your jaw so that you must read.', damage: 1, horror: 1, skill: 'Strength' } ],
      horror: [ { text: 'The letters on their apron are your initials.', amount: 1, skill: 'Will' } ],
      evade: 'You slip by while they are proofreading.'
    },
    Ghost: {
      move: 'drifts 2 spaces toward the nearest investigator, turning pages.',
      attacks: [ { text: 'It reads your last hour aloud, close to your ear.', horror: 2, skill: 'Will' }, { text: 'Cold newsprint wraps your face.', damage: 1, horror: 1, skill: 'Agility' } ],
      horror: [ { text: 'It has been waiting a year to find out how this ends.', amount: 2, skill: 'Will' } ],
      evade: 'You walk through while it looks for its place.'
    },
    StarVampire: {
      move: 'is heard and not seen: it moves 2 spaces toward whoever is furthest from the others.',
      attacks: [ { text: 'Something you cannot see fastens on your throat.', damage: 3, skill: 'Agility' }, { text: 'You are lifted off your feet by nothing.', damage: 2, horror: 1, skill: 'Strength' } ],
      horror: [ { text: 'A tittering, and a red shape where the air has fed.', amount: 2, skill: 'Will' } ],
      evade: 'You hold your breath until the tittering passes.'
    }
  },

  madness: [
    { id: 'accused', title: 'It should be me', text: 'The paper has seen what you are. You win only if the last line printed names you as the killer.', check: ['named:me'] },
    {"id":"lastword","title":"My words or none","text":"Nobody else is fit to have the last word on this. You win only if the final line that prints is your own.","check":["printed:me"]},
    { id: 'extra', title: 'Let it run', text: 'A story this good should not be spiked. You win only if the paper comes true as first printed.', check: ['end:extra'] },
    { id: 'reader', title: 'Every edition', text: 'You must know all of it, every line. You win only if you end the night holding 3 or more Clues.', check: ['clues>=3'] },
    {"id":"writer","title":"A desk of your own","text":"You have wanted a column all your life. You win only if the paper takes you on as its new reporter.","check":["printed:me","end:byline"]},
    {"id":"lodger","title":"He paid for it","text":"Some stories need a body, and this one already has a name for it. You win only if Mr. Varney is never saved.","check":["!saved"],"can":["!saved"]},
    {"id":"notebook","title":"Her pencil","text":"The notebook belongs with someone who will use it. You win only if you hold Crale's notebook at the end, and nobody is named a killer.","check":["holds:Crale's notebook","end:retracted|byline"],"can":["revealed:Attic","!item:Crale's notebook"],"solo":false},
    {"id":"crale","title":"Her last story","text":"She should not finish alone. You win only if you speak with the reporter, and her paper stops for good.","check":["did:crale","end:retracted"],"can":["revealed:Study"]},
    {"id":"table","title":"A place laid","text":"Somebody went to trouble over that supper and you will not be rude about it. You win only if your figure is in the dining room when the night ends.","ask":"Is {name}'s figure in the Dining Room?","can":["revealed:DiningRoom"]}
  ],

  endings: {
    retracted: { win: true, title: 'Retraction', text: 'The press takes your line, thinks about it for a long moment, and prints it across the whole width of the page. Then it slows, and for the first time in a year it stops.\n\nIn the morning there is no paper at all on Orrery Street. There is only the milk, on the step of number fourteen, and someone at the door to take it in.' },
    culprit: { win: true, title: 'Police make an arrest', text: 'The press is delighted. It prints the name in letters two inches high, and the rest of you live, because the story no longer needs you dead.\n\nBy noon there are constables at the door, asking for one of you by name. There is no evidence whatever. It has been in the paper, and that will have to do.' },
    byline: { win: false, title: 'By our new reporter', text: 'The line prints cleanly. You all walk out into a grey morning, alive, and very nearly laughing.\n\nThen one of you stops, turns back, and says there is a piece to finish. The study door closes. All that winter, the rest of you buy the evening paper, and do not dare to open it.' },
    extra: { win: false, title: 'As reported', text: 'The press runs on. Nothing you have done has troubled a single letter of it.\n\nAt a little before the milk is left, number fourteen goes quiet. The evening paper is very thorough. It gives the house, the hour and the names, and says that one of them did it. Nobody is left to say which.' },
    fallen: { win: false, title: 'Stop press', text: 'There is no one left standing to argue with the column.\n\nIt runs on the front page, above the price of coal. The next night there is a fresh edition, dated the day after, with a new list of names.' }
  }
});
