// The cribbage screens: which two to throw, which card to play, and the lab.
import { h, toast, onChange } from '../../lib/ui.js';
import { createTally, meanOf, metricOf, standardError } from '../../sim/core.js';
import { DECK, RANKS, SUITS, JACK, card, rankOf, suitOf, valueOfRank } from './cards.js';
import { explainShow } from './score.js';
import { pegPoints, pegReasons } from './peg.js';
import { pairIndex } from './discard.js';
import { GOAL, chanceToWin } from './position.js';
import { dealPractice, advance, beforeMyLastCard, adviceInput } from './opponent.js';
import { PEG, LAB, STYLES, pegTable, level, byWinThenNet, byThrow } from './engine.js';
import { pct, num, signed, many, byRank, chip, chips, bar, columns, pickCards } from '../shared/cards-ui.js';
import { tallyOf, tallyText, record, verdictBox, ordinal, currentLevel, chooseLevel, noteLevel, levelStrip, moveOn, markDone, BASICS_LEVEL } from '../shared/practice.js';
import { walk } from '../shared/walk.js';
import { THROW_LEVELS, PEG_LEVELS, dealThrowLevel, dealPegLevel, throwIdea, pegIdea, gamesIn100, countKeep } from './lessons.js';

const THROW_PATH = [BASICS_LEVEL, ...THROW_LEVELS];
const PEG_PATH = [BASICS_LEVEL, ...PEG_LEVELS];
const DISCARD_TRIALS = 6000;
const PEG_TRIALS = 4000;

const rankName = (r) => RANKS[r];
const words = (cards) => [...cards].sort(byRank).map((c) => RANKS[rankOf(c)] + SUITS[suitOf(c)]).join(' ');

// Kept while the app is open, so leaving a tab or a screen loses nothing.
const session = {
  tab: 'throw',
  // quiz: a dealt hand, where you pick before the answer shows.
  throwing: { cards: [], rankBy: 'win', open: null, all: false, quiz: false, picks: [], checked: false, judged: false },
  // theirs/theirThrown are set for a dealt practice hand, which the app plays.
  // own is set while you copy in the cards of a game at your table.
  playing: { keep: [], starter: null, thrown: [], events: [], own: false, theirs: null },
  lab: { a: { discard: 'crib', peg: 'careful' }, b: { discard: 'hand', peg: 'careful' }, games: 4000, result: null, ask: true, bet: null, question: 'Is it worth minding the crib?' },
};

