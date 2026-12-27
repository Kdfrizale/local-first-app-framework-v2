// Kings Cribbage puzzles: a board, your five tiles and one thing to find. A puzzle
// has its own board and tiles, so it never touches the game you are copying in.
import { h } from '../../lib/ui.js';
import { NAMES, FACES, HAND, COLOURS, typeOf, remaining } from './tiles.js';
import { judge } from './moves.js';
import { SAMPLE, boardAfter } from './sample.js';
import { BANK } from './guard-bank.js';
import { verdictBox, record, tallyOf, tallyText, noteLevel, levelStrip, moveOn, BASICS_LEVEL } from '../shared/practice.js';

const GAME = 'kings-cribbage';
// `turns` is how much of a game is already on the board: small boards first.
export const PUZZLES = [
  { id: 'one', name: 'One tile', goal: 'Put down one tile for the most points.', tiles: 1, turns: [1, 2] },
  { id: 'two', name: 'Two tiles', goal: 'Up to two tiles in one line.', tiles: 2, turns: [2, 3] },
  { id: 'any', name: 'Any turn', goal: 'Up to five tiles. Look for long lines.', tiles: HAND, turns: [3, 5] },
  { id: 'safe', name: 'Score or guard', goal: 'Points now, or a turn that gives them less back?', tiles: HAND, turns: [2, 5] },
];
export const PATH = [BASICS_LEVEL, ...PUZZLES];

const num = (v) => (Math.abs(v) < 0.05 ? '0.0' : v.toFixed(1));
const column = (c) => String.fromCharCode(65 + c);

/** A board part way through the sample game, and five tiles from what is left. */
export function deal(level, rng) {
  const size = SAMPLE.size;
  const [low, high] = level.turns;
  const board = boardAfter(low + Math.floor(rng() * (high - low + 1)));
  const bag = [];
  remaining(board.filter(Boolean).map((p) => ({ t: typeOf(p.v), c: p.c }))).forEach((n, k) => {
    for (let i = 0; i < n; i++) bag.push({ t: k >> 1, c: k & 1 });
  });
  const hand = Array.from({ length: HAND }, () => bag.splice(Math.floor(rng() * bag.length), 1)[0]);
  return { size, board, hand };
}

/** The lines a turn makes and what each scores, in words. */
export function explainTurn(board, size, tiles) {
  const result = judge(board, size, tiles);
  if (!result.ok) return [result.reason];
  const face = (at) => NAMES[(board[at] ?? tiles.find((p) => p.at === at)).v];
  const parts = result.lines.map(({ cells, info, score }) => {
    const why = [['fifteens', info.fifteens], ['pairs', info.pairs], ['runs', info.runs]].filter(([, n]) => n).map(([name, n]) => `${name} ${n}`);
    return `${cells.map(face).join(' ')}: ${why.join(', ') || score}${score > info.score ? `, one colour ${score - info.score}` : ''}`;
  });
  return [...parts, ...result.bonuses.filter((b) => b.name !== 'Five of one colour').map((b) => `${b.name}: ${b.points}`)];
}

/**
 * Show a puzzle in `box`. `ask` runs an exact calculation; `onLevel` is told when
 * another part of the path is picked. Returns { stop }.
 */
