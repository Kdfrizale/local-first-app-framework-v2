// The screens: the lesson list, the water, and the sheets. It only needs
// store.all / get / insert / remove / subscribe, so it can run without the rest.

import { h, onChange, toast } from './lib/ui.js';
import { COURSES, FREE } from './courses.js';
import { createGame, update, score, stars, target, bearingTo, groundSpeed, groundVelocity, debrief, forecast, DT } from './game.js';
import { createAutopilot } from './autopilot.js';
import { BOAT, RAD, KNOT, wrap, steerFor, headingDeg, trueWind, sheetFor, autoSheet } from './physics.js';
import { createWeather } from './wind.js';
import { bestSpeed } from './polar.js';
import { advice } from './coach.js';
import { createMapView, drawCloseUp, closeUpGeometry, drawDial, fit, PALETTE } from './render.js';
import { slider } from './controls.js';
import { createSound } from './sound.js';
import { mountBench } from './lab.js';
import { mountChecks, CHECKS } from './checks.js';

const $ = (id) => document.getElementById(id);
const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const PLACING = {
  buoy: 'Tap the water to drop a buoy. Drag to look around.',
  island: 'Tap the water to drop an island. Drag to look around.',
  erase: 'Tap a buoy or island to remove it.',
};
const BOARDS = [[1, 'Centreboard down'], [0.5, 'Centreboard half'], [0, 'Centreboard up']];

