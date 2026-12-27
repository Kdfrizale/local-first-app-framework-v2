// The Kings Cribbage screen: copy the board as you play it, see what can go
// where, and weigh your best turns against what the other player could answer.
import { h, toast, onChange } from '../../lib/ui.js';
import { TYPES, COLOURS, PER_COLOUR, HAND, NAMES, FACES, typeOf, kindOf, remaining } from './tiles.js';
import { emptyBoard, isEmpty, judge, squareOptions, boardProblems, bySquare } from './moves.js';
import { SAMPLE } from './sample.js';
import { currentLevel, chooseLevel, moveOn, markDone } from '../shared/practice.js';
import { puzzles, PATH } from './puzzle.js';
import { walk } from '../shared/walk.js';

const GAME = 'kings-cribbage';
const SIZES = [11, 13, 15, 17, 19];
const WEIGHED = 8; // how many of your best turns are checked against every reply

// Kept while the app is open.
// view: what is marked on the board ('mine' your tiles, 'any' every tile, 'off');
// null picks 'mine' when you hold tiles.
const session = { pending: [], selected: null, colour: 0, look: 0, setup: false, shown: WEIGHED, weighed: null, answer: null, view: null, big: false, settings: false, listOpen: false };
const columnName = (c) => String.fromCharCode(65 + c);
const squareName = (at, size) => `${columnName(at % size)}${((at / size) | 0) + 1}`;

const pct = (v) => (v > 0 && v < 0.005 ? '<1%' : v < 1 && v > 0.995 ? '>99%' : `${Math.round(v * 100)}%`);
const num = (v) => (Math.abs(v) < 0.05 ? '0.0' : v.toFixed(1)).replace('-', '−');
const many = (n) => Math.round(n).toLocaleString();
const tileName = (t) => `${COLOURS[t.c]} ${TYPES[t.t]}`;

