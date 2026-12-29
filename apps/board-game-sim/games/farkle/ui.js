// The Farkle screen: a lesson, three levels where you choose before you see, and
// a helper for a roll at your own table.
import { h } from '../../lib/ui.js';
import { pct } from '../shared/cards-ui.js';
import { die, dice as diceRow } from '../shared/dice.js';
import { tallyText, record, verdictBox, currentLevel, chooseLevel, noteLevel, levelStrip, moveOn, markDone, BASICS_LEVEL } from '../shared/practice.js';
import { walk } from '../shared/walk.js';
import { DEFAULT_RULES, scoreSet, keepsOf, farkleChance } from './rules.js';
import { solveTurn, solveReach, choices } from './solve.js';
import { GOALS, LEVEL_IDS, levelRules, rollDice, dealBank, dealKeep, dealLast } from './levels.js';

const GAME = 'farkle';
const LEVELS = [BASICS_LEVEL, ...LEVEL_IDS.map(([id, name]) => ({ id, name, goal: GOALS[id] }))];

// Kept while the app is open: the question on screen and what was answered.
const session = { level: null, round: null, passed: null };

const whole = (v) => Math.round(v).toLocaleString();
const diceWord = (n) => `${n} ${n === 1 ? 'die' : 'dice'}`;
/** "roll 3 dice", or all six again after scoring every die. */
const rollWords = (next, used) => (next === 6 && used ? 'roll all six again' : `roll ${diceWord(next)}`);
const listOf = (values) => values.join(' ');

