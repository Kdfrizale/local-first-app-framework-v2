// The bench itself. It needs only a store (see app.js), so it also runs on a
// try-out page.

import { h, toast } from './lib/ui.js';
import { PAPERS, outlineOf, normalize, creaseCount } from './engine/pattern.js';
import { buildMesh } from './engine/mesh.js';
import { createSolver } from './engine/solver.js';
import { measure, strains, crossings, stiffness } from './engine/measure.js';
import { flatVerdict, why, apply } from './engine/analyze.js';
import { CHALLENGES } from './engine/challenges.js';
import { LIBRARY } from './engine/library.js';
import { render, fitCanvas, orbit, CAMERA } from './ui/view3d.js';
import { paintPattern, paintFlat, viewport } from './ui/draw.js';
import { createEditor, PROMPTS, reached } from './ui/editor.js';
import { patternSVG } from './ui/export.js';
import { proofPage } from './ui/proof.js';
import { icon, swatch, thumbnail, goalPicture } from './ui/icons.js';
import { guessPage } from './ui/guess.js';
import { lessonPage } from './ui/lesson.js';

const MIN_SPAN = 0.5;
export const COLOURS = { vermilion: '#d4533c', indigo: '#4a5ab8', jade: '#2f8f7a', saffron: '#e3a02c', plum: '#8a4a8f' };
const TOOLS = [['line', 'Line'], ['build', 'Construct'], ['flip', 'Flip'], ['angle', 'Angle'], ['erase', 'Erase'], ['why', 'Why?']];
/** From this width the paper and the 3D view sit side by side (styles.css). */
const WIDE = '(min-width: 640px)';
const SAY = {
  blank: 'Drag across the paper to draw a crease',
  line: 'Drag, or tap two points',
  flip: 'Tap a crease to flip it',
  angle: 'Tap a crease to set its angle',
  erase: 'Tap or swipe over creases',
  why: 'Tap a dot to see its rules',
};
const PAPER_NAMES = { square: 'Square', strip: 'Strip', letter: 'A4', hexagon: 'Hexagon' };

/** A short tap you can feel, where the phone can. */
const buzz = (pattern) => globalThis.navigator?.vibrate?.(pattern);

