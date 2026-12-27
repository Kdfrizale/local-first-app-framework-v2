// The walkthrough screen: one sentence, one thing to move, one next button.
// The steps themselves, and the physics behind them, are in lesson.js.
import { h } from './lib/ui.js';
import { analyze, viewProfile } from './analyze.js';
import { lensShape, sag, RAD } from './optics.js';
import { drawSky, drawObject, drawScreen } from './draw.js';
import { STEPS, BUILD, built, bigOnly, HOLE, WEDGE, BULGE, FRONT, F } from './lesson.js';

const RAY = { star: '#ffdf9e', gold: '#ffb84d', cyan: '#5cc8ff', faint: 'rgba(255,190,100,0.38)' };
const clamp = (v, [lo, hi]) => Math.min(hi, Math.max(lo, v));

/** Fits a canvas to its box and returns a context in CSS pixels. */
function surface(canvas) {
  const w = canvas.clientWidth;
  const height = canvas.clientHeight;
  const ratio = Math.min(3, globalThis.devicePixelRatio || 1);
  if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(height * ratio)) {
    canvas.width = Math.round(w * ratio);
    canvas.height = Math.round(height * ratio);
  }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  return { ctx, w, h: height };
}

function fit(step, w, height) {
  const { x0, x1, y } = step.view;
  const scale = Math.min(w / (x1 - x0), height / (2 * y));
  // Spare height draws small lenses taller. Never where an angle is the point.
  const stretch = step.square ? 1 : Math.min(2.6, height / (2 * y * scale));
  return {
    scale,
    stretch,
    X: (x) => w / 2 + (x - (x0 + x1) / 2) * scale,
    Y: (v) => height / 2 - v * scale * stretch,
  };
}

function label(ctx, x, y, text, w) {
  ctx.font = '13px system-ui, sans-serif';
  const half = ctx.measureText(text).width / 2 + 5;
  const at = Math.min(w - half - 2, Math.max(half + 2, x));
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(11,15,22,0.85)';
  ctx.fillRect(at - half, y - 12, 2 * half, 17);
  ctx.fillStyle = '#c9d4ea';
  ctx.fillText(text, at, y + 1);
}

function glass(ctx, view, part, swell = 1) {
  const g = lensShape(part);
  const { X, Y } = view;
  ctx.beginPath();
  for (let i = 0; i <= 32; i++) {
    const v = -g.h + (i * g.h) / 16;
    ctx.lineTo(X(part.x + swell * (-g.t / 2 + sag(g.c1, 0, v))), Y(v));
  }
  for (let i = 32; i >= 0; i--) {
    const v = -g.h + (i * g.h) / 16;
    ctx.lineTo(X(part.x + swell * (g.t / 2 + sag(g.c2, 0, v))), Y(v));
  }
  ctx.closePath();
  ctx.fillStyle = 'rgba(120,200,255,0.3)';
  ctx.strokeStyle = '#a9dcff';
  ctx.lineWidth = 2;
  ctx.fill();
  ctx.stroke();
}

function stroke(ctx, view, points, colour, width) {
  ctx.strokeStyle = colour;
  ctx.lineWidth = width;
  ctx.beginPath();
  points.forEach(([x, y], i) => (i ? ctx.lineTo(view.X(x), view.Y(y)) : ctx.moveTo(view.X(x), view.Y(y))));
  ctx.stroke();
}

function eyeball(ctx, view, x) {
  const r = Math.max(14, 12 * view.scale);
  const cx = view.X(x) + r * 0.9;
  const cy = view.Y(0);
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, 2 * Math.PI);
  ctx.fillStyle = '#eef1f7';
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(cx - r * 0.72, cy, r * 0.24, r * 0.46, 0, 0, 2 * Math.PI);
  ctx.fillStyle = '#2f6fbf';
  ctx.fill();
  return { x: cx, r };
}

function letter(ctx, view, object) {
  const tall = Math.max(object.h, 30 / (view.scale * view.stretch));
  const y0 = -tall / 2;
  const x = object.x;
  for (const line of [[[x, y0], [x, y0 + tall]], [[x, y0 + tall], [x + tall * 0.55, y0 + tall]], [[x, y0 + tall * 0.55], [x + tall * 0.4, y0 + tall * 0.55]]]) {
    stroke(ctx, view, line, '#ffd36b', 3.5);
  }
}

