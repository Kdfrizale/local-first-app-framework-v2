// One job: the goal on screen, the controls for its kind of crane, and what it
// taught once it is done.
import { startJob, act, openGaps, nameOf, starsOf, zipCost, CHOICES, CARGO, ROUNDS } from '../core/jobs.js';
import { why } from '../core/why.js';
import { coach, INTROS } from '../core/coach.js';
import { fewestPossible, knownLighter, someOrder, factorial, countOrders, learn, inversions } from '../core/knowledge.js';
import { SORTS, runSort } from '../core/sorts.js';
import { ORDERS, SCARCE, judge } from '../core/dispatch.js';
import { FACTS } from '../core/facts.js';
import { BETS } from '../core/bets.js';
import { h, box, moving, buzz, balance, knowledgeMap, player, drawBars, draggable, celebrate, sail, num } from './parts.js';

export function factList(ids) {
  return h('ul', { class: 'facts' }, ...ids.map((id) => {
    const f = FACTS[id];
    return h('li', {}, h('b', {}, f.who), ' ', f.text, ' ',
      f.url ? h('a', { href: f.url, target: '_blank', rel: 'noopener noreferrer' }, f.src) : null);
  }));
}

export const starRow = (n) => h('span', { class: 'stars', 'aria-label': `${n} of 3 stars` }, ...[1, 2, 3].map((k) => h('i', { class: k <= n ? 'on' : '' }, k <= n ? '★' : '☆')));

const plural = (unit, k) => (k === 1 ? unit : unit === 'pass' ? 'passes' : `${unit}s`);
// Steps that only move things, so they can be taken back. A weighing cannot.
const MOVES = new Set(['swap', 'drop', 'take', 'unload', 'fanin', 'digit', 'rest', 'zip', 'crane', 'finish']);
// Restarts and finishes short of three stars: after those, more help is offered.
const misses = new Map();

// A replay of one crane on the row this job began with.
function replay(start, sorts, clock) {
  const host = h('div', { class: 'replay' });
  const canvas = h('canvas', { class: 'bars tall', 'aria-hidden': 'true' });
  const line = h('p', { class: 'muted', role: 'status' });
  let run = 0;
  const play = (id) => {
    const mine = ++run;
    const yard = runSort(id, start, { trace: true });
    const p = player(start, yard);
    const speed = Math.max(4, p.total / 9); // about nine seconds at most
    let last = performance.now();
    let time = 0;
    const tick = (now) => {
      if (mine !== run || !host.isConnected) return;
      time += (Math.min(100, now - last) / 1000) * speed;
      last = now;
      p.to(time);
      drawBars(canvas, p.values, Math.max(...start), p.hot, p.put, p.finished);
      line.textContent = `${SORTS[id].name}: ${num(p.weighings)} weighings, ${num(p.moves)} moves. ${SORTS[id].how}`;
      if (!p.finished) clock(tick);
    };
    clock(tick);
  };
  // Show the starting row before anything is pressed.
  host.redraw = () => clock(() => host.isConnected && drawBars(canvas, start, Math.max(...start)));
  host.redraw();
  host.append(h('div', { class: 'chips' }, ...sorts.map((id) => h('button', { type: 'button', class: 'chip', onclick: () => play(id) }, `▶ ${SORTS[id].name}`))), canvas, line);
  return host;
}

function betCard(id, onBet) {
  if (!BETS[id]) return null;
  const bet = BETS[id]();
  const out = h('p', { role: 'status' });
  const chips = h('div', { class: 'chips' }, ...bet.options.map((v) => h('button', {
    type: 'button', class: 'chip', 'data-value': v,
    onclick: (e) => {
      for (const b of chips.children) {
        b.disabled = true;
        if (Number(b.dataset.value) === bet.answer) b.classList.add('right');
      }
      e.currentTarget.setAttribute('aria-pressed', 'true');
      out.textContent = `${v === bet.answer ? 'You saw it.' : `It is ${num(bet.answer) === num(bet.value) ? '' : 'about '}${num(bet.answer)}.`} ${bet.after()}`;
      onBet?.();
    },
  }, num(v))));
  return h('div', { class: 'card bet' }, h('p', {}, h('b', {}, 'Place your bet. '), bet.ask), chips, out);
}

// Puts a result on the clipboard, or shows it to copy by hand.
function share(text, host) {
  const byHand = () => {
    const field = h('input', { type: 'text', readonly: true, value: text, class: 'share-text', 'aria-label': 'Your result' });
    host.replaceChildren(field);
    field.select();
  };
  const copy = () => (navigator.clipboard?.writeText(text) ?? Promise.reject()).then(() => host.replaceChildren(h('p', { class: 'good' }, 'Copied. Paste it to someone.')), byHand);
  if (navigator.share) navigator.share({ text }).catch((e) => e?.name !== 'AbortError' && copy());
  else copy();
}