export function mountApp({ root, store, keepStorage = () => {}, save: saveFile }) {
  const listen = new AbortController();
  const { signal } = listen;
  const $ = (sel) => root.querySelector(sel);
  const wide = () => !!globalThis.matchMedia?.(WIDE).matches;

  // ---- state ---------------------------------------------------------------
  const ui = { tool: 'line', kind: 'V', grid: 8, mirror: 'none', whole: false, build: 'p2p', view: 'draw' };
  let challenge = null;
  let paper = 'square';
  let creases = [];
  let colour = 'vermilion';
  const past = [];
  const future = [];
  let selected = [];
  let explaining = null;
  let mesh, solver, verdict;
  let target = 0.6;
  let playing = 0;
  let until = null; // fold once up to here, instead of going back and forth
  let strained = ''; // what to say over the model when the fold cannot be done
  let stress = false;
  let loading = false;
  let load = null;
  let sagged = 0;
  let centre = [0, 0, 0];
  let hints = 0;
  let checks = null;
  let checking = false;
  let misses = 0; // tries at this puzzle that did not solve it
  let tries = []; // what earlier folds of this bridge or beam managed
  let touched = false; // whether the paper has been touched since it was opened
  const camera = { ...CAMERA };

  // ---- the page ------------------------------------------------------------
  /** replaceChildren that skips the parts left out. */
  const fill = (node, ...kids) => node.replaceChildren(...kids.filter((k) => k !== false && k !== null && k !== undefined && k !== ''));
  const button = (label, onclick, attrs = {}) => h('button', { type: 'button', onclick, ...attrs }, label);
  /** A button with a picture and, unless it is left out, a word. */
  const action = (glyph, label, onclick, attrs = {}) => h('button', { type: 'button', onclick, ...attrs }, icon(glyph), label ? h('span', {}, label) : null);
  const choice = (name, value, options, onpick) => h('div', { class: 'seg', role: 'group', 'aria-label': name },
    ...options.map(([v, label, mark]) => h('button', { type: 'button', onclick: () => onpick(v), 'data-v': v, 'aria-pressed': String(v === value) }, mark, label)));
  const closeMenus = () => {
    for (const pop of root.querySelectorAll('.pop')) pop.hidden = true;
  };
  /** A chip that opens its few choices above it. options: [value, label, short]. */
  const menu = (name, glyph, value, options, onpick) => {
    const current = options.find(([v]) => v === value) ?? options[0];
    const pop = h('div', { class: 'pop', role: 'group', 'aria-label': name, hidden: true },
      ...options.map(([v, label]) => button(label, () => { pop.hidden = true; onpick(v); }, { 'data-v': v, 'aria-pressed': String(v === value) })));
    const trigger = action(glyph, current[2] ?? current[1], () => {
      const open = pop.hidden;
      closeMenus();
      pop.hidden = !open;
    }, { class: 'chip', 'aria-label': `${name}: ${current[1]}`, 'aria-haspopup': 'true' });
    return h('div', { class: 'menu', 'data-menu': name }, trigger, pop);
  };

  const patternCanvas = h('canvas', { id: 'pattern', 'aria-label': 'Crease pattern. Drag to draw a crease.' });
  const foldCanvas = h('canvas', { id: 'fold', 'aria-label': 'The paper in 3D. Drag to turn it.' });
  const miniCanvas = h('canvas', { id: 'mini' });
  const slider = h('input', { id: 'amount', class: 'slider', type: 'range', min: 0, max: 100, step: 1, value: target * 100, 'aria-label': 'How folded' });
  const setSlider = (value) => {
    slider.value = value;
    slider.style?.setProperty('--p', `${value}%`);
  };
  const percent = h('output', { id: 'percent' });
  const play = button('', () => {
    until = null;
    playing = playing ? 0 : target >= 0.99 ? -1 : 1;
    paintChrome();
    wake();
  }, { id: 'play', class: 'btn-round', 'aria-label': 'Fold and unfold' });
  const solved = h('b', { class: 'badge', id: 'solved' });
  const shelf = (glyph, label, id, onclick, extra = null) => h('button', { type: 'button', id, onclick }, icon(glyph), h('span', {}, label), extra);

  const bench = h('div', { class: 'bench', 'data-view': 'draw' },
    h('div', { class: 'work' },
      h('div', { class: 'view-row' },
        h('div', { class: 'seg tabs', role: 'group', 'aria-label': 'View' },
          ...[['draw', 'Draw'], ['fold', '3D'], ['flat', 'Flat fold']].map(([v, label]) => button(label, () => show(v), { 'data-view': v }))),
        h('div', { class: 'history' },
          action('undo', '', () => step(past, future), { id: 'undo', class: 'icon-btn', 'aria-label': 'Undo' }),
          action('redo', '', () => step(future, past), { id: 'redo', class: 'icon-btn', 'aria-label': 'Redo' }))),
      h('nav', { class: 'shelf', 'aria-label': 'Sections' },
        shelf('puzzles', 'Puzzles', 'open-puzzles', () => openSheet(puzzles), solved),
        shelf('library', 'Library', 'open-library', () => openSheet(library)),
        shelf('proof', 'Proof', 'open-proof', () => proofs.show()),
        shelf('help', 'Help', 'open-help', () => intro.showModal())),
      h('section', { id: 'puzzle', class: 'card puzzle', hidden: true }),
      h('div', { class: 'stages' },
        h('div', { class: 'stage sheet-stage' },
          patternCanvas,
          h('p', { id: 'say', class: 'say', role: 'status' }),
          h('div', { id: 'verdict-box', class: 'verdict-box' }),
          h('button', { type: 'button', id: 'nextup', class: 'nextup', onclick: () => open(nextPuzzle()) }),
          h('div', { id: 'wiggle', class: 'wiggle', 'aria-hidden': 'true', hidden: true }, h('i', {})),
          h('button', { type: 'button', class: 'inset', 'aria-label': 'Open the 3D view', onclick: () => show('fold') }, miniCanvas)),
        h('div', { class: 'stage fold-stage' },
          foldCanvas,
          h('div', { class: 'chips' },
            action('strain', 'Strain', () => { stress = !stress; wake(); paintChrome(); }, { id: 'stress', class: 'chip' }),
            action('load', 'Load test', () => toggleLoad(), { id: 'load', class: 'chip' }),
            action('target', '', () => { Object.assign(camera, CAMERA); wake(); }, { class: 'chip', 'aria-label': 'Recentre the view' })),
          h('div', { class: 'foot' },
            h('p', { id: 'readout', class: 'readout', role: 'status' }),
            h('p', { id: 'sizes', class: 'sizes' })))),
      h('button', { type: 'button', id: 'back-guess', class: 'tonal back-guess', hidden: true, onclick: () => { $('#back-guess').hidden = true; guesses.show(); } }, 'Back to guessing'),
      h('div', { class: 'fold-bar' }, play, slider, percent),
      h('div', { class: 'tools', role: 'group', 'aria-label': 'Tools' }, ...TOOLS.map(([v, label]) => h('button', { type: 'button', 'data-tool': v, onclick: () => setTool(v) },
        h('i', {}, icon(v)), h('span', {}, label)))),
      h('div', { id: 'options', class: 'options' })),
    h('section', { id: 'facts', class: 'card paper-card' }),
    h('details', { class: 'about' },
      h('summary', {}, 'How real is this?'),
      h('ul', {}, ...[
        'The flat rules (Kawasaki, Maekawa, Big-Little-Big) and the “Flat fold” picture are exact geometry. Which layer lies on top is not worked out, so a pattern can pass and still be impossible to stack on real paper.',
        'The 3D fold treats the paper as stiff bars with hinges, a standard model for simulating origami. Paper cannot pass through itself: layers push each other apart, and no step may carry one past another.',
        'Creases stop about 4° short of dead flat so that layers stay visible. “Proof” checks the fold against known patterns.',
        'The load test assumes small sags and a thin card on a 20 cm sheet. Its ends are held in shape, and stacked layers touch without friction. Trust the ranking of designs more than the exact number.',
      ].map((t) => h('li', {}, t)))),
  );
  const sheet = (id, title) => h('dialog', { id, class: 'sheet', 'aria-label': title });
  const header = (title, dialog) => h('header', {}, h('h2', {}, title), action('close', '', () => dialog.close(), { class: 'icon-btn', 'aria-label': 'Close' }));
  const puzzles = sheet('puzzles', 'Puzzles');
  const library = sheet('library', 'Library');
  const proof = sheet('proof', 'Is it accurate?');
  const intro = sheet('intro', 'How to use the bench');
  const key = (kind, text) => h('li', {}, swatch(kind), h('span', {}, text));
  const how = (glyph, text) => h('li', {}, h('i', {}, icon(glyph)), h('span', {}, text));
  intro.append(
    header('Fold paper on screen', intro),
    h('ol', { class: 'how' },
      how('line', 'Drag across the paper to draw a crease.'),
      how('play', 'Press play, or move the slider, to fold it. Drag the 3D paper to turn it.'),
      how('puzzles', 'Open Puzzles for goals and the guessing game, or Library for classic folds.')),
    h('ul', { class: 'key' },
      key('V', 'Valley: folds up, toward you'),
      key('M', 'Mountain: folds down, away from you'),
      key('dots', 'A green dot can fold flat. A red one cannot: use “Why?”')),
    h('div', { class: 'row' },
      button('Start folding', () => intro.close(), { class: 'primary', id: 'start' }),
      button('Try the first puzzle', () => { intro.close(); open(CHALLENGES[0]); }, { class: 'tonal', id: 'first-puzzle' })));
  root.replaceChildren(bench, puzzles, library, proof, intro);
  const proofs = proofPage({ dialog: proof, watch, signal });
  const guess = sheet('guess', 'Guess first');
  root.append(guess);
  const lesson = sheet('lesson', 'Puzzle');
  root.append(lesson);
  const lessons = lessonPage({
    dialog: lesson,
    buzz,
    signal,
    colour: () => COLOURS[colour],
    solve: (level) => {
      if (!progress(level.id)?.solved) put('progress', level.id, { solved: true });
      paintSolved();
      paintNext();
      confetti(lesson);
    },
    onward: (level) => {
      const next = CHALLENGES[CHALLENGES.indexOf(level) + 1];
      if (next) open(next);
    },
  });
  const guesses = guessPage({
    dialog: guess,
    buzz,
    watch: (round) => {
      openDesign({ creases: round.creases, paper: 'square' }, 1);
      $('#back-guess').hidden = false;
    },
    best: () => progress('guess')?.best ?? 0,
    record: (streak) => {
      if (streak > (progress('guess')?.best ?? 0)) put('progress', 'guess', { best: streak });
    },
  });

  /** Put a checked pattern on the bench and fold it all the way from flat. */
  function watch(item) {
    openDesign({ name: item.name, creases: item.make(), paper: 'square' }, 1);
  }

  // ---- saving ----------------------------------------------------------------
  const docId = () => (challenge ? `p-${challenge.id}` : 'bench');
  const recordOf = (collection, id) => store.get?.(collection, id) ?? store.all(collection).find((r) => r.id === id);
  let saveTimer;
  let pending = null;
  function writeOut() {
    clearTimeout(saveTimer);
    if (!pending) return;
    const [collection, id, values] = pending;
    pending = null;
    put(collection, id, values);
  }
  function put(collection, id, values) {
    if (store.has?.(collection, id)) return store.update(collection, id, values);
    return store.insert(collection, { id, ...values });
  }
  function keep() {
    writeOut();
    pending = ['designs', docId(), { paper, creases, colour }];
    saveTimer = setTimeout(writeOut, 300);
  }

  // ---- the pattern changes ----------------------------------------------------
  function rebuild() {
    const outline = outlineOf(paper);
    mesh = buildMesh(creases, outline);
    solver = createSolver(mesh);
    verdict = flatVerdict(creases, outline, mesh);
    load = null;
    selected = [];
    if (explaining) explaining = verdict.points.find((v) => Math.hypot(v.p[0] - explaining.p[0], v.p[1] - explaining.p[1]) < 1e-5) ?? null;
  }

  function commit(next, { paperTo = paper } = {}) {
    past.push({ paper, creases });
    if (past.length > 100) past.shift();
    future.length = 0;
    paper = paperTo;
    creases = next;
    keepStorage();
    changed();
  }

  function step(from, to) {
    const entry = from.pop();
    if (!entry) return;
    to.push({ paper, creases });
    ({ paper, creases } = entry);
    changed();
  }

  function changed() {
    bench.classList.toggle('revealed', false);
    $('#back-guess').hidden = true;
    // Without the view tabs a puzzle always comes back to the paper.
    if (challenge && !has('tabs')) ui.view = 'draw';
    editor?.reset();
    rebuild();
    keep();
    checks = null;
    if (challenge && !challenge.fold) {
      runCheck();
      if (creaseCount(creases, outlineOf(paper)) && !checks?.every((c) => c.ok)) misses++;
      paintPuzzle();
    } else paintPuzzle();
    paintChrome();
    wake();
  }

  /** Leave a puzzle the way the phone's back button would. */
  function leavePuzzle() {
    if (globalThis.history?.state?.inApp) return history.back();
    open(null);
  }

  function open(next) {
    // Predicting and rule-finding levels have a board of their own.
    if (next?.kind) return lessons.show(next);
    if (next && !challenge) {
      try {
        history.pushState({ inApp: true }, '');
      } catch { /* a sandboxed try-out page has no history */ }
    }
    writeOut();
    challenge = next;
    past.length = 0;
    future.length = 0;
    explaining = null;
    hints = 0;
    checks = null;
    checking = false;
    misses = 0;
    tries = [];
    touched = false;
    strained = '';
    loading = false;
    const saved = recordOf('designs', docId());
    paper = saved?.paper ?? 'square';
    if (challenge) paper = 'square';
    // The first visit shows a classic half folded, so there is something to play with.
    creases = saved?.creases ?? (challenge ? challenge.preset ?? [] : normalize(LIBRARY.find((l) => l.id === 'waterbomb').make(), outlineOf('square')));
    colour = saved?.colour ?? colour;
    if (challenge) creases = normalize(creases, outlineOf(paper));
    ui.grid = challenge?.grid ?? (challenge?.id === 'tray' ? 10 : 8);
    ui.mirror = 'none';
    if (challenge) {
      ui.tool = 'line';
      ui.view = 'draw';
      target = challenge.fold || challenge.full ? 1 : 0.6;
    }
    setSlider(target * 100);
    editor?.reset();
    rebuild();
    centre = [0, 0, 0];
    if (challenge && !challenge.fold && saved) runCheck();
    else paintPuzzle();
    paintChrome();
    wake();
    scrollTo?.(0, 0);
  }

  // ---- puzzles -----------------------------------------------------------------
  const progress = (id) => recordOf('progress', id);
  const medal = (c, score) => (c.medals && score ? '★'.repeat(c.medals.filter((m) => score >= m).length) : '');

  function context() {
    const outline = outlineOf(paper);
    const solved = new Map();
    return {
      creases,
      outline,
      mesh: () => mesh,
      verdict: () => verdict,
      solve(f) {
        if (!solved.has(f)) {
          const s = createSolver(mesh);
          s.settle(f);
          solved.set(f, { solver: s });
        }
        return solved.get(f);
      },
    };
  }

  function runCheck() {
    if (!challenge) return;
    checks = challenge.check(context());
    checking = false;
    if (challenge.load && creaseCount(creases)) {
      const folds = creases.filter((c) => c.t !== 'G');
      const degs = [...new Set(folds.map((c) => c.deg))];
      const made = `${folds.length} crease${folds.length === 1 ? '' : 's'}, ${degs.length === 1 ? `${degs[0]}°` : 'mixed'}: ${checks.score ? `${checks.score.toFixed(checks.score < 10 ? 1 : 0)}×` : 'short'}`;
      if (tries.at(-1) !== made) tries = [...tries, made].slice(-4);
    }
    if (checks.every((c) => c.ok)) {
      const old = progress(challenge.id);
      const pieces = creaseCount(creases, outlineOf(paper));
      const values = { solved: true, pieces: Math.min(pieces, old?.pieces ?? Infinity), score: Math.max(checks.score ?? 0, old?.score ?? 0) };
      if (!old || old.pieces !== values.pieces || old.score !== values.score) put('progress', challenge.id, values);
    }
    paintPuzzle();
  }

  let shownSolved = null;
  function paintPuzzle() {
    const box = $('#puzzle');
    box.hidden = !challenge;
    paintSolved();
    if (!challenge) return;
    const done = !!checks?.every((c) => c.ok);
    const used = creaseCount(creases, outlineOf(paper));
    box.classList.toggle('solved', done);
    const fresh = done && shownSolved !== challenge.id;
    box.classList.toggle('celebrate', fresh);
    if (fresh) {
      buzz([12, 50, 24]);
      confetti();
      if (!challenge.fold) revealFold();
    }
    shownSolved = done ? challenge.id : null;
    const best = progress(challenge.id);
    const tip = checks?.find((c) => !c.ok && c.tip)?.tip;
    const next = CHALLENGES[CHALLENGES.indexOf(challenge) + 1];
    fill(box,
      h('div', { class: 'head' },
        action('back', '', () => openSheet(puzzles), { class: 'icon-btn', id: 'leave', 'aria-label': 'All puzzles', hidden: !progress(CHALLENGES[0].id)?.solved }),
        h('h2', {}, challenge.title),
        h('span', { class: 'count' }, `${CHALLENGES.indexOf(challenge) + 1} of ${CHALLENGES.length}`)),
      h('div', { class: 'brief' }, h('p', { class: 'goal' }, challenge.goal), challenge.picture && goalPicture(challenge.picture)),
      !done && !past.length && challenge.add && h('p', { class: 'newbit' }, h('strong', {}, 'New: '), challenge.add),
      // A shape puzzle only needs to say what is still wrong; a folded one has several measures.
      checks && !done && used > 0 && challenge.fold && h('ul', { class: 'checks' }, ...checks.map((c) => h('li', { class: c.ok ? 'yes' : 'no' },
        h('span', {}, c.label), c.now && h('b', {}, c.now)))),
      !done && !explaining && used > 0 && tip && h('p', { class: 'tip', role: 'status' }, tip),
      !done && used > 0 && /\bAngle\b/.test(tip ?? '') && ui.tool !== 'angle' && challenge.tools.includes('angle') && button('Set the angle', () => { setTool('angle'); paintPuzzle(); }, { class: 'tonal', id: 'to-angle' }),
      tries.length > 1 && h('ul', { class: 'tally', 'aria-label': 'Earlier tries' }, ...tries.map((t) => h('li', {}, t))),
      !done && misses >= (challenge.fold ? 2 : 3) && hints === 0 && h('p', { class: 'muted' }, 'Stuck? A hint is one tap away.'),
      done && h('p', { class: 'lesson' },
        h('strong', {}, `Solved. ${medal(challenge, checks.score)} `),
        challenge.medals ? `Stars at ${challenge.medals.map((m) => `${m}×`).join(', ')}. ` : used > challenge.par ? `${used} creases; it can be done with ${challenge.par}. ` : '',
        challenge.lesson),
      done && challenge.real && h('p', { class: 'real' }, h('strong', {}, 'Try it with real paper: '), challenge.real),
      !done && best?.solved && h('p', { class: 'muted' }, `You have solved this one${challenge.medals ? ` (${Math.round(best.score)}×)` : ''}.`),
      hints > 0 && h('ol', { class: 'hints' }, ...challenge.hints.slice(0, hints).map((t) => h('li', {}, t))),
      h('div', { class: 'row' },
        challenge.fold && button(checking ? 'Folding…' : 'Fold and check', () => {
          if (checking) return;
          checking = true;
          until = null;
          playing = 0;
          target = 1;
          setSlider(100);
          paintPuzzle();
          wake();
          setTimeout(() => {
            if (signal.aborted) return;
            runCheck();
            if (challenge?.load && !loading) toggleLoad();
          }, 40);
        }, { class: past.length ? 'primary' : 'tonal', id: 'check', disabled: checking }),
        done && next && button('Next puzzle', () => open(next), { class: 'primary', id: 'next' }),
        done && action('share', 'Share', () => share(used), { class: 'tonal', id: 'share' }),
        !done && hints < challenge.hints.length && button(hints ? 'Another hint' : 'Hint', () => { hints++; paintPuzzle(); }, { class: misses >= 2 && !hints ? 'tonal nudge' : 'tonal', id: 'hint' }),
        button('Start over', () => commit(normalize(challenge.preset ?? [], outlineOf(paper))), { class: 'quiet', id: 'restart' })));
  }

  /** A solved flat puzzle shows itself off: the sheet folds shut, full size. */
  function revealFold() {
    if (!wide()) ui.view = 'fold';
    // The fold shows itself; no new controls arrive with it.
    bench.classList.toggle('revealed', true);
    solver.reset();
    target = 0;
    setSlider(0);
    until = 1;
    playing = 1;
    paintChrome();
    wake();
  }

  /** Scraps of paper in the air: only for a puzzle solved. */
  function confetti(where = bench) {
    const rain = h('div', { class: 'confetti', 'aria-hidden': 'true' }, ...Array.from({ length: 18 }, () => h('i', {})));
    where.append(rain);
    setTimeout(() => rain.remove?.(), 1800);
  }

  /** Hand a solved puzzle to someone else to try. */
  function share(used) {
    const text = `I solved “${challenge.title}” on Folding Bench with ${used} crease${used === 1 ? '' : 's'}. The goal: ${challenge.goal} Can you do it?`;
    const copy = () => globalThis.navigator?.clipboard?.writeText(text).then(() => toast('Copied. Paste it to a friend.'), () => toast(text)) ?? toast(text);
    if (!globalThis.navigator?.share) return copy();
    globalThis.navigator.share({ text }).catch((e) => e?.name !== 'AbortError' && copy());
  }

  /** The first puzzle not yet solved. */
  const nextPuzzle = () => CHALLENGES.find((c) => !progress(c.id)?.solved) ?? CHALLENGES[0];

  /** How many puzzles are done, on the Puzzles button. */
  function paintSolved() {
    const n = CHALLENGES.filter((c) => progress(c.id)?.solved).length;
    solved.textContent = n ? `${n}/${CHALLENGES.length}` : '';
  }

  function fillPuzzles() {
    const n = CHALLENGES.filter((c) => progress(c.id)?.solved).length;
    const bar = h('div', { class: 'meter', role: 'img', 'aria-label': `${n} of ${CHALLENGES.length} solved` }, h('i', {}));
    bar.style?.setProperty('--p', `${(n / CHALLENGES.length) * 100}%`);
    fill(puzzles,
      header('Puzzles', puzzles),
      h('button', { type: 'button', class: 'entry play-guess', id: 'open-guess', onclick: () => { puzzles.close(); guesses.show(); } },
        h('span', { class: 'tick' }, icon('guess')),
        h('span', { class: 'what' }, h('b', {}, 'Guess first'), h('small', {}, 'Which shape will it fold into?')),
        h('span', { class: 'stars' }, progress('guess')?.best ? `Best ${progress('guess').best}` : '')),
      challenge && h('button', { type: 'button', class: 'entry', id: 'free-bench', onclick: () => { puzzles.close(); leavePuzzle(); } },
        h('span', { class: 'tick' }, icon('line')),
        h('span', { class: 'what' }, h('b', {}, 'Free bench'), h('small', {}, 'No goal: draw anything and fold it.'))),
      h('p', { class: 'muted' }, `${n} of ${CHALLENGES.length} solved`),
      bar,
      ...['Learn', 'Shape', 'Engineer'].map((group) => h('div', { class: 'group' },
        h('h3', {}, group),
        ...CHALLENGES.filter((c) => c.group === group).map((c) => {
          const p = progress(c.id);
          return h('button', { type: 'button', class: 'entry', 'data-puzzle': c.id, onclick: () => { puzzles.close(); open(c); } },
            h('span', { class: p?.solved ? 'tick done' : 'tick' }, p?.solved ? '✓' : String(CHALLENGES.indexOf(c) + 1)),
            h('span', { class: 'what' }, h('b', {}, c.title), h('small', {}, c.goal)),
            h('span', { class: 'stars' }, medal(c, p?.score)));
        }))));
  }

  // ---- library -----------------------------------------------------------------
  /** Put a pattern on the bench and fold it once from flat, up to `goal`. */
  function openDesign(design, goal = 0.85) {
    library.close();
    if (challenge) open(null);
    const had = creaseCount(creases) > 0;
    if (design.colour) colour = design.colour;
    commit(normalize(design.creases, outlineOf(design.paper ?? 'square')), { paperTo: design.paper ?? 'square' });
    if (had) toast(design.name ? `Opened “${design.name}”` : 'Pattern opened', 'Undo', () => step(past, future));
    if (!wide()) ui.view = 'fold';
    solver.reset();
    target = 0;
    setSlider(0);
    until = goal;
    playing = 1;
    paintChrome();
    wake();
  }

  /** A card showing a pattern's creases, to open it with. */
  const tile = (creases, outline, name, note, onclick, attrs = {}) => h('button', { type: 'button', class: 'tile', onclick, ...attrs },
    thumbnail(creases, outline), h('b', {}, name), note ? h('small', {}, note) : null);
  /** The classics are worked out once: they never change. */
  let classics;

  function fillLibrary() {
    const mine = store.all('designs').filter((d) => d.name);
    const name = h('input', { id: 'name', placeholder: 'Name this pattern', maxlength: 40, 'aria-label': 'Name this pattern', autocomplete: 'off' });
    classics ??= LIBRARY.map((item) => [item, normalize(item.make(), outlineOf('square'))]);
    fill(library,
      header('Library', library),
      h('form', {
        class: 'inline',
        onsubmit: (e) => {
          e.preventDefault();
          const title = name.value.trim();
          if (!title || !creases.length) return toast(creases.length ? 'Give it a name first' : 'Draw something first');
          store.insert('designs', { id: `d-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`, name: title, paper, creases, colour });
          toast(`Saved “${title}”`);
          fillLibrary();
        },
      }, name, h('button', { type: 'submit', class: 'primary' }, 'Save')),
      mine.length > 0 && h('h3', {}, 'Yours'),
      mine.length > 0 && h('div', { class: 'tiles' }, ...mine.map((d) => h('div', { class: 'saved' },
        tile(d.creases, outlineOf(d.paper), d.name, null, () => openDesign(d), { 'data-saved': d.id }),
        action('trash', '', () => {
          store.remove('designs', d.id);
          toast(`Deleted “${d.name}”`, 'Undo', () => { store.restore('designs', d.id); fillLibrary(); });
          fillLibrary();
        }, { class: 'icon-btn danger', 'aria-label': `Delete ${d.name}` })))),
      h('h3', {}, 'Classics'),
      h('div', { class: 'tiles' }, ...classics.filter(([item]) => item.id !== 'bird').map(([item, made]) => {
        // The tray is the answer to a puzzle, so it waits until that is solved.
        const locked = item.id === 'tray' && !progress('tray')?.solved;
        return tile(locked ? [] : made, outlineOf('square'), item.name, locked ? 'Solve “A tray with no cuts” to see it.' : item.note,
          // The twist only settles with flat faces once it is folded right up.
          () => (locked ? toast('Solve the tray puzzle first') : openDesign({ name: item.name, creases: item.make(), paper: 'square' }, item.id === 'twist' ? 1 : 0.85)), { 'data-item': item.id });
      })));
  }

  function openSheet(node) {
    if (node === puzzles) fillPuzzles();
    else fillLibrary();
    node.showModal();
  }

  // ---- tools -------------------------------------------------------------------
  function setTool(tool) {
    ui.tool = tool;
    selected = [];
    explaining = null;
    editor.reset();
    if (ui.view !== 'draw') show('draw');
    paintChrome();
    paintSheet();
  }

  function show(view) {
    bench.classList.toggle('revealed', false);
    ui.view = view;
    paintChrome();
    wake();
  }

  /** Give the chosen creases a new angle or turn, keeping them selected. */
  function change(chosen, values) {
    const marks = selected.map((c) => [c.a, c.b]);
    commit(normalize(creases.map((c) => (chosen.has(c) && !c.lock ? { ...c, ...values, path: undefined } : c)), outlineOf(paper)));
    // Keep hold of the same creases, so they can go on being adjusted.
    selected = creases.filter((c) => c.t !== 'G' && marks.some(([a, b]) => reached([c], [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], { mirror: 'none', whole: false, radius: 1e-5 }).length));
  }

  function setTurn(turn) {
    change(new Set(selected), { turn });
    paintChrome();
    paintSheet();
  }

  function setAngle(deg, all) {
    const chosen = new Set(all ? creases.filter((c) => c.t !== 'G') : selected);
    change(chosen, { deg });
    paintChrome();
    paintSheet();
  }

  function paintOptions() {
    const box = $('#options');
    const mirrors = [['none', 'No mirror', 'Off'], ['lr', 'Left and right', '↔'], ['tb', 'Top and bottom', '↕'], ['quad', 'Four ways', '4'], ['eight', 'Eight ways', '8'], ['turn', 'Repeat on turning', '↻']];
    const kinds = choice('Crease kind', ui.kind, [['V', 'Valley'], ['M', 'Mountain'], ['G', 'Guide']].map(([v, label]) => [v, label, swatch(v)]), (v) => { ui.kind = v; paintOptions(); });
    const mirror = menu('Mirror', 'mirror', ui.mirror, mirrors, (v) => { ui.mirror = v; paintOptions(); });
    const few = restricted();
    const grid = challenge?.grid === 0 || few ? null
      : menu('Grid', 'grid', ui.grid, [[0, 'No grid', 'Off'], ...[2, 4, 6, 8, 10, 12, 16, 32].map((n) => [n, `${n} × ${n}`, String(n)])], (v) => { ui.grid = v; paintOptions(); paintSheet(); });
    const whole = action('whole', 'Whole line', () => { ui.whole = !ui.whole; paintOptions(); }, { class: 'chip', id: 'whole', 'aria-pressed': String(ui.whole) });
    const rows = {
      line: [has('mv') ? kinds : null, has('grid') ? grid : null, few ? null : mirror],
      build: [menu('Construction', 'build', ui.build, [['p2p', 'Point to point', 'Point to point'], ['l2l', 'Line to line'], ['perp', 'Square to line'], ['thru', 'Through two points']], (v) => {
        ui.build = v;
        editor.reset();
        paintOptions();
        say(PROMPTS[v][0]);
        paintSheet();
      }), has('mv') ? kinds : null, few ? null : mirror],
      flip: [whole, few ? null : mirror],
      erase: [whole, few ? null : mirror, action('clear', 'Clear all', () => {
        if (!creaseCount(creases)) return;
        commit(normalize(creases.filter((c) => c.lock), outlineOf(paper)));
        toast('Sheet cleared', 'Undo', () => step(past, future));
      }, { class: 'chip danger', id: 'clear' })],
      why: [],
      angle: [],
    }[ui.tool];
    if (ui.tool === 'angle') {
      const value = selected[0]?.deg ?? 90;
      if (has('grid')) rows.push(whole, few ? null : mirror);
      if (selected.length) {
        const out = h('output', {}, `${value}°`);
        const range = h('input', { id: 'deg', class: 'slider', type: 'range', min: 0, max: 180, step: 5, value, 'aria-label': 'Fold angle', oninput: (e) => { out.textContent = `${e.target.value}°`; e.target.style?.setProperty('--p', `${e.target.value / 1.8}%`); }, onchange: (e) => setAngle(Number(e.target.value)) });
        range.style?.setProperty('--p', `${value / 1.8}%`);
        rows.push(h('div', { class: 'angle' }, range, out),
          h('div', { class: 'row' }, ...[45, 90, 135, 180].map((d) => button(`${d}°`, () => setAngle(d), { class: 'chip', 'data-deg': d, 'aria-pressed': String(d === value) })),
            creases.filter((c) => c.t !== 'G').length > 1 && button(`All to ${value}°`, () => setAngle(value, true), { class: 'chip' })),
          has('grid') && h('div', { class: 'row turns' }, h('span', { class: 'muted' }, 'Folds in turn'),
            choice('Turn', selected[0].turn ?? 1, [[1, '1st'], [2, '2nd'], [3, '3rd']], setTurn)));
      }
    }
    fill(box, ...rows.filter(Boolean));
  }

  const say = (text) => { $('#say').textContent = text; };

  const restricted = () => challenge?.tools ?? null;
  /** The free bench has every control; a puzzle only what it is there to teach. */
  const has = (feature) => !challenge || !!challenge.has?.includes(feature);

  /** On the free bench, the next goal is one tap away, on the paper. */
  function paintNext() {
    const node = $('#nextup');
    node.hidden = !!challenge || !!explaining || ui.view !== 'draw';
    if (node.hidden) return;
    const c = nextPuzzle();
    node.replaceChildren(h('span', {}, `Next: ${c.title}`), icon('next'));
    node.setAttribute('aria-label', `Puzzle: ${c.title}`);
  }

  /** A finger drawing across the first puzzle, until the paper is touched. */
  const paintWiggle = () => {
    const node = $('#wiggle');
    node.hidden = !(challenge?.id === 'half' && !touched && !creaseCount(creases) && ui.view === 'draw');
    const { clientWidth: width, clientHeight: height } = patternCanvas;
    if (node.hidden || !width || !height) return;
    const port = viewport(width, height, outlineOf(paper), reserve(), foot());
    const [left, top] = port.toScreen([0, 0.3]);
    node.style?.setProperty('left', `${left}px`);
    node.style?.setProperty('top', `${top}px`);
    node.style?.setProperty('width', `${port.toScreen([1, 0.3])[0] - left}px`);
  };

  function paintChrome() {
    bench.setAttribute('data-view', ui.view);
    // Side by side there is no 3D tab: the model is always there.
    const tab = wide() && ui.view === 'fold' ? 'draw' : ui.view;
    for (const b of bench.querySelectorAll('.tabs button')) b.setAttribute('aria-pressed', String(b.getAttribute('data-view') === tab));
    const few = restricted();
    if (few && !few.includes(ui.tool)) ui.tool = few[0];
    for (const b of bench.querySelectorAll('[data-tool]')) {
      b.setAttribute('aria-pressed', String(b.getAttribute('data-tool') === ui.tool));
      b.hidden = !!few && !few.includes(b.getAttribute('data-tool'));
    }
    for (const [cls, on] of [['in-puzzle', !!challenge], ['no-undo', !has('undo')], ['no-tabs', !has('tabs')], ['no-play', !has('play')], ['no-load', !has('load')], ['no-tools', few?.length === 1]]) bench.classList.toggle(cls, on);
    bench.setAttribute('data-tool', ui.tool);
    // A newcomer starts with the paper and two buttons.
    const newcomer = !progress(CHALLENGES[0].id)?.solved;
    $('#open-library').hidden = newcomer;
    $('#open-proof').hidden = newcomer;
    $('#undo').disabled = !past.length;
    $('#redo').disabled = !future.length;
    $('#stress').setAttribute('aria-pressed', String(stress));
    $('#load').setAttribute('aria-pressed', String(loading));
    play.replaceChildren(icon(playing ? 'pause' : 'play', 'solid'));
    percent.textContent = `${Math.round(target * 100)}%`;
    paintOptions();
    paintFacts();
    paintSay();
    paintSolved();
    paintNext();
    paintWiggle();
    paintSheet();
  }

  /** Whether the sheet folds flat, said on the paper itself. */
  function paintVerdict() {
    const box = $('#verdict-box');
    const flatFolds = creases.every((c) => c.t === 'G' || c.deg === 180) && !challenge?.fold;
    if (!creaseCount(creases) || !flatFolds || ui.view !== 'draw') return fill(box);
    const n = verdict.bad.length;
    if (verdict.flat) return fill(box, h('p', { class: 'verdict good', id: 'verdict' }, icon('check'), h('span', {}, 'Folds flat')));
    if (!n) return fill(box, h('p', { class: 'verdict bad', id: 'verdict' }, icon('cross'), h('span', {}, 'The layers would tear')));
    fill(box, h('button', { type: 'button', class: 'verdict bad', id: 'show-why', onclick: () => {
      const i = verdict.bad.indexOf(explaining);
      setTool('why');
      explain(verdict.bad[(i + 1) % n]);
    } }, icon('cross'), h('span', { id: 'verdict' }, `${n} point${n > 1 ? 's' : ''} can’t fold flat`), h('em', {}, 'Why?')));
  }

  /** The paper itself, and what you can do with the pattern. */
  function paintFacts() {
    paintVerdict();
    const swatches = h('div', { class: 'swatches', role: 'group', 'aria-label': 'Paper colour' },
      ...Object.keys(COLOURS).map((c) => button('', () => { colour = c; keep(); wake(); paintFacts(); paintSheet(); }, { class: `dot-${c}`, 'data-colour': c, 'aria-label': c, 'aria-pressed': String(c === colour) })));
    const shapes = !challenge && h('div', { class: 'row', role: 'group', 'aria-label': 'Paper shape' },
      ...Object.keys(PAPERS).map((id) => button(PAPER_NAMES[id] ?? PAPERS[id].name, () => commit(normalize(creases, outlineOf(id)), { paperTo: id }), { class: 'chip', 'data-paper': id, 'aria-pressed': String(id === paper) })));
    fill($('#facts'),
      h('h3', {}, 'Paper'),
      swatches,
      shapes,
      h('div', { class: 'row' },
        action('save', 'Save', () => openSheet(library), { class: 'tonal', id: 'save-design' }),
        creaseCount(creases) > 0 && action('print', 'Print pattern', () => saveFile(patternSVG(creases, outlineOf(paper))), { class: 'tonal', id: 'export' })));
  }

  let sizes = '';
  function paintSizes() {
    $('#sizes').textContent = sizes;
  }

  /** The line floating over the paper: the point being looked at, or the tool. */
  function paintSay() {
    const node = $('#say');
    const flat = ui.view === 'flat';
    const turning = ui.view === 'fold' && !wide();
    node.classList.toggle('explain', !!explaining && !flat && !turning);
    if (flat) say(verdict.flat ? 'Pressed fully flat. Darker is more layers.' : 'These creases can’t all press flat, so there are gaps or overlaps.');
    else if (explaining) {
      const words = why(explaining);
      say(`${words}${explaining.degree > 1 && !words.includes('mountain') ? ` (${explaining.M} mountain, ${explaining.V} valley)` : ''}`);
    }
    else if (challenge && checks?.every((c) => c.ok)) say('Solved! “Next puzzle” is above.');
    else if (ui.tool === 'angle' && selected.length) say('Now drag the angle below.');
    else if (challenge?.start && !past.length) say(challenge.start);
    else if (ui.tool === 'build') say(PROMPTS[ui.build][0]);
    else say(ui.tool === 'line' && !creases.length ? SAY.blank : SAY[ui.tool]);
  }

  function explain(v) {
    explaining = v;
    paintSay();
    paintFacts();
    paintNext();
    paintSheet();
  }

  function toggleLoad() {
    loading = !loading;
    load = null;
    sagged = 0;
    if (loading) {
      stress = false;
      if (!wide()) ui.view = 'fold';
    }
    paintChrome();
    wake();
  }

  // ---- drawing -----------------------------------------------------------------
  /**
   * Room to leave above the sheet for the little 3D preview (none when it is
   * hidden). The sheet already has an 18 px margin, which counts towards it.
   */
  const reserve = () => {
    const tall = bench.querySelector('.inset').offsetHeight;
    return tall ? Math.max(0, tall + 8 - 18) : bench.querySelector('.say').offsetHeight ? 30 : 0;
  };
  /** Room under the sheet for the verdict, or for the longer words about a point. */
  const foot = () => {
    const note = $('#say');
    if (note.classList.contains('explain') && note.offsetHeight) return note.offsetHeight;
    return $('#verdict-box').offsetHeight || !$('#nextup').hidden ? 30 : 0;
  };
  let ghostKey = '';
  let ghostShapes = null;
  /** The part of the sheet that would move, and where to, if the lines being drawn were creases. */
  function ghost(lines, outline) {
    if (!lines.length || lines[0].t === 'G' || creases.some((c) => c.t !== 'G' && c.deg !== 180)) return null;
    const key = JSON.stringify([paper, lines, creases]);
    if (key === ghostKey) return ghostShapes;
    ghostKey = key;
    ghostShapes = null;
    // In a one-crease level the new line takes the old one's place.
    const next = normalize([...(challenge?.across && challenge.par === 1 ? [] : creases), ...lines], outline);
    if (next.length > 40) return null;
    const rough = buildMesh(next, outline, { spacing: 1 });
    const { flat, fold } = flatVerdict(next, outline, rough);
    if (!flat) return null;
    ghostShapes = rough.tris.flatMap((tri, t) => (fold.motion[t].every((v, i) => Math.abs(v - [1, 0, 0, 1, 0, 0][i]) < 1e-9) ? [] : [tri.map((i) => apply(fold.motion[t], rough.nodes[i]))]));
    return ghostShapes;
  }

  function paintSheet() {
    const size = fitCanvas(patternCanvas);
    if (!size) return;
    const ctx = patternCanvas.getContext('2d');
    const outline = outlineOf(paper);
    if (ui.view === 'flat') return paintFlat(ctx, size.width, size.height, { outline, mesh, fold: verdict.fold, paper: COLOURS[colour] });
    const flatFolds = creases.every((c) => c.t === 'G' || c.deg === 180) && !challenge?.fold;
    const gone = new Set(editor.erasing());
    paintPattern(ctx, size.width, size.height, {
      reserve: reserve(),
      foot: foot(),
      outline,
      creases: gone.size ? creases.filter((c) => !gone.has(c)) : creases,
      grid: challenge?.grid === 0 ? 0 : ui.grid,
      points: flatFolds ? verdict.points : ui.tool === 'why' ? verdict.points : [],
      explain: explaining,
      selected,
      angles: ui.tool === 'angle',
      picks: editor.picks,
      preview: editor.preview,
      ghost: ghost(editor.preview, outline),
      cursor: editor.cursor,
    });
  }

  function scene(small) {
    let X = solver.X;
    let holding = null;
    if (loading && load && !small && load.span >= MIN_SPAN) {
      // Scaled so a flat sheet would sag a third of its length.
      const k = Math.min(0.3 / (load.times * load.sag), 0.45 / load.sag) * sagged;
      X = X.slice();
      load.move.forEach((m, i) => { for (let j = 0; j < 3; j++) X[i * 3 + j] += m[j] * k; });
      holding = load;
    }
    let strain = null;
    if (stress && !small) {
      const s = strains(solver);
      const worst = new Float32Array(mesh.tris.length);
      const { theta, isCrease } = solver.hinges();
      let hinge = 0;
      mesh.edges.forEach((e, i) => {
        let v = Math.abs(s[i]) / 0.03;
        if (e.tris.length === 2) {
          if (!isCrease[hinge]) v = Math.max(v, Math.abs(theta[hinge]) / 0.3);
          hinge++;
        }
        for (const t of e.tris) worst[t] = Math.max(worst[t], v);
      });
      strain = worst;
    }
    return { mesh, X, centre, camera: small ? { ...camera, zoom: 1.05 } : camera, paper: COLOURS[colour], creases: true, stress: strain, load: holding };
  }

  function paintFold() {
    for (const [canvas, small] of [[foldCanvas, false], [miniCanvas, true]]) {
      const size = fitCanvas(canvas);
      if (size) render(canvas.getContext('2d'), size.width, size.height, scene(small));
    }
    const weighed = !load ? 'Weighing…'
      : load.span < MIN_SPAN ? `Its two ends are only ${load.span.toFixed(2)} apart: too short to bridge a gap.`
        : `${load.times.toFixed(load.times < 10 ? 1 : 0)}× as stiff as the flat sheet. Span ${load.span.toFixed(2)}. Layers only touch, never grip.`;
    $('#readout').textContent = loading ? weighed : stress ? 'Green is relaxed. Red is stretched or bent paper.' : strained;
  }

  // Runs only while something is moving.
  let frame = 0;
  let last = 0;
  function wake() {
    if (!frame && !signal.aborted) frame = requestAnimationFrame(tick);
  }
  function tick(now) {
    frame = 0;
    const dt = Math.min(0.05, last ? (now - last) / 1000 : 0.016);
    last = now;
    if (playing) {
      target = Math.max(0, Math.min(1, target + playing * dt * 0.45));
      if (target === 0 || target === 1) playing = -playing;
      if (until !== null && target >= until) {
        target = until;
        playing = 0;
        until = null;
        play.replaceChildren(icon('play', 'solid'));
      }
      setSlider(Math.round(target * 100));
      percent.textContent = `${Math.round(target * 100)}%`;
    }
    const start = performance.now();
    let moving = solver.step(target);
    if (moving) strained = '';
    while (moving && performance.now() - start < 12) moving = solver.step(solver.fraction);
    moving ||= Math.abs(solver.fraction - target) > 1e-9;

    const box = [0, 1, 2].map((k) => {
      let lo = Infinity, hi = -Infinity;
      for (let i = k; i < solver.X.length; i += 3) {
        lo = Math.min(lo, solver.X[i]);
        hi = Math.max(hi, solver.X[i]);
      }
      return (lo + hi) / 2;
    });
    const off = Math.hypot(...box.map((v, k) => v - centre[k]));
    centre = centre.map((v, k) => v + (box[k] - v) * 0.25);

    if (loading && !moving) {
      if (!load) load = stiffness(solver, outlineOf(paper));
      sagged = Math.min(1, sagged + dt * 2.5);
    }
    paintFold();
    if (moving || playing || off > 0.002 || (loading && sagged < 1)) wake();
    else {
      last = 0;
      settled();
    }
  }

  function settled() {
    const m = measure(solver);
    const through = crossings(mesh, solver.X).size > 0;
    const [long, short, tall] = m.size.map((v) => v.toFixed(2));
    const parts = [`${long} × ${short}`, `${tall} tall`];
    if (m.stretch > 0.01) parts.push(`stretched ${(m.stretch * 100).toFixed(0)}%`);
    if (m.bend > 6) parts.push(`bent ${m.bend.toFixed(0)}°`);
    // Part way, creases of a sound fold need not move in step, so only the end counts.
    const held = !challenge && m.miss > 12 && solver.fraction > 0.97;
    const any = creaseCount(creases) > 0;
    sizes = any ? parts.join(' · ') : '';
    strained = !any ? ''
      : through ? 'It passes through itself (that is a bug: please tell me).'
        : held ? 'Some creases stop short of their angle. Try giving some a later turn (Angle tool).'
          : m.stretch > 0.03 ? 'Flat faces can’t make this move: real paper would have to bend.' : '';
    if (!loading && !stress) $('#readout').textContent = strained;
    paintSizes();
  }

  // ---- wiring ------------------------------------------------------------------
  const editor = createEditor({
    canvas: patternCanvas,
    state: () => ({
      creases,
      outline: outlineOf(paper),
      reserve: reserve(),
      foot: foot(),
      tool: ui.view === 'flat' ? 'none' : ui.tool,
      kind: ui.kind,
      grid: challenge?.grid === 0 ? 0 : ui.grid,
      mirror: ui.mirror,
      across: !!challenge?.across,
      replace: !!challenge?.across && challenge.par === 1,
      whole: ui.whole,
      build: ui.build,
      points: verdict.points,
    }),
    commit: (next, more) => {
      buzz(8);
      commit(next, more);
    },
    say,
    explain,
    redraw: paintSheet,
    angle(pieces) {
      selected = pieces.filter((c) => !c.lock);
      paintOptions();
      paintSay();
      paintSheet();
    },
  }, signal);

  slider.addEventListener('input', () => {
    playing = 0;
    until = null;
    target = slider.value / 100;
    setSlider(slider.value);
    play.replaceChildren(icon('play', 'solid'));
    percent.textContent = `${slider.value}%`;
    load = null;
    sagged = 0;
    wake();
  }, { signal });
  orbit(foldCanvas, camera, wake, signal);
  patternCanvas.addEventListener('pointerdown', () => {
    touched = true;
    paintWiggle();
  }, { signal });
  // A touch anywhere else, or Escape, puts an open menu away.
  document.addEventListener('pointerdown', (e) => { if (!e.target?.closest?.('.menu')) closeMenus(); }, { signal });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeMenus(); }, { signal });
  document.addEventListener('keydown', (e) => {
    if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'z' || e.target.tagName === 'INPUT') return;
    e.preventDefault();
    if (e.shiftKey) step(future, past);
    else step(past, future);
  }, { signal });
  addEventListener('popstate', () => {
    puzzles.close();
    library.close();
    proof.close();
    intro.close();
    guess.close();
    lesson.close();
    if (challenge) open(null);
  }, { signal });
  addEventListener('pagehide', writeOut, { signal });
  document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && writeOut(), { signal });
  const resize = new ResizeObserver(() => {
    paintSheet();
    paintWiggle();
    wake();
  });
  resize.observe(patternCanvas);
  resize.observe(foldCanvas);
  // Unfolding the phone changes which views are on screen.
  globalThis.matchMedia?.(WIDE).addEventListener?.('change', () => {
    paintChrome();
    wake();
  }, { signal });

  const unsubscribe = store.subscribe(({ source } = {}) => {
    if (source === 'local' || pending) return;
    const saved = recordOf('designs', docId());
    if (saved && JSON.stringify([saved.paper, saved.creases]) !== JSON.stringify([paper, creases])) open(challenge);
    else paintPuzzle();
  });

  open(null);

  // The first visit opens straight onto the first puzzle: help stays a tap away.
  if (!recordOf('progress', 'welcome')) {
    put('progress', 'welcome', { seen: true });
    if (!progress(CHALLENGES[0].id)?.solved) open(CHALLENGES[0]);
  }

  return () => {
    writeOut();
    listen.abort();
    resize.disconnect();
    cancelAnimationFrame(frame);
    unsubscribe();
  };
}
