/* Game content: every card, relic, boss, event, deck and lesson. Tuning lives here, rules live in core.js. */
(function (root) {
  "use strict";

  /* The one place the name lives (index.html also carries it for the page title). Still a working title. */
  const TITLE = "Zerobound";

  const CARDS = {
    a1: { face: "+1", hint: "add 1", fam: "nudge", rarity: "common" },
    a3: { face: "+3", hint: "add 3", fam: "nudge", rarity: "uncommon" },
    x2: { face: "×2", hint: "double", fam: "trick", rarity: "uncommon" },
    d2: { face: "÷2", hint: "halve", fam: "cut", rarity: "common" },
    d3: { face: "÷3", hint: "third", fam: "cut", rarity: "common" },
    d5: { face: "÷5", hint: "fifth", fam: "cut", rarity: "uncommon" },
    rt: { face: "√", hint: "square root", fam: "cut", rarity: "uncommon" },
    flip: { face: "⇄", hint: "flip digits", fam: "trick", rarity: "uncommon" },
    behead: { face: "⌫1", hint: "drop first digit", fam: "trick", rarity: "rare", cost: 2 },
    chop: { face: "1⌦", hint: "drop last digit", fam: "trick", rarity: "rare", cost: 2 },
    rem7: { face: "R7", hint: "÷7 remainder, once a fight", fam: "trick", rarity: "rare", cost: 2, once: true },
    split: { face: "1|2", hint: "split off the first digit", fam: "trick", rarity: "uncommon" },
    echo: { face: "↻", hint: "repeat last card", fam: "trick", rarity: "uncommon" },
    collide: { face: "⚔", hint: "bigger loses smaller", fam: "trick", rarity: "uncommon", kind: "two", tip: "the bigger loses the smaller, and equal numbers both go" },
    dsum: { face: "Σ", hint: "digit sum, once a fight", fam: "trick", rarity: "rare", cost: 2, once: true, tip: "a number becomes the sum of its digits, so 87 → 15" },
    gcd: { face: "gcd", hint: "shared factor", fam: "cut", rarity: "rare", cost: 2, kind: "two", tip: "both become the biggest number that divides them. Not bosses" },
    avg: { face: "avg", hint: "average two", fam: "trick", rarity: "uncommon", kind: "two", tip: "both become their average, if it's whole. Not bosses" },
    trim: { face: "✂\uFE0E", hint: "− last digit", fam: "trick", rarity: "uncommon", tip: "take away its last digit: 87 → 80, and 7 → 0" },
    sweep: { face: "−2", hint: "ALL numbers", fam: "sweep", rarity: "rare", kind: "all" },
    /* siege only: these work on a column or on the whole board */
    vol: { face: "−2↓", hint: "one column", fam: "sweep", rarity: "uncommon", kind: "lane", siege: true },
    push: { face: "⇧", hint: "push a column back", fam: "guard", rarity: "uncommon", kind: "push", siege: true },
    evens: { face: "÷2", hint: "ALL even numbers", fam: "sweep", rarity: "rare", cost: 2, kind: "all", siege: true },
    thirds: { face: "÷3", hint: "ALL thirds", fam: "sweep", rarity: "rare", cost: 2, kind: "all", siege: true },
    roots: { face: "√", hint: "ALL squares", fam: "sweep", rarity: "uncommon", kind: "all", siege: true },
    guard: { face: "▣", hint: "block 6", fam: "guard", rarity: "common", kind: "self" },
    plan: { face: "⇊", hint: "draw 2", fam: "guard", rarity: "common", kind: "self" }
  };

  /* The codex's longer words for each card. me says what differs when you play it on your own health. */
  const CARD_NOTES = {
    s1: { text: "Takes 1 from a number." },
    s2: { text: "Takes 2 from a number, if the number is at least 2." },
    s3: { text: "Takes 3 from a number, if the number is at least 3." },
    s5: { text: "Takes 5 from a number, if the number is at least 5." },
    s10: { text: "Takes 10 from a number, if the number is at least 10." },
    a1: { text: "Adds 1, to make a number divide." },
    a3: { text: "Adds 3." },
    x2: { text: "Doubles a number, which makes it even." },
    d2: { text: "Halves a number, if the answer is whole." },
    d3: { text: "Divides a number by 3, if the answer is whole." },
    d5: { text: "Divides a number by 5, if the answer is whole." },
    rt: { text: "Takes the square root of a square number." },
    flip: { text: "Turns the digits around: 120 becomes 21." },
    behead: { text: "Drops the first digit: 307 becomes 7." },
    chop: { text: "Drops the last digit: 307 becomes 30." },
    rem7: { text: "Leaves what's left after dividing by 7. Once a fight." },
    split: { text: "Breaks the first digit off: 47 becomes a 4 and a 7.", me: "On your ♥ you keep the first digit, and the rest becomes block." },
    echo: { text: "Plays your last one-number card again." },
    collide: { text: "Pick two numbers: the bigger loses the smaller. Equal numbers both go.", me: "Your ♥ can be one of them only when it's the bigger, so only you lose." },
    dsum: { text: "A number becomes the sum of its digits: 87 becomes 15. Once a fight." },
    gcd: { text: "Two numbers both become the biggest number that divides them. Not bosses.", me: "Your ♥ can be one of the two." },
    avg: { text: "Two numbers both become their average, if it's whole. Not bosses.", me: "Your ♥ can be one of the two." },
    trim: { text: "Takes away a number's last digit: 87 becomes 80, and 7 becomes 0." },
    sweep: { text: "Takes 2 from every number at once.", me: "Tap your ♥ to take it too. Play it leaves you alone." },
    vol: { text: "Takes 2 from every number in one column. Siege only.", me: "On your ♥ it takes 2." },
    push: { text: "Pushes one column back a row. Siege only.", me: "It moves numbers, so it can't go on your ♥." },
    evens: { text: "Halves every even number on the board. Siege only.", me: "Tap your ♥ to halve it too, if it's even." },
    thirds: { text: "Divides every multiple of 3 by 3. Siege only.", me: "Tap your ♥ to third it too, if 3 divides it." },
    roots: { text: "Takes the root of every square number. Siege only.", me: "Tap your ♥ to root it too, if it's a square." },
    guard: { text: "Blocks 6 of this turn's hits. Block doesn't stop math attacks." },
    plan: { text: "Draw 2 more cards." }
  };

  /* glyph is what is stamped on the brass token */
  const RELICS = {
    oddhalf: { name: "Lopsided blade", glyph: "½", text: "÷2 works on odd numbers and rounds down.", tier: "common" },
    nutcracker: { name: "Nutcracker", glyph: "P", text: "÷2 and ÷3 work on primes and round down.", tier: "common" },
    bead: { name: "Abacus bead", glyph: "●", text: "Your first + or − card each turn is free.", tier: "common" },
    spark: { name: "Prime spark", glyph: "✦", text: "Land on a prime: draw 1 card, up to twice a turn.", tier: "common" },
    square: { name: "Set square", glyph: "◩", text: "Land on a square of 4 or more: get 1 play back, once a turn.", tier: "common" },
    whetstone: { name: "Whetstone", glyph: "−", text: "Minus cards take 1 more, stopping at zero.", tier: "common" },
    shield: { name: "Brass shield", glyph: "▣", text: "Start every turn with 3 block.", tier: "common" },
    dust: { name: "Dustpan", glyph: "2", text: "Numbers at 2 or less are cleared when you end a turn.", tier: "common" },
    seven: { name: "Lucky seven", glyph: "7", text: "Numbers ending in 7 lose 7 when you end a turn.", tier: "common" },
    till: { name: "Till", glyph: "¢", text: "Every number you zero pays 3 extra coins.", tier: "common" },
    ticket: { name: "Loyalty ticket", glyph: "%", text: "Shop prices are a quarter lower.", tier: "common" },
    flask: { name: "Tea flask", glyph: "♨", text: "Win a fight within 3 turns: heal 4.", tier: "common" },
    warmup: { name: "Warm-up", glyph: "1", text: "+1 play on the first turn of every fight.", tier: "common" },
    cleaver: { name: "Cleaver", glyph: "⌿", text: "Each fight starts with its biggest number halved. On a boss it halves the shield instead.", tier: "rare" },
    domino: { name: "Domino", glyph: "∴", text: "Zero a number and every other number loses 3.", tier: "rare" },
    fuse: { name: "Spare fuse", glyph: "⚡", text: "Once per run, survive a killing blow with 15 health.", tier: "rare" },
    metronome: { name: "Metronome", glyph: "3", text: "Every third card in a turn is free.", tier: "rare" },
    pockets: { name: "Deep pockets", glyph: "6", text: "Draw 6 cards each turn.", tier: "rare" },
    eraser: { name: "Zero eraser", glyph: "0̸", text: "A number that lands on a round number loses its zeros: 40 becomes 4.", tier: "boss" },
    glass: { name: "Looking glass", glyph: "=", text: "When your card makes two numbers match, both vanish. Bosses aren't fooled.", tier: "boss" },
    fork: { name: "Tuning fork", glyph: "Ψ", text: "The first card you play on a number each turn strikes twice.", tier: "boss" },
    spring: { name: "Overwound spring", glyph: "+1", text: "+1 play every turn, but numbers hit 1 harder.", tier: "boss" },
    carry: { name: "Carried one", glyph: "⊞", text: "Zero a number: gain 3 block.", tier: "common" },
    compass: { name: "Compass", glyph: "√", text: "√ works on any number and rounds down.", tier: "common" },
    tray: { name: "Tin tray", glyph: "▤", text: "Block cards give 3 more block.", tier: "common" },
    medal: { name: "Tally medal", glyph: "≡", text: "Zero two or more numbers with one card: get 1 play back.", tier: "common" },
    lunch: { name: "Packed lunch", glyph: "♥", text: "Heal 3 at the start of every fight.", tier: "common" },
    snips: { name: "Tin snips", glyph: "⅓", text: "÷3 works on any number and rounds down.", tier: "rare" },
    chisel: { name: "Chisel", glyph: "◣", text: "Your cuts count double against shields.", tier: "rare" },
    entry: { name: "Double entry", glyph: "‖", text: "Zero a number: draw 1 card.", tier: "rare" },
    overflow: { name: "Overflow cup", glyph: "⇥", text: "Minus cards work on smaller numbers. What's left over comes off the number next door.", tier: "common" },
    longdiv: { name: "Long division", glyph: "÷", text: "Your first ÷ card each turn is free.", tier: "common" },
    piggy: { name: "Piggy bank", glyph: "↷", text: "Plays you don't use carry to your next turn, up to 2.", tier: "rare" },
    shard: { name: "Mirror shard", glyph: "⇋", text: "A cut that would leave a palindrome (44, 121…) shatters the shield and goes through.", tier: "rare" }
  };

  /* What a siege brings: kinds of number, a boss at the end of each line, and twists that change the columns.
     mark is the short word on the tile. */
  const SIEGE = {
    kinds: {
      runner: { name: "Runners", sign: "⇊", mark: "runs", text: "Steps two rows a turn, and hits softer." },
      hopper: { name: "Hoppers", sign: "⇆", mark: "hops", text: "After each step down it crosses to the next column, if there's room." },
      splitter: { name: "Splitters", sign: "⑂", mark: "splits", text: "Halfway down it breaks into two halves: 35 becomes 17 and 18." },
      captain: { name: "Captains", sign: "⚑", mark: "captain", text: "Numbers behind it in its column can't be touched while it stands." },
      drummer: { name: "Drummers", sign: "♪", mark: "drum +2", text: "Each turn it adds 2 to every other number." },
      mirror: { name: "Mirrors", sign: "⇋", mark: "mirror", text: "When it steps down it turns its digits around, if that makes it bigger." }
    },
    bosses: {
      ram: { name: "The Ram", slot: 0, mark: "RAM", text: "Two lives, each shielded. Moves every other turn and hits twice as hard." },
      tower: { name: "The Siege Tower", slot: 0, mark: "TOWER", text: "Two lives, shielded and slow. Each time it rests, it lets a soldier out beside it, three at most." },
      drumlord: { name: "The Drumlord", slot: 1, mark: "DRUMS", text: "Two lives, shielded and slow. Each turn it adds 3 to every other number." },
      glass: { name: "The Glass General", slot: 1, mark: "GENERAL", text: "Two lives, shielded and slow. Each turn it turns its digits around if that makes it bigger." },
      king: { name: "The Siege King", slot: 2, mark: "KING", text: "Three lives, each behind a fresh shield. A new life starts again at the top." },
      colossus: { name: "The Colossus", slot: 2, mark: "☠", text: "Huge, two lives. Moves every third turn. If it reaches the wall, the siege is lost." }
    },
    twists: {
      marks: { sign: "▦", name: "Marked ground", text: "A number that steps down onto a marked square has that done to it. −6 and ÷2 help you, +6 helps them. Push one back and it can step on the mark again." },
      uneven: { sign: "≋", name: "Uneven ground", text: "One column runs downhill, so its numbers take two steps. One is mud, where they move every other turn." },
      wind: { sign: "⇢", name: "Crosswind", text: "After every second turn, all numbers slide one column to the right." },
      swarm: { sign: "∴", name: "Swarm", text: "Many more numbers, each smaller." }
    }
  };

  /* Attacks on your health that do math instead of hitting. Block doesn't stop them; changing your number does.
     None of them can ever raise your health. */
  const ATTACKS = {
    half: { face: "÷2", dodge: "It fails if your ♥ is odd.", text: "Halves your health, but only if it's even." },
    third: { face: "÷3", dodge: "It fails if 3 doesn't divide your ♥.", text: "Thirds your health, but only if 3 divides it." },
    flip: { face: "⇄", dodge: "It fails unless it would shrink your ♥.", text: "Flips your health's digits (62 becomes 26), but only if that makes it smaller." },
    trim: { face: "✂\uFE0E", dodge: "It takes nothing if your ♥ ends in 0.", text: "Takes away your health's last digit (47 loses 7). Nothing to take if it ends in 0." },
    root: { face: "√", dodge: "It fails unless your ♥ is a square.", text: "Leaves you the square root of your health, but only if it's a square." }
  };

  const TRAITS = {
    grow: { label: "grows 3", text: "Gains 3 when you end a turn, five times at most." },
    shell: { label: "shell", text: "The first card on it each turn only cracks the shell." },
    thorns: { label: "thorns", text: "Every card you play on it hits you for 2. Block stops it." }
  };

  /* Every boss has a number per life, a shield that comes back with each life, and bodyguards that go first. */
  const BOSSES = {
    warden: { name: "The Prime Warden", act: 0, lives: [60, 36], shield: 22, guards: [9, 12], label: "prime", text: "Every second turn it jumps up to the next prime, never the same prime twice." },
    clock: { name: "The Clockmaker", act: 0, lives: [45, 32], shield: 16, guards: [8, 10], label: "clock +7", text: "Gains 7 each turn, but counts on a 60 clock: going past 60 starts over." },
    mirror: { name: "The Mirror", act: 1, lives: [124, 80], shield: 34, guards: [24, 16], label: "mirrors", text: "When you end a turn it flips its digits if that makes it bigger, never to the same number twice." },
    hydra: { name: "The Hydra", act: 1, lives: [112, 76], shield: 28, guards: [27, 18], label: "splits", text: "Dividing or rooting it leaves two numbers of that size." },
    odometer: { name: "The Odometer", act: 2, lives: [118, 93, 69], shield: 32, guards: [34, 23], label: "+3 a card", text: "Gains 3 after every card you play." },
    tyrant: { name: "The Tyrant", act: 2, lives: [164, 130, 96], shield: 46, guards: [45, 30], label: "armored", text: "Minus cards only take half as much from it, rounded up." },
    oddfellow: { name: "The Oddfellow", act: 0, lives: [57, 39], shield: 20, guards: [9, 11], label: "odd hits ×2", text: "While its number is odd, it hits twice as hard." },
    magpie: { name: "The Magpie", act: 1, lives: [118, 82], shield: 30, guards: [22, 17], label: "−1 draw", text: "While it stands, you draw one card fewer each turn." },
    collatz: { name: "The Collatz", act: 0, lives: [27, 19], shield: 12, guards: [8, 10], label: "3n+1", text: "When you end a turn: an odd number triples and adds 1, an even one halves. It never goes past 999." },
    twins: { name: "The Twins", act: 1, lives: [54, 46], shield: 14, guards: [20, 15], twins: true, label: "together", text: "Zero both in the same turn, or the fallen one stands up again as a copy of the other, shield and all." },
    auditor: { name: "The Auditor", act: 1, lives: [106, 82], shield: 28, guards: [19, 16], label: "no repeats", text: "While it stands, you can't play the same kind of card twice in a turn." },
    fibonacci: { name: "The Fibonacci", act: 2, lives: [120, 90, 68], shield: 32, guards: [30, 24], label: "grows", text: "When you end a turn it gains the next Fibonacci number: 1, 1, 2, 3, 5, 8, 13. Then it stops." },
    bellringer: { name: "The Bellringer", act: 2, lives: [128, 98, 74], shield: 34, guards: [32, 22], label: "rings 3rd", text: "Every third turn it rings and hits twice as hard." }
  };

  const KITS = {
    halver: { name: "Halvers", blurb: "Make it even, then split it again and again.", need: null, deck: ["s1", "s2", "s3", "s5", "s10", "d2", "d2", "d3+", "collide", "sweep", "guard", "guard"] },
    squarer: { name: "Squarers", blurb: "Steer onto a square, then take the root.", need: null, deck: ["s1", "s2", "s3", "s5", "s10", "a3", "rt", "rt", "rt+", "guard", "guard"] },
    surgeon: { name: "Digit surgeons", blurb: "Flip and drop digits to shrink in one cut.", need: "act1", how: "Beat the first boss", deck: ["s1", "s2", "s3", "s3", "s5", "flip", "flip", "behead", "d2", "guard", "guard"] },
    collider: { name: "Colliders", blurb: "Turn numbers on each other.", need: "act2", how: "Beat the second boss", deck: ["s1", "s2", "s3", "s5", "a1", "collide", "collide", "split", "d2", "guard", "guard"] },
    gambler: { name: "Remainders", blurb: "Seven is your lucky number.", need: "win", how: "Win a run", deck: ["s1", "s2", "s3", "s5", "s5", "a1", "d2", "rem7", "plan", "guard", "guard"] }
  };

  const PRESSURE = [
    "The standard run.",
    "Numbers are a tenth bigger.",
    "Resting heals less.",
    "You start with 8 less health.",
    "Numbers hit 1 harder.",
    "Shop prices are a quarter higher.",
    "Bosses are a little bigger."
  ];

  const EVENTS = {
    changer: { name: "The money changer", text: "A clerk will trade one of your minus cards for a divider." },
    chalk: { name: "The chalk wall", text: "Someone has worked out sharper versions of your moves. Copying them takes all night." },
    lost: { name: "Lost property", text: "An unclaimed case sits on the bench." },
    tailor: { name: "The tailor", text: "A thinner deck draws its best cards sooner." },
    fountain: { name: "The platform fountain", text: "Cold water, and a long wait for the next train." },
    copyist: { name: "The copyist", text: "An old printer offers to strike a second copy of any card." },
    riddle: { name: "The locked case", text: "Only one of these keys brings the number to exactly zero." },
    inspector: { name: "The inspector", text: "\"Ticket, please.\" You don't seem to have one." }
  };

  /* Five short lessons, one idea each, with the hand dealt in a fixed order. */
  const LESSONS = [
    { title: "Reach zero", enemies: [3], hand: ["s1", "s2"], tip: "Tap a card, then tap the number. Bring it to exactly 0." },
    { title: "Whole numbers", enemies: [12], hand: ["s2", "d2", "d3"], tip: "÷ only works when the answer is whole. Halve 12, third it, then take 2." },
    { title: "Set it up", enemies: [5], hand: ["d2", "s2", "s1"], tip: "÷2 can't touch 5 yet. Make the number even first." },
    { title: "They hit back", enemies: [4, 25], hand: ["s2", "s2", "guard"], tip: "Standing numbers hit you when you end a turn. Zero the 4, block, then end the turn.", goal: "survive" },
    { title: "Relics bend rules", enemies: [7], hand: ["d2", "d2", "s1"], relics: ["oddhalf"], tip: "The Lopsided blade lets ÷2 cut odd numbers. Tap a relic any time to read it." },
    { title: "Spoil their math", enemies: [50], ops: ["half"], hand: ["s1", "s2", "guard"], tip: "It will ÷2 your health, and ÷2 only works on even numbers. Tap −1, tap your ♥ to make it odd, then end the turn.", goal: "spoil" }
  ];

  /* Ideas behind the game and what is still on the board. */
  const BOARD = [
    ["In this build", [
      "Three lines with branching routes, shops, rest stops, events and elites",
      "34 relics, most of which bend a math rule",
      "Thirteen bosses, each changing one rule, with extra lives, bodyguards and a shield",
      "Upgraded cards, block and draw cards, a splitter",
      "Five starting decks, three to unlock along the way",
      "Six pressure levels, a daily run, six lessons",
      "A siege mode: nine waves marching down three columns",
      "A codex of cards, relics and bosses, achievements and settings",
      "Installs on a phone and plays offline, with progress kept on the device",
      "Your damage shown on the End turn button before you press it"]],
    ["Next, if this run feels good", [
      "More events, so two runs rarely repeat",
      "A second relic per deck that only that deck can find",
      "Challenge runs with fixed rules, like no minus cards past line one",
      "A run history with the deck and relics of each win",
      "Larger text as an option"]],
    ["Maybe later", [
      "Puzzle mode: fixed hand, fewest cards",
      "Siege waves and Chain as special stops on the route",
      "A character per deck with a one-use power",
      "Level editor that makes a shareable code, with no accounts"]],
    ["Before it can go in a store", [
      "Real players on real phones: how hard it is and how long a run takes",
      "A full name check: a browser game is already called ZeroBound",
      "Store screenshots, a short trailer and a privacy note",
      "One price up front, with nothing else to buy",
      "Looking hard at the two closest games, Zero Sum and Talystro, so this one stands apart"]],
    ["Left out on purpose", [
      "Ads", "Leaderboards", "Timers that punish thinking", "Paid random packs"]]
  ];

  const data = { TITLE, SIEGE, CARDS, CARD_NOTES, RELICS, ATTACKS, TRAITS, BOSSES, KITS, PRESSURE, EVENTS, LESSONS, BOARD };
  if (typeof module !== "undefined" && module.exports) module.exports = data; else root.NData = data;
})(typeof window !== "undefined" ? window : globalThis);
