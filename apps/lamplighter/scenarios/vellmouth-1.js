// SPOILERS. Night 1 of a three-night story. Format is documented in README.md.
(globalThis.SCENARIOS = globalThis.SCENARIOS || []).push({
  id: 'vellmouth-1',
  title: 'The Reading',
  teaser: 'A stranger has left you part of an estate. The will is to be read tonight, in a house the family no longer lives in.',
  length: '60 minutes',
  difficulty: 'Introductory',
  campaign: { id: 'vellmouth', chapter: 1, name: 'The Vellmouth Inheritance' },
  sets: ['base', 'btt', 'soa'],
  sound: 'gaslamp',
  rounds: { standard: 12, relaxed: 15 },
  intros: {
    abernethy: "The solicitor handling the will.",
    umbrellas: "Wet umbrellas, more than you would expect.",
    go_EntryHall_Lobby: "Where the heirs are meant to gather.",
    go_EntryHall_HallStairs: "Up the stairs, where someone is waiting.",
    piano: "An old piano with something fastened under its lid.",
    portrait: "The family, all together.",
    go_Lobby_Speakeasy: "Hollow panelling. There is something behind it.",
    go_Lobby_Library: "The family's records.",
    go_Lobby_Study: "Where the dead man worked.",
    isobel: "A young woman of the family, in mourning.",
    safe: "A wall safe with a picture where the dial should be.",
    shelves: "Generations of the family, written down.",
    desk: "Where the dead man kept his papers.",
    go_Study_Balcony: "Out over the harbour.",
    glass: "A spyglass by the rail."
  },
  arrivals: {
    "Man in a Good Coat": "A man in a very good coat sets down a glass and unbuttons one button.",
    "Hired Man": "Another good coat, and under it something that pulls the cloth out of shape.",
    "Elder Cousin": "A cousin you have never met smiles with all of their teeth and holds out both hands.",
    "Cousin Obed": "Cousin Obed comes in mopping his neck. The handkerchief is wringing wet."
  },
  figures: { Cultist: 3, HiredGun: 2 },
  tokens: ['Search', 'Interact', 'Explore', 'Person', 'Clue'],
  loadout: ['38_revolver', 'bullseye_lantern', 'fine_clothes', 'flask', 'knife'],
  spell: 'wither',
  itemCards: { 'The family ledger': 'ledger', 'The true will': 'conclusive_evidence' },

  tiles: {
    EntryHall:  { x: 0, y: 0, r: 0, floor: 'marble', decor: [['coats', .82, .5], ['table', .2, .35]] },
    Lobby:      { x: -3.5, y: -10.5, r: 90, floor: 'carpet', decor: [['sofa', .5, .25], ['piano', .6, .75]] },
    Study:      { x: 7, y: -14, r: 180, floor: 'darkwood', decor: [['desk', .5, .5], ['shelf', .1, .5]] },
    Library:    { x: 10.5, y: -7, r: 180, floor: 'darkwood', decor: [['shelf', .2, .5], ['shelf', .8, .5]] },
    HallStairs: { x: 7, y: 0, r: 0, floor: 'stairs', decor: [['stairs', .5, .5]] },
    Speakeasy:  { x: 3.5, y: -7, r: 0, floor: 'wood', decor: [['table', .3, .5], ['barrel', .8, .5]] },
    Balcony:    { x: 7, y: -17.5, r: 90, floor: 'stone', decor: [['rail', .5, .12], ['lamp', .5, .6]] }
  },

  intro: [
    {"title": "By registered post", "text": "The letter arrives by registered post, on paper gone soft with salt. Under the will of Mr. Silas Vellmouth, you are named a party to what remains of his estate.\n\nAttend in person, it says. Attendance after midnight forfeits. None of you has ever heard of him."},
    {"title": "The old town house", "text": "The solicitor meets you among furniture shrouded in dust sheets, and smiles as though you are late. On the stairs, a young woman in black watches him, as if she has seen him pocket something.\n\nFind out what you are being left, before you agree to take it."}
  ],
  start: { tile: 'EntryHall', objective: 'Hear the will, and learn what it leaves out.' },
  win: 'cousin',
  lose: 'forfeit',

  reveals: {
    EntryHall: { text: 'A front hall under sheets. A clerk\'s table with one candle and one pen.', things: [['abernethy', 'person', 'The solicitor', 'abernethy'], ['umbrellas', 'search', 'Hall stand']] },
    Lobby: { text: 'The drawing room. Chairs set out for a dozen heirs, and yours are the only ones without dust.', things: [['piano', 'search', 'The piano'], ['portrait', 'search', 'Family portrait']] },
    HallStairs: { text: 'The stairs. A young woman in mourning sits on the fourth step, holding a hatpin like a weapon.', things: [['isobel', 'person', 'Isobel Vellmouth', 'isobel']] },
    Speakeasy: { text: 'Behind a panel, a private bar, recently used. Men in good coats have been drinking and waiting.', things: [['safe', 'search', 'Wall safe']], spawn: [{ type: 'HiredGun', name: 'Man in a Good Coat' }] },
    Library: { text: 'Every shelf is births, marriages and tide tables.', things: [['shelves', 'interact', 'The family shelves']], spawn: [{ type: 'Cultist', name: 'Elder Cousin' }] },
    Study: { text: 'His study. The chair faces the window, and the window faces the sea.', things: [['desk', 'interact', 'His desk']] },
    Balcony: { text: 'A balcony over the harbour. Lamps are moving on the water, in a line, coming in.', things: [['glass', 'search', 'Spyglass']] }
  },

  exits: [
    ['EntryHall', 'Lobby', 'Drawing room', 'The door sticks, then gives.'],
    ['EntryHall', 'HallStairs', 'The stairs', 'Somebody shifts above you.'],
    ['Lobby', 'Speakeasy', 'Loose panel', 'It smells of gin.', { need: 'panel', locked: 'The panelling sounds hollow here, but you cannot find the catch.' }],
    ['Lobby', 'Library', 'Library', 'Paper and salt.'],
    ['Lobby', 'Study', 'His study', 'Nobody has wound the clock.'],
    ['Study', 'Balcony', 'French windows', 'The night air is very cold.']
  ],

  puzzles: {
    piano: { type: 'sigils', title: 'The latch under the lid', text: 'Find the order that frees it.',
      solved: [{ say: 'The latch wire slips free. A panel clicks somewhere behind you.' }, { flag: 'panel' }, { remove: 'piano' }] },
    safe: { type: 'seal', title: 'The wall safe', text: 'Complete the picture and the door swings.',
      solved: [{ say: 'Inside, a second will, witnessed and signed.' }, { item: 'The true will' }, { card: 'snubnose_revolver' }, { remove: 'safe' }] }
  },

  nodes: {
    umbrellas: { title: 'Hall stand', text: 'Twelve umbrellas, all wet, and no guests.', do: [{ say: 'Somebody else was invited.' }, { clue: 1 }, { remove: 'umbrellas' }] },
    piano: { title: 'The piano', text: 'One key is silent. Under the lid, a latch is held by a row of small turning signs.', do: [{ puzzle: 'piano' }] },
    portrait: { title: 'Family portrait', text: 'Nine Vellmouths.', test: { skill: 'Lore' },
      pass: [{ say: 'Every eldest has the same wide eyes, and none of them has a grave.' }, { clue: 1 }, { flag: 'c:eyes' }, { remove: 'portrait' }],
      fail: [{ say: 'They look alike, as families do.' }] },
    safe: { title: 'Wall safe', text: 'A good safe, with a sliding picture where the dial should be.', do: [{ puzzle: 'safe' }] },
    shelves: { title: 'The family shelves', text: 'One volume is written up to this year.', test: { skill: 'Observation' },
      pass: [{ item: 'The family ledger' }, { flag: 'c:ledger' }, { say: 'It lists what each generation received, and what each gave back to the sea. Your names are written at the end, in wet ink.' }, { remove: 'shelves' }],
      fail: [{ say: 'So many ledgers. Look again.' }] },
    glass: { title: 'Spyglass', text: 'You put it to your eye.', do: [{ say: 'They are not boats.' }, { harm: { horror: 1 } }, { clue: 1 }, { card: 'pocket_watch' }, { remove: 'glass' }] },
    desk: { title: 'His desk', text: 'Everything is here to settle it. Who do you put your names beside?', buttons: [
      { label: 'Sign for the solicitor', if: 'item:The family ledger', do: [{ flag: 'c:lawyer' }, { flag: 'c:ledger' }, { end: 'lawyer' }] },
      { label: 'Stand with Isobel', if: ['item:The true will', 'revealed:HallStairs'], do: [{ flag: 'c:cousin' }, { end: 'cousin' }] },
      { label: 'Not yet', do: [] } ] }
  },

  people: {
    abernethy: { name: 'Mr. Abernethy', role: 'Solicitor', portrait: 'abernethy', greet: '"Punctual. He would have liked that. Sit wherever you find a chair."',
      topics: [
        { id: 'us', ask: 'Why us?', reply: '"He chose names from those who had once been saved from drowning. Had you not?" None of you answers.' },
        { id: 'what', ask: 'What exactly are we being left?', reply: '"House, money, and the family\'s standing obligation. They cannot be separated." He nods down the hall, toward the old man\'s study.' },
        { id: 'press', ask: 'What did you put in your pocket?', test: { skill: 'Influence' },
          pass: { reply: '"A key. Very well. The panel by the piano; there is a catch under the lid."', do: [{ flag: 'panel' }] },
          fail: { reply: '"I beg your pardon."' } }
      ] },
    isobel: { name: 'Isobel Vellmouth', role: 'The last cousin', portrait: 'isobel', greet: '"If you are here for the money, take it and be damned. You will be."',
      topics: [
        { id: 'oblige', ask: 'What do you mean, we will be damned?', reply: '"The family owes something. Every generation something is taken down to the water. There is a bell that says when. It is in the family vault."', do: [{ clue: 1 }, { flag: 'c:bellrumour' }] },
        { id: 'will', ask: 'Is that the real will?', reply: '"No. The real one leaves the lot to whoever ends it. Abernethy has it shut up behind the panelling."' },
        { id: 'help', ask: 'Come with us.', test: { skill: 'Will' },
          pass: { reply: '"All right. He keeps a man hidden behind the drawing room panelling. Watch him."', do: [{ card: 'holy_cross' }] },
          fail: { reply: '"I have trusted strangers before."' } }
      ] }
  },

  clock: [
    { at: 4, title: 'A knock at the door', text: 'The other heirs have arrived, and they have not wiped their feet.', effects: [{ spawn: { type: 'Cultist', name: 'Cousin Obed', tile: 'EntryHall' } }] },
    { at: 8, title: 'Something comes ashore', text: 'Wet steps on the harbour stair, slow ones, and more than one pair.', check: { who: 'all', skill: 'Will', horror: 1 } },
    { at: -1, title: 'Toward midnight', text: 'Somewhere below, a clock is gathering itself. Settle the matter soon.' }
  ],

  events: [
    { id: 'gin', title: 'A broken glass', text: 'Something smashes close by, and somebody says a short word. You are not as alone as you thought.', effects: [{ spawn: { type: 'HiredGun', name: 'Hired Man', tile: 'Lobby' } }] },
    { id: 'drip', title: 'Salt on the ceiling', text: 'A white crust has spread across the plaster, and now it drips on your collar.', check: { who: 'one', pick: 'Whose collar?', skill: 'Will', horror: 1 } },
    { id: 'name', title: 'Your name, read out', text: 'In a clear, dry, legal voice, by nobody at all.', check: { who: 'one', pick: 'Whose name?', skill: 'Lore', horror: 1, gain: 1 } },
    { id: 'stair', title: 'A rotten stair', text: 'It gives with a soft crunch, like stale bread.', check: { who: 'one', pick: 'Who is nearest the stairs?', skill: 'Agility', damage: 1 } },
    { id: 'lull', title: 'The candle steadies', text: 'For a little while it is only an old house, and you could almost like it.' }
  ],

  // Secret goals for investigators who go Insane, written for this story.
  madness: [
    {"id": "money", "title": "Every penny", "text": "You have been poor long enough. You win only if the will is signed in the solicitor's favour.", "check": ["end:lawyer"]},
    {"id": "unsigned", "title": "Sign nothing", "text": "That ink is not ink. You win only if midnight comes with nothing signed.", "check": ["end:forfeit"]},
    {"id":"ledger","title":"Your name, written","text":"Somewhere on those shelves your name is written down, and you will not let another soul read it. You win only if the book with your name in it is yours when the night ends.","check":["holds:The family ledger"],"can":["revealed:Library","!item:The family ledger"],"solo":false},
    {"id":"portrait","title":"Family likeness","text":"You have seen those eyes in your own mirror. You win only if you study the portrait yourself, and you all leave with something.","check":["did:portrait","won"],"can":["revealed:Lobby","left:portrait"]},
    {"id":"isobel","title":"Kin","text":"The young woman in black is the only one here telling the truth. You would know: she is your sister. You win only if you speak with her, and you take her side.","check":["did:isobel","end:cousin|armed"]},
    {"id":"window","title":"Watch the water","text":"Someone has to see them come in. You win only if your figure is on the balcony when the night ends.","ask":"Is {name}'s figure on the Balcony?","can":["revealed:Balcony"]}
  ],
  variants: [{"from": "cousin", "if": ["c:ledger"], "to": "armed"}],
  endings: {
    armed: {"win": true, "title": "An alliance, and the ledger", "text": "Isobel turns to the last page of the ledger and goes very still. There are your names, the ink still wet, and above them two hundred years of small careful notes on what the collectors will not go near.\n\n\"A bell calls them,\" she says. \"We have until the next spring tide to find it, and now we know what they dread.\" For the first time tonight, she smiles."},
    cousin: {"win": true, "title": "An alliance", "text": "Isobel burns the solicitor's copy in the candle, and watches until there is nothing left to read.\n\n\"There is a bell that calls them,\" she says. \"We have until the next spring tide to find it.\" Outside, the harbour lamps are still coming ashore. She does not offer you a bed."},
    lawyer: {"win": true, "title": "Signed", "text": "Mr. Abernethy blots the page with enormous care, and shakes each of you warmly by the hand.\n\nThe money is real. The house is yours. So is the next payment, he mentions at the door, almost as an afterthought, and the one after that."},
    forfeit: {"win": false, "title": "Midnight", "text": "The clock strikes twelve. Mr. Abernethy closes his case with a small sad click.\n\nYou leave without a penny. But when you unfold the letter on the way home, your names are still written in it, and the ink is wet."},
    fallen: {"win": false, "title": "Heirs", "text": "You wake on the drawing room floor, with the taste of salt, and the pen still in your hand.\n\nBeside you a signature is drying. It looks exactly like yours. Somewhere below the house, very softly, a bell sounds once."}
  }
});
