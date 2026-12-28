// SPOILERS. Night 3 of a three-night story. Format is documented in README.md.
(globalThis.SCENARIOS = globalThis.SCENARIOS || []).push({
  id: 'vellmouth-3',
  title: 'What Was Promised',
  teaser: 'Spring tide. A boat is waiting to take you to the place where the family pays.',
  length: '60 minutes',
  difficulty: 'Hard',
  campaign: { id: 'vellmouth', chapter: 3, name: 'The Vellmouth Inheritance' },
  sets: ['base', 'hj', 'pots'],
  sound: 'sea',
  rounds: { standard: 13, relaxed: 16 },
  intros: {
    boatman: "The man who rowed you out. He will not wait for ever.",
    lockers: "Ship's stores.",
    go_ShipDeck5_StorageHold: "Down into the hulk.",
    offerings: "Gifts the family has left, each with its candle.",
    go_StorageHold_ShipDeck2: "Back up to the open air, aft.",
    line: "Rope, always worth having at sea.",
    go_ShipDeck2_ThroneChamber: "Down to what the tide has uncovered.",
    throne: "A seat with the family's names on it.",
    go_ThroneChamber_SunlitChamber: "An arch toward the moonlight.",
    go_ThroneChamber_PoolChamber: "Steps winding down into warm water.",
    elder: "Someone very old, sitting in the water.",
    pool: "Something shines beneath the steps.",
    go_PoolChamber_AltarChamber: "The last door.",
    door: "Their door, with a hook beside it."
  },
  arrivals: {
    "Cousin Obed": "Obed hauls up over the offerings, gills working, and calls you by your first name.",
    "Aunt Keziah": "An old woman in a sodden shawl comes up the stair on webbed feet, clucking over how thin you are.",
    "Herald": "Something vast stands up beside the throne to announce you.",
    "Boarder": "The hulk tips. A great grey hand closes on the rail, and then another.",
    "The Witness": "Coils stir in the deep water. It has watched every payment, and intends to watch this one.",
    "The Collector": "It comes over the stones at a bound, streaming, with the whole sea behind it."
  },
  figures: { DeepOne: 2, DeepOneHybrid: 2, HuntingDeepOne: 1, SerpentPerson: 1 },
  tokens: ['Search', 'Interact', 'Explore', 'Person', 'Clue'],
  loadout: ['harpoon', '45_automatic', 'antivenom', 'elder_sign_pendant', 'machete'],
  spell: 'banishment',
  itemCards: { 'The tide bell': 'golden_trumpet' },

  tiles: {
    ShipDeck5:     { x: 0, y: 0, r: 0, floor: 'deck', decor: [['rail', .5, .1], ['barrel', .85, .6]] },
    StorageHold:   { x: 0, y: 0, r: 270, floor: 'wood', decor: [['crate', .35, .25], ['crate', .65, .6]] },
    ShipDeck2:     { x: -3.5, y: -14, r: 90, floor: 'deck', decor: [['boat', .5, .5]] },
    ThroneChamber: { x: 0, y: -3.5, r: 0, floor: 'stone', decor: [['idol', .5, .4]] },
    SunlitChamber: { x: 10.5, y: -3.5, r: 270, floor: 'grass', decor: [['puddle', .5, .5]] },
    PoolChamber:   { x: 0, y: -17.5, r: 90, floor: 'water', decor: [['idol', .5, .5]] },
    AltarChamber:  { x: 10.5, y: -10.5, r: 270, floor: 'stone', decor: [['idol', .5, .5], ['lamp', .15, .5]] }
  },

  intro: [
    {"if": "item:The tide bell", "title": "The bell in your coat", "text": "You have their bell. The man waiting to row you out takes one look at the shape of it under your coat, and does not look again."},
    {"if": "!item:The tide bell", "title": "Without the bell", "text": "Someone else has the bell. You go anyway, because your names are still written down, in their ink."},
    {"if": "c:ledger", "title": "The ledger", "text": "The last page of the family ledger shows a landing, a stair, and a throne. You know roughly where you are going. It does not help you sleep."},
    {"title": "Spring tide", "text": "The boat puts you aboard a rotting hulk, anchored over a reef. The sea is drawing back further than any sea should.\n\nBeneath you, uncovered for one night, stands something older than the town, where the Vellmouths have always paid what they owe. End it."}
  ],
  start: { tile: 'ShipDeck5', objective: 'Get below, and end the family\'s bargain.' },
  win: 'broken',
  lose: 'collected',

  reveals: {
    ShipDeck5: { text: 'The deck of a rotting hulk. The boatman holds the painter and refuses to tie it off.', things: [['boatman', 'person', 'The boatman', 'boatman'], ['lockers', 'search', 'Deck lockers']] },
    StorageHold: { text: 'The hold is stacked with the family\'s offerings, two centuries of them.', things: [['offerings', 'search', 'Offerings']], spawn: [{ type: 'DeepOneHybrid', name: 'Cousin Obed' }] },
    ShipDeck2: { text: 'The after deck. A stair of weedy stone rises to meet the rail as the tide drops.', things: [['line', 'search', 'Coil of line']] },
    ThroneChamber: { text: 'A drowned hall, just uncovered and streaming. A throne faces you.', things: [['throne', 'interact', 'The throne']], spawn: [{ type: 'DeepOne', name: 'Herald' }] },
    SunlitChamber: { text: 'Moonlight through a broken roof. A woman sits in a tide pool, very old, with wide eyes.', things: [['elder', 'person', 'The eldest', 'eldest']] },
    PoolChamber: { text: 'A deep pool with steps down into it. Lamps burn under the surface.', things: [['pool', 'search', 'Under the steps']], spawn: [{ type: 'SerpentPerson', name: 'The Witness' }] },
    AltarChamber: { text: 'The door they come through. A flat stone, a hook for a bell, and the sea breathing behind a curtain of weed.', things: [['door', 'interact', 'Their door']], spawn: [{ type: 'HuntingDeepOne', name: 'The Collector', extraPerHero: 1 }], objective: 'Call them to account, or pay.' }
  },

  exits: [
    ['ShipDeck5', 'StorageHold', 'Main hatch', 'The ladder is slick.'],
    ['StorageHold', 'ShipDeck2', 'After hatch', 'Wind again.'],
    ['ShipDeck2', 'ThroneChamber', 'The wet stair', 'You go down as the sea goes out.'],
    ['ThroneChamber', 'SunlitChamber', 'Broken arch', 'Moonlight.'],
    ['ThroneChamber', 'PoolChamber', 'Spiral steps', 'Warm water laps at them.'],
    ['PoolChamber', 'AltarChamber', 'The last door', 'It opens before you touch it.']
  ],

  puzzles: {
    offerings: { type: 'candles', title: 'The offering candles', text: 'Put them all out before you touch anything.',
      solved: [{ say: 'Among them, the bell, where someone laid it for the collectors.', if: '!item:The tide bell' }, { item: 'The tide bell', if: '!item:The tide bell' }, { harm: { horror: 1 }, if: '!c:bell' }, { say: 'Something useful, left as payment by a soldier.' }, { card: 'tommy_gun' }, { remove: 'offerings' }] }
  },

  nodes: {
    lockers: { title: 'Deck lockers', text: 'Flares and rope.', do: [{ card: 'flare_gun' }, { remove: 'lockers' }] },
    offerings: { title: 'Offerings', text: 'Watches, christening cups, one small shoe, and a candle for each. Nobody takes from the dead while those burn.', do: [{ puzzle: 'offerings' }] },
    line: { title: 'Coil of line', text: 'Good tarred line.', do: [{ card: 'rope' }, { remove: 'line' }] },
    throne: { title: 'The throne', text: 'Names are cut in its arms.', test: { skill: 'Strength' },
      pass: [{ say: 'You strike your own names out of the stone. It hurts, and then it does not.' }, { flag: 'struck' }, { clue: 1 }, { remove: 'throne' }],
      fail: [{ say: 'The stone is hard.' }, { harm: { damage: 1 } }] },
    pool: { title: 'Under the steps', text: 'Something glints.', test: { skill: 'Will' },
      pass: [{ say: 'A sailor\'s star, still warding.' }, { card: 'elder_ward' }, { remove: 'pool' }],
      fail: [{ say: 'Faces look up at you.' }, { harm: { horror: 1 } }] },
    door: { title: 'Their door', text: 'The hook is waiting.', buttons: [
      { label: 'Ring it at their door', if: 'item:The tide bell', do: [{ node: 'ring' }] },
      { label: 'Break the stone by hand', if: 'struck', do: [{ node: 'smash' }] },
      { label: 'Pay, and go home rich', do: [{ end: 'paid' }] },
      { label: 'Not yet', do: [] } ] },
    ring: { title: 'Ring it', text: 'Hold your nerve until the last stroke.', test: { skill: 'Will', progress: 'ring', total: { base: 1, perHero: 1, lessIf: ['c:truth', 1] } },
      pass: [{ end: 'broken' }], partial: [{ say: 'The stroke rolls out over the water. Ring again.' }, { harm: { horror: 1 } }] },
    smash: { title: 'Break the stone', text: 'It will take everything.', test: { skill: 'Strength', progress: 'smash', total: { base: 3, perHero: 2 } },
      pass: [{ flag: 'smashed' }, { end: 'broken' }], partial: [{ say: 'A crack runs across it. Again.' }, { harm: { damage: 1 } }] }
  },

  people: {
    boatman: { name: 'The boatman', role: 'He rows for the family', portrait: 'boatman', greet: '"I wait until the tide turns. Not a minute after."',
      topics: [
        { id: 'many', ask: 'How many have you rowed out?', reply: '"More than I rowed back."' },
        { id: 'help', ask: 'Lend us something.', test: { skill: 'Influence' },
          pass: { reply: '"Take my lamp. I know the way blind."', do: [{ card: 'oil_lamp' }] },
          fail: { reply: 'He shrugs, and looks at the water.' } }
      ] },
    eldest: { name: 'The eldest', role: 'The first heir to stay', portrait: 'eldest', greet: '"You have his look. All of you do now."',
      topics: [
        { id: 'end', ask: 'How do we end it?', reply: '"Ring their bell where they hear it from the inside. Or strike your names from the chair and break the stone."' },
        { id: 'you', ask: 'Come away with us.', test: { skill: 'Will' },
          pass: { reply: '"No. But I will hold the eye of the one that collects while you work."', do: [{ flag: 'c:truth' }] },
          fail: { reply: '"Where would I go, like this?"' } }
      ] }
  },

  clock: [
    { at: 4, title: 'The reef shows', text: 'The water draws back off the reef, and round heads rise all about the hulk.', check: { who: 'all', skill: 'Will', horror: 1 } },
    { at: 8, title: 'They come aboard', text: 'Wet hands appear along the rail, one after another, without any hurry.', effects: [{ spawn: { type: 'DeepOne', name: 'Boarder', tile: 'ShipDeck5' } }] },
    { at: -1, title: 'The tide is turning', text: 'You hear it change its mind. All that water is thinking about coming home.' }
  ],

  events: [
    { id: 'wave', title: 'A wave over the stair', text: 'A green wall of water breaks over the stair, cold to the chest.', check: { who: 'some', pick: 'Who is on the stair or deck?', skill: 'Strength', damage: 1 } },
    { id: 'kin', title: 'A relative', text: 'She is so very glad to see you, and opens her arms.', effects: [{ spawn: { type: 'DeepOneHybrid', name: 'Aunt Keziah', tile: 'StorageHold' } }] },
    { id: 'gills', title: 'Your throat itches', text: 'Just behind the ears, where no itch ought to be. It is worse when you breathe.', check: { who: 'one', pick: 'Who feels it?', skill: 'Will', horror: 2 } },
    { id: 'song', title: 'They are singing', text: 'Under the water many voices have taken up a counting song. They are counting you.', check: { who: 'all', skill: 'Lore', gain: 1 } },
    { id: 'lull', title: 'Dead calm', text: 'Not a ripple anywhere. The sea waits to see what you will do.' }
  ],

  // Secret goals for investigators who go Insane, written for this story.
  madness: [
    {"id": "paid", "title": "Take the money", "text": "Two hundred years of good dinners cannot all be wrong. You win only if the family pays, and you row home rich.", "check": ["end:paid"]},
    {"id":"hands","title":"With bare hands","text":"Ringing is too gentle. You want to feel something break under your hands. You win only if the bargain is broken by force, not by ringing.","check":["end:shattered"]},
    {"id": "bell", "title": "Yours to ring", "text": "Nobody else has the wrist for it. You win only if the tide bell is yours when the night ends.", "check": ["holds:The tide bell"], "can": ["!item:The tide bell"], "solo": false},
    {"id": "tide", "title": "Let it come", "text": "The water is warm and it knows your name. You win only if the tide returns over all of you with nothing settled.", "check": ["end:collected"]},
    {"id":"eldest","title":"Grandmother","text":"Someone very old out here has your eyes, or you have hers. You win only if you speak with the eldest, and the bargain is ended.","check":["did:elder","end:broken|shattered"],"can":["revealed:SunlitChamber"]},
    {"id":"offerings","title":"One small shoe","text":"Something in that heap was yours as a child. You win only if you search the offerings yourself, and the night ends with the bargain broken or paid.","check":["did:offerings","end:broken|shattered|paid"],"can":["revealed:StorageHold","left:offerings"]},
    {"id":"pool","title":"Steps down","text":"You only want to see how deep it goes. You win only if your figure is in the Pool Chamber when the night ends.","ask":"Is {name}'s figure in the Pool Chamber?","can":["revealed:PoolChamber"]}
  ],
  variants: [{"from": "broken", "if": ["smashed"], "to": "shattered"}],
  endings: {
    broken: {"win": true, "title": "Paid in full", "text": "The note rolls out over the water and does not fade. Under the sea, the lamps go out, one by one by one.\n\nIn the morning, the town of Vellmouth notices that the harbour smells, for the first time in two hundred years, of nothing but fish."},
    shattered: {"win": true, "title": "Broken by hand", "text": "With bleeding hands you strike the last blow, and the stone splits from end to end.\n\nThere is a sound like a great crowd drawing breath, and then only the sea, being the sea. The debt is not paid. There is simply nobody left to pay it to."},
    paid: {"win": false, "title": "The inheritance", "text": "You leave something of yourselves on the flat stone, and you row home rich.\n\nIt will be a generation before the bell need sound again. You will have a fine house, and good years, and a child who one day receives a letter."},
    collected: {"win": false, "title": "The tide comes back", "text": "The sea returns all at once, over the stair and over you.\n\nOn the hulk above, the boatman waits until the tide has turned, and not a minute after. Then he rows home, and does not look over the side."},
    fallen: {"win": false, "title": "Kept", "text": "Each of you finds a comfortable place in the warm water, and stops minding.\n\nYour names are cut in stone down there, beneath all the others. There is room, under yours, for plenty more."}
  }
});
