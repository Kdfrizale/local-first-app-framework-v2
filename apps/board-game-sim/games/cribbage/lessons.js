// What the practice levels deal, and the one idea a result is allowed to teach.
// An idea is only offered when the card the simulator ranks best actually shows
// it and your choice did not.
import { drawToFront } from '../../sim/rng.js';
import { DECK, rankOf, valueOfRank } from './cards.js';
import { splitValues } from './discard.js';
import { pegPoints } from './peg.js';
import { lineInfo } from '../kings-cribbage/line.js';
import { pegTable } from './engine.js';
import { dealPractice, advance } from './opponent.js';

export const THROW_LEVELS = [
  { id: 'count', name: 'Count your hand', goal: 'Keep the four that score the most.' },
  { id: 'feed', name: 'Feed your crib', goal: 'It is your crib. What you throw still scores for you.' },
  { id: 'starve', name: 'Starve their crib', goal: 'It is their crib. Give it as little as you can.' },
  { id: 'flip', name: 'Whose crib?', goal: 'The right throw changes with whose crib it is. Look first.' },
  { id: 'late', name: 'Near the end', goal: 'The score is close to 121. Play to win, not for points.' },
];

export const PEG_LEVELS = [
  { id: 'lead', name: 'Lead safely', goal: 'You go first. Lead a card that is hard to score on.' },
  { id: 'take', name: 'Take the points', goal: 'They have led. Can you score, and is it worth it?' },
  { id: 'setup', name: 'Watch the count', goal: 'Some counts hand them points. Leave a safe one.' },
];

/** What a pair of thrown cards carries into a crib. */
export function throwFeatures([a, b]) {
  const [x, y] = [rankOf(a), rankOf(b)];
  return { five: x === 4 || y === 4, pair: x === y, fifteen: valueOfRank(x) + valueOfRank(y) === 15, near: Math.abs(x - y) === 1, king: x === 12 || y === 12 };
}
const rich = (f) => f.five || f.pair || f.fifteen;
const top = (list, key) => list.reduce((best, s) => (s[key] > best[key] ? s : best));
const sameThrow = (a, b) => a.thrown.every((c) => b.thrown.includes(c));

function sixCards(rng) {
  return drawToFront(DECK.slice(), 6, rng).slice(0, 6);
}

/** Does this deal ask the level's question, clearly? */
export function throwFits(level, cards, dealer) {
  const all = splitValues(cards, dealer);
  const best = top(all, 'total');
  if (level === 'count') {
    const rest = all.filter((s) => s !== best).map((s) => s.hand);
    return sameThrow(best, top(all, 'hand')) && best.hand - Math.max(...rest) >= 1.5;
  }
  if (level === 'feed') {
    const poor = all.filter((s) => !rich(throwFeatures(s.thrown)));
    return dealer && rich(throwFeatures(best.thrown)) && poor.length > 0 && best.total - top(poor, 'total').total >= 1;
  }
  if (level === 'starve') {
    const greedy = top(all, 'hand');
    const g = throwFeatures(greedy.thrown);
    return !dealer && (rich(g) || g.near) && !rich(throwFeatures(best.thrown)) && best.total - greedy.total >= 0.7;
  }
  if (level === 'flip') {
    const other = splitValues(cards, !dealer);
    const there = top(other, 'total');
    const value = (list, s) => list.find((t) => sameThrow(s, t)).total;
    return !sameThrow(best, there) && best.total - value(all, there) >= 1 && there.total - value(other, best) >= 1;
  }
  return true;
}

/** A deal for a throwing level: six cards, whose crib, and the score. */
export function dealThrowLevel(level, rng) {
  for (let attempt = 0; ; attempt++) {
    const cards = sixCards(rng);
    const dealer = level === 'feed' ? true : level === 'starve' ? false : rng() < 0.5;
    if (!throwFits(level, cards, dealer) && attempt < 4000) continue;
    const late = level === 'late';
    return { cards, dealer, me: late ? 100 + Math.floor(rng() * 15) : 0, them: late ? 100 + Math.floor(rng() * 15) : 0 };
  }
}