/** The little picture floating behind the big lens: Saturn, upside down. */
function speck(ctx, x, y) {
  ctx.fillStyle = '#f0c27a';
  ctx.beginPath();
  ctx.arc(x, y, 5, 0, 2 * Math.PI);
  ctx.fill();
  ctx.strokeStyle = '#e8ddc6';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.ellipse(x, y, 11, 3.2, 0.45, 0, 2 * Math.PI);
  ctx.stroke();
}

/** A distance along the middle line, so the numbers in the words can be seen. */
function ruler(ctx, view, [from, to, text], w, row) {
  const a = view.X(from);
  const b = view.X(to);
  const y = 18 + row * 20;
  ctx.strokeStyle = '#7ee8a8';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(a, y - 6);
  ctx.lineTo(a, y + 6);
  ctx.moveTo(a, y);
  ctx.lineTo(b, y);
  ctx.moveTo(b, y - 6);
  ctx.lineTo(b, y + 6);
  ctx.stroke();
  label(ctx, (a + b) / 2, y - 1, text, w);
}

/** The thing the player moves, where it is now (world coordinates). */
function held(step, value) {
  if (step.lamp) return [HOLE.lampX, value];
  if (step.wedge) return [(WEDGE.in + WEDGE.out) / 2, -WEDGE.half];
  if (step.dot) return [BULGE.x, 0];
  if (step.id === 'bright') return [FRONT.x, 0];
  if (step.build) return [value, 0];
  return [value, 0];
}

