// The hold'em screen: your two cards, what is on the table, and how often you win.
import { h, onChange } from '../../lib/ui.js';
import { meanOf, metricOf, standardError } from '../../sim/core.js';
import { CATEGORIES } from '../shared/poker.js';
import { pct, num, many, byRank, chip, bar, pickCards } from '../shared/cards-ui.js';
import { tallyOf, tallyText, record, verdictBox, currentLevel, chooseLevel, noteLevel, levelStrip, moveOn, markDone, BASICS_LEVEL } from '../shared/practice.js';
import { walk } from '../shared/walk.js';
import { METRICS, countable, standing, outs, callValue, drawOf, completeChance } from './engine.js';

const GAME = 'holdem';
const TRIALS = 200_000;
const RANGES = [[100, 'Any two cards'], [50, 'Their better half'], [30, 'Strong hands (top 30%)'], [15, 'Very strong (top 15%)'], [5, 'Premium only (top 5%)']];

const LEVELS = [
  BASICS_LEVEL,
  { id: 'strength', name: 'Strong or weak?', goal: 'Two cards, nothing on the table. Guess your share of the pot.' },
  { id: 'outs', name: 'Count your outs', goal: 'You are one card short. Count the cards that finish your hand.' },
  { id: 'call', name: 'Call or fold', goal: 'The pot names a price. Is your chance worth it?' },
];
const CLOSE = 0.1; // a guess this near counts

// Kept while the app is open. quiz: the cards were dealt, so you answer first.
const session = { quiz: false, outsPicks: new Map(), guess: 50, bets: new Map(), judged: new Set(), prices: new Map(), level: null, passed: null };

