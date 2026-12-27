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

export const BASICS = { 'cribbage-throw': cribbageCount, 'cribbage-peg': cribbagePeg, 'kings-cribbage': kings, holdem, tripoly };