export function mountFarkle({ root, store }) {
  const saved = () => ({ rules: {}, held: 0, dice: [], onBoard: true, ...store.get('table', GAME) });
  const rulesNow = () => ({ ...DEFAULT_RULES, ...saved().rules });
  function save(patch) {
    const next = { ...saved(), ...patch };
    const values = { rules: next.rules, held: next.held, dice: next.dice, onBoard: next.onBoard };
    return store.has('table', GAME) ? store.update('table', GAME, values) : store.insert('table', { id: GAME, ...values });
  }
  // Writes land a moment later, so the free screen is redrawn from this copy.
  let own = saved();
  const set = (patch) => {
    own = { ...own, ...patch };
    save(own);
    draw();
  };
  const ownRules = () => ({ ...DEFAULT_RULES, ...own.rules });

  const levelNow = () => session.level ?? currentLevel(store, GAME, LEVELS);
  // The row of levels is drawn when the level changes; the rest as you play.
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
    if (level === 'free') view.replaceChildren(...helper().filter(Boolean));
    else {
      if (session.round?.level !== level) session.round = deal(level);
      view.replaceChildren(...question(session.round).filter(Boolean));
    }
  }

  function deal(level) {
    const rules = rulesNow();
    const q = level === 'bank' ? dealBank(rules) : level === 'keep' ? dealKeep(rules) : dealLast(rules);
    return { level, rules: levelRules(rules), ...q, picked: [], answer: null };
  }

  /** Count one answer, once. */
  function answered(round, answer, good) {
    round.answer = { ...answer, good };
    round.score = record(store, GAME, good);
    if (noteLevel(store, GAME, round.level, good).justPassed) session.passed = round.level;
    draw();
  }

  const next = () => h('button', { type: 'button', class: 'primary wide', id: 'next-hand', onclick: () => {
    if (session.passed) session.level = moveOn(store, GAME, LEVELS, session.passed);
    Object.assign(session, { round: null, passed: null });
    draw();
    scrollTo(0, 0);
  } }, session.passed ? 'Level passed: next level' : 'Next roll');

  const score = (round) => tallyText(round.score).replace('Found the best', 'Right answers:');

  /** Where an average comes from, in figures you can multiply out. */
  function breakdown(value, next, rules) {
    const none = farkleChance(next, rules);
    return `${pct(none)} of the time that roll scores nothing and you end with 0. The other ${pct(1 - none)} you end with ${whole(value / (1 - none))} on average. That makes ${whole(value)} a turn.`;
  }
  const meaning = () => h('p', { class: 'muted' }, 'An average counts every way the dice can fall from here, a farkle as 0, and takes the best choice each time after.');

  /** The line to stop at, or "always roll" when it is past winning the game. */
  const stopWords = (turn, n, rules) => {
    const line = turn.stopAt(n);
    return line >= rules.goal ? `with ${diceWord(n)} to roll, keep rolling unless banking wins you the game.` : `with ${diceWord(n)} to roll, stop once you hold ${whole(line)}.`;
  };

  const remember = (box, text) => {
    box.querySelector('.row').before(h('p', { class: 'idea' }, h('b', {}, 'Remember: '), text));
    return box;
  };

  function question(round) {
    return round.level === 'bank' ? bankQuestion(round) : keepQuestion(round);
  }

  function bankQuestion(round) {
    const { held, n, answer, rules } = round;
    const turn = solveTurn(rules);
    const rolling = turn.roll(held, n);
    const best = turn.bank(held, n) ? 'bank' : 'roll';
    const choose = (what) => () => answered(round, { what }, what === best || Math.abs(rolling - held) < 10);
    const nodes = [h('div', { class: 'table' },
      h('p', {}, `You have set aside ${diceWord(6 - n)} this turn.`),
      h('p', { class: 'figures' }, h('span', {}, 'They make ', h('b', { id: 'held' }, String(held))), h('span', {}, 'Dice to roll ', h('b', { id: 'left' }, String(n)))),
      diceRow(Array(n).fill(0)))];
    if (!answer) {
      nodes.push(h('p', { class: 'muted' }, 'Roll nothing that scores and you lose what you hold.'),
        h('div', { class: 'row pair' },
          h('button', { type: 'button', 'data-act': 'bank', onclick: choose('bank') }, `Bank ${held}`),
          h('button', { type: 'button', 'data-act': 'roll', onclick: choose('roll') }, `Roll ${diceWord(n)}`)));
      return nodes;
    }
    const box = verdictBox({
      good: answer.good,
      title: answer.good ? `Right: ${answer.what} it` : `Better to ${best}`,
      lines: [`Bank: ${whole(held)} points for certain.`,
        `Roll: ${breakdown(rolling, n, rules)}`],
      actions: [next()],
      note: score(round),
    });
    nodes.push(remember(box, stopWords(turn, n, rules)), meaning());
    return nodes;
  }

  function keepQuestion(round) {
    const { rules, dice, answer } = round;
    const last = round.level === 'last';
    const held = last ? 0 : round.held;
    const solve = last ? { reach: solveReach(rules, round.need), need: round.need } : { turn: solveTurn(rules) };
    const list = choices(dice, keepsOf(dice, rules), held, solve);
    const chosen = round.picked.map((i) => dice[i]);
    const set = scoreSet(chosen, rules);

    const buttons = dice.map((v, i) => h('button', { type: 'button', class: 'pickme', 'data-pick-die': i, 'aria-pressed': String(round.picked.includes(i)), disabled: Boolean(answer), onclick: () => {
      round.picked = round.picked.includes(i) ? round.picked.filter((x) => x !== i) : [...round.picked, i];
      draw();
    } }, die(v)));
    const nodes = [h('div', { class: 'table' },
      h('p', { class: 'figures' }, last
        ? h('span', {}, 'You still need ', h('b', { id: 'need' }, String(round.need)))
        : h('span', {}, 'This turn so far ', h('b', { id: 'held' }, String(held)))),
      h('div', { class: 'guess sixdice' }, ...buttons))];

    if (!answer) {
      const left = dice.length - chosen.length || 6;
      const total = held + (set?.points ?? 0);
      const act = (what) => () => {
        const value = last ? solve.reach.chance(round.need - total, left) : what === 'bank' ? total : solve.turn.roll(total, left);
        const slack = last ? 0.005 : 10;
        answered(round, { what, value, used: chosen.length, points: set.points, left, chosen }, list[0].value - value < slack);
      };
      nodes.push(h('p', { class: 'say', role: 'status', id: 'picked' }, !chosen.length ? 'Tap the dice to set aside.' : set ? `${set.name}: ${set.points} points.` : 'Every die you set aside has to score.'),
        h('div', { class: 'row pair' },
          last ? null : h('button', { type: 'button', 'data-act': 'bank', disabled: !set, onclick: act('bank') }, set ? `Keep and bank ${total}` : 'Keep and bank'),
          h('button', { type: 'button', 'data-act': 'roll', disabled: !set, onclick: act('roll') }, set ? `Keep and ${rollWords(left, chosen.length === dice.length)}` : 'Keep and roll')));
      return nodes;
    }

    const best = list[0];
    const words = (keep, bank) => `keep ${listOf(keep)}, ${bank ? 'bank' : rollWords(dice.length - keep.length || 6, keep.length === dice.length)}`;
    const bestDice = best.keep.map((i) => dice[i]);
    const explain = (who, keep, bank, value) => {
      const next = dice.length - keep.length || 6;
      const what = `${who}: ${words(keep, bank)}.`;
      if (last) return `${what} You reach the ${whole(round.need)} you need ${pct(value)} of the time, playing the rest the best way.`;
      if (bank) return `${what} ${whole(value)} points for certain.`;
      return `${what} ${breakdown(value, next, rules)}`;
    };
    const lines = [explain('You', answer.chosen, answer.what === 'bank', answer.value)];
    if (!answer.good) lines.push(explain('Best', bestDice, !last && best.bank, best.value));
    const box = verdictBox({
      good: answer.good,
      title: answer.good ? 'That is the best play, or as good' : `Better to ${words(bestDice, !last && best.bank)}`,
      lines,
      actions: [next()],
      note: score(round),
    });
    let idea;
    if (!answer.good && best.used < answer.used) idea = 'keeping fewer dice can beat keeping more points: more dice left is a safer next roll.';
    else if (!answer.good && best.used > answer.used) idea = 'take the extra dice when their points are worth more than the dice you give up.';
    else if (last) idea = 'on the last turn, keep what gives the best chance, not the most points on average.';
    else if (!answer.good) idea = stopWords(solve.turn, best.next, rules);
    else idea = best.used < Math.max(...list.map((c) => c.used)) ? 'you do not have to set aside every die that scores.' : stopWords(solve.turn, best.next, rules);
    nodes.push(remember(box, idea), last ? null : meaning(), allChoices(dice, list, last));
    return nodes;
  }

  function allChoices(dice, list, last) {
    return h('details', { class: 'panel', id: 'all-keeps' }, h('summary', {}, 'Every keep compared'),
      h('ol', { class: 'options' }, ...list.map((c, i) => h('li', { class: i ? false : 'best' },
        h('div', { class: 'play' }, h('span', { class: 'who' }, diceRow(c.keep.map((k) => dice[k]), { small: true }),
          h('span', {}, h('b', {}, !last && c.bank ? `Bank ${whole(c.total)}` : `Then ${rollWords(c.next, c.used === dice.length)}`), h('small', {}, `keeps ${c.points}`))),
        h('span', { class: 'value' }, h('b', {}, last ? pct(c.value) : whole(c.value)), h('small', {}, last ? 'to get there' : c.bank ? 'for certain' : 'on average')))))));
  }

  // ---- a roll at your own table ----
  function helper() {
    const rules = ownRules();
    const roll = own.dice.length ? own.dice : [1, 5, 2, 2, 3, 6];
    const useRules = own.onBoard ? levelRules(rules) : rules;
    const turn = solveTurn(useRules);
    const faces = roll.map((v, i) => h('button', { type: 'button', class: 'pickme', 'data-face-die': i, 'aria-label': `die ${i + 1} shows ${v}: tap to change`, onclick: () => set({ dice: roll.map((x, k) => (k === i ? (x % 6) + 1 : x)) }) }, die(v)));
    const count = h('select', { id: 'dice-count', onchange: (e) => {
      const n = Number(e.target.value);
      set({ dice: Array.from({ length: n }, (_, i) => roll[i] ?? rollDice(1)[0]) });
    } }, ...[1, 2, 3, 4, 5, 6].map((n) => h('option', { value: n, selected: roll.length === n }, diceWord(n))));
    const held = h('input', { type: 'number', inputmode: 'numeric', min: 0, step: 50, id: 'own-held', value: own.held || '', placeholder: '0', onchange: (e) => set({ held: Math.max(0, Math.round((Number(e.target.value) || 0) / 50) * 50) }) });
    const nodes = [
      h('div', { class: 'table' }, h('h3', {}, 'Your roll: tap a die to change it'), h('div', { class: 'guess sixdice' }, ...faces)),
      h('div', { class: 'row' }, h('label', {}, 'Dice rolled', count), h('label', {}, 'Held this turn', held),
        h('button', { type: 'button', class: 'quiet', id: 'deal', onclick: () => set({ dice: rollDice(roll.length) }) }, 'Roll for me')),
      rules.entry ? h('label', { class: 'opt' }, h('input', { type: 'checkbox', id: 'on-board', checked: own.onBoard, onchange: (e) => set({ onBoard: e.target.checked }) }), ' I am already on the board') : null,
    ];
    const list = choices(roll, keepsOf(roll, rules), own.held, { turn });
    if (!list.length) nodes.push(h('section', { class: 'answer', id: 'best' }, h('p', { class: 'headline' }, 'Farkle'), h('p', {}, 'Nothing scores: the turn’s points are lost.')));
    else {
      const best = list[0];
      nodes.push(h('section', { class: 'answer', id: 'best' },
        h('p', { class: 'headline' }, `Keep ${listOf(best.keep.map((i) => roll[i]))}, then ${best.bank ? `bank ${whole(best.total)}` : rollWords(best.next, best.used === roll.length)}`),
        h('p', {}, best.bank ? `Rolling on would average ${whole(best.rolling)}, which is no more than the ${whole(best.total)} you would hold.` : breakdown(best.value, best.next, rules)),
        best.bank ? null : meaning()),
      allChoices(roll, list, false));
    }
    nodes.push(stopTable(turn, useRules), rulesPanel(rules), h('p', { class: 'muted' }, 'This plays for the most points on a turn. Near the end of a game, chase the target instead: that is level 3.'));
    return nodes;
  }

  function stopTable(turn, rules) {
    return h('details', { class: 'panel', id: 'stop-table' }, h('summary', {}, 'When to stop'),
      h('table', {},
        h('thead', {}, h('tr', {}, h('th', {}, 'Dice to roll'), h('th', {}, 'Nothing scores'), h('th', {}, 'Bank if you hold'))),
        h('tbody', {}, ...[1, 2, 3, 4, 5, 6].map((n) => h('tr', {}, h('th', {}, String(n)), h('td', {}, pct(farkleChance(n, rules))),
          h('td', {}, turn.stopAt(n) >= rules.goal ? 'Always roll' : `${whole(turn.stopAt(n))} or more`))))),
      h('p', { class: 'muted' }, `These get the most points a turn over many turns. If banking takes you to ${whole(rules.goal)}, bank whatever the table says. One die has a higher line than two because, when it scores, you get all six back.`));
  }

  function rulesPanel(rules) {
    const change = (patch) => set({ rules: { ...own.rules, ...patch } });
    const choice = (label, id, options, value, key, read = Number) => h('label', {}, label, h('select', { id, onchange: (e) => change({ [key]: read(e.target.value) }) },
      ...options.map(([v, name]) => h('option', { value: v, selected: String(value) === String(v) }, name))));
    return h('details', { class: 'panel', id: 'house-rules' }, h('summary', {}, 'House rules'),
      h('div', { class: 'row' },
        choice('Three 1s', 'rule-ones', [[1000, '1000'], [300, '300']], rules.threeOnes, 'threeOnes'),
        choice('Three pairs', 'rule-pairs', [[1500, '1500'], [750, '750'], [0, 'Do not score']], rules.threePairs, 'threePairs'),
        choice('4, 5, 6 alike', 'rule-kinds', [['flat', '1000, 2000, 3000'], ['double', 'Double each extra']], rules.kinds, 'kinds', String),
        choice('To get on the board', 'rule-entry', [[500, '500'], [0, 'No minimum']], rules.entry, 'entry'),
        choice('4 alike and a pair', 'rule-four-pair', [[0, 'Only the 4 score'], [1500, '1500']], rules.fourPair, 'fourPair')),
      h('button', { type: 'button', class: 'quiet', id: 'boxed-rules', onclick: () => change({ threeOnes: 300, threePairs: 1500, kinds: 'flat', entry: 500, fourPair: 1500 }) }, 'Use the boxed game’s scoring'),
      h('p', { class: 'muted' }, `A 1 to 6 run scores ${rules.straight}, two triplets ${rules.twoTriplets}. Score all your dice and you roll all six again.`));
  }

  draw();
  return () => {};
}
