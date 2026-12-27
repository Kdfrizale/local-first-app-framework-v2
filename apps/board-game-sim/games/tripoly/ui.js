// The Tripoly screen: what your hand collects, whether to trade it for the spare,
// and which suit to lead in Michigan.
import { h, onChange } from '../../lib/ui.js';
import { meanOf, metricOf, standardError } from '../../sim/core.js';
import { evaluate, nameOf } from '../shared/poker.js';
import { SUITS, RANKS, suitOf } from '../cribbage/cards.js';
import { pct, num, signed, many, byRank, chip, bar, pickCards } from '../shared/cards-ui.js';
import { tallyOf, tallyText, record, verdictBox, currentLevel, chooseLevel, noteLevel, levelStrip, moveOn, markDone, BASICS_LEVEL } from '../shared/practice.js';
import { walk } from '../shared/walk.js';
import { SPACES, SPACE_NAMES, payCards, masksOf, handSizes, cardAt } from './rules.js';
import { DEAL, LEAD, leadPosition } from './engine.js';

const GAME = 'tripoly';
const TRIALS = 40_000;

const LEVELS = [
  BASICS_LEVEL,
  { id: 'swap', name: 'Keep or swap', goal: 'You deal. Is your hand better than one you cannot see?' },
  { id: 'lead', name: 'Which suit?', goal: 'You lead in Michigan. Pick the suit that gets your cards out.' },
];

// Kept while the app is open. quiz: the cards were dealt, so you choose first.
const session = { quiz: false, bets: new Map(), judged: new Set(), level: null, passed: null };

