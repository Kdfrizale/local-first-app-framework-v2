// Screen wiring: shows one step of one chapter at a time.
import { h } from './lib/ui.js';
import { CHAPTERS } from './chapters.js';
import { SYMBOLS } from './symbols.js';
import { INDEX_EVERY, STRETCH, drawCard, drawLand, drawMap, drawProfile, mapSpot } from './draw.js';

const KEY = 'ridgeline';
const $ = (id) => document.getElementById(id);
const data = (() => {
  try { return JSON.parse(localStorage.getItem(KEY)) ?? {}; } catch { return {}; }
})();
data.chapters ??= {};
data.at ??= {};
const save = () => {
  try { localStorage.setItem(KEY, JSON.stringify(data)); } catch { /* private window */ }
};
const record = (id) => (data.chapters[id] ??= {});

let chapter = 0, index = 0, step, state;
let turn = -0.5, queued = false, ticking = false, controls = '';

const gridOf = () => (typeof step.grid === 'function' ? step.grid(state) : step.grid);

function draw() {
  queued = false;
  const g = gridOf(), view = { interval: 80, ...step.view?.(state) };
  $('where').textContent = g.name ? `${g.name}, ${g.where}` : 'Practice ground';
  if (!step.noMap) drawMap($('map'), g, view);
  const hidden = !step.noLand && !step.noMap && !!step.hideLand?.(state), shown = !step.noLand && !step.noMap;
  $('land-box').hidden = !shown;
  $('land').hidden = hidden;
  $('stretch').hidden = hidden;
  $('veil').hidden = !hidden;
  if (shown && !hidden) drawLand($('land'), g, view, turn);
  const side = step.profile?.(state);
  $('profile').hidden = !side;
  if (side) drawProfile($('profile'), side.walk, side.caption);
  const pic = step.pic?.(state);
  $('card').hidden = !pic;
  if (pic) drawCard($('card'), pic.type, pic.line);
  const cards = step.cards?.(state) ?? [];
  [...$('views').querySelectorAll('canvas')].forEach((c, i) => cards[i] && drawProfile(c, cards[i].walk, cards[i].caption, cards[i]));
}
const redraw = () => {
  if (!queued) { queued = true; requestAnimationFrame(draw); }
};

function animate() {
  if (ticking || !step.tick) return;
  ticking = true;
  const frame = () => {
    const more = step.tick?.(state);
    draw();
    if (more) requestAnimationFrame(frame);
    else ticking = false;
  };
  requestAnimationFrame(frame);
}

// Sliders are rebuilt only when the set of them changes, so dragging is smooth.
function sliders() {
  const list = step.sliders?.(state) ?? [];
  const key = list.map((c) => `${c.label}${c.min}${c.max}`).join() + `|${index}|${state.i ?? 0}`;
  if (key !== controls) {
    controls = key;
    $('sliders').replaceChildren(...list.map((c, i) => {
      const input = h('input', { type: 'range', min: c.min, max: c.max, step: c.step, 'aria-label': c.label });
      input.value = c.value;
      input.addEventListener('input', () => {
        step.sliders(state)[i].set(Number(input.value));
        refresh();
      });
      return h('label', { class: 'slider' }, h('span', {}, c.label), input, h('output', {}));
    }));
  }
  list.forEach((c, i) => ($('sliders').children[i].lastChild.textContent = c.fmt(c.value)));
}

/** Keeps what this step earned, so a chapter survives a reload part way. */
function keep(done) {
  const rec = record(CHAPTERS[chapter].id);
  const before = JSON.stringify(rec);
  if (done) {
    rec.passed = { ...rec.passed, [index]: true };
    if (step.score) rec.scores = { ...rec.scores, [index]: step.score(state) };
  }
  if (CHAPTERS[chapter].steps.every((_, i) => rec.passed?.[i])) {
    const [got, of] = Object.values(rec.scores ?? {}).reduce((sum, s) => [sum[0] + s[0], sum[1] + s[1]], [0, 0]);
    rec.done = true;
    if (of !== rec.of || got > (rec.best ?? 0)) { rec.best = got; rec.of = of; }
    rec.last = [got, of];
  }
  if (JSON.stringify(rec) !== before) save();
}

