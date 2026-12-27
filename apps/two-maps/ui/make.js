// Draw a temple of your own. The same search that checks the chapter temples
// says whether it can be solved and whether it takes two.
import { h } from '../lib/ui.js';
import { compile, startState, BOTH } from '../core/rules.js';
import { solve } from '../core/solver.js';
import { findWitness, soloGuessWorks } from '../core/prove.js';
import { makeRandom } from '../core/random.js';
import { encode, valid } from '../core/code.js';
import { makeBoard, icon, nameOf, SIDE } from './draw.js';

const TOOLS = [
  ['start'], ['chest'], ['wall'], ['pit'], ['ice'], ['stone'], ['key', 0], ['door', 0], ['key', 1], ['door', 1],
  ['lever'], ['gate'], ['ghost'], ['mark', 0], ['mark', 1], ['mark', 2], ['erase'],
];
const OWNERS = [...SIDE, 'Both'];

export const blank = () => ({ w: 5, h: 5, start: 20, budget: 30, turn: 0, labels: true, items: [{ t: 'chest', at: 4, who: 1 }] });

/** What the maker screen says about a temple. */
export function verdict(puzzle) {
  if (!valid({ ...puzzle, budget: 30 })) return { text: 'It needs one goal, and nothing on the start square.' };
  const plan = solve(compile(puzzle), 30);
  if (!plan) return { text: 'Cannot be solved yet: there is no way to the goal.' };
  const budget = Math.min(40, plan.length + 2);
  const sized = { ...puzzle, budget };
  const alone = [];
  for (const who of [0, 1]) {
    if (soloGuessWorks(sized, who) || !findWitness(sized, who, makeRandom(who + 1), 200)) alone.push(SIDE[who]);
  }
  return {
    ok: true, par: plan.length, budget, both: !alone.length,
    text: alone.length
      ? `Solvable in ${plan.length} steps, but not shown to need both: ${alone.join(' and ')} may manage alone.`
      : `Solvable in ${plan.length} steps, and it needs both of you.`,
  };
}

