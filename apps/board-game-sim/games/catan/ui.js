// The island screen: a lesson, three levels where you pick a spot before you see
// the numbers, and a board of your own to rank.
import { h } from '../../lib/ui.js';
import { pct } from '../shared/cards-ui.js';
import { tallyText, record, verdictBox, currentLevel, chooseLevel, noteLevel, levelStrip, moveOn, markDone, BASICS_LEVEL } from '../shared/practice.js';
import { walk } from '../shared/walk.js';
import { CORNERS, COSTS, COST_NAMES, RESOURCES, DESERT, NUMBERS, clear, randomBoard } from './rules.js';
import { production, perThirtySix, rollsToBuild, chanceWithin, ratesFor } from './odds.js';
import { drawMap } from './map.js';
import { GOALS, LEVEL_IDS, pips, dealMost, dealSecond } from './levels.js';

const GAME = 'catan';
const LEVELS = [BASICS_LEVEL, ...LEVEL_IDS.map(([id, name]) => ({ id, name, goal: GOALS[id] }))];
const MINE = '#1d5fbf';
const CHOICE = '#d9621b';
const LETTERS = 'ABC';

// Kept while the app is open.
const session = { level: null, round: null, passed: null, hex: null, editing: false, board: null };

const rolls = (v) => (v === Infinity ? 'never' : `${v.toFixed(1)} rolls`);
const earns = (board, corners) => perThirtySix(production(board, corners)).map((n, r) => [RESOURCES[r], n]).filter(([, n]) => n).map(([name, n]) => `${name} ${n}`).join(', ') || 'nothing';

