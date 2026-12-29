// The first lesson of each game: how it works, learned by doing, one thing to tap
// at a time. Pure data and checks, so every right answer is tested against the
// same scoring code the games use.
//
// A step is { title, why, items, check(picked) }. `picked` lists item positions.
// check returns { state: 'more' | 'right' | 'wrong', say }.
import { parseCards, rankOf, valueOfRank } from '../cribbage/cards.js';
import { explainShow } from '../cribbage/score.js';
import { pegPoints } from '../cribbage/peg.js';
import { lineInfo } from '../kings-cribbage/line.js';
import { countFor15, NAMES } from '../kings-cribbage/tiles.js';
import { evaluate } from './poker.js';
import { payCards } from '../tripoly/rules.js';
import { callValue } from '../holdem/engine.js';
import { ways, COSTS, RESOURCES } from '../catan/rules.js';
import { MAT, EGG_COST } from '../wingspan/rules.js';
import { scoreSet, keepsOf, farkleChance } from '../farkle/rules.js';

const one = (text) => parseCards(text)[0];
const cardItems = (text) => parseCards(text).map((card) => ({ card }));
const sum = (list) => list.reduce((a, b) => a + b, 0);

/** Tap cards until they add to 15. */
const to15 = (values, win) => (picked) => {
  const total = sum(picked.map((i) => values[i]));
  if (!picked.length) return { state: 'more', say: 'Tap one to start counting.' };
  if (total === 15) return { state: 'right', say: win };
  return total < 15 ? { state: 'more', say: `${total} so far.` } : { state: 'wrong', say: `${total} is over 15. Tap one again to take it back.` };
};

/** One tap among choices. */
const choose = (answer, right, wrong) => (picked) => (!picked.length ? { state: 'more', say: '' }
  : picked[0] === answer ? { state: 'right', say: right } : { state: 'wrong', say: wrong });

// ---- cribbage: counting ----
const fifteenCards = cardItems('5H KS 8D 2C');
const pairCards = cardItems('7C 9D 9S QH');
const runCards = cardItems('3D 4S JH 5C KD');
const EASY = parseCards('5S KD 2H 2C');
const EASY_CUT = one('9D');
const easy = explainShow(EASY, EASY_CUT);
const easyTotal = sum(easy.map((p) => p[1]));
const HAND = parseCards('4D 5H 5C 6S');
const CUT = one('JD');
const counted = explainShow(HAND, CUT);
const handTotal = sum(counted.map((p) => p[1]));

const sumUp = (parts) => parts.map(([name, n]) => `${name} = ${n}`).join(', ');
const cribbageCount = [
  {
    title: 'A race to 121', why: 'Cribbage is a card game for two. You score a few points at a time, and take turns dealing. Tap what wins it.',
    items: [{ text: 'First to 121 points' }, { text: 'Most cards at the end' }],
    check: choose(0, 'First to 121. Now, where points come from.', 'Cards are only a way to score. It is a race on points.'),
  },
  {
    title: 'Make 15', why: 'Cards that add to 15 score 2. Jacks, queens and kings count 10, an ace 1. Tap cards that make 15.',
    multi: true,
    items: fifteenCards,
    check: to15(fifteenCards.map((c) => valueOfRank(rankOf(c.card))), '+2. You will look for these in every hand.'),
  },
  {
    title: 'Find the pair', why: 'Two cards of the same rank score 2. Tap the pair.',
    multi: true,
    items: pairCards,
    check: (picked) => (picked.length < 2 ? { state: 'more', say: 'Tap two cards.' }
      : picked.length === 2 && rankOf(pairCards[picked[0]].card) === rankOf(pairCards[picked[1]].card) ? { state: 'right', say: '+2 for the pair.' } : { state: 'wrong', say: 'Those two differ. Tap one again to take it back.' }),
  },
  {
    title: 'Find the run', why: 'Three or more ranks in a row score 1 a card, in any order. Tap the run.',
    multi: true,
    items: runCards,
    check: (picked) => {
      if (picked.length < 3) return { state: 'more', say: 'Tap three cards.' };
      const r = picked.map((i) => rankOf(runCards[i].card)).sort((a, b) => a - b);
      return picked.length === 3 && r[2] - r[0] === 2 && r[1] - r[0] === 1 ? { state: 'right', say: '+3 for the run.' } : { state: 'wrong', say: 'Those are not in a row. Tap one again to take it back.' };
    },
  },
  {
    title: 'Count a hand', why: 'You keep four cards. A fifth is cut from the deck and counts for you too. Count the fifteens and pairs, then tap the total.',
    show: { 'Your four': EASY, 'The cut': [EASY_CUT] },
    items: [easyTotal - 2, easyTotal, easyTotal + 2].map((n) => ({ text: String(n) })),
    check: choose(1, `${easyTotal}: ${sumUp(easy)}.`, 'Look for 5 with a king (15), then the two 2s.'),
  },
  {
    title: 'A bigger hand', why: 'Patterns overlap: one card can be used again and again. Count every way, then tap the total.',
    show: { 'Your four': HAND, 'The cut': [CUT] },
    items: [handTotal - 4, handTotal, handTotal - 6].map((n) => ({ text: String(n) })),
    check: choose(1, `${handTotal}: ${sumUp(counted)}.`, 'Each 5 makes 15 with the jack and with 4 and 6. Then the pair, then two runs of 4-5-6.'),
  },
  {
    title: 'The crib', why: 'You are dealt six and keep four. The two left from each player make the crib, a spare hand that only the dealer scores. You are not dealing. Tap whether a pair is good to throw.',
    items: [{ text: 'Yes, pairs score' }, { text: 'No, it feeds them' }],
    check: choose(1, 'Right. Their crib: give it as little as you can. Your crib: feed it.', 'The dealer scores the crib. When that is them, your pair is their points.'),
  },
];

