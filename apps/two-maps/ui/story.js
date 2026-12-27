// The Split Lantern: why each of you sees only half, and the climb to the sun.
// Every screen here can be closed at once; nothing in the puzzles depends on it.
import { h } from '../lib/ui.js';
import { sheet } from './sheet.js';
import { s, hooded, halfLantern, pair } from './draw.js';

const p = (d, cls) => s('path', { d, class: cls });
const c = (cx, cy, r, cls) => s('circle', { cx, cy, r, class: cls });
const r = (x, y, width, height, cls, rx = 0) => s('rect', { x, y, width, height, rx, class: cls });
const at = (x, y, scale, ...nodes) => s('g', { transform: `translate(${x} ${y}) scale(${scale})` }, ...nodes);
const picture = (label, ...nodes) => s('svg', { viewBox: '0 0 240 130', class: 'scene', role: 'img', 'aria-label': label }, ...nodes);

/** The lantern mended: both flames under one cap. */
const whole = () => [c(0, 2, 24, 'halo'), p('M-4-16q-6-9 4-12t10 5', 'stroke ink-line thick'), p('M-13-9H13L8-16H-8z', 'iron o'), p('M-13-9H13V14H-13z', 'glass o'),
  p('M-6-7C1-1 0 5-3 10-6 14-11 11-11 8-12 3-9-1-4-3z', 'flame'), p('M6-7C13-1 12 5 9 10 6 14 1 11 1 8 0 3 3-1 8-3z', 'flame-blue'), p('M-15 14H15L12 20H-12z', 'iron o'), p('M-13-9V14M13-9V14', 'stroke ink-line')];

/** One explorer holding their half toward the other. */
const holder = (side) => [hooded(0, side), s('g', { transform: `translate(${side === 'orange' ? 58 : -58} -2)` }, halfLantern(side))];

const broken = () => picture('A lantern broken in two, an orange half and a blue half, each in an explorer’s hands',
  r(0, 0, 240, 130, 'wall-back'), p('M0 38h240M0 76h240M40 0v38M120 0v38M200 0v38M80 38v38M160 38v38M40 76v54M200 76v54', 'joints'),
  r(0, 108, 240, 22, 'floor-back'), at(68, 62, 1.25, ...holder('orange')), at(172, 62, 1.25, ...holder('blue')),
  p('M120 40l3 9 9 3-9 3-3 9-3-9-9-3 9-3zM112 76l2 5 5 2-5 2-2 5-2-5-5-2 5-2zM131 82l1.5 4 4 1.5-4 1.5-1.5 4-1.5-4-4-1.5 4-1.5z', 'spark'));

const sunrise = () => picture('The two explorers outside in the sunrise, the lantern whole again',
  r(0, 0, 240, 130, 'sky'), r(0, 58, 240, 30, 'dawn'), c(176, 62, 26, 'sun'),
  p('M176 24v-12M145 37l-9-9M207 37l9-9M134 62h-13M218 62h13', 'stroke sun-ray thick'),
  p('M0 96Q60 58 130 92T240 84V130H0z', 'grass'), p('M0 130V30q34-6 46 22 8 20 8 78z', 'rock o'), p('M10 130V74q0-18 15-18t15 18v56z', 'void'),
  p('M40 130Q62 108 100 108L116 112Q82 118 74 130z', 'path'),
  at(128, 86, 1.05, hooded(-21, 'orange'), hooded(21, 'blue'), at(0, 16, 0.95, ...whole())));

/** Eight stairs up to the sun; `done` floors are lit and you stand on `here`. */
export function climbArt(done, here) {
  const steps = done.map((lit, i) => r(6 + i * 33, 66 - (i + 1) * 5, 31, 6 + (i + 1) * 5, `rung o${lit ? ' lit' : ''}${i === here ? ' here' : ''}`, 3));
  const out = done.every(Boolean);
  return s('svg', { viewBox: '0 0 300 72', class: 'climb', role: 'img', 'aria-label': out ? 'You are out in the sun' : `You are on floor ${here + 1} of ${done.length}` },
    c(284, 14, 11, 'sun'), p('M284 0v1M271 3l3 3M297 3l-3 3M268 14h2M298 14h2M271 27l3-3M297 27l-3-3', 'stroke sun-ray'),
    ...steps, at(out ? 262 : 21 + here * 33, (out ? 26 : 66 - (here + 1) * 5) - 13, 0.34, ...pair()));
}

export function storySheet(closed) {
  const d = sheet(
    'The Split Lantern',
    h('header', {}, h('h2', { tabindex: -1 }, 'The Split Lantern')),
    broken(),
    h('p', { class: 'tale' }, 'A witch’s lantern broke, deep in her dungeon, and you each caught half.'),
    h('p', { class: 'tale' }, 'Your flame shows only some of the traps. Your friend’s shows the rest. Talk, stay together, and climb to the sun.'),
    h('button', { type: 'button', class: 'primary', onclick: () => d.close() }, 'Start climbing'),
  );
  d.addEventListener('close', () => closed?.());
  return d;
}

export function finaleSheet() {
  const d = sheet(
    'Out into the sun',
    h('header', {}, h('h2', { tabindex: -1 }, 'Out into the sun')),
    sunrise(),
    h('p', { class: 'tale' }, 'The last door swings open. Warm grass, birds, and the whole sky.'),
    h('p', { class: 'tale' }, 'In the daylight the two halves click back into one. You never did need to see it all, only to tell each other.'),
    h('button', { type: 'button', class: 'primary', onclick: () => d.close() }, 'The end'),
  );
  return d;
}