function drawStage(canvas, step, value, { waiting, solved, hint, time }) {
  const { ctx, w, h: height } = surface(canvas);
  if (!w || !height) return;
  const view = fit(step, w, height);
  const { X, Y } = view;
  ctx.fillStyle = '#0b0f16';
  ctx.fillRect(0, 0, w, height);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const parts = step.parts?.(value) ?? [];
  const marks = (!waiting && step.marks?.(value)) || [];
  const front = parts.find((p) => p.type === 'lens');
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const ray of step.rays(value)) {
    let points = ray.pts;
    // Before a bet, the light stops at the glass so the answer stays hidden.
    if (waiting && front) points = points.filter(([x]) => x <= front.x + 1);
    stroke(ctx, view, points, RAY[ray.tint], ray.tint === 'faint' ? 1.5 : 2.2);
  }
  ctx.restore();

  if (step.lamp) {
    const { x, half, target } = HOLE;
    stroke(ctx, view, [[x, half], [x, 200]], '#b0654a', 9);
    stroke(ctx, view, [[x, -half], [x, -200]], '#b0654a', 9);
    const lit = solved;
    for (const [r, colour] of [[target.half, lit ? '#ffd36b' : '#46506a'], [target.half * 0.45, lit ? '#fff6d8' : '#8b97b5']]) {
      ctx.beginPath();
      ctx.arc(X(target.x), Y(target.y), Math.max(5, r * view.scale * view.stretch), 0, 2 * Math.PI);
      ctx.fillStyle = colour;
      ctx.fill();
    }
    ctx.beginPath();
    ctx.arc(X(HOLE.lampX), Y(value), 14, 0, 2 * Math.PI);
    ctx.fillStyle = '#ffe39a';
    ctx.shadowColor = '#ffcc55';
    ctx.shadowBlur = 24;
    ctx.fill();
    ctx.shadowBlur = 0;
    label(ctx, X(x), 18, 'wall with a hole', w);
    label(ctx, X(target.x), Y(target.y) + 30, 'target', w);
    label(ctx, X(HOLE.lampX), Y(value) + 34, 'lamp', w);
  }

  if (step.wedge) {
    const a = value * RAD;
    const reach = WEDGE.half * Math.tan(a);
    ctx.beginPath();
    [[WEDGE.in, -WEDGE.half], [WEDGE.in, WEDGE.half], [WEDGE.out - reach, WEDGE.half], [WEDGE.out + reach, -WEDGE.half]]
      .forEach(([x, y]) => ctx.lineTo(X(x), Y(y)));
    ctx.closePath();
    ctx.fillStyle = 'rgba(120,200,255,0.3)';
    ctx.strokeStyle = '#a9dcff';
    ctx.lineWidth = 2;
    ctx.fill();
    ctx.stroke();
    const t = WEDGE.target;
    ctx.beginPath();
    ctx.arc(X(t.x), Y(t.y), Math.max(8, t.half * view.scale * 2), 0, 2 * Math.PI);
    ctx.fillStyle = solved ? '#ffd36b' : '#46506a';
    ctx.fill();
    label(ctx, X(t.x), Y(t.y) + 30, 'target', w);
    label(ctx, X((WEDGE.in + WEDGE.out) / 2), Y(WEDGE.half) - 8, 'glass', w);
  }

  if (step.dot) {
    ctx.beginPath();
    ctx.arc(X(step.dot), Y(0), 8, 0, 2 * Math.PI);
    ctx.fillStyle = solved ? '#7ee8a8' : '#ff6fae';
    ctx.fill();
    label(ctx, X(step.dot), Y(0) + 28, 'meet here', w);
  }

  if (step.build && !parts.length) label(ctx, w / 2, height - 14, 'starlight', w);

  if (step.object) {
    letter(ctx, view, step.object);
    label(ctx, X(step.object.x), Math.min(height - 10, Y(-step.object.h / 2) + 34), step.object === F ? 'glowing F' : 'tiny F', w);
  }

  if (step.picture && !waiting) {
    const x = X(step.picture);
    ctx.strokeStyle = 'rgba(126,232,168,0.9)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(x, Y(0) - 34);
    ctx.lineTo(x, Y(0) + 34);
    ctx.stroke();
    ctx.setLineDash([]);
    speck(ctx, x, Y(0));
    label(ctx, x, Y(0) - 44, 'tiny picture', w);
  }

  for (const part of parts) {
    if (part.type === 'lens') {
      if (waiting && part !== front) continue;
      glass(ctx, view, part, step.swell);
      const g = lensShape(part);
      // Telescope lenses carry their numbers, so it is clear which is in.
      const scope = step.focal && (part.x === FRONT.x ? `big lens +${step.focal.big}` : `magnifier +${step.focal.small}`);
      const name = scope || (part.x === FRONT.x && (step.catch || step.sky) ? 'big lens' : step.sky ? 'magnifier' : 'lens');
      label(ctx, X(part.x), Math.min(height - 10, Y(-g.h) + 20), name, w);
    } else if (part.type === 'screen' && !waiting) {
      stroke(ctx, view, [[part.x, -part.d / 2], [part.x, part.d / 2]], '#f4f4ec', 6);
      if (!marks.length) label(ctx, X(part.x), Math.max(16, Y(part.d / 2) - 10), 'paper', w);
    } else if (part.type === 'eye' && !waiting) {
      const at = eyeball(ctx, view, part.x);
      label(ctx, at.x, Y(0) - at.r - 8, 'your eye', w);
    }
  }
  marks.forEach((mark, i) => ruler(ctx, view, mark, w, i));

  if (hint) {
    const [hx, hy] = held(step, value);
    const bob = Math.sin(time / 260) * 6;
    const along = step.hand === 'x';
    const x = Math.min(w - 50, Math.max(50, X(hx))) + (along ? bob : 0);
    // Low on the stage, clear of the labels; above the lamp, which moves.
    // At the top where a label already sits low down.
    const low = step.wedge ? Math.min(height - 30, Y(hy) + 30) : step.look ? 24 : height - 30;
    const y = (step.lamp ? Math.max(34, Y(hy) - 44) : low) + (along ? 0 : bob);
    const text = along ? '↔ drag' : '↕ drag';
    ctx.font = 'bold 15px system-ui, sans-serif';
    ctx.textAlign = 'center';
    const half = ctx.measureText(text).width / 2 + 12;
    ctx.fillStyle = '#5b8cff';
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x - half, y - 15, 2 * half, 30, 15);
    else ctx.rect(x - half, y - 15, 2 * half, 30);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.fillText(text, x, y + 5);
  }
}

/** The paper seen from the front: how wide the light lands. */
function drawSpot(ctx, w, height, spot, sharp) {
  ctx.fillStyle = '#10131a';
  ctx.fillRect(0, 0, w, height);
  const room = height * 0.46;
  // Never smaller off the focus than on it.
  const r = sharp ? 3 : Math.max(6, Math.min(room, (spot / 16) * room));
  if (sharp) {
    const glow = ctx.createRadialGradient(w / 2, height / 2, 0, w / 2, height / 2, 11);
    glow.addColorStop(0, 'rgba(255,240,195,0.9)');
    glow.addColorStop(1, 'rgba(255,200,90,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(w / 2 - 11, height / 2 - 11, 22, 22);
  }
  // The same light on a smaller spot is brighter.
  ctx.globalAlpha = sharp ? 1 : Math.max(0.2, Math.min(0.85, 8 / r));
  ctx.fillStyle = sharp ? '#fffbe8' : '#ffe6b0';
  ctx.beginPath();
  ctx.arc(w / 2, height / 2, r, 0, 2 * Math.PI);
  ctx.fill();
  ctx.globalAlpha = 1;
}

/** Draws the middle of a wide eye view, enlarged. */
function enlarged(ctx, size, zoom, paint) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, size / 2 - 1, 0, 2 * Math.PI);
  ctx.clip();
  ctx.translate(size / 2, size / 2);
  ctx.scale(zoom, zoom);
  ctx.translate(-size / 2, -size / 2);
  paint();
  ctx.restore();
}