/**
 * The idea behind the best throw, or ''. `mine` and `best` are rows with
 * { thrown, hand: { mean }, cribNet }.
 */
export function throwIdea(mine, best, dealer) {
  const m = throwFeatures(mine.thrown);
  const b = throwFeatures(best.thrown);
  if (!dealer && m.five && !b.five) return 'Keep your fives out of their crib. Any ten-card turns one into 15.';
  if (!dealer && (rich(m) || m.near) && !rich(b) && !b.near) return 'Into their crib, throw cards far apart: no pair, no fifteen, no neighbours.';
  if (dealer && rich(b) && !rich(m)) return 'Into your own crib, a five, a pair or two cards making 15 pay you back.';
  if (best.hand.mean - mine.hand.mean >= 1) return 'Count your hand first. Those four score for certain; the crib only might.';
  if (!dealer && mine.hand.mean > best.hand.mean && best.cribNet > mine.cribNet) return 'A bigger hand is not worth it when it fills their crib.';
  if (!dealer && b.king && !m.king) return 'A king is a safe card to give away: it makes the fewest runs.';
  return '';
}

/**
 * The idea behind the best pegging card, or ''. Rows are
 * { r, count, now, scores }, where `count` is the count after the card.
 */
export function pegIdea(mine, best, before) {
  const risky = (row) => row.count === 5 || row.count === 21;
  if (risky(mine) && !risky(best)) return `Do not leave the count at ${mine.count}. Any ten-card then makes ${mine.count === 5 ? 15 : 31}.`;
  if (before === 0 && (mine.r === 4 || mine.r >= 9) && best.r < 4) return 'Lead a card under five: no single card of theirs can then make 15.';
  if (best.now > mine.now && best.now > 0) return 'Take the points when they are there: 15, 31, pairs and runs.';
  if (mine.now > 0 && best.now === 0 && mine.scores > best.scores + 0.05) return 'Points now can cost more back. Look at what they can answer with.';
  if (mine.r < 4 && best.r > 6 && before > 0) return 'Hold your low cards. They win the go and reach 31 later.';
  if (mine.scores > best.scores + 0.15) return 'Play the card they are least likely to score on.';
  return '';
}

/** A practice hand whose first decision asks the level's question. */
export function dealPegLevel(level, rng) {
  const dealer = level !== 'lead';
  for (let attempt = 0; ; attempt++) {
    const hand = dealPractice(rng, dealer);
    const events = advance(hand, { dealer, events: [] });
    const table = pegTable({ keep: hand.keep, dealer, events });
    const after = (r) => table.count + valueOfRank(r);
    const mine = table.mine;
    const fits = level === 'lead' ? mine.some((r) => r === 4 || r >= 9) && mine.some((r) => r < 4)
      : level === 'take' ? table.legal.length > 1 && table.legal.some((r) => pegPoints([...table.stack, r], after(r)) > 0)
        : table.legal.some((r) => after(r) === 5 || after(r) === 21) && table.legal.some((r) => after(r) !== 5 && after(r) !== 21);
    if (fits || attempt > 3000) return { hand, dealer };
  }
}

/** What four kept cards score before the cut, said part by part. */
export function countKeep(keep) {
  const info = lineInfo(keep.map((c) => rankOf(c) + 1));
  const parts = [['fifteens', info.fifteens], ['pairs', info.pairs], ['runs', info.runs]].filter(([, n]) => n);
  return parts.length ? `${parts.map(([name, n]) => `${name} ${n}`).join(' + ')} = ${info.score}` : 'nothing yet';
}

/** "wins about 3 fewer games in 100" said of a gap in win chance. */
export const gamesIn100 = (gap) => (gap * 100 < 0.95 ? 'under 1 game in 100' : `about ${Math.round(gap * 100)} ${Math.round(gap * 100) === 1 ? 'game' : 'games'} in 100`);