function refresh() {
  sliders();
  const done = step.done(state), steps = CHAPTERS[chapter].steps, last = index === steps.length - 1;
  $('say').textContent = step.say(state);
  $('lesson').textContent = done ? step.lesson : '';
  const buttons = (step.buttons?.(state) ?? []).map((b) =>
    h('button', { type: 'button', class: b.primary ? 'primary' : '', onclick: () => { b.run(); refresh(); } }, b.label));
  $('choices').replaceChildren(...buttons);
  const cards = step.cards?.(state) ?? [];
  if ($('views').children.length !== cards.length) {
    $('views').replaceChildren(...cards.map((_, i) => h('button', { type: 'button', 'aria-label': `Side view ${i + 1}`, onclick: () => { step.cards(state)[i].run(); refresh(); } }, h('canvas', {}))));
  }
  $('next').hidden = !done;
  $('next').textContent = !last ? 'Next step' : chapter < CHAPTERS.length - 1 ? 'Next chapter' : 'Back to the start';
  if (done) keep(done);
  if (done && last) {
    const rec = record(CHAPTERS[chapter].id), left = steps.map((_, i) => i + 1).filter((n) => !rec.passed?.[n - 1]);
    const [got, of] = rec.last ?? [0, 0];
    $('lesson').textContent = `${step.lesson} ${left.length ? `Still to finish here: step ${left.join(', ')}.` : `Chapter ${chapter + 1} done${of ? `: ${got} of ${of}` : ''}.`}`;
  }
  redraw();
  animate();
}

function open(c, i) {
  chapter = c;
  const { steps, id } = CHAPTERS[c];
  index = Math.min(i, steps.length - 1);
  step = steps[index];
  state = step.start();
  controls = '';
  record(id).step = index;
  data.at.now = { chapter: id };
  save();
  $('chapter').textContent = `Chapter ${c + 1} of ${CHAPTERS.length}`;
  $('title').textContent = step.title;
  $('ask').textContent = step.ask;
  $('map-box').hidden = !!step.noMap;
  $('stage').classList.toggle('land-first', !!step.landFirst);
  $('dots').replaceChildren(...steps.map((s, k) =>
    h('button', { type: 'button', class: k === index ? 'on' : '', 'aria-label': `Step ${k + 1}: ${s.title}`, onclick: () => open(c, k) })));
  refresh();
  window.scrollTo(0, 0);
}

$('next').addEventListener('click', () => {
  const last = index === CHAPTERS[chapter].steps.length - 1, c = (chapter + 1) % CHAPTERS.length;
  if (last) open(c, 0);
  else open(chapter, index + 1);
});
$('map').addEventListener('click', (e) => {
  if (!step.tap) return;
  step.tap(state, mapSpot($('map'), gridOf(), e));
  refresh();
});

let drag = null;
$('land').addEventListener('pointerdown', (e) => {
  drag = { x: e.clientX, turn };
  $('land').setPointerCapture(e.pointerId);
});
$('land').addEventListener('pointermove', (e) => {
  if (!drag) return;
  turn = drag.turn + (e.clientX - drag.x) / 120;
  redraw();
});
for (const name of ['pointerup', 'pointercancel']) $('land').addEventListener(name, () => (drag = null));

function listChapters() {
  $('chapters').replaceChildren(...CHAPTERS.map(({ id, name, about }, i) => {
    const rec = data.chapters[id] ?? {};
    const mark = rec.done ? `✓ ${rec.of ? `${rec.best} of ${rec.of}` : 'done'}` : '';
    return h('li', {}, h('button', { type: 'button', class: i === chapter ? 'on' : '', onclick: () => { $('plan').close(); open(i, rec.done ? 0 : rec.step ?? 0); } },
      h('strong', {}, `${i + 1}. ${name}`), h('span', {}, about), mark ? h('em', {}, mark) : null));
  }));
}
$('menu').addEventListener('click', () => { listChapters(); $('plan').showModal(); });
$('plan-close').addEventListener('click', () => $('plan').close());

$('stretch').textContent = `Heights drawn ${STRETCH}× taller · drag to turn`;
$('legend').textContent = `Bold line = every ${INDEX_EVERY}th · 80 ft between lines`;
new ResizeObserver(redraw).observe($('stage'));
const start = Math.max(0, CHAPTERS.findIndex((c) => c.id === (data.at.now?.chapter ?? 'contours')));
open(start, record(CHAPTERS[start].id).step ?? 0);