const zoomOf = (step) => (step.id === 'bright' ? 1.4 : 2.8);

/** What the unaided eye gets, at the same enlargement, to compare with. */
function drawBare(canvas, step) {
  const { ctx, w, h: height } = surface(canvas);
  if (!w || !height) return;
  const size = Math.min(w, height);
  ctx.clearRect(0, 0, w, height);
  if (step.unaided) {
    const { object, eye } = step.unaided();
    enlarged(ctx, size, eye ? 1.8 : 1, () => drawObject(ctx, size, object, eye));
  } else enlarged(ctx, size, zoomOf(step), () => drawSky(ctx, size, 'bare'));
}

/** The paper with the big lens's picture of Saturn: sharper the nearer the focus. */
function drawCatch(ctx, w, height, off) {
  ctx.fillStyle = '#10131a';
  ctx.fillRect(0, 0, w, height);
  ctx.save();
  ctx.translate(w / 2, height / 2);
  ctx.rotate(Math.PI); // the lens turns the picture round
  const blur = Math.min(40, off * 0.35);
  ctx.globalAlpha = Math.max(0.25, 1 - off / 120);
  ctx.shadowColor = '#f0c27a';
  ctx.shadowBlur = blur * 2;
  ctx.fillStyle = '#f0c27a';
  ctx.beginPath();
  ctx.arc(0, 0, 9 + blur / 2, 0, 2 * Math.PI);
  ctx.fill();
  if (blur < 6) {
    ctx.shadowBlur = blur * 2;
    ctx.strokeStyle = '#e8ddc6';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(0, 0, 19, 5.5, -0.45, 0, 2 * Math.PI);
    ctx.stroke();
    // A moon on one side shows which way round the picture is.
    ctx.beginPath();
    ctx.arc(30, -18, 2.5, 0, 2 * Math.PI);
    ctx.fill();
  }
  ctx.restore();
}

/** The small second view: the paper from the front, or what the eye sees. */
function drawPeek(canvas, step, value) {
  const { ctx, w, h: height } = surface(canvas);
  if (!w || !height) return;
  ctx.clearRect(0, 0, w, height);
  if (step.catch) return drawCatch(ctx, w, height, step.catch(value));
  if (step.paper) return drawSpot(ctx, w, height, step.paper(value).spot, step.solved(value));
  if (step.screen) {
    const { object, screen, measured } = step.screen(value);
    return drawScreen(ctx, w, height, { ...screen, d: 44 }, object, measured);
  }
  const size = Math.min(w, height);
  if (step.look) {
    const { object, eye } = step.look(value);
    return enlarged(ctx, size, eye ? 1.8 : 1, () => drawObject(ctx, size, object, eye));
  }
  const profile = viewProfile({ sky: 'stars', parts: step.sky(value) });
  return enlarged(ctx, size, profile ? zoomOf(step) : 1, () => drawSky(ctx, size, profile, step.compare ? { mag: step.compare } : null));
}

