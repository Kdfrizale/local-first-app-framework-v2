// The screens: the mission list and the flight. A flight is: plan burns, guess
// what will happen, launch, watch, and find out why.
import { h, toast } from './lib/ui.js';
import { DAY, AU } from './bodies.js';
import { simulate, stateAt, indexAt, bodyState, dominantBody, orbitOf, turningPoint } from './physics.js';
import { systemOf, judge, checkMission, distanceText } from './goals.js';
import { createMap } from './map.js';
import { flybys, drawTriangle } from './flyby.js';
import { PRESETS, asMission, openSetupEditor } from './freeplay.js';
import { search } from './advice.js';
import { shareFlight } from './share.js';
import { knownUntil } from './reveal.js';
import { cause, bearing, angleBetween, whichWay, arrival } from './report.js';
import { dial, holdButton } from './dial.js';
import { createLab } from './labview.js';

export async function loadMissions() {
  const read = async (name) => (await fetch(`./missions/${name}.json`)).json();
  const ids = await read('index');
  const missions = [];
  for (const id of ids) {
    const m = await read(id);
    const problems = checkMission(m);
    if (problems.length) console.warn(`Mission ${id} skipped: ${problems.join(' ')}`);
    else missions.push(m);
  }
  return missions;
}

const GROUPS = [['earth', 'Around Earth'], ['sun', 'Around the Sun']];
const MAX_BURNS = 8;
const TIP_AFTER = 2; // missed launches before a tip is offered
const HINT_AFTER = 3;
const starRow = (n, of) => '★'.repeat(n) + '☆'.repeat(Math.max(0, of - n));
const starsIn = (m) => (m.type === 'lab' ? m.challenges.length : 1 + m.stars.length);
const speed = (v) => `${v.toFixed(2)} km/s`;
const stillness = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const copyPlan = (plan) => plan.map((b) => ({ ...b }));
const samePlan = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const real = (plan) => plan.filter((b) => b.pro || b.out);