export function mountTripoly({ root, store, pool }) {
  let job = null;
  const stop = () => {
    job?.stop();
    job = null;
  };
  const saved = () => ({ players: 4, hand: [], played: [], counts: [], chips: [], last: -1, dealer: true, tab: 'deal', ...store.get('table', GAME) });
  function save(patch) {
    const next = { ...saved(), ...patch };
    const values = { players: next.players, hand: next.hand, played: next.played, counts: next.counts, chips: next.chips, last: next.last, dealer: next.dealer, tab: next.tab };
    return store.has('table', GAME) ? store.update('table', GAME, values) : store.insert('table', { id: GAME, ...values });
  }
  const set = (patch) => save(patch).then(refresh);
  const chipsOf = (s) => SPACES.map((_, i) => s.chips[i] ?? s.players);
  const remaining = (s) => s.hand.filter((c) => !s.played.includes(c));
  // A guess to start from: the deal, less each player's part of what others have played.
  function countsOf(s) {
    const sizes = handSizes(s.hand.length, s.players).slice(0, s.players - 1);
    const theirs = s.played.filter((c) => !s.hand.includes(c)).length;
    return sizes.map((n, i) => s.counts[i] ?? Math.max(1, n - Math.floor(theirs / sizes.length) - (i < theirs % sizes.length ? 1 : 0)));
  }

  // Fixed when the hand is dealt, so passing a level does not change the hand in front of you.
  const levelNow = () => session.level ?? currentLevel(store, GAME, LEVELS);
  const path = h('div', {});
  const lessonBox = h('div', {});
  const setup = h('div', {});
  const results = h('div', { id: 'results' });
  root.append(lessonBox, path, setup, results, howItWorks());
  let shownFor = '';

  /** The first lesson stands alone: true while it is showing. */
  function lesson() {
    const on = levelNow() === 'basics';
    for (const node of [path, setup, results]) node.hidden = on;
    lessonBox.hidden = !on;
    if (on && !lessonBox.firstChild) {
      walk(lessonBox, GAME, () => {
        lessonBox.replaceChildren();
        markDone(store, GAME, 'basics');
        moveOn(store, GAME, LEVELS, 'basics');
        session.level = null;
        deal();
        scrollTo(0, 0);
      });
    }
    return on;
  }

  function refresh() {
    if (lesson()) return;
    const s = saved();
    drawSetup(s);
    const key = JSON.stringify([s.players, s.hand, s.played, countsOf(s), chipsOf(s), s.last, s.dealer, s.tab]);
    if (key === shownFor) return;
    shownFor = key;
    stop();
    results.replaceChildren();
    if (s.hand.length < 4) results.append(h('p', { class: 'muted status' }, 'Enter the cards you were dealt.'));
    else if (s.tab === 'deal') analyseDeal(s);
    else analyseLead(s);
  }

  function drawPath() {
    path.replaceChildren(levelStrip(store, GAME, LEVELS, levelNow(), (id) => {
      chooseLevel(store, GAME, id);
      session.level = id;
      if (id === 'basics') refresh();
      else deal();
    }));
  }

  function drawSetup(s) {
    drawPath();
    setup.classList.toggle('inlevel', levelNow() !== 'free' && session.quiz);
    // Left alone while a number is being typed, so the keyboard stays put.
    if (setup.contains(document.activeElement) && document.activeElement.tagName === 'INPUT') return;
    const tabs = h('nav', { class: 'tabs two', 'aria-label': 'Tripoly' },
      ...[['deal', 'Before you play'], ['lead', 'Michigan lead']].map(([id, name]) => h('button', { type: 'button', 'data-tab': id, 'aria-pressed': String(s.tab === id), onclick: () => set({ tab: id }) }, name)));
    const players = h('select', { id: 'players', onchange: (e) => set({ players: Number(e.target.value), counts: [], chips: [] }) },
      ...Array.from({ length: 8 }, (_, i) => h('option', { value: i + 2, selected: s.players === i + 2 }, `${i + 2} players`)));
    const slots = h('button', { type: 'button', class: 'slots hand-part', id: 'pick-hand', 'aria-label': 'Choose your cards', onclick: () => pickCards({
      title: 'Your cards', max: 26, min: 4, picked: s.hand, onDone: (cards) => {
        session.quiz = false;
        set({ hand: cards, counts: [], played: [] });
      },
    }) }, ...(s.hand.length ? [...s.hand].sort(byRank).sort((a, b) => suitOf(a) - suitOf(b)).map((c) => chip(c, { small: true })) : [h('span', { class: 'card empty' }, '+')]));
    const number = (label, value, onSet, attr) => h('label', {}, label, h('input', {
      type: 'number', inputmode: 'numeric', min: 0, value, ...attr, onchange: (e) => onSet(Math.max(0, Math.round(Number(e.target.value) || 0))),
    }));
    const chips = chipsOf(s);
    setup.replaceChildren(tabs,
      h('div', { class: 'row' }, h('label', {}, 'Around the table', players)),
      h('h3', { class: 'hand-part' }, 'Your cards'), slots,
      h('div', { class: 'row' },
        h('button', { type: 'button', class: 'quiet', id: 'deal', onclick: () => deal() }, `Deal a random hand (${Math.floor(52 / (s.players + 1))} cards)`)),
      h('details', { class: 'panel', id: 'chips' }, h('summary', {}, 'Chips on the board'),
        h('div', { class: 'chipgrid' }, ...SPACE_NAMES.map((name, i) => number(name, chips[i], (v) => {
          const next = chipsOf(saved());
          next[i] = v;
          set({ chips: next });
        }, { 'data-space': SPACES[i] })))));
    if (s.tab === 'deal') {
      setup.append(h('label', { class: 'opt' }, h('input', { type: 'checkbox', id: 'dealer', checked: s.dealer, onchange: (e) => set({ dealer: e.target.checked }) }), ' I am the dealer (may swap for the spare)'));
      return;
    }
    const left = remaining(s);
    const table = h('details', { class: 'panel', open: session.showTable, ontoggle: (e) => (session.showTable = e.target.open) }, h('summary', {}, 'A game in progress: cards played and held'));
    setup.append(table);
    table.append(
      h('h3', {}, 'Cards already played in Michigan'),
      h('button', { type: 'button', class: 'slots', id: 'pick-played', 'aria-label': 'Choose the cards already played', onclick: () => pickCards({
        title: 'Played so far', max: 51, min: 0, picked: s.played, onDone: (cards) => set({ played: cards, counts: [] }),
      }) }, ...(s.played.length ? [...s.played].sort(byRank).sort((a, b) => suitOf(a) - suitOf(b)).map((c) => chip(c, { small: true })) : [h('span', { class: 'card empty' }, '+')])),
      h('p', { class: 'muted', id: 'holding' }, s.hand.length ? `You still hold ${left.length} of your ${s.hand.length}.` : ''),
      h('h3', {}, 'Cards the others still hold'),
      h('p', { class: 'muted' }, 'In turn order, starting with the player on your left.'),
      h('div', { class: 'chipgrid' }, ...countsOf(s).map((n, i) => number(`Player ${i + 2}`, n, (v) => {
        const next = countsOf(saved());
        next[i] = v;
        set({ counts: next });
      }, { 'data-count': i }))),
      h('label', {}, 'Suit of the run that just ended (you may not lead it)',
        h('select', { id: 'last', onchange: (e) => set({ last: Number(e.target.value) }) },
          h('option', { value: -1, selected: s.last < 0 }, 'None: the first lead'),
          ...SUITS.map((name, i) => h('option', { value: i, selected: s.last === i }, name)))));
  }

  function deal() {
    const deck = Array.from({ length: 52 }, (_, c) => c);
    const n = Math.floor(52 / (saved().players + 1));
    session.quiz = true;
    session.passed = null;
    session.level = levelNow();
    const hand = Array.from({ length: n }, () => deck.splice(Math.floor(Math.random() * deck.length), 1)[0]);
    const extra = session.level === 'swap' ? { tab: 'deal', dealer: true } : session.level === 'lead' ? { tab: 'lead', last: -1 } : {};
    return set({ hand, counts: [], played: [], ...extra });
  }

  const nextHand = () => h('button', { type: 'button', class: 'primary wide', id: 'next-hand', onclick: () => {
    if (session.passed) {
      moveOn(store, GAME, LEVELS, session.passed);
      session.level = null;
    }
    deal();
    scrollTo(0, 0);
  } }, session.passed ? 'Level passed: next level' : 'Next hand');

  /**
   * In a dealt hand, your choice comes first. The answer is worked out behind it
   * and `answers` stays hidden until you pick. Returns what to call with the result.
   */
  function choice(question, options, answers, level) {
    const key = shownFor;
    const box = h('div', { id: 'bet' });
    let latest = null;
    const judge = () => {
      const picked = session.bets.get(key);
      if (picked === undefined) return;
      if (!latest) return box.replaceChildren(h('p', { class: 'muted', role: 'status' }, 'Checking your choice…'));
      const { good, title, lines, idea } = latest(picked);
      let score = tallyOf(store, GAME);
      if (!session.judged.has(key)) {
        session.judged.add(key);
        score = record(store, GAME, good);
        if (levelNow() === level && noteLevel(store, GAME, level, good).justPassed) session.passed = level;
      }
      const verdict = verdictBox({ good, title, lines, actions: [nextHand()], note: tallyText(score) });
      if (idea) verdict.querySelector('.row').before(h('p', { class: 'idea' }, h('b', {}, 'Remember: '), idea));
      box.replaceChildren(verdict);
    };
    answers.hidden = !session.bets.has(key);
    if (session.bets.has(key)) judge();
    else {
      box.append(h('section', { class: 'panel' }, h('h3', {}, question),
        h('div', { class: 'row thirds' }, ...options.map(([value, label]) => h('button', { type: 'button', 'data-guess': value, onclick: () => {
          session.bets.set(key, value);
          answers.hidden = false;
          judge();
        } }, label)))));
    }
    results.append(box);
    return (result) => {
      latest = result;
      judge();
    };
  }

  function run(kind, input, onDone, into = results, onFinal = () => {}) {
    const key = shownFor;
    const status = h('p', { class: 'muted status', role: 'status', 'data-done': 'false' }, 'Playing it out…');
    const out = h('div', {});
    into.append(out);
    results.append(status);
    let painted = 0;
    const paint = (tally, finished) => {
      out.replaceChildren(...onDone(tally));
      status.dataset.done = String(finished);
      status.textContent = `${many(tally.trials)} deals played${finished ? '.' : '…'}`;
    };
    job = pool.run({
      game: GAME, kind, input, trials: TRIALS, chunk: 1000,
      onProgress: (tally, done, wanted) => {
        if (key === shownFor && done < wanted && performance.now() - painted > 300) {
          painted = performance.now();
          paint(tally, false);
        }
      },
    });
    job.promise.then((end) => {
      if (!end || key !== shownFor) return;
      paint(end.tally, true);
      onFinal(end.tally);
    }).catch((e) => results.replaceChildren(h('p', { class: 'warn', role: 'alert' }, `Could not work it out: ${e.message}`)));
  }

  /** The part that favours the winner most, then the one that pulls the other way. */
  function reasonsFor(parts, winner, sure) {
    if (!sure) return [];
    const loser = winner === 'keep' ? 'swap' : 'keep';
    const best = parts.find((p) => p[winner] > p[loser]);
    const against = parts.find((p) => p[loser] > p[winner]);
    const out = [];
    if (best) out.push(`${winner === 'keep' ? 'Keeping' : 'Swapping'} wins mostly through ${best.name}: ${best.say(best[winner])} against ${best.say(best[loser])}.`);
    if (against) out.push(`It gives up some on ${against.name}: ${against.say(against[winner])} against ${against.say(against[loser])}.`);
    return out;
  }

  /** A thing to reuse, taken from whatever actually decided it. */
  function ideaFor(parts, winner) {
    const loser = winner === 'keep' ? 'swap' : 'keep';
    const best = parts.find((p) => p[winner] > p[loser]);
    if (!best) return '';
    if (best.name === 'the poker pot') return 'check your poker hand as well as your pay cards: it plays for the pot.';
    if (best.name === 'the pay cards') return winner === 'keep' ? 'pay cards you hold are chips you give up if you swap.' : 'with few pay cards, you give up little by taking the spare.';
    return 'how your hand plays in Michigan counts too.';
  }

  /** What you hold in one suit, said plainly. */
  function suitFacts(hand, suit) {
    const held = hand.filter((c) => suitOf(c) === suit).sort((a, b) => ((a % 13 || 13) - (b % 13 || 13)));
    const ace = held.some((c) => c % 13 === 0);
    return `${SUITS[suit]}: you hold ${held.length} (${held.map((c) => RANKS[c % 13]).join(' ')}), ${ace ? 'with the ace: if the run gets there, you lead again' : 'no ace'}.`;
  }

  function analyseDeal(s) {
    const chips = chipsOf(s);
    const takes = payCards(s.hand);
    const choose = s.dealer;
    const answers = h('div', { id: 'answers' });
    const decided = choose && session.quiz ? choice('Your choice: keep this hand, or swap it for the spare?', [['keep', 'Keep'], ['swap', 'Swap']], answers, 'swap') : null;
    results.append(h('section', { class: 'panel', id: 'hearts' },
      h('h3', {}, takes.length ? `Your pay cards take: ${takes.map((t) => SPACE_NAMES[SPACES.indexOf(t)]).join(', ')}` : 'No pay cards in this hand'),
      h('p', {}, takes.length ? `${takes.reduce((sum, t) => sum + chips[SPACES.indexOf(t)], 0)} chips on those spaces${takes.includes('eightNineTen') ? ', less any share of 8-9-10 with someone holding another suit’s' : ''}.` : ''),
      h('p', {}, `Your best poker hand: ${nameOf(evaluate(s.hand)).toLowerCase()}.`)));
    results.append(answers);
    const judgeSwap = (tally) => decided?.((picked) => {
      const gap = meanOf(tally, 0) - meanOf(tally, 1);
      const sure = Math.abs(gap) > 2 * standardError(tally, 0, 1);
      const good = !sure || picked === (gap > 0 ? 'keep' : 'swap');
      const m = (option, k) => metricOf(tally, option, k);
      const parts = [
        { name: 'the pay cards', keep: m(0, DEAL.hearts), swap: m(1, DEAL.hearts), say: (v) => `${num(v)} chips`, weight: 1 },
        { name: 'Michigan', keep: m(0, DEAL.michigan), swap: m(1, DEAL.michigan), say: (v) => `${signed(v)} chips`, weight: 1 },
        { name: 'the poker pot', keep: m(0, DEAL.pokerShare), swap: m(1, DEAL.pokerShare), say: (v) => `a ${pct(v, 0)} chance`, weight: chips[SPACES.indexOf('pot')] * s.players },
      ].sort((a, b) => Math.abs(b.keep - b.swap) * b.weight - Math.abs(a.keep - a.swap) * a.weight);
      return {
        good,
        title: !sure ? 'Either is fine: too close to call' : good ? `Right: ${picked} it` : `Better to ${gap > 0 ? 'keep' : 'swap'}`,
        lines: [...(sure ? [`Keeping averages ${signed(meanOf(tally, 0))} chips, swapping ${signed(meanOf(tally, 1))}.`] : []),
          ...reasonsFor(parts, gap > 0 ? 'keep' : 'swap', sure)],
        idea: sure ? ideaFor(parts, gap > 0 ? 'keep' : 'swap') : '',
      };
    });
    run('deal', { hand: s.hand, players: s.players, chips, choose }, (tally) => {
      const m = (option, k) => metricOf(tally, option, k);
      const rows = [['Chips from pay cards', DEAL.hearts, (v) => num(v)], ['Chance you take the poker pot', DEAL.pokerShare, (v) => pct(v)], ['Michigan, chips won or paid', DEAL.michigan, (v) => signed(v)], ['Chance you go out first', DEAL.goOut, (v) => pct(v)]];
      const table = h('table', {},
        h('thead', {}, h('tr', {}, h('th', {}, ''), h('th', {}, choose ? 'Keep' : 'Your hand'), choose ? h('th', {}, 'Swap') : null)),
        h('tbody', {}, ...rows.map(([label, k, show]) => h('tr', {}, h('th', {}, label), h('td', {}, show(m(0, k))), choose ? h('td', {}, show(m(1, k))) : null)),
          h('tr', {}, h('th', {}, 'Chips expected in all'), h('td', { id: 'keep-value' }, signed(meanOf(tally, 0))), choose ? h('td', { id: 'swap-value' }, signed(meanOf(tally, 1))) : null)));
      if (!choose) return [h('section', { class: 'answer' }, h('p', { class: 'label' }, 'This hand, on average'), h('p', { class: 'figures' }, h('b', {}, `${signed(meanOf(tally, 0))} chips`)), table)];
      const gap = meanOf(tally, 0) - meanOf(tally, 1);
      const sure = Math.abs(gap) > 2 * standardError(tally, 0, 1);
      return [h('section', { class: 'answer' },
        h('p', { class: 'figures' }, h('b', { id: 'verdict' }, !sure ? 'Too close to call' : gap > 0 ? 'Keep your hand' : 'Swap for the spare')),
        h('p', {}, sure ? `It is worth about ${num(Math.abs(Number(meanOf(tally, 0).toFixed(1)) - Number(meanOf(tally, 1).toFixed(1))))} more chips on average.` : 'Neither is clearly better.'),
        table,
        h('p', { class: 'muted' }, 'Swapping is judged against every spare hand you might find, since you may not look first.'))];
    }, answers, judgeSwap);
  }

  function analyseLead(s) {
    const hand = remaining(s);
    const input = { hand, played: s.played, counts: countsOf(s), last: s.last, kitty: chipsOf(s)[SPACES.indexOf('kitty')] };
    let position;
    try {
      if (!hand.length) throw new Error('You have no cards left.');
      position = leadPosition(input);
    } catch (e) {
      results.append(h('p', { class: 'warn status', role: 'alert', 'data-done': 'true' }, e.message));
      return;
    }
    if (position.dead.length) {
      results.append(h('p', { class: 'muted', id: 'dead' }, `No one can hold ${position.dead.map((c) => RANKS[c % 13] + SUITS[suitOf(c)]).join(' ')}: a run stopped there, so it is in the spare.`));
    }
    const lows = masksOf(hand).map((m, suit) => (m ? cardAt(suit, 31 - Math.clz32(m & -m)) : null));
    const answers = h('div', { id: 'answers' });
    const decided = session.quiz && position.suits.length > 1
      ? choice('Your choice: which suit would you lead?', position.suits.map((suit) => [suit, SUITS[suit]]), answers, 'lead') : null;
    results.append(answers);
    const judgeLead = (tally) => decided?.((picked) => {
      const list = position.suits.map((suit, i) => ({ suit, i, value: meanOf(tally, i) })).sort((a, b) => b.value - a.value);
      const top = list[0];
      const mine = list.find((x) => x.suit === picked);
      const good = mine === top || top.value - mine.value <= 2 * standardError(tally, top.i, mine.i);
      const hasAce = (suit) => hand.some((c) => suitOf(c) === suit && c % 13 === 0);
      return {
        idea: !good && hasAce(top.suit) && !hasAce(picked) ? 'an ace in the suit you lead can bring the lead back to you.' : '',
        good,
        title: mine === top ? `${SUITS[picked]} is the best lead` : good ? `${SUITS[picked]} is as good as any` : `Better to lead ${SUITS[top.suit]}`,
        lines: mine === top ? [suitFacts(hand, picked)] : [suitFacts(hand, picked), suitFacts(hand, top.suit), `${SUITS[picked]} averages ${signed(mine.value, 2)} chips and ${SUITS[top.suit]} ${signed(top.value, 2)}. You go out first ${pct(metricOf(tally, mine.i, LEAD.win))} of the time with ${SUITS[picked]}, ${pct(metricOf(tally, top.i, LEAD.win))} with ${SUITS[top.suit]}.`],
      };
    });
    run('lead', input, (tally) => {
      const list = position.suits.map((suit, i) => ({ suit, i, value: meanOf(tally, i) })).sort((a, b) => b.value - a.value);
      const top = list[0];
      const tied = list.filter((x) => x !== top && top.value - x.value <= 2 * standardError(tally, top.i, x.i));
      return [h('p', { class: 'sure headline', id: 'lead-verdict' }, list.length === 1 ? 'Only one suit can be led.' : tied.length ? `Too close to call between ${[top, ...tied].map((x) => SUITS[x.suit]).join(' and ')}.` : `Lead ${SUITS[top.suit]}.`),
        h('ul', { class: 'options' }, ...list.map((x, n) => {
        const m = (k) => metricOf(tally, x.i, k);
        return h('li', { class: n === 0 ? 'best' : false, 'data-suit': x.suit },
          h('div', { class: 'play' }, h('span', { class: 'who' }, chip(lows[x.suit]), h('b', {}, `Lead ${SUITS[x.suit]}`)), h('span', { class: 'value' }, h('b', {}, `${signed(x.value, 2)}`), h('small', {}, 'chips'))),
          h('p', {}, `You go out first ${pct(m(LEAD.win))} of the time, and are left with ${num(m(LEAD.cardsLeft))} cards on average.`),
          h('span', { class: 'meter block' }, bar('seg hand', m(LEAD.win))));
      }))];
    }, answers, judgeLead);
  }

  function howItWorks() {
    return h('details', { class: 'panel' }, h('summary', {}, 'The rules and assumptions used'),
      h('p', {}, 'Each player puts a chip on all nine spaces. All 52 cards are dealt, with one spare hand. A♥ K♥ Q♥ J♥ 10♥ take their spaces, K♥ with Q♥ also takes K-Q, and 8-9-10 of one suit takes its space (shared if two players have one). Michigan: lead your lowest card of a suit, the run goes up to the ace, whoever stops it leads another suit, and going out wins the kitty plus a chip for every card the others hold.'),
      h('p', {}, 'Assumed: the poker round is a straight showdown with no betting or folding; other players lead their longest suit; the poker winner leads first; and the dealer’s swap is free (auctioning the spare is not worked out). Rules differ between homes: check these against yours.'),
      h('p', {}, 'For the Michigan lead, the other hands are dealt at random from the cards not seen, apart from those a finished run shows to be in the spare.'));
  }

  const unsubscribe = onChange(store, () => refresh());
  if (!store.has('table', GAME) && levelNow() !== 'basics') deal(); // a first hand to try
  else refresh();
  return () => {
    unsubscribe?.();
    stop();
    for (const d of document.querySelectorAll('dialog.picker')) d.remove();
  };
}
