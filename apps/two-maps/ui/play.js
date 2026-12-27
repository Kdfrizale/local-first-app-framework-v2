// One temple, one player's map: draw a route, mark what you are told, set out.
import { h } from '../lib/ui.js';
import { compile, run, startState, neighbour, ORANGE, BLUE, BOTH, WAIT } from '../core/rules.js';
import { viewOf } from '../core/prove.js';
import { beliefOf, scoreMarks, whatToAsk, sealOf, SEALS, causeOf, whatMattered, placeName } from '../core/coach.js';
import { CHAPTERS } from '../core/recipes.js';
import { makeBoard, icon, nameOf, SIDE, LETTERS, RULES, squareName, stepToward, s } from './draw.js';
import { finaleSheet } from './story.js';
import { sheet } from './sheet.js';

const ARROW = ['M12 5l7 8H5z', 'M19 12l-8 7V5z', 'M12 19l-7-8h14z', 'M5 12l8-7v14z'];
const arrow = (dir) => s('svg', { viewBox: '0 0 24 24', class: 'arrow', 'aria-hidden': 'true' }, s('path', { d: ARROW[dir] }));

const buzz = (pattern) => navigator.vibrate?.(pattern);
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export function playPage(ctx, game, mode) {
  const { puzzle, code, warmup } = game;
  const passing = mode === 'pass';
  const saved = warmup ? {} : ctx.session(code);
  let who = passing ? saved.who ?? ORANGE : Number(mode);
  const plan = saved.plan ?? [];
  const pins = saved.pins ?? [[], []];
  let tries = saved.tries ?? 0;
  let covered = passing;
  let marking = false;
  let tool = null;
  let busy = false;
  let stop = null;
  let outcome = null; // a hint, until the route changes
  let fail = null; // the last expedition, until the route changes
  let proposal = saved.proposal ?? null; // one phone: who asked the other to check this route
  const real = compile(puzzle);
  const keep = () => warmup || ctx.keepSession(code, { who, plan, pins, tries, mode, proposal, read: saved.read, shown: saved.shown });
  let ask = null; // a square worth asking the partner about
  let anchor = null; // first end of a ghost's walk being marked
  // The first temple of a chapter says what to practise, until it is put away.
  const chapter = CHAPTERS.find((c) => c.id === game.level?.chapter);
  let lesson = chapter && code.endsWith('-1') && !saved.read ? chapter.lesson : null;
  let told = false; // warm-up: has the partner spoken yet?
  let hinted = false;
  // Things in this temple that this player has not met before.
  const fresh = warmup ? [] : [...new Set(puzzle.items.map((i) => (i.t === 'door' || i.t === 'gate' ? { door: 'key', gate: 'lever' }[i.t] : i.t)))]
    .filter((t) => RULES[t] && !ctx.seen().includes(t)).slice(0, 3); // never a wall of labels

  const root = h('div', { class: 'play' });
  const last = game.level?.id === ctx.levels.at(-1).id; // the top of the stairs opens on the sun
  let board;

  const turnOf = () => (who === BLUE ? puzzle.turn : 0);
  const mine = () => viewOf(puzzle, who);
  /** What the planning preview believes: your map plus your marks. */
  const belief = () => compile(beliefOf(puzzle, who, pins[who]), { lenient: true });
  const preview = () => {
    const world = belief();
    const result = run(world, plan);
    const route = [world.start];
    for (const st of result.steps) route.push(...st.path);
    return { world, result, route, end: route.at(-1) };
  };

  function says({ result, end }) {
    const by = pins[who].length ? 'By your map and marks' : 'By your map';
    const n = result.at + 1;
    if (!plan.length) return ['', warmup ? 'That is you two. Drag to the stairs.' : who === ORANGE || puzzle.turn === 0 ? 'Drag your explorers, or tap the arrows.' : 'Your map may be turned. Check where north is.'];
    if (result.out === 'win') return ['good', `${by}, step ${n} reaches the stairs.`];
    if (result.out === 'blocked') return ['bad', `${by}, step ${n} ${result.why === 'edge' ? 'walks off the map' : `runs into a ${result.why}`}.`];
    if (result.out === 'fell') return ['bad', `${by}, step ${n} falls into a pit.`];
    if (result.out === 'caught') return ['bad', `${by}, step ${n} meets the ghost.`];
    return ['', puzzle.labels ? `${by}, you end on ${squareName(puzzle.w, end)}.` : `${by}, you end where your explorers are now.`];
  }

  // ---- changing the route -------------------------------------------------

  function add(move) {
    if (busy) return;
    if (plan.length >= puzzle.budget) return ctx.toast(`Only ${puzzle.budget} steps are allowed.`);
    plan.push(move);
    stop = outcome = ask = fail = null;
    keep();
    update();
  }

  function undo() {
    if (busy || !plan.length) return;
    plan.pop();
    stop = outcome = ask = fail = null;
    keep();
    update();
  }

  function draw(square) {
    if (busy) return;
    if (marking) return mark(square);
    let now = preview();
    if (square === now.end) return;
    const dir = stepToward(puzzle.w, puzzle.h, now.end, square);
    if (dir === undefined) return ctx.toast('Tap a square in line with the end of your route.');
    if (now.result.out !== 'short') return ctx.toast('Your route already stops before that. Undo a step first.');
    const wanted = () => stepToward(puzzle.w, puzzle.h, now.end, square) === dir;
    while (plan.length < puzzle.budget && wanted()) {
      plan.push(dir);
      now = preview();
      if (now.result.out === 'blocked') {
        plan.pop();
        ctx.toast('Something on your map is in the way.');
        break;
      }
      if (now.result.out !== 'short') break;
    }
    stop = outcome = ask = fail = null;
    keep();
    update();
  }

  function mark(at) {
    if (!tool) return;
    const list = pins[who];
    const room = game.satchel?.[who];
    const full = () => room && list.length >= room && (ctx.toast(`Your satchel holds ${room} marks. Erase one, or ask a better question.`), true);
    const changed = () => {
      stop = outcome = ask = fail = null;
      keep();
      update();
    };
    const walk = list.findIndex((m) => m.t === 'ghost' && m.path.includes(at));
    if (tool.t === 'ghost') {
      // Two taps: one end of its walk, then the other.
      if (anchor === null) {
        if (walk >= 0) {
          list.splice(walk, 1);
          return changed();
        }
        anchor = at;
        return update();
      }
      const path = straight(anchor, at);
      anchor = null;
      if (!path) ctx.toast('A ghost walks a straight line of 2 to 5 squares. Tap one end, then the other.');
      else if (!full()) list.push({ t: 'ghost', at: path[0], path, who });
      return changed();
    }
    if (mine().items.some((i) => i.at === at && i.t !== 'ghost')) return ctx.toast('Your own map already shows what is there.');
    const n = list.findIndex((m) => m.at === at && m.t !== 'ghost');
    if (tool.t === 'erase') {
      if (n >= 0) list.splice(n, 1);
      else if (walk >= 0) list.splice(walk, 1);
      return changed();
    }
    const same = n >= 0 && list[n].t === tool.t && list[n].k === tool.k;
    if (n < 0 && full()) return;
    if (n >= 0) list.splice(n, 1);
    if (!same) list.push({ ...tool, at, who });
    if (warmup && list.some((m) => m.t === game.says.t && m.at === game.says.at)) {
      marking = false;
      plan.length = 0;
    }
    changed();
  }

  function straight(a, b) {
    const { w } = puzzle;
    const [ax, ay, bx, by] = [a % w, (a / w) | 0, b % w, (b / w) | 0];
    const length = Math.abs(ax - bx) + Math.abs(ay - by) + 1;
    if (a === b || length > 5 || (ax !== bx && ay !== by)) return null;
    return Array.from({ length }, (_, i) => Math.min(a, b) + i * (ax === bx ? w : 1));
  }

  /** Dragging across the map draws the route; dragging back rubs it out. */
  let dragging = null;
  let dragged = false;
  const squareAt = (e) => {
    const hit = document.elementFromPoint(e.clientX, e.clientY)?.closest?.('.hit');
    return hit && board.el.contains(hit) ? Number(hit.dataset.at) : null;
  };
  function drag(el) {
    el.addEventListener('pointerdown', (e) => {
      dragged = false;
      dragging = marking || busy ? null : squareAt(e);
    });
    el.addEventListener('pointermove', (e) => {
      if (dragging === null) return;
      const at = squareAt(e);
      if (at === null || at === dragging) return;
      dragging = at;
      dragged = true;
      const before = run(belief(), plan.slice(0, -1));
      const back = before.steps.length ? before.steps.at(-1).state.at : real.start;
      if (plan.length && at === back && before.out === 'short') undo();
      else if (stepToward(puzzle.w, puzzle.h, preview().end, at) !== undefined) draw(at);
    });
    for (const type of ['pointerup', 'pointercancel']) el.addEventListener(type, () => (dragging = null));
  }

  // ---- setting out ----------------------------------------------------------

  const partnerOf = () => SIDE[1 - who];
  /** One phone: the other player has been asked to check this very route. */
  const asked = () => proposal !== null && proposal.by !== who && proposal.key === plan.join('');

  /** Both players have to hold the same route before anyone walks it. */
  function agree() {
    if (busy || !plan.length) return;
    if (warmup) return go();
    if (passing) {
      if (asked()) return go();
      proposal = { by: who, key: plan.join('') };
      return handOver();
    }
    sealSheet();
  }

  function handOver() {
    who = 1 - who;
    covered = true;
    stop = outcome = ask = null;
    tool = null;
    marking = false;
    keep();
    build();
  }

  function sealSheet() {
    const sign = (n) => h('span', { class: 'sign' }, icon(SEALS[n][0], SEALS[n][1]), h('b', {}, SEALS[n][2]));
    const theirs = sealOf(code, plan, 1 - who);
    let picked = [];
    const chosen = h('p', { class: 'chosen', role: 'status' });
    const keys = h('div', { class: 'signs' }, ...SEALS.map(([t, k, name], n) =>
      h('button', { type: 'button', 'data-sign': String(n), onclick: () => choose(n) }, icon(t, k), h('span', {}, name))));
    function choose(n) {
      picked.push(n);
      chosen.replaceChildren(...picked.map(sign));
      if (picked.length < 2) return;
      if (picked[0] === theirs[0] && picked[1] === theirs[1]) {
        d.close();
        go();
        return;
      }
      picked = [];
      chosen.textContent = `That is not ${partnerOf()}’s seal for this route. Read both routes aloud, step by step.`;
    }
    const d = sheet(
      'Agree the route',
      h('header', {}, h('h2', { tabindex: -1 }, 'Agree the route'), h('button', { type: 'button', class: 'quiet', onclick: () => d.close() }, 'Change it')),
      h('p', { class: 'spoken' }, plan.map((m) => (m === WAIT ? 'wait' : LETTERS[m])).join(' ')),
      h('div', { class: 'sealing' },
      h('p', {}, `Read your seal to ${partnerOf()}:`),
      h('p', { class: 'mine', 'data-seal': sealOf(code, plan, who).join('') }, ...sealOf(code, plan, who).map(sign)),
      h('p', {}, `Then tap the seal ${partnerOf()} reads to you. It only fits if your routes match.`),
      keys,
      chosen,
      h('button', { type: 'button', class: 'quiet', onclick: () => { d.close(); ctx.go(`play/${code}/pass`); } }, 'Only one phone? Pass it between you'),
      ),
    );
  }

  async function go() {
    if (busy || !plan.length) return;
    busy = true;
    stop = outcome = ask = fail = null;
    proposal = null;
    tries++;
    keep();
    update();
    const result = run(real, plan);
    const cause = causeOf(puzzle, plan, result);
    const seen = warmup || result.out === 'win' || cause.who === BOTH || cause.who === who;
    const route = [real.start];
    if (!seen) {
      // The news is on the other map: nothing is walked here.
      root.classList.add('dark');
      await new Promise((done) => setTimeout(done, calm() ? 0 : 900));
      if (!root.isConnected) return;
      root.classList.remove('dark');
      busy = false;
      ctx.see(fresh);
      return failed(result, cause);
    }
    // Redraw each step with only what this map may know: its own stones, the
    // gates, and the time, so the ghost walks too.
    const view = mine();
    board.draw({ items: view.items, state: startState(compile(view)), pins: pins[who] });
    board.move(real.start, true);
    let stones = compile(view).stones;
    for (const st of result.steps) {
      const pushed = st.pushed;
      if (pushed && stones.includes(pushed.way[0])) {
        stones = stones.filter((at) => at !== pushed.way[0]);
        if (!pushed.sank) stones = [...stones, pushed.way.at(-1)];
      }
      board.draw({ items: view.items, state: { ...st.state, stones }, pins: pins[who] });
        if (!st.path.length) await new Promise((done) => setTimeout(done, calm() ? 0 : 260));
      for (const at of st.path) {
        await new Promise((done) => setTimeout(done, calm() ? 0 : st.path.length > 1 ? 130 : 260));
        if (!root.isConnected) return;
        route.push(at);
        board.move(at);
      }
    }
    await new Promise((done) => setTimeout(done, calm() ? 0 : 250));
    if (!root.isConnected) return;
    busy = false;
    ctx.see(fresh);
    if (result.out === 'win') {
      board.celebrate(route.at(-1));
      busy = true;
      await new Promise((done) => setTimeout(done, calm() ? 0 : 650));
      if (!root.isConnected) return;
      busy = false;
      won(result);
    } else failed(result, cause);
  }

  function failed(result, cause) {
    buzz([60, 60, 120]);
    fail = { result, cause };
    if (warmup && !told) {
      told = marking = true;
      tool = { t: game.says.t };
    }
    update();
  }

  /** What this player is told, and the square marked on their map, after a failure. */
  function news_of({ result, cause }) {
    const n = result.at + 1;
    const partner = partnerOf();
    const spot = cause.at === undefined || cause.at < 0 ? '' : ` on ${placeName(puzzle, cause.at)}`;
    if (result.out === 'short') {
      const chest = beliefOf(puzzle, who, pins[who]).items.find((i) => i.t === 'chest')?.at;
      if (chest === undefined) return { text: `The route ran out. Ask ${partner} where the stairs are.` };
      const end = result.state.at;
      const away = Math.abs((chest % puzzle.w) - (end % puzzle.w)) + Math.abs(((chest / puzzle.w) | 0) - ((end / puzzle.w) | 0));
      return { text: `The route ran out ${away} square${away === 1 ? '' : 's'} from the stairs.` };
    }
    if (result.why === 'edge') return { text: `Step ${n} walked off the map.` };
    if (warmup) return { text: `Step ${n}: something only Blue can see.`, stop: cause.at };
    // Not on this map: which step it was is for the other player to say.
    if (cause.who !== BOTH && cause.who !== who) {
      return { text: `Something on ${partner}’s map stopped you. Ask: which step, and what?`, unknown: true };
    }
    const thing = cause.item ? nameOf(cause.item.t, cause.item.k).toLowerCase() : 'map';
    const text = result.why === 'door' ? `Step ${n}: your ${thing}${spot} is locked. Ask ${partner} where the key is.`
      : result.why === 'gate' ? `Step ${n}: your gate${spot} is shut. Ask ${partner} about the lever.`
        : result.why === 'ghost' ? `Step ${n}: your ghost caught you both. Tell ${partner} where it walks.`
          : result.why === 'stone' ? `Step ${n}: a stone would not budge, and your map shows why. Tell ${partner}.`
            : `Step ${n}: your ${thing}${spot} stopped you both. Tell ${partner}.`;
    return { text, stop: cause.at };
  }

  /** After three tries: what to talk about next, without saying what is there. */
  function hint() {
    const next = whatToAsk(puzzle, who, pins[who]);
    const partner = SIDE[1 - who];
    const at = next.at === undefined ? '' : puzzle.labels ? squareName(puzzle.w, next.at) : 'the ringed square';
    ask = next.at ?? null;
    stop = fail = null;
    hinted = true;
    outcome = {
      chest: `Ask ${partner} where the stairs are.`,
      lever: `Ask ${partner} where the lever is.`,
      ghost: `Ask ${partner} where their ghost walks.`,
      key: `Ask ${partner} where the ${next.k ? 'moon' : 'sun'} key is.`,
      square: `Ask ${partner} what is on ${at}.`,
      check: `Check ${at} with ${partner}: that mark is wrong.`,
      nothing: 'Your map and marks are enough. Find the way.',
    }[next.ask];
    update();
  }

  function won(result) {
    buzz([40, 40, 40, 40, 160]);
    if (warmup) return warmedUp();
    ctx.played(code);
    const steps = result.at + 1;
    const par = game.par ?? ctx.par(puzzle);
    const stars = saved.shown ? 0 : 1 + (tries === 1 ? 1 : 0) + (steps <= par ? 1 : 0);
    // Did this room finish a floor, or the whole climb? Say so only the first time.
    const solved = ctx.solved();
    const fresh = !solved[code] && ctx.levels.some((l) => l.id === code);
    const done = (l) => l.id === code || solved[l.id];
    const out = fresh && ctx.levels.every(done);
    const cleared = (id) => ctx.levels.every((l) => l.chapter !== id || done(l));
    const climbed = fresh && !out && cleared(game.level.chapter)
      ? `Floor ${CHAPTERS.findIndex((c) => c.id === game.level.chapter) + 1} climbed! ${CHAPTERS.filter((c) => !cleared(c.id)).length} to go.`
      : null;
    ctx.record(code, { stars, steps, title: game.title });
    ctx.keepSession(code, null);
    reveal(result, stars, steps, par, climbed);
    if (out) finaleSheet();
  }

  function warmedUp() {
    const d = sheet(
      'Warm-up done',
      h('h2', { tabindex: -1 }, 'That is the whole game'),
      h('p', {}, told ? 'Your map looked clear. It took your partner’s words to see the wall.' : 'You found a way round. There was a wall on C2 that only Blue could see.'),
      h('button', { type: 'button', class: 'primary', onclick: () => { d.close(); ctx.go('level/1-1'); } }, 'Play room 1-1 with someone'),
      h('button', { type: 'button', class: 'tonal', onclick: () => { d.close(); ctx.go(''); } }, 'All floors'),
    );
  }

  /** How the words arrived: each wrong mark, and the kind of slip it was. */
  function markReport(owner) {
    const { total, right, misses } = scoreMarks(puzzle, owner, pins[owner]);
    if (!total) return null;
    const sq = (at) => placeName(puzzle, at);
    const why = (m) => ({
      close: `one square off, it was on ${sq(m.at)}`,
      swapped: `column and row swapped, it was on ${sq(m.at)}`,
      turned: `the turned map got you, it was on ${sq(m.at)}`,
      mirrored: `mirrored, it was on ${sq(m.at)}`,
      off: `${m.by} squares off, it was on ${sq(m.at)}`,
      none: 'there was none',
    })[m.how];
    return h('div', { class: 'report' },
      h('p', {}, h('b', {}, passing ? `${SIDE[owner]}’s marks: ` : 'Your marks: '), `${right} of ${total} true.`),
      ...misses.slice(0, 3).map((m) => h('p', { class: 'muted' }, `${nameOf(m.pin.t, m.pin.k)} on ${sq(m.pin.at)}: ${why(m)}.`)));
  }

  /** Both maps in one, with the route that was walked. */
  function reveal(result, stars, steps, par, climbed) {
    const both = makeBoard({ w: puzzle.w, h: puzzle.h, last });
    const route = [real.start];
    for (const st of result?.steps ?? []) route.push(...st.path);
    const state = startState(real);
    const owners = passing ? [ORANGE, BLUE] : [who];
    const misses = owners.flatMap((o) => scoreMarks(puzzle, o, pins[o]).misses);
    const wrong = misses.map((m) => m.pin);
    const arrows = misses.filter((m) => m.at !== undefined).map((m) => [m.pin.at, m.at]);
    both.draw({ items: puzzle.items, state, route, pins: wrong, wrong, arrows });
    both.move(real.start, true); // leaves the goal in sight at the end of the route
    const next = ctx.next(code);
    // One thing to do differently next time, from the first slip.
    const advice = {
      close: 'Next time, have your partner read each square back before they mark it.',
      swapped: 'Next time, say the column letter first, then the row number.',
      turned: 'Next time, speak in north, east, south and west. “Up” differs between your maps.',
      mirrored: 'Next time, name a landmark first, then count from it.',
      off: 'Next time, have your partner read each square back before they mark it.',
      none: 'Next time, say whose map a thing is on before you mark it.',
    }[misses[0]?.how];
    const key = whatMattered(puzzle).map((m) => `${SIDE[m.who]}’s ${nameOf(m.item.t, m.item.k).toLowerCase()} ${m.item.t === 'ghost' ? 'walking from' : 'on'} ${placeName(puzzle, m.item.at)}`);
    const d = sheet(
      'Both maps',
      h('header', {}, h('h2', { tabindex: -1 }, result ? 'You found it together' : 'Both maps'), h('button', { type: 'button', class: 'quiet', onclick: () => d.close() }, 'Close')),
      result ? h('p', { class: 'stars big', 'aria-label': `${stars} of 3 stars` }, '★'.repeat(stars) + '☆'.repeat(3 - stars)) : false,
      climbed ? h('p', { class: 'climbed' }, climbed) : false,
      ...owners.map(markReport).filter(Boolean),
      advice ? h('p', { class: 'advice' }, advice) : false,
      key.length ? h('p', {}, h('b', {}, 'Worth saying first: '), `${key.join(' and ')}.`) : false,
      h('div', { class: 'both' }, both.el),
      h('p', { class: 'legend' }, h('span', { class: 'chip-side orange' }, 'Orange'), h('span', { class: 'chip-side blue' }, 'Blue')),
      result
        ? h('p', { class: 'muted' }, `${steps} steps, the shortest possible is ${par}. ${tries === 1 ? 'First expedition!' : `${tries} expeditions.`}`)
        : h('p', { class: 'muted' }, 'No stars for this one now, but you can still walk it.'),
      result ? h('button', { type: 'button', class: 'tonal', onclick: () => ctx.share(`Two maps, a puzzle where each of us holds half a lantern: we reached the stairs in ${/^X/.test(code) ? 'a room we drew' : `room ${code}`} in ${steps} steps (best ${par}), ${tries === 1 ? 'first try' : `${tries} tries`}. ${'★'.repeat(stars)}${'☆'.repeat(3 - stars)}`) }, 'Share result') : false,
      result ? h('footer', { class: 'onward' },
        h('button', { type: 'button', class: 'quiet', onclick: () => { d.close(); ctx.go(''); } }, 'All floors'),
        // Straight in, same colour: your partner does the same on theirs.
        next ? h('button', { type: 'button', class: 'primary', onclick: () => { d.close(); ctx.go(`play/${next}/${mode}`); } }, `Next room ${next}`) : false,
      ) : false,
    );
  }

  function menu() {
    const d = sheet(
      'Room menu',
      h('header', {}, h('h2', { tabindex: -1 }, game.title), h('button', { type: 'button', class: 'quiet', onclick: () => d.close() }, 'Close')),
      h('p', { class: 'code' }, code),
      h('p', { class: 'muted' }, 'Your partner enters this code on their phone and picks the other colour.'),
      h('button', { type: 'button', class: 'tonal', onclick: () => ctx.share(code) }, 'Share the code'),
      h('button', { type: 'button', class: 'tonal', onclick: () => { d.close(); ctx.help(); } }, 'How to play'),
      h('button', { type: 'button', class: 'quiet', onclick: () => { d.close(); giveUp(); } }, 'Show both maps (gives up the stars)'),
    );
  }

  function giveUp() {
    const d = sheet(
      'Show both maps?',
      h('h2', { tabindex: -1 }, 'Show both maps?'),
      h('p', {}, 'You will see everything your partner sees, and this room will give no stars.'),
      h('button', { type: 'button', class: 'primary', onclick: () => { d.close(); saved.shown = true; keep(); reveal(null); } }, 'Show both'),
      h('button', { type: 'button', class: 'quiet', onclick: () => d.close() }, 'Keep trying'),
    );
  }

  // ---- drawing the screen ---------------------------------------------------

  const stage = h('div', { class: 'stage' });
  const side = h('p', { class: 'side' });
  const note = h('p', { class: 'says', role: 'status' });
  const strip = h('ol', { class: 'strip', 'aria-label': 'Your route' });
  const lamp = h('p', { class: 'lamp' });
  const controls = h('div', { class: 'controls' });
  const goButton = h('button', { type: 'button', class: 'primary go', onclick: agree }, 'Set out');
  const goal = h('span', { class: 'goal' });
  const extra = h('div', { class: 'extra' });

  function tools() {
    const seen = new Map();
    for (const i of puzzle.items) {
      if (i.t === 'mark') continue;
      const k = i.t === 'key' || i.t === 'door' ? i.k ?? 0 : undefined;
      seen.set(`${i.t}${k ?? ''}`, { t: i.t, ...(k === undefined ? {} : { k }) });
    }
    if (mine().items.some((i) => i.t === 'chest')) seen.delete('chest');
    const all = [...seen.values(), { t: 'note' }, { t: 'erase' }];
    tool = all.find((m) => m.t === tool?.t && m.k === tool?.k) ?? all[0];
    return h('div', { class: 'palette', role: 'group', 'aria-label': 'What to mark' }, ...all.map((m) =>
      h('button', {
        type: 'button', class: `tool pin ${who === ORANGE ? 'blue' : 'orange'}`,
        'aria-pressed': String(tool.t === m.t && tool.k === m.k),
        onclick: () => { tool = m; anchor = null; update(); },
      }, m.t === 'erase' ? h('span', { class: 'rubber', 'aria-hidden': 'true' }, '⌫') : icon(m.t, m.k), h('span', {}, m.t === 'erase' ? 'Erase' : nameOf(m.t, m.k)))));
  }

  function pad() {
    const turn = turnOf();
    const key = (screen, cls) => {
      const move = (screen - turn + 4) % 4;
      return h('button', { type: 'button', class: `key ${cls}`, 'aria-label': `Step ${LETTERS[move]}`, onclick: () => add(move) }, arrow(screen), h('b', {}, LETTERS[move]));
    };
    return h('div', { class: 'pad' },
      real.ghosts.length ? h('button', { type: 'button', class: 'key wait', onclick: () => add(WAIT) }, 'Wait') : h('span'),
      key(0, 'up'),
      h('button', { type: 'button', class: 'key undo', onclick: undo, 'aria-label': 'Undo a step' }, 'Undo'),
      key(3, 'left'), key(2, 'down'), key(1, 'right'),
    );
  }

  function update() {
    const now = preview();
    const found = fail ? news_of(fail) : null;
    let [tone, text] = found ? ['bad', found.text] : outcome ? ['bad', outcome] : says(now);
    if (marking && tool?.t === 'ghost') [tone, text] = ['', anchor === null ? 'Ghost: tap one end of its walk.' : 'Now tap the other end.'];
    if (passing && !found && !outcome && asked()) text = `${partnerOf()} proposes this route. ${text}`;
    stop = found?.stop ?? null;
    board.draw({ items: mine().items, state: now.result.state, pins: pins[who], route: now.route, stop, ask });
    // After a failure seen only on the other map, how far you got is unknown here.
    board.el.classList.toggle('unknown', !!found?.unknown);
    board.move(found?.unknown ? real.start : now.end);
    note.className = `says ${tone}`;
    note.textContent = text;
    const failedAt = now.result.out === 'short' ? Infinity : now.result.at;
    const turn = turnOf();
    strip.replaceChildren(...plan.map((move, i) => h('li', { class: i > failedAt ? 'beyond' : i === failedAt ? (now.result.out === 'win' ? 'good' : 'bad') : '' },
      ...(move === WAIT ? [h('b', {}, '⏸')] : [arrow((move + turn) % 4), h('b', {}, LETTERS[move])]))));
    // Keep the step that goes wrong in sight, not only the last one.
    const focus = strip.children[fail ? fail.result.at : failedAt];
    strip.scrollLeft = focus ? focus.offsetLeft - strip.offsetLeft - strip.clientWidth / 2 : strip.scrollWidth;
    lamp.replaceChildren(...[
      h('span', {}, `Steps ${plan.length} of ${puzzle.budget}`),
      game.satchel ? h('span', { class: 'satchel', 'aria-label': `Satchel: ${pins[who].length} of ${game.satchel[who]} marks used` }, 'Satchel ',
        ...Array.from({ length: game.satchel[who] }, (_, i) => h('i', { class: i < pins[who].length ? 'full' : '' }))) : null,
      tries && !warmup ? h('span', {}, `Expeditions ${tries}`) : null,
      plan.length ? h('button', { type: 'button', class: 'clear', onclick: () => { if (busy) return; plan.length = 0; stop = outcome = ask = fail = null; keep(); update(); } }, 'Clear') : null,
    ].filter(Boolean));
    const marked = pins[who].some((m) => m.t === 'chest');
    const seesChest = mine().items.some((i) => i.t === 'chest');
    goal.replaceChildren(icon('chest'), h('span', {}, seesChest ? 'on your map' : marked ? 'marked' : `ask ${SIDE[1 - who]}`));
    extra.replaceChildren(...[
      lesson && !tries ? h('p', { class: 'lesson-line' }, h('span', {}, lesson), h('button', { type: 'button', class: 'quiet', 'aria-label': 'Hide this', onclick: () => { lesson = null; saved.read = true; keep(); update(); } }, '✕')) : null,
      warmup && told ? h('p', { class: 'bubble' }, h('b', {}, 'Your partner, Blue: '), pins[who].some((m) => m.t === game.says.t && m.at === game.says.at) ? '“That’s it. Now find another way.”' : '“I have a wall on C2.” Tap C2 to mark it.') : null,
      passing && fail && fail.cause.who !== BOTH && fail.cause.who !== who ? h('button', { type: 'button', class: 'primary hint', onclick: handOver }, `Pass to ${partnerOf()} to see why`) : null,
      tries >= 2 && !warmup ? h('button', { type: 'button', class: 'tonal hint', onclick: hint }, hinted ? 'What now?' : 'Stuck? What to ask') : null,
    ].filter(Boolean));
    seg.hidden = warmup && !told;
    controls.replaceChildren(marking ? tools() : pad());
    goButton.disabled = !plan.length || busy;
    goButton.textContent = !passing || warmup ? 'Set out' : asked() ? 'Agree: set out' : `Ask ${partnerOf()} to check`;
    root.querySelector('.news')?.toggleAttribute('hidden', tries > 0);
    for (const b of root.querySelectorAll('.seg button')) b.setAttribute('aria-pressed', String(b.dataset.mode === (marking ? 'mark' : 'route')));
  }

  const seg = h('div', { class: 'seg', role: 'group', 'aria-label': 'What tapping the map does' },
    h('button', { type: 'button', 'data-mode': 'route', onclick: () => { marking = false; update(); } }, 'Draw route'),
    h('button', { type: 'button', 'data-mode': 'mark', onclick: () => { marking = true; update(); } }, 'Mark what you hear'),
  );

  /** A label for each new thing; its rule is one tap away. */
  const news = () => (fresh.length
    ? h('div', { class: 'news' }, ...fresh.map((t) => h('button', { type: 'button', class: 'chip', onclick: () => ctx.toast(RULES[t]) }, icon(t, 0), h('span', {}, `New: ${t}`))))
    : null);

  function cover() {
    root.replaceChildren(h('div', { class: 'cover' },
      h('div', { class: `seal ${SIDE[who].toLowerCase()}` }, icon('hero', who)),
      h('h2', {}, `Hand the phone to ${SIDE[who]}`),
      h('p', { class: 'muted' }, asked() ? `Check ${SIDE[1 - who]}’s route on your own map.` : fail && fail.cause.who === who ? 'Your map shows what stopped the expedition.' : `${SIDE[1 - who]}, look away. Keep talking.`),
      h('button', { type: 'button', class: 'primary', onclick: () => { covered = false; build(); } }, `I am ${SIDE[who]}: show my map`),
    ));
  }

  function build() {
    if (covered) return cover();
    const turn = turnOf();
    board = makeBoard({ w: puzzle.w, h: puzzle.h, turn, labels: puzzle.labels, onSquare: draw, last });
    board.el.setAttribute('aria-label', `${SIDE[who]}’s map`);
    const north = s('svg', { viewBox: '-20 -20 40 40', class: 'compass', role: 'img', 'aria-label': 'North' },
      s('g', { transform: `rotate(${turn * 90})` }, s('path', { d: 'M0 -17L7 3 0 -1 -7 3z', class: 'needle' }), s('path', { d: 'M0 17L4 3 -4 3z', class: 'tail' })));
    side.replaceChildren(...[
      h('span', { class: `chip-side ${SIDE[who].toLowerCase()}` }, `${SIDE[who]}’s map`),
      goal,
      puzzle.turn ? h('span', { class: 'north' }, north, h('span', {}, ['North is up', 'North is right', 'North is down', 'North is left'][turn])) : null,
      passing ? h('button', { type: 'button', class: 'tonal pass', onclick: () => !busy && handOver() }, `Pass to ${SIDE[1 - who]}`) : null,
      warmup ? h('button', { type: 'button', class: 'quiet pass', onclick: () => ctx.go('') }, 'Skip') : null,
    ].filter(Boolean));
    drag(board.el);
    board.el.addEventListener('click', (e) => dragged && (e.stopPropagation(), (dragged = false)), true);
    stage.replaceChildren(...[side, news(), h('div', { class: 'mapwrap' }, board.el), note, extra].filter(Boolean));
    root.className = `play mine-${SIDE[who].toLowerCase()}`;
    root.replaceChildren(stage, h('div', { class: 'desk' }, h('div', { class: 'routebar' }, lamp, strip), seg, controls, goButton));
    board.move(real.start, true);
    update();
  }

  addEventListener('keydown', (e) => {
    if (covered || document.querySelector('dialog[open]') || e.target.closest?.('input, textarea')) return;
    const screen = { ArrowUp: 0, ArrowRight: 1, ArrowDown: 2, ArrowLeft: 3 }[e.key];
    if (screen !== undefined) {
      e.preventDefault();
      add((screen - turnOf() + 4) % 4);
    } else if (e.key === 'Backspace') undo();
  }, { signal: ctx.signal });

  build();
  return { el: root, menu };
}