export function mountCribbage({ root, store, pool }) {
  const listen = new AbortController();
  let job = null; // the simulation now running
  const stop = () => {
    job?.stop();
    job = null;
  };

  // ---- the board ----
  const board = () => ({ me: 0, them: 0, dealer: true, ...store.get('table', 'cribbage') });
  function setBoard(patch) {
    const next = { ...board(), ...patch };
    const values = { me: next.me, them: next.them, dealer: next.dealer };
    return store.has('table', 'cribbage') ? store.update('table', 'cribbage', values) : store.insert('table', { id: 'cribbage', ...values });
  }

  const tabs = h('nav', { class: 'tabs', 'aria-label': 'Cribbage' });
  const boardBox = h('div', { class: 'board' });
  const view = h('div', {});
  root.append(tabs, boardBox, view);

  const TABS = [['throw', 'Crib throw'], ['play', 'Pegging'], ['lab', 'Strategy lab']];
  function show(tab) {
    session.tab = tab;
    stop();
    tabs.replaceChildren(...TABS.map(([id, name]) => h('button', { type: 'button', 'data-tab': id, 'aria-pressed': String(id === tab), onclick: () => show(id) }, name)));
    view.replaceChildren();
    boardBox.hidden = tab === 'lab';
    renderBoard();
    ({ throw: throwTab, play: playTab, lab: labTab })[tab]();
  }

  // Built once and then only updated, so moving from one score box to the next
  // never takes the keyboard away.
  function renderBoard() {
    if (!boardBox.firstChild) buildBoard();
    const b = board();
    for (const field of ['me', 'them']) {
      const input = boardBox.querySelector(`[data-score="${field}"]`);
      if (document.activeElement !== input) input.value = b[field];
    }
    for (const button of boardBox.querySelectorAll('[data-dealer]')) button.setAttribute('aria-pressed', String(button.dataset.dealer === String(b.dealer)));
    boardBox.querySelector('p').textContent = `Scores before this hand. From here you win about ${pct(chanceToWin(b.me, b.them, b.dealer), 0)} of games.`;
  }

  function buildBoard() {
    const score = (field, label) => h('label', {}, label, h('input', {
      type: 'number', inputmode: 'numeric', min: 0, max: 120, 'data-score': field,
      onfocus: (e) => e.target.select(),
      onchange: async (e) => {
        const n = Math.max(0, Math.min(120, Math.round(Number(e.target.value) || 0)));
        e.target.value = n;
        await setBoard({ [field]: n });
        show(session.tab);
      },
    }));
    const seat = (mine, label) => h('button', {
      type: 'button', 'data-dealer': String(mine),
      onclick: async () => {
        if (board().dealer === mine) return;
        session.playing.events = []; // the other player leads now
        await setBoard({ dealer: mine });
        show(session.tab);
      },
    }, label);
    boardBox.append(
      score('me', 'You'), score('them', 'Them'),
      h('div', { class: 'whose' }, h('span', {}, 'Whose crib?'), h('div', { class: 'seats', role: 'group', 'aria-label': 'Whose crib' }, seat(true, 'Yours'), seat(false, 'Theirs'))),
      h('p', { class: 'muted' }));
  }

  // ---- which two to throw ----
  const throwLevel = () => currentLevel(store, 'cribbage-throw', THROW_PATH);
  function dealThrow() {
    const level = throwLevel();
    let seat = null;
    let cards;
    if (level === 'free' || level === 'basics') {
      const deck = DECK.slice();
      cards = Array.from({ length: 6 }, () => deck.splice(Math.floor(Math.random() * deck.length), 1)[0]);
    } else {
      const deal = dealThrowLevel(level, Math.random);
      ({ cards } = deal);
      seat = { dealer: deal.dealer, me: deal.me, them: deal.them };
    }
    Object.assign(session.throwing, { cards, seat, level, open: null, quiz: true, picks: [], checked: false, judged: false, passed: false });
  }
  /** Whose crib and what score this hand is judged at: the level's own, or your board. */
  const seatNow = () => session.throwing.seat ?? board();
  const seatLine = ({ dealer, me, them }) => h('p', { class: 'seatline' }, h('b', { class: dealer ? 'mine' : 'theirs' }, dealer ? 'Your crib' : 'Their crib'), ` · you ${me}, them ${them}`);

  /** A first lesson in place of the screen: nothing else to tap but its own steps. */
  function lesson(game, path, then) {
    boardBox.hidden = true;
    const box = h('div', {});
    view.append(box);
    walk(box, game, () => {
      markDone(store, game, 'basics');
      moveOn(store, game, path, 'basics');
      then();
      scrollTo(0, 0);
    });
  }

  function throwTab() {
    const state = session.throwing;
    // The first time, how counting works, one tap at a time.
    if (throwLevel() === 'basics' && (state.quiz || !state.cards.length)) {
      lesson('cribbage-throw', THROW_PATH, () => { dealThrow(); show('throw'); });
      return;
    }
    if (!state.cards.length) dealThrow(); // something to try straight away
    // The level's own seat and score stand in for your board.
    boardBox.hidden = !!state.seat;
    const asking = state.quiz && !state.checked;
    const results = h('div', { id: 'results' });
    results.hidden = asking; // worked out while you think
    const enter = () => pickCards({ title: 'Your six cards', max: 6, picked: state.cards, onDone: (cards) => {
      Object.assign(state, { cards, seat: null, open: null, quiz: false, picks: [], checked: false });
      show('throw');
    } });
    const again = h('button', { type: 'button', class: 'quiet', id: 'deal', onclick: () => { dealThrow(); show('throw'); } }, 'Deal another hand');

    if (asking) {
      const check = h('button', { type: 'button', class: 'primary wide', id: 'check', disabled: state.picks.length !== 2, onclick: () => { state.checked = true; show('throw'); } }, 'Check my throw');
      const hand = [...state.cards].sort(byRank).map((c) => {
        const button = h('button', { type: 'button', class: 'pickme', 'data-guess': c, 'aria-pressed': String(state.picks.includes(c)), onclick: () => {
          state.picks = state.picks.includes(c) ? state.picks.filter((x) => x !== c) : [...state.picks, c].slice(-2);
          for (const b of button.parentNode.children) b.setAttribute('aria-pressed', String(state.picks.includes(Number(b.dataset.guess))));
          check.disabled = state.picks.length !== 2;
        } }, chip(c));
        return button;
      });
      const score = tallyText(tallyOf(store, 'cribbage'));
      const seat = seatNow();
      const slotsBox = h('div', { class: 'cribslot', 'aria-live': 'polite' });
      const paintCrib = () => slotsBox.replaceChildren(h('span', {}, seat.dealer ? 'Your crib' : 'Their crib'),
        ...[0, 1].map((i) => (state.picks[i] === undefined ? h('span', { class: 'card empty' }) : chip(state.picks[i]))));
      paintCrib();
      for (const button of hand) button.addEventListener('click', paintCrib);
      view.append(
        levelStrip(store, 'cribbage-throw', THROW_PATH, state.level ?? throwLevel(), (id) => {
          chooseLevel(store, 'cribbage-throw', id);
          if (id === 'basics') Object.assign(state, { cards: [], quiz: false });
          else dealThrow();
          show('throw');
        }),
        h('section', { class: 'table' },
          h('h2', {}, `Tap two for ${seat.dealer ? 'your' : 'their'} crib`),
          seatLine(seat),
          h('div', { class: 'guess six' }, ...hand),
          slotsBox),
        check,
        h('details', { class: 'more' }, h('summary', {}, 'More'),
          h('div', { class: 'row' },
            h('button', { type: 'button', class: 'quiet', id: 'skip', onclick: () => { state.quiz = false; show('throw'); } }, 'Just show me'),
            again,
            h('button', { type: 'button', class: 'quiet', id: 'pick-hand', onclick: enter }, 'Enter my own cards'))),
        h('p', { class: 'muted', id: 'tally' }, score));
    } else {
      if (state.level && state.level !== 'free') view.append(levelStrip(store, 'cribbage-throw', THROW_PATH, state.level, (id) => {
        chooseLevel(store, 'cribbage-throw', id);
        if (id === 'basics') Object.assign(state, { cards: [], quiz: false });
        else dealThrow();
        show('throw');
      }));
      if (state.seat) view.append(seatLine(state.seat));
      view.append(
        h('h2', {}, 'Your six cards'),
        h('button', { type: 'button', class: 'slots', id: 'pick-hand', 'aria-label': 'Choose your six cards', onclick: enter }, ...[...state.cards].sort(byRank).map((c) => chip(c))),
        again);
    }
    view.append(results, savedHands(), howItWorks());
    if (state.cards.length === 6) analyse(results);
  }

  /** How your two compare with the best two, once every deal has been played. */
  function throwVerdict(input, rows, byWin, running) {
    const state = session.throwing;
    if (running || !state.tally?.trials) return h('p', { class: 'muted status', 'data-done': 'false' }, 'Checking your throw against all 15…');
    const mine = rows.find((r) => r.thrown.every((c) => state.picks.includes(c)));
    const best = rows[0];
    const useWin = byWin && !rows.every((r) => level(r.win) === level(best.win));
    const gap = useWin ? best.win - mine.win : best.points - mine.points;
    const good = mine === best || gap <= (useWin ? Math.max(0.005, 1.96 * standardError(state.tally, best.i, mine.i)) : 0.3);
    let score = tallyOf(store, 'cribbage');
    if (!state.judged) {
      state.judged = true;
      score = record(store, 'cribbage', good);
      if (state.level && state.level !== 'free') state.passed = noteLevel(store, 'cribbage-throw', state.level, good).justPassed;
    }
    // Two bars: what your throw is worth against the best one.
    const value = (row) => (useWin ? row.win : row.points);
    const most = Math.max(value(best), value(mine), 1e-9);
    const compare = (name, row, kind) => h('div', { class: 'vs' },
      h('span', {}, name), chips(row.thrown, { small: true }),
      h('span', { class: 'meter' }, bar(`seg ${kind}`, Math.max(0, value(row)) / (useWin ? 1 : most))),
      h('b', {}, useWin ? pct(row.win, 0) : `${signed(row.points)}`));
    const idea = throwIdea(mine, best, input.dealer);
    const lines = [];
    if (mine !== best) {
      const parts = [['your hand', best.hand.mean - mine.hand.mean], ['the crib', best.cribNet - mine.cribNet], ['the pegging', best.peg - mine.peg]];
      const better = parts.filter(([, v]) => v >= 0.1).map(([name, v]) => `${num(v)} in ${name}`);
      const worse = parts.filter(([, v]) => v <= -0.1).map(([name, v]) => `${num(-v)} in ${name}`);
      const list = (items) => (items.length > 1 ? `${items.slice(0, -1).join(', ')} and ${items.at(-1)}` : items[0]);
      if (state.level === 'count') lines.push(`Before the cut, yours holds ${countKeep(mine.keep)}; the best holds ${countKeep(best.keep)}.`);
      lines.push(`The best throw ${better.length ? `gains ${list(better)}` : 'comes out ahead'}${worse.length ? `, and gives up ${list(worse)}` : ''}.`);
    }
    const short = useWin ? `it wins ${gamesIn100(gap)} fewer` : `${num(gap)} points short`;
    const box = verdictBox({
      good,
      title: mine === best ? 'You found the best throw' : good ? 'As good as the best: nothing to choose' : `${ordinal(rows.indexOf(mine) + 1)} best of 15: ${short}`,
      lines,
      actions: [h('button', { type: 'button', class: 'primary wide', id: 'next-hand', onclick: () => {
        if (state.passed) moveOn(store, 'cribbage-throw', THROW_PATH, state.level);
        dealThrow();
        show('throw');
        scrollTo(0, 0);
      } }, state.passed ? 'Level passed: next level' : 'Next hand')],
      note: [useWin ? 'Bars: your chance to win the game.' : 'Bars: points expected.', tallyText(score)].filter(Boolean).join(' '),
    });
    const head = box.querySelector('.vhead');
    head.after(compare('You', mine, good ? 'good' : 'miss'), ...(mine === best ? [] : [compare('Best', best, 'good')]));
    if (idea && (mine !== best && !good)) box.querySelector('.row').before(h('p', { class: 'idea' }, h('b', {}, 'Remember: '), idea));
    else if (good) {
      const why = throwIdea(rows.at(-1), best, input.dealer);
      if (why) box.querySelector('.row').before(h('p', { class: 'idea' }, h('b', {}, 'Why it works: '), why));
    }
    return box;
  }

  function analyse(results) {
    const state = session.throwing;
    const b = seatNow();
    const input = { cards: [...state.cards].sort(byRank), dealer: b.dealer, me: b.me, them: b.them };
    const key = JSON.stringify(input);
    if (state.key !== key) Object.assign(state, { key, exact: null, tally: null, next: 0, complete: false });
    let painted = 0;
    let progress = { done: 0, wanted: DISCARD_TRIALS };

    const paint = () => {
      if (!state.exact) return results.replaceChildren(h('p', { class: 'muted' }, 'Counting every cut…'));
      results.replaceChildren(...throwResults(input, progress, more));
    };
    const simulate = (trials) => {
      stop();
      const from = state.next;
      // Claimed now, so a run that is left half way never has its deals counted twice.
      state.next = from + Math.ceil(trials / 200);
      state.complete = false;
      const run = pool.run({
        game: 'cribbage', kind: 'discard', input, trials, chunk: 200, from, tally: state.tally && structuredClone(state.tally),
        onProgress: (tally, finished, wanted) => {
          if (state.key !== key) return;
          state.tally = tally;
          progress = { done: finished, wanted };
          if (finished === wanted || performance.now() - painted > 450) {
            painted = performance.now();
            paint();
          }
        },
      });
      job = run;
      run.promise.then((end) => {
        if (!end || job !== run) return;
        state.complete = true;
        job = null;
        paint();
      }).catch(failed);
    };
    const more = () => simulate(DISCARD_TRIALS * 2);

    if (state.exact) {
      // Start first, so the screen never says "finished" with a run still to come.
      if (!state.complete) {
        Object.assign(state, { tally: null, next: 0 });
        simulate(DISCARD_TRIALS);
      }
      paint();
      return;
    }
    paint();
    const counting = pool.exact('cribbage', 'discard', input);
    job = counting;
    counting.promise.then((exact) => {
      if (!exact || job !== counting) return;
      job = null;
      state.exact = exact;
      simulate(DISCARD_TRIALS);
      paint();
    }).catch(failed);
  }

  const failed = (error) => {
    console.error(error);
    toast(`The simulation stopped: ${error.message}`);
  };

  function throwRows(input) {
    const state = session.throwing;
    const tally = state.tally;
    const sampled = !!tally?.trials;
    const rows = state.exact.rows.map((e, i) => {
      const crib = input.dealer ? e.crib.mean : -e.crib.mean;
      const mine = sampled ? metricOf(tally, i, 0) : 0;
      const theirs = sampled ? metricOf(tally, i, 1) : 0;
      return { ...e, i, cribNet: crib, pegMine: mine, pegTheirs: theirs, peg: mine - theirs, win: sampled ? meanOf(tally, i) : null, points: e.hand.mean + crib + mine - theirs };
    });
    const byWin = sampled && state.rankBy === 'win';
    return { rows: rows.sort(byThrow(byWin)), sampled, byWin };
  }

  function throwResults(input, progress, more) {
    const state = session.throwing;
    const { rows, sampled, byWin } = throwRows(input);
    const best = rows[0];
    const running = !!job;

    const status = h('p', { class: 'muted status', role: 'status', 'data-done': String(!running) },
      running
        ? `Simulating: ${many(progress.done)} of ${many(progress.wanted)} deals…`
        : `${many(state.tally?.trials ?? 0)} deals played out for each of the 15 throws.`);

    let sure = 'Ranked by hand and crib only until the pegging has been played out.';
    const settled = byWin && rows.every((r) => level(r.win) === level(best.win));
    if (settled) {
      sure = `From this score the throw hardly changes who wins (${pct(best.win)} whatever you do), so these are ranked by points.`;
    } else if (byWin) {
      const gap = best.win - rows[1].win;
      const margin = 1.96 * standardError(state.tally, best.i, rows[1].i);
      sure = gap > margin
        ? `Ahead of the next best by ${num(gap * 100)} points of win chance (±${num(margin * 100)}).`
        : `Too close to call: ${words(rows[1].thrown)} is within the simulation’s noise (${num(gap * 100)} ± ${num(margin * 100)}).`;
    } else if (sampled) {
      const gap = best.points - rows[1].points;
      sure = gap > 0.3 ? `Ahead of the next best by ${num(gap)} points.` : `Close: ${words(rows[1].thrown)} is only ${num(gap, 2)} points behind.`;
    }

    const headline = h('section', { class: 'answer' },
      h('p', { class: 'label' }, 'Throw'), chips(best.thrown),
      h('p', { class: 'label' }, 'Keep'), chips(best.keep),
      h('p', { class: 'figures' },
        sampled ? h('span', {}, h('b', {}, pct(best.win)), ' chance to win') : null,
        h('span', {}, h('b', {}, signed(best.points)), ' points expected')),
      h('p', { class: 'muted' }, `Points are your hand, ${input.dealer ? 'plus' : 'less'} the crib, plus pegging net. Their hand and the 2 for a cut jack are the same whatever you throw, so they are left out.`),
      h('p', { class: 'sure' }, sure),
      h('h3', {}, 'Why'),
      h('ul', { class: 'why' }, ...reasons(input, rows, sampled).map((t) => h('li', {}, t))),
      h('div', { class: 'row' },
        h('button', { type: 'button', onclick: () => playWith(best.keep, best.thrown) }, 'Peg with this keep'),
        h('button', { type: 'button', id: 'save', onclick: () => saveHand(input, best) }, 'Save hand')));

    const mode = (id, label) => h('button', { type: 'button', 'aria-pressed': String(state.rankBy === id), 'data-rank': id, onclick: () => {
      state.rankBy = id;
      paintAll();
    } }, label);
    const paintAll = () => {
      const holder = view.querySelector('#results');
      holder.replaceChildren(...throwResults(input, progress, more));
    };

    const up = Math.max(1, ...rows.map((r) => r.hand.mean + Math.max(0, r.cribNet) + Math.max(0, r.peg)));
    const down = Math.max(0, ...rows.map((r) => Math.max(0, -r.cribNet) + Math.max(0, -r.peg)));
    const span = up + down;
    const shown = state.all ? rows : rows.slice(0, 5);
    const list = h('ol', { class: 'options' }, ...shown.map((r) => {
      let right = down;
      let left = down;
      const parts = [['hand', r.hand.mean], ['crib', r.cribNet], ['peg', r.peg]].map(([name, v]) => {
        const from = v >= 0 ? right : (left += v);
        if (v >= 0) right += v;
        return Math.abs(v) < 0.05 ? null : bar(`seg ${name}`, Math.abs(v) / span, from / span);
      });
      const zero = h('span', { class: 'zero' });
      zero.style.left = `${(down / span) * 100}%`;
      const open = state.open === r.i;
      return h('li', { 'data-option': r.i },
        h('button', { type: 'button', class: 'option', 'aria-expanded': String(open), onclick: () => {
          state.open = open ? null : r.i;
          paintAll();
        } },
          h('span', { class: 'who' }, chips(r.thrown, { small: true }), h('span', { class: 'muted' }, 'keep'), chips(r.keep, { small: true })),
          h('span', { class: 'value' }, h('b', {}, byWin ? pct(r.win) : signed(r.points)), h('small', {}, byWin ? `${signed(r.points)} pts` : sampled ? `${pct(r.win)} win` : 'pts')),
          h('span', { class: 'stack', 'aria-label': `hand ${num(r.hand.mean)}, crib ${signed(r.cribNet)}${sampled ? `, pegging ${signed(r.peg)}` : ''}` }, ...parts, zero)),
        open ? detail(input, r, sampled) : null);
    }));

    const all = [
      status, headline,
      h('h2', {}, 'All your choices'),
      h('div', { class: 'toggle', role: 'group', 'aria-label': 'Rank by' }, h('span', { class: 'muted' }, 'Rank by'), mode('win', 'Win chance'), mode('points', 'Points')),
      legend(),
      list,
      h('button', { type: 'button', class: 'quiet wide', id: 'show-all', onclick: () => { state.all = !state.all; paintAll(); } }, state.all ? 'Show the top 5' : 'Show all 15'),
      running ? null : h('button', { type: 'button', class: 'wide', id: 'more', onclick: more }, `Play ${many(DISCARD_TRIALS * 2)} more deals`),
      theyThrow(input),
    ].filter(Boolean);
    if (!(state.quiz && state.checked)) return all;
    // After a guess: the answer first, the figures behind a tap.
    const fold = h('details', { class: 'all', id: 'all-numbers', open: state.allNumbers, ontoggle: (e) => (state.allNumbers = e.target.open) },
      h('summary', {}, 'See all the numbers'), ...all);
    return [throwVerdict(input, rows, byWin, running), fold];
  }

  const legend = () => h('p', { class: 'legend' },
    h('span', {}, h('i', { class: 'hand' }), 'Your hand'),
    h('span', {}, h('i', { class: 'crib' }), 'Crib (left of the line: theirs)'),
    h('span', {}, h('i', { class: 'peg' }), 'Pegging, net'));

  function reasons(input, rows, sampled) {
    const best = rows[0];
    const out = [`Your hand averages ${num(best.hand.mean)} points over the 46 possible cuts: never less than ${best.hand.min}, as much as ${best.hand.max}.`];
    const cribs = rows.map((r) => r.crib.mean);
    out.push(input.dealer
      ? `It is your crib: these two are worth about ${num(best.crib.mean)} there once their throw and the cut are added (your options run ${num(Math.min(...cribs))} to ${num(Math.max(...cribs))}).`
      : `It is their crib: this throw hands them about ${num(best.crib.mean)} (your options run ${num(Math.min(...cribs))} to ${num(Math.max(...cribs))}).`);
    const most = rows.reduce((a, b) => (b.hand.mean > a.hand.mean ? b : a));
    if (most.i !== best.i && most.hand.mean - best.hand.mean >= 0.1) {
      const why = [];
      const crib = best.cribNet - most.cribNet;
      if (crib > 0.1) why.push(input.dealer ? `your crib would get ${num(crib)} less` : `their crib would get ${num(crib)} more`);
      if (sampled && best.peg - most.peg > 0.1) why.push(`you would peg ${num(best.peg - most.peg)} worse`);
      if (why.length) out.push(`Keeping ${words(most.keep)} counts ${num(most.hand.mean - best.hand.mean)} more in hand, but ${why.join(' and ')}.`);
    }
    if (sampled) {
      out.push(`In the play you average ${num(best.pegMine)} and they average ${num(best.pegTheirs)} against this keep.`);
      const byPoints = rows.reduce((a, b) => (b.points > a.points ? b : a));
      const byWin = rows.reduce((a, b) => (b.win > a.win ? b : a));
      if (byPoints.i !== byWin.i && byWin.win - byPoints.win > 1.96 * standardError(session.throwing.tally, byWin.i, byPoints.i)) {
        out.push(`The score matters here: throwing ${words(byWin.thrown)} wins more often from ${input.me}–${input.them}, though throwing ${words(byPoints.thrown)} averages more points.`);
      }
    }
    return out;
  }

  function detail(input, r, sampled) {
    const cuts = Array.from({ length: 13 }, (_, rank) => {
      const found = r.hand.cuts.filter(([c]) => rankOf(c) === rank);
      const value = found.length ? found.reduce((s, [, v]) => s + v, 0) / found.length : 0;
      return { label: rankName(rank), value, text: found.length ? num(value) : 'none left', short: found.length ? String(Math.round(value)) : '–' };
    });
    const atLeast = (dist, n) => dist.slice(n).reduce((a, b) => a + b, 0);
    return h('div', { class: 'detail' },
      h('h4', {}, 'Your hand, by the rank that is cut'),
      columns(cuts, { label: 'Hand points by cut' }),
      h('dl', {},
        h('dt', {}, 'Hand reaches 8 or more'), h('dd', {}, pct(atLeast(r.hand.dist, 8), 0)),
        h('dt', {}, 'Hand reaches 12 or more'), h('dd', {}, pct(atLeast(r.hand.dist, 12), 0)),
        h('dt', {}, `${input.dealer ? 'Your' : 'Their'} crib reaches 8 or more`), h('dd', {}, pct(atLeast(r.crib.dist, 8), 0)),
        sampled ? h('dt', {}, 'Play: you / them') : null, sampled ? h('dd', {}, `${num(r.pegMine)} / ${num(r.pegTheirs)}`) : null),
      h('button', { type: 'button', onclick: () => playWith(r.keep, r.thrown) }, 'Peg with this keep'));
  }

  function theyThrow(input) {
    const table = session.throwing.exact.theyThrow; // given the six I hold
    const pairs = [];
    for (let a = 0; a < 13; a++) for (let b = a; b < 13; b++) pairs.push({ label: `${rankName(a)}-${rankName(b)}`, value: table[pairIndex(a, b)] });
    pairs.sort((x, y) => y.value - x.value);
    const fives = pairs.filter((p) => p.label.split('-').includes('5')).reduce((s, p) => s + p.value, 0);
    return h('section', { class: 'panel' },
      h('h3', {}, 'What they are likely to throw'),
      h('p', { class: 'muted' }, 'Allowing for the six cards you hold.'),
      h('p', { class: 'muted' }, input.dealer
        ? `It is your crib, so they try to give you little. A five goes into it only ${pct(fives, 0)} of the time.`
        : `It is their crib, so they feed it. A five goes into it ${pct(fives, 0)} of the time.`),
      h('ul', { class: 'meters' }, ...pairs.slice(0, 6).map((p) => h('li', {}, h('b', {}, p.label), h('span', { class: 'meter' }, bar('seg hand', p.value / pairs[0].value)), h('span', {}, pct(p.value))))));
  }

  // ---- saved hands ----
  async function saveHand(input, best) {
    await store.insert('hands', { game: 'cribbage', cards: input.cards, dealer: input.dealer, me: input.me, them: input.them, best: best.thrown, created: Date.now() });
    toast('Hand saved');
  }

  function savedHands() {
    const box = h('section', { id: 'saved' });
    paintSaved(box);
    return box;
  }

  function paintSaved(box) {
    const hands = store.all('hands').filter((s) => s.game === 'cribbage').sort((a, b) => b.created - a.created);
    box.replaceChildren(...(hands.length ? [
      h('h2', {}, 'Saved hands'),
      h('ul', { class: 'list' }, ...hands.map((s) => h('li', {},
        h('button', { type: 'button', class: 'body', onclick: async () => {
          await setBoard({ me: s.me, them: s.them, dealer: s.dealer });
          Object.assign(session.throwing, { cards: [...s.cards], seat: null, open: null, quiz: false, checked: false });
          show('throw');
          scrollTo(0, 0);
        } }, chips(s.cards, { small: true }), h('span', { class: 'note' }, `${s.dealer ? 'Your' : 'Their'} crib at ${s.me}–${s.them} · threw ${words(s.best)}`)),
        h('button', { type: 'button', class: 'quiet', 'aria-label': 'Remove this saved hand', onclick: async () => {
          await store.remove('hands', s.id);
          toast('Removed', 'Undo', () => store.restore('hands', s.id));
        } }, '×')))),
    ] : []));
  }

  const howItWorks = () => h('details', { class: 'panel' },
    h('summary', {}, 'How these numbers are worked out'),
    h('p', {}, 'Hand points are counted exactly: every card that could be cut. For the crib, 300,000 hands are dealt to the other player from the cards you cannot see; what they throw from those is then counted against every cut. That is good to about a hundredth of a point.'),
    h('p', {}, 'Pegging and win chance come from playing deals out. The other player is assumed to throw for the best average and to peg by weighing your likely reply. They found their throwing habits by playing against themselves until neither side gained by changing.'),
    h('p', {}, 'Win chance also uses a table of who wins from every score, built from how many points a deal usually brings. A real opponent who plays differently will shift these numbers a little. “±” is the simulation’s noise only.'));

  // ---- the play ----
  const emptyOwn = () => ({ keep: [], starter: null, thrown: [], events: [], own: true, theirs: null });
  /** Both hands dealt, ready to play. `mine` keeps your cards from the throw tab. */
  const pegLevel = () => currentLevel(store, 'cribbage-peg', PEG_PATH);
  function practiceHand(mine = null) {
    const level = mine || pegLevel() === 'basics' ? 'free' : pegLevel();
    const start = { events: [], own: false, quiz: true, judged: new Set(), review: [], level, scored: false, passed: false };
    if (level === 'free') return { ...dealPractice(Math.random, board().dealer, mine), seat: null, ...start };
    const { hand, dealer } = dealPegLevel(level, Math.random);
    return { ...hand, seat: { dealer, me: 0, them: 0 }, ...start };
  }
  const pegSeat = () => (!session.playing.own && session.playing.seat) || board();

  function playWith(keep, thrown) {
    session.playing = practiceHand({ keep: [...keep].sort(byRank), thrown: [...thrown].sort(byRank) });
    show('play');
    scrollTo(0, 0);
  }

  function playTab() {
    if (!session.playing.own && !session.playing.theirs) {
      if (pegLevel() === 'basics') {
        lesson('cribbage-peg', PEG_PATH, () => { session.playing = practiceHand(); show('play'); });
        return;
      }
      session.playing = practiceHand();
    }
    const state = session.playing;
    const dealPeg = (label, cls) => h('button', { type: 'button', class: cls, id: 'deal-peg', onclick: () => {
      session.playing = practiceHand();
      show('play');
    } }, label);
    boardBox.hidden = !state.own && !!state.seat;
    if (!state.own) {
      view.append(levelStrip(store, 'cribbage-peg', PEG_PATH, state.level ?? pegLevel(), (id) => {
        chooseLevel(store, 'cribbage-peg', id);
        session.playing = id === 'basics' ? { keep: [], starter: null, thrown: [], events: [], own: false, theirs: null } : practiceHand();
        show('play');
      }));
      if (state.seat) view.append(h('p', { class: 'seatline' }, h('b', { class: state.seat.dealer ? 'mine' : 'theirs' }, state.seat.dealer ? 'Your crib' : 'Their crib'), state.seat.dealer ? ' · they lead' : ' · you lead'));
      pegging(view);
      view.append(h('details', { class: 'more' }, h('summary', {}, 'More'), h('button', { type: 'button', class: 'quiet wide', id: 'own-cards', onclick: () => { session.playing = emptyOwn(); show('play'); } }, 'Enter cards from my own game')));
      return;
    }
    const ready = state.keep.length === 4 && state.starter !== null;
    const slot = (id, title, cards, max, blocked, set) => h('div', {},
      h('h3', {}, title),
      h('button', { type: 'button', class: 'slots', id, onclick: () => pickCards({ title, max, picked: cards, blocked, onDone: (got) => { set(got.sort(byRank)); state.events = []; state.tallyKey = null; show('play'); } }) },
        ...(cards.length === max ? cards.map((c) => chip(c)) : Array.from({ length: max }, () => h('span', { class: 'card empty' }, '+')))));
    const starter = state.starter === null ? [] : [state.starter];
    const setup = h('div', { class: 'setup' },
      slot('pick-keep', 'Your four', state.keep, 4, [...starter, ...state.thrown], (c) => (state.keep = c)),
      slot('pick-starter', 'The cut card', starter, 1, [...state.keep, ...state.thrown], (c) => (state.starter = c[0])),
      slot('pick-thrown', 'Your two in the crib (optional)', state.thrown, 2, [...state.keep, ...starter], (c) => (state.thrown = c)));
    view.append(dealPeg('Deal both hands and play', ready ? 'quiet' : 'primary wide'),
      h('p', { class: 'muted' }, 'Or enter the cards from a game at your table, then tap what they play.'),
      setup);
    if (ready) pegging(view);
  }

  /** Your cards, the cut, and theirs face down until the play is over. */
  function handsOnTable(state, table) {
    const myLeft = new Array(13).fill(0);
    for (const r of table.mine) myLeft[r]++;
    const mine = state.keep.map((c) => {
      const node = chip(c);
      if (myLeft[rankOf(c)]) myLeft[rankOf(c)]--;
      else node.classList.add('used');
      return node;
    });
    const theirLeft = 4 - table.played.filter((e) => e.who === 1).length;
    const inLevel = state.level && state.level !== 'free';
    return h('section', { class: `hands${inLevel ? ' inlevel' : ''}` },
      h('div', {}, h('h3', {}, 'Their cards'),
        h('p', { class: 'cards', id: 'their-cards', 'aria-label': `${theirLeft} cards, face down` },
          ...Array.from({ length: theirLeft }, () => h('span', { class: 'card back', 'aria-hidden': 'true' })),
          theirLeft ? null : h('span', { class: 'muted' }, 'All played'))),
      h('div', { class: 'own' }, h('h3', {}, 'Your cards'), h('p', { class: 'cards', id: 'my-cards' }, ...mine)),
      h('div', {}, h('h3', {}, 'Cut'), h('p', { class: 'cards', id: 'cut-card' }, chip(state.starter))));
  }

  function pegging(root) {
    const state = session.playing;
    const b = pegSeat();
    const dealt = !state.own;
    if (dealt) {
      if (pegTable({ keep: state.keep, dealer: b.dealer, events: state.events }).error) state.events = [];
      state.events = advance(state, { dealer: b.dealer, me: b.me, them: b.them, events: state.events });
    }
    let table = pegTable({ keep: state.keep, dealer: b.dealer, events: state.events });
    if (table.error) {
      // The crib changed on another device, so the cards no longer follow.
      state.events = [];
      table = pegTable({ keep: state.keep, dealer: b.dealer });
    }
    const heels = rankOf(state.starter) === JACK;
    const now = {
      me: b.me + table.pegged[0] + (heels && b.dealer ? 2 : 0),
      them: b.them + table.pegged[1] + (heels && !b.dealer ? 2 : 0),
    };
    const who = (p) => (p === 0 ? 'You' : 'Them');
    const act = (event) => {
      state.events = [...state.events, event];
      show('play');
    };
    // What has been answered, as far as the play still stands.
    if (state.review) state.review = state.review.filter((r) => r.at < state.events.length);

    if (dealt) root.append(handsOnTable(state, table));
    root.append(h('section', { class: 'felt' },
      h('p', { class: 'count' }, h('small', {}, 'Count'), h('b', { id: 'count' }, String(table.count))),
      h('p', { class: 'muted' }, `Pegged this hand: you ${table.pegged[0]}, them ${table.pegged[1]}${heels ? ` · jack cut, 2 to ${b.dealer ? 'you' : 'them'}` : ''}`),
      h('p', { class: 'running' }, `Score now: you ${now.me}, them ${now.them}`),
      h('ol', { class: 'log' }, ...table.log.map((e) => h('li', { class: e.who === 0 ? 'mine' : 'theirs' },
        e.rank !== undefined ? `${who(e.who)}: ${rankName(e.rank)} → ${e.count}${e.points ? ` · ${e.reasons.join(', ')} +${e.points}` : ''}`
          : e.pass ? `${who(e.who)}: go` : `${who(e.who)}: +1 ${'for the go or last card'}`)))));

    const back = dealt ? beforeMyLastCard(state.events) : state.events.length ? state.events.slice(0, -1) : null;
    const undo = h('div', { class: 'row' },
      h('button', { type: 'button', id: 'undo', disabled: !back, onclick: () => { state.events = back; show('play'); } }, 'Undo'),
      h('button', { type: 'button', id: 'new-hand', onclick: () => { session.playing = dealt ? practiceHand() : emptyOwn(); show('play'); } }, dealt ? 'Deal new hands' : 'New hand'));
    const review = () => {
      const seen = state.review ?? [];
      if (!dealt || !seen.length) return null;
      const misses = seen.filter((r) => !r.good);
      const worst = misses.sort((a, b) => b.gap - a.gap)[0];
      return h('div', { id: 'review', class: 'review' },
        h('p', {}, h('b', {}, `Your choices: ${seen.length - misses.length} of ${seen.length} as good as the best.`)),
        worst ? h('p', {}, `The one that cost most: the ${rankName(worst.mine)} at count ${worst.count}. The ${rankName(worst.best)} wins ${gamesIn100(worst.gap)} more.`) : null,
        worst?.idea ? h('p', { class: 'idea' }, h('b', {}, 'Remember: '), worst.idea) : null,
        worst ? h('button', { type: 'button', class: 'wide', id: 'replay', onclick: () => {
          state.events = state.events.slice(0, worst.at);
          state.guessFor = null;
          show('play');
        } }, 'Replay that moment') : null);
    };
    const again = () => (dealt ? h('button', { type: 'button', class: 'primary wide', id: 'next-deal', onclick: () => {
      if (state.passed) moveOn(store, 'cribbage-peg', PEG_PATH, state.level);
      session.playing = practiceHand();
      show('play');
      scrollTo(0, 0);
    } }, state.passed ? 'Level passed: next level' : 'Next hand') : null);
    const reveal = () => {
      if (!dealt) return null;
      const counted = explainShow(state.theirs, state.starter).reduce((s, p) => s + p[1], 0);
      return h('div', { id: 'reveal' }, h('p', {}, `Their hand was, counting ${counted}:`), h('p', {}, chips(state.theirs)));
    };

    if (table.over) {
      const parts = explainShow(state.keep, state.starter);
      const total = parts.reduce((s, p) => s + p[1], 0);
      root.append(h('section', { class: 'answer' },
        h('p', {}, h('b', {}, `The play is over: you ${table.pegged[0]}, them ${table.pegged[1]}.`)),
        h('p', {}, `Your hand counts ${total}${parts.length ? `: ${parts.map(([n, p]) => `${n} ${p}`).join(', ')}` : ''}.`), reveal(), review(), again()), undo);
      return;
    }

    if (now.me >= GOAL || now.them >= GOAL) {
      root.append(h('section', { class: 'answer' }, h('p', {}, h('b', {}, `${now.me >= GOAL ? 'You reach' : 'They reach'} ${GOAL}: the game is over.`)), reveal(), review(), again()), undo);
      return;
    }

    const input = adviceInput(state, { dealer: b.dealer, ...now, events: state.events });
    const advice = h('div', { id: 'advice' });
    // What can still be in their hand: four of each rank, less the cards I can see.
    const seen = new Array(13).fill(0);
    for (const c of [...state.keep, ...state.thrown, state.starter]) seen[rankOf(c)]++;
    for (const e of table.played) if (e.who === 1) seen[e.rank]++;

    if (table.turn === 1) {
      root.append(h('section', {},
        h('h3', {}, 'Their turn: tap the card they play'),
        h('div', { class: 'ranks' }, ...RANKS.map((name, r) => h('button', {
          type: 'button', 'data-theirs': r, disabled: seen[r] >= 4 || table.count + valueOfRank(r) > 31,
          onclick: () => act({ who: 1, rank: r }),
        }, name))),
        h('button', { type: 'button', class: 'wide', id: 'their-go', disabled: table.count < 22, onclick: () => act({ who: 1, go: true }) }, 'They said “go”'),
        table.count < 22 ? h('p', { class: 'muted' }, 'A “go” is only possible from 22 up: under that, every card fits.') : null));
    }
    root.append(advice, undo);
    act.again = again;
    advise(advice, input, table, act);
  }

  function advise(box, input, table, act) {
    const state = session.playing;
    const key = JSON.stringify(input);
    if (state.tallyKey !== key) Object.assign(state, { tallyKey: key, tally: null, finished: false });
    let painted = 0;
    const paint = () => box.replaceChildren(...pegAdvice(input, table, act, state.tally, state.finished));
    act.repaint = paint;
    paint();
    if (state.finished) return;
    stop();
    const run = pool.run({
      game: 'cribbage', kind: 'peg', input, trials: PEG_TRIALS, chunk: 200,
      onProgress: (tally, done, wanted) => {
        if (state.tallyKey !== key) return;
        state.tally = tally;
        if (done < wanted && performance.now() - painted > 500) {
          painted = performance.now();
          paint();
        }
      },
    });
    job = run;
    run.promise.then((end) => {
      if (!end || job !== run) return;
      job = null;
      state.finished = true;
      paint();
    }).catch(failed);
  }

  function pegAdvice(input, table, act, tally, finished) {
    const state = session.playing;
    const myTurn = table.turn === 0;
    if (!tally?.trials) {
      return [h('p', { class: 'muted status', 'data-done': String(finished) }, finished
        ? 'No hand they could hold fits what has been entered. Check the cards, or undo the last step.'
        : 'Imagining the hands they could hold…'),
        // The game goes on at the real table, so a card can be recorded before any advice.
        myTurn ? h('div', { class: 'row' }, ...table.legal.map((r) => h('button', { type: 'button', 'data-play': r, onclick: () => act({ who: 0, rank: r }) }, state.own ? `I played the ${rankName(r)}` : `Play the ${rankName(r)}`))) : null,
      ].filter(Boolean);
    }
    const options = myTurn ? table.legal : [null];
    const status = h('p', { class: 'muted status', role: 'status', 'data-done': String(finished) },
      finished ? `${many(tally.trials)} possible hands for them, each played out.` : `Playing out possible hands: ${many(tally.trials)}…`);

    const rows = options.map((r, i) => {
      let count = table.count;
      let stack = table.stack.slice();
      if (r !== null) {
        count += valueOfRank(r);
        stack.push(r);
      }
      const now = r === null ? 0 : pegPoints(stack, count);
      const why = r === null || !now ? [] : pegReasons(stack, count);
      if (count === 31) {
        count = 0;
        stack = [];
      }
      const replies = [];
      for (let q = 0; q < 13; q++) {
        const chance = metricOf(tally, i, PEG.reply + q);
        if (chance < 0.005 || count + valueOfRank(q) > 31) continue;
        const after = [...stack, q];
        const points = pegPoints(after, count + valueOfRank(q));
        replies.push({ rank: q, chance, points, reasons: points ? pegReasons(after, count + valueOfRank(q)) : [] });
      }
      replies.sort((a, b) => b.chance - a.chance);
      return {
        r, i, count, now, why, replies,
        win: meanOf(tally, i),
        net: metricOf(tally, i, PEG.mine) - metricOf(tally, i, PEG.theirs),
        scores: metricOf(tally, i, PEG.replyScores),
        go: metricOf(tally, i, PEG.reply + 13),
      };
    }).sort(byWinThenNet);

    const holds = h('section', { class: 'panel' },
      h('h3', {}, 'What they are likely still holding'),
      h('p', { class: 'muted' }, 'The chance they have at least one of each rank, judged from their throw, their plays and any “go”.'),
      columns(RANKS.map((name, q) => {
        const value = metricOf(tally, 0, PEG.holds + q);
        return { label: name, value, text: pct(value, 0), short: String(Math.round(value * 100)) };
      }), { label: 'Chance they hold each rank, percent' }));

    const likely = (list) => list.slice(0, 3).map((q) => `${rankName(q.rank)} ${pct(q.chance, 0)}${q.points ? ` (${q.reasons.join(', ')}, +${q.points})` : ''}`).join(' · ');

    if (!myTurn) {
      const row = rows[0];
      return [status, h('section', { class: 'panel' },
        h('h3', {}, 'What they are likely to do'),
        h('p', {}, row.replies.length ? likely(row.replies) : 'They have nothing that fits.'),
        row.go >= 0.005 ? h('p', { class: 'muted' }, `They will have to say “go” ${pct(row.go, 0)} of the time.`) : null,
        h('p', { class: 'muted' }, `They score on this card ${pct(row.scores, 0)} of the time. Your chance to win from here: ${pct(row.win)}.`)), holds];
    }

    const best = rows[0];
    const asking = state.quiz && rows.length > 1;
    if (asking && state.guessFor !== state.tallyKey) {
      return [status, h('h3', {}, 'Your turn: which card would you play?'),
        h('div', { class: 'guess' }, ...table.legal.map((r) => h('button', { type: 'button', class: 'pickme', 'data-guess': r, onclick: () => {
          Object.assign(state, { guessFor: state.tallyKey, guess: r });
          act.repaint();
        } }, chip([...input.keep].sort(byRank).find((c) => rankOf(c) === r))))),
        // In a level the odds wait until you have chosen.
        state.level && state.level !== 'free' ? null : holds].filter(Boolean);
    }
    let judged = null;
    if (asking) judged = finished ? pegVerdict(rows, tally, table) : h('p', { class: 'muted', role: 'status' }, 'Checking your card…');
    let sure = 'Your only card that fits.';
    if (rows.length > 1 && level(best.win) === level(rows[1].win)) {
      sure = `The ${rankName(best.r)} and the ${rankName(rows[1].r)} win equally often from here (${pct(best.win)}), so points decide.`;
    } else if (rows.length > 1) {
      const gap = best.win - rows[1].win;
      const margin = 1.96 * standardError(tally, best.i, rows[1].i);
      sure = gap > margin
        ? `Better than ${rankName(rows[1].r)} by ${num(gap * 100)} points of win chance (±${num(margin * 100)}).`
        : `${rankName(best.r)} and ${rankName(rows[1].r)} are too close to call (${num(gap * 100)} ± ${num(margin * 100)}).`;
    }
    const cardFor = (r) => [...input.keep].sort(byRank).find((c) => rankOf(c) === r);
    const playLabel = (r) => (state.own ? `I played the ${rankName(r)}` : `Play the ${rankName(r)}`);
    const list = h('ol', { class: 'options' }, ...rows.map((row, at) => h('li', { class: at === 0 ? 'best' : false },
      h('div', { class: 'play' },
        h('div', { class: 'who' }, chip(cardFor(row.r)), h('span', {},
          h('b', {}, at === 0 ? `Play the ${rankName(row.r)}` : `The ${rankName(row.r)}`),
          h('small', {}, `${row.now ? `${row.why.join(', ')} +${row.now} · ` : ''}count ${row.count}`))),
        h('span', { class: 'value' }, h('b', {}, pct(row.win)), h('small', {}, `${signed(row.net)} pts net`))),
      h('p', { class: 'muted' }, row.scores >= 0.005 ? `They score back ${pct(row.scores, 0)} of the time.` : 'They cannot score straight back.',
        row.replies.length ? ` Likely reply: ${likely(row.replies)}` : '',
        row.go >= 0.005 ? ` · “go” ${pct(row.go, 0)}` : ''),
      h('button', { type: 'button', class: at === 0 ? 'primary wide' : 'wide', 'data-play': row.r, onclick: () => act({ who: 0, rank: row.r }) }, playLabel(row.r)))));

    if (asking) {
      // The verdict already says how the two compare: the full table is a tap away.
      const mineRow = rows.find((r) => r.r === state.guess);
      const play = (r, cls, words) => h('button', { type: 'button', class: cls, 'data-play': r, onclick: () => act({ who: 0, rank: r }) }, words);
      // A level asks about one card: answered, the next hand is the thing to do.
      const done = finished && state.level && state.level !== 'free' && state.scoredKey === state.tallyKey;
      const actions = h('div', { class: 'row pair' }, ...(done ? [act.again(), play(best.r, 'quiet', 'Play this hand out')]
        : mineRow === best ? [play(best.r, 'primary', `Play the ${rankName(best.r)}`)]
          : [play(best.r, 'primary', `Play the better card: ${rankName(best.r)}`), play(mineRow.r, 'quiet', `Play my ${rankName(mineRow.r)} anyway`)]));
      return [status, judged, actions,
        h('details', { class: 'all' }, h('summary', {}, 'Every card compared'), h('p', { class: 'sure' }, sure), list, holds)].filter(Boolean);
    }
    return [status, h('h3', {}, 'Your turn'), h('p', { class: 'sure' }, sure), list, holds].filter(Boolean);
  }

  function pegVerdict(rows, tally, table) {
    const state = session.playing;
    const best = rows[0];
    const mine = rows.find((r) => r.r === state.guess);
    const gap = best.win - mine.win;
    const tied = level(best.win) === level(mine.win);
    const good = mine === best || (tied ? best.net - mine.net <= 0.3 : gap <= Math.max(0.005, 1.96 * standardError(tally, best.i, mine.i)));
    let score = tallyOf(store, 'cribbage');
    const idea = good ? '' : pegIdea(mine, best, table.count);
    state.judged ??= new Set();
    if (!state.judged.has(state.tallyKey)) {
      state.judged.add(state.tallyKey);
      score = record(store, 'cribbage', good);
      // A level asks about the first card you choose.
      if (state.level && state.level !== 'free' && !state.scored) {
        state.scored = true;
        state.scoredKey = state.tallyKey;
        state.passed = noteLevel(store, 'cribbage-peg', state.level, good).justPassed;
      }
    }
    if (state.review) {
      const at = state.events.length;
      state.review = [...state.review.filter((r) => r.at < at), { at, count: table.count, mine: mine.r, best: best.r, gap, good, idea }];
    }
    const back = (row) => (row.scores >= 0.005 ? `they score straight back ${pct(row.scores, 0)} of the time` : 'they cannot score straight back');
    const net = `Pegging from here, your points less theirs: ${signed(mine.net)} with the ${rankName(mine.r)}, ${signed(best.net)} with the ${rankName(best.r)}.`;
    // Only give the reply rates as the reason when they point the same way.
    const lines = mine === best ? [`After it, ${back(mine)}.`]
      : mine.scores - best.scores > 0.05 ? [`After your ${rankName(mine.r)}, ${back(mine)}. After the ${rankName(best.r)}, ${back(best)}.`, net] : [net];
    const box = verdictBox({
      good,
      title: mine === best ? `The ${rankName(mine.r)} is the best card` : good ? `The ${rankName(mine.r)} is as good as any` : tied ? `The ${rankName(best.r)} is worth ${num(best.net - mine.net)} more points` : `The ${rankName(best.r)} wins ${gamesIn100(gap)} more than your ${rankName(mine.r)}`,
      lines,
      note: tallyText(score),
    });
    if (idea) box.append(h('p', { class: 'idea' }, h('b', {}, 'Remember: '), idea));
    return box;
  }

  // ---- the lab ----
  const WAYS = {
    discard: { random: 'throws any two cards', hand: 'keeps the most points in hand and ignores the crib', crib: 'thinks about the crib when throwing' },
    peg: { random: 'plays any card', greedy: 'grabs points when pegging', careful: 'watches what you can answer when pegging' },
  };
  /** How a player is described, by what sets them apart from the other. */
  function named(me, other) {
    const parts = ['discard', 'peg'].filter((k) => me[k] !== other[k]).map((k) => WAYS[k][me[k]]);
    return parts.length ? parts.join(' and ') : 'plays the same way';
  }

  function labTab() {
    const state = session.lab;
    const out = h('div', { id: 'lab-result' });
    const select = (seat, part) => {
      const node = h('select', { 'data-lab': `${seat}.${part}`, onchange: (e) => { Object.assign(state[seat], { [part]: e.target.value }); Object.assign(state, { result: null, bet: null, ask: true, custom: true }); show('lab'); } },
        ...Object.entries(STYLES[part]).map(([value, label]) => h('option', { value, selected: state[seat][part] === value }, label)));
      return h('label', {}, part === 'discard' ? 'Throwing' : 'Pegging', node);
    };
    const player = (seat, title) => h('fieldset', { class: `player ${seat}` }, h('legend', {}, title), select(seat, 'discard'), select(seat, 'peg'));
    const P = (discard, peg) => ({ discard, peg });
    const questions = [
      ['Is it worth minding the crib?', P('crib', 'careful'), P('hand', 'careful')],
      ['Does careful pegging pay?', P('crib', 'careful'), P('crib', 'greedy')],
      ['What does a good throw win?', P('crib', 'careful'), P('random', 'careful')],
      ['Against a casual player?', P('crib', 'careful'), P('hand', 'greedy')],
    ];
    view.append(
      h('p', { class: 'muted' }, 'Pick a question, bet on the answer, then play it out over thousands of games. Every deal is played twice with seats swapped.'),
      h('div', { class: 'questions' }, ...questions.map(([label, a, b]) => h('button', { type: 'button', 'aria-pressed': String(state.question === label), onclick: () => {
        Object.assign(state, { a: { ...a }, b: { ...b }, question: label, result: null, bet: null, ask: true, custom: false });
        show('lab');
      } }, label))),
      h('details', { class: 'panel', open: state.custom, ontoggle: (e) => (state.custom = e.target.open) }, h('summary', {}, 'Make your own'),
        h('div', { class: 'players' }, player('a', 'Player A'), player('b', 'Player B')),
        h('label', {}, 'Games', h('select', { id: 'games', onchange: (e) => { state.games = Number(e.target.value); state.result = null; state.ask = true; show('lab'); } },
          ...[4000, 20000, 60000].map((n) => h('option', { value: n, selected: state.games === n }, many(n))))),
        h('button', { type: 'button', class: 'primary', id: 'run', onclick: () => { state.result = null; state.ask = true; show('lab'); } }, 'Ask it')),
      out);

    const name = named(state.a, state.b);
    const other = named(state.b, state.a);
    if (state.ask) {
      let guess = state.bet ?? 50;
      const said = h('b', {}, String(guess));
      out.append(h('section', { class: 'panel', id: 'bet' },
        h('p', {}, `A ${name}. B ${other}.`),
        h('h3', {}, 'Out of 100 games, how many does A win?'),
        h('p', { class: 'figures' }, said),
        h('input', { type: 'range', min: 20, max: 90, value: guess, 'aria-label': 'Your bet, games won out of 100', oninput: (e) => {
          guess = Number(e.target.value);
          said.textContent = String(guess);
        } }),
        h('button', { type: 'button', class: 'primary wide', id: 'bet-run', onclick: () => { Object.assign(state, { bet: guess, ask: false, run: true }); show('lab'); } }, 'Play them')));
      return;
    }

    const paint = (tally, played, finished) => out.replaceChildren(...labResult(tally, played, finished, name, other));
    if (state.result) paint(state.result, state.result.trials * 2, true);
    if (!state.run) return;
    state.run = false;
    out.replaceChildren(h('p', { class: 'muted status', 'data-done': 'false' }, 'Shuffling…'));
    let painted = 0;
    const run = pool.run({
      game: 'cribbage', kind: 'lab', input: { a: state.a, b: state.b }, trials: state.games / 2, chunk: 200,
      onProgress: (tally, done, wanted) => {
        if (done < wanted && performance.now() - painted > 400) {
          painted = performance.now();
          paint(tally, tally.trials * 2, false);
        }
      },
    });
    job = run;
    run.promise.then((end) => {
      if (!end || job !== run) return;
      job = null;
      state.result = end.tally;
      paint(end.tally, end.tally.trials * 2, true);
    }).catch(failed);
  }

  function labResult(tally = createTally(1, LAB.size), played, finished, name, other) {
    const bet = session.lab.bet;
    const win = meanOf(tally, 0);
    const margin = 1.96 * standardError(tally, 0);
    const m = (k) => metricOf(tally, 0, k);
    const wins = Math.round(win * 100);
    const clear = Math.abs(win - 0.5) > margin;
    const verdict = !clear
      ? 'No difference that these games can see: it is a coin toss.'
      : `${win > 0.5 ? 'A' : 'B'}, who ${win > 0.5 ? name : other}, wins about ${Math.max(wins, 100 - wins)} games in 100, and still loses about ${Math.min(wins, 100 - wins)}.`;
    const gains = [['in the play', 0], ['in hands and cut jacks', 1], ['in cribs', 2]].map(([label, k]) => [label, m(LAB.a + k) - m(LAB.b + k)]).filter(([, v]) => Math.abs(v) >= 0.05);
    const why = gains.length ? `Each deal, A gets ${gains.map(([label, v]) => `${num(Math.abs(v), 2)} points ${v > 0 ? 'more' : 'fewer'} ${label}`).join(', ')}.` : '';
    const off = bet === null ? null : wins - bet;
    const split = h('div', { class: 'split', role: 'img', 'aria-label': `A wins ${pct(win)}, B wins ${pct(1 - win)}` }, bar('seg a', win), bar('seg b', 1 - win, win), h('span', { class: 'half' }));
    const sources = [['In the play', 0], ['From hands and cut jacks', 1], ['From cribs', 2]];
    return [
      h('p', { class: 'muted status', role: 'status', 'data-done': String(finished) }, finished ? `${many(played)} games played.` : `Playing: ${many(played)} games…`),
      h('section', { class: 'answer' },
        finished && off !== null ? h('p', { class: 'sure', id: 'bet-verdict' }, Math.abs(off) <= 3 ? `✓ You bet ${bet}; it is ${wins}.` : `✗ You bet ${bet}; it is ${wins}, ${Math.abs(off)} ${off > 0 ? 'more' : 'fewer'} than you thought.`) : null,
        h('p', { class: 'figures' }, h('span', { class: 'a' }, 'A wins ', h('b', { id: 'a-wins' }, pct(win))), h('span', { class: 'b' }, 'B wins ', h('b', {}, pct(1 - win)))),
        h('p', { class: 'muted' }, `A is ${name}. B is ${other}.`),
        split,
        h('p', { class: 'sure' }, verdict),
        why ? h('p', {}, why) : null,
        h('details', {}, h('summary', {}, 'The figures'),
          h('p', { class: 'muted' }, `±${num(margin * 100)} points`),
          h('table', {},
            h('thead', {}, h('tr', {}, h('th', {}, 'Points per deal'), h('th', {}, 'A'), h('th', {}, 'B'))),
            h('tbody', {},
              ...sources.map(([label, k]) => h('tr', {}, h('th', {}, label), h('td', {}, num(m(LAB.a + k), 2)), h('td', {}, num(m(LAB.b + k), 2)))),
              h('tr', {}, h('th', {}, 'Skunks dealt'), h('td', {}, pct(m(LAB.skunkA) / 2)), h('td', {}, pct(m(LAB.skunkB) / 2))))),
          h('p', { class: 'muted' }, `A finishes ${signed(m(LAB.margin))} points ahead on average. A game lasts about ${num(m(LAB.deals))} deals. Cribs count half as often per player, since the deal alternates, and the last deal stops at 121.`))),
    ];
  }

  onChange(store, () => {
    const saved = view.querySelector('#saved');
    if (saved) paintSaved(saved);
    // A score changed on another device shows up too.
    renderBoard();
  });
  show(session.tab);

  return () => {
    stop();
    listen.abort();
    for (const d of document.querySelectorAll('dialog.picker')) d.remove();
  };
}