export function mountKingsCribbage({ root, store, pool }) {
  Object.assign(session, { pending: [], selected: null, weighed: null });
  const jobs = new Set();
  const stopJobs = () => {
    for (const job of jobs) job.stop();
    jobs.clear();
  };
  const ask = (kind, input) => {
    const job = pool.exact(GAME, kind, input);
    jobs.add(job);
    return job.promise.finally(() => jobs.delete(job));
  };

  // ---- what is saved ----
  // Until you change something, a half-way game is on the board to look around.
  const saved = () => ({ size: 13, turns: [], rack: [], ...(store.has('table', GAME) ? store.get('table', GAME) : { ...SAMPLE, sample: true }) });
  function save(patch) {
    const next = { ...saved(), ...patch };
    const values = { size: next.size, turns: next.turns, rack: next.rack, sample: next.sample ?? false };
    return store.has('table', GAME) ? store.update('table', GAME, values) : store.insert('table', { id: GAME, ...values });
  }
  function boardOf({ size, turns }) {
    const board = emptyBoard(size);
    for (const turn of turns) for (const [at, v, c] of turn.tiles) board[at] = { v, c };
    return board;
  }
  const asTiles = (list) => list.map((p) => ({ t: typeOf(p.v), c: p.c }));
  const onBoard = (board) => asTiles(board.filter(Boolean));

  /** Everything the screen is drawn from. */
  function now() {
    const state = saved();
    const board = boardOf(state);
    const rack = state.rack.map(([t, c]) => ({ t, c }));
    const notDown = remaining(onBoard(board), asTiles(session.pending)); // yours or unseen
    const unseen = remaining(onBoard(board), rack, asTiles(session.pending));
    return { ...state, board, hand: rack, notDown, unseen };
  }

  const view = h('div', { class: 'kings' });
  root.append(view);
  const grid = h('div', { class: 'kgrid', role: 'grid', 'aria-label': 'Board' });
  const markBox = h('div', {});
  const bigger = h('button', { type: 'button', class: 'quiet', id: 'bigger', onclick: () => {
    session.big = !session.big;
    drawGrid(now());
  } });
  const listBox = h('section', { id: 'openings' });
  const keyBox = h('div', { class: 'key' });
  const picking = h('section', { class: 'panel', id: 'square' });
  const turnBox = h('section', { class: 'panel', id: 'turn', 'aria-live': 'polite' });
  const rackBox = h('section', { id: 'rack' });
  const bestBox = h('section', { id: 'best' });
  const headBox = h('div', {});
  const lookBox = h('div', {});
  // What a tap on the board opens sits right under it.
  view.append(headBox, markBox, h('div', { class: 'kscroll' }, grid), picking, turnBox, keyBox, bigger, lookBox, rackBox, bestBox, listBox, rules());

  let marks = null; // which values fit on which square, for the current position
  let marksFor = '';
  let bestFor = '';

  // ---- the path: the lesson, then puzzles, then this board ----
  const lessonBox = h('div', {});
  const puzzleBox = h('div', { class: 'kings' });
  root.append(lessonBox, puzzleBox);
  let game = null; // the puzzles now running
  const levelNow = () => currentLevel(store, GAME, PATH);

  function openPath() {
    const level = levelNow();
    view.hidden = level !== 'free';
    lessonBox.hidden = level !== 'basics';
    puzzleBox.hidden = level === 'free' || level === 'basics';
    if (level !== 'basics') lessonBox.replaceChildren();
    if (puzzleBox.hidden) {
      game?.stop();
      game = null;
      puzzleBox.replaceChildren();
    }
    if (level === 'basics') {
      if (!lessonBox.firstChild) {
        walk(lessonBox, GAME, () => {
          markDone(store, GAME, 'basics');
          moveOn(store, GAME, PATH, 'basics');
          openPath();
          scrollTo(0, 0);
        });
      }
    } else if (level !== 'free') {
      game ??= puzzles(puzzleBox, { store, ask, level, onLevel: (id) => {
        chooseLevel(store, GAME, id);
        if (id === 'basics' || id === 'free') openPath();
      } });
    } else refresh();
  }

  function refresh() {
    if (levelNow() !== 'free') return; // the lesson or a puzzle is on screen
    const s = now();
    session.pending = session.pending.filter((p) => !s.board[p.at] && p.at < s.size * s.size);
    drawHead(s);
    drawMarks(s);
    drawLook(s);
    drawGrid(s);
    drawList(s);
    drawSquare(s);
    drawTurn(s);
    drawRack(s);
    findSquares(s);
    findBest(s);
  }

  // ---- the board ----
  function drawHead(s) {
    const score = (who) => s.turns.filter((t) => t.by === who).reduce((sum, t) => sum + t.points, 0);
    const size = h('select', { id: 'size', 'aria-label': 'Board size', disabled: !isEmpty(s.board), onchange: async (e) => {
      session.pending = [];
      session.selected = null;
      await save({ size: Number(e.target.value) });
      refresh();
    } }, ...SIZES.map((n) => h('option', { value: n, selected: n === s.size }, `${n} × ${n} board`)));
    const button = (id, label, onclick, disabled = false) => h('button', { type: 'button', id, onclick, disabled }, label);
    headBox.replaceChildren(
      h('p', { class: 'figures scores' },
        h('span', {}, 'You ', h('b', { id: 'score-me' }, String(score('me')))),
        h('span', {}, 'Them ', h('b', { id: 'score-them' }, String(score('them')))),
        h('span', {}, 'Tiles left ', h('b', { id: 'tiles-left' }, String(104 - s.board.filter(Boolean).length)))),
      h('div', { class: 'row thirds' },
        button('undo-turn', 'Undo turn', () => undo(), !s.turns.length),
        button('new-game', 'Empty board', () => newGame(), !s.turns.length && !s.hand.length),
        button('sample', 'Sample game', () => loadSample())),
      h('details', { class: 'settings', open: session.settings || session.setup, ontoggle: (e) => (session.settings = e.target.open) },
        h('summary', {}, 'Board settings'),
        h('label', { class: 'opt' },
          h('input', { type: 'checkbox', id: 'setup', checked: session.setup, onchange: (e) => {
            session.setup = e.target.checked;
            session.pending = [];
            session.selected = null;
            refresh();
          } }), 'Copy in a game already under way (no turn rules)'),
        h('label', {}, 'Board size (can be changed while the board is empty)', size)));
    if (s.sample) headBox.prepend(h('p', { class: 'muted', id: 'sample-note' }, 'Sample game, about half way through. Press Empty board to copy in your own.'));
    const problems = boardProblems(s.board, s.size);
    if (problems.length) headBox.append(h('p', { class: 'warn', role: 'alert' }, `Check the board: ${problems.slice(0, 3).join(' ')}`));
  }

  // ---- what is marked on the board ----
  const viewOf = (s) => {
    if (session.setup || isEmpty(s.board)) return 'off';
    const view = session.view ?? (s.hand.length ? 'mine' : 'any');
    return view === 'mine' && !s.hand.length ? 'any' : view;
  };
  /** Your best turn through each square, once all your turns are worked out. */
  let mineFor = null;
  let mine = new Map();
  function myMarks() {
    const found = session.weighed?.plays;
    if (found !== mineFor) {
      mineFor = found;
      mine = found ? bySquare(found) : new Map();
    }
    return mine;
  }

  function drawMarks(s) {
    markBox.hidden = session.setup;
    const view = viewOf(s);
    const button = (id, label, disabled) => h('button', { type: 'button', 'data-view': id, 'aria-pressed': String(view === id), disabled, onclick: () => {
      session.view = id;
      session.look = 0;
      redrawBoard();
    } }, label);
    if (isEmpty(s.board)) {
      markBox.replaceChildren(h('p', { class: 'muted', id: 'mark-note' }, 'First turn: tap any square, choose a tile, and put down at least two in a line.'));
      return;
    }
    const busy = (view === 'mine' && !session.weighed) ? 'Trying every turn with your tiles…' : (view === 'any' && !marks) ? 'Working out what fits…' : '';
    markBox.replaceChildren(
      h('button', { type: 'button', class: 'primary wide', id: 'test-me', onclick: () => {
        chooseLevel(store, GAME, 'any');
        openPath();
      } }, 'Puzzles'),
      h('nav', { class: 'tabs', 'aria-label': 'Mark on the board' }, button('mine', 'My tiles', !s.hand.length), button('any', 'Any tile'), button('off', 'No marks')),
      h('p', { class: 'muted', id: 'mark-note', role: 'status' }, busy || (view === 'off' ? 'Tap a square to see what can go on it.' : 'Marks show where tiles fit. Tap a square for details.')));
  }

  /** What the two kinds of marked square mean, in the words of the current view. */
  function drawKey(s) {
    const view = viewOf(s);
    keyBox.hidden = view === 'off';
    if (keyBox.hidden) return;
    const mine = view === 'mine';
    const item = (swatch, words) => h('span', {}, h('i', { class: `swatch ${swatch}` }), words);
    keyBox.replaceChildren(
      item('open', mine ? 'One of your tiles works here' : 'A tile works here by itself'),
      item('maybe', mine ? 'Takes two or more of yours' : 'Takes several tiles (“2+” is at least two)'),
      h('span', {}, mine ? 'The +number is the best score through the square.' : 'The +number is what one tile scores there.'));
  }

  /** Every face not on the board, to narrow the marks to one tile. */
  function drawLook(s) {
    const view = viewOf(s);
    lookBox.hidden = view === 'off';
    if (lookBox.hidden) return;
    const held = new Set(s.hand.flatMap((t) => FACES[t.t]));
    lookBox.replaceChildren(
      h('h3', {}, 'Mark just one tile'),
      h('div', { class: 'faces', role: 'group', 'aria-label': 'Mark just one tile' },
        ...Array.from({ length: 13 }, (_, i) => i + 1).map((v) => {
          const type = typeOf(v);
          const count = s.notDown[kindOf(type, 0)] + s.notDown[kindOf(type, 1)];
          return h('button', {
            type: 'button', 'data-look': v, 'aria-pressed': String(session.look === v), disabled: !count || (view === 'mine' && !held.has(v)),
            'aria-label': `${NAMES[v]}, ${count} not on the board`,
            onclick: () => {
              session.look = session.look === v ? 0 : v;
              const t = now();
              drawLook(t);
              drawGrid(t);
              drawList(t);
            },
          }, h('b', {}, NAMES[v]), h('small', {}, `${count} left`));
        })));
  }

  /**
   * What can go on each empty square: Map(at -> { faces, alone, points }).
   * A face is { v, fewest: new tiles its smallest turn needs, points, c?, turn?,
   * only? }; `alone` is true when one of them works as a turn of one tile.
   */
  function markings(s) {
    const view = viewOf(s);
    const out = new Map();
    if (view === 'off') return out;
    const wanted = (f) => !session.look || f.v === session.look;
    if (view === 'mine') {
      for (const m of myMarks().values()) {
        const faces = m.faces.filter(wanted);
        if (faces.length) out.set(m.at, { faces, alone: faces.some((f) => f.fewest === 1), points: faces[0].points });
      }
      return out;
    }
    if (!marks) return out;
    const begun = session.setup ? 0 : session.pending.length;
    for (let at = 0; at < s.size * s.size; at++) {
      const single = new Map((marks.alone[at] ?? []).map((f) => [f.v, f]));
      const faces = (marks.every[at] ?? []).filter(wanted).map((f) => {
        const one = single.get(f.v);
        return one ? { v: f.v, fewest: 1, points: one.points, only: one.only } : { v: f.v, fewest: f.tiles - begun, points: f.points };
      }).sort((a, b) => a.fewest - b.fewest || b.points - a.points || a.v - b.v);
      if (!faces.length) continue;
      const alone = faces[0].fewest === 1;
      out.set(at, { faces, alone, points: alone ? faces[0].points : Math.max(...faces.map((f) => f.points)) });
    }
    return out;
  }

  /** A square's faces in as few characters as will fit. */
  function shortly(faces) {
    const names = [...new Set(faces.map((f) => NAMES[f.v]))];
    if (names.length === 13) return 'all';
    return names.length > 3 ? `${names.slice(0, 2).join(' ')} +${names.length - 2}` : names.join(' ');
  }

  /** The rows and columns to draw: all but the edges with nothing to see. */
  function windowOf(s, shown) {
    if (session.setup || isEmpty(s.board)) return [0, s.size - 1, 0, s.size - 1];
    const used = [...s.board.keys()].filter((at) => s.board[at]);
    used.push(...session.pending.map((p) => p.at), ...shown.keys());
    if (session.selected !== null) used.push(session.selected);
    const rows = used.map((at) => (at / s.size) | 0);
    const cols = used.map((at) => at % s.size);
    const span = (values) => {
      let low = Math.max(0, Math.min(...values) - 1);
      let high = Math.min(s.size - 1, Math.max(...values) + 1);
      while (high - low < 6) {
        if (low > 0) low--;
        if (high < s.size - 1) high++;
      }
      return [low, high];
    };
    return [...span(rows), ...span(cols)];
  }

  function drawGrid(s) {
    drawKey(s);
    const pending = new Map(session.pending.map((p) => [p.at, p]));
    const shown = markings(s);
    const [top, bottom, left, right] = windowOf(s, shown);
    const across = right - left + 1;
    // The whole board fits the screen; "bigger squares" lets it scroll sideways instead.
    grid.classList.toggle('big', session.big);
    grid.style.gridTemplateColumns = `1.1rem repeat(${across}, minmax(0, 1fr))`;
    grid.style.minWidth = session.big ? `${1.1 + across * 2.8}rem` : '0';
    bigger.textContent = session.big ? 'Fit the board to the screen' : 'Bigger squares';
    bigger.setAttribute('aria-pressed', String(session.big));
    // Darker green for more points, among the squares that score the same way.
    const most = Math.max(1, ...[...shown.values()].filter((m) => m.alone || viewOf(s) === 'mine').map((m) => m.points));
    const cells = [h('span', { class: 'kaxis' })];
    for (let c = left; c <= right; c++) cells.push(h('span', { class: 'kaxis' }, columnName(c)));
    for (let r = top; r <= bottom; r++) {
      cells.push(h('span', { class: 'kaxis' }, String(r + 1)));
      for (let c = left; c <= right; c++) {
        const at = r * s.size + c;
        const tile = s.board[at] ?? pending.get(at);
        const mark = tile ? null : shown.get(at);
        let kind = 'kcell';
        let says = 'empty';
        let inside = [];
        if (tile) {
          kind += ` tile ${COLOURS[tile.c]}${pending.has(at) ? ' pending' : ''}`;
          says = `${COLOURS[tile.c]} ${NAMES[tile.v]}${pending.has(at) ? ', this turn' : ''}`;
          inside = [NAMES[tile.v]];
        } else if (mark) {
          const mine = viewOf(s) === 'mine';
          const fewest = Math.min(...mark.faces.map((f) => f.fewest));
          const solo = mark.alone ? mark.faces.filter((f) => f.fewest === 1) : mark.faces;
          const words = shortly(solo);
          // Solid: a tile works here by itself. Dashed: it takes several at once.
          if (mark.alone) {
            const heat = mark.points > (most * 2) / 3 ? 3 : mark.points > most / 3 ? 2 : 1;
            kind += ` open heat${heat}`;
          } else kind += mine ? ' maybe mine' : ' maybe';
          const names = [...new Set(mark.faces.map((f) => NAMES[f.v]))].join(', ');
          says = mark.alone
            ? `${names} can go here, ${mine ? 'up to' : 'by itself'} ${mark.points} points`
            : `${names} can go here with at least ${fewest} tiles in the turn, up to ${mark.points} points`;
          inside = [h('b', { class: words.length > 3 ? 'many' : '' }, words), h('small', {}, mine || mark.alone ? `+${mark.points}` : `${fewest}+`)];
        }
        if (session.selected === at) kind += ' chosen';

        cells.push(h('button', {
          type: 'button', class: kind, 'data-at': at, 'aria-label': `${squareName(at, s.size)}: ${says}`,
          onclick: () => tap(at),
        }, ...inside));
      }
    }
    grid.replaceChildren(...cells);
  }

  /** The same marks as a list: for each tile, every square it can go on. */
  function drawList(s) {
    const view = viewOf(s);
    const shown = markings(s);
    const byFace = new Map();
    for (const [at, m] of shown) {
      for (const f of m.faces) {
        const key = view === 'mine' ? f.v * 2 + f.c : f.v;
        if (!byFace.has(key)) byFace.set(key, { v: f.v, c: f.c, squares: [] });
        byFace.get(key).squares.push({ ...f, at });
      }
    }
    listBox.hidden = !byFace.size;
    if (listBox.hidden) return listBox.replaceChildren();
    const rows = [...byFace.values()].sort((a, b) => a.v - b.v || a.c - b.c);
    const chip = (row) => h('b', { class: view === 'mine' ? `rtile small ${COLOURS[row.c]}` : 'rtile small' }, NAMES[row.v]);
    const order = (list) => list.sort((a, b) => b.points - a.points || a.at - b.at);
    const go = (q, words) => h('button', { type: 'button', 'data-go': q.at, onclick: () => (q.turn ? preview(q.turn) : tap(q.at)) }, words);
    let title = 'Where each of your tiles can go';
    let note = 'Every square, with the best turn that puts that tile there. Tap one to see the turn.';
    let body;
    if (view === 'mine') {
      body = rows.map((row) => h('li', {}, chip(row), h('span', {}, ...order(row.squares).map((q) =>
        go(q, `${squareName(q.at, s.size)} +${q.points}${q.turn.tiles.length > 1 ? ` (${q.turn.tiles.length} tiles)` : ''}`)))));
    } else if (!session.look) {
      title = 'Where each tile can go';
      note = 'How many squares take each tile. Tap one to mark just that tile.';
      body = rows.map((row) => {
        const solo = row.squares.filter((q) => q.fewest === 1).length;
        return h('li', {}, chip(row), h('span', {}, h('button', { type: 'button', 'data-only': row.v, onclick: () => {
          session.look = row.v;
          redrawBoard();
        } }, `${solo} by itself, ${row.squares.length - solo} more with other tiles`)));
      });
    } else {
      title = `Where a ${NAMES[session.look]} can go`;
      note = 'By itself, the number is what it scores. With other tiles, it shows the fewest tiles the turn needs and the most such a turn can score. Tap a square to choose it.';
      const solo = order(rows[0].squares.filter((q) => q.fewest === 1));
      const several = rows[0].squares.filter((q) => q.fewest > 1).sort((a, b) => a.fewest - b.fewest || b.points - a.points || a.at - b.at);
      body = [
        h('li', {}, h('b', {}, 'Alone'), h('span', {}, ...(solo.length ? solo.map((q) => go(q, `${squareName(q.at, s.size)} +${q.points}${q.only === null ? '' : ` ${COLOURS[q.only]}`}`)) : ['No square']))),
        h('li', {}, h('b', {}, 'With more'), h('span', {}, ...(several.length ? several.map((q) => go(q, `${squareName(q.at, s.size)}: ${q.fewest}+ tiles, to +${q.points}`)) : ['No square']))),
      ];
    }
    listBox.replaceChildren(h('details', { class: 'panel', id: 'every', open: session.listOpen || (view === 'any' && !!session.look), ontoggle: (e) => (session.listOpen = e.target.open) },
      h('summary', {}, title), h('p', { class: 'muted' }, note), h('ul', { class: 'openings' }, ...body)));
  }

  function tap(at) {
    const i = session.pending.findIndex((p) => p.at === at);
    if (i >= 0) session.pending.splice(i, 1);
    session.selected = session.selected === at && i < 0 ? null : at;
    refresh();
    if (session.selected !== null) picking.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
  }

  // ---- what can go on the chosen square ----
  function drawSquare(s) {
    const at = session.selected;
    picking.hidden = at === null;
    if (at === null) return;
    const title = h('h3', {}, `Square ${squareName(at, s.size)}`);
    if (s.board[at]) {
      const taken = [h('p', {}, `The ${COLOURS[s.board[at].c]} ${NAMES[s.board[at].v]} is here.`)];
      if (session.setup) taken.push(h('button', { type: 'button', id: 'lift', onclick: () => lift(at) }, 'Take it off'));
      picking.replaceChildren(title, ...taken);
      return;
    }
    const pending = session.setup ? [] : session.pending;
    const options = session.setup
      ? Array.from({ length: 13 }, (_, i) => {
        const type = typeOf(i + 1);
        return { v: i + 1, count: s.notDown[kindOf(type, 0)] + s.notDown[kindOf(type, 1)], now: null, later: true, why: '' };
      })
      : squareOptions(s.board, s.size, at, s.notDown, pending);
    const through = session.setup || session.pending.length || !session.weighed ? []
      : session.weighed.plays.filter((p) => p.tiles.some((t) => t.at === at)).slice(0, 5);
    const yours = through.length ? [h('h4', {}, 'Your best turns using this square'), h('div', { class: 'row', id: 'through' }, ...through.map((p) => h('button', {
      type: 'button', onclick: () => preview(p),
    }, `${p.tiles.map((t) => NAMES[t.v]).join(' ')} +${p.points}`)))] : [];
    const colour = h('div', { class: 'toggle', role: 'group', 'aria-label': 'Tile colour' },
      ...COLOURS.map((name, c) => h('button', { type: 'button', 'data-colour': c, 'aria-pressed': String(session.colour === c), onclick: () => {
        session.colour = c;
        drawSquare(now());
      } }, `${name[0].toUpperCase()}${name.slice(1)} tile`)));
    const list = h('div', { class: 'faces options-grid' }, ...options.map((o) => {
      const type = typeOf(o.v);
      const can = o.count && (o.now !== null || o.later);
      const need = !session.setup && marks?.every[at]?.find((f) => f.v === o.v);
      const note = !o.count ? 'none left' : session.setup ? `${o.count} left` : o.now !== null ? `+${o.now}`
        : o.later ? (need ? `${need.tiles - pending.length}+ tiles` : 'with more') : 'no';
      const inHand = s.hand.some((t) => t.t === type);
      return h('button', {
        type: 'button', 'data-face': o.v, disabled: !can, class: `${o.now !== null ? 'open' : o.later ? 'maybe' : ''}${inHand ? ' held' : ''}`,
        title: o.why, 'aria-label': `${NAMES[o.v]}: ${note}${inHand ? ', in your tiles' : ''}`,
        onclick: () => place(at, o.v),
      }, h('b', {}, NAMES[o.v]), h('small', {}, note));
    }));
    const fits = options.filter((o) => o.count && (o.now !== null || o.later));
    picking.replaceChildren(title, colour,
      h('p', { class: 'muted' }, session.setup ? 'Tap the tile that is on this square.'
        : fits.length ? 'Tap a tile to put it here. A “+” number is what the turn would score now; “2+ tiles” means it takes at least that many in this turn. A ring marks a tile you hold.'
          : 'No tile can go here this turn.'),
      list, ...yours);
  }

  async function place(at, v) {
    const s = now();
    const type = typeOf(v);
    const c = s.notDown[kindOf(type, session.colour)] ? session.colour : 1 - session.colour;
    if (c !== session.colour) toast(`No ${COLOURS[session.colour]} ${TYPES[type]} left, so it is ${COLOURS[c]}.`);
    if (session.setup) {
      await save({ turns: [...s.turns, { by: 'setup', points: 0, tiles: [[at, v, c]] }] });
    } else {
      session.pending.push({ at, v, c });
    }
    session.selected = null;
    refresh();
  }

  async function lift(at) {
    const s = now();
    const turns = s.turns.map((t) => ({ ...t, tiles: t.tiles.filter((tile) => tile[0] !== at) })).filter((t) => t.tiles.length);
    await save({ turns });
    refresh();
  }

  // ---- the turn being put down ----
  function drawTurn(s) {
    turnBox.hidden = session.setup || !session.pending.length;
    if (turnBox.hidden) return;
    const result = judge(s.board, s.size, session.pending);
    turnBox.replaceChildren(
      h('h3', {}, result.ok ? `This turn scores ${result.points}` : 'Not a legal turn yet'),
      h('p', { id: 'turn-why' }, result.ok ? `${parts(s, result).join(', ')}.` : stuck(result.reason)),
      h('div', { class: 'row' },
        h('button', { type: 'button', class: 'primary', id: 'mine', disabled: !result.ok, onclick: () => commit('me') }, 'I played it'),
        h('button', { type: 'button', class: 'primary', id: 'theirs', disabled: !result.ok, onclick: () => commit('them') }, 'They played it'),
        h('button', { type: 'button', class: 'quiet', id: 'clear-turn', onclick: () => {
          session.pending = [];
          refresh();
        } }, 'Clear')));
    if (result.ok) turnBox.append(...answerTo(s));
  }

  const parts = (s, result) => [...result.lines.map((l) => `${l.cells.map((at) => NAMES[(s.board[at] ?? session.pending.find((p) => p.at === at)).v]).join(' ')} scores ${l.score}`),
    ...result.bonuses.map((b) => `${b.name} +${b.points}`)];

  /** Why the tiles down so far are not a turn yet. */
  const stuck = (reason) => (/touch/.test(reason) ? `${reason} If you are building towards one, keep going: the line has to reach it.` : reason);

  /** What the other player could do after the turn now on the board. */
  function answerTo(s) {
    const key = JSON.stringify([s.size, s.turns, s.hand, session.pending]);
    if (session.answer?.key === key) return [h('p', { id: 'answer' }, answerText(session.answer.reply))];
    const button = h('button', { type: 'button', id: 'weigh', class: 'wide', onclick: async () => {
      button.disabled = true;
      button.textContent = 'Working through their possible tiles…';
      const after = s.board.slice();
      for (const p of session.pending) after[p.at] = { v: p.v, c: p.c };
      // Tiles of yours that this turn uses are already counted on the board.
      const rack = s.hand.slice();
      for (const p of session.pending) {
        const i = rack.findIndex((t) => t.t === typeOf(p.v) && t.c === p.c);
        if (i >= 0) rack.splice(i, 1);
      }
      try {
        const reply = await ask('replies', { board: after, size: s.size, left: remaining(onBoard(after), rack) });
        if (!reply) {
          button.disabled = false;
          button.textContent = 'What could they answer?';
          return;
        }
        session.answer = { key, reply };
        drawTurn(now());
      } catch (e) {
        button.textContent = `Could not work it out: ${e.message}`;
      }
    } }, 'What could they answer?');
    return [button];
  }

  const answerText = (reply) => `Their best answer averages ${num(reply.mean)}. They can score something ${pct(1 - (reply.chance.find((c) => c.points === 0)?.p ?? 0))} of the time, 10 or more ${pct(reply.chance.filter((c) => c.points >= 10).reduce((a, c) => a + c.p, 0))}, and at most ${reply.max}. Counted over all ${many(reply.hands)} ways their tiles could have been drawn.`;

  async function commit(by) {
    const s = now();
    const result = judge(s.board, s.size, session.pending);
    if (!result.ok) return;
    const rack = s.hand.slice();
    const used = [];
    if (by === 'me') {
      for (const p of session.pending) {
        const i = rack.findIndex((t) => t.t === typeOf(p.v) && t.c === p.c);
        if (i >= 0) used.push(...rack.splice(i, 1));
      }
    }
    const turn = { by, points: result.points, tiles: session.pending.map((p) => [p.at, p.v, p.c]), used: used.map((t) => [t.t, t.c]) };
    session.pending = [];
    session.selected = null;
    await save({ turns: [...s.turns, turn], rack: rack.map((t) => [t.t, t.c]), sample: false });
    refresh();
  }

  async function undo() {
    const s = saved();
    const turn = s.turns.at(-1);
    if (!turn) return;
    // Put your own tiles back, as far as there is room and they are still spare.
    const rack = s.rack.slice();
    const turns = s.turns.slice(0, -1);
    const left = remaining(onBoard(boardOf({ ...s, turns })), rack.map(([t, c]) => ({ t, c })));
    for (const [t, c] of turn.used ?? []) {
      if (rack.length < HAND && left[kindOf(t, c)] > 0) {
        left[kindOf(t, c)]--;
        rack.push([t, c]);
      }
    }
    session.pending = [];
    await save({ turns, rack });
    refresh();
  }

  async function replaceGame(game, said) {
    const before = saved();
    Object.assign(session, { pending: [], selected: null, answer: null, view: null, big: false, look: 0 });
    await save(game);
    refresh();
    toast(said, 'Undo', async () => {
      await save({ turns: before.turns, rack: before.rack, size: before.size, sample: before.sample ?? false });
      refresh();
    });
  }
  const newGame = () => replaceGame({ turns: [], rack: [], sample: false }, 'Board cleared');
  const loadSample = () => replaceGame({ ...SAMPLE, sample: true }, 'Sample game loaded');

  // ---- your tiles ----
  function drawRack(s) {
    const slots = Array.from({ length: HAND }, (_, i) => {
      const t = s.hand[i];
      return t
        ? h('button', { type: 'button', class: `rtile ${COLOURS[t.c]}`, 'data-rack': i, 'aria-label': `Take ${tileName(t)} out of your tiles`, onclick: () => setRack(s.hand.filter((_, j) => j !== i)) }, TYPES[t.t])
        : h('button', { type: 'button', class: 'rtile empty', 'data-rack': i, 'aria-label': 'Add a tile', onclick: () => pickTiles() }, '+');
    });
    rackBox.replaceChildren(
      h('h2', {}, 'Your tiles'),
      h('div', { class: 'row rack' }, ...slots),
      h('div', { class: 'row' },
        h('button', { type: 'button', class: 'quiet', id: 'draw', disabled: s.hand.length >= HAND, onclick: () => draw() }, 'Draw at random'),
        h('button', { type: 'button', class: 'quiet', disabled: !s.hand.length, onclick: () => setRack([]) }, 'Clear tiles')),
      h('p', { class: 'muted' }, 'Tap + to enter the tiles you hold, and tap a tile to take it out.'));
  }

  async function setRack(hand) {
    await save({ rack: hand.map((t) => [t.t, t.c]) });
    refresh();
  }

  function draw() {
    const s = now();
    const bag = [];
    s.unseen.forEach((n, k) => {
      for (let i = 0; i < n; i++) bag.push({ t: k >> 1, c: k & 1 });
    });
    const hand = s.hand.slice();
    while (hand.length < HAND && bag.length) hand.push(...bag.splice(Math.floor(Math.random() * bag.length), 1));
    setRack(hand);
  }

  function pickTiles() {
    const note = h('p', { class: 'muted', role: 'status' });
    const body = h('div', { class: 'kpick' });
    const sheet = h('dialog', { class: 'sheet picker', 'aria-label': 'Add to your tiles' },
      h('header', {}, h('div', {}, h('h2', {}, 'Add to your tiles'), note),
        h('div', {}, h('button', { type: 'button', class: 'primary', id: 'done-tiles', onclick: () => sheet.close() }, 'Done'))),
      body);
    const paint = () => {
      const s = now();
      note.textContent = `${s.hand.length} of ${HAND}: ${s.hand.map(tileName).join(', ') || 'none yet'}`;
      body.replaceChildren(...COLOURS.map((name, c) => h('div', {}, h('h3', {}, `${name[0].toUpperCase()}${name.slice(1)}`),
        h('div', { class: 'faces' }, ...TYPES.map((label, t) => h('button', {
          type: 'button', class: name, 'data-add': `${t}-${c}`, disabled: !s.unseen[kindOf(t, c)],
          'aria-label': `${name} ${label}, ${s.unseen[kindOf(t, c)]} of ${PER_COLOUR[t]} unseen`,
          onclick: async () => {
            const hand = [...now().hand, { t, c }];
            await setRack(hand);
            if (hand.length >= HAND) sheet.close();
            else paint();
          },
        }, h('b', {}, label), h('small', {}, String(s.unseen[kindOf(t, c)]))))))));
    };
    sheet.addEventListener('close', () => sheet.remove());
    document.body.append(sheet);
    paint();
    sheet.showModal();
  }

  function redrawBoard() {
    const t = now();
    drawMarks(t);
    drawLook(t);
    drawGrid(t);
    drawList(t);
    drawSquare(t);
  }

  // ---- which squares take what (worked out off the screen's thread) ----
  async function findSquares(s) {
    const key = JSON.stringify([s.size, s.turns, session.setup ? [] : session.pending]);
    if (key === marksFor) return;
    marksFor = key;
    marks = null;
    drawMarks(s);
    drawGrid(s);
    drawList(s);
    try {
      const found = await ask('squares', { board: s.board, size: s.size, left: s.notDown, pending: session.setup ? [] : session.pending });
      if (!found || key !== marksFor) return;
      marks = found;
      redrawBoard();
    } catch (e) {
      lookBox.append(h('p', { class: 'warn', role: 'alert' }, `Could not work out the squares: ${e.message}`));
    }
  }

  // ---- your best turns, and their answer ----
  async function findBest(s) {
    const key = JSON.stringify([s.size, s.turns, s.hand, session.setup]);
    if (key === bestFor) return;
    bestFor = key;
    stopJobs();
    marksFor = ''; // the squares job may have been one of those stopped
    findSquares(s);
    session.shown = WEIGHED;
    session.weighed = null;
    bestBox.replaceChildren();
    drawMarks(s);
    drawGrid(s);
    drawList(s);
    if (!s.hand.length || session.setup) return;
    bestBox.append(h('h2', {}, 'Your best turns'), h('p', { class: 'muted status', role: 'status', 'data-done': 'false' }, 'Trying every turn…'));
    try {
      const found = await ask('plays', { board: s.board, size: s.size, hand: s.hand });
      if (!found || key !== bestFor) return;
      session.weighed = { key, plays: found, replies: [] };
      drawBest();
      redrawBoard();

      // The highest scorers, plus the best of each smaller size: keeping tiles
      // back and leaving less open are often the safer choice. The same tiles on
      // the same squares in another order are only checked once.
      const groups = new Set();
      const candidates = new Set(found.filter((p) => {
        const group = `${p.tiles.map((t) => t.at).sort((a, b) => a - b)}|${p.tiles.map((t) => `${typeOf(t.v)}.${t.c}`).sort()}`;
        return !groups.has(group) && groups.add(group);
      }).slice(0, WEIGHED));
      for (let n = 1; n <= HAND; n++) {
        const small = found.find((p) => p.tiles.length === n);
        if (small) candidates.add(small);
      }
      const spare = remaining(onBoard(s.board), s.hand);
      await Promise.all([...candidates].map(async (play) => {
        const after = s.board.slice();
        for (const t of play.tiles) after[t.at] = { v: t.v, c: t.c };
        const reply = await ask('replies', { board: after, size: s.size, left: spare });
        if (!reply || key !== bestFor) return;
        session.weighed.replies.push({ play, reply });
        drawBest();
      }));
      if (key === bestFor) drawBest(true);
    } catch (e) {
      bestBox.append(h('p', { class: 'warn', role: 'alert' }, `Could not work it out: ${e.message}`));
    }
  }

  function describe(play, size) {
    return play.tiles.slice().sort((a, b) => a.at - b.at)
      .map((t) => `${COLOURS[t.c]} ${NAMES[t.v]} on ${squareName(t.at, size)}`).join(', ');
  }

  function drawBest(done = false) {
    const s = now();
    const { plays: found, replies } = session.weighed;
    if (!found.length) {
      bestBox.replaceChildren(h('h2', {}, 'Your best turns'),
        h('p', { class: 'muted status', 'data-done': 'true' }, 'No legal turn with these tiles. You miss this turn, and may swap one to five tiles with the bag.'));
      return;
    }
    const weighed = replies.map((r) => ({ ...r, net: r.play.points - r.reply.mean })).sort((a, b) => b.net - a.net || b.play.points - a.play.points);
    const checked = new Set(replies.map((r) => r.play));
    const rest = found.filter((p) => !checked.has(p)).slice(0, session.shown - WEIGHED);
    const row = (play, extra, best) => h('li', { class: best ? 'best' : false },
      h('button', { type: 'button', class: 'option', 'data-play': found.indexOf(play), onclick: () => preview(play) },
        h('span', { class: 'who' }, h('span', {}, h('b', {}, play.tiles.map((t) => NAMES[t.v]).join(' ')), h('small', {}, describe(play, s.size)))),
        h('span', { class: 'value' }, h('b', {}, `+${play.points}`), h('small', {}, 'points'))),
      extra ? h('p', { class: 'muted' }, `You ${play.points}, they average ${num(extra.reply.mean)} back (${extra.reply.max} at most).`) : null);
    bestBox.replaceChildren(
      h('h2', {}, 'Your best turns'),
      h('p', { class: 'muted status', role: 'status', 'data-done': String(done) }, done
        ? `${many(found.length)} legal turns. The top ${replies.length} are ranked by your points less what they average back, counted over all ${many(replies[0]?.reply.hands ?? 0)} hands they could hold. Tap one to see it on the board.`
        : `${many(found.length)} legal turns. Checking what they could answer…`),
      h('ul', { class: 'options' },
        ...weighed.map((w, i) => row(w.play, w, done && i === 0)),
        ...rest.map((p) => row(p, null, false))));
    if (done && found.length > checked.size + rest.length) {
      bestBox.append(h('button', { type: 'button', class: 'wide', id: 'more-plays', onclick: () => {
        session.shown += 10;
        drawBest(true);
      } }, 'Show more turns by points'));
    }
  }

  function preview(play) {
    session.pending = play.tiles.map((t) => ({ at: t.at, v: t.v, c: t.c }));
    session.selected = null;
    refresh();
    turnBox.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
  }

  function rules() {
    return h('details', { class: 'panel' }, h('summary', {}, 'The rules used here'),
      h('p', {}, 'From the printed instruction sheet: five tiles each; a turn is one to five tiles in one row or column that join what is down (the first turn two to five); no line longer than five; every tile must help its line score; fifteens 2, pairs 2, three alike 6, four 12, five 20, runs one a tile, in any order; a 6 can be turned into a 9; 10 extra for the first turn, for using all five tiles, and for five of one colour.'),
      h('p', {}, 'Read into it, because the sheet does not say: every row and column a new tile touches must score, and each one scores; bonuses add up; the board size (13 × 13 is what one online version uses, so change it to match yours); and 104 tiles as two ordinary decks, one light and one dark.'),
      h('p', {}, '“Their best answer” assumes the other player holds a random draw from the tiles you have not seen and takes the most points they can. It does not guess that they might hold back.'));
  }

  const unsubscribe = onChange(store, () => refresh());
  openPath();

  return () => {
    unsubscribe?.();
    game?.stop();
    stopJobs();
    for (const d of document.querySelectorAll('dialog.picker')) d.remove();
  };
}
