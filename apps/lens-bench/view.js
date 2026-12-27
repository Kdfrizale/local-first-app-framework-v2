// The whole interface. It needs only a store (see app.js), so it can also run
// against a stand-in for a try-out page.
import { h, toast, onChange } from './lib/ui.js';
import { analyze, viewProfile, shiftSearch, focusLens, pictureOf, virtualOf } from './analyze.js';
import { yours, diagnose } from './explain.js';
import { lensShape, toWorld, RAD } from './optics.js';
import { PARTS, FREE, labelOf } from './catalog.js';
import { CHALLENGES, challengeById, judge, needsField, sceneOf } from './challenges.js';
import { drawBench, drawSky, drawObject, drawScreen, fitView, project, unproject, handleAt, halfOf, drawCover } from './draw.js';
import { EXAMPLES } from './examples.js';
import { ANSWERS } from './answers.js';
import { openWalk } from './walk.js';
import { STEPS } from './lesson.js';

export function mountApp({ store, keepStorage = () => {} }) {
  const $ = (sel) => document.querySelector(sel);
  const main = $('#main');
  const uid = () => crypto.randomUUID().slice(0, 8);
  const copy = (v) => JSON.parse(JSON.stringify(v));

  let route = null; // null (home), a challenge id, or 'free'
  let bench = null; // state of the open bench

  // ---- saved data ----
  const progressOf = (id) => store.get('progress', id);
  let writing = Promise.resolve();
  function saveProgress(id, values) {
    writing = writing.then(async () => {
      if (store.has('progress', id)) await store.update('progress', id, values);
      else await store.insert('progress', { id, ...values });
    }).catch((error) => console.error(error));
    return writing;
  }
  const starsOf = (challenge) => {
    const p = progressOf(challenge.id);
    if (!p?.solved) return 0;
    return 1 + challenge.bonus.filter((b) => (p.earned ?? []).includes(b.id)).length;
  };
  const stars = (n, of) => '★'.repeat(n) + '☆'.repeat(of - n);

  // ---- routing: the address holds the open bench, so Back returns home ----
  const fromHash = () => {
    const id = location.hash.slice(1);
    return id === 'learn' || id === 'free' || challengeById(id) ? id : null;
  };
  function open(id) {
    try {
      if (history.state?.inApp) history.replaceState({ inApp: true }, '', `#${id}`);
      else history.pushState({ inApp: true }, '', `#${id}`);
    } catch { /* a sandboxed try-out page has no history */ }
    show(id);
  }
  function goHome() {
    if (history.state?.inApp) return history.back();
    try {
      history.replaceState(null, '', location.pathname + location.search);
    } catch { /* as above */ }
    show(null);
  }
  $('#back').addEventListener('click', () => bench?.back?.() || goHome());
  addEventListener('popstate', () => show(fromHash()));

  function show(id) {
    bench?.close();
    bench = null;
    route = id;
    for (const d of document.querySelectorAll('dialog')) d.remove();
    // The next visit opens where this one left off.
    if ((progressOf('last')?.bench ?? null) !== (id ?? '')) saveProgress('last', { bench: id ?? '' });
    $('#back').hidden = !id;
    document.body.classList.toggle('working', !!id);
    document.body.classList.toggle('walking', id === 'learn');
    main.replaceChildren();
    scrollTo(0, 0);
    if (id === 'learn') bench = walkthrough();
    else if (id) bench = openBench(id);
    else renderHome();
  }

  // ---- the walkthrough ----
  function walkthrough() {
    $('#title').textContent = 'How light works';
    $('#subtitle').textContent = '';
    return openWalk({
      main,
      saved: progressOf('walk'),
      save: (values) => saveProgress('walk', values),
      leave: goHome,
    });
  }

  // ---- home ----
  function renderHome() {
    $('#title').textContent = 'Lens Bench';
    $('#subtitle').textContent = 'Real glass, real mirrors, real light';
    const total = CHALLENGES.reduce((n, c) => n + starsOf(c), 0);
    const upNext = CHALLENGES.find((c) => !starsOf(c));
    const cards = CHALLENGES.map((c, i) => h('li', {},
      h('button', { type: 'button', class: 'card', 'data-id': c.id, onclick: () => open(c.id) },
        h('span', { class: 'num' }, String(i + 1)),
        h('span', { class: 'text' }, c === upNext ? h('em', {}, total ? 'Up next' : 'First puzzle') : null, h('b', {}, c.name), h('small', {}, c.brief)),
        h('span', { class: 'stars', 'aria-label': `${starsOf(c)} of ${1 + c.bonus.length} stars` }, stars(starsOf(c), 1 + c.bonus.length)))));
    const designs = [...store.all('designs')].sort((a, b) => (b.created ?? 0) - (a.created ?? 0));
    const walked = progressOf('walk')?.reached ?? 0;
    const at = progressOf('walk')?.step ?? 0;
    main.replaceChildren(...[
      h('button', { type: 'button', class: 'primary wide learn', onclick: () => open('learn') },
        h('b', {}, walked ? 'Walkthrough: how light works' : 'Start here: how light works'),
        h('small', {}, walked >= STEPS.length ? 'Done. Play it again any time.' : at ? `Carry on at step ${at + 1} of ${STEPS.length}` : 'Twelve short steps, one thing to do in each.')),
      h('h2', {}, `Puzzles: build it yourself · ${total} ★`),
      h('ol', { class: 'cards' }, ...cards),
      h('button', { type: 'button', class: 'wide', onclick: () => open('free') }, 'Free bench: build anything'),
      h('button', { type: 'button', class: 'quiet wide how', onclick: help }, 'How the puzzles work'),
      designs.length ? h('h2', {}, 'Your saved benches') : null,
      h('ul', { class: 'list' }, ...designs.map((d) => h('li', {},
        h('button', { type: 'button', class: 'body', onclick: async () => {
          await saveProgress('free', { layout: d.layout, sky: d.sky });
          open('free');
        } }, h('span', { class: 'title' }, d.name), h('span', { class: 'note' }, `${d.layout.length} parts`)),
        h('button', { type: 'button', class: 'quiet', 'aria-label': `Delete ${d.name}`, onclick: async () => {
          await store.remove('designs', d.id);
          toast(`Deleted ${d.name}`, 'Undo', () => store.restore('designs', d.id));
        } }, '✕')))),
      h('button', { type: 'button', class: 'quiet wide', onclick: about }, 'How real is this?'),
    ].filter(Boolean));
  }

  function sheet(title, ...content) {
    const d = h('dialog', { class: 'sheet', 'aria-label': title },
      h('header', {}, h('h2', {}, title), h('button', { type: 'button', class: 'quiet', onclick: () => d.close() }, 'Close')),
      ...content);
    d.addEventListener('close', () => d.remove());
    document.body.append(d);
    d.showModal();
    return d;
  }

  function help() {
    const list = (items) => h('ul', { class: 'plain' }, ...items.map(([term, text]) => h('li', {}, h('b', {}, term), ` ${text}`)));
    sheet('How to play',
      list([
        ['Add:', 'tap a part in the box under the bench.'],
        ['Move:', 'drag it. Tap it for arrows, Fine slide and turning.'],
        ['Undo:', 'steps back one change at a time.'],
        ['Goal:', 'the dashed green outline shows what you are aiming for.'],
        ['Turn:', 'drag the blue dot, or use the turn buttons.'],
        ['Look around:', 'drag empty space. Pinch to zoom, or open More for − and +. Fit shows everything.'],
        ['Stuck?', 'Each challenge has hints, and “Show me an answer” keeps your own bench safe.'],
      ]),
      h('h3', {}, 'The numbers'),
      list([
        ['Magnifies:', 'how much bigger things look than with your bare eye.'],
        ['Blur ′:', 'how smeared a point looks, in arcminutes. Your eye can see about 1′, so smaller is sharper.'],
        ['Color fringe ′:', 'how far the colors come apart.'],
        ['Light:', 'how much more light reaches your eye than without the instrument.'],
        ['Finest detail ″:', 'the limit that light waves set, in arcseconds. A wider opening sees finer.'],
      ]));
  }

  function about() {
    const list = (items) => h('ul', { class: 'plain' }, ...items.map((t) => h('li', {}, t)));
    sheet('How real is this?',
      h('h3', {}, 'Real'),
      list([
        'Lenses are solid glass with spherical faces and a real thickness. Each ray obeys Snell’s law at each face.',
        'Crown and flint glass have the refractive index and color spread of the common catalog glasses N-BK7 and F2.',
        'Curved mirrors are true spheres, parabolas or hyperbolas.',
        'Blur, color fringes, magnification and field of view are measured from about 7,000 traced rays. No formula fills them in.',
      ]),
      h('h3', {}, 'Simplified'),
      list([
        'The bench is a flat slice through round optics. Skew rays are not traced, so astigmatism and most coma are missing.',
        'No wave effects. Real instruments cannot resolve finer than the “wave limit” shown under the eye view, however good they look here.',
        'Glass reflects nothing and absorbs nothing, and there are no mirror mounts to block light.',
        'An imaginary tube stops light that slips around your main lens or mirror.',
        'Your eye is a 6 mm pupil that can refocus a little. The eye view is redrawn from the measurements, assuming round optics.',
      ]));
  }

  // ---- the bench ----
  function openBench(id) {
    const challenge = challengeById(id);
    const free = !challenge;
    const saved = progressOf(id);
    const state = {
      mine: (saved?.layout ? copy(saved.layout) : free ? copy(EXAMPLES[0].layout) : copy(challenge.start ?? [])),
      sky: free ? saved?.sky ?? EXAMPLES[0].sky : challenge.sky,
      selected: null,
      step: 1,
      colours: true,
      tilted: false,
      stretch: 'auto',
      hints: 0,
      view: null,
      measured: null,
      key: null, // which answer is showing, or null for the player's own bench
      own: null, // the player's parts, set aside while an answer is showing
    };
    for (const p of state.mine) p.id ??= uid();
    // Plan-first levels keep the views covered until the player asks to look.
    let looks = saved?.looks ?? 0;
    let looking = false;
    const covered = () => !!challenge?.blind && !looking && state.key === null;
    const ready = () => state.mine.filter((p) => p.type === 'lens').length >= 2 && state.mine.some((p) => p.type === 'eye');
    function look() {
      looking = true;
      looks++;
      saveProgress(id, { looks });
      renderTray();
      paint();
      measure();
    }
    // Looking at stars, a nearby object left on the free bench is put aside.
    const scene = () => (free
      ? { sky: state.sky, parts: state.sky === 'stars' ? state.mine.filter((p) => p.type !== 'object') : state.mine }
      : sceneOf(challenge, state.mine));
    const selected = () => state.mine.find((p) => p.id === state.selected) ?? null;

    $('#title').textContent = free ? 'Free bench' : challenge.name;
    $('#subtitle').textContent = free ? 'Every part, every setting' : challenge.goalLine;
    if (!free) $('#title').textContent = `${CHALLENGES.indexOf(challenge) + 1} · ${challenge.name}`;

    const canvas = h('canvas', { class: 'bench', 'aria-label': 'Optical bench. Drag parts to move them; drag the background to pan.' });
    const tool = (label, title, onclick, pressed) => h('button', { type: 'button', title, 'aria-label': title, 'aria-pressed': pressed == null ? false : String(pressed), onclick }, label);
    const colourButton = tool('Color', 'Trace red, green and blue light separately', () => toggle('colours'), true);
    const tiltButton = tool('2nd star', 'Show light from a second star a little off to one side', () => toggle('tilted'), false);
    const tallButton = tool('Taller', 'Stretch the picture up and down to see small angles', () => {
      state.stretch = state.stretch === 'auto' ? 3.5 : 'auto';
      tallButton.setAttribute('aria-pressed', state.stretch !== 'auto');
      fit();
    }, false);
    function toggle(key) {
      state[key] = !state[key];
      (key === 'colours' ? colourButton : tiltButton).setAttribute('aria-pressed', state[key]);
      paint();
    }
    const undoButton = h('button', { type: 'button', class: 'undo', title: 'Take back the last change', disabled: true, onclick: () => undo() }, '↶ Undo');
    const moreRow = h('div', { class: 'tools extra', hidden: true },
      colourButton, challenge?.sky === 'object' ? null : tiltButton, tallButton,
      tool('−', 'Zoom out', () => zoom(1 / 1.35)),
      tool('+', 'Zoom in', () => zoom(1.35)),
      tool('?', 'How to play, and what the numbers mean', help));
    const moreButton = tool('More', 'Colors, height and zoom', () => {
      moreRow.hidden = !moreRow.hidden;
      moreButton.setAttribute('aria-pressed', String(!moreRow.hidden));
    }, false);
    const tools = h('div', { class: 'tools' },
      undoButton,
      h('span', { class: 'spacer' }),
      tool('Fit', 'Show everything', () => fit()),
      moreButton);
    const warning = h('p', { class: 'warning', role: 'status', hidden: true });
    const status = h('button', { type: 'button', class: 'status', title: 'Show the goals', onclick: () => jumpTo(goalList) });
    const advice = h('p', { class: 'advice' });
    const live = h('div', { class: 'live', 'aria-live': 'polite' }, status, advice);
    const jumpTo = (node) => {
      if (!node?.isConnected) return;
      panel.scrollTop += node.getBoundingClientRect().top - panel.getBoundingClientRect().top - 8;
    };
    const keyBar = h('div', { class: 'keybar', hidden: true },
      h('span', {}, h('b', {}, 'Answer key'), ' · your bench is kept'),
      h('button', { type: 'button', class: 'primary', onclick: () => showOwn() }, 'Back to mine'));
    const keyWhy = h('div', { class: 'keywhy', hidden: true });
    const tray = h('div', { class: 'tray' });
    const inspector = h('div', { class: 'inspector', hidden: true });

    const bare = h('canvas', { class: 'eye' });
    const through = h('canvas', { class: 'eye' });
    const readout = h('dl', { class: 'readout' });
    const screenView = h('canvas', { class: 'screen' });
    const viewBox = h('section', { class: 'views' },
      h('div', { class: 'eyes' },
        h('figure', {}, bare, h('figcaption', {}, 'Bare eye')),
        h('figure', {}, through, h('figcaption', {}, 'Your bench'))),
      h('figure', { class: 'screenfig' }, screenView, h('figcaption', {}, 'On the screen')));

    const goalList = h('ul', { class: 'goals' });
    const hintBox = h('div', { class: 'hints' });
    const found = h('div', { class: 'found', hidden: true });
    const betLine = h('p', { class: 'betline muted', hidden: true });
    const next = challenge && CHALLENGES[CHALLENGES.indexOf(challenge) + 1];

    const benchBox = h('div', { class: 'benchbox' }, canvas, tools, moreRow);
    const panel = h('div', { class: 'panel' }, inspector, tray, keyWhy,
      challenge ? h('section', {}, h('p', { class: 'brief' }, challenge.brief), betLine, goalList, hintBox, found) : null,
      h('details', { class: 'numbers', open: free ? '' : null }, h('summary', {}, 'Measurements'),
        readout,
        h('button', { type: 'button', class: 'quiet', onclick: help }, 'What do these numbers mean?')),
      free ? freeTools() : null);
    main.replaceChildren(h('div', { class: 'lab' }, viewBox,
      h('div', { class: 'stage' }, keyBar, benchBox, live, warning),
      panel));

    // ---- free play extras ----
    function freeTools() {
      const sky = h('select', { 'aria-label': 'What to look at', onchange: () => {
        state.sky = sky.value;
        if (state.sky === 'object' && !state.mine.some((p) => p.type === 'object')) {
          const left = Math.min(200, ...state.mine.map((p) => p.x - 100));
          state.mine.push({ id: uid(), type: 'object', name: 'F slide', x: left, y: 0, h: 10 });
          fit();
        }
        changed();
      } }, h('option', { value: 'stars' }, 'Distant stars'), h('option', { value: 'object' }, 'A nearby object'));
      sky.value = state.sky;
      const name = h('input', { placeholder: 'Name this bench', maxlength: '40', 'aria-label': 'Name this bench', autocomplete: 'off' });
      return h('section', { class: 'freetools' },
        h('label', {}, 'Look at', sky),
        h('form', { class: 'inline', onsubmit: async (e) => {
          e.preventDefault();
          if (!name.value.trim()) return;
          await store.insert('designs', { name: name.value.trim(), created: Date.now(), sky: state.sky, layout: copy(state.mine) });
          toast(`Saved ${name.value.trim()}`);
          name.value = '';
          keepStorage();
        } }, name, h('button', { type: 'submit' }, 'Save')),
        h('p', { class: 'muted' }, 'Start from an example (some give away challenge answers):'),
        h('div', { class: 'examples' }, ...EXAMPLES.map((ex) => h('button', { type: 'button', onclick: () => {
          const before = { layout: copy(state.mine), sky: state.sky };
          load(ex);
          toast(`Loaded ${ex.name}`, 'Undo', () => load(before));
        } }, ex.name))),
        h('button', { type: 'button', class: 'quiet', onclick: () => {
          const before = { layout: copy(state.mine), sky: state.sky };
          load({ layout: [], sky: 'stars' });
          toast('Bench cleared', 'Undo', () => load(before));
        } }, 'Clear the bench'));

      function load(ex) {
        state.mine = copy(ex.layout).map((p) => ({ ...p, id: p.id ?? uid() }));
        state.sky = ex.sky;
        sky.value = ex.sky;
        state.selected = null;
        changed();
        fit();
      }
    }

    // ---- the answer key ----
    function hideToast() {
      // An "Undo" from one bench must not put its parts onto the other.
      const t = document.querySelector('.toast');
      if (t) t.hidden = true;
    }
    function showAnswer(n) {
      if (state.key === null) {
        if (saveTimer) save();
        state.own = state.mine;
      }
      state.key = n;
      state.mine = ANSWERS[id][n].parts.map((p, i) => ({ ...copy(p), id: `key${i}`, mark: i + 1 }));
      state.selected = null;
      hideToast();
      changed();
      panel.scrollTop = 0;
      fit();
    }
    function showOwn() {
      state.mine = state.own;
      state.own = null;
      state.key = null;
      state.selected = null;
      wasSolved = judgeOwn();
      hideToast();
      changed();
      fit();
    }
    const judgeOwn = () => judge(challenge, analyze(scene(), { field: needsField(challenge) })).solved;

    let keyShown = null;
    function renderKey() {
      if (free || keyShown === state.key) return;
      keyShown = state.key;
      const on = state.key !== null;
      keyBar.hidden = !on;
      keyWhy.hidden = !on;
      viewBox.parentNode?.classList.toggle('answering', on);
      if (!on) return;
      const answers = ANSWERS[id];
      const answer = answers[state.key];
      keyWhy.replaceChildren(
        answers.length > 1 ? h('div', { class: 'keytabs' }, ...answers.map((a, n) => h('button', {
          type: 'button', 'aria-pressed': String(n === state.key), onclick: () => showAnswer(n),
        }, a.label))) : '',
        h('p', {}, h('b', {}, answer.idea)),
        h('ol', {}, ...answer.parts.map((p) => h('li', {}, p.why))),
        h('p', { class: 'muted' }, 'Move things to see what breaks. Stars only count on your own bench.'),
        h('button', { type: 'button', onclick: () => showAnswer(state.key) }, 'Set the pieces back'));
    }

    // ---- tray and inspector ----
    let unlocked = !!saved?.solved || state.mine.some((p) => challenge?.extra?.[p.key]);
    const box = () => (unlocked ? { ...challenge.tray, ...challenge.extra } : challenge.tray);
    const left = (key) => box()[key] - state.mine.filter((p) => p.key === key).length;

    function renderTray() {
      const chip = (label, count, add, pick) => h('button', { type: 'button', class: count === 0 ? 'chip used' : 'chip', onclick: count === 0 ? pick : add },
        label, count == null ? null : h('small', {}, count === 0 ? 'on bench' : `×${count}`));
      const chips = free
        ? FREE.map((f) => chip(`+ ${f.make().name}`, null, () => place(f.make())))
        : Object.keys(box()).map((key) => chip(PARTS[key].name, left(key), () => place({ ...PARTS[key], key }), () => select(key)));
      const start = () => copy(challenge.start ?? []).map((p) => ({ ...p, id: uid() }));
      const moved = () => JSON.stringify(state.mine.map(({ id: _, ...p }) => p)) !== JSON.stringify(copy(challenge.start ?? []));
      if (!free && state.key === null && moved()) {
        chips.push(h('button', { type: 'button', class: 'quiet', onclick: () => {
          state.mine = start();
          state.selected = null;
          changed();
          fit();
          toast('Back to the start', 'Undo', () => undo());
        } }, 'Start over'));
      }
      const head = h('div', { class: 'trayhead' },
        h('p', { class: 'muted' }, free ? 'Add a part' : 'Your box of parts'),
        !free && state.key === null && (!challenge.blind || looks > 0) ? h('button', { type: 'button', class: 'answer', onclick: () => showAnswer(0) }, 'Show me an answer') : null);
      tray.replaceChildren(head, ...chips);
    }

    function select(key) {
      state.selected = state.mine.find((p) => p.key === key)?.id ?? null;
      renderInspector();
      paint();
    }

    function place(part) {
      if (part.type === 'eye' && state.mine.some((p) => p.type === 'eye')) return toast('You already have an eye on the bench');
      if (part.type === 'screen' && scene().parts.some((p) => p.type === 'screen')) return toast('There is already a screen');
      const rect = canvas.getBoundingClientRect();
      const others = scene().parts;
      const screen = others.find((p) => p.type === 'screen');
      // Parts go on from left to right, the way light travels.
      const xs = others.filter((p) => p.type !== 'screen' && p.type !== 'wall' && p.type !== 'eye').map((p) => p.x);
      const [quarter] = unproject(state.view, rect.width, rect.height)(rect.width * 0.2, rect.height / 2);
      let x = Math.round(xs.length ? Math.max(...xs) + (part.type === 'eye' ? 40 : 110) : quarter);
      if (screen && x > screen.x - 120) {
        x = Math.round(screen.x - 200);
        while (others.some((p) => p !== screen && Math.abs(p.x - x) < 30)) x -= 35;
      }
      const added = { ...part, id: uid(), x, y: 0, a: 0 };
      state.mine.push(added);
      const viewer = state.mine.find((p) => p.type === 'eye' && !p.fixed);
      if (part.type === 'lens' && viewer && x > viewer.x - 20) viewer.x = x + 40;
      state.selected = added.id;
      changed();
      const [px] = project(state.view, rect.width, rect.height)(added.x, 0);
      if (px < 20 || px > rect.width - 20) fit();
      keepStorage();
    }

    function remove(part) {
      const before = copy(state.mine);
      state.mine = state.mine.filter((p) => p !== part);
      state.selected = null;
      changed();
      toast(`${part.name} taken off`, 'Undo', () => {
        state.mine = before;
        changed();
      });
    }

    /** A button that repeats while held. */
    function repeat(label, title, run) {
      let timer;
      const stop = () => clearTimeout(timer);
      const go = (wait) => {
        run();
        timer = setTimeout(() => go(70), wait);
      };
      const button = h('button', { type: 'button', title, 'aria-label': title }, label);
      button.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        go(380);
      });
      for (const type of ['pointerup', 'pointerleave', 'pointercancel']) button.addEventListener(type, stop);
      button.addEventListener('contextmenu', (e) => e.preventDefault()); // a long press must not open a menu
      button.addEventListener('keydown', (e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), run()));
      return button;
    }

    const tidy = (v) => Math.round(v * 10) / 10;
    function nudge(dx, dy) {
      const p = selected();
      if (!p) return;
      p.x = tidy(p.x + dx * state.step);
      p.y = tidy(p.y + dy * state.step);
      changed();
    }
    function turn(deg) {
      const p = selected();
      if (!p) return;
      p.a = ((((p.a ?? 0) + deg) % 360) + 360) % 360;
      changed();
    }

    let inspected = null;
    let where;
    function renderInspector() {
      const p = selected();
      inspector.hidden = !p;
      tray.hidden = !!p || state.key !== null;
      if (!p) {
        inspected = null;
        return;
      }
      const facts = p.type === 'lens' ? `${p.glass === 'flint' ? 'flint' : 'crown'} glass, focal length ${Math.round(p.f)} mm, ${Math.round(2 * lensShape(p).h)} mm wide`
        : p.type === 'curved' ? `${p.f > 0 ? 'dish' : 'bulge'}, focal length ${Math.abs(Math.round(p.f))} mm, ${p.d} mm wide`
          : p.type === 'stop' ? `opening ${p.open} mm` : p.type === 'eye' ? 'pupil 6 mm' : p.type === 'object' ? `${p.h} mm tall` : `${p.d} mm long`;
      // Distances between pieces are what matter in optics, so lead with that.
      const before = scene().parts
        .filter((q) => q !== p && q.type !== 'eye' && q.type !== 'wall' && q.x < p.x && Math.abs(q.y - p.y) < 15)
        .sort((a, b) => b.x - a.x)[0];
      const position = [
        before ? `${tidy(p.x - before.x)} mm after ${before.type === 'lens' ? labelOf(before) : before.name}` : null,
        `x ${tidy(p.x)}`,
        p.y ? `y ${tidy(p.y)}` : null,
        p.a ? `turned ${Math.round(p.a)}°` : null,
      ].filter(Boolean).join(' · ');
      // Rebuild only for another part, so held buttons and sliders keep working.
      if (inspected === p) {
        where.textContent = position;
        inspector.querySelector('.facts').textContent = facts;
        if (p.type === 'stop') inspector.querySelector('output').textContent = `${p.open} mm`;
        return;
      }
      inspected = p;
      panel.scrollTop = 0;
      where = h('small', { class: 'muted' }, position);
      const steps = h('select', { 'aria-label': 'Step size', onchange: () => (state.step = Number(steps.value)) },
        ...[10, 1, 0.2].map((s) => h('option', { value: String(s) }, `${s} mm`)));
      steps.value = String(state.step);
      const slider = (label, key, min, max, step, format, { get = () => p[key], set = (v) => (p[key] = v) } = {}) => {
        const out = h('output', {}, format(get()));
        const input = h('input', { type: 'range', min, max, step, 'aria-label': label, oninput: () => {
          set(Number(input.value));
          out.textContent = format(get());
          changed();
        } });
        input.value = get();
        return h('label', { class: 'slider' }, h('span', {}, label), input, out);
      };
      // Focal lengths use a log scale, so short ones are easy to set too.
      const focal = () => slider('Focal length', 'f', Math.log(20), Math.log(900), 0.01, (v) => `${Math.round(Math.exp(v))} mm`, {
        get: () => Math.log(Math.abs(p.f)), set: (v) => (p.f = Math.sign(p.f) * Math.round(Math.exp(v))),
      });
      const check = (label, on, set) => {
        const box = h('input', { type: 'checkbox', class: 'check', onchange: () => {
          set(box.checked);
          changed();
        } });
        box.checked = on;
        return h('label', { class: 'tick' }, box, label);
      };
      // Drag this to creep along in 0.2 mm steps; it springs back to the middle.
      let from = null;
      const slide = h('input', { type: 'range', min: '-15', max: '15', step: '0.2', 'aria-label': 'Fine slide left and right',
        oninput: () => {
          from ??= p.x;
          p.x = tidy(from + Number(slide.value));
          changed();
        },
        onchange: () => {
          from = null;
          slide.value = 0;
        } });
      slide.value = 0;
      const settings = [];
      if (p.type === 'stop') settings.push(slider('Opening', 'open', 1, 80, 1, (v) => `${v} mm`));
      if (free) {
        if (p.type === 'lens') {
          settings.push(check('Hollow (spreads light)', p.f < 0, (on) => (p.f = on ? -Math.abs(p.f) : Math.abs(p.f))), focal(),
            slider('Width', 'd', 5, 120, 1, (v) => `${v} mm`),
            slider('Shape', 'q', -1.5, 1.5, 0.1, (v) => (v == 0 ? 'even' : v == 1 ? 'flat back' : v == -1 ? 'flat front' : Number(v).toFixed(1))),
            check('Flint glass', p.glass === 'flint', (on) => (p.glass = on ? 'flint' : 'crown')));
        } else if (p.type === 'curved') {
          settings.push(check('Bulging (spreads light)', p.f < 0, (on) => (p.f = on ? -Math.abs(p.f) : Math.abs(p.f))), focal(),
            slider('Width', 'd', 20, 200, 2, (v) => `${v} mm`),
            slider('Curve', 'k', -5, 0, 0.1, (v) => (v == 0 ? 'sphere' : v == -1 ? 'parabola' : v < -1 ? `hyperbola ${Number(v).toFixed(1)}` : `ellipse ${Number(v).toFixed(1)}`)),
            slider('Hole', 'hole', 0, 80, 2, (v) => `${v} mm`));
        } else if (p.type === 'mirror' || p.type === 'wall' || p.type === 'screen') {
          settings.push(slider('Length', 'd', 10, 300, 2, (v) => `${v} mm`));
        } else if (p.type === 'object') {
          settings.push(slider('Height', 'h', 0.5, 60, 0.5, (v) => `${v} mm`));
        }
      }
      // Arrows and turning stay folded away: most moves are a drag or the slide.
      const more = h('details', { class: 'finer', open: state.finer ? '' : null }, h('summary', {}, 'Arrows and turning'));
      more.addEventListener('toggle', () => (state.finer = more.open));
      more.append(
        h('div', { class: 'row pad' },
          repeat('◀', 'Move left', () => nudge(-1, 0)), repeat('▶', 'Move right', () => nudge(1, 0)),
          repeat('▲', 'Move up', () => nudge(0, 1)), repeat('▼', 'Move down', () => nudge(0, -1)),
          steps),
        h('div', { class: 'row pad' },
          repeat('⟲', 'Turn left 1 degree', () => turn(1)), repeat('⟳', 'Turn right 1 degree', () => turn(-1)),
          h('button', { type: 'button', onclick: () => turn(45) }, '45°'),
          h('button', { type: 'button', onclick: () => turn(180) }, 'Turn round')));
      inspector.replaceChildren(
        h('div', { class: 'row head' },
          h('div', {}, h('b', {}, p.name), h('small', { class: 'muted facts' }, facts), where),
          h('button', { type: 'button', class: 'done-button', onclick: () => {
            state.selected = null;
            renderInspector();
            paint();
          } }, '✓ Done')),
        h('label', { class: 'slide' }, h('span', {}, 'Fine slide'), slide),
        ...settings,
        h('div', { class: 'row head' }, more,
          h('button', { type: 'button', class: 'danger', onclick: () => remove(p) }, 'Remove')));
    }

    // ---- measuring and drawing ----
    function size(c) {
      const ratio = devicePixelRatio || 1;
      const rect = c.getBoundingClientRect();
      const w = Math.round(rect.width);
      const ht = Math.round(rect.height);
      if (c.width !== Math.round(w * ratio) || c.height !== Math.round(ht * ratio)) {
        c.width = Math.round(w * ratio);
        c.height = Math.round(ht * ratio);
      }
      const ctx = c.getContext('2d');
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      return [ctx, w, ht];
    }

    let painting = 0;
    function paint() {
      if (painting) return;
      painting = requestAnimationFrame(() => {
        painting = 0;
        const [ctx, w, ht] = size(canvas);
        if (!w) return;
        const sc = scene();
        // After a couple of misses (or once solved) show where the front lens makes its picture.
        // After a couple of misses (or once solved) show where the pictures are.
        const show = challenge && !covered() && (state.key !== null || misses >= 5 || wasSolved) && sc.parts.some((p) => p.type === 'eye');
        const picture = show && sc.sky === 'stars' ? pictureOf(sc.parts) : null;
        const virtual = show ? virtualOf(sc) : null;
        drawBench(ctx, w, ht, state.view, sc, { selected: selected(), colours: state.colours, tilted: state.tilted, lit: !covered(), picture, virtual });
      });
    }

    function fit() {
      const rect = canvas.getBoundingClientRect();
      // A challenge always shows a stretch of empty bench to build on.
      const room = challenge ? (challenge.room ?? [80, 700]).map((x) => ({ type: 'screen', x, y: 0, a: 0, d: 40 })) : [];
      const bar = 40; // the buttons along the top of the bench
      state.view = fitView([...scene().parts, ...room], rect.width || 600, (rect.height || 340) - bar, state.stretch, challenge?.room ? 160 : 300);
      state.view.cy += bar / 2 / (state.view.scale * state.view.stretch);
      paint();
    }
    function zoom(k, px, py) {
      const rect = canvas.getBoundingClientRect();
      px ??= rect.width / 2;
      py ??= rect.height / 2;
      const [x, y] = unproject(state.view, rect.width, rect.height)(px, py);
      const scale = Math.min(12, Math.max(0.15, state.view.scale * k));
      const real = scale / state.view.scale;
      state.view = { ...state.view, scale, cx: x + (state.view.cx - x) / real, cy: y + (state.view.cy - y) / real };
      paint();
    }

    let measureTimer;
    let lastMeasure = 0;
    let cost = 0; // how long the last measurement took on this device
    function measureSoon() {
      clearTimeout(measureTimer);
      // Keep the previews moving during a drag, and settle once it stops.
      const wait = performance.now() - lastMeasure > Math.max(90, cost * 1.5) ? 0 : 90;
      measureTimer = setTimeout(measure, wait);
    }

    function measure() {
      lastMeasure = performance.now();
      const sc = scene();
      const m = analyze(sc, { field: free || needsField(challenge) });
      m.looks = looks;
      state.measured = m;
      const object = sc.sky === 'object' ? sc.parts.find((p) => p.type === 'object') : null;
      const hasEye = sc.parts.some((p) => p.type === 'eye');
      const screenPart = sc.parts.find((p) => p.type === 'screen');

      const eyes = viewBox.querySelector('.eyes');
      eyes.hidden = !hasEye && !!screenPart && !(challenge && 'eye' in challenge.tray);
      viewBox.querySelector('.screenfig').hidden = !screenPart;
      viewBox.classList.toggle('three', !eyes.hidden && !!screenPart);
      viewBox.classList.toggle('screenonly', eyes.hidden);
      const [bctx, bw] = size(bare);
      const [tctx, tw] = size(through);
      if (covered()) {
        // The bare eye is the same whatever you build, so only your own view is covered.
        if (bw) drawSky(bctx, bw, 'bare');
        if (tw) drawCover(tctx, tw, tw);
      } else if (eyes.hidden) {
        // A hidden canvas has no size, so there is nothing to draw on.
      } else if (object) {
        drawObject(bctx, bw, object, { mag: 1, blur: 0, fringe: 0 });
        drawObject(tctx, tw, object, m.eye, challenge?.aim);
      } else {
        drawSky(bctx, bw, 'bare');
        drawSky(tctx, tw, hasEye ? viewProfile(sc) : null, challenge?.aim);
      }
      if (screenPart) {
        const [sctx, sw, sh] = size(screenView);
        drawScreen(sctx, sw, sh, screenPart, object, m.screen, challenge?.aim);
      }
      readout.hidden = covered();
      renderReadout(m, sc);
      if (challenge) renderGoals(m);
      renderLive(m);
      settleBet(m);
      cost = performance.now() - lastMeasure;
    }

    // One line of numbers and one line saying what to do next, right under the bench.
    function renderLive(m) {
      const e = m.eye;
      const readings = [];
      if (e) {
        if (e.blur > 200) readings.push('out of focus');
        else {
          if (e.mag != null) readings.push(`${Math.abs(e.mag).toFixed(1)}× ${e.mag > 0 ? 'upright' : 'upside down'}`);
          readings.push(`blur ${e.blur < 10 ? e.blur.toFixed(1) : Math.round(e.blur)}′`);
          if (e.fringe >= 0.1) readings.push(`color ${e.fringe < 10 ? e.fringe.toFixed(1) : Math.round(e.fringe)}′`);
        }
      }
      if (m.screen) readings.push(`${m.screen.mag != null ? 'smear' : 'spot'} ${m.screen.width.toFixed(2)} mm`);

      let lead = null;
      let result = null;
      if (challenge) {
        result = judge(challenge, m);
        const ok = result.goals.filter((g) => g.ok).length;
        const stuck = result.goals.find((g) => !g.ok);
        if (!result.solved) {
          lead = `${ok}/${result.goals.length}`;
          if (stuck && stuck.value !== '–' && stuck.id !== 'seen') {
            lead += ` · ${stuck.short} ${stuck.value}, needs ${stuck.want}`;
            // Don't say the same number twice.
            const same = { sharp: /^blur/, spot: /^spot/, crisp: /^smear/, clean: /^color/ }[stuck.id.replace(/[0-9.]+$/, '')];
            if (same) readings.splice(0, readings.length, ...readings.filter((t) => !same.test(t)));
          }
        } else lead = state.key === null ? `★ Solved` : '✓ All goals met';
      }
      status.textContent = [lead, ...readings].filter(Boolean).join(' · ') || 'No light arriving yet';
      status.classList.toggle('good', !!result?.solved && !covered());
      if (covered()) status.textContent = 'Covered: plan it, then look';

      reading = readings.join(' · ');
      renderAdvice(m, result);
    }

    let reading = '';
    function renderAdvice(m, result) {
      clearTimeout(searchTimer);
      const button = (text, onclick, cls = '') => h('button', { type: 'button', class: cls, onclick }, text);
      if (covered()) {
        advice.replaceChildren(ready() ? button(looks ? 'Look again' : 'Look', look, 'primary') : h('span', {}, 'Place two lenses and your eye, then look. No coach on this one.'),
          ready() && looks ? h('span', {}, `${looks} ${looks === 1 ? 'look' : 'looks'} so far`) : '');
        return;
      }
      const reply = told?.version === version ? h('span', { class: 'told' }, told.text) : '';
      if (result?.solved && state.key === null) {
        const onward = () => button(next ? 'Next ›' : 'Free bench ›', () => open(next?.id ?? 'free'), challenge.bet?.after && !bet?.done ? '' : 'primary');
        if (challenge.bet?.after && !bet) {
          askBet(m);
          advice.append(onward());
          return;
        }
        if (challenge.bet?.after && !bet.done && canSwap()) {
          advice.replaceChildren(h('span', {}, `You picked “${challenge.bet.options[bet.pick]}”.`), button('Swap it and see', swapEyepiece, 'primary'), onward());
          return;
        }
        advice.replaceChildren(reply,
          button('What you found', () => jumpTo(found)),
          button(next ? `Next: ${next.name} ›` : 'Free bench ›', () => open(next?.id ?? 'free'), 'primary'));
        return;
      }
      if (reply) {
        return void advice.replaceChildren(reply, progressOf(id)?.solved ? button(next ? 'Next ›' : 'Free bench ›', () => open(next?.id ?? 'free'), 'primary') : '');
      }
      if (!challenge?.bet?.after && askBet(m)) return;
      if (hinting === version) return;
      // The first try is theirs: nothing is said until something on the bench has moved.
      const untouched = state.key === null && challenge?.start && JSON.stringify(state.mine.map((p) => p.x)) === JSON.stringify(challenge.start.map((p) => p.x));
      if (untouched) return void advice.replaceChildren('Drag the lens and watch where the rays cross.');
      const tries = challenge?.blind ? 0 : misses;
      const focusing = result && needsFocus(m, result);
      const extra = [];
      let text = nextStep(m, result);
      if (focusing && tries >= 3) {
        // The direction first; the rule only after many misses.
        const rule = tries >= 8 && challenge.rule ? ` ${challenge.rule}` : '';
        text = `${text}${rule}`;
        if (advised?.version === version && advised.text) text = `${advised.text.way}${rule}`;
        if (asked === version && advised?.version === version) text = advised.text?.far ?? text;
        else if (advised?.version === version && advised.text?.far) extra.push(button('How far?', () => {
          asked = version;
          renderAdvice(m, result);
        }, 'hintnow'));
      }
      if (challenge && state.key === null && misses >= 6 && state.hints < challenge.hints.length) {
        extra.push(button('Hint?', () => {
          misses = 3;
          hinting = version;
          advice.replaceChildren(challenge.hints[state.hints]);
          state.hints++;
          renderHints();
        }, 'hintnow'));
      }
      advice.replaceChildren(h('span', {}, text), ...extra);
      if (focusing && tries >= 3 && advised?.version !== version) searchTimer = setTimeout(() => lookForFocus(m, result), 450);
    }

    // ---- predict first, then see ----
    let bet = saved?.bet ?? null;
    let told = null; // the reply to a prediction, shown until the bench changes
    function askBet(m) {
      const q = challenge?.bet;
      if (!q || state.key !== null || bet || (saved?.solved && !q.after) || q.when(m, scene().parts)) return false;
      advice.replaceChildren(h('span', {}, q.ask), ...q.options.map((label, pick) => h('button', { type: 'button', class: 'guess', onclick: () => {
        bet = { pick };
        saveProgress(id, { bet });
        renderBet();
        measure();
      } }, label)));
      return true;
    }
    const canSwap = () => ['L400', 'L50'].every((key) => state.mine.some((p) => p.key === key)) && !state.mine.some((p) => p.key === 'L100');
    /** Trade the +50 for the +100, with the eyepiece and eye where the new one needs them. */
    function swapEyepiece() {
      const front = state.mine.find((p) => p.key === 'L400');
      state.mine = state.mine.filter((p) => p.key !== 'L50' && p.key !== 'stop');
      state.mine.push({ ...PARTS.L100, key: 'L100', id: uid(), x: front.x + 500, y: 0, a: 0 });
      const eye = state.mine.find((p) => p.type === 'eye');
      if (eye) Object.assign(eye, { x: front.x + 589, y: 0, a: 0 });
      state.selected = null;
      changed();
      fit();
    }
    const verdict = (q) => `${bet.pick === q.answer ? 'You called it' : `Not quite: it’s “${q.options[q.answer]}”`}. ${q.why}`;
    function settleBet(m) {
      const q = challenge?.bet;
      if (!q || covered() || state.key !== null || !bet || bet.done || !q.when(m, scene().parts)) return;
      bet = { ...bet, done: true };
      saveProgress(id, { bet });
      renderBet();
      told = { version, text: verdict(q) };
      renderAdvice(m, judge(challenge, m));
    }
    function renderBet() {
      const q = challenge?.bet;
      betLine.hidden = !q || !bet;
      if (betLine.hidden) return;
      betLine.textContent = `You predicted “${q.options[bet.pick]}”. ` + (bet.done ? verdict(q) : 'Build it and see.');
    }

    // ---- how far off: trace the focusing lens at other positions ----
    let version = 0; // counts changes, so an old search is dropped
    let advised = null;
    let asked = -1; // the change for which “How far?” was pressed
    let searchTimer;
    let hinting = -1;
    let misses = 0;
    let most = 0; // most goals met at once so far
    const blurred = (m, result) => result.goals.some((g) => !g.ok && /^(sharp|crisp|spot)/.test(g.id)) || (m.eye?.blur ?? 0) > 100;
    const needsFocus = (m, result) => state.key === null && !result.solved && (m.eye || m.screen) && blurred(m, result) && !!focusLens(scene().parts);
    function lookForFocus(m, result) {
      const at = version;
      const sc = scene();
      const lens = focusLens(sc.parts);
      if (!lens) return;
      const search = shiftSearch(sc, lens, { grade: (measured) => judge(challenge, { ...measured, looks }).goals.filter((g) => g.ok).length });
      const slice = () => {
        if (at !== version) return;
        if (pointers.size) return void (searchTimer = setTimeout(slice, 200));
        const until = performance.now() + 14;
        while (performance.now() < until) {
          const step = search.next();
          if (step.done) return tell(step.value);
        }
        searchTimer = setTimeout(slice, 0);
      };
      const tell = (best) => {
        advised = { version: at, text: distance(best, lens, m, result) };
        renderAdvice(m, result);
      };
      slice();
    }
    /** Which way to go, and how far, only when the trace shows it really helps. */
    function distance(best, lens, m, result) {
      if (!best) return null;
      const name = `the ${labelOf(lens)} lens`;
      const ax = Math.cos((lens.a ?? 0) * RAD);
      const ay = Math.sin((lens.a ?? 0) * RAD);
      const upDown = Math.abs(ay) > Math.abs(ax);
      const way = upDown ? (best.dx * ay > 0 ? 'up' : 'down') : (best.dx * ax > 0 ? 'right' : 'left');
      const far = Math.abs(best.dx) < 3 ? Math.abs(best.dx).toFixed(1) : String(Math.round(Math.abs(best.dx)));
      const now = result.goals.filter((g) => g.ok).length;
      if (Math.abs(best.dx) >= 0.4 && best.passed > now) {
        return { way: `Try ${name} further ${way}.`, far: `Slide ${name} about ${far} mm ${way}${best.eyeToo ? ', moving your eye back too' : ''}.` };
      }
      const none = `No spot for ${name} finishes this. Change another part, or turn one round.`;
      return { way: none };
    }

    /** The first thing standing in the way: what the light is doing, and how far off the goal is. */
    function nextStep(m, result) {
      if (state.key !== null) return '';
      if (!state.mine.length) return free ? 'Add a part below, or load an example.' : 'Tap a part below to put it on the bench.';
      const sc = scene();
      const { parts } = sc;
      const has = (...types) => parts.some((p) => types.includes(p.type));
      const eye = has('eye');
      const screen = has('screen');
      if (!has('lens', 'curved', 'mirror')) return 'Now add a lens.';
      const viewer = parts.find((p) => p.type === 'eye' && !p.fixed);
      if (challenge && viewer && challenge.id !== 'newton' && challenge.id !== 'pocket' && challenge.id !== 'periscope'
        && parts.some((p) => p.type === 'lens' && (p.a ?? 0) % 180 === 0 && p.x > viewer.x)) return 'Your eye is in front of a lens. Look from behind the last one.';
      const glass = parts.filter((p) => p.type === 'lens' || p.type === 'curved');
      if (challenge && glass.length && glass.every((p) => p.f < 0)) {
        return challenge.id === 'magnifier' ? 'A hollow lens spreads light, so things look smaller. It can’t magnify.'
          : 'A hollow lens only spreads light. Something here has to bring it together.';
      }
      if (challenge && 'eye' in challenge.tray && !eye) return 'Now add your eye from the box.';
      if (free) {
        if (!eye && !screen) return 'Add your eye or a screen to see an image.';
        if (eye && !m.eye) return 'No light reaches your eye. Put it behind the last piece, facing it.';
        return m.eye?.blur > 100 ? 'Far out of focus.' : '';
      }
      const stuck = result.goals.find((g) => !g.ok);
      if (!stuck) return '';
      // A fault in the light's path comes first; then the goal that is still short.
      const soft = result.goals.find((g) => !g.ok && /^(sharp|crisp|spot)/.test(g.id));
      if (soft || !(m.eye || m.screen) || (m.eye?.blur ?? 0) > 60 || challenge.id === 'projector') {
        const fault = diagnose(challenge, sc, m);
        if (fault) return fault;
        if (soft) return `The focus is close, but the rays still smear: ${soft.value}, needs ${soft.want}. Outer rays and colors are the usual cause.`;
      }
      const object = challenge.sky === 'object';
      const limit = stuck.need ?? Number(stuck.id.replace(/^[a-z]+/, ''));
      const tooStrong = stuck.id === 'power' && Math.abs(m.eye?.mag ?? 0) > limit;
      const words = {
        power: `${stuck.value}, needs ${limit}×. ${tooStrong ? 'Too strong.' : ''} What sets the ${object ? 'size' : 'power'}?`,
        upright: 'The view is upside down. Where does the light cross over?',
        gain: `${stuck.value} more light so far, needs ${limit}×. What decides how much light gets in?`,
        short: `${Math.max(1, Math.ceil(m.size.length - limit))} mm too long. Can the path be folded, or the lenses shorter?`,
        clean: `Color fringes are ${stuck.value}, need ${limit}′ or less. Which glass spreads color more?`,
        field: `${stuck.value} of sky in view, needs ${limit}°.`,
        beam: `Catching ${stuck.value} of light, needs 40 mm. What limits the beam?`,
        size: `The picture is ${stuck.value}, needs 2.8×. Where must the lens be for a bigger one?`,
      };
      return words[stuck.id.replace(/[0-9.]+$/, '')] ?? stuck.label;
    }

    function renderReadout(m, sc) {
      const rows = [];
      const add = (k, v) => rows.push(h('div', {}, h('dt', {}, k), h('dd', {}, v)));
      const e = m.eye;
      if (e) {
        add('Magnifies', e.mag == null ? '–' : `${Math.abs(e.mag).toFixed(1)}×${Math.abs(e.mag) > 0.05 ? (e.mag > 0 ? ' upright' : ' upside down') : ''}`);
        add('Blur', e.blur > 200 ? 'very high' : `${e.blur.toFixed(1)}′`);
        add('Color fringe', `${e.fringe.toFixed(1)}′`);
        if (e.gain != null) {
          add('Light', `${e.gain < 10 ? e.gain.toFixed(1) : Math.round(e.gain)}× bare eye`);
          const opening = 6 * Math.sqrt(e.gain); // mm of beam that reaches the pupil
          add('Finest detail possible', `${(138 / Math.max(1, opening)).toFixed(1)}″`);
        }
        if (e.field != null) add('Sky in view', `${(e.field * 2).toFixed(1)}°`);
      }
      if (m.screen) {
        add(m.screen.mag != null ? 'Smear on screen' : 'Spot on screen', `${m.screen.width.toFixed(2)} mm`);
        if (m.screen.mag != null) add('Picture', `${Math.abs(m.screen.mag).toFixed(1)}× ${m.screen.mag > 0 ? 'upright' : 'upside down'}`);
      }
      if (m.size.length) add('Optics length', `${Math.round(m.size.length)} mm`);
      readout.replaceChildren(...rows);
      const glass = sc.parts.filter((p) => p.type === 'lens');
      const overlap = glass.some((a, i) => glass.slice(i + 1).some((b) => {
        const ga = lensShape(a);
        const gb = lensShape(b);
        return Math.abs(a.x - b.x) < (ga.t + gb.t) / 2 - 0.2 && Math.abs(a.y - b.y) < ga.h + gb.h;
      }));
      warning.hidden = !overlap;
      warning.textContent = overlap ? 'Two pieces of glass are inside each other. Move them apart for true results.' : '';
    }

    let wasSolved = false;
    let first = true;
    let lastOk = 0;
    function renderGoals(m) {
      const result = judge(challenge, m);
      if (covered()) {
        goalList.replaceChildren(...[...result.goals, ...result.bonus].map((g) => h('li', {}, h('span', { 'aria-hidden': 'true' }, '○'), h('span', {}, g.label), h('span', { class: 'value' }, '?'))));
        found.hidden = true;
        first = false;
        wasSolved = false;
        return;
      }
      const saved = progressOf(challenge.id);
      const ok = result.goals.filter((g) => g.ok).length + result.bonus.filter((g) => g.ok).length;
      if (!first && ok > lastOk && state.key === null) {
        navigator.vibrate?.(result.solved ? [30, 50, 60] : 15);
        benchBox.classList.remove('burst');
        void benchBox.offsetWidth; // start the glow again
        benchBox.classList.add('burst');
      }
      lastOk = ok;
      if (state.key === null && ok > most) {
        most = ok;
        misses = 0;
      }
      const earned = new Set(saved?.earned ?? []);
      const item = (g, extra) => h('li', { class: g.ok ? 'ok' : extra && earned.has(g.id) ? 'had' : '' },
        h('span', { 'aria-hidden': 'true' }, g.ok ? '✓' : extra ? '☆' : '○'),
        h('span', {}, g.label, extra && !g.ok && earned.has(g.id) ? ' (earned)' : ''),
        h('span', { class: 'value' }, g.value));
      goalList.replaceChildren(
        ...result.goals.map((g) => item(g, false)),
        h('li', { class: 'sub' }, 'Extra stars (some pull against each other)'),
        ...result.bonus.map((g) => item(g, true)));

      // Looking at an answer earns nothing.
      if (state.key !== null) {
        found.hidden = true;
        return;
      }

      if (result.solved) {
        const now = result.bonus.filter((b) => b.ok).map((b) => b.id);
        const fresh = now.filter((b) => !earned.has(b));
        if (!saved?.solved || fresh.length) saveProgress(challenge.id, { solved: true, earned: [...earned, ...fresh] });
        // The status line and the glow say it's solved; a pop-up would cover the story.
        if (!first && wasSolved && fresh.length) toast('Extra star ★');
      }
      wasSolved = result.solved;
      first = false;

      const done = result.solved || !!saved?.solved;
      if (done && !unlocked) {
        unlocked = true;
        renderTray();
      }
      found.hidden = !done;
      if (done) {
        found.replaceChildren(
          h('h3', {}, 'What you just found'),
          result.solved && yours(challenge, scene().parts, m) ? h('p', { class: 'yours' }, yours(challenge, scene().parts, m)) : '',
          h('p', {}, challenge.found),
          challenge.foundExtra && starsOf(challenge) > 1 ? h('p', {}, challenge.foundExtra) : '',
          challenge.extra ? h('p', {}, h('b', {}, 'New in your box: '), 'try the flat-backed +200 both ways round for a much smaller dot.') : '',
          h('button', { type: 'button', onclick: () => copyResult() }, 'Copy my result'),
          next ? h('button', { type: 'button', class: 'primary', onclick: () => open(next.id) }, `Next: ${next.name}`)
            : h('button', { type: 'button', class: 'primary', onclick: () => open('free') }, 'Go to the free bench'));
      }
    }

    function copyResult() {
      const got = starsOf(challenge);
      const text = `Lens Bench · ${challenge.name}: ${reading || 'solved'} ${stars(got, 1 + challenge.bonus.length)}`;
      const show = () => toast(text);
      if (navigator.clipboard) navigator.clipboard.writeText(text).then(() => toast('Copied'), show);
      else show();
    }

    function renderHints() {
      hintBox.replaceChildren(
        ...challenge.hints.slice(0, state.hints).map((t) => h('p', { class: 'hint' }, t)),
        state.hints < challenge.hints.length ? h('button', { type: 'button', class: 'quiet', onclick: () => {
          state.hints++;
          renderHints();
        } }, `Hint ${state.hints + 1} of ${challenge.hints.length}`) : '');
    }

    let saveTimer;
    function save() {
      clearTimeout(saveTimer);
      saveTimer = null;
      return saveProgress(id, { layout: copy(state.own ?? state.mine), sky: state.sky });
    }
    const snapshot = () => JSON.stringify({ mine: state.mine, sky: state.sky });
    const past = [snapshot()];
    let stepTimer;
    const canUndo = () => (undoButton.disabled = state.key !== null || (past.length < 2 && snapshot() === past[0]));
    function commit() {
      clearTimeout(stepTimer);
      // A drag is one step, however long it pauses.
      if (pointers.size) return void (stepTimer = setTimeout(commit, 300));
      const now = state.key === null && snapshot();
      if (!now || now === past.at(-1)) return;
      past.push(now);
      if (past.length > 60) past.shift();
      misses++;
      if (state.measured) renderLive(state.measured);
    }
    function undo() {
      if (state.key !== null) return;
      clearTimeout(stepTimer);
      if (snapshot() === past.at(-1) && past.length > 1) past.pop();
      const back = JSON.parse(past.at(-1));
      state.mine = back.mine;
      state.sky = back.sky;
      if (!selected()) state.selected = null;
      const sky = panel.querySelector('.freetools select');
      if (sky) sky.value = state.sky;
      hideToast();
      changed();
    }

    function changed() {
      version++;
      looking = false;
      clearTimeout(searchTimer);
      if (state.key === null) {
        clearTimeout(stepTimer);
        stepTimer = setTimeout(commit, 450);
      }
      canUndo();
      renderTray();
      renderInspector();
      renderKey();
      paint();
      measureSoon();
      clearTimeout(saveTimer);
      // Nothing done to an answer is saved.
      if (state.key === null) saveTimer = setTimeout(save, 700);
      else saveTimer = null;
    }

    // ---- pointer: drag parts, turn them, pan and pinch ----
    const pointers = new Map();
    let drag = null;
    const at = (e) => {
      const r = canvas.getBoundingClientRect();
      return [e.clientX - r.left, e.clientY - r.top, r.width, r.height];
    };
    function partAt(px, py, w, ht) {
      const S = project(state.view, w, ht);
      let best = null;
      let near = 24;
      for (const p of scene().parts.filter((q) => !q.fixed)) {
        const half = p.type === 'object' ? Math.max(p.h / 2, 13 / state.view.scale) : halfOf(p);
        const a = S(...toWorld(p, 0, -half));
        const b = S(...toWorld(p, 0, half));
        const len = (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2;
        const t = len ? Math.max(0, Math.min(1, ((px - a[0]) * (b[0] - a[0]) + (py - a[1]) * (b[1] - a[1])) / len)) : 0;
        const d = Math.hypot(px - a[0] - t * (b[0] - a[0]), py - a[1] - t * (b[1] - a[1]));
        if (d < near) {
          best = p;
          near = d;
        }
      }
      return best;
    }

    canvas.addEventListener('pointerdown', (e) => {
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch { /* a synthetic event has no pointer to capture */ }
      const [px, py, w, ht] = at(e);
      pointers.set(e.pointerId, [px, py]);
      live.style.height = `${live.getBoundingClientRect().height}px`;
      if (pointers.size > 1) {
        drag = { kind: 'pinch' };
        return;
      }
      const sel = selected();
      if (sel) {
        const [hx, hy, side] = handleAt(state.view, w, ht, sel);
        if (Math.hypot(px - hx, py - hy) < 22) {
          drag = { kind: 'turn', part: sel, side };
          return;
        }
      }
      const part = partAt(px, py, w, ht);
      if (part) {
        const [x, y] = unproject(state.view, w, ht)(px, py);
        state.selected = part.id;
        drag = { kind: 'move', part, dx: part.x - x, dy: part.y - y, y: part.y, px, py, moved: false };
        renderInspector();
        paint();
      } else drag = { kind: 'pan', px, py, view: state.view, moved: false };
    });

    canvas.addEventListener('pointermove', (e) => {
      if (!pointers.has(e.pointerId) || !drag) return;
      const [px, py, w, ht] = at(e);
      const before = [...pointers.values()];
      pointers.set(e.pointerId, [px, py]);
      if (drag.kind === 'pinch') {
        const after = [...pointers.values()];
        if (after.length < 2) return;
        const gap = (p) => Math.hypot(p[0][0] - p[1][0], p[0][1] - p[1][1]) || 1;
        const mid = (p) => [(p[0][0] + p[1][0]) / 2, (p[0][1] + p[1][1]) / 2];
        const m0 = mid(before);
        const m1 = mid(after);
        state.view = { ...state.view, cx: state.view.cx - (m1[0] - m0[0]) / state.view.scale, cy: state.view.cy + (m1[1] - m0[1]) / (state.view.scale * state.view.stretch) };
        zoom(gap(after) / gap(before), m1[0], m1[1]);
        return;
      }
      if (drag.kind !== 'turn' && !drag.moved && Math.hypot(px - drag.px, py - drag.py) < 4) return;
      drag.moved = true;
      if (drag.kind === 'pan') {
        state.view = { ...drag.view, cx: drag.view.cx - (px - drag.px) / drag.view.scale, cy: drag.view.cy + (py - drag.py) / (drag.view.scale * drag.view.stretch) };
        paint();
        return;
      }
      const [x, y] = unproject(state.view, w, ht)(px, py);
      const p = drag.part;
      if (drag.kind === 'move') {
        p.x = Math.round(x + drag.dx);
        // A sideways drag stays level: it leaves its height only on a clear pull up or down.
        drag.free ||= Math.abs(py - drag.py) > 18;
        p.y = drag.free ? Math.round(y + drag.dy) : drag.y;
        // Sticks to the axis, which is where most things belong.
        if (Math.abs(p.y) * state.view.scale * state.view.stretch < 9) p.y = 0;
      } else {
        let a = (Math.atan2(y - p.y, x - p.x) * 180) / Math.PI - 90 * drag.side;
        a = ((Math.round(a) % 360) + 360) % 360;
        const snap = Math.round(a / 45) * 45;
        if (Math.abs(a - snap) <= 4) a = snap % 360;
        p.a = a;
      }
      changed();
    });

    const lift = (e) => {
      pointers.delete(e.pointerId);
      if (drag?.kind === 'pan' && !drag.moved && state.selected) {
        state.selected = null;
        renderInspector();
        paint();
      }
      if (!pointers.size) {
        drag = null;
        live.style.height = '';
      } else drag = { kind: 'pinch' };
    };
    canvas.addEventListener('pointerup', lift);
    canvas.addEventListener('pointercancel', lift);
    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      const [px, py] = at(e);
      zoom(Math.exp(-e.deltaY * 0.0015), px, py);
    }, { passive: false });

    const keys = (e) => {
      if (/INPUT|SELECT|TEXTAREA/.test(document.activeElement?.tagName ?? '')) return;
      if (e.key.toLowerCase() === 'z' && (e.ctrlKey || e.metaKey)) return e.preventDefault(), undo();
      if (!selected()) return;
      const moves = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };
      if (moves[e.key]) nudge(...moves[e.key]);
      else if (e.key === 'r') turn(e.shiftKey ? -1 : 1);
      else if (e.key === 'Delete' || e.key === 'Backspace') remove(selected());
      else return;
      e.preventDefault();
    };
    addEventListener('keydown', keys);

    let wide = 0;
    const resize = () => {
      const { width } = canvas.getBoundingClientRect();
      // Folding or turning the phone changes the width a lot: frame the bench again.
      if (state.view && wide && Math.abs(width - wide) > 80) fit();
      else paint();
      wide = width;
      measureSoon();
    };
    addEventListener('resize', resize);
    const watch = globalThis.ResizeObserver && new ResizeObserver(() => state.view && paint());
    watch?.observe(benchBox);
    const leaving = () => document.visibilityState === 'hidden' && saveTimer && save();
    document.addEventListener('visibilitychange', leaving);

    if (challenge) renderHints();
    renderBet();
    renderTray();
    requestAnimationFrame(() => {
      fit();
      measure();
    });

    return {
      close() {
        clearTimeout(measureTimer);
        clearTimeout(searchTimer);
        clearTimeout(stepTimer);
        version++;
        cancelAnimationFrame(painting);
        if (saveTimer) save();
        removeEventListener('keydown', keys);
        removeEventListener('resize', resize);
        watch?.disconnect();
        document.removeEventListener('visibilitychange', leaving);
      },
      // Another device changed something: refresh what depends on saved progress.
      refresh() {
        if (state.measured && challenge) renderGoals(state.measured);
      },
    };
  }

  onChange(store, ({ source } = {}) => {
    if (!route) renderHome();
    else if (source !== 'local') bench?.refresh();
  });
  // Anyone who has not seen the walkthrough starts in it, earlier work or not.
  const startAt = () => {
    if (!progressOf('walk')) return 'learn';
    const last = progressOf('last')?.bench;
    return last === 'learn' || last === 'free' || challengeById(last) ? last : null;
  };
  show(fromHash() ?? startAt());
}