export function mountApp({ store, keepStorage = () => {} }) {
  const dark = matchMedia('(prefers-color-scheme: dark)');
  const palette = () => {
    const theme = document.documentElement.dataset.theme;
    return theme === 'dark' || (!theme && dark.matches) ? PALETTE.dark : PALETTE.light;
  };
  const map = createMapView($('map'));
  const sound = createSound();
  const bench = mountBench($('bench-body'), palette);
  const checks = mountChecks({ dialog: $('check'), palette, finish: (id, stars, score) => {
    const old = result(id);
    store.insert('results', { id, _deleted: false, stars: Math.max(stars, old?.stars ?? 0), best: score });
  } });
  const answered = new Set(); // lessons whose guess has been settled this visit
  const BASICS = ['trim', 'two-sails']; // hints appear by themselves here

  let game = null;
  let course = null;
  let running = false; // the clock is going
  let pilot = null; // "show me" is at the helm
  let showed = false; // the helper was used, so no record
  let holding = null; // compass heading the helm is holding
  let speed = 1;
  let forces = false;
  let bigView = false;
  let windLog = [];
  let windLogged = 0;
  let frame = 0;
  let last = 0;
  let owed = 0;
  let finished = false;
  let ending = false; // a failed run is held on screen before the result
  let build = null; // 'buoy' | 'island' | 'erase' while laying out a course
  let flapped = 0;
  const misses = new Map(); // tries that fell short, per course, this visit
  let ahead = null; // the forecast path
  let aheadAt = 0;
  let guess = null; // the answer given before casting off
  let shownFix = null; // the hint that has been asked for
  let marks = false; // the green "good trim" mark has been asked for
  let fixSince = 0;
  let record = null; // the last result, for "Copy result"
  let stepped = false; // the lesson added a history entry, so "back" can undo it
  let awake = null;

  const PREFS = 'sailing-school:prefs';
  let prefs = {};
  try { prefs = JSON.parse(localStorage.getItem(PREFS)) ?? {}; } catch { /* none kept */ }
  const remember = (patch) => {
    Object.assign(prefs, patch);
    try { localStorage.setItem(PREFS, JSON.stringify(prefs)); } catch { /* not kept */ }
  };
  const buzz = (ms) => { if (sound.on) navigator.vibrate?.(ms); };
  // a lesson can be all watching, so keep the screen on while on the water
  async function stayAwake(on) {
    try {
      if (on && !awake) {
        awake = await navigator.wakeLock?.request('screen');
        awake?.addEventListener('release', () => (awake = null));
      } else if (!on) {
        await awake?.release();
        awake = null;
      }
    } catch { /* not allowed here; the screen may dim */ }
  }

  // ---- records ----
  const result = (id) => store.get('results', id);
  const starText = (n) => '★★★'.slice(0, n) + '☆☆☆'.slice(n);

  // ---- menu ----
  function drawMenu() {
    const list = $('lessons');
    const levels = [...new Set(COURSES.map((c) => c.level))];
    let n = 0;
    const next = COURSES.find((c) => !result(c.id));
    list.replaceChildren(...levels.flatMap((level) => [
      h('h2', {}, level),
      h('ul', { class: 'courses' }, ...COURSES.filter((c) => c.level === level).map((c) => {
        const r = result(c.id);
        n = COURSES.indexOf(c) + 1;
        return h('li', {}, h('button', { type: 'button', class: c === next ? 'next' : '', onclick: () => open(c) },
          h('span', { class: 'num' }, String(n)),
          h('span', { class: 'what' }, h('b', {}, c.name), h('span', {}, r ? c.idea : c.ask)),
          h('span', { class: 'won' }, r ? h('span', { class: 'stars', 'aria-label': `${r.stars} of 3 stars` }, starText(r.stars)) : null, r ? h('span', {}, clock(r.best)) : c === next ? h('span', { class: 'go' }, 'Next') : null),
        ));
      })),
    ]));
    list.append(h('h2', {}, 'Check yourself'), h('ul', { class: 'courses' }, ...CHECKS.map((c) => {
      const r = result(c.id);
      return h('li', {}, h('button', { type: 'button', onclick: () => checks.open(c) },
        h('span', { class: 'num' }, '?'),
        h('span', { class: 'what' }, h('b', {}, c.name), h('span', {}, c.ask)),
        h('span', { class: 'won' }, r ? h('span', { class: 'stars', 'aria-label': `${r.stars} of 3 stars` }, starText(r.stars)) : null),
      ));
    })));
    const mine = [...store.all('courses')].sort((a, b) => (a.created ?? 0) - (b.created ?? 0));
    $('mine-title').hidden = !mine.length;
    $('mine').replaceChildren(...mine.map((c) => {
      const r = result(c.id);
      return h('li', {},
        h('button', { type: 'button', onclick: () => open(mineCourse(c)) },
          h('span', { class: 'what' }, h('b', {}, c.name), h('span', {}, `${c.marks.length} buoys · ${c.weather.speed} kn wind`)),
          h('span', { class: 'won' }, r ? h('span', {}, clock(r.best)) : null)),
        h('button', { type: 'button', class: 'quiet', 'aria-label': `Delete ${c.name}`, onclick: async () => {
          await store.remove('courses', c.id);
          toast('Course deleted', 'Undo', () => store.restore?.('courses', c.id));
        } }, '✕'),
      );
    }));
  }

  const mineCourse = (saved) => ({
    ...FREE, id: saved.id, name: saved.name, mine: true,
    idea: 'Your own course.', first: 'Round the buoys in order.', brief: 'Round the buoys in number order. Change the weather or the course under the Weather button.',
    weather: structuredClone(saved.weather), marks: structuredClone(saved.marks), stars: [],
  });

  // ---- the sliders ----
  // a lesson with a question to answer does not start until it is answered
  const betPending = () => !!(course?.bet && guess == null && game?.t === 0 && !result(course.id) && !answered.has(course.id));
  const takeOver = () => {
    // touching a control also starts the clock, if the notes were closed without it
    if (game && !finished && !build && !running && !betPending()) {
      running = true;
      sound.start();
      stayAwake(true);
    }
    if (pilot) {
      pilot = null;
      $('demo').setAttribute('aria-pressed', 'false');
      toast('You have the boat');
    }
  };
  const bind = (key) => (value) => {
    takeOver();
    $(`s-${key}`).classList.remove('nudge');
    if (game) game.controls[key] = value;
  };
  const sheets = {
    // the knob is the rope: drag it down to haul in
    main: slider($('s-main'), { onChange: bind('main') }),
    jib: slider($('s-jib'), { onChange: bind('jib') }),
    lean: slider($('s-lean'), { onChange: bind('lean') }),
  };
  const helm = slider($('s-helm'), { flat: true, onChange: (v) => {
    takeOver();
    if (v !== 0) setHold(null);
    if (game) game.controls.helm = v;
  } });

  function setHold(heading) {
    holding = heading;
    $('hold').setAttribute('aria-pressed', String(heading != null));
    $('hold').textContent = heading != null ? `Holding ${Math.round(heading)}°` : 'Hold course';
  }

  // ---- starting and stopping ----
  // a history entry for "back" to undo, so it returns to the lesson list
  function step() {
    if (game && location.hash !== '#sail') {
      location.hash = 'sail';
      stepped = true;
    }
  }
  function open(chosen, { atStart = false } = {}) {
    course = chosen;
    show('sail');
    reset();
    // while the page is still loading the browser would not keep a new entry, so
    // the first screen adds its own at the first touch
    if (atStart) document.addEventListener('pointerdown', step, { capture: true, once: true });
    else step();
  }

  function reset() {
    game = createGame(course);
    running = false;
    finished = false;
    pilot = null;
    showed = false;
    owed = 0;
    ahead = null;
    guess = null;
    shownFix = null;
    marks = false;
    fixSince = 0;
    forces = false;
    showToggles();
    record = null;
    windLog = [];
    windLogged = 0;
    build = null;
    map.reset();
    setHold(null);
    helm.set(0);
    $('sail').classList.remove('building');
    const has = (name) => (course.controls ?? []).includes(name);
    $('s-main').hidden = !has('main');
    $('s-jib').hidden = !has('jib');
    $('s-lean').hidden = !has('lean');
    $('s-helm').hidden = !has('helm');
    $('hold').hidden = !has('helm') || !!course.hold;
    $('back').hidden = !has('back');
    $('held-note').hidden = has('helm') || !!course.rules?.lockRudder;
    $('rudder-note').hidden = !course.rules?.lockRudder;
    $('setup').hidden = !course.free;
    $('builder').hidden = true;
    $('crew-note').textContent = [has('jib') ? '' : 'Crew trims the jib.', has('lean') ? '' : 'Crew keeps her flat.'].join(' ').trim();
    $('back').setAttribute('aria-pressed', 'false');
    $('demo').setAttribute('aria-pressed', 'false');
    $('board').hidden = !(has('helm') && has('main'));
    board(1);
    $('more-tools').hidden = true;
    $('more').setAttribute('aria-expanded', 'false');
    const note = document.querySelector('.toast');
    if (note) note.hidden = true;
    spoken = null;
    ending = false;
    $('lesson-name').textContent = course.name;
    $('goal').hidden = !course.goalShort;
    $('goal-bar').hidden = course.goal?.type !== 'speed';
    $('goal-text').textContent = course.goalShort ?? '';
    for (const track of document.querySelectorAll('.sheet-slider .best')) track.hidden = true;
    $('s-main').classList.toggle('nudge', course.id === 'trim' && !result('trim'));
    stayAwake(false);
    syncSliders();
  }

  function brief() {
    running = false;
    sound.quiet();
    const best = result(course.id);
    $('brief-title').textContent = course.name;
    $('brief-idea').textContent = (best || !course.ask ? course.idea : course.ask) ?? '';
    $('brief-task').textContent = course.brief ?? '';
    $('brief-tip').textContent = course.tip ?? '';
    $('brief-tip-row').hidden = !course.tip;
    $('brief-tip-row').open = false;
    $('brief-real').textContent = course.real ?? '';
    $('brief-real-row').hidden = !course.real;
    $('brief-stars').textContent = course.stars?.length ? `★★★ under ${clock(course.stars[0])} · ★★ under ${clock(course.stars[1])}${best ? ` · your best ${clock(best.best)}` : ''}` : '';
    $('brief-go').textContent = game.t > 0 ? 'Carry on' : 'Cast off';
    $('brief-wind').textContent = game.t > 0 ? '' : 'Or just touch a control: the clock starts then.';
    $('brief-demo').hidden = !course.marks?.length && course.goal?.type !== 'speed';
    $('brief').showModal();
  }

  function cast(withPilot) {
    $('brief').close();
    sound.start();
    if (betPending()) return; // the question is waiting on the water
    if (withPilot) {
      const kept = guess; // a guess stands while the helper shows the way
      reset();
      guess = kept;
      pilot = createAutopilot();
      showed = true;
      $('demo').setAttribute('aria-pressed', 'true');
    }
    running = true;
    stayAwake(true);
    keepStorage();
  }

  async function finish() {
    finished = true;
    running = false;
    sound.quiet();
    stayAwake(false);
    const note = document.querySelector('.toast');
    if (note) note.hidden = true;
    const seconds = score(game);
    $('time').textContent = clock(seconds);
    const failed = game.failed;
    const n = failed || !course.stars?.length ? 0 : stars(course, seconds, game.helped);
    if (guess != null) answered.add(course.id);
    const keep = course.id !== 'free'; // an unsaved course has no record
    const sailed = Math.round(game.stats.distance);
    const tacks = game.stats.tacks;
    if (failed || (course.stars?.length && n < 3)) misses.set(course.id, (misses.get(course.id) ?? 0) + 1);
    const old = keep ? result(course.id) : null;
    let best = false;
    if (!failed && !showed && keep) {
      best = !old || seconds < old.best;
      await store.insert('results', {
        id: course.id,
        _deleted: false,
        best: best ? Math.round(seconds * 10) / 10 : old.best,
        distance: Math.min(sailed, old?.distance ?? sailed),
        stars: Math.max(n, old?.stars ?? 0),
        ...(best ? { trail: game.trail } : {}),
      });
    }
    record = failed || showed ? null : `Sailing School · ${course.name} ${n ? starText(n) : ''} ${clock(seconds)} · ${sailed} m · ${tacks} ${tacks === 1 ? 'tack' : 'tacks'}`;
    const index = COURSES.indexOf(course);
    const after = index >= 0 ? COURSES[index + 1] : null;
    $('done-title').textContent = failed ? 'Not this time' : showed ? 'That is one way to do it' : course.name;
    $('done-stars').textContent = !n || showed ? '' : starText(n);
    $('done-text').textContent = failed ? failed : showed ? `The helper took ${clock(seconds)}. Now try it yourself.` : `${clock(seconds)}${best ? '. Your best yet; next time a ghost boat sails it beside you.' : old ? `. Your best is ${clock(old.best)}.` : ''}`;
    $('done-change').textContent = showed ? '' : debrief(game);
    const speedOnly = course.goal?.type === 'speed';
    $('done-measures').textContent = failed || showed || speedOnly ? '' : `Sailed ${sailed} m${old?.distance ? ` (shortest ${Math.min(sailed, old.distance)} m)` : ''} · ${tacks} ${tacks === 1 ? 'tack' : 'tacks'}`;
    const bet = course.bet;
    $('done-bet').hidden = !bet || guess == null;
    if (bet && guess != null) {
      $('done-bet').textContent = `${guess === bet.answer ? 'Good call' : `You said “${bet.options[guess]}”`}. ${bet.why}`;
    }
    $('done-idea').textContent = course.idea ?? '';
    $('done-real').textContent = course.real ?? '';
    const check = CHECKS.find((c) => c.after === course.id && !result(c.id));
    $('done-check').hidden = !!failed || showed || !check;
    if (check) {
      $('done-check').textContent = `Check yourself: ${check.name}`;
      $('done-check').onclick = () => { $('done').close(); checks.open(check); };
    }
    $('done-why').hidden = !course.idea;
    $('done-why').open = false;
    $('done-copy').hidden = !record;
    $('done-next').hidden = failed || !after;
    $('done-next').onclick = () => { $('done').close(); open(after); };
    $('done').showModal();
    drawGains();
  }

  // what each angle they held was worth toward the wind
  function drawGains() {
    const found = Object.entries(game.gains).map(([a, g]) => [Number(a), g]).sort((p, q) => p[0] - q[0]);
    const show = ['beat', 'shifts'].includes(course.id) && !showed && found.length > 0;
    $('done-gains').hidden = !show;
    if (!show) return;
    const best = found.reduce((p, q) => (q[1] > p[1] ? q : p));
    $('gains-text').textContent = found.length < 2
      ? `You held about ${best[0]}° off the wind: ${best[1].toFixed(1)} kn toward it. Hold other angles to see if any is better.`
      : `Of the angles you held, about ${best[0]}° off the wind gained ground fastest (angles to the nearest 10°).`;
    const { g, w, h: height } = fit($('gains'));
    if (!w) return;
    const colors = palette();
    g.clearRect(0, 0, w, height);
    const slot = w / 6;
    g.font = '600 11px system-ui, sans-serif';
    g.textAlign = 'center';
    for (let i = 0; i < 6; i++) {
      const angle = 30 + i * 10;
      const gain = game.gains[angle];
      const x = slot * i + slot / 2;
      g.fillStyle = colors.soft;
      g.fillText(`${angle}°`, x, height - 4);
      if (gain == null) { g.fillText('?', x, height - 24); continue; }
      const tall = Math.max(2, (gain / Math.max(best[1], 0.5)) * (height - 36));
      g.fillStyle = angle === best[0] ? '#1d8a55' : '#0b6e8a';
      g.fillRect(x - slot * 0.3, height - 18 - tall, slot * 0.6, tall);
      g.fillStyle = colors.ink;
      g.fillText(gain.toFixed(1), x, height - 22 - tall);
    }
  }

  // ---- the loop ----
  function tick(now) {
    frame = requestAnimationFrame(tick);
    const real = Math.min(0.1, (now - (last || now)) / 1000);
    last = now;
    if (!game) return;
    const covered = !!document.querySelector('dialog[open]');
    if (covered) sound.quiet();
    if (running && !covered) {
      owed += real * speed;
      while (owed >= DT) {
        owed -= DT;
        if (pilot) {
          pilot(game);
          if (course.hold) game.controls.helm = steerFor(game.boat, course.start.heading);
        } else if (course.hold) {
          game.controls.helm = steerFor(game.boat, course.start.heading);
        } else if (holding != null) {
          game.controls.helm = steerFor(game.boat, holding);
        }
        const events = update(game, DT);
        if (events.length) react(events);
        if ((game.done || game.failed) && !finished) {
          // let a slam or a capsize be seen before the sheet covers it
          if (game.failed) {
            const failed = game;
            finished = ending = true;
            running = false;
            setTimeout(() => { if (game === failed) { ending = false; finish(); } }, 1400);
          } else finish();
          break;
        }
      }
      if (game.t * 2 >= windLogged || !windLog.length) {
        windLogged = Math.floor(game.t * 2) + 1;
        windLog.push(game.wind.from);
        if (windLog.length > 240) windLog.shift();
      }
    }
    paint(now / 1000);
  }

  function react(events) {
    for (const e of events) {
      if (e === 'mark') {
        sound.chime(game.done);
        buzz(30);
        if (!game.done) toast(`Buoy ${game.next} rounded. Now for buoy ${game.next + 1}.`);
      }
      if (e === 'capsize' || e === 'crash-gybe' || e === 'aground') buzz(120);
      if (e === 'finish' && game.course.goal?.type === 'speed') sound.chime(true);
      if (e === 'capsize') { sound.thud(); toast('Capsized'); }
      if (e === 'crash-gybe') { sound.thud(); if (!game.failed) toast('Crash gybe: the boom slammed. Haul in first next time.'); }
      if (e === 'gybe') {
        sound.chime(false);
        buzz(30);
        toast(`Clean gybe: the boom came across ${game.boat.lastGybe < 2 ? 'softly' : 'hard, but safely'}.`);
      }
      if (e === 'aground') { sound.thud(); toast('Aground'); }
      if (e === 'righted') toast('Back on your feet');
    }
  }

  function syncSliders() {
    const c = game.controls;
    sheets.main.set(c.main);
    sheets.jib.set(c.jib);
    sheets.lean.set(c.lean);
    if (pilot || holding != null || course.hold) helm.set(c.helm);
    $('back').setAttribute('aria-pressed', String(!!c.backJib));
  }

  let slow = 0;
  function paint(time) {
    const colors = palette();
    const past = course.id !== 'free' ? result(course.id) : null;
    if (time - aheadAt > 0.2) {
      aheadAt = time;
      ahead = finished || build || game.boat.capsized ? null : forecast(game, 6, course.hold ? course.start.heading : holding);
    }
    if (game.discovered && !prefs.discovered) remember({ discovered: true });
    const upwind = !course.hold && (course.controls ?? []).includes('helm');
    const reveal = upwind && !betPending() && !course.rules?.noCrashGybe && (prefs.discovered || game.discovered);
    map.draw(game, { palette: colors, ghost: past?.trail, showForces: forces, reveal, ahead, still: !running });
    $('close').classList.toggle('forces', forces);
    drawCloseUp($('close'), game, { palette: colors, showForces: forces });
    drawDial($('dial'), game, windLog, { palette: colors });
    syncSliders();

    const { boat, apparent } = game;
    const flap = apparent && running ? (Math.abs(wrap(apparent.angle - boat.main)) < 8 * RAD ? 1 : 0) : 0;
    flapped += (flap - flapped) * 0.2;
    if (running && !document.querySelector('dialog[open]')) sound.update({ wind: apparent?.speed ?? 0, speed: Math.abs(boat.u) / KNOT, flap: flapped, time });

    // the words change a few times a second, so they can be read
    if (time - slow < 0.25) return;
    slow = time;
    // before the first touch, one short line; the longer notes wait behind ?
    const note = game.t === 0 && !running ? { tone: 'info', text: course.first ?? course.brief } : advice(game);
    const nudged = $('s-main').classList.contains('nudge') && running;
    coachSays(build ? { tone: 'info', text: PLACING[build] } : nudged ? { tone: 'info', text: 'Drag the Main slider down to pull the sail in.' } : note);
    paused();
    const knots = boat.u / KNOT;
    // against a speed to reach, never round up to it
    const shown = course.goal?.type === 'speed' ? Math.floor(Math.abs(knots) * 10) / 10 : Math.abs(knots);
    $('speed').textContent = game.t === 0 && !running ? '–' : `${knots < -0.05 ? '−' : ''}${shown.toFixed(1)}`;
    const twa = Math.abs(trueWind(boat, game.wind).angle) / RAD;
    const best = bestSpeed(game.wind.speed / KNOT, twa);
    $('of-best').hidden = !(course.free || BASICS.includes(course.id));
    $('of-best').textContent = best > 0.8 && twa > 36 ? `${Math.min(100, Math.round((Math.max(0, boat.u) / KNOT / best) * 100))}% of best` : 'no-go zone';
    $('heel').textContent = `${Math.round(Math.abs(boat.heel) / RAD)}°`;
    $('heel').dataset.tone = Math.abs(boat.heel) > 25 * RAD ? 'bad' : '';
    $('heel-icon').setAttribute('transform', `rotate(${Math.round(-boat.heel / RAD)})`);
    $('wind').textContent = `${Math.round(game.wind.speed / KNOT)} kn`;
    $('time').textContent = clock(score(game));
    const mark = target(game);
    $('g-vmg').hidden = !mark;
    if (mark) {
      const b = bearingTo(game, mark);
      // how fast the gap to the buoy is closing, over the ground
      const v = groundVelocity(game);
      const closing = (v.x * Math.sin(b.compass * RAD) + v.y * Math.cos(b.compass * RAD)) / KNOT;
      $('vmg').textContent = game.t === 0 && !running ? '–' : `${closing < -0.05 ? '−' : ''}${Math.abs(closing).toFixed(1)}`;
      $('mark').textContent = `Buoy ${game.next + 1}/${course.marks.length} · ${Math.round(b.distance)} m away`;
    } else if (course.goal?.type === 'speed') {
      $('mark').textContent = `Goal ${course.goal.knots} kn for ${course.goal.seconds} s`;
    } else $('mark').textContent = `Heading ${Math.round(headingDeg(boat))}°`;
    if (course.goal?.type === 'speed') {
      const short = course.goal.knots - Math.max(0, boat.u) / KNOT;
      $('goal-bar').value = game.held / course.goal.seconds;
      $('goal-text').textContent = game.held > 0 && short <= 0 ? `Holding: ${game.held.toFixed(1)} of ${course.goal.seconds} s`
        : game.t > 0 ? `${course.goalShort} · ${Math.max(0.1, short).toFixed(1)} kn short` : course.goalShort;
    } else if (course.goalShort) {
      $('goal-text').textContent = course.marks?.length > 1 ? `${course.goalShort} · ${game.next} of ${course.marks.length} buoys` : course.goalShort;
    }
    // gauges appear when they start to matter
    $('g-heel').hidden = !((course.controls ?? []).includes('lean') || Math.abs(boat.heel) > 8 * RAD);
    const w = course.weather;
    $('g-wind').hidden = !(course.free || w.gusts || w.shift || w.islands?.length);
    hints();
  }

  // Help comes in steps: the coach says what there is to see; a tap says what to
  // do; a second tap marks the trim on the sliders. Outside the two basics
  // lessons, taking a hint gives up the third star.
  let spoken = null; // what the coach line shows, held until it has been untrue for a moment
  function steady(note) {
    const key = `${note.tone} ${note.fix ?? note.text.replace(/\d+/g, '')}`;
    const now = performance.now();
    if (spoken && key !== spoken.key && note.tone !== 'bad' && running && now - spoken.seen < 900) return spoken;
    return (spoken = { ...note, key, seen: now });
  }
  function coachSays(fresh) {
    const note = steady(fresh);
    const basic = BASICS.includes(course.id);
    if (note.fix !== fixSince?.fix) fixSince = { fix: note.fix, at: game.t };
    const auto = note.fix && (course.free || (basic && game.t - fixSince.at > (course.id === 'trim' ? 6 : 12)));
    const open = note.fix && (auto || shownFix === note.fix);
    const text = open ? `${note.text} ${note.fix}` : note.text;
    if ($('coach-text').textContent !== text) $('coach-text').textContent = text;
    $('coach').dataset.tone = note.tone;
    const trimming = !marks && !course.free && !$('s-main').hidden && /sheet|in a touch|jib/i.test(note.fix ?? '');
    const stuck = (misses.get(course.id) ?? 0) >= 2 || (course.goal?.type === 'speed' && game.t > 20 && game.held === 0);
    const button = $('hint');
    button.hidden = !(running || game.t > 0) || finished || !((note.fix && !open) || (open && trimming) || (stuck && !marks));
    button.textContent = note.fix && !open ? 'Hint' : 'Show the mark';
    button.dataset.fix = note.fix ?? '';
    button.classList.toggle('pulse', stuck);
  }
  $('hint').addEventListener('click', () => {
    if (!BASICS.includes(course.id)) game.helped = true;
    if ($('hint').textContent === 'Hint') shownFix = $('hint').dataset.fix;
    else marks = true;
    slow = 0;
  });

  function hints() {
    if (!marks || !game.apparent) return;
    for (const name of ['main', 'jib']) {
      const mark = $(`s-${name}`).querySelector('.best');
      mark.hidden = false;
      mark.style.bottom = `${autoSheet(BOAT[name], game.apparent.angle) * 100}%`;
    }
  }

  // if a sheet was closed with the phone's back gesture, say how to go on
  function paused() {
    const button = $('paused');
    const stopped = !running && !build && !ending && !document.querySelector('dialog[open]');
    $('ready').hidden = !stopped;
    button.hidden = betPending();
    if (stopped) button.textContent = finished ? 'See the result' : game.t > 0 ? 'Carry on' : 'Cast off';
    drawBet(stopped && game.t === 0 && !finished);
  }

  // a guess before casting off; the result sheet settles it with the model's answer
  function drawBet(open) {
    const bet = course.bet;
    const box = $('bet');
    box.hidden = !(open && betPending());
    if (box.hidden || box.dataset.for === course.id) return;
    box.dataset.for = course.id;
    $('bet-question').textContent = bet.question;
    $('bet-options').replaceChildren(...bet.options.map((text, i) => h('button', { type: 'button', onclick: () => {
      guess = i;
      box.hidden = true;
    } }, text)));
  }
  $('paused').addEventListener('click', () => {
    if (finished) $('done').showModal();
    else {
      sound.start();
      running = true;
      stayAwake(true);
    }
    $('ready').hidden = true;
  });

  // ---- buttons ----
  function board(value) {
    const i = Math.max(0, BOARDS.findIndex(([v]) => v === value));
    game.controls.board = BOARDS[i][0];
    $('board').textContent = BOARDS[i][1];
  }
  $('board').addEventListener('click', () => {
    takeOver();
    const i = BOARDS.findIndex(([v]) => v === game.controls.board);
    board(BOARDS[(i + 1) % BOARDS.length][0]);
  });
  const backJib = (on) => {
    takeOver();
    game.controls.backJib = on;
    $('back').setAttribute('aria-pressed', String(on));
  };
  $('back').addEventListener('click', () => backJib(!game.controls.backJib));
  $('hold').addEventListener('click', () => {
    takeOver();
    setHold(holding == null ? headingDeg(game.boat) : null);
    if (holding == null) game.controls.helm = 0;
  });
  const showToggles = () => {
    $('forces').setAttribute('aria-pressed', String(forces));
    $('fast').textContent = `Game speed ${speed}×`;
    $('mute').textContent = sound.on ? 'Sound: on' : 'Sound: off';
  };
  if (prefs.sound === false) sound.toggle();
  showToggles();
  // a tool picked from More closes it, so it does not sit over the boat
  const closeMore = () => {
    $('more-tools').hidden = true;
    $('more').setAttribute('aria-expanded', 'false');
  };
  $('forces').addEventListener('click', () => {
    closeMore();
    forces = !forces;
    showToggles();
  });
  $('fast').addEventListener('click', () => {
    speed = speed === 1 ? 2 : 1;
    showToggles();
  });
  $('mute').addEventListener('click', () => {
    remember({ sound: sound.toggle() });
    showToggles();
  });
  $('more').addEventListener('click', () => {
    const openIt = $('more-tools').hidden;
    $('more-tools').hidden = !openIt;
    $('more').setAttribute('aria-expanded', String(openIt));
  });
  $('demo').addEventListener('click', () => {
    closeMore();
    if (pilot) return takeOver();
    if (betPending()) return toast('Make your guess first');
    sound.start();
    pilot = createAutopilot();
    showed = true;
    running = true;
    $('demo').setAttribute('aria-pressed', 'true');
  });
  $('zoom-in').addEventListener('click', () => map.zoom(1.3));
  $('zoom-out').addEventListener('click', () => map.zoom(1 / 1.3));
  let grab = null;
  function haul(event) {
    const box = $('close').getBoundingClientRect();
    const { cx, cy, k } = closeUpGeometry(box.width, box.height, forces);
    if (!k) return;
    // boat metres: forward is up the screen, port is to the left
    const x = (cy - (event.clientY - box.top)) / k;
    const y = (cx - (event.clientX - box.left)) / k;
    const name = grab.name ??= x > 1 && !$('s-jib').hidden ? 'jib' : 'main';
    if ($(`s-${name}`).hidden) return;
    const tack = name === 'jib' ? 2 : 0.4;
    bind(name)(sheetFor(BOAT[name], Math.atan2(Math.abs(y), tack - x)));
  }
  $('close').addEventListener('pointerdown', (event) => {
    grab = { x: event.clientX, y: event.clientY, moved: false };
    $('close').setPointerCapture(event.pointerId);
  });
  $('close').addEventListener('pointermove', (event) => {
    if (!grab) return;
    grab.moved ||= Math.hypot(event.clientX - grab.x, event.clientY - grab.y) > 10;
    if (grab.moved) haul(event);
  });
  $('close').addEventListener('pointerup', () => {
    if (grab && !grab.moved) {
      bigView = !bigView;
      $('close').classList.toggle('big', bigView);
    }
    grab = null;
  });
  $('close').addEventListener('pointercancel', () => (grab = null));
  $('info').addEventListener('click', brief);
  $('again').addEventListener('click', () => {
    if (!finished && game.t > 15) misses.set(course.id, (misses.get(course.id) ?? 0) + 1);
    reset();
  });
  $('done-copy').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(record);
      toast('Result copied');
    } catch {
      toast(record);
    }
  });
  $('brief-tip-row').addEventListener('toggle', () => {
    if ($('brief-tip-row').open && game && !BASICS.includes(course.id) && !course.free) game.helped = true;
  });
  $('check-close').addEventListener('click', () => $('check').close());
  $('check').addEventListener('close', () => { if (!game) drawMenu(); });
  $('brief-go').addEventListener('click', () => cast(false));
  $('brief-demo').addEventListener('click', () => cast(true));
  $('done-again').addEventListener('click', () => { $('done').close(); reset(); running = !betPending(); stayAwake(running); });
  $('done-menu').addEventListener('click', () => { $('done').close(); toMenu(); });
  $('brief-menu').addEventListener('click', () => { $('brief').close(); toMenu(); });
  $('leave').addEventListener('click', toMenu);
  $('open-bench').addEventListener('click', () => { $('bench').showModal(); bench.draw(); });
  $('bench-close').addEventListener('click', () => $('bench').close());
  $('free').addEventListener('click', () => open(structuredClone(FREE)));

  // ---- free sail: the weather and your own courses ----
  const setup = { speed: $('w-speed'), shift: $('w-shift'), gusts: $('w-gusts'), tide: $('w-tide'), toward: $('w-toward') };
  const readouts = () => {
    $('o-speed').textContent = `${setup.speed.value} kn`;
    $('o-shift').textContent = `${setup.shift.value}°`;
    $('o-gusts').textContent = `${setup.gusts.value}%`;
    $('o-tide').textContent = `${(setup.tide.value / 10).toFixed(1)} kn`;
  };
  function applyWeather() {
    readouts();
    Object.assign(course.weather, {
      speed: Number(setup.speed.value), shift: Number(setup.shift.value), gusts: setup.gusts.value / 100,
      current: setup.tide.value > 0 ? { toward: Number(setup.toward.value), speed: setup.tide.value / 10 } : null,
    });
    game.weather = createWeather(course.weather);
    game.course = course;
  }
  $('setup').addEventListener('click', () => {
    const w = course.weather;
    setup.speed.value = w.speed; setup.shift.value = w.shift; setup.gusts.value = Math.round((w.gusts ?? 0) * 100);
    setup.tide.value = Math.round((w.current?.speed ?? 0) * 10); setup.toward.value = w.current?.toward ?? 90;
    readouts();
    $('manual-crew').checked = !game.controls.autoCrew;
    $('weather').showModal();
  });
  for (const input of Object.values(setup)) input.addEventListener('input', applyWeather);
  $('manual-crew').addEventListener('change', (e) => {
    game.controls.autoCrew = game.controls.autoJib = !e.target.checked;
    $('s-jib').hidden = $('s-lean').hidden = !e.target.checked;
    $('crew-note').textContent = e.target.checked ? '' : 'Crew trims the jib. Crew keeps her flat.';
  });
  $('weather-close').addEventListener('click', () => $('weather').close());
  const picking = (what) => {
    build = what;
    if (!what) map.pan(0, 0, true);
    $('sail').classList.toggle('building', !!what);
    $('builder').hidden = !what;
    for (const button of $('builder').querySelectorAll('[data-place]')) button.setAttribute('aria-pressed', String(button.dataset.place === what));
  };
  $('lay').addEventListener('click', () => {
    $('weather').close();
    holding = null;
    running = false;
    picking('buoy');
  });
  for (const button of $('builder').querySelectorAll('[data-place]')) button.addEventListener('click', () => picking(button.dataset.place));
  $('built').addEventListener('click', () => { picking(null); running = true; });
  $('keep').addEventListener('click', async () => {
    if (!course.marks.length) return toast('Place a buoy first');
    const id = course.mine ? course.id : `mine-${Date.now().toString(36)}`;
    const name = $('course-name').value.trim() || course.name.replace('Free sail', `My course ${store.all('courses').length + 1}`);
    // a changed course starts a fresh record
    if (result(id)) await store.remove('results', id);
    await store.insert('courses', { id, name, created: Date.now(), weather: course.weather, marks: course.marks, _deleted: false });
    Object.assign(course, { id, name, mine: true });
    $('lesson-name').textContent = name;
    keepStorage();
    toast('Course saved. It is on the front page.');
  });
  function place(clientX, clientY) {
    const box = $('map').getBoundingClientRect();
    const at = map.toWorld(clientX - box.left, clientY - box.top);
    const spot = { x: Math.round(at.x), y: Math.round(at.y) };
    const near = (p, r) => Math.hypot(p.x - spot.x, p.y - spot.y) < r;
    course.weather.islands ??= [];
    if (build === 'buoy') course.marks.push(spot);
    if (build === 'island' && Math.hypot(spot.x - game.boat.x, spot.y - game.boat.y) > 20) course.weather.islands.push({ ...spot, r: 14 });
    if (build === 'erase') {
      course.marks = course.marks.filter((m) => !near(m, 12));
      course.weather.islands = course.weather.islands.filter((i) => !near(i, i.r + 4));
    }
    game.next = 0;
    game.course = course;
    game.done = false;
    game.weather = createWeather(course.weather);
  }

  // one finger taps or drags (while laying a course), two fingers zoom
  const fingers = new Map();
  let travelled = 0;
  let spread = 0;
  const gap = () => {
    const [p, q] = [...fingers.values()];
    return Math.hypot(p.x - q.x, p.y - q.y);
  };
  $('map').addEventListener('pointerdown', (event) => {
    if (!fingers.size) travelled = 0;
    fingers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    $('map').setPointerCapture(event.pointerId);
    if (fingers.size === 2) {
      spread = gap();
      travelled = 99; // a pinch is never a tap
    }
  });
  $('map').addEventListener('pointermove', (event) => {
    const was = fingers.get(event.pointerId);
    if (!was) return;
    const dx = event.clientX - was.x;
    const dy = event.clientY - was.y;
    fingers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    travelled += Math.hypot(dx, dy);
    if (fingers.size === 2) {
      const next = gap();
      if (spread > 0) map.zoom(next / spread);
      spread = next;
    } else if (build && travelled > 14) map.pan(dx, dy);
  });
  const lift = (event) => {
    if (!fingers.delete(event.pointerId)) return;
    if (event.type === 'pointerup' && build && !fingers.size && travelled <= 14) place(event.clientX, event.clientY);
  };
  $('map').addEventListener('pointerup', lift);
  $('map').addEventListener('pointercancel', lift);

  // ---- keys ----
  const down = new Set();
  const STEPS = { ArrowDown: ['main', -0.04], ArrowUp: ['main', 0.04], s: ['jib', -0.04], w: ['jib', 0.04], a: ['lean', -0.1], d: ['lean', 0.1] };
  document.addEventListener('keydown', (event) => {
    if ($('sail').hidden || document.querySelector('dialog[open]') || event.target.matches('input, select')) return;
    const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
    if (key === 'ArrowLeft' || key === 'ArrowRight') {
      if ($('s-helm').hidden) return;
      event.preventDefault();
      takeOver();
      setHold(null);
      down.add(key);
      helm.set(key === 'ArrowLeft' ? -0.8 : 0.8);
      game.controls.helm = key === 'ArrowLeft' ? -0.8 : 0.8;
    } else if (STEPS[key]) {
      const [name, by] = STEPS[key];
      if ($(`s-${name}`).hidden) return;
      event.preventDefault();
      takeOver();
      $(`s-${name}`).classList.remove('nudge');
      game.controls[name] = Math.min(1, Math.max(0, game.controls[name] + by));
    } else if (key === 'b' && !$('back').hidden) backJib(!game.controls.backJib);
    else if (key === 'f') $('forces').click();
    else if (key === 'r') $('again').click();
  });
  document.addEventListener('keyup', (event) => {
    if (down.delete(event.key) && !down.size && game) {
      game.controls.helm = 0;
      helm.set(0);
    }
  });

  // ---- moving between screens ----
  function show(name) {
    $('menu').hidden = name !== 'menu';
    $('sail').hidden = name !== 'sail';
    document.body.classList.toggle('sailing', name === 'sail');
  }
  function toMenu() {
    running = false;
    game = null;
    sound.quiet();
    for (const dialog of document.querySelectorAll('dialog[open]')) dialog.close();
    stayAwake(false);
    if (stepped && location.hash === '#sail') {
      stepped = false;
      window.history.back();
    }
    show('menu');
    drawMenu();
  }
  // the phone's back button goes to the lesson list
  addEventListener('hashchange', () => {
    if (location.hash !== '#sail' && game) toMenu();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') sound.quiet();
    else if (game && running) stayAwake(true);
  });

  onChange(store, () => { if (!game) drawMenu(); });
  show('menu');
  drawMenu();
  const unfinished = COURSES.find((c) => !result(c.id));
  if (unfinished) open(unfinished, { atStart: true });
  cancelAnimationFrame(frame);
  frame = requestAnimationFrame(tick);
}