export function mountApp({ store, missions, keepStorage = () => {} }) {
  const $ = (id) => document.getElementById(id);
  const main = $('main');
  let flight = null; // the flight on screen
  const btn = (text, onclick, attrs = {}) => h('button', { type: 'button', onclick, ...attrs }, text);

  // ------------------------------------------------------------------ home
  const home = h('section', { id: 'home' });

  const record = (id) => store.get('flights', id);
  const save = (id, values) => (store.has('flights', id) ? store.update('flights', id, values) : store.insert('flights', { id, ...values }));
  const earned = (m) => {
    const r = record(m.id);
    return r?.won ? 1 + (r.met ?? []).filter(Boolean).length : 0;
  };

  const card = (title, note, side, onclick) =>
    h('li', {}, h('button', { type: 'button', class: 'body', onclick }, h('span', { class: 'row1' }, h('span', { class: 'title' }, title), side), h('span', { class: 'note' }, note)));

  function drawHome() {
    const total = missions.reduce((n, m) => n + starsIn(m), 0);
    const got = missions.reduce((n, m) => n + earned(m), 0);
    const setups = [...store.all('setups')].sort((a, b) => (b.saved ?? 0) - (a.saved ?? 0));
    home.replaceChildren(
      h('p', { class: 'lead' }, 'Bend real orbits. Spend little fuel.'),
      h('p', { class: 'muted' }, `${got} of ${total} stars`),
      ...GROUPS.flatMap(([group, name]) => [
        h('h2', {}, name),
        h('ul', { class: 'list cards' }, ...missions.filter((m) => m.group === group).map((m) => {
          const side = h('span', { class: 'side' },
            got === 0 && m === missions[0] ? h('span', { class: 'start' }, 'Start here') : '',
            h('span', { class: `stars${earned(m) ? ' on' : ''}`, 'aria-label': `${earned(m)} of ${starsIn(m)} stars` }, starRow(earned(m), starsIn(m))));
          return card(m.title, m.short ?? m.brief, side, () => go(m.id));
        })),
      ]),
      h('h2', {}, 'Free play'),
      h('ul', { class: 'list cards' },
        ...PRESETS.map((p) => card(p.name, p.note, null, () => go(`play-${p.id}`))),
        ...setups.map((s) => card(s.name, 'Yours. Tap to fly.', null, () => go(`mine-${s.id}`)))),
      h('button', { type: 'button', class: 'wide', onclick: () => openSetupEditor({ ...PRESETS[0], name: 'My system', note: undefined }, newSetup) }, 'Build your own system'),
      aboutReal());
  }

  function aboutReal() {
    return h('details', { class: 'about' }, h('summary', {}, 'What is real and what is simplified'),
      h('p', {}, 'Real: masses, sizes and distances of the planets and moons; Newton’s gravity from all of them on your probe at once; flybys, slingshots and capture come out of that sum, not out of a script.'),
      h('p', {}, 'Simplified: everything moves in one flat plane; planets and moons run on perfect circles and do not tug on each other; starting positions are chosen for each mission, not taken from a real date; burns happen in an instant; no sunlight pressure, no bulging planets, no relativity.'),
      h('p', {}, 'Planets and targets are drawn bigger than life so you can see them. In missions that start beside a planet, you have already escaped it: its pull returns only once you are far away.'));
  }

  async function newSetup(setup) {
    const id = `s${Date.now().toString(36)}`;
    await store.insert('setups', { id, name: setup.name, setup, saved: Date.now() });
    keepStorage();
    go(`mine-${id}`);
  }

  // ---------------------------------------------------------------- flight
  const canvas = h('canvas', { id: 'map', 'aria-label': 'Map of the flight. Drag the probe to burn, drag to move the view, pinch to zoom, tap the path to pick a moment.' });
  const views = h('div', { class: 'views', role: 'group', 'aria-label': 'View from' });
  const tools = h('div', { class: 'tools' },
    btn('+', () => map.zoom(1.6), { 'aria-label': 'Zoom in' }),
    btn('−', () => map.zoom(1 / 1.6), { 'aria-label': 'Zoom out' }),
    btn('Fit', () => fit()),
    btn('Probe', () => map.look(flight.time, followReach())));
  const playButton = btn('▶', () => play(!flight.playing), { class: 'play', 'aria-label': 'Play' });
  const slider = h('input', { type: 'range', min: '0', max: '1', step: 'any', 'aria-label': 'Time', oninput: () => {
    stopLaunch();
    play(false);
    setTime(Number(slider.value));
  } });
  const clock = h('output', { class: 'clock' });
  const now = h('p', { class: 'now', role: 'status' });

  // Always in sight under the map: the fuel spent and how the goal stands.
  const hud = h('button', { type: 'button', class: 'hud', onclick: () => show_(verdictCard.hidden ? goalsCard : verdictCard) });
  const undoButton = btn('Undo', () => undo(), { class: 'small', disabled: true });
  const restartButton = btn('Restart', () => restart(), { class: 'small', disabled: true });
  const launchButton = btn('Launch', () => (flight.launch ? land() : launch()), { class: 'primary launch' });
  const actions = h('div', { class: 'actions' }, undoButton, restartButton, launchButton);
  const cheer = h('div', { class: 'cheer', hidden: true, role: 'status' });
  // after a miss: change the chosen burn without scrolling away from the map
  const nudgeBurn = (key, sign) => {
    const b = flight?.plan[flight.selected];
    if (!b) return;
    if (key === 'when') setBurn(flight.selected, { day: round(Math.max(0, Math.min(flight.mission.days, b.day + (sign * flight.mission.days) / 600)), 6) });
    else setBurn(flight.selected, { pro: round(clamp(b.pro + sign * 0.01, limitOf())) });
  };
  const quick = h('div', { class: 'quick', hidden: true },
    h('span', {}, 'Burn'),
    holdButton('◀ Earlier', 'Burn earlier', () => nudgeBurn('when', -1)),
    holdButton('Later ▶', 'Burn later', () => nudgeBurn('when', 1)),
    holdButton('− Less', 'Push less', () => nudgeBurn('pro', -1)),
    holdButton('More +', 'Push more', () => nudgeBurn('pro', 1)));
  const stage = h('div', { class: 'pinned' },
    h('div', { class: 'stage' }, canvas, views, tools, now, cheer),
    h('div', { class: 'timeline' }, playButton, slider, clock),
    hud, quick, actions);

  const verdictCard = h('div', { class: 'card verdict', hidden: true, role: 'status' });
  const betCard = h('div', { class: 'card betcard', hidden: true });
  const burnsCard = h('div', { class: 'card burncard' });
  const goalsCard = h('div', { class: 'card goalcard' });
  const passCard = h('div', { class: 'card', hidden: true });
  const briefCard = h('div', { class: 'card' });
  const panel = h('div', { class: 'panel' }, verdictCard, betCard, burnsCard, goalsCard, passCard, briefCard);
  const screen = h('section', { id: 'flight', hidden: true }, stage, panel);
  const lab = createLab({ record, save, keepStorage, go: (id) => go(id) });
  main.append(home, screen, lab.node);

  const show_ = (node) => node.scrollIntoView({ behavior: stillness() ? 'auto' : 'smooth', block: 'end' });

  const map = createMap(canvas, {
    onTime: (t) => {
      stopLaunch();
      play(false);
      setTime(t);
      drawBurnButton();
    },
    onSelect: (i) => {
      stopLaunch();
      flight.selected = i;
      setTime(flight.plan[i].day * DAY);
      drawBurns();
      refreshMap();
    },
    onGrab: () => grabProbe(),
    onBurn: (i, dv) => {
      const limit = limitOf();
      setBurn(i, { pro: round(clamp(dv.pro, limit)), out: round(clamp(dv.out, limit)) });
    },
    onPick: (angle) => {
      flight.spot = angle;
      drawBet();
      drawHud();
      refreshMap();
    },
    // dragging a burn's dot moves it along the path flown without it
    onSlideStart: (i) => {
      stopLaunch();
      play(false);
      flight.selected = i;
      const others = flight.plan.filter((_, k) => k !== i);
      drawBurns();
      // the whole coast without this burn, so it can be slid as far round as you like
      flight.guide = { track: fly(others), until: Infinity };
      return flight.guide;
    },
    onSlide: (i, t) => setBurn(i, { day: round(t / DAY, 6) }),
    onSlideEnd: () => {
      flight.guide = null;
      drawBurns();
      refreshMap();
    },
  });

  const round = (v, n = 4) => +v.toFixed(n);
  const clamp = (v, limit) => Math.max(-limit, Math.min(limit, v));
  const limitOf = () => (flight.mission.free ? 30 : Math.max(flight.mission.budget, 4));
  const when = (t) => {
    const d = Math.floor(t / DAY);
    if (flight.mission.days > 200) return `day ${(t / DAY).toLocaleString('en-US', { maximumFractionDigits: 1 })}`;
    const mins = Math.floor((t % DAY) / 60);
    return `day ${d}, ${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`;
  };
  const far = (km) => (flight.mission.system.center === 'sun' && km > 0.05 * AU ? `${(km / AU).toFixed(2)} AU` : distanceText(km));

  const endOf = () => flight.track.t[flight.track.n - 1];
  /** Seconds of the flight the player is allowed to see. */
  const knownNow = () => (flight.launch ? flight.time : knownUntil(flight.mission, flight.plan, flight.flown));
  const seenAll = () => !flight.launch && knownNow() >= endOf() - 1;
  const flown = () => real(flight.plan).length > 0;
  const isFirst = () => flight.mission.id === missions[0]?.id && !record(flight.mission.id)?.won;

  function open(id) {
    const preset = id.startsWith('play-') && PRESETS.find((p) => `play-${p.id}` === id);
    const mission = preset ? asMission(id, preset)
      : id.startsWith('mine-') ? (store.get('setups', id.slice(5)) && asMission(id, store.get('setups', id.slice(5)).setup))
      : missions.find((m) => m.id === id);
    if (!mission) return false;
    home.hidden = true;
    if (mission.type === 'lab') {
      screen.hidden = true;
      flight = null;
      lab.open(mission, missions[missions.indexOf(mission) + 1]);
      scrollTo(0, 0);
      return true;
    }
    const saved = record(id)?.draft;
    flight = {
      mission,
      sys: systemOf(mission.system),
      plan: copyPlan(saved ?? []),
      selected: saved?.length ? 0 : -1,
      time: 0,
      playing: false,
      launch: null,
      flown: null, // the plan last launched
      landed: false,
      verdict: null,
      won: null,
      misses: 0,
      tip: '',
      spread: false,
      hints: 0,
      guess: null,
      spot: null,
      way: null, // the earlier-or-later question after a timing miss
      more: false,
      history: [],
      stamp: 0,
    };
    screen.hidden = false;
    screen.classList.remove('reading');
    verdictCard.hidden = true;
    cheer.hidden = true;
    undoButton.disabled = true;
    map.frame(null);
    drawViews();
    drawBrief();
    recompute();
    drawBurns();
    requestAnimationFrame(fit);
    scrollTo(0, 0);
    return true;
  }

  function fit() {
    if (!flight) return;
    const { mission, sys } = flight;
    // show the orbits the mission is about, not every planet there is
    const wanted = new Set([...mission.goals.map((g) => g.body), mission.start.body]);
    let reach = 0;
    sys.bodies.forEach((b) => {
      if (wanted.has(b.id) || (mission.free && sys.center.id !== 'sun')) reach = Math.max(reach, b.a);
    });
    for (const g of mission.goals) if (g.type !== 'flyby' && g.km) reach = Math.max(reach, g.km);
    if (mission.id === 'park' || mission.id === 'climb') reach = 46_000;
    if (mission.id === 'jupiter-sling') reach = 8e8;
    if (mission.free && sys.center.id === 'sun' && !flight.plan.length) reach = 8e8;
    map.fit(reach);
  }

  function followReach() {
    const { sys, track, time } = flight;
    const s = stateAt(track, time);
    const i = dominantBody(sys, time, s.x, s.y);
    const p = bodyState(sys, i, time);
    const r = Math.hypot(s.x - p.x, s.y - p.y);
    return i < 0 && sys.center.id === 'sun' ? r / 5 : r * 1.6;
  }

  function fly(plan) {
    const { mission, sys } = flight;
    return simulate(sys, { start: mission.start, burns: plan, days: mission.days });
  }

  /** Fly the plan again and update everything that depends on it. */
  function recompute() {
    const { mission, sys, plan } = flight;
    flight.track = fly(plan);
    flight.result = judge(mission, sys, flight.track, plan);
    const shown = Math.min(endOf(), knownNow());
    slider.max = String(Math.max(1, shown));
    if (flight.time > shown) flight.time = shown;
    slider.value = String(flight.time);
    flight.landed = !!flight.flown && samePlan(flight.plan, flight.flown) && !flight.launch;
    flight.passes = seenAll() ? flybys(sys, flight.track) : [];
    ghosts();
    drawAll();
  }

  function drawAll() {
    drawGoals();
    drawPasses();
    drawNow();
    drawBet();
    drawVerdict();
    refreshMap();
  }

  // ---------------------------------------------------------------- launch
  /** Watch it fly, slowing down where it matters, then hear how it went. */
  function launch() {
    if (!flown()) return toast('Add a burn first: drag the probe.');
    if (needsGuess()) {
      show_(betCard);
      return toast(flight.mission.bet.type === 'spot' ? 'Make your guess first: tap the ring on the map.' : 'Make your guess first.');
    }
    play(false);
    screen.classList.remove('reading');
    const { mission, sys, track, result, plan } = flight;
    const before = flight.flown;
    flight.flown = copyPlan(plan);
    flight.tip = '';
    flight.way = null;
    flight.verdict = null;
    flight.won = null;
    cheer.hidden = true;
    const end = endOf();
    const t0 = Math.max(0, Math.min(...real(plan).map((b) => b.day * DAY)) - end * 0.01);
    const why = result.success ? null : cause(mission, sys, track, result, plan);
    const stop = result.success ? Math.max(...result.goals.map((g) => g.at)) * 1.15 : why?.ghost ? why.ghost.t * 1.08 : end;
    const t1 = Math.max(t0 + 60, Math.min(end, stop));
    // time runs slower near the planets the mission is about
    const near = [...new Set(mission.goals.map((g) => g.body))].map((id) => sys.bodies.findIndex((b) => b.id === id)).filter((i) => i >= 0);
    const steps = 300;
    const weight = [0];
    for (let k = 1; k <= steps; k++) {
      const t = t0 + ((t1 - t0) * k) / steps;
      const s = stateAt(track, t);
      const close = near.some((i) => {
        const p = bodyState(sys, i, t);
        return Math.hypot(s.x - p.x, s.y - p.y) < 2 * sys.bodies[i].soi;
      });
      weight.push(weight[k - 1] + (close ? 4 : 1));
    }
    flight.launch = { t0, t1, weight, started: null, before };
    flight.time = t0;
    recompute();
    drawBurns();
    scrollTo(0, 0);
    if (stillness()) return land();
    const mine = flight, job = flight.launch;
    const step = (ms) => {
      if (flight !== mine || mine.launch !== job) return;
      job.started ??= ms;
      const done = (ms - job.started) / 6000;
      if (done >= 1) return land();
      const want = done * weight[steps];
      let k = 1;
      while (k < steps && weight[k] < want) k++;
      const part = (want - weight[k - 1]) / (weight[k] - weight[k - 1]);
      setTime(t0 + ((t1 - t0) * (k - 1 + part)) / steps);
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  function stopLaunch() {
    if (!flight?.launch) return;
    flight.flown = flight.launch.before;
    flight.launch = null;
    recompute();
  }

  /** The flight is over: judge it, and say why if it missed. */
  function land() {
    const job = flight?.launch;
    if (!job) return;
    flight.launch = null;
    flight.time = job.t1;
    recompute();
    const { mission, sys, track, result, plan } = flight;
    const why = result.success ? null : cause(mission, sys, track, result, plan);
    const guessed = spotError();
    const last = flight.lastNearest;
    flight.lastNearest = why?.nearest ?? null;
    if (result.success) {
      keepWin(flight);
      flight.won = { count: result.count, fuel: result.fuel, burns: real(plan).length, open: mission.stars.filter((_, i) => !result.stars[i].met).map((s) => s.label), guessed };
      celebrate();
    } else {
      flight.misses++;
      // keep the ship where it was on this flight, however the plan is changed after
      if (why.ghost) {
        const at = stateAt(track, why.ghost.t);
        why.ghost.ship = { x: at.x, y: at.y };
      }
      flight.verdict = { ...why, guessed, last: why.nearest != null ? last : null, firstDone: result.goals[0].done };
      const planet = why.ghost && why.ghost.body !== sys.center.id && why.ghost.body !== 'station';
      if (why.timing && planet && !mission.test && flight.misses >= TIP_AFTER) {
        const index = plan[flight.selected] ? flight.selected : plan.length - 1;
        const found = whichWay(sys, fly, plan, index, why.ghost.body);
        if (found) flight.way = { ...found, body: why.ghost.body, said: null };
      }
    }
    drawAll();
    drawBrief();
    drawBurns();
  }

  /** How far round its circle the guessed spot was from where the planet was when you got there. */
  function spotError() {
    const { mission, sys, track, spot } = flight;
    if (mission.bet?.type !== 'spot' || spot === null) return null;
    const i = sys.bodies.findIndex((b) => b.id === mission.bet.body);
    const t = arrival(sys, track, i);
    return { degrees: Math.round((Math.abs(angleBetween(spot, bearing(sys, i, t))) * 180) / Math.PI), t };
  }

  function celebrate() {
    const { mission, won } = flight;
    const next = missions[missions.findIndex((m) => m.id === mission.id) + 1];
    cheer.replaceChildren(
      h('p', { class: 'big', 'aria-label': `${won.count} of ${starsIn(mission)} stars` }, starRow(won.count, starsIn(mission))),
      h('div', { class: 'snaps' },
        mission.explain ? btn('Why did it work?', () => {
          cheer.hidden = true;
          // give the reading room: a shorter map until the next launch
          screen.classList.add('reading');
          scrollTo(0, 0);
        }, { class: 'primary small' }) : '',
        next ? btn('Next', () => go(next.id), { class: mission.explain ? 'small' : 'primary small' }) : btn('All missions', () => go('all'), { class: 'small' }),
        btn('✕', () => (cheer.hidden = true), { class: 'small', 'aria-label': 'Close' })));
    cheer.hidden = false;
  }

  // ----------------------------------------------------------------- guess
  function needsGuess() {
    const { mission, guess, spot } = flight;
    const bet = mission.bet;
    if (!bet || record(mission.id)?.won) return false;
    if (bet.type === 'spot') return spot === null;
    return guess === null && (!bet.late || flown());
  }

  function drawBet() {
    const { mission, guess, spot } = flight;
    const bet = mission.bet;
    betCard.hidden = !bet || !!flight.won || !!record(mission.id)?.won || (bet.late && guess === null && !flown());
    if (betCard.hidden) return;
    if (bet.type === 'spot') {
      betCard.replaceChildren(h('h2', {}, 'Guess first'), h('p', {}, spot === null ? bet.ask : 'Guess placed: the pink diamond. Tap the ring again to move it, or launch.'));
      return;
    }
    if (guess === null) {
      betCard.replaceChildren(h('h2', {}, 'Guess first'), h('p', {}, bet.ask),
        h('div', { class: 'snaps' }, ...bet.options.map((o, i) => btn(o, () => {
          flight.guess = i;
          drawBet();
          drawHud();
        }, { class: 'small' }))));
      return;
    }
    betCard.replaceChildren(h('p', {}, `You said: ${bet.options[guess]}. Fly it and see.`));
  }

  /** What the guess turned out to be worth, for the card after landing. */
  function guessLine(guessed) {
    const { mission, guess } = flight;
    const bet = mission.bet;
    if (bet?.type === 'spot') {
      if (!guessed) return '';
      const name = bet.body === 'moon' ? 'the Moon' : nameOf(bet.body);
      return h('p', { class: guessed.degrees <= 15 ? 'good' : 'muted' },
        `${guessed.degrees <= 15 ? '✓ ' : ''}When you reached ${name}’s orbit (${when(guessed.t)}), it was ${guessed.degrees}° from your guess.`);
    }
    if (!bet || guess === null || !flight.won) return '';
    const right = guess === bet.answer;
    return h('div', { class: 'said' },
      h('p', { class: right ? 'good' : 'bad' }, right ? `✓ You called it: ${bet.options[guess]}.` : `✗ You said “${bet.options[guess]}”. It is: ${bet.options[bet.answer]}.`),
      h('p', {}, bet.after));
  }

  // --------------------------------------------------------------- verdict
  /** After a launch: why it missed, or why it worked. */
  function drawVerdict() {
    const { mission, won, verdict, landed, launch: flying } = flight;
    verdictCard.hidden = mission.free || !!flying || (!won && !verdict);
    if (verdictCard.hidden) return;
    verdictCard.classList.toggle('won', !!won);
    const next = missions[missions.findIndex((m) => m.id === mission.id) + 1];
    if (won) {
      const ex = mission.explain;
      const said = record(mission.id)?.explained;
      const question = ex && h('div', { class: 'explain' },
        h('h3', {}, ex.ask),
        h('div', { class: 'choices' }, ...ex.options.map((o, i) => btn(o, async () => {
          await save(mission.id, { explained: i });
          drawVerdict();
        }, { class: `small${said != null && i === ex.answer ? ' right' : said === i ? ' wrong' : ''}`, disabled: said != null }))),
        said != null ? h('p', {}, h('strong', {}, said === ex.answer ? '✓ Yes. ' : '✗ Not quite. '), ex.why) : '');
      verdictCard.replaceChildren(...[
        h('h2', {}, 'Mission done ', h('span', { class: 'stars on' }, starRow(won.count, starsIn(mission)))),
        h('p', {}, `${won.fuel.toFixed(3)} km/s with ${won.burns} burn${won.burns === 1 ? '' : 's'}.${won.open.length ? ` Still to earn: ${won.open.join(' · ')}.` : ''}`),
        guessLine(won.guessed),
        question,
        (!ex || said != null) && mission.learned ? h('p', {}, mission.learned) : '',
        h('div', { class: 'snaps' },
          next ? btn(`Next: ${next.title}`, () => go(next.id), { class: 'primary' }) : btn('All missions', () => go('all'), { class: 'primary' }),
          btn('Share', () => share())),
      ].filter(Boolean));
      return;
    }
    const tips = !mission.test && flight.misses >= TIP_AFTER;
    const hints = mission.hints ?? [];
    const stuck = flight.misses >= HINT_AFTER && flight.hints < hints.length;
    verdictCard.replaceChildren(...[
      h('h2', {}, landed ? 'What happened' : 'Last launch'),
      verdict.firstDone && mission.goals.length > 1 ? h('p', { class: 'good' }, '✓ First goal done. Now the second.') : '',
      h('p', {}, verdict.text),
      verdict.last != null ? h('p', { class: verdict.nearest < verdict.last ? 'good' : 'bad' }, `Last launch: ${far(verdict.last)}. ${verdict.nearest < verdict.last ? 'Closer.' : 'Further off.'}`) : '',
      wayBox(),
      verdict.ghost ? h('p', { class: 'muted' }, 'The pink outline on the map shows where it was then.') : '',
      guessLine(verdict.guessed),
      flight.tip ? h('p', { class: 'tip' }, flight.tip) : '',
      ...hints.slice(0, flight.hints).map((t) => h('p', { class: 'tip' }, t)),
      (tips && landed && !flight.tip && !flight.way) || stuck ? h('div', { class: 'snaps' },
        tips && landed && !flight.tip && !flight.way ? btn('Get a tip', () => getTip(), { class: 'small' }) : '',
        stuck ? btn('Show a hint', () => {
          flight.hints++;
          drawVerdict();
          drawBrief();
        }, { class: 'small' }) : '') : '',
    ].filter(Boolean));
  }

  /** Earlier or later? Answer, then see the two flights' gaps. */
  function wayBox() {
    const { way, landed } = flight;
    if (!way || !landed) return '';
    const name = way.body === 'moon' ? 'the Moon' : nameOf(way.body);
    const gap = (d) => `${Math.abs(Math.round(d))}° ${d > 0 ? 'ahead' : 'behind'}`;
    const answer = (later) => () => {
      way.said = later;
      drawVerdict();
    };
    if (way.said === null) {
      return h('div', { class: 'explain' }, h('h3', {}, `To get there when ${name} does, should you burn earlier or later?`),
        h('div', { class: 'snaps' }, btn('Earlier', answer(false), { class: 'small' }), btn('Later', answer(true), { class: 'small' })));
    }
    return h('p', { class: way.said === way.later ? 'good' : 'bad' },
      `${way.said === way.later ? '✓' : '✗'} ${way.later ? 'Later' : 'Earlier'}. Flown: ${Math.round(way.step) || way.step.toFixed(1)} days ${way.later ? 'later' : 'earlier'} takes ${name} from ${gap(way.from)} to ${gap(way.to)}.`);
  }

  /** Fly small changes of the chosen burn and say which one gets closer. */
  function getTip() {
    const { mission, sys, plan, verdict } = flight;
    const mine = flight, key = JSON.stringify(plan);
    const index = plan[flight.selected] ? flight.selected : plan.length - 1;
    // a miss about timing is fixed by timing, so look there first
    const tries = verdict?.timing ? [['when'], undefined] : [undefined];
    let it = search(mission, sys, copyPlan(plan), index, tries.shift());
    flight.tip = 'Flying a few changes…';
    drawVerdict();
    const step = () => {
      if (flight !== mine || JSON.stringify(mine.plan) !== key) return;
      const next = it.next();
      if (next.done && !next.value && tries.length) it = search(mission, sys, copyPlan(plan), index, tries.shift());
      else if (next.done) {
        mine.tip = next.value ? `Flown and checked: ${next.value.text}, and you get closer.` : 'No small change helps. Try another moment entirely.';
        return drawVerdict();
      }
      setTimeout(step);
    };
    setTimeout(step);
  }

  function keepWin(mine) {
    const { mission, result, plan } = mine;
    const old = record(mission.id);
    const met = mission.stars.map((_, i) => !!old?.met?.[i] || result.stars[i].met);
    const better = !old?.won || result.fuel < old.fuel - 1e-9;
    save(mission.id, { won: true, met, fuel: better ? round(result.fuel) : old.fuel, best: better ? copyPlan(plan) : old.best });
    keepStorage();
  }

  async function share() {
    const { mission, won, track } = flight;
    play(false);
    cheer.hidden = true;
    const mine = flight;
    const chosen = flight.selected;
    flight.selected = -1; // no drag handles in the picture
    flight.sharing = true;
    setTime(track.t[track.n - 1]); // the whole path drawn
    await shareFlight(canvas, {
      title: mission.title,
      stars: starRow(won.count, starsIn(mission)),
      line: `${won.fuel.toFixed(3)} km/s, ${won.burns} burn${won.burns === 1 ? '' : 's'}. Can you do it on less?`,
    }, toast);
    if (flight !== mine) return;
    mine.sharing = false;
    mine.selected = chosen;
    setTime(mine.time);
  }

  // Faint paths for the same plan with the first burn a little off.
  let ghostTimer;
  function ghosts() {
    clearTimeout(ghostTimer);
    flight.ghosts = [];
    const first = flight.plan.findIndex((b) => b.pro || b.out);
    if (!flight.spread || first < 0 || !seenAll()) return;
    const mine = flight;
    ghostTimer = setTimeout(() => {
      mine.ghosts = [-4, -3, -2, -1, 1, 2, 3, 4].map((k) => ({ track: fly(mine.plan.map((b, i) => (i === first ? { ...b, pro: b.pro + k * 0.0025 } : b))) }));
      if (flight === mine) refreshMap();
    }, 120);
  }

  function marks() {
    const { mission, sys, track } = flight;
    const out = [];
    const targets = new Set([...mission.goals, ...mission.stars.map((s) => s.goal).filter(Boolean)].filter((g) => g.type === 'flyby').map((g) => g.body));
    // one mark a body, at its closest pass, so that labels do not pile up
    for (const b of sys.bodies) {
      const passed = track.visits.some((v) => v.body === b.id && !v.bornInside);
      if (!passed && !(targets.has(b.id) && flight.plan.length)) continue;
      const { d, t } = track.nearest[b.id];
      // the ghost of the last launch already labels its planet
      if (t <= knownNow() && b.id !== flight.verdict?.ghost?.body) out.push({ body: b.id, t, label: distanceText(Math.max(0, d - b.radius)) });
    }
    return out;
  }

  /** What to aim for, drawn on the map. */
  function rings() {
    const { mission, sys, result, landed } = flight;
    const next = landed ? result.goals.findIndex((g) => !g.done) : 0;
    return mission.goals.flatMap((g, k) => {
      const state = landed && result.goals[k].done ? 'done' : k === next ? 'next' : 'later';
      const body = sys.bodies.findIndex((b) => b.id === g.body);
      const radius = body < 0 ? sys.center.radius : sys.bodies[body].radius;
      if (g.type === 'distance') return [{ body: -1, r: g.km, label: 'reach here', state }];
      if (g.type === 'within') return [{ body: -1, r: g.km, label: 'get inside', state }];
      if (g.type === 'orbit' && g.periAlt) return [{ body, r: radius + (g.periAlt[0] + g.periAlt[1]) / 2, label: 'circle here', state }];
      if (g.type === 'flyby') return [{ body, r: radius + g.maxAlt, label: 'target', state }];
      return [];
    });
  }

  function refreshMap() {
    const { sys, track, plan, selected, time, mission, verdict, spot } = flight;
    const here = !flight.playing && !flight.launch && !flight.sharing && !plan.some((b) => Math.abs(b.day * DAY - time) < 1);
    const bet = mission.bet?.type === 'spot' ? sys.bodies.findIndex((b) => b.id === mission.bet.body) : -1;
    map.set({
      sys, track, plan, selected, time,
      known: knownNow(),
      // how long the engine's flame shows after a burn, while watching
      flare: flight.launch ? (flight.launch.t1 - flight.launch.t0) / 25 : 0,
      guide: flight.guide ?? null,
      grab: here && plan.length < MAX_BURNS,
      invite: isFirst() && !plan.length,
      marks: marks(),
      rings: rings(),
      // where the planet was when the last launch crossed its path
      ghost: !flight.launch && verdict?.ghost ? { body: sys.bodies.findIndex((b) => b.id === verdict.ghost.body), t: verdict.ghost.t, ship: verdict.ghost.ship } : null,
      pick: bet >= 0 && needsOrMayMove() ? bet : -1,
      spot: bet >= 0 && spot !== null ? { body: bet, angle: spot } : null,
      spread: (flight.ghosts ?? []).map((g) => (g.seen ? g : Object.assign(g, { seen: new Map() }))),
      // a shorter arrow on a short map, so the knob stays within reach
      pxPerKms: Math.max(30, Math.min(70, canvas.clientHeight * 0.16 || 70)) / (mission.free ? 8 : mission.budget),
    });
  }
  const needsOrMayMove = () => !flight.launch && !flight.landed && !record(flight.mission.id)?.won;

  function setTime(t) {
    const end = flight.launch ? endOf() : Math.min(endOf(), knownNow());
    flight.time = Math.max(0, Math.min(end, t));
    slider.value = String(flight.time);
    drawNow();
    refreshMap();
  }

  function drawNow() {
    const { sys, track, time } = flight;
    clock.textContent = when(time);
    const s = stateAt(track, time);
    const i = dominantBody(sys, time, s.x, s.y, -1);
    const host = i < 0 ? sys.center : sys.bodies[i];
    const p = bodyState(sys, i, time);
    const x = s.x - p.x, y = s.y - p.y, vx = s.vx - p.vx, vy = s.vy - p.vy;
    const r = Math.hypot(x, y);
    // sitting beside a planet whose pull is off reads as circling the Sun
    const beside = i >= 0 && i === track.home && r < host.radius * 3;
    if (beside) {
      const c = stateAt(track, time);
      now.textContent = `Beside ${host.name} · ${speed(Math.hypot(c.vx, c.vy))} around the ${sys.center.name}`;
      return;
    }
    const o = orbitOf(host.mu, x, y, vx, vy);
    const height = (d) => (host.id === 'sun' ? far(d) : distanceText(Math.max(0, d - host.radius)));
    const from = host.id === 'sun' ? `${far(r)} from the Sun` : `${height(r)} above ${host.name}`;
    const shape = !o.bound ? 'on a path that leaves' : o.e < 0.02 ? 'on a circle' : `orbit ${height(o.peri).replace(/ km$/, '')} to ${height(o.apo)}`;
    now.textContent = `${from} · ${speed(Math.hypot(vx, vy))} · ${shape}`;
  }

  function play(on) {
    if (!flight) return;
    if (on) stopLaunch();
    flight.playing = on;
    playButton.textContent = on ? '❚❚' : '▶';
    playButton.setAttribute('aria-label', on ? 'Pause' : 'Play');
    if (!on) return;
    const end = Math.min(endOf(), knownNow());
    if (flight.time >= end - 1) flight.time = 0;
    const rate = end / 12; // everything you can see, in about twelve seconds
    let last = performance.now();
    const mine = flight;
    const step = (ms) => {
      if (flight !== mine || !mine.playing) return;
      setTime(mine.time + (rate * Math.min(100, ms - last)) / 1000);
      last = ms;
      if (mine.time >= end - 1) return play(false);
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  function drawViews() {
    const { sys } = flight;
    const all = [sys.center, ...sys.bodies];
    views.hidden = all.length < 2;
    views.replaceChildren(...all.map((b, i) => btn(`${b.name} view`, () => {
      map.frame(i === 0 ? null : b.id);
      for (const other of views.children) other.setAttribute('aria-pressed', 'false');
      views.children[i].setAttribute('aria-pressed', 'true');
      if (i === 0) return fit();
      // close enough to see the bend of a pass
      const pass = flight.track.visits.find((v) => v.body === b.id);
      const d = pass ? pass.d : 0;
      map.focus(d ? Math.max(d * 8, b.radius * 12) : Math.max(b.soi * 0.35, 200));
    }, { 'aria-pressed': i === 0 ? 'true' : 'false' })));
  }

  // ----------------------------------------------------------------- goals
  const nameOf = (id) => [flight.sys.center, ...flight.sys.bodies].find((b) => b.id === id).name;

  /** How the next unmet goal stands, in a few words. */
  function standing(goal, state) {
    if (goal.type === 'flyby') return `${far(Math.max(0, state.closest - goal.maxAlt))} too far from ${nameOf(goal.body)}`;
    if (goal.type === 'distance') return `${far(goal.km - state.reached)} short`;
    if (goal.type === 'within') return `${far(state.reached - goal.km)} short`;
    return state.text;
  }

  function drawHud() {
    const { mission, result, plan, track, landed, verdict } = flight;
    const fuel = result.fuel;
    const over = !mission.free && fuel > mission.budget + 1e-9;
    const bar = h('span', { class: `gauge${over ? ' over' : ''}` }, h('span', {}));
    bar.firstChild.style.width = `${Math.min(100, (100 * fuel) / (mission.free ? 20 : mission.budget))}%`;
    const first = h('span', { class: 'row1' }, h('span', { class: 'fuel' }, mission.free ? `Fuel used ${speed(fuel)}` : `Fuel ${fuel.toFixed(3)} of ${mission.budget.toFixed(2)} km/s`), mission.free ? '' : bar);
    let text, tone = '';
    const next = result.goals.findIndex((g) => !g.done);
    const all = seenAll();
    if (flight.launch) text = 'Flying…';
    else if (mission.free) text = track.crash ? `You hit ${nameOf(track.crash.body)}` : plan.length ? 'Free play: go anywhere' : 'Free play: add a burn to set off';
    else if (landed && result.success) {
      text = `Done ${starRow(result.count, starsIn(mission))} · tap for details`;
      tone = 'won';
    } else if (landed && verdict) {
      text = verdict.text.split('. ')[0].replace(/\.?$/, '.');
      tone = 'bad';
    } else if (!flown()) text = mission.goals[0].label;
    else if (needsGuess()) text = 'Make your guess, then launch.';
    else if (!all) text = 'Launch to see where this takes you.';
    else if (track.crash) {
      text = `This path hits ${nameOf(track.crash.body)}.`;
      tone = 'bad';
    } else if (result.success) text = mission.goals.at(-1).label;
    else if (next < 0) {
      text = `There, but ${(result.fuel - mission.budget).toFixed(2)} km/s over budget`;
      tone = 'bad';
    } else text = `${result.goals.length > 1 ? `Goal ${next + 1}: ` : ''}${standing(mission.goals[next], result.goals[next])}`;
    hud.className = `hud ${tone}`;
    hud.replaceChildren(first, h('span', { class: 'state' }, text));
  }

  function drawActions() {
    const { mission, launch: flying, plan, landed } = flight;
    launchButton.hidden = !!mission.free;
    launchButton.textContent = flying ? 'Skip' : landed ? 'Launch again' : 'Launch';
    launchButton.disabled = !flying && !flown();
    restartButton.disabled = !plan.length;
    quick.hidden = !!flight.mission.free || !!flying || !flight.misses || !plan[flight.selected];
    undoButton.disabled = !flight.history.length;
    // until the first push of the first mission, only what that push needs
    stage.classList.toggle('bare', isFirst() && !plan.length);
  }

  function drawGoals() {
    const { mission, result, plan, landed } = flight;
    drawHud();
    drawActions();
    const spread = h('button', { type: 'button', class: 'small spread', 'aria-pressed': String(flight.spread), onclick: () => {
      flight.spread = !flight.spread;
      ghosts();
      drawGoals();
      refreshMap();
    } }, flight.spread ? 'Hide the near misses' : 'Show what a 0.01 km/s slip does');
    const showSpread = flown() && seenAll() ? spread : '';
    if (mission.free) {
      const { track } = flight;
      const cut = track.stopped && h('p', { class: 'muted' }, `Too many laps to follow: the path stops at ${when(endOf())}.`);
      goalsCard.replaceChildren(h('h2', {}, 'This flight'), h('p', {}, `Fuel used: ${speed(result.fuel)} of speed change.`), cut || '', showSpread);
      return;
    }
    goalsCard.replaceChildren(
      h('h2', {}, mission.goals.length > 1 ? 'Goals, in order' : 'Goal'),
      h('ul', { class: 'goals' }, ...result.goals.map((g) => {
        const done = landed && g.done;
        return h('li', { class: done ? 'done' : '' }, h('span', { class: 'mark', 'aria-hidden': 'true' }, done ? '✓' : '○'),
          h('span', {}, g.label, plan.length && g.text && seenAll() ? h('span', { class: 'note' }, g.text) : ''));
      })),
      h('h3', {}, 'Extra stars'),
      h('ul', { class: 'goals' }, ...mission.stars.map((s, i) => {
        const met = landed && result.stars[i].met;
        return h('li', { class: met ? 'done' : '' }, h('span', { class: 'mark', 'aria-hidden': 'true' }, met ? '★' : '☆'), h('span', {}, s.label));
      })),
      showSpread);
  }

  // ----------------------------------------------------------------- burns
  let fields = null; // the open editor's controls, updated in place while dragging
  let draftTimer, unsaved = null;
  function saveDraft() {
    clearTimeout(draftTimer);
    unsaved?.();
    unsaved = null;
  }
  function keepDraft() {
    clearTimeout(draftTimer);
    const { mission } = flight;
    const draft = copyPlan(flight.plan);
    unsaved = () => save(mission.id, { draft });
    draftTimer = setTimeout(saveDraft, 600);
  }
  addEventListener('pagehide', saveDraft);

  /** Keep the plan as it was, for Undo. One drag or held button is one step. */
  function remember(fresh) {
    const at = Date.now();
    if (fresh || at - flight.stamp > 400) {
      flight.history.push(copyPlan(flight.plan));
      if (flight.history.length > 40) flight.history.shift();
    }
    flight.stamp = at;
  }

  /** Any change of plan ends a flight in progress and puts the banner away. */
  function changing() {
    stopLaunch();
    play(false);
    cheer.hidden = true;
    keepDraft();
  }

  function replan(plan, selected) {
    changing();
    flight.plan = plan;
    flight.selected = Math.min(selected, plan.length - 1);
    keepDraft();
    recompute();
    drawBurns();
  }

  function undo() {
    const was = flight.history.pop();
    if (!was) return;
    flight.stamp = 0;
    replan(was, flight.selected < 0 ? was.length - 1 : flight.selected);
  }

  function restart() {
    if (!flight.plan.length) return;
    remember(true);
    flight.time = 0;
    flight.verdict = null;
    flight.won = null;
    flight.tip = '';
    screen.classList.remove('reading');
    replan([], -1);
    map.frame(null);
    drawViews();
    fit();
  }

  /** A drag that starts on the probe is a burn right there. */
  function grabProbe() {
    stopLaunch();
    play(false);
    let i = flight.plan.findIndex((b) => Math.abs(b.day * DAY - flight.time) < 1);
    if (i < 0) {
      if (flight.plan.length >= MAX_BURNS) return null;
      addBurn();
      i = flight.plan.length - 1;
    }
    const burn = flight.track.burns.find((b) => b.index === i);
    return burn && { index: i, axes: burn.axes, pro: flight.plan[i].pro, out: flight.plan[i].out };
  }

  let pending = 0;
  const later = () => (pending ||= requestAnimationFrame(() => {
    pending = 0;
    if (!flight) return;
    recompute();
    showFields();
  }));

  function setBurn(i, values) {
    changing();
    remember();
    Object.assign(flight.plan[i], values);
    keepDraft();
    showFields();
    later();
  }

  const burnHere = () => flight.plan.some((b) => Math.abs(b.day * DAY - flight.time) < 1);

  function addBurn() {
    if (burnHere() || flight.plan.length >= MAX_BURNS) return;
    changing();
    remember(true);
    flight.plan.push({ day: round(flight.time / DAY, 6), pro: 0, out: 0 });
    flight.selected = flight.plan.length - 1;
    keepDraft();
    recompute();
    drawBurns();
  }

  function removeBurn() {
    remember(true);
    const at = flight.selected;
    const [gone] = flight.plan.splice(at, 1);
    const mine = flight;
    changing();
    flight.selected = Math.min(at, flight.plan.length - 1);
    recompute();
    drawBurns();
    toast('Burn removed', 'Undo', () => {
      if (flight !== mine) return;
      mine.plan.splice(at, 0, gone);
      mine.selected = at;
      keepDraft();
      recompute();
      drawBurns();
    });
  }

  /** Moments worth jumping the chosen burn to, found by flying the plan without it. */
  function snaps() {
    const { sys, plan, selected } = flight;
    const others = plan.filter((_, i) => i !== selected);
    const after = Math.max(0, ...plan.slice(0, selected).map((b) => b.day * DAY));
    const track = fly(others);
    const out = [];
    for (const v of track.visits) {
      if (v.bornInside || v.t <= after) continue;
      const j = sys.bodies.findIndex((b) => b.id === v.body);
      const k = indexAt(track, v.t);
      const exact = turningPoint(sys, track, j, track.t[Math.max(0, k - 1)], track.t[Math.min(track.n - 1, k + 2)]);
      out.push([`Closest to ${sys.bodies[j].name}`, exact]);
    }
    // the next high and low points around whatever holds the probe
    const s = stateAt(track, after + 1);
    const i = dominantBody(sys, after + 1, s.x, s.y, track.home);
    const r = (k) => {
      const p = bodyState(sys, i, track.t[k]);
      return Math.hypot(track.x[k] - p.x, track.y[k] - p.y);
    };
    // a turning point counts once the distance has really changed, so that the
    // ripple on a circle is not mistaken for one
    let high = null, low = null, most = 0, least = Infinity;
    for (let k = 1; k + 1 < track.n && (high === null || low === null); k++) {
      if (track.t[k] <= after) continue;
      const [a, b, c] = [r(k - 1), r(k), r(k + 1)];
      most = Math.max(most, b);
      least = Math.min(least, b);
      if (high === null && b >= a && b > c && b - least > 0.02 * b) high = turningPoint(sys, track, i, track.t[k - 1], track.t[k + 1]);
      if (low === null && b <= a && b < c && most - b > 0.02 * most) low = turningPoint(sys, track, i, track.t[k - 1], track.t[k + 1]);
    }
    if (high !== null) out.push(['Highest point', high]);
    if (low !== null) out.push(['Lowest point', low]);
    const until = knownUntil(flight.mission, others, flight.flown);
    return out.filter(([, t]) => t <= until).slice(0, 5);
  }

  const chipText = (i) => `${i + 1}: ${Math.hypot(flight.plan[i].pro, flight.plan[i].out).toFixed(2)} km/s`;
  const signed = (v) => `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(3)} km/s`;

  function showFields() {
    if (!fields) return;
    const b = flight?.plan[flight.selected];
    if (!b) return;
    if (fields.timeText) fields.timeText.textContent = when(b.day * DAY);
    fields.pro.textContent = signed(b.pro);
    if (fields.out) fields.out.textContent = signed(b.out);
    fields.chip.textContent = chipText(flight.selected);
    const coachBox = burnsCard.querySelector('.coach');
    if (coachBox) coachBox.textContent = coachText();
  }

  /** Walk a newcomer through the very first mission. */
  function coachText() {
    const { plan, result, landed } = flight;
    if (landed && result.success) return 'You did it.';
    if (!plan.length) return 'Drag the probe the way it points.';
    if (result.goals.every((g) => g.done)) return result.success ? 'Now press Launch.' : 'Too much fuel. Push a little less.';
    return 'Further. Watch the far side rise.';
  }

  function drawBurnButton() {
    const button = burnsCard.querySelector('.add');
    if (!button || !flight) return;
    const taken = burnHere();
    const n = flight.plan.length;
    button.disabled = taken || n >= MAX_BURNS;
    button.textContent = !n ? '+ Add a burn' : taken ? `Tap the path to place burn ${n + 1}` : `+ Burn ${n + 1} here`;
  }

  function drawBurns() {
    fields = null;
    const { plan, selected, mission } = flight;
    const chips = plan.map((b, i) => btn(chipText(i), () => {
      stopLaunch();
      flight.selected = i;
      setTime(b.day * DAY);
      drawBurns();
      refreshMap();
    }, { class: 'chip', 'aria-pressed': String(i === selected), 'aria-label': `Burn ${i + 1}` }));
    const add = btn('', addBurn, { class: `add${plan.length || !isFirst() ? ' primary' : ''}` });
    const coach = isFirst() ? h('p', { class: 'coach' }, coachText()) : '';
    const head = h('div', { class: 'chips' }, ...chips, add);
    if (selected < 0 || !plan[selected]) {
      burnsCard.replaceChildren(h('h2', {}, 'Burns'), coach, head,
        h('p', { class: 'muted' }, plan.length ? 'Tap a burn to change it.' : 'Or drag the probe on the map.'));
      return drawBurnButton();
    }
    // a level shows the controls it is about; the rest are one tap away
    const shows = (key) => flight.more || !mission.tools || mission.tools.includes(key) || (key !== 'when' && !!plan[selected][key]);
    const made = { chip: chips[selected] };
    const limit = limitOf();
    const speedDial = (key, name) => {
      const add_ = (d) => setBurn(flight.selected, { [key]: round(clamp(flight.plan[flight.selected][key] + d, limit)) });
      const d = dial({ name, onSlide: (n, fine) => add_(n * (fine ? 0.002 : 0.02)), onNudge: (sign) => add_(sign * 0.001) });
      made[key] = d.value;
      return d.node;
    };
    const days = mission.days;
    const coarse = Math.max(60, (days * DAY) / 600);
    const tick = days <= 1 ? 10 : days <= 30 ? 60 : days <= 100 ? 600 : 6 * 3600;
    const moveTo = (t) => setBurn(flight.selected, { day: round(Math.max(0, Math.min(days * DAY, t)) / DAY, 6) });
    const shift = (d) => moveTo(flight.plan[flight.selected].day * DAY + d);
    let whenBox = '';
    if (shows('when')) {
      const d = dial({ name: 'When', onSlide: (n, fine) => shift(n * (fine ? coarse / 12 : coarse)), onNudge: (sign) => shift(sign * tick) });
      made.timeText = d.value;
      const list = snaps();
      d.node.append(list.length ? h('div', { class: 'snaps' }, h('span', { class: 'muted' }, 'Jump to'), ...list.map(([label, t]) => btn(label, () => moveTo(t), { class: 'small' }))) : h('p', { class: 'muted' }, 'You can also drag the numbered dot along the path.'));
      whenBox = d.node;
    }
    const pro = speedDial('pro', 'Forward');
    const out = shows('out') ? speedDial('out', 'Sideways') : '';
    const hidden = ['when', 'out'].some((k) => !shows(k));
    fields = made;
    burnsCard.replaceChildren(...[
      h('h2', {}, 'Burns'), coach, head, pro, whenBox, out,
      h('div', { class: 'snaps' },
        hidden && btn('More controls', () => {
          flight.more = true;
          drawBurns();
        }, { class: 'small' }),
        btn('Remove this burn', removeBurn, { class: 'danger small' })),
    ].filter(Boolean));
    showFields();
    drawBurnButton();
  }

  // ---------------------------------------------------------------- passes
  let passKey = '';
  function drawPasses() {
    const list = flight.passes.filter((p) => !p.hit).slice(0, 4);
    passCard.hidden = !list.length;
    if (!list.length) {
      passKey = '';
      return passCard.replaceChildren();
    }
    const canvases = [];
    const blocks = list.map((p) => {
      const picture = h('canvas', { class: 'triangle', 'aria-label': 'Arrow picture of the pass' });
      canvases.push([picture, p]);
      const host = p.host.id === 'sun' ? 'around the Sun' : `around ${p.host.name}`;
      const change = p.done ? p.hostOut - p.hostIn : 0;
      return h('div', { class: 'pass' },
        h('h3', {}, `${p.body.name}, ${when(p.t)}`),
        h('p', {}, `${distanceText(Math.max(0, p.altitude))} above it.`, p.done ? ` Your path turned ${p.turn.toFixed(0)}°.` : ''),
        h('table', {},
          h('tr', {}, h('th', {}, 'Speed'), h('th', {}, 'going in'), h('th', {}, 'coming out')),
          h('tr', {}, h('th', {}, `past ${p.body.name}`), h('td', {}, speed(p.speedIn)), h('td', {}, p.done ? speed(p.speedOut) : 'still there')),
          h('tr', {}, h('th', {}, host), h('td', {}, speed(p.hostIn)), h('td', {}, p.done ? speed(p.hostOut) : '…'))),
        p.done ? h('p', { class: change > 0.05 ? 'good' : change < -0.05 ? 'bad' : 'muted' }, Math.abs(change) <= 0.05 ? 'Speed hardly changed: the pass mostly steered you.' : `${change > 0 ? 'Slingshot: you gained' : 'Brake: you lost'} ${speed(Math.abs(change))} ${host}, for free.`) : '',
        picture);
    });
    passCard.replaceChildren(
      h('h2', {}, 'What each pass did'),
      h('p', { class: 'legend' }, h('span', { class: 'k planet' }, 'planet'), h('span', { class: 'k in' }, 'you, seen from it: in'), h('span', { class: 'k out' }, 'out'), h('span', { class: 'k sum-in' }, 'added together: in'), h('span', { class: 'k sum-out' }, 'out')),
      h('p', { class: 'muted' }, 'Seen from the planet, you leave as fast as you came, only turned. Add the planet’s own motion and the total changes. (The picture leaves out the pull of the middle body during the pass; the numbers do not.)'),
      ...blocks);
    requestAnimationFrame(() => canvases.forEach(([c, p]) => drawTriangle(c, p)));
  }

  // ----------------------------------------------------------------- brief
  function drawBrief() {
    const { mission } = flight;
    const all = mission.hints ?? [];
    // on a test flight you are on your own until you have really tried
    const offer = !mission.test || flight.misses >= HINT_AFTER;
    const hints = h('ul', { class: 'hints' }, ...all.slice(0, flight.hints).map((t) => h('li', {}, t)));
    const more = offer && flight.hints < all.length && btn(flight.hints ? 'Another hint' : 'Show a hint', () => {
      flight.hints++;
      drawBrief();
    }, { class: 'small' });
    const own = mission.id.startsWith('mine-');
    const free = mission.free && h('div', { class: 'snaps' },
      btn(own ? 'Change this system' : 'Make a copy and change it', () => {
        const id = mission.id.slice(5);
        const setup = own ? store.get('setups', id).setup : { ...PRESETS.find((p) => `play-${p.id}` === mission.id), name: `${mission.title} (mine)`, note: undefined };
        openSetupEditor(setup, async (next) => {
          if (!own) return newSetup(next);
          await store.update('setups', id, { setup: next, name: next.name });
          open(mission.id);
          drawTitle();
        });
      }, { class: 'small' }),
      own ? btn('Delete', async () => {
        const id = mission.id.slice(5);
        await store.remove('setups', id);
        go('all');
        toast('System deleted', 'Undo', () => store.restore('setups', id).then(drawHome));
      }, { class: 'danger small' }) : '');
    const best = record(mission.id)?.best;
    briefCard.replaceChildren(
      h('h2', {}, mission.free ? 'About' : mission.test ? 'Test flight' : 'The mission'),
      h('p', {}, mission.brief),
      hints, more || '', free || '',
      best ? btn(`Load your best flight (${record(mission.id).fuel.toFixed(3)} km/s)`, () => {
        remember(true);
        replan(copyPlan(best), 0);
      }, { class: 'quiet small' }) : '',
      mission.free ? '' : aboutReal());
  }

  // --------------------------------------------------------------- routing
  const back = $('back');
  // the first screen is a flight, not a list: the next one not yet won
  const upNext = () => missions.find((m) => !record(m.id)?.won)?.id;
  function drawTitle(title) {
    $('title').textContent = title ?? 'Orbit Playground';
    back.hidden = !title;
    document.body.classList.toggle('flying', !!title);
  }

  function show() {
    const id = location.hash.slice(1);
    saveDraft();
    if (flight) {
      flight.launch = null;
      flight.playing = false;
    }
    flight = null;
    fields = null;
    lab.close();
    const want = id || upNext() || 'all';
    // name the screen in the address, so that Back returns to this one
    if (!id) {
      try {
        history.replaceState(null, '', `#${want}`);
      } catch { /* a framed page may not allow it; only Back is affected */ }
    }
    const opened = want !== 'all' && open(want);
    if (!opened) {
      home.hidden = false;
      screen.hidden = true;
      drawHome();
    }
    drawTitle(opened ? flight?.mission.title ?? missions.find((m) => m.id === want)?.title : null);
  }

  const go = (id) => {
    if (location.hash.slice(1) === id) return show();
    location.hash = id;
  };
  back.addEventListener('click', () => go('all'));
  addEventListener('hashchange', show);
  // another device, or this one's sync, changed something
  store.subscribe(({ source }) => {
    if (source !== 'local' && !flight && !home.hidden) drawHome();
  });
  show();
}