// ---- cribbage: the play ----
const pegStep = (title, why, stack, count, text, right, wrong) => {
  const items = cardItems(text);
  const gains = items.map((c) => (count + valueOfRank(rankOf(c.card)) > 31 ? -1 : pegPoints([...stack, rankOf(c.card)], count + valueOfRank(rankOf(c.card)))));
  const best = gains.indexOf(Math.max(...gains));
  return { title, why, items, check: choose(best, right, wrong) };
};
const cribbagePeg = [
  pegStep('Lay cards, keep a count', 'After the crib, you take turns laying one card and saying the total. They led a 10 (count 10). Tap the card that makes 15.', [9], 10, '5D 8C KS', '+2 for fifteen. Exactly 31 also scores 2.', 'That does not make 15. 10 and what else?'),
  pegStep('Pair their card', 'Matching the card just played scores too. They led a 7 (count 7). Tap your best card.', [6], 7, '2C 7D QS', '+2 for a pair. Runs count here as well.', 'One of these matches their 7.'),
  (() => {
    const items = cardItems('6H 9C 3S');
    return {
      title: 'Never over 31', why: 'The count cannot pass 31. It is 27. Tap the card you can play.', items,
      check: choose(2, '30. If none of yours fits you say “go” and they score 1. Here the app says it for both of you when needed.', 'That would take the count past 31.'),
    };
  })(),
];

// ---- Kings Cribbage ----
const tiles = (...values) => values.map((v) => ({ tile: v }));
const kingsTiles = [11, 5, 8, 2];
const lineStep = (title, why, lines, answer, right, wrong) => ({
  title, why, items: lines.map((l) => ({ line: l })), check: choose(answer, right, wrong),
});
const kings = [
  {
    title: 'Tiles score like cards', why: 'Kings Cribbage is cribbage with tiles on a board. Tap tiles that add to 15: a jack, queen or king counts 10.',
    multi: true,
    items: tiles(...kingsTiles),
    check: to15(kingsTiles.map(countFor15), '+2. Fifteens, pairs and runs all score, just as with cards.'),
  },
  lineStep('Lines on the board', 'You lay tiles in a straight line of up to five, and the line must score. Which line is allowed?', [[9, 4], [8, 7], [13, 2]], 1,
    `${NAMES[8]} and ${NAMES[7]} make 15: that line scores ${lineInfo([8, 7]).score}.`, 'That pair of tiles makes no 15, pair or run, so it cannot be laid.'),
  lineStep('Every tile must help', 'No passengers: each tile in a line has to be part of something. Which line is allowed?', [[5, 10, 3], [5, 5, 5], [4, 4, 9]], 1,
    `Three 5s: fifteen and pairs, ${lineInfo([5, 5, 5]).score} points.`, 'One tile there takes part in nothing.'),
  {
    title: 'Join the board', why: 'After the first turn, your tiles must touch what is already down, and every line they make must score. A king is down. What goes beside it?',
    board: [13], items: tiles(3, 5, 8),
    check: choose(1, `King and 5 make 15, ${lineInfo([13, 5]).score} points. Now find turns on a real board.`, 'That makes no 15, pair or run with the king.'),
  },
];