export function makePage(ctx) {
  const puzzle = ctx.remember('draft', blank);
  let tool = TOOLS[2];
  let owner = 0;
  let anchor = null;
  let timer;
  let result = null;
  const boardBox = h('div', { class: 'mapwrap' });
  const note = h('p', { class: 'says', role: 'status' });
  const palette = h('div', { class: 'palette', role: 'group', 'aria-label': 'What to place' });
  const owners = h('div', { class: 'seg', role: 'group', 'aria-label': 'Whose map it is on' });
  const save = h('button', { type: 'button', class: 'primary', onclick: finish }, 'Play it');
  const options = h('div', { class: 'options' });
  let board;

  function place(at) {
    const [t, k] = tool;
    const here = puzzle.items.findIndex((i) => i.t !== 'ghost' && i.at === at);
    const ghostHere = puzzle.items.findIndex((i) => i.t === 'ghost' && i.path.includes(at));
    if (t === 'erase') {
      if (here >= 0) puzzle.items.splice(here, 1);
      else if (ghostHere >= 0) puzzle.items.splice(ghostHere, 1);
    } else if (t === 'start') {
      if (here >= 0) puzzle.items.splice(here, 1);
      puzzle.start = at;
      puzzle.items = puzzle.items.filter((i) => i.t !== 'ghost' || !i.path.includes(at));
    } else if (t === 'ghost') {
      if (anchor === null) {
        anchor = at;
        note.textContent = 'Now tap where the ghost’s beat ends, in a straight line.';
        return;
      }
      const path = beat(anchor, at);
      anchor = null;
      if (!path || path.includes(puzzle.start)) return ctx.toast('A beat is a straight line of 2 to 5 squares, away from the start.');
      if (puzzle.items.filter((i) => i.t === 'ghost').length >= 2) return ctx.toast('Two ghosts is plenty.');
      puzzle.items.push({ t, at: path[0], path, who: owner });
    } else {
      if (at === puzzle.start) return ctx.toast('The explorer starts there.');
      if (t === 'stone' && puzzle.items.filter((i) => i.t === 'stone').length >= 3) return ctx.toast('Three stones at most.');
      if (t === 'chest') puzzle.items = puzzle.items.filter((i) => i.t !== 'chest');
      const i = puzzle.items.findIndex((x) => x.t !== 'ghost' && x.at === at);
      if (i >= 0) puzzle.items.splice(i, 1);
      puzzle.items.push({ t, at, who: t === 'mark' ? BOTH : owner, ...(k === undefined ? {} : { k }) });
    }
    update();
  }

  function beat(a, b) {
    const { w } = puzzle;
    const [ax, ay, bx, by] = [a % w, (a / w) | 0, b % w, (b / w) | 0];
    const length = Math.abs(ax - bx) + Math.abs(ay - by) + 1;
    if (a === b || length > 5 || (ax !== bx && ay !== by)) return null;
    const step = ax === bx ? w : 1;
    return Array.from({ length }, (_, i) => Math.min(a, b) + i * step);
  }

  function resize(size) {
    if (size === puzzle.w) return;
    const move = (at) => (at % puzzle.w >= size || ((at / puzzle.w) | 0) >= size ? null : ((at / puzzle.w) | 0) * size + (at % puzzle.w));
    puzzle.items = puzzle.items.flatMap((item) => {
      const at = move(item.at);
      if (at === null) return [];
      if (item.t !== 'ghost') return [{ ...item, at }];
      const path = item.path.map(move);
      return path.includes(null) ? [] : [{ ...item, at, path }];
    });
    puzzle.start = move(puzzle.start) ?? 0;
    puzzle.items = puzzle.items.filter((i) => i.t === 'ghost' || i.at !== puzzle.start);
    puzzle.w = puzzle.h = size;
    anchor = null;
    update();
  }

  const choice = (label, names, current, set) => h('label', { class: 'choice' }, h('span', {}, label),
    h('div', { class: 'seg', role: 'group', 'aria-label': label }, ...names.map(([value, name]) =>
      h('button', { type: 'button', 'aria-pressed': String(value === current), onclick: () => set(value) }, name))));

  function update() {
    board = makeBoard({ w: puzzle.w, h: puzzle.h, onSquare: place });
    board.el.setAttribute('aria-label', 'Your room, both maps');
    board.draw({ items: puzzle.items, state: startState(compile(puzzle)) });
    board.move(puzzle.start, true);
    boardBox.replaceChildren(board.el);
    owners.replaceChildren(...OWNERS.map((name, i) => h('button', { type: 'button', class: name.toLowerCase(), 'aria-pressed': String(owner === i), onclick: () => { owner = i; update(); } }, i < 2 ? `On ${name}` : 'On both')));
    palette.replaceChildren(...TOOLS.map((entry) => h('button', {
      type: 'button', class: `tool ${OWNERS[owner].toLowerCase()}`, 'aria-pressed': String(tool === entry),
      onclick: () => { tool = entry; anchor = null; update(); },
    }, entry[0] === 'erase' ? h('span', { class: 'rubber', 'aria-hidden': 'true' }, '⌫') : entry[0] === 'start' ? icon('us') : icon(entry[0], entry[1]),
    h('span', {}, entry[0] === 'erase' ? 'Erase' : entry[0] === 'start' ? 'You (start)' : nameOf(entry[0], entry[1])))));
    options.replaceChildren(
      choice('Size', [[5, '5'], [6, '6'], [7, '7']], puzzle.w, resize),
      choice('Blue’s map is turned', [[0, 'No'], [1, '¼'], [2, '½'], [3, '¾']], puzzle.turn, (v) => { puzzle.turn = v; update(); }),
      choice('Grid letters', [[true, 'Shown'], [false, 'Hidden']], puzzle.labels, (v) => { puzzle.labels = v; update(); }),
    );
    result = null;
    save.disabled = true;
    note.className = 'says';
    note.textContent = 'Checking…';
    clearTimeout(timer);
    timer = setTimeout(() => {
      result = verdict(puzzle);
      note.textContent = result.text;
      note.className = `says ${result.ok ? (result.both ? 'good' : '') : 'bad'}`;
      save.disabled = !result.ok;
    }, 250);
  }

  async function finish() {
    if (!result?.ok) return;
    const code = encode({ ...puzzle, budget: result.budget });
    const n = ctx.store.all('made').length + 1;
    await ctx.save('made', code, { code, name: `Room ${n} · ${puzzle.w}×${puzzle.h}, ${result.par} steps` });
    ctx.go(`level/${code}`);
  }

  update();
  return [
    h('div', { class: 'maker' },
      h('div', { class: 'stage' }, boardBox, note),
      h('div', { class: 'desk' }, owners, palette, options, save,
        h('button', { type: 'button', class: 'quiet', onclick: () => { Object.assign(puzzle, blank()); update(); } }, 'Start again'),
        h('p', { class: 'muted' }, 'Hand your partner the code, not this screen.'))),
  ];
}