export function mountJob(root, job, options = {}) {
  if (job.mode === 'dispatch') return mountDispatch(root, job, options);
  const { seed = 1, n, onDone, onNext, clock = requestAnimationFrame, custom, best = 0 } = options;
  const spec = n ? { ...job, n } : job;
  const again = (more) => mountJob(root, job, { ...options, ...more });
  let st = startJob(spec, seed);
  let history = [];
  const sel = [];
  let message = '';
  let bad = false;
  let naming = null; // podium: the picks so far
  let hint = -1;
  let spent = false; // the selected pair has been weighed
  let finished = false;
  let forecast = null; // null: decided by where the player is
  let busy = false; // the builder is running its cargoes
  const scaleView = balance();
  const intro = h('p', { class: 'intro' }, INTROS[job.id] ?? '');
  const guide = h('p', { class: 'coach', role: 'status' });
  const goal = h('div', { class: 'goalbar' });
  const stage = h('div', { class: 'stage' });
  const controls = h('div', { class: 'controls' });
  const status = h('p', { class: 'msg', role: 'status' });
  const stats = h('div', { class: 'stats' });
  const side = h('div', { class: 'side' });
  const after = h('div', { class: 'after' });
  const weighs = !['dock', 'radix', 'order', 'build'].includes(job.mode) && !st.visible;
  if (weighs) scaleView.show(null, null, null);
  root.replaceChildren(h('div', { class: 'job' },
    h('div', { class: 'work' },
      h('p', { class: 'brief' }, job.brief),
      intro,
      goal,
      weighs ? scaleView.node : null,
      guide, stage, stats, status, controls),
    side), after);

  const missed = () => misses.get(job.id) ?? 0;
  // Help that shows what a weighing could tell you, before you pay for it.
  const canForecast = () => (st.mode === 'arrivals' && !st.stage || (st.mode === 'yard' && weighs)) && (job.id === 'first' || job.id === 'arrivals' || missed() > 0);
  // Shown while the idea is new (the first job, the first two arrivals) or after a miss.
  const forecasting = () => canForecast() && (forecast ?? (missed() > 0 || (best < 3 && (job.id === 'arrivals' && st.next <= 2))));

  // The true weight of a container, once it is known or visible.
  const weightOf = (id) => {
    if (st.weights) return st.weights[id];
    return someOrder(st.scale.below).indexOf(id) + 1;
  };
  const label = (id) => {
    // The podium proves only the top two, so only they get a number.
    if (st.mode === 'podium') return st.podium?.includes(id) ? `${st.n - st.podium.indexOf(id)}t` : '?';
    return st.visible || st.done ? `${weightOf(id)}t` : '?';
  };
  const known = (x, y) => knownLighter(st.scale.below, x, y) || knownLighter(st.scale.below, y, x);

  function showLast() {
    if (!weighs) return;
    const w = st.scale.log.at(-1);
    if (w) scaleView.show(w[0], w[1], w[1]);
    else scaleView.show(null, null, null);
  }

  function send(action) {
    const r = act(st, action);
    message = r.msg;
    bad = !r.ok;
    buzz(r.ok ? 8 : 30);
    if (r.ok) history.push(action);
    if (r.ok && r.heavy != null) scaleView.show(r.light, r.heavy, r.heavy);
    if (r.ok && action.type !== 'weigh') sel.length = 0;
    if (action.type === 'weigh') spent = r.ok;
    else if (r.ok) spent = false;
    // A marker makes many weighings at once: show the last real one.
    if (r.ok && action.type === 'marker') showLast();
    draw();
    if (st.done && !finished) finish();
  }

  const canUndo = () => !st.done && history.length > 0 && MOVES.has(history.at(-1).type);
  // Taking a move back means playing everything before it again.
  function undo() {
    if (!canUndo()) return;
    const keep = history.slice(0, -1);
    st = startJob(spec, seed);
    for (const a of keep) act(st, a);
    history = keep;
    sel.length = 0;
    message = 'Taken back.';
    bad = false;
    showLast();
    draw();
  }

  function restart() {
    spent = false;
    if (history.length && !st.done) misses.set(job.id, missed() + 1);
    st = startJob(spec, seed);
    history = [];
    sel.length = 0;
    naming = null;
    finished = false;
    message = '';
    bad = false;
    after.replaceChildren();
    showLast();
    draw();
    window.scrollTo(0, 0);
  }

  // Two taps choose a pair. With weights painted on, the pair swaps at once.
  function pick(k, max = 2) {
    if (st.done) return;
    if (spent) {
      spent = false;
      sel.length = 0;
    }
    const at = sel.indexOf(k);
    if (at >= 0) sel.splice(at, 1);
    else {
      if (sel.length === max) sel.length = 0;
      const tooFar = st.neighbours && sel.length === 1 && Math.abs(sel[0] - k) !== 1;
      if (tooFar) sel.length = 0;
      sel.push(k);
      if (tooFar) {
        message = `Only neighbours can swap. ${nameOf(st.row[k])} is picked now: tap one next to it.`;
        bad = false;
        return draw();
      }
    }
    message = '';
    bad = false;
    if (st.visible && st.mode === 'yard' && sel.length === 2) return send({ type: 'swap', i: sel[0], j: sel[1] });
    if (weighs && sel.length === 2 && (st.mode === 'yard' || st.mode === 'podium')) {
      const [x, y] = [...sel].sort((a, b) => a - b).map((v) => (st.mode === 'yard' ? st.row[v] : v));
      if (known(x, y)) {
        const light = knownLighter(st.scale.below, x, y) ? x : y;
        message = `${nameOf(light)} is lighter than ${nameOf(x + y - light)}: your weighings already show it.`;
      }
    }
    draw();
  }

  const button = (text, onclick, { kind = 'tonal', off = false, act = null } = {}) => h('button', { type: 'button', class: kind, onclick, disabled: off, 'data-act': act }, text);
  const stat = (name, value, extra) => h('div', { class: 'stat' }, h('span', {}, name), h('b', {}, value), extra ?? null);

  // The goal: which star is still in reach and how much is left for it.
  function drawGoal() {
    const parts = [];
    if (job.par && !st.done) {
      const m = job.par(st);
      const level = m.used <= m.three ? 3 : m.used <= m.two ? 2 : 1;
      const limit = level === 3 ? m.three : m.two;
      const text = level === 1 ? 'Finish for one star'
          : !m.used ? `Within ${m.three} ${plural(m.unit, m.three)}`
            : `${limit - m.used} ${plural(m.unit, limit - m.used)} left`;
      const meter = h('div', { class: 'meter' });
      meter.style.setProperty('--p', String(level === 1 ? 0 : Math.max(0, 1 - m.used / limit)));
      parts.push(h('div', { class: 'target' }, starRow(level), h('span', {}, text), meter));
    } else if (st.mode === 'build' && !st.done) {
      parts.push(h('div', { class: 'target' }, starRow(st.round), h('span', {}, `Round ${st.round + 1} of ${ROUNDS.length}`)));
    } else if (job.predict && !st.done) {
      const wasted = st.guess !== null && st.swaps + inversions(st.row.map((i) => st.weights[i])) > st.inv;
      const text = st.guess === null ? 'Call the swaps first' : wasted ? 'A swap was wasted. Undo it.' : `Your call: ${st.guess}. Used: ${st.swaps}`;
      parts.push(h('div', { class: `target ${wasted ? 'bad' : ''}` }, starRow(wasted ? 1 : 3), h('span', {}, text)));
    } else parts.push(h('div', { class: 'target' }));
    parts.push(
      h('button', { type: 'button', class: 'tool', onclick: undo, disabled: !canUndo(), hidden: !history.length || st.done, 'aria-label': 'Undo the last move' }, '↶ Undo'),
      h('button', { type: 'button', class: 'tool', onclick: restart, disabled: !history.length, hidden: !history.length, 'aria-label': 'Restart this row' }, '⟳ Restart'));
    goal.replaceChildren(...parts);
  }

  function orderMeter() {
    const left = st.scale.orders();
    const all = factorial(st.scale.n);
    const meter = h('div', { class: 'meter' });
    meter.style.setProperty('--p', String(left <= 1 ? 1 : 1 - Math.log2(left) / Math.log2(all)));
    return stat('Line-ups left', num(left), meter);
  }

  // The ramp is the target: low on the left, high on the right.
  const ramp = () => h('div', { class: 'ramp-row' }, h('span', {}, 'light'), h('div', { class: 'ramp' }), h('span', {}, 'heavy'));

  // Ship it appears once the row could be right: nothing known to be the wrong
  // way round, and enough asked for a chain to exist.
  function canShip() {
    if (st.visible) return st.row.every((id, k) => !k || st.weights[st.row[k - 1]] < st.weights[id]);
    return st.scale.count >= st.n - 1 && !st.row.some((id, k) => k && knownLighter(st.scale.below, id, st.row[k - 1]));
  }

  const draws = {
    yard() {
      const two = sel.length === 2;
      const fresh = job.id === 'first' && !history.length;
      const row = h('div', { class: `row ${st.visible ? '' : 'tight'}` });
      st.row.forEach((id, k) => {
        // Between neighbours: is their order proven, proven wrong, or unknown?
        if (k && !st.visible) {
          const l = st.row[k - 1];
          const state = knownLighter(st.scale.below, l, id) ? 'ok' : knownLighter(st.scale.below, id, l) ? 'wrong' : '';
          row.append(h('i', { class: `link ${state}`, title: state === 'ok' ? 'Proven in order' : state ? 'Proven the wrong way round' : 'Not proven yet' }, state === 'ok' ? '✓' : state ? '✗' : '·'));
        }
        const node = box(id, {
          label: label(id), drop: `pos:${k}`,
          cls: `${sel.includes(k) ? 'sel' : ''} ${st.neighbours && sel.length === 1 && Math.abs(sel[0] - k) > 1 ? 'far' : ''} ${fresh && !sel.length && k < 2 ? 'nudge' : ''}`,
          onclick: () => pick(k),
        });
        if (!st.done) draggable(node, (to) => to.startsWith('pos:') && send({ type: 'swap', i: k, j: Number(to.slice(4)) }));
        row.append(node);
      });
      stage.replaceChildren(row, ramp());
      const calling = st.guess === null;

      let weighText = 'Weigh';
      let settled = false;
      let wrongWay = false;
      if (two && !st.visible) {
        const [i, j] = [...sel].sort((a, b) => a - b);
        const x = st.row[i];
        const y = st.row[j];
        settled = known(x, y);
        wrongWay = knownLighter(st.scale.below, y, x);
        if (!settled && forecasting()) {
          const a = st.scale.below.slice();
          learn(a, x, y);
          const b = st.scale.below.slice();
          learn(b, y, x);
          weighText = `Weigh: leaves ${num(countOrders(a))} or ${num(countOrders(b))} line-ups`;
        }
      }
      const early = job.id === 'first' && !st.scale.count;
      controls.replaceChildren(...st.done ? [] : calling ? [
        h('p', { class: 'label' }, 'How many neighbour swaps will this row take?'),
        h('div', { class: 'chips call' }, ...st.choices.map((v) => h('button', { type: 'button', class: 'chip', onclick: () => send({ type: 'predict', value: v }) }, String(v)))),
      ] : [
        !st.visible && two && !settled ? button(weighText, () => send({ type: 'weigh', i: sel[0], j: sel[1] }), { kind: 'primary', act: 'weigh' }) : null,
        !st.visible && two ? button('Swap', () => send({ type: 'swap', i: sel[0], j: sel[1] }), { kind: wrongWay ? 'primary' : 'tonal', act: 'swap' }) : null,
        canShip() ? button('Ship it', () => send({ type: 'ship' }), { kind: 'ship', act: 'ship' }) : null,
      ].filter(Boolean));

      const items = [];
      if (!st.visible && !early) items.push(stat('Weighings', st.scale.count));
      if (st.visible || st.neighbours) items.push(stat('Swaps', st.swaps));
      if (job.heavy) items.push(stat('Tons lifted', st.tons));
      if (!st.visible && !early) items.push(orderMeter());
      stats.replaceChildren(...items);
    },
    arrivals() {
      const gaps = st.done ? [] : openGaps(st);
      const slot = (g) => h('button', { type: 'button', class: `gap ${gaps.includes(g) ? 'open' : ''}`, 'data-drop': `gap:${g}`, 'aria-label': `Put it in gap ${g + 1}`, onclick: () => send({ type: 'drop', gap: g }) }, h('i'));
      const row = h('div', { class: `row tight ${st.line.length >= 9 ? 'long' : ''}` });
      st.line.forEach((id, k) => {
        if (!st.done) row.append(slot(k));
        // Gaps left if the newcomer proves lighter, or heavier, than this one.
        const split = !st.done && forecasting() && gaps.length > 1 ? [gaps.filter((g) => g <= k).length, gaps.filter((g) => g > k).length] : null;
        row.append(box(id, { label: label(id), drop: `line:${k}`, mark: split && split[0] && split[1] ? `${split[0]}|${split[1]}` : null, onclick: () => send({ type: 'weigh', k }) }));
      });
      if (!st.done) row.append(slot(st.line.length));
      const coming = st.done ? null : box(st.next, { tag: 'div' });
      if (coming) {
        draggable(coming, (to) => {
          const [kind, k] = to.split(':');
          if (kind === 'gap') send({ type: 'drop', gap: Number(k) });
          else if (kind === 'line') send({ type: 'weigh', k: Number(k) });
        });
      }
      stage.replaceChildren(...[
        coming ? h('div', { class: 'incoming' }, h('span', {}, st.stage ? 'The late one' : 'Arriving'), coming, h('span', {}, st.stage ? 'for a lane of 11' : `${st.n - st.next - 1} behind`)) : null,
        row, ramp()].filter(Boolean));
      controls.replaceChildren();
      stats.replaceChildren(stat('Weighings', (st.spent ?? 0) + st.scale.count), stat('Gaps left', st.done ? 0 : gaps.length));
    },
    order() {
      // Each lane is drawn as long as it is: one block for every container.
      const two = sel.length === 2;
      stage.replaceChildren(
        h('div', { class: 'runs' }, ...st.lanes.map((size, k) => h('button', {
          type: 'button', class: `run c${(size * 5) % 12} ${sel.includes(k) ? 'sel' : ''}`, 'data-key': `run-${k}-${size}`, disabled: st.done,
          'aria-label': `Lane of ${size}`, onclick: () => pick(k),
        }, h('span', { class: 'units' }, ...Array.from({ length: size }, () => h('i'))), h('b', {}, String(size))))),
        h('p', { class: 'label' }, 'Every block is a container. Each lane is already in order.'));
      controls.replaceChildren(...(st.done ? [] : [
        button(two ? `Zip ${st.lanes[sel[0]]} + ${st.lanes[sel[1]]}: ${zipCost(st.lanes[sel[0]], st.lanes[sel[1]])} ${plural('weighing', zipCost(st.lanes[sel[0]], st.lanes[sel[1]]))} at most` : 'Pick two lanes', () => {
          const [a, b] = sel;
          sel.length = 0;
          send({ type: 'zip', a, b });
        }, { kind: 'primary', off: !two, act: 'zip' })]));
      stats.replaceChildren(stat('Weighings', st.spent), stat('Lanes', st.lanes.length));
    },
    build() {
      const part = (key) => h('div', { class: 'part', 'data-act': key }, h('p', { class: 'label' }, `${CHOICES[key].name}: ${CHOICES[key].what}`), h('div', { class: 'seg' },
        ...CHOICES[key].options.map(([v, name]) => h('button', { type: 'button', 'aria-pressed': String(st.cfg[key] === v), disabled: st.done || busy || (v === 'random' && !ROUNDS[st.round]?.dice), onclick: () => send({ type: 'set', key, value: v }) }, name))));
      const last = st.tries.at(-1);
      const most = last ? Math.max(...last.costs) : 1;
      const names = (cfg) => Object.entries(CHOICES).map(([key, c]) => c.options.find(([v]) => v === cfg[key])[1]).join(' · ');
      stage.replaceChildren(...[
        st.done ? null : h('p', { class: 'rule' }, h('b', {}, `Round ${st.round + 1}: `), ROUNDS[st.round].name),
        part('pivot'),
        st.round > 1 || st.done ? part('cutoff') : null,
        st.round > 0 || st.done ? part('fallback') : null,
        last ? h('p', { class: 'label' }, `Last test: cost of each cargo, ${num(st.n)} containers`) : null,
        last ? h('div', { class: 'costs' }, ...last.costs.map((c, k) => {
          const bar = h('i');
          bar.style.setProperty('--w', `${Math.max(1, (c / most) * 100)}%`);
          return h('div', { class: `cost ${c === last.worst ? 'worst' : ''}` }, h('span', {}, CARGO[k]), h('div', {}, bar), h('b', {}, num(c)));
        })) : null,
        st.tries.length > 1 ? h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, 'Your tests, newest first'), h('th', {}, 'Worst day'), h('th', {}, 'Round'))),
          h('tbody', {}, ...st.tries.slice(-6).reverse().map((t) => h('tr', {}, h('td', {}, names(t.cfg)), h('td', {}, num(t.worst)), h('td', {}, `${t.round + 1} ${t.passed ? '✓' : '✗'}`))))) : null,
      ].filter(Boolean));
      controls.replaceChildren(...(st.done ? [] : [
        h('div', { class: 'chips call' }, ...CARGO.map((name, k) => h('button', { type: 'button', class: 'chip', 'aria-pressed': String(st.call === k), disabled: busy, onclick: () => send({ type: 'call', cargo: k }) }, name))),
        button(busy ? 'Running five cargoes…' : 'Test it', () => {
          busy = true;
          draw();
          // Let the screen say so before the work starts.
          setTimeout(() => {
            busy = false;
            if (stage.isConnected) send({ type: 'test' });
          }, 40);
        }, { kind: 'primary', off: busy || st.call === null, act: 'test' }),
        st.round ? button('I am done', () => send({ type: 'keep' }), { kind: 'ship', off: busy }) : null,
      ].filter(Boolean)));
      stats.replaceChildren();
    },
    merge() {
      const m = st.merging;
      const lane = (ids, opts = {}) => h('div', { class: `lane ${opts.cls ?? ''}`, 'data-drop': opts.drop }, h('span', { class: 'lane-name' }, opts.name ?? ''),
        ...ids.map((id, k) => {
          const front = opts.front && k === 0;
          const node = box(id, {
            label: label(id), tag: front ? 'button' : 'div', cls: opts.front && k ? 'hidden-back' : '',
            onclick: front ? () => send({ type: 'take', side: opts.side }) : null,
          });
          if (front) draggable(node, (to) => to === 'out' && send({ type: 'take', side: opts.side }));
          return node;
        }));
      if (st.done) stage.replaceChildren(lane(st.lanes[0]), ramp());
      else if (m) {
        stage.replaceChildren(...[
          lane(st.lanes[m.a], { name: '1', front: true, side: 0 }),
          lane(st.lanes[m.b], { name: '2', front: true, side: 1 }),
          lane(m.out, { name: 'Out', cls: 'out', drop: 'out' }),
          st.lanes.length > 2 ? h('p', { class: 'muted small' }, `Waiting: ${st.lanes.filter((_, k) => k !== m.a && k !== m.b).map((l) => l.map(nameOf).join('')).join(' · ')}`) : null].filter(Boolean));
      } else {
        stage.replaceChildren(h('div', { class: 'lanes' }, ...st.lanes.map((ids, k) => h('button', {
          type: 'button', class: `stack ${sel.includes(k) ? 'sel' : ''}`, 'aria-label': `Lane ${ids.map(nameOf).join(' ')}`,
          onclick: () => {
            pick(k);
            if (sel.length === 2) {
              const [a, b] = sel;
              sel.length = 0;
              send({ type: 'pick', a, b });
            }
          },
        }, ...ids.map((id) => box(id, { tag: 'span', label: label(id) }))))));
      }
      const fronts = m && !st.done ? [st.lanes[m.a][0], st.lanes[m.b][0]] : null;
      controls.replaceChildren(...[
        fronts && !known(...fronts) ? button('Weigh the fronts', () => send({ type: 'weigh' }), { kind: 'primary', act: 'weigh-fronts' }) : null,
        fronts && m.out.length >= 3 ? button('Crane zips the rest', () => send({ type: 'crane' })) : null,
      ].filter(Boolean));
      stats.replaceChildren(stat('Weighings', st.scale.count), stat('Lanes', st.lanes.length));
    },
    partition() {
      stage.replaceChildren(h('div', { class: 'groups' }, ...st.groups.map((g) => h('div', { class: `group ${g.length === 1 ? 'home' : ''}` },
        ...g.map((id) => box(id, {
          label: st.done ? `${st.weights[id]}t` : `≈${st.rough[id]}t`, cls: st.markers.includes(id) ? 'marker' : '',
          onclick: () => send({ type: 'marker', id }),
        }))))), ramp());
      controls.replaceChildren(h('p', { class: 'muted small' }, st.done ? '' : '≈ is a rough weight.'));
      stats.replaceChildren(stat('Weighings', st.scale.count), stat('Home', `${st.groups.filter((g) => g.length === 1).length} / ${st.n}`), orderMeter());
    },
    podium() {
      const ids = Array.from({ length: st.n }, (_, i) => i);
      // The two places to fill are the goal, drawn where the answer will go.
      const chosen = st.podium ?? naming ?? [];
      const plinth = h('div', { class: 'plinths' }, ...['1st', '2nd'].map((name, k) => h('div', { class: `plinth p${k}` },
        chosen[k] != null ? box(chosen[k], { tag: 'div', label: label(chosen[k]) }) : h('div', { class: 'box empty' }, '?'), h('span', {}, name))));
      // box keys must stay unique, so the plinth copies do not take part in the slide.
      for (const el of plinth.querySelectorAll('[data-key]')) el.removeAttribute('data-key');
      stage.replaceChildren(plinth, h('div', { class: 'row' }, ...ids.map((id) => {
        const lost = !st.scale.provesHeaviest(id) && st.scale.log.some((w) => w[0] === id);
        return box(id, {
          label: label(id), cls: `${sel.includes(id) ? 'sel' : ''} ${lost ? 'lost' : ''}`,
          onclick: () => {
            if (st.done) return;
            if (!naming) return pick(id);
            if (naming.length === 0) {
              naming.push(id);
              message = 'Now tap the second heaviest.';
              bad = false;
              return draw();
            }
            const [first] = naming;
            naming = null;
            send({ type: 'name', first, second: id });
          },
        });
      })));
      const settled = sel.length === 2 && known(...sel);
      controls.replaceChildren(...(st.done ? [] : [
        button('Weigh', () => {
          const [i, j] = sel;
          sel.length = 0;
          send({ type: 'weigh', i, j });
          spent = false;
        }, { kind: 'primary', off: sel.length !== 2 || !!naming || settled, act: 'weigh' }),
        button(naming ? 'Cancel' : 'Fill the podium', () => {
          naming = naming ? null : [];
          sel.length = 0;
          message = naming ? 'Tap the heaviest.' : '';
          bad = false;
          draw();
        }, { kind: 'ship', act: 'fill' })]));
      stats.replaceChildren(stat('Weighings', st.scale.count), stat('Contenders', num(ids.filter((i) => !st.scale.below.some((mask) => (mask >> i) & 1)).length)));
    },
    dock() {
      const aboard = st.ship.slice(st.loaded);
      const stacks = st.phase === 'zip' || st.phase === 'done' ? st.lanes : [];
      const still = (id) => box(id, { tag: 'div', label: `${st.weights[id]}t` });
      const items = [];
      if (st.phase === 'runs') {
        items.push(h('p', { class: 'label' }, `Still aboard: ${aboard.length}`), h('div', { class: 'row mini' }, ...aboard.map(still)));
        items.push(h('p', { class: 'label' }, 'Dock (room for 4)'), h('div', { class: 'row dockside' }, ...st.dock.map((id) => box(id, { label: `${st.weights[id]}t`, onclick: () => send({ type: 'unload', id }) }))));
        items.push(h('p', { class: 'label' }, 'Stack going back aboard'), h('div', { class: 'row mini slots' }, ...st.run.map(still), ...Array.from({ length: st.size - st.run.length }, () => h('div', { class: 'box empty' }))));
      }
      if (st.runs.length) items.push(h('p', { class: 'label' }, 'Sorted stacks aboard'), ...st.runs.map((r) => h('div', { class: 'row mini' }, ...r.map(still))));
      if (st.phase === 'zip') {
        items.push(h('p', { class: 'label' }, 'Top of each stack'), h('div', { class: 'row dockside' }, ...stacks.map((l, k) => (l.length
          ? box(l[0], { label: `${st.weights[l[0]]}t`, mark: `${l.length - 1} under`, onclick: () => send({ type: 'take', lane: k }) })
          : h('div', { class: 'box empty' })))));
      }
      if (st.out.length) items.push(h('p', { class: 'label' }, st.done ? 'The sorted ship' : 'Loaded back'), h('div', { class: 'row mini' }, ...st.out.map(still)));
      stage.replaceChildren(...items);
      controls.replaceChildren(...(st.phase === 'choose'
        ? [button('Zip two at a time', () => send({ type: 'fanin', k: 2 })), button('Zip all three', () => send({ type: 'fanin', k: 3 }))]
        : [
          st.phase === 'runs' && st.runs.length ? button('Crane makes the other stacks', () => send({ type: 'crane' })) : null,
          st.phase === 'zip' && st.out.length >= 3 ? button('Crane finishes this zip', () => send({ type: 'finish' })) : null,
        ].filter(Boolean)));
      stats.replaceChildren(stat('Crane lifts', st.trips));
    },
    radix() {
      const code = (id) => {
        const d = String(st.codes[id]).padStart(2, '0');
        return h('span', { class: 'code' }, h('em', { class: st.digit === 0 ? 'on' : '' }, d[0]), h('em', { class: st.digit === 1 ? 'on' : '' }, d[1]));
      };
      const crate = (id, cls = '') => {
        const node = box(id, { tag: 'div', cls, label: '', aria: `Container ${nameOf(id)}, code ${String(st.codes[id]).padStart(2, '0')}` });
        node.querySelector('span').replaceWith(code(id));
        return node;
      };
      const waiting = st.digit === null ? st.row : st.row.slice(st.at);
      stage.replaceChildren(...[
        h('p', { class: 'label' }, st.digit === null ? (st.passes ? `After ${st.passes} ${plural('pass', st.passes)}` : 'Sort these codes, low to high') : 'Still to deal (front on the left)'),
        h('div', { class: 'row' }, ...waiting.map((id, k) => {
          const front = st.digit !== null && k === 0;
          const node = crate(id, front ? 'sel' : '');
          if (front) draggable(node, (to) => to.startsWith('bay:') && send({ type: 'drop', lane: Number(to.slice(4)) }));
          return node;
        })),
        st.done ? null : h('div', { class: 'bays' }, ...st.lanes.map((ids, d) => h('button', { type: 'button', class: 'bay', 'data-drop': `bay:${d}`, disabled: st.digit === null, 'aria-label': `Lane ${d}`, onclick: () => send({ type: 'drop', lane: d }) },
          h('strong', {}, String(d)), ...ids.map((id) => crate(id)))))].filter(Boolean));
      controls.replaceChildren(...(st.done ? [] : st.digit === null
        ? [button('Read 1st digit', () => send({ type: 'digit', digit: 0 })), button('Read 2nd digit', () => send({ type: 'digit', digit: 1 }))]
        : st.at < 2 ? [] : [button('Deal the rest', () => send({ type: 'rest' }))]));
      stats.replaceChildren(stat('Passes', st.passes), stat('Weighings', 0), stat('Moves', st.moves));
    },
  };

  function drawSide() {
    const parts = [];
    if (canForecast() && !st.done && missed() > 0) {
      const shown = forecasting();
      parts.push(h('button', { type: 'button', class: 'chip', 'aria-pressed': String(shown), onclick: () => { forecast = !shown; draw(); } }, `Forecast ${shown ? 'on' : 'off'}`));
      if (shown && st.mode === 'arrivals') parts.push(h('p', { class: 'muted small' }, '3|4 means: 3 gaps left if lighter, 4 if heavier.'));
    }
    if (weighs && st.scale.count && !st.stage && (job.id !== 'first' || best || missed() || st.done)) {
      parts.push(h('p', { class: 'label' }, 'Proven so far (heavier sits higher)'), knowledgeMap(st.scale));
      if (job.scale === 'unlucky' || job.id === 'mergeyard' || job.id === 'arrivals') parts.push(h('p', { class: 'muted small' }, 'Unlucky scale: each answer keeps the most line-ups possible. Luck cannot help.'));
      if (job.id === 'podium') parts.push(h('p', { class: 'muted small' }, 'Unlucky scale: it favours whoever has beaten more containers.'));
    }
    if (job.hints.length && !st.done && (history.length || missed())) {
      // After two misses the first hint is already open.
      if (hint < 0 && missed() >= 2) hint = 0;
      parts.push(h('div', { class: 'hints' },
        hint >= 0 ? h('p', { class: 'hint' }, job.hints[hint]) : null,
        hint < job.hints.length - 1 ? h('button', { type: 'button', class: 'quiet', onclick: () => { hint++; drawSide(); } }, hint < 0 ? 'Hint' : 'Another hint') : null));
    }
    side.replaceChildren(...parts);
  }

  function draw() {
    moving(stage, () => draws[st.mode]());
    drawGoal();
    status.textContent = message;
    status.classList.toggle('bad', bad);
    drawSide();
    drawCoach();
  }

  function drawCoach() {
    const next = busy ? null : coach(job, st, { sel, naming });
    intro.hidden = history.length > 0 || st.done;
    guide.hidden = !next;
    guide.textContent = next?.text ?? '';
    for (const el of root.querySelectorAll('.lit')) el.classList.remove('lit');
    if (!next?.act) return;
    const where = {
      stage: null, gap: '.gap.open', call: '.chips.call', bays: '.bays', controls: '.job .controls',
    };
    const selector = next.act in where ? where[next.act] : `[data-act="${next.act}"]`;
    if (selector) for (const el of root.querySelectorAll(selector)) el.classList.add('lit');
  }

  function finish() {
    finished = true;
    const stars = job.par ? starsOf(job, st) : job.stars(st);
    onDone?.(stars, st, { bigger: !!n });
    if (custom) return custom(st, after);
    if (stars < 3) misses.set(job.id, missed() + 1);
    celebrate(stage);
    sail(stage);
    // The row the job began with, as weights, so a crane can replay it.
    let start = null;
    if (st.mode === 'yard') start = st.start.map(weightOf);
    else if (st.mode === 'partition' || st.mode === 'arrivals' && !st.stage) start = Array.from({ length: st.n }, (_, i) => weightOf(i));
    else if (st.mode === 'dock') start = st.ship.map(weightOf);
    else if (st.mode === 'radix') start = st.codes.slice();
    const r = job.reveal;
    let verdict;
    let text;
    if (job.mode === 'build') {
      verdict = `${st.round} of ${ROUNDS.length} rounds passed. You called the worst cargo ${st.hits} of ${st.tries.length} times.`;
      text = `Sort Yard: the quicksort I built passed ${st.round} of ${ROUNDS.length} rounds. Can yours?`;
    } else if (job.predict) {
      verdict = `${st.swaps} swaps. You called ${st.guess}; the row had ${st.inv} wrong pairs.`;
      text = `Sort Yard, ${job.title}: ${'★'.repeat(stars)}. Can you call the swaps?`;
    } else {
      const m = job.par(st);
      const used = `${num(m.used)} ${plural(m.unit, m.used)}`;
      verdict = stars === 3 ? `${used}. The three-star limit was ${num(m.three)}.`
          : `${used}, ${num(m.used - m.three)} over the three-star limit of ${num(m.three)}.`;
      text = `Sort Yard, ${job.title}${n ? ` (bigger yard)` : ''}: ${'★'.repeat(stars)} in ${used}. Can you beat it?`;
    }
    const miss = stars < 3 ? why(job, st) : null;
    const shared = h('div', { class: 'shared', role: 'status' });
    const grow = stars === 3 && job.bigger && !n;
    // The name and the reason wait until a guess is made.
    const lesson = h('div', { class: 'lesson' }, ...[
      h('h2', {}, r.name),
      h('p', {}, r.text),
      st.mode === 'yard' && !st.visible ? h('p', { class: 'muted' }, `No method can always do ${st.n} containers in fewer than ${fewestPossible(st.n)} weighings.`) : null,
      start ? h('h3', {}, 'Watch a crane do your row') : null,
      start ? replay(start, r.sorts, clock) : null,
      h('h3', {}, 'In the real world'),
      factList(r.facts),
      h('div', { class: 'controls' }, h('button', { type: 'button', class: 'quiet', onclick: () => share(text, shared) }, 'Share this result')),
      shared].filter(Boolean));
    const open = () => {
      lesson.hidden = false;
      skip?.remove();
      // Canvases drawn while hidden have no size: draw the replay again.
      if (start) lesson.querySelector('.replay')?.redraw();
    };
    const bet = betCard(job.id, open);
    const skip = bet ? h('button', { type: 'button', class: 'quiet skip', onclick: open }, 'Show me without betting') : null;
    lesson.hidden = !!bet;
    after.replaceChildren(h('section', { class: 'reveal' }, ...[
      h('div', { class: 'verdict' }, starRow(stars), h('p', {}, verdict)),
      miss ? h('p', { class: 'why' }, miss) : null,
      job.facts3 ? h('p', {}, job.facts3(st)) : null,
      h('div', { class: 'controls' }, ...[
        job.predict && stars < 3 ? h('button', { type: 'button', class: 'primary', onclick: () => again({ seed: seed + 1 }) }, 'Try a new row')
          : h('button', { type: 'button', class: stars < 3 ? 'primary' : 'tonal', onclick: restart }, stars < 3 ? 'Try again' : 'Same row'),
        // The unlucky balance makes its own row, so there is no new one to give.
        job.mode === 'build' || job.mode === 'arrivals' || job.mode === 'podium' || job.scale === 'unlucky' || (job.predict && stars < 3) ? null
          : h('button', { type: 'button', class: 'tonal', onclick: () => again({ seed: seed + 1 }) }, 'New row'),
        grow ? h('button', { type: 'button', class: 'ship', onclick: () => again({ seed: seed + 1, n: job.bigger }) }, 'Bigger yard') : null,
        onNext ? h('button', { type: 'button', class: stars < 3 ? 'tonal' : 'primary', onclick: onNext }, 'Next job') : null].filter(Boolean)),
      bet, skip, lesson].filter(Boolean)));
  }

  draw();
  return st;
}