// ---- Texas hold'em ----
const hand = (text) => parseCards(text);
const stronger = (title, why, a, b, names, right, wrong) => ({
  title, why, items: [{ cards: hand(a), text: names[0] }, { cards: hand(b), text: names[1] }],
  check: choose(evaluate(hand(a)) > evaluate(hand(b)) ? 0 : 1, right, wrong),
});
const price = callValue(1 / 3, 90, 30);
const holdem = [
  stronger('Best five cards win', 'You get two cards, five more are shared, and the best five of the seven win the pot. Which wins?', 'KS KD 9C 6H 2S', 'AS QD 9S 6C 2H', ['Pair of kings', 'Ace high'], 'Any pair beats no pair, even against an ace.', 'A pair beats any hand without one.'),
  stronger('Know the order', 'Rarer hands rank higher: pair, two pair, three of a kind, straight (five ranks in a row), flush (five of one suit), full house. Which wins?', '5S 6D 7C 8H 9S', '2H 6H 8H JH KH', ['Straight', 'Flush'], 'A flush is rarer than a straight, so it wins.', 'Five of one suit is rarer than five in a row.'),
  {
    title: 'Your share', why: 'Your share of the pot is how often you win. Four players, nothing seen yet. What is an even share?',
    items: [{ text: '50%' }, { text: '25%' }, { text: '4%' }],
    check: choose(1, 'One in four. Above that, your hand is better than average.', 'Four equal players split the wins four ways.'),
  },
  {
    title: 'Count your outs', why: 'You have four hearts and need a fifth: a flush. A card that completes your hand is an out. Tap one.',
    show: { 'Your two': hand('AH 8H'), 'On the table': hand('KH 4H 9S') },
    items: cardItems('9D 2H QC'),
    check: choose(1, 'Any heart does it: 9 outs. With two cards to come, each out is worth about 4%, so about 36%.', 'That is not a heart, so no flush.'),
  },
  {
    title: 'Is a call worth it?', why: 'The pot holds 90 and it costs 30 to call. You reckon you win 1 time in 3. Call or fold?',
    items: [{ text: 'Call' }, { text: 'Fold' }],
    check: choose(price.value > 0 ? 0 : 1, `You need ${Math.round(price.needed * 100)}% to break even (30 of the 120) and have 33%: call.`, 'You pay 30 to win a pot of 120: you only need 1 in 4.'),
  },
];

// ---- Tripoly ----
const payItems = cardItems('AH AS 2H');
const tripoly = [
  {
    title: 'Chips on the board', why: 'Tripoly is three games in one deal. First: chips sit on certain hearts and runs, and holding the card takes them. Which of these pays?',
    items: payItems,
    check: choose(payItems.findIndex((c) => payCards([c.card]).length), 'The ace of hearts takes its chips. So do the king, queen, jack and ten of hearts.', 'Only the high hearts, and 8-9-10 of one suit, have spaces.'),
  },
  stronger('Then poker', 'Second: your best five cards make a poker hand, and the best takes the chips in the “pot” space. Which wins?', '9S 9D 4C 4H KS', 'AS AD QC 7H 3S', ['Two pair', 'Pair of aces'], 'Two pair beats one pair, even aces.', 'Two pairs beat a single pair.'),
  {
    title: 'Then Michigan', why: 'Third: a run goes up one suit, card by card. Whoever leads must start with their lowest card of that suit. You lead diamonds. Which card?',
    items: cardItems('9D 4D KD'),
    check: choose(1, 'Your lowest. The run goes 4, 5, 6 and on, whoever holds them.', 'You must start the suit with your lowest card.'),
  },
  {
    title: 'Get out first', why: 'First to run out of cards wins Michigan and the chips in the “kitty” space. What are you racing to do?',
    items: [{ text: 'Running out of cards' }, { text: 'Collecting a suit' }],
    check: choose(0, 'First out takes the kitty, and a chip for each card others still hold.', 'Michigan is a race to empty your hand.'),
  },
  {
    title: 'The dealer may swap', why: 'One spare hand is dealt face down. The dealer may trade their whole hand for it, without looking first. When is that worth it?',
    items: [{ text: 'When your hand has little: no pay cards, weak poker' }, { text: 'Always' }],
    check: choose(0, 'Right. You give up what you can see for what you cannot.', 'A strong hand is worth more than an unknown one.'),
  },
];

