// Poker ranking and Michigan rummy written a second time, the slow plain way,
// sharing no code with the app's.

const rank = (c) => ((c % 13) === 0 ? 14 : (c % 13) + 1); // 2..14
const suit = (c) => Math.floor(c / 13);

/** Five cards as [category, then the ranks that break ties]. */
export function five(cards) {
  const ranks = cards.map(rank).sort((a, b) => b - a);
  const groups = [...new Set(ranks)]
    .map((r) => [ranks.filter((x) => x === r).length, r])
    .sort((a, b) => b[0] - a[0] || b[1] - a[1]);
  const flush = cards.every((c) => suit(c) === suit(cards[0]));
  let top = 0;
  if (groups.length === 5) {
    if (ranks[0] - ranks[4] === 4) top = ranks[0];
    else if (ranks.join() === '14,5,4,3,2') top = 5;
  }
  const kickers = groups.map((g) => g[1]);
  if (top && flush) return [8, top];
  if (groups[0][0] === 4) return [7, ...kickers];
  if (groups[0][0] === 3 && groups[1][0] === 2) return [6, ...kickers];
  if (flush) return [5, ...ranks];
  if (top) return [4, top];
  if (groups[0][0] === 3) return [3, ...kickers];
  if (groups[0][0] === 2 && groups[1][0] === 2) return [2, ...kickers];
  if (groups[0][0] === 2) return [1, ...kickers];
  return [0, ...ranks];
}

export function compare(a, b) {
  for (let i = 0; i < Math.max(a.length, b.length); i++) if (a[i] !== b[i]) return (a[i] ?? 0) - (b[i] ?? 0);
  return 0;
}

/** The best five of any number of cards: every five are tried. */
export function best(cards) {
  let top = null;
  const pick = (from, chosen) => {
    if (chosen.length === 5) {
      const value = five(chosen);
      if (!top || compare(value, top) > 0) top = value;
      return;
    }
    for (let i = from; i <= cards.length - (5 - chosen.length); i++) pick(i + 1, [...chosen, cards[i]]);
  };
  pick(0, []);
  return top;
}

/**
 * Michigan from hands of card numbers. leadOf(cards, last) names the suit led
 * when no suit is asked for. Returns { winner, left }.
 */
export function playMichigan(deal, leader, suitAsked, lastSuit, leadOf) {
  const hands = deal.map((cards) => new Set(cards));
  const left = () => hands.map((h) => h.size);
  const out = hands.findIndex((h) => !h.size);
  if (out >= 0) return { winner: out, left: left() };
  let turn = leader;
  let last = lastSuit;
  let asked = suitAsked;
  for (;;) {
    let player = null;
    for (let k = 0; k < hands.length && player === null; k++) {
      const q = (turn + k) % hands.length;
      if ([...hands[q]].some((c) => suit(c) !== last)) player = q;
    }
    if (player === null) return { winner: -1, left: left() };
    const has = (s) => [...hands[player]].some((c) => suit(c) === s);
    const s = asked >= 0 && player === leader && asked !== last && has(asked) ? asked : leadOf([...hands[player]], last);
    asked = -1;
    let card = [...hands[player]].filter((c) => suit(c) === s).sort((a, b) => rank(a) - rank(b))[0];
    let holder = player;
    while (holder >= 0) {
      hands[holder].delete(card);
      if (!hands[holder].size) return { winner: holder, left: left() };
      turn = holder;
      if (rank(card) === 14) break;
      const next = rank(card) + 1;
      card = suit(card) * 13 + (next === 14 ? 0 : next - 1);
      holder = hands.findIndex((h) => h.has(card));
    }
    last = s;
  }
}

/** The longest suit; of equals, the one whose lowest card is lowest, then spades first. */
export function longestSuit(cards, last) {
  const options = [0, 1, 2, 3]
    .filter((s) => s !== last)
    .map((s) => ({ s, mine: cards.filter((c) => suit(c) === s) }))
    .filter((o) => o.mine.length)
    .sort((a, b) => b.mine.length - a.mine.length || Math.min(...a.mine.map(rank)) - Math.min(...b.mine.map(rank)) || a.s - b.s);
  return options[0].s;
}