export function openWalk({ main, saved, save, leave }) {
  let index = Math.min(saved?.step ?? 0, STEPS.length);
  let reached = Math.max(saved?.reached ?? 0, index);
  let step, value, done, bet, touched, frame = 0, settle = null;
  let chosen = {}; // the lenses picked in the last step
  let dots, why, mission, stage, peek, bare, peeks, status, act, box;

  /** The step as it stands: the last one changes as lenses are picked. */
  function current() {
    const whole = STEPS[index];
    if (!whole.build || !chosen.f) return whole;
    if (!chosen.key) return { ...whole, ...bigOnly(chosen.f), mission: 'Now pick the magnifier.' };
    return { ...whole, ...built(chosen.f, chosen.key) };
  }
  const waiting = () => !!step.bet && bet === null;
  const picking = () => !!step.build && !chosen.key;
  const still = () => waiting() || picking();
  const hasPeek = () => !!(step.catch || step.paper || step.screen || step.look || step.sky) && !waiting();

  function paint(time = performance.now()) {
    drawStage(stage, step, value, { waiting: waiting(), solved: step.solved(value), hint: !touched && !still() && !done, time });
  }
  function look() {
    if (peeks.hidden) return;
    drawPeek(peek, step, value);
    if (step.sky || step.unaided) drawBare(bare.querySelector('canvas'), step);
  }
  let pending = false;
  function redraw() {
    if (pending) return;
    pending = true;
    requestAnimationFrame(() => {
      pending = false;
      if (!stage?.isConnected) return;
      paint();
      look();
      const now = still() ? '' : step.status(value);
      if (status.textContent !== now) status.textContent = now;
      status.classList.toggle('good', !still() && step.solved(value) && !(step.power < BUILD.goal));
    });
  }
  /** Keeps the drag hint bobbing until the first touch. */
  function animate(time) {
    if (!stage?.isConnected || touched || done) return;
    if (!still() && !globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches) paint(time);
    frame = requestAnimationFrame(animate);
  }

  const button = (text, onclick, extra = {}) => h('button', { type: 'button', onclick, ...extra }, text);

  const change = (kind) => button('Change lenses', () => {
    chosen = {};
    begin();
  }, { class: kind });

  /** Has the step been done? On letting go, close enough counts and settles. */
  function check(released = false) {
    clearTimeout(settle);
    if (done || still()) return;
    if (!step.solved(value)) {
      const near = released && step.settle;
      const at = near && (typeof near.at === 'function' ? near.at() : near.at);
      if (!near || Math.abs(value - at) > near.within) return;
      value = at;
      redraw();
    }
    done = true;
    // A pair that is sharp but too small is a try, not the end.
    if (step.power < BUILD.goal) {
      act.replaceChildren(change('primary next again'));
    } else {
      box.classList.add('burst');
      finish();
    }
    redraw();
  }

  function finish() {
    const whole = STEPS[index];
    const called = whole.bet && bet !== null ? (bet === whole.bet.answer ? 'You called it. ' : 'Not what you bet. ') : '';
    reached = Math.max(reached, index + 1);
    save({ step: index, reached });
    act.replaceChildren(
      h('p', { class: 'learned' }, called ? h('b', {}, called) : null, whole.learned),
      button(index + 1 < STEPS.length ? 'Next' : 'Finish', () => go(index + 1), { class: 'primary next' }));
    act.querySelector('button').focus({ preventScroll: true });
  }

  function choices(ask, options, pick) {
    act.replaceChildren(
      ask ? h('p', { class: 'ask muted' }, ask) : '',
      h('div', { class: 'choices' }, ...options.map((option, i) => button(option.text ?? option, () => pick(option, i)))));
  }

  /** Sets the stage for the current step, or the current part of it. */
  function begin() {
    step = current();
    value = step.start;
    done = false;
    touched = false;
    why.textContent = step.why;
    // With a guess or a choice to make, that is the thing to do: say only it.
    mission.textContent = waiting() ? step.bet.ask : step.mission;
    peeks.hidden = !hasPeek();
    peeks.classList.toggle('round', !!(step.look || step.sky));
    bare.hidden = !(step.sky || step.unaided);
    bare.querySelector('figcaption').textContent = step.unaided ? 'Without the lens' : 'Bare eye';
    peeks.querySelector('.through figcaption').textContent = step.catch || step.paper || step.screen ? 'The paper, seen from the front' : step.sky ? 'Through your telescope' : 'With the lens';
    stage.setAttribute('aria-label', `${step.mission} Use the arrow keys.`);
    box.classList.remove('burst');
    act.replaceChildren();
    if (step.build && chosen.key) act.replaceChildren(change('quiet'));
    if (waiting()) {
      choices('Guess first. Then try it.', step.bet.options, (text, i) => {
        bet = i;
        mission.textContent = step.mission;
        act.replaceChildren(h('p', { class: 'ask muted' }, `You bet: ${text.toLowerCase()}. ${step.bet.then ?? 'Now find out.'}`));
        peeks.hidden = !hasPeek();
        redraw();
        frame = requestAnimationFrame(animate);
      });
    } else if (picking()) {
      const front = !chosen.f;
      choices('', front ? BUILD.fronts : BUILD.magnifiers, (option) => {
        chosen = front ? { f: option.f } : { ...chosen, key: option.key };
        begin();
      });
    }
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(animate);
    redraw();
  }

  function go(to) {
    index = to;
    reached = Math.max(reached, index);
    bet = null;
    chosen = {};
    save({ step: index, reached });
    render();
  }

  function move(to) {
    const next = clamp(to, step.range);
    if (next === value) return;
    value = next;
    // Moving off a pair that was too small takes the offer away until it is sharp again.
    if (done && step.power < BUILD.goal) {
      done = false;
      act.replaceChildren(change('quiet'));
    }
    redraw();
    clearTimeout(settle);
    // Holding still on the answer counts, without lifting the finger.
    settle = setTimeout(() => check(), 700);
  }

  function hands(canvas) {
    let last = null;
    canvas.addEventListener('pointerdown', (e) => {
      if (still()) return;
      last = [e.clientX, e.clientY];
      touched = true;
      canvas.setPointerCapture?.(e.pointerId);
      redraw();
    });
    canvas.addEventListener('pointermove', (e) => {
      if (!last) return;
      const dx = e.clientX - last[0];
      const dy = e.clientY - last[1];
      last = [e.clientX, e.clientY];
      const view = fit(step, canvas.clientWidth, canvas.clientHeight);
      // Things that slide stay under the finger; shapes have their own gearing.
      if (step.lamp) move(value - dy / (view.scale * view.stretch));
      else if (step.hand === 'x') move(value + dx / view.scale);
      else move(value + dy * step.gain);
    });
    const up = () => {
      if (!last) return;
      last = null;
      check(true);
    };
    canvas.addEventListener('pointerup', up);
    canvas.addEventListener('pointercancel', up);
    canvas.addEventListener('keydown', (e) => {
      const by = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
      if (!by || still()) return;
      e.preventDefault();
      touched = true;
      const size = (step.range[1] - step.range[0]) / 100;
      move(value + by * size);
    });
  }

  function progress() {
    dots = h('nav', { class: 'dots', 'aria-label': 'Steps' }, ...STEPS.map((s, i) => h('button', {
      type: 'button',
      class: `${i === index ? 'here' : ''} ${i < reached ? 'done' : ''}`,
      'aria-label': `Step ${i + 1}: ${s.title}`,
      disabled: i > reached ? '' : null,
      onclick: () => go(i),
    })), h('button', { type: 'button', class: 'leave', 'aria-label': 'Leave for the puzzles', onclick: leave }, '✕'));
    return dots;
  }

  function render() {
    clearTimeout(settle);
    cancelAnimationFrame(frame);
    if (index >= STEPS.length) {
      stage = null;
      main.replaceChildren(h('div', { class: 'finale' },
        progress(),
        h('h2', {}, 'You built a telescope'),
        h('p', {}, 'A big lens draws a small picture of something far away. A magnifier enlarges that picture. A wide front makes it bright.'),
        h('p', { class: 'muted' }, 'The puzzles give you more parts and less help.'),
        h('button', { type: 'button', class: 'primary next', onclick: leave }, 'See the puzzles'),
        h('button', { type: 'button', class: 'quiet', onclick: () => go(0) }, 'Start again')));
      return;
    }
    stage = h('canvas', { class: 'walkstage', tabindex: '0', role: 'application' });
    peek = h('canvas', { class: 'peek' });
    bare = h('figure', {}, h('figcaption', {}, 'Bare eye'), h('canvas', { class: 'peek' }));
    peeks = h('div', { class: 'peekbox' }, bare, h('figure', { class: 'through' }, h('figcaption', {}), peek));
    box = h('div', { class: 'stagebox' }, stage);
    why = h('p', { class: 'why' });
    mission = h('p', { class: 'mission' });
    status = h('p', { class: 'walkstatus', role: 'status' });
    act = h('div', { class: 'act' });
    main.replaceChildren(h('div', { class: 'walk' }, progress(), why, mission, box, peeks, status, act));
    hands(stage);
    begin();
    watch?.disconnect();
    watch?.observe(box);
  }

  const watch = globalThis.ResizeObserver && new ResizeObserver(() => stage && redraw());
  addEventListener('resize', redraw);
  save({ step: index, reached });
  render();

  return {
    close() {
      clearTimeout(settle);
      cancelAnimationFrame(frame);
      watch?.disconnect();
      removeEventListener('resize', redraw);
      stage = null;
    },
    refresh() {},
    /** The header's arrow goes back one step; false on the first. */
    back() {
      if (index === 0) return false;
      go(index - 1);
      return true;
    },
  };
}
