// The bird-engine screen: a lesson, three levels where you choose before you see,
// and a feeder calculator. The birds are made up.
import { h } from '../../lib/ui.js';
import { pct } from '../shared/cards-ui.js';
import { tallyText, record, verdictBox, currentLevel, chooseLevel, noteLevel, levelStrip, moveOn, markDone, BASICS_LEVEL } from '../shared/practice.js';
import { walk } from '../shared/walk.js';
import { FOODS, FACE_NAMES, ROWS, ROW_NAMES, ROW_GIVES, MAT, EGG_COST, POWERS, ACTIONS_PER_ROUND, needText } from './rules.js';
import { fromFresh } from './feeder.js';
import { firstMoves } from './turns.js';
import { GOALS, LEVEL_IDS, worthOf, dealWorth, dealFeed, dealLast } from './levels.js';

const GAME = 'wingspan';
const LEVELS = [BASICS_LEVEL, ...LEVEL_IDS.map(([id, name]) => ({ id, name, goal: GOALS[id] }))];

// Kept while the app is open.
const session = { level: null, round: null, passed: null, need: [], picks: 2 };

const cap = (text) => text[0].toUpperCase() + text.slice(1);
const times = (n) => `${n} ${n === 1 ? 'time' : 'times'}`;

/** A bird as a card; a button when it can be chosen. */
function card(bird, attrs = null) {
  const inside = [h('b', {}, bird.name), h('small', {}, `${ROW_NAMES[bird.row]} · eats ${needText(bird.food)}`),
    h('span', {}, `${bird.points} points · holds ${bird.cap} eggs`),
    bird.power ? h('span', { class: 'power' }, `Each time: ${POWERS[bird.power]}`) : null];
  return attrs ? h('button', { type: 'button', class: `bird ${bird.row}`, ...attrs }, ...inside) : h('div', { class: `bird ${bird.row}` }, ...inside);
}