export function mountHoldem({ root, store, pool }) {
  let job = null;
  const stop = () => {
    job?.stop();
    job = null;
  };
  const saved = () => ({ hole: [], board: [], opponents: 1, range: 100, pot: 0, toCall: 0, ...store.get('table', GAME) });
  function save(patch) {
    const next = { ...saved(), ...patch };
    const values = { hole: next.hole, board: next.board, opponents: next.opponents, range: next.range, pot: next.pot, toCall: next.toCall };
    return store.has('table', GAME) ? store.update('table', GAME, values) : store.insert('table', { id: GAME, ...values });
  }

  // Fixed when the hand is dealt, so passing a level does not change the hand in front of you.
  const levelNow = () => session.level ?? currentLevel(store, GAME, LEVELS);
  const setup = h('div', {});
  const results = h('div', { id: 'results' });
  const money = h('section', { class: 'panel', id: 'call' });
  const ownCall = h('details', { class: 'panel', id: 'own-call' }, h('summary', {}, 'Work out a call at your table'), money);
  const path = h('div', {});
  const lessonBox = h('div', {});
  root.append(lessonBox, path, setup, results, ownCall, howItWorks());

  let shownFor = '';
  let equity = null; // the latest figure, for the calling sum

  /** The first lesson stands alone: true while it is showing. */
  function lesson() {
    const on = levelNow() === 'basics';
    for (const node of [path, setup, results, ownCall]) node.hidden = on;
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
    drawSetup();
    const s = saved();
    const key = JSON.stringify([s.hole, s.board, s.opponents, s.range]);
    if (key !== shownFor) {
      shownFor = key;
      analyse(s);
    }
    drawMoney();
  }

  const asking = () => session.quiz && !session.bets.has(shownFor);

  function drawSetup() {
    const s = saved();
    const inLevel = session.quiz && levelNow() !== 'free';
    path.replaceChildren(levelStrip(store, GAME, LEVELS, levelNow(), (id) => {
      chooseLevel(store, GAME, id);
      session.level = id;
      if (id === 'basics') refresh();
      else deal();
    }));
    ownCall.hidden = inLevel;
    const slots = (id, title, cards, size, onDone, max, min = max) => h('div', {},
      h('h3', {}, title),
      h('button', { type: 'button', class: 'slots', id, 'aria-label': `Choose: ${title}`, onclick: () => pickCards({
        title, max, min, picked: cards, blocked: [...s.hole, ...s.board].filter((c) => !cards.includes(c)), onDone: (got) => {
          session.quiz = false;
          onDone(got);
        },
      }) }, ...(cards.length ? [...cards].map((c) => chip(c)) : []), ...Array.from({ length: Math.max(0, size - cards.length) }, () => h('span', { class: 'card empty' }, '+'))));
    const opponents = h('select', { id: 'opponents', onchange: (e) => save({ opponents: Number(e.target.value) }).then(refresh) },
      ...Array.from({ length: 9 }, (_, i) => h('option', { value: i + 1, selected: s.opponents === i + 1 }, `${i + 1} ${i ? 'opponents' : 'opponent'}`)));
    const range = h('select', { id: 'range', onchange: (e) => save({ range: Number(e.target.value) }).then(refresh) },
      ...RANGES.map(([v, label]) => h('option', { value: v, selected: s.range === v }, label)));
    const controls = [
      h('div', { class: 'row' },
        h('button', { type: 'button', class: 'quiet', id: 'deal', onclick: () => deal() }, inLevel ? 'Deal another hand' : 'Deal a random hand'),
        inLevel ? null : h('button', { type: 'button', class: 'quiet', id: 'next-card', disabled: s.hole.length !== 2 || s.board.length >= 5, onclick: () => next() }, ['Deal the flop', '', '', 'Deal the turn', 'Deal the river'][s.board.length] || 'All dealt'),
        inLevel ? null : h('button', { type: 'button', class: 'quiet', id: 'clear', disabled: !s.hole.length && !s.board.length, onclick: () => save({ hole: [], board: [] }).then(refresh) }, 'Clear')),
      h('div', { class: 'row' }, h('label', {}, 'Who is in', opponents), h('label', {}, 'What they play', range)),
    ];
    const board = slots('pick-board', 'On the table', s.board, 5, (cards) => save({ board: cards }).then(refresh), 5, 3);
    board.hidden = inLevel && !s.board.length;
    setup.replaceChildren(
      h('div', { class: 'table' }, slots('pick-hole', 'Your two cards', [...s.hole].sort(byRank), 2, (cards) => save({ hole: cards }).then(refresh), 2), board,
        h('p', { class: 'seatline' }, `${s.opponents} ${s.opponents > 1 ? 'opponents' : 'opponent'} still in`)),
      h('details', { class: 'panel', hidden: inLevel, open: session.showSetup, ontoggle: (e) => (session.showSetup = e.target.open) }, h('summary', {}, 'Change the hand'), ...controls));
  }

  function draw(n, used) {
    const deck = Array.from({ length: 52 }, (_, c) => c).filter((c) => !used.includes(c));
    return Array.from({ length: n }, () => deck.splice(Math.floor(Math.random() * deck.length), 1)[0]);
  }
  function deal() {
    session.quiz = true;
    session.passed = null;
    const level = levelNow();
    session.level = level;
    if (level === 'free') return save({ hole: draw(2, []), board: [] }).then(refresh);
    let hole;
    let board = [];
    const opponents = level === 'strength' ? 1 + Math.floor(Math.random() * 3) : 1;
    // Someone who bets rarely holds rubbish, so the price question assumes a better hand.
    const range = level === 'call' ? 50 : 100;
    for (let attempt = 0; attempt < 20_000; attempt++) {
      hole = draw(2, []);
      if (level === 'strength') break;
      board = draw(level !== 'strength' && Math.random() < 0.4 ? 4 : 3, hole);
      // Counting needs one clean draw; calling needs a hand that is not already strong.
      if (level === 'outs' ? drawOf(hole, board) : standing({ hole, board, opponents: 1 }).category <= 1) break;
    }
    return save({ hole, board, opponents, range }).then(refresh);
  }
  function next() {
    session.quiz = true;
    session.passed = null;
    const s = saved();
    const more = draw(s.board.length ? 1 : 3, [...s.hole, ...s.board]);
    save({ board: [...s.board, ...more] }).then(refresh);
  }

  function analyse(s) {
    stop();
    equity = null;
    results.replaceChildren();
    if (s.hole.length !== 2) {
      results.append(h('p', { class: 'muted status' }, 'Choose your two cards to see your chances.'));
      return;
    }
    const input = { hole: s.hole, board: s.board, opponents: s.opponents, range: s.range };
    const answer = h('section', { class: 'answer' }, h('p', { class: 'muted status', role: 'status', 'data-done': 'false' }, 'Working it out…'));
    // In a dealt hand the answer is worked out while you guess, and shown after.
    const hidden = h('div', { id: 'answers' }, answer, ...(s.board.length >= 3 ? [rightNow(input), nextCard(input)] : []));
    hidden.hidden = asking();
    results.append(...(session.quiz ? [betBox(hidden)] : []), hidden);
    const failed = (e) => answer.replaceChildren(h('p', { class: 'warn', role: 'alert' }, `Could not work it out: ${e.message}`));
    const key = shownFor;

    if (countable(input)) {
      job = pool.exact(GAME, 'equity', input);
      job.promise.then((r) => {
        if (!r || key !== shownFor) return;
        show(answer, { ...r, finished: true, how: `Every one of the ${many(r.deals)} ways the rest can fall, counted.` });
      }).catch(failed);
      return;
    }
    let painted = 0;
    const paint = (tally, finished) => {
      const m = (k) => metricOf(tally, 0, k);
      show(answer, {
        equity: meanOf(tally, 0), win: m(METRICS.win), tie: m(METRICS.tie), lose: m(METRICS.lose),
        made: CATEGORIES.map((_, i) => m(METRICS.made + i)), finished,
        how: `${many(tally.trials)} deals played out. Good to about ±${num(1.96 * standardError(tally, 0) * 100, 1)} points.`,
      });
    };
    job = pool.run({
      game: GAME, kind: 'equity', input, trials: TRIALS, chunk: 5000,
      onProgress: (tally, done, wanted) => {
        if (key === shownFor && done < wanted && performance.now() - painted > 300) {
          painted = performance.now();
          paint(tally, false);
        }
      },
    });
    job.promise.then((end) => {
      if (end && key === shownFor) paint(end.tally, true);
    }).catch(failed);
  }

  let bet = null; // the box where you answer and are then told how you did
  let latest = null;
  let hiddenAnswers = null;
  const asksToCall = () => session.quiz && levelNow() === 'call';
  const callKey = () => `${shownFor}|call`;
  const nextHand = () => h('button', { type: 'button', class: 'primary wide', id: 'next-hand', onclick: () => {
    if (session.passed) {
      moveOn(store, GAME, LEVELS, session.passed);
      session.level = null;
    }
    deal();
    scrollTo(0, 0);
  } }, session.passed ? 'Level passed: next level' : 'Next hand');

  /** Count one answer: in the running score, and for the level it came from. */
  function count(key, level, good) {
    let score = tallyOf(store, GAME);
    if (session.judged.has(key)) return score;
    session.judged.add(key);
    score = record(store, GAME, good);
    if (level !== 'free' && noteLevel(store, GAME, level, good).justPassed) session.passed = level;
    return score;
  }

  function betBox(hidden) {
    latest = null;
    hiddenAnswers = hidden;
    bet = h('div', { id: 'bet' });
    if (!asking()) return bet;
    if (asksToCall()) {
      bet.append(h('p', { class: 'muted', role: 'status' }, 'Counting the pot…'));
      return bet;
    }
    const s = saved();
    const counting = levelNow() === 'outs' && drawOf(s.hole, s.board);
    if (counting) {
      countOuts(counting);
      return bet;
    }
    const even = Math.round(100 / (s.opponents + 1));
    session.guess = even; // never anchored on the last hand
    const said = h('b', {}, `${session.guess}%`);
    // Nothing to check until the slider has been moved.
    const check = h('button', { type: 'button', class: 'primary wide', id: 'check', disabled: true, onclick: () => {
      session.bets.set(shownFor, session.guess / 100);
      hidden.hidden = false;
      judge();
      drawMoney();
    } }, 'Check my guess');
    bet.append(h('section', { class: 'panel' },
      h('h3', {}, 'Your guess: how much of the pot will you win?'),
      h('p', { class: 'muted' }, `${s.opponents + 1} players, so an even share is ${even}%.`),
      h('p', { class: 'figures' }, said),
      h('input', { type: 'range', min: 0, max: 100, step: 1, value: session.guess, 'aria-label': 'Your guess, percent', oninput: (e) => {
        session.guess = Number(e.target.value);
        said.textContent = `${session.guess}%`;
        check.disabled = false;
      } }),
      check));
    return bet;
  }

  /** How many cards finish the draw, then how often one of them turns up. */
  function countOuts(found) {
    const key = shownFor;
    const picks = session.outsPicks.get(key) ?? {};
    const what = found.kind === 'flush' ? 'flush' : 'straight';
    const ask = (name, value, words) => h('button', { type: 'button', [`data-${name}`]: value, 'aria-pressed': String(picks[name] === value), disabled: picks[name] !== undefined, onclick: () => {
      session.outsPicks.set(key, { ...picks, [name]: value });
      countOuts(found);
    } }, words);
    const when = found.toCome === 2 ? 'by the last card' : 'on the last card';
    const nodes = [h('section', { class: 'panel', id: 'count-outs' },
      h('h3', {}, `How many cards complete your ${what}?`),
      h('div', { class: 'row pair' }, ...[6, 8, 9, 13].map((n) => ask('outs', n, String(n)))),
      picks.outs === undefined ? null : h('h3', {}, `What is the chance one arrives ${when}?`),
      picks.outs === undefined ? null : h('div', { class: 'row pair' }, ...[5, 3, 2].map((n) => ask('chance', n, `About 1 in ${n}`))))];
    if (picks.chance !== undefined) {
      const chance = completeChance(found.outs, found.unseen, found.toCome);
      const right = found.toCome === 2 ? 3 : 5;
      const good = picks.outs === found.outs && picks.chance === right;
      const score = count(key, 'outs', good);
      const each = found.toCome === 2 ? 4 : 2;
      const box = verdictBox({
        good,
        title: good ? `Right: ${found.outs} cards, about 1 in ${right}` : `It is ${found.outs} cards, about 1 in ${right}`,
        lines: [found.kind === 'flush' ? 'The 13 of your suit, less the four you can see:' : 'Four of each rank that fits either end of your run:',
          `With ${found.toCome === 2 ? 'two cards' : 'one card'} to come that is ${pct(chance)}.`],
        actions: [nextHand()],
        note: tallyText(score).replace('Found the best', 'Right answers:'),
      });
      box.querySelector('p:nth-of-type(2)').after(h('p', { class: 'cards out-cards' }, ...found.cards.map((c) => chip(c))));
      box.querySelector('.row').before(h('p', { class: 'idea' }, h('b', {}, 'Remember: '), `outs times ${each} is close enough with ${found.toCome === 2 ? 'two cards' : 'one card'} to come: ${found.outs} × ${each} = ${found.outs * each}%.`));
      nodes.push(box);
    }
    bet.replaceChildren(...nodes);
  }

  /**
   * Their bet into a pot, sized so the price is near enough your real chance to
   * be worth thinking about. `pot` includes the bet, so a call never needs half.
   */
  function priceFor(equity) {
    if (!session.prices.has(shownFor)) {
      const before = [60, 90, 120, 200][Math.floor(Math.random() * 4)];
      const away = (0.06 + Math.random() * 0.1) * (Math.random() < 0.5 ? -1 : 1);
      // Calling b into a pot of p before the bet needs b / (p + 2b).
      const needed = Math.max(0.1, Math.min(0.33, equity + away)); // never more than the pot
      const toCall = Math.max(1, Math.round((needed * before) / (1 - 2 * needed)));
      session.prices.set(shownFor, { pot: before + toCall, toCall });
    }
    return session.prices.get(shownFor);
  }

  const vs = (name, share, kind) => h('div', { class: 'vs two' }, h('span', {}, name), h('span', { class: 'meter' }, bar(`seg ${kind}`, share)), h('b', {}, pct(share, 0)));

  /** Call or fold, asked once your chance is known to the app but not yet to you. */
  function callQuestion() {
    const { pot, toCall } = priceFor(latest.equity);
    const picked = session.bets.get(callKey());
    if (picked === undefined) {
      const choose = (value) => () => {
        session.bets.set(callKey(), value);
        if (asksToCall()) {
          session.bets.set(shownFor, latest.equity);
          hiddenAnswers.hidden = false;
        }
        judge();
        drawMoney();
      };
      return h('section', { class: 'panel price', id: 'price' },
        h('h3', {}, 'Call or fold?'),
        h('p', { class: 'muted' }, `They bet ${toCall} into a pot of ${pot - toCall}. ${saved().range === 100 ? 'They could hold any two cards.' : 'Assume their hand is from the better half of starting hands.'}`),
        h('p', { class: 'figures' }, h('span', {}, 'Pot now ', h('b', {}, String(pot))), h('span', {}, 'To call ', h('b', {}, String(toCall)))),
        h('div', { class: 'row pair' }, h('button', { type: 'button', 'data-call': 'call', onclick: choose('call') }, `Call ${toCall}`), h('button', { type: 'button', 'data-call': 'fold', onclick: choose('fold') }, 'Fold')));
    }
    const { needed, value } = callValue(latest.equity, pot, toCall);
    const right = value > 0 ? 'call' : 'fold';
    const good = picked === right;
    const score = count(callKey(), asksToCall() ? 'call' : 'free', good);
    const box = verdictBox({
      good,
      title: good ? `Right to ${right}` : `Better to ${right}`,
      lines: [`${toCall} to win a pot of ${pot + toCall}: you need ${pct(needed, 0)} to break even, and you have ${pct(latest.equity, 0)}. Calling is worth ${value >= 0 ? '+' : '−'}${num(Math.abs(value), 0)} on average.`],
      actions: [nextHand()],
      note: tallyText(score).replace('Found the best', 'Right answers:'),
    });
    box.querySelector('.vhead').after(vs('Price needs', needed, 'miss'), vs('You have', latest.equity, 'good'));
    box.querySelector('.row').before(h('p', { class: 'idea' }, h('b', {}, 'Remember: '), 'call when your share beats the price divided by the pot after you call.'));
    return box;
  }

  /** Why your chance is what it is, in words you can reuse. */
  function reasons() {
    const s = saved();
    const input = { hole: s.hole, board: s.board, opponents: s.opponents, range: s.range };
    if (s.board.length < 3) {
      const even = 1 / (s.opponents + 1);
      const pair = s.hole[0] % 13 === s.hole[1] % 13;
      return [`An even share is ${pct(even, 0)}; these two cards are ${latest.equity > even ? 'above' : 'below'} it.`,
        pair ? 'A pair starts ahead of any two unpaired cards.' : 'Without a pair, high cards and matching suits are what lift a start.'];
    }
    const now = standing(input);
    const out = [`You have ${CATEGORIES[now.category].toLowerCase()}. ${pct(now.behind, 0)} of the hands one opponent could hold are already ahead.`];
    const o = outs(input);
    if (o?.outs) {
      const each = s.board.length === 3 ? 4 : 2;
      out.push(`${o.outs} cards improve you. Rule of thumb: ${each}% each with ${s.board.length === 3 ? 'two cards' : 'one card'} to come, about ${Math.min(99, o.outs * each)}%.`);
    }
    return out;
  }

  function judge() {
    if (!session.quiz || !bet || levelNow() === 'outs') return;
    if (!latest?.finished) {
      if (session.bets.has(shownFor) && !asksToCall()) bet.replaceChildren(h('p', { class: 'muted', role: 'status' }, 'Checking your guess…'));
      return;
    }
    if (asksToCall()) return bet.replaceChildren(callQuestion());
    const guess = session.bets.get(shownFor);
    if (guess === undefined) return;
    const off = latest.equity - guess;
    const good = Math.abs(off) <= CLOSE;
    const score = count(shownFor, levelNow(), good);
    const box = verdictBox({
      good,
      title: good ? `Close: you said ${pct(guess, 0)}, it is ${pct(latest.equity)}` : `You said ${pct(guess, 0)}, it is ${pct(latest.equity)}`,
      lines: [good ? '' : `${num(Math.abs(off) * 100, 0)} points ${off > 0 ? 'stronger' : 'weaker'} than you thought. Within 10 counts.`, ...reasons()].filter(Boolean),
      actions: levelNow() === 'free' ? [] : [nextHand()],
      note: tallyText(score).replace('Found the best', 'Right answers:'),
    });
    box.querySelector('.vhead').after(vs('You said', guess, good ? 'good' : 'miss'), vs('It is', latest.equity, 'good'));
    bet.replaceChildren(box, ...(levelNow() === 'free' ? [callQuestion()] : []));
  }

  function show(answer, r) {
    latest = r;
    equity = r.equity;
    const s = saved();
    const split = h('div', { class: 'split', role: 'img', 'aria-label': `Win ${pct(r.win)}, tie ${pct(r.tie)}, lose ${pct(r.lose)}` },
      bar('seg a', r.win), bar('seg t', r.tie, r.win), bar('seg b', r.lose, r.win + r.tie), h('span', { class: 'half' }));
    answer.replaceChildren(
      h('p', { class: 'label' }, 'Your share of the pot over the long run'),
      h('p', { class: 'figures' }, h('b', { id: 'equity' }, pct(r.equity))),
      h('p', {}, `Win ${pct(r.win)}, tie ${pct(r.tie)}, lose ${pct(r.lose)}. An even share with ${s.opponents + 1} players is ${pct(1 / (s.opponents + 1))}.`),
      split,
      h('p', { class: 'muted status', role: 'status', 'data-done': String(r.finished) }, r.how),
      h('details', {}, h('summary', {}, 'What your hand ends up as'),
        h('ul', { class: 'meters' }, ...CATEGORIES.map((name, i) => h('li', { class: 'wide-label' }, h('span', {}, name),
          h('span', { class: 'meter' }, bar('seg hand', r.made[i])), h('span', {}, pct(r.made[i])))))));
    if (r.finished) judge();
    drawMoney();
  }

  function rightNow(input) {
    const now = standing(input);
    const winners = now.beatenBy.map((p, i) => ({ p, i })).filter((x) => x.p > 0).sort((a, b) => b.p - a.p);
    return h('section', { class: 'panel', id: 'now' },
      h('h3', {}, `Right now you have ${CATEGORIES[now.category].toLowerCase()}`),
      h('p', {}, `Of the ${many(now.holdings)} pairs of cards one opponent could hold, ${pct(now.behind)} are ahead of you, ${pct(now.level)} level and ${pct(now.ahead)} behind.`),
      winners.length ? h('p', { class: 'muted' }, `Ahead of you with: ${winners.map((x) => `${CATEGORIES[x.i].toLowerCase()} ${pct(x.p)}`).join(', ')}.`) : h('p', { class: 'muted' }, 'Nothing they can hold beats you yet.'));
  }

  function nextCard(input) {
    const o = outs(input);
    if (!o) return h('span', {});
    const list = o.to.map((n, i) => ({ n, i })).filter((x) => x.n);
    return h('section', { class: 'panel', id: 'outs' },
      h('h3', {}, o.outs ? `${o.outs} of the ${o.unseen} unseen cards improve you next` : 'No single card improves your kind of hand next'),
      h('p', {}, o.outs ? `That is ${pct(o.outs / o.unseen)}: ${list.map((x) => `${CATEGORIES[x.i].toLowerCase()} ${x.n}`).join(', ')}.` : ''),
      h('p', { class: 'muted' }, 'Cards that would lift everyone alike, by pairing the table, are not counted.'));
  }

  function drawMoney() {
    const s = saved();
    if (!money.firstChild) {
      const field = (name, label) => h('label', {}, label, h('input', {
        type: 'number', inputmode: 'numeric', min: 0, 'data-money': name, value: s[name] || '',
        onchange: (e) => save({ [name]: Math.max(0, Number(e.target.value) || 0) }).then(drawMoney),
      }));
      money.append(h('h3', {}, 'Should you call?'), h('div', { class: 'row' }, field('pot', 'In the pot now'), field('toCall', 'It costs you')), h('p', { id: 'verdict' }));
    }
    for (const input of money.querySelectorAll('[data-money]')) if (document.activeElement !== input) input.value = s[input.dataset.money] || '';
    const verdict = money.querySelector('#verdict');
    const call = equity === null || asking() ? null : callValue(equity, s.pot, s.toCall);
    verdict.textContent = !call
      ? asking() ? 'Make your guess first.' : 'Enter the pot and the price, with your cards above, to compare them.'
      : `You need ${pct(call.needed)} to break even and have ${pct(equity)}. Calling is worth ${call.value >= 0 ? '+' : '−'}${num(Math.abs(call.value), 1)} on average, so ${call.value > 0 ? 'call' : 'fold'}. This counts no betting after this call.`;
  }

  function howItWorks() {
    return h('details', { class: 'panel' }, h('summary', {}, 'How these are worked out'),
      h('p', {}, 'With one opponent and the flop down, every possible finish is counted. Otherwise the hidden cards are dealt at random 200,000 times.'),
      h('p', {}, '“What they play” limits their two cards to the strongest share of starting hands, ranked by how often each wins against one random hand. Real players vary: this is your guess about them, not a fact.'),
      h('p', {}, 'Your share counts a tie as your part of the pot. It assumes everyone stays to the end.'));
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