// Cranes that need a second yard's worth of spots.
const SPARE = new Set(['merge', 'tim', 'radix']);

function mountDispatch(root, job, options) {
  const { onDone, onNext } = options;
  let at = 0;
  let right = 0;
  let cranes = 0;
  let reasons = 0;
  const host = h('div', { class: 'dispatch' });
  root.replaceChildren(host);
  const show = () => {
    const order = ORDERS[at];
    const out = h('div', {});
    let named = null;
    let tries = 0;
    const scarce = h('div', { class: 'chips scarce', role: 'group', 'aria-label': 'What matters most here' },
      ...Object.entries(SCARCE).map(([key, name]) => h('button', { type: 'button', class: 'chip', 'aria-pressed': 'false', onclick: (e) => {
        named = key;
        for (const b of scarce.children) b.setAttribute('aria-pressed', String(b === e.currentTarget));
        for (const b of buttons.children) b.disabled = false;
        step.textContent = '2. Now send a crane.';
      } }, name)));
    const step = h('p', { class: 'label' }, '2. Then send a crane.');
    const buttons = h('div', { class: 'chips' });
    const send = (id) => {
      for (const b of [...buttons.children, ...scarce.children]) b.disabled = true;
      for (const b of buttons.children) b.classList.remove('mine');
      buttons.querySelector(`[data-id="${id}"]`).classList.add('mine');
      out.replaceChildren(h('p', { class: 'muted' }, 'Running every crane on this cargo…'));
      setTimeout(() => {
        const result = judge(order);
        const ok = result.right.includes(id);
        tries++;
        // It counts only first time, with both what matters and the crane right.
        if (ok && tries === 1) cranes++;
        if (tries === 1 && named === order.scarce) reasons++;
        if (ok && tries === 1 && named === order.scarce) right++;
        buzz(ok ? 10 : 40);
        const best = result.rows[0].cost;
        const mine = result.rows.find((r) => r.id === id);
        const miss = mine.banned ? `${SORTS[id].name} ${mine.banned}.` : `${SORTS[id].name} would have cost ${(mine.cost / best).toFixed(1)} times as much.`;
        if (!ok && tries === 1) {
          // Rule that one out and think again, before seeing every result.
          for (const b of buttons.children) b.disabled = b.dataset.id === id;
          for (const b of scarce.children) b.disabled = false;
          step.textContent = '2. Send another.';
          out.replaceChildren(h('p', { class: 'bad' }, `${miss} Think what this cargo punishes, and send another.`));
          return;
        }
        out.replaceChildren(
          h('p', { class: ok ? 'good' : 'bad' }, ok ? `Right: ${SORTS[id].name} was the best you could send.` : `${miss} ${SORTS[result.rows[0].id].name} was the one to send.`),
          h('p', { class: 'muted' }, named === order.scarce ? `And you named what matters most: ${SCARCE[order.scarce].toLowerCase()}.` : `What matters most here: ${SCARCE[order.scarce].toLowerCase()}.`),
          h('p', {}, order.why),
          h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, 'Crane'), h('th', {}, 'Weighs or reads'), h('th', {}, 'Moves'), h('th', {}, 'Cost'))),
            h('tbody', {}, ...result.rows.map((r) => {
              const notes = [r.banned, r.fellBack ? 'bad splits: switched to heapsort' : null].filter(Boolean).join(', ');
              return h('tr', { class: `${r.id === id ? 'mine' : ''} ${r.banned ? 'out' : ''}` },
                h('td', {}, SORTS[r.id].name, notes ? h('small', {}, notes) : null), h('td', {}, num(r.weighings)), h('td', {}, num(r.moves)),
                h('td', {}, r.banned ? '–' : `${(r.cost / best).toFixed(r.cost / best < 10 ? 1 : 0)}×`));
            }))),
          h('p', { class: 'muted small' }, order.real),
          h('div', { class: 'controls' }, h('button', { type: 'button', class: 'primary', onclick: () => {
            at++;
            if (at < ORDERS.length) {
              window.scrollTo(0, 0);
              return show();
            }
            const stars = starsOf(job, { right });
            onDone?.(stars, { right }, {});
            host.replaceChildren(h('section', { class: 'reveal' }, h('div', { class: 'verdict' }, starRow(stars), h('p', {}, `${right} of ${ORDERS.length} cargoes right first time. Right crane: ${cranes}. Named what matters: ${reasons}. A cargo counts when both are right.`)),
              h('h2', {}, job.reveal.name), h('p', {}, job.reveal.text), h('h3', {}, 'In the real world'), factList(job.reveal.facts),
              h('div', { class: 'controls' }, h('button', { type: 'button', class: 'tonal', onclick: () => mountDispatch(root, job, options) }, 'Again'),
                onNext ? h('button', { type: 'button', class: 'primary', onclick: onNext }, 'Next job') : null)));
          } }, at < ORDERS.length - 1 ? 'Next cargo' : 'See how you did')));
      }, 30);
    };
    buttons.append(...order.offer.map((id) => h('button', { type: 'button', class: 'chip crane', 'data-id': id, disabled: true, onclick: () => send(id) }, h('b', {}, SORTS[id].name), h('small', {}, SORTS[id].how),
      h('small', { class: 'facts-line' }, `${SORTS[id].stable ? 'Keeps ties in order' : 'May reorder ties'} · ${SPARE.has(id) ? 'needs spare room' : 'sorts in place'}`))));
    host.replaceChildren(...(at ? [] : [h('p', { class: 'intro' }, INTROS.dispatch)]), h('p', { class: 'goal' }, `Cargo ${at + 1} of ${ORDERS.length}`), h('h2', {}, order.title), h('p', { class: 'brief' }, order.text),
      h('p', { class: 'label' }, '1. What matters most here?'), scarce, step, buttons, out);
  };
  show();
}