export function mountCatan({ root, store }) {
  const saved = () => ({ board: null, mine: [], port: null, ...store.get('table', GAME) });
  // Writes land a moment later, so your board is drawn from this copy.
  let own = saved();
  if (!own.board) own.board = session.board ?? randomBoard();
  session.board = own.board;
  const set = (patch) => {
    own = { ...own, ...patch };
    session.board = own.board;
    const values = { board: own.board, mine: own.mine, port: own.port };
    if (store.has('table', GAME)) store.update('table', GAME, values);
    else store.insert('table', { id: GAME, ...values });
    draw();
  };

  const levelNow = () => session.level ?? currentLevel(store, GAME, LEVELS);
  const top = h('div', {});
  const view = h('div', {});
  root.append(top, view);

  function pick(id) {
    chooseLevel(store, GAME, id);
    Object.assign(session, { level: id, round: null, passed: null });
    draw();
  }

  function draw() {
    const level = levelNow();
    session.level = level;
    if (level === 'basics') {
      top.replaceChildren();
      const box = h('div', {});
      view.replaceChildren(box);
      walk(box, GAME, () => {
        markDone(store, GAME, 'basics');
        session.level = moveOn(store, GAME, LEVELS, 'basics');
        session.round = null;
        draw();
        scrollTo(0, 0);
      });
      return;
    }
    if (top.dataset.level !== level || !top.firstChild) {
      top.dataset.level = level;
      top.replaceChildren(levelStrip(store, GAME, LEVELS, level, pick));
    }
    if (level === 'free') view.replaceChildren(...yours().filter(Boolean));
    else {
      if (session.round?.level !== level) session.round = deal(level);
      view.replaceChildren(...question(session.round).filter(Boolean));
    }
  }

  const deal = (level) => ({ level, ...(level === 'most' ? dealMost() : dealSecond(level === 'city' ? 'city' : 'settlement')), answer: null });

  const marksFor = (mine, corners, letters = LETTERS) => new Map([
    ...mine.map((c) => [c, { text: '★', fill: MINE }]),
    ...corners.map((c, i) => [c, { text: letters[i], fill: CHOICE }]),
  ]);

  function question(round) {
    const { board, mine, corners, answer, level } = round;
    const cost = level === 'city' ? 'city' : 'settlement';
    // More is better for dots, fewer is better for rolls.
    const values = corners.map((c) => (level === 'most' ? pips(board, c) : rollsToBuild(production(board, [...mine, c]), COSTS[cost])));
    const best = values.indexOf(level === 'most' ? Math.max(...values) : Math.min(...values));
    const choose = (i) => () => {
      if (round.answer) return;
      const good = values[i] === values[best];
      round.answer = { i, good };
      round.score = record(store, GAME, good);
      if (noteLevel(store, GAME, level, good).justPassed) session.passed = level;
      draw();
    };
    const nodes = [
      h('p', { class: 'muted' }, level === 'most' ? 'Tap the spot that gets a card most often.' : `★ is your first settlement. Which second spot gets you ${COST_NAMES[cost]} soonest?`),
      drawMap(board, { marks: marksFor(mine, corners), onCorner: answer ? null : (c) => choose(corners.indexOf(c))(), open: new Set(corners) }),
      level === 'most' ? null : h('p', { class: 'muted', id: 'needs' }, cost === 'city' ? 'A city takes 2 wheat and 3 ore. Any 4 alike trade for 1.' : 'A settlement takes brick, wood, sheep and wheat. Any 4 alike trade for 1.'),
    ];
    if (!answer) {
      nodes.push(h('div', { class: 'row pair three' }, ...corners.map((_, i) => h('button', { type: 'button', 'data-spot': i, onclick: choose(i) }, `Spot ${LETTERS[i]}`))));
      return nodes;
    }
    const line = (i) => (level === 'most'
      ? `${LETTERS[i]}: a card on ${values[i]} of 36 rolls (${earns(board, [corners[i]])}).`
      : `${LETTERS[i]}: ${rolls(values[i])} on average. With ★ it earns, per 36 rolls: ${earns(board, [...mine, corners[i]])}.`);
    const box = verdictBox({
      good: answer.good,
      title: answer.good ? `Right: spot ${LETTERS[answer.i]}` : `Better: spot ${LETTERS[best]}`,
      lines: [...new Set([best, answer.i, 0, 1, 2])].map(line),
      actions: [h('button', { type: 'button', class: 'primary wide', id: 'next-hand', onclick: () => {
        if (session.passed) session.level = moveOn(store, GAME, LEVELS, session.passed);
        Object.assign(session, { round: null, passed: null });
        draw();
        scrollTo(0, 0);
      } }, session.passed ? 'Level passed: next level' : 'Next board')],
      note: tallyText(round.score).replace('Found the best', 'Right answers:'),
    });
    const most = Math.max(...corners.map((c) => pips(board, c)));
    const idea = level === 'most' ? 'count the dots: each dot is one roll in 36.'
      : pips(board, corners[best]) < most ? 'a resource you lack can be worth more than extra dots.'
        : 'here the most dots also won. Check they are on what you need to build.';
    box.querySelector('.row').before(h('p', { class: 'idea' }, h('b', {}, 'Remember: '), idea));
    nodes.push(box);
    return nodes;
  }

  // ---- your own board ----
  function yours() {
    const { board, mine, port } = own;
    const rates = ratesFor(port);
    const legal = CORNERS.map((_, c) => c).filter((c) => clear(c, mine));
    const ranked = legal.map((c) => ({ c, dots: pips(board, c), wait: mine.length ? rollsToBuild(production(board, [...mine, c]), COSTS.settlement, rates) : null }))
      .sort((a, b) => (mine.length ? a.wait - b.wait || b.dots - a.dots : b.dots - a.dots));
    const top5 = ranked.slice(0, 5);
    const editing = session.editing;
    const marks = new Map([...mine.map((c) => [c, { text: '★', fill: MINE }]), ...(editing ? [] : top5.map((r, i) => [r.c, { text: String(i + 1), fill: CHOICE }]))]);
    const toggle = (c) => set({ mine: mine.includes(c) ? mine.filter((x) => x !== c) : clear(c, mine) ? [...mine, c] : mine });
    const map = drawMap(board, editing
      ? { marks, onHex: (h2) => { session.hex = h2; draw(); }, picked: session.hex }
      : { marks, onCorner: toggle, open: new Set([...legal, ...mine]) });

    let edit = null;
    if (editing) {
      if (session.hex === null) edit = h('p', { class: 'muted' }, 'Tap a hex to change it to match your table.');
      else {
        const [terrain, number] = board[session.hex];
        const change = (t, n) => set({ board: board.map((x, i) => (i === session.hex ? [t, t === DESERT ? 0 : n || 6] : x)) });
        edit = h('div', { class: 'row' },
          h('label', {}, 'Land', h('select', { id: 'hex-land', onchange: (e) => change(Number(e.target.value), number) },
            ...[...RESOURCES, 'desert'].map((name, t) => h('option', { value: t, selected: t === terrain }, name)))),
          terrain === DESERT ? null : h('label', {}, 'Number', h('select', { id: 'hex-number', onchange: (e) => change(terrain, Number(e.target.value)) },
            ...[...new Set(NUMBERS)].map((n) => h('option', { value: n, selected: n === number }, String(n))))));
      }
    }

    const nodes = [
      h('p', { class: 'muted' }, editing ? 'Make this board match yours.' : mine.length ? '★ are yours. 1 to 5 are the best places to add next.' : '1 to 5 have the most dots. Tap a spot to make it yours.'),
      map, edit,
      h('div', { class: 'row' },
        h('button', { type: 'button', class: editing ? 'primary' : 'quiet', id: 'edit-board', onclick: () => { session.editing = !editing; session.hex = null; draw(); } }, editing ? 'Done editing' : 'Enter my board'),
        h('button', { type: 'button', class: 'quiet', id: 'deal', onclick: () => set({ board: randomBoard(), mine: [] }) }, 'New random board'),
        mine.length ? h('button', { type: 'button', class: 'quiet', id: 'clear-mine', onclick: () => set({ mine: [] }) }, 'Clear my spots') : null),
    ];
    if (editing) return nodes;

    if (mine.length) {
      const prod = production(board, mine);
      const port2 = h('select', { id: 'port', onchange: (e) => set({ port: e.target.value === '' ? null : e.target.value === 'any' ? 'any' : Number(e.target.value) }) },
        h('option', { value: '', selected: port === null }, 'No harbor: 4 for 1'),
        h('option', { value: 'any', selected: port === 'any' }, 'Any 3 for 1'),
        ...RESOURCES.map((name, r) => h('option', { value: r, selected: port === r }, `2 ${name} for 1`)));
      nodes.push(h('section', { class: 'answer', id: 'mine' },
        h('p', {}, `Per 36 rolls you get: ${earns(board, mine)}.`),
        h('table', {},
          h('thead', {}, h('tr', {}, h('th', {}, 'To build'), h('th', {}, 'Rolls, on average'), h('th', {}, 'Within 8 rolls'))),
          h('tbody', {}, ...Object.keys(COSTS).map((key) => h('tr', {}, h('th', {}, COST_NAMES[key]),
            h('td', {}, rolls(rollsToBuild(prod, COSTS[key], rates)).replace(' rolls', '')),
            h('td', {}, pct(chanceWithin(prod, COSTS[key], 8, rates), 0)))))),
        h('label', {}, 'Trading', port2)));
    }
    nodes.push(h('section', { class: 'panel', id: 'best' },
      h('h3', {}, mine.length ? 'Best next spots' : 'Spots with the most dots'),
      h('ol', { class: 'spots' }, ...top5.map((r) => h('li', {}, `${r.dots} dots: ${earns(board, [r.c])}`, mine.length ? h('small', {}, ` · a settlement in ${rolls(r.wait)} with yours`) : null)))),
    h('p', { class: 'muted' }, 'Counted from your own cards alone: no robber, no trading with other players, and everyone’s rolls count (four players means four rolls a round).'));
    return nodes;
  }

  draw();
  return () => {};
}