// ---- Farkle ----
const dieItems = (values) => values.map((die) => ({ die }));
const rollItem = (values) => ({ dice: values });
const pctOf = (n) => `${Math.round(farkleChance(n) * 100)}%`;
/** Tap every die that scores, and no other. */
const tapScoring = (values, wanted, win) => (picked) => {
  if (!picked.length) return { state: 'more', say: 'Tap a die.' };
  if (picked.some((i) => !wanted.includes(i))) return { state: 'wrong', say: `A ${values[picked.find((i) => !wanted.includes(i))]} scores nothing here. Tap it again to take it back.` };
  return picked.length === wanted.length ? { state: 'right', say: win } : { state: 'more', say: 'Yes. There is more.' };
};
const singles = [1, 3, 5, 2];
const triple = [4, 2, 4, 6, 4];
const rolls = [[2, 3, 4, 6, 6], [1, 2, 3, 4, 4], [2, 2, 5, 6, 3]];
const farkle = [
  {
    title: 'First to 10,000', why: 'Farkle is six dice and one question: stop, or roll again? On your turn you roll, set aside dice that score, and choose.',
    items: [{ text: 'Bank the most points, a turn at a time' }, { text: 'Roll the highest numbers' }],
    check: choose(0, 'Banked points are yours. First to 10,000 wins.', 'High faces mean little here. It is about points you keep.'),
  },
  {
    title: '1s and 5s score', why: `On its own a 1 is worth ${scoreSet([1]).points} and a 5 is worth ${scoreSet([5]).points}. Tap every die that scores.`,
    multi: true, items: dieItems(singles),
    check: tapScoring(singles, [0, 2], `+${scoreSet([1, 5]).points}. Other faces score only in groups.`),
  },
  {
    title: 'Three alike', why: 'Three of a number, rolled together, score 100 times that number. Three 1s score more. Tap the three.',
    multi: true, items: dieItems(triple),
    check: tapScoring(triple, [0, 2, 4], `Three 4s: ${scoreSet([4, 4, 4]).points}.`),
  },
  {
    title: 'Farkle', why: 'If a roll has nothing that scores, you lose every point from this turn. Which roll is a farkle?',
    items: rolls.map(rollItem),
    check: choose(rolls.findIndex((r) => !keepsOf(r).length), 'No 1, no 5, no three alike. That turn is gone.', 'That one has a die that scores.'),
  },
  {
    title: 'Fewer dice, more risk', why: 'You roll only the dice you did not set aside. Which roll is more likely to score nothing?',
    items: [{ text: 'Rolling 2 dice' }, { text: 'Rolling 5 dice' }],
    check: choose(0, `Two dice farkle ${pctOf(2)} of the time, five only ${pctOf(5)}.`, 'More dice give more chances to score.'),
  },
  {
    title: 'Hot dice', why: 'If every die you have scores, you pick all six up and keep going, on top of your points. You set aside your last two dice and both score. What next?',
    items: [{ text: 'Roll all six again, or bank' }, { text: 'Your turn is over' }],
    check: choose(0, 'Right. A big turn often comes this way.', 'Your turn goes on, with all six dice back.'),
  },
];