export function mountWingspan({ root, store }) {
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
    if (level === 'free') view.replaceChildren(...tools());
    else {
      if (session.round?.level !== level) session.round = { level, answer: null, ...(level === 'worth' ? dealWorth() : level === 'feed' ? dealFeed() : dealLast()) };
      view.replaceChildren(...{ worth, feed, last }[level](session.round).filter(Boolean));
    }
  }

  function answer(round, choice, good) {
    if (round.answer) return;
    round.answer = { choice, good };
    round.score = record(store, GAME, good);
    if (noteLevel(store, GAME, round.level, good).justPassed) session.passed = round.level;
    draw();
  }

  function verdict(round, title, lines, idea) {
    const box = verdictBox({
      good: round.answer.good,
      title,
      lines,
      actions: [h('button', { type: 'button', class: 'primary wide', id: 'next-hand', onclick: () => {
        if (session.passed) session.level = moveOn(store, GAME, LEVELS, session.passed);
        Object.assign(session, { round: null, passed: null });
        draw();
        scrollTo(0, 0);
      } }, session.passed ? 'Level passed: next level' : 'Next question')],
      note: tallyText(round.score).replace('Found the best', 'Right answers:'),
    });
    box.querySelector('.row').before(h('p', { class: 'idea' }, h('b', {}, 'Remember: '), idea));
    return box;
  }

  function worth(round) {
    const { birds, uses } = round;
    const values = birds.map((b) => worthOf(b, uses));
    const best = values[0] > values[1] ? 0 : 1;
    const nodes = [
      h('p', { class: 'say', id: 'uses', 'data-uses': uses }, `You will use your ${ROW_NAMES[birds[0].row].toLowerCase()} row ${times(uses)} more. Which bird is worth more points?`),
      h('div', { class: 'birds' }, ...birds.map((b, i) => card(b, { 'data-choice': i, disabled: Boolean(round.answer), onclick: () => answer(round, i, i === best) }))),
    ];
    if (!round.answer) return nodes;
    const sum = (b) => {
      if (!b.power) return `${b.name}: ${b.points} points, nothing more.`;
      if (b.power === 'egg' && uses > b.cap) return `${b.name}: ${b.points} + ${b.cap} = ${worthOf(b, uses)}, counting only the eggs it has room for.`;
      return `${b.name}: ${b.points} + ${uses} = ${worthOf(b, uses)}.`;
    };
    nodes.push(verdict(round, round.answer.good ? `Right: ${birds[best].name}` : `Better: ${birds[best].name}`, birds.map(sum),
      birds[best].power ? 'a working bird played early can pass a big one: count how often you will still use its row.' : 'late in the game there are few uses left, so take the printed points.'));
    return nodes;
  }

  /** Why the better bird is easier to feed, from what the two eat. */
  function feedIdea(easy, hard) {
    const common = (b) => b.food.filter((f) => f < 2).length;
    if (easy.food.length < hard.food.length) return 'the fewer foods a bird eats, the likelier you can feed it.';
    if (common(easy) > common(hard)) return 'bugs and seeds are easier: each is on one face of its own and also on the bug-or-seed face.';
    return 'count the faces that show what the bird eats, for each food it needs.';
  }

  function feed(round) {
    const { birds, picks } = round;
    const odds = birds.map((b) => fromFresh(b.food, picks));
    const best = odds[0] > odds[1] ? 0 : 1;
    const nodes = [
      h('p', { class: 'say', id: 'picks', 'data-picks': picks }, `Your forest gives ${picks} food. The five dice are about to be rolled. Which bird can you more likely feed?`),
      h('div', { class: 'birds' }, ...birds.map((b, i) => card(b, { 'data-choice': i, disabled: Boolean(round.answer), onclick: () => answer(round, i, i === best) }))),
    ];
    if (!round.answer) return nodes;
    nodes.push(verdict(round, round.answer.good ? `Right: ${birds[best].name}` : `Better: ${birds[best].name}`,
      birds.map((b, i) => `${b.name} (${needText(b.food)}): ${pct(odds[i])} of the time.`),
      feedIdea(birds[best], birds[1 - best])),
    h('p', { class: 'muted' }, 'Counted over every way five dice can land, taking the best die each time and rolling again when you are allowed to.'));
    return nodes;
  }

  function position(state) {
    const powersText = (row) => ['egg', 'tuck', 'cache'].filter((k) => row[k]).map((k) => `${row[k]} that ${POWERS[k].split(' (')[0]}`).join(', ');
    const feeder = state.dice.flatMap((n, face) => Array(n).fill(FACE_NAMES[face]));
    return h('section', { class: 'table position' },
      h('h3', {}, `${state.actions} actions left`),
      h('ul', { class: 'rows' }, ...ROWS.map((name) => {
        const row = state.rows[name];
        return h('li', { 'data-row': name }, h('b', {}, `${ROW_NAMES[name]}: ${MAT[name][row.birds]} ${MAT[name][row.birds] === 1 ? ROW_GIVES[name].replace(/s$/, '') : ROW_GIVES[name]}`),
          h('small', {}, `${row.birds} ${row.birds === 1 ? 'bird' : 'birds'}${powersText(row) ? ` · ${powersText(row)}` : ''} · next bird costs ${EGG_COST[row.birds]} ${EGG_COST[row.birds] === 1 ? 'egg' : 'eggs'}`));
      })),
      h('p', {}, `Eggs on your birds: ${state.eggs}, with room for ${state.room} more.`),
      h('p', {}, `Your food: ${state.food.some(Boolean) ? state.food.flatMap((n, f) => Array(n).fill(FOODS[f])).join(', ') : 'none'}.`),
      h('p', {}, 'In the feeder: ', h('span', { class: 'feeder' }, ...feeder.map((name) => h('span', {}, name)))));
  }

  function last(round) {
    const { state } = round;
    round.list ??= firstMoves(state);
    const { list } = round;
    const top1 = list[0].total;
    const nodes = [
      position(state),
      h('div', { class: 'birds' }, ...state.hand.map((b) => card(b))),
      h('p', { class: 'say' }, 'What do you do first, to end with the most points?'),
      h('div', { class: 'moves' }, ...[...list].sort((a, b) => a.move.localeCompare(b.move)).map((m) => h('button', {
        type: 'button', 'data-move': m.move, 'aria-pressed': String(round.answer?.choice === m.move), disabled: Boolean(round.answer), onclick: () => answer(round, m.move, m.total === top1),
      }, cap(m.move)))),
    ];
    if (!round.answer) return nodes;
    const mine = list.find((m) => m.move === round.answer.choice);
    const line = (m) => `${cap(m.line.join(', then '))}: ${m.total} more points.`;
    nodes.push(verdict(round, round.answer.good ? `Right: ${list[0].move} first` : `Better to ${list[0].move} first`,
      round.answer.good ? [line(mine)] : [`Yours: ${line(mine)}`, `Best: ${line(list[0])}`],
      list[0].line.some((m) => m.startsWith('play ')) ? 'near the end, a bird is worth what it prints, less the eggs you pay, plus its row’s bigger action.'
        : 'when no bird pays for itself in time, take the action that scores now.'),
    h('p', { class: 'muted' }, 'Every order of actions was tried. To keep this exact, the feeder is not rolled again, and drawing cards and the mat’s trades are left out.'));
    return nodes;
  }

  // ---- tools for your own game ----
  function tools() {
    const add = (f) => () => {
      if (session.need.length < 3) session.need = [...session.need, f];
      draw();
    };
    const { need, picks } = session;
    const chance = fromFresh(need, picks);
    const select = h('select', { id: 'picks-own', onchange: (e) => { session.picks = Number(e.target.value); draw(); } },
      ...[1, 2, 3].map((n) => h('option', { value: n, selected: picks === n }, `${n} food`)));
    return [
      h('section', { class: 'panel', id: 'odds' },
        h('h3', {}, 'Can the feeder feed it?'),
        h('p', { class: 'muted' }, 'Tap what your bird eats, up to three.'),
        h('div', { class: 'foods' }, ...FOODS.map((name, f) => h('button', { type: 'button', 'data-food': f, onclick: add(f) }, name)),
          h('button', { type: 'button', class: 'quiet', id: 'clear-food', onclick: () => { session.need = []; draw(); } }, 'Clear')),
        h('label', {}, 'Your forest row gives', select),
        h('p', { class: 'headline', id: 'own-odds' }, !need.length ? 'Nothing chosen yet.' : need.length > picks ? `${cap(needText(need))}: needs more than ${picks} food in one action.` : `${cap(needText(need))}: ${pct(chance)}`),
        h('p', { class: 'muted' }, 'From a feeder about to be rolled, choosing each die as well as you can.')),
      h('details', { class: 'panel', id: 'mat' }, h('summary', {}, 'The rows and costs used here'),
        h('table', {},
          h('thead', {}, h('tr', {}, h('th', {}, 'Birds in row'), ...[0, 1, 2, 3, 4, 5].map((n) => h('th', {}, String(n))))),
          h('tbody', {}, ...ROWS.map((name) => h('tr', {}, h('th', {}, `${ROW_NAMES[name]} ${ROW_GIVES[name]}`), ...MAT[name].map((v) => h('td', {}, String(v))))),
            h('tr', {}, h('th', {}, 'Eggs for the next bird'), ...[...EGG_COST, '–'].map((v) => h('td', {}, String(v)))))),
        h('p', { class: 'muted' }, `Rounds have ${ACTIONS_PER_ROUND.join(', ')} actions. Check the row figures against your own mat: they are not from a page I could read.`)),
      h('p', { class: 'muted' }, 'A practice tool for Wingspan, not made or endorsed by its publisher. The birds here are made up.'),
    ];
  }

  draw();
  return () => {};
}