export function puzzles(box, { store, ask, level: first, onLevel, rng = Math.random }) {
  let stopped = false;
  let round = 0;
  let level = first;
  let passed = null;
  let now = null; // the puzzle on screen

  const strip = () => levelStrip(store, GAME, PATH, level, (id) => {
    if (id === 'basics' || id === 'free') return onLevel(id);
    level = id;
    passed = null;
    onLevel(id);
    next();
  });
  const settings = () => PUZZLES.find((p) => p.id === level) ?? PUZZLES[2];
  const used = new Set();

  /** A "Score or guard" puzzle from the bank: half the time the bigger turn wins. */
  function stored() {
    const smallerWins = rng() < 0.5;
    const fits = BANK.filter((p) => {
      const [big, small] = p.choices.map((c) => c.points - c.mean);
      return (small > big) === smallerWins;
    });
    const fresh = fits.filter((p) => !used.has(p));
    const pick = (fresh.length ? fresh : fits)[Math.floor(rng() * (fresh.length || fits.length))];
    used.add(pick);
    const choices = pick.choices.map((c) => ({ play: { tiles: c.tiles.map(([at, v, col]) => ({ at, v, c: col })), points: c.points }, mean: c.mean, net: c.points - c.mean }));
    return { size: SAMPLE.size, board: boardAfter(pick.turns), hand: pick.hand.map(([t, c]) => ({ t, c })), choices: rng() < 0.5 ? choices : choices.reverse() };
  }

  async function next() {
    const mine = ++round;
    now = null;
    box.replaceChildren(strip(), h('p', { class: 'muted status', role: 'status', 'data-done': 'false' }, 'Setting a puzzle…'));
    let made = level === 'safe' ? stored() : null;
    for (let attempt = 0; attempt < 60 && !made; attempt++) {
      const puzzle = deal(settings(), rng);
      const plays = await ask('plays', { board: puzzle.board, size: puzzle.size, hand: puzzle.hand });
      if (stopped || mine !== round || !plays) return;
      const allowed = plays.filter((p) => p.tiles.length <= settings().tiles);
      if (!allowed.length) continue;
      const best = Math.max(...allowed.map((p) => p.points));
      made = { ...puzzle, best, answer: allowed.find((p) => p.points === best) };
    }
    if (!made) {
      box.replaceChildren(strip(), h('p', { class: 'muted', role: 'status' }, 'No good puzzle turned up this time.'),
        h('button', { type: 'button', class: 'primary wide', id: 'next-puzzle', onclick: next }, 'Try another'));
      return;
    }
    now = { ...made, pending: [], held: null, misses: 0, tries: 0, over: false, picked: null, view: null, note: '' };
    draw();
  }

  /** One answer counted, in the running score and for the level. */
  function count(hit) {
    record(store, GAME, hit);
    if (noteLevel(store, GAME, level, hit).justPassed) passed = level;
  }
  const onward = () => h('button', { type: 'button', class: 'primary wide', id: 'next-puzzle', onclick: () => {
    if (passed) {
      moveOn(store, GAME, PATH, passed);
      level = PUZZLES.find((p) => p.id !== passed && !store.get('table', `path-${GAME}`)?.levels[p.id]?.done)?.id ?? 'any';
      passed = null;
      onLevel(level);
    }
    next();
  } }, passed ? 'Level passed: next level' : 'Next puzzle');

  /** The board, cut to the part that matters. */
  function grid(marked) {
    const { board, size, pending } = now;
    const used = [...board.keys()].filter((at) => board[at]);
    used.push(...pending.map((p) => p.at), ...marked);
    const span = (values) => {
      let low = Math.max(0, Math.min(...values) - 2);
      let high = Math.min(size - 1, Math.max(...values) + 2);
      while (high - low < 6) {
        if (low > 0) low--;
        if (high < size - 1) high++;
      }
      return [low, high];
    };
    const [top, bottom] = span(used.map((at) => (at / size) | 0));
    const [left, right] = span(used.map((at) => at % size));
    const node = h('div', { class: 'kgrid puzzle', role: 'grid', 'aria-label': 'Puzzle board' });
    node.style.gridTemplateColumns = `repeat(${right - left + 1}, minmax(0, 1fr))`;
    for (let r = top; r <= bottom; r++) {
      for (let c = left; c <= right; c++) {
        const at = r * size + c;
        const mine = pending.find((p) => p.at === at);
        const tile = board[at] ?? mine;
        node.append(h('button', {
          type: 'button', 'data-at': at, class: `kcell${tile ? ` tile ${COLOURS[tile.c]}${mine ? ' pending' : ''}` : ''}${marked.has(at) ? ' hint' : ''}`,
          'aria-label': `${column(c)}${r + 1}: ${tile ? `${COLOURS[tile.c]} ${NAMES[tile.v]}` : 'empty'}`,
          onclick: () => tapSquare(at),
        }, tile ? NAMES[tile.v] : ''));
      }
    }
    return node;
  }

  /** Your tiles as tappable faces; ones already down are greyed. */
  function rack() {
    const down = now.pending.map((p) => p.tile);
    return h('div', { class: 'row rack', id: 'my-faces', role: 'group', 'aria-label': 'Your tiles' },
      ...now.hand.flatMap((t, i) => FACES[t.t].map((v) => h('button', {
        type: 'button', class: `rtile ${COLOURS[t.c]}${FACES[t.t].length > 1 ? ' twoway' : ''}`, 'data-face': v, disabled: down.includes(i) || now.over,
        'aria-pressed': String(now.held?.tile === i && now.held.v === v), 'aria-label': `Your ${COLOURS[t.c]} ${NAMES[v]}`,
        onclick: () => {
          now.held = { tile: i, v, c: t.c };
          if (now.square !== undefined) return place(now.square);
          draw();
        },
      }, NAMES[v]))));
  }

  function tapSquare(at) {
    if (now.over || now.choices) return;
    const i = now.pending.findIndex((p) => p.at === at);
    if (i >= 0) {
      now.pending.splice(i, 1);
      now.note = '';
      return draw();
    }
    if (now.board[at]) return;
    if (now.held) return place(at);
    now.square = at; // square first: the next tile tapped goes here
    now.note = 'Now tap one of your tiles.';
    draw();
  }

  function place(at) {
    const { tile, v, c } = now.held;
    now.held = null;
    now.square = undefined;
    now.note = '';
    now.wrong = null;
    const limit = settings().tiles;
    if (now.pending.length >= limit) {
      now.note = `This level uses at most ${limit} ${limit > 1 ? 'tiles' : 'tile'}. Tap one on the board to take it back.`;
      return draw();
    }
    now.pending.push({ at, v, c, tile });
    const result = judge(now.board, now.size, now.pending);
    if (result.ok) {
      now.tries++;
      if (result.points >= now.best) {
        now.over = 'solved';
        now.helped = now.misses >= 2;
        if (!now.helped) count(true);
      } else now.misses++;
    } else if (now.pending.length >= limit) {
      // Nothing more can be added, so it cannot become a turn: take it back.
      now.misses++;
      now.wrong = result.reason;
      now.pending = [];
    }
    draw();
  }

  function giveUp() {
    now.pending = now.answer.tiles.map((t) => ({ at: t.at, v: t.v, c: t.c }));
    now.over = 'shown';
    count(false);
    draw();
  }

  /** Squares to ring as a hint: near the answer first, then exactly it. */
  function hinted() {
    const out = new Set();
    if (now.choices || now.over || !now.misses) return out;
    for (const t of now.answer.tiles) {
      if (now.misses >= 2) out.add(t.at);
      else for (const d of [0, -1, 1, -now.size, now.size]) if (!now.board[t.at + d]) out.add(t.at + d);
    }
    return out;
  }

  function draw() {
    if (now.choices) return drawChoice();
    const { best, pending, over, misses, board, size } = now;
    const result = pending.length ? judge(board, size, pending) : null;
    let feedback = null;
    if (over) {
      feedback = verdictBox({
        good: over === 'solved',
        title: over === 'solved' ? `That is the best: ${best}` : `The best turn scores ${best}`,
        lines: explainTurn(board, size, pending),
        actions: [onward()],
        note: now.helped ? 'The squares were pointed out, so this one does not count towards the level.' : tallyText(tallyOf(store, GAME)),
      });
    } else if (result?.ok) {
      feedback = verdictBox({ good: false, title: `This scores ${result.points}: ${best - result.points} short of ${best}`, lines: explainTurn(board, size, pending),
        actions: [h('button', { type: 'button', id: 'clear-turn', onclick: () => { now.pending = []; draw(); } }, 'Try again')] });
    } else if (result) {
      feedback = h('p', { class: 'say', role: 'status', id: 'turn-why' }, `Not a turn yet. ${result.reason} Keep going, or tap the tile to take it back.`);
    } else if (now.wrong) feedback = h('p', { class: 'say wrong', role: 'status', id: 'turn-why' }, `✗ ${now.wrong}`);

    const words = now.answer.tiles.map((t) => NAMES[t.v]).join(' and ');
    const hint = over ? '' : misses >= 3 ? `Use your ${words}.` : misses === 2 ? 'The ringed squares are the ones to use.' : misses === 1 ? 'Look around the ringed squares.' : '';
    box.replaceChildren(strip(),
      h('h3', { id: 'goal', 'data-best': best }, `Score ${best} in one turn`),
      h('p', { class: 'muted' }, 'Tap one of your tiles, then an empty square beside the others.'),
      grid(hinted()), rack(),
      now.hand.some((t) => FACES[t.t].length > 1) ? h('p', { class: 'muted', id: 'twoway' }, 'The dashed 6 and 9 are one tile: use it as either.') : '',
      now.note ? h('p', { class: 'say', role: 'status' }, now.note) : '',
      hint ? h('p', { class: 'hint-line', role: 'status' }, hint) : '',
      feedback ?? '',
      over ? '' : h('div', { class: 'row' },
        misses >= 3 ? null : h('button', { type: 'button', id: 'hint', onclick: () => { now.misses++; draw(); } }, 'Hint'),
        h('button', { type: 'button', class: 'quiet', id: 'give-up', onclick: giveUp }, 'Show me')));
  }

  function drawChoice() {
    const { choices, picked, view, board, size } = now;
    const better = choices[0].net >= choices[1].net ? 0 : 1;
    const bigger = choices[0].play.points > choices[1].play.points ? 0 : 1;
    const seen = picked === null ? view : better;
    now.pending = seen === null ? [] : choices[seen].play.tiles.map((t) => ({ at: t.at, v: t.v, c: t.c }));
    const buttons = choices.map((c, i) => h('button', { type: 'button', class: 'turnpick', 'data-turn': i, 'aria-pressed': String(seen === i), disabled: picked !== null, onclick: () => {
      now.view = i;
      draw();
    } }, h('b', {}, `Turn ${'AB'[i]}: +${c.play.points}`),
    h('small', {}, `uses ${c.play.tiles.map((t) => NAMES[t.v]).join(', ')}`)));
    const commit = picked !== null ? '' : view === null ? h('p', { class: 'muted' }, 'Tap a turn to see it on the board.')
      : h('button', { type: 'button', class: 'primary wide', id: 'choose-turn', onclick: () => {
        now.picked = view;
        count(view === better);
        draw();
      } }, `Choose turn ${'AB'[view]}`);
    let verdict = '';
    if (picked !== null) {
      verdict = verdictBox({
        good: picked === better,
        title: `${picked === better ? 'Right: turn' : 'Turn'} ${'AB'[better]} leaves you better off`,
        lines: choices.map((c, i) => `Turn ${'AB'[i]}: ${c.play.points} now, ${num(c.mean)} back on average: ${c.net < 0 ? '−' : '+'}${num(Math.abs(c.net))}.`),
        actions: [onward()],
        note: tallyText(tallyOf(store, GAME)),
      });
      verdict.querySelector('.row').before(h('p', { class: 'idea' }, h('b', {}, 'Remember: '), better === bigger
        ? 'a big turn is worth it when they cannot win back what you gained.'
        : 'count what your tiles give them, not only what they give you.'));
    }
    box.replaceChildren(strip(), h('h3', { id: 'goal' }, 'Which turn is better?'),
      h('p', { class: 'muted' }, 'Both are legal. They play next, from tiles you cannot see.'),
      grid(new Set()), h('div', { class: 'row pair' }, ...buttons), commit, verdict);
  }

  next();
  return {
    stop() {
      stopped = true;
    },
  };
}