// ---- the island game ----
const textItems = (list) => list.map((text) => ({ text }));
const costItems = textItems(RESOURCES);
const needed = RESOURCES.map((_, r) => r).filter((r) => COSTS.settlement[r]);
const island = [
  {
    title: 'Ten points wins', why: 'In Catan you build on an island. A settlement is worth 1 point and a city 2. What are you collecting cards for?',
    items: textItems(['To build, and reach 10 points', 'To hold the most cards']),
    check: choose(0, 'Cards are only for building. First to 10 points wins.', 'Cards in hand score nothing.'),
  },
  {
    title: 'Two dice pick the hexes', why: 'Each turn two dice are rolled. Every hex with that number pays its neighbors. Which number comes up most?',
    items: textItems(['12', '8', '3']),
    check: choose(1, `8 comes up ${ways(8)} times in 36, 3 only ${ways(3)}, 12 once.`, 'Numbers near 7 are rolled more often.'),
  },
  {
    title: 'Dots are the odds', why: 'The dots under a number say how many of the 36 rolls make it. Which hex pays more often?',
    items: textItems([`A wheat hex with ${ways(4)} dots`, `An ore hex with ${ways(6)} dots`]),
    check: choose(1, `${ways(6)} rolls in 36 against ${ways(4)}.`, 'More dots, more often.'),
  },
  {
    title: 'A corner touches three', why: 'You settle on a corner, so you collect from every hex around it. Which corner collects more often?',
    items: textItems(['Hexes 6, 9 and 4', 'Hexes 2, 11 and 12']),
    check: choose(0, `${ways(6) + ways(9) + ways(4)} rolls in 36, against ${ways(2) + ways(11) + ways(12)}.`, 'Add up the dots: those numbers are rarely rolled.'),
  },
  {
    title: 'What a settlement costs', why: 'Tap every card a new settlement takes: one of each, four in all. Ore is for cities.', multi: true,
    items: costItems,
    check: (picked) => {
      if (!picked.length) return { state: 'more', say: 'Tap a resource.' };
      if (picked.some((i) => !needed.includes(i))) return { state: 'wrong', say: 'No ore in a settlement. Tap it again to take it back.' };
      return picked.length === needed.length ? { state: 'right', say: 'Brick, wood, sheep and wheat. So the corners you pick should cover all four.' } : { state: 'more', say: `${picked.length} of 4.` };
    },
  },
  {
    title: 'Trading with the bank', why: 'Missing a card? Four alike trade to the bank for any one. Harbors make that cheaper. Is trading a good plan to rely on?',
    items: textItems(['Only as a backup', 'Yes: it is as good as rolling it']),
    check: choose(0, 'Four for one is slow. Cover what you need with your corners.', 'It costs four cards to get one.'),
  },
  {
    title: 'The 7', why: 'No hex has a 7. When it is rolled, the robber moves to block a hex, and big hands lose half. How often is a 7 rolled?',
    items: textItems(['About 1 roll in 6', 'About 1 roll in 36']),
    check: choose(0, `${ways(7)} in 36, the most common total. The odds in these levels leave the robber out.`, '7 is the most common total.'),
  },
];

// ---- the bird game ----
const birdGame = [
  {
    title: 'Points on your birds', why: 'Wingspan is a card game about building a nature reserve. At the end you add up points. What counts?',
    items: textItems(['Birds, eggs, stored food and tucked cards', 'Only the birds you play']),
    check: choose(0, 'All of them. An egg, a stored food and a tucked card are 1 point each.', 'Eggs, food stored on birds and tucked cards score too.'),
  },
  {
    title: 'Three rows, three actions', why: 'Your board has three rows. Using a row does its one thing. Which row gets you food?',
    items: textItems(['Grassland', 'Forest', 'Wetland']),
    check: choose(1, 'Forest for food, grassland for eggs, wetland for cards.', 'Grassland lays eggs and wetland draws cards.'),
  },
  {
    title: 'Birds make a row stronger', why: 'Each bird in a row makes its action give more. Which grassland lays more eggs?',
    items: textItems(['One with no birds', 'One with four birds']),
    check: choose(1, `${MAT.grass[4]} eggs instead of ${MAT.grass[0]}, every time.`, 'More birds there, more each time you use it.'),
  },
  {
    title: 'Later places cost eggs', why: 'A row holds five birds. The first place is free; the next ones are paid in eggs. What does the fourth bird in a row cost?',
    items: textItems(['Nothing', `${EGG_COST[3]} eggs`]),
    check: choose(1, 'Second and third cost 1 egg, fourth and fifth cost 2. Each egg paid is a point gone.', 'Only the first place is free.'),
  },
  {
    title: 'Some birds keep working', why: 'A bird with a power does its thing every time you use its row. It tucks a card for 1 point. You use the row 3 more times. How many points does it add?',
    items: textItems(['1', '3', '0']),
    check: choose(1, 'Once each time. Early birds with powers add up.', 'It works every time the row is used: 3 times here.'),
  },
  {
    title: 'The feeder', why: 'Food comes from five dice. Each face is one food, and one face means a bug or a seed. Which food is easier to get?',
    items: textItems(['Fish', 'Bugs']),
    check: choose(1, 'Bugs are on two faces, fish on one.', 'Look at the faces: fish is on only one.'),
  },
];

export const BASICS = { 'cribbage-throw': cribbageCount, 'cribbage-peg': cribbagePeg, 'kings-cribbage': kings, holdem, tripoly, farkle, catan: island, wingspan: birdGame };
