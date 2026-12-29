// Guess first, then see: the score kept for it, and the box that says how close
// the guess was. The score syncs with the rest of the app's data.
import { h } from '../../lib/ui.js';

const idOf = (game) => `score-${game}`;

export const tallyOf = (store, game) => ({ tried: 0, hit: 0, ...store.get('table', idOf(game)) });
export const tallyText = ({ tried, hit }) => (tried ? `Found the best ${hit} of ${tried}` : '');

/** Saves the result and returns the new totals (the store writes a moment later). */
export function record(store, game, hit) {
  const t = tallyOf(store, game);
  const values = { tried: t.tried + 1, hit: t.hit + (hit ? 1 : 0) };
  if (store.has('table', idOf(game))) store.update('table', idOf(game), values);
  else store.insert('table', { id: idOf(game), ...values });
  return values;
}

/** How close a guess was: a tick or a cross, what to change, and what next. */
export function verdictBox({ good, title, lines = [], actions = [], note = '' }) {
  return h('section', { class: `panel verdict ${good ? 'good' : 'miss'}`, role: 'status' },
    h('p', { class: 'vhead' }, h('b', { 'aria-hidden': 'true' }, good ? '✓ ' : '✗ '), title),
    ...lines.map((t) => h('p', {}, t)),
    actions.length ? h('div', { class: 'row' }, ...actions) : null,
    note ? h('p', { class: 'muted' }, note) : null);
}

export const ordinal = (n) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;

// ---- levels: a skill at a time, passed with 4 right of the last 5 ----

export const NEEDED = 4;
const WINDOW = 5;
const pathId = (game) => `path-${game}`;

export const pathOf = (store, game) => ({ levels: {}, at: null, ...store.get('table', pathId(game)) });

// Only the fields that change are written: a write lands a moment later, so
// writing back what was just read could undo the write before it.
function savePath(store, game, patch) {
  if (store.has('table', pathId(game))) store.update('table', pathId(game), patch);
  else store.insert('table', { id: pathId(game), ...patch });
}

/** The level to open: the one you were last on, else the first not yet passed. 'free' is any hand. */
export function currentLevel(store, game, levels) {
  const { at, levels: done } = pathOf(store, game);
  if (at === 'free' || levels.some((l) => l.id === at)) return at;
  return levels.find((l) => !done[l.id]?.done)?.id ?? 'free';
}
export const chooseLevel = (store, game, at) => savePath(store, game, { at });

/** Add one answer to a level. Returns { last, done, justPassed }. */
export function noteLevel(store, game, id, hit) {
  const all = pathOf(store, game).levels;
  const before = all[id] ?? { last: '', done: false };
  const last = (before.last + (hit ? '1' : '0')).slice(-WINDOW);
  const done = before.done || [...last].filter((x) => x === '1').length >= NEEDED;
  savePath(store, game, { levels: { ...all, [id]: { last, done } } });
  paintPips(last, done);
  return { last, done, justPassed: done && !before.done };
}

const progress = (last, done) => (done ? 'Passed' : `Get ${NEEDED} of ${WINDOW} to pass`);

/** Bring the dots already on screen up to date. */
function paintPips(last, done) {
  const node = globalThis.document?.querySelector('.path .pips');
  if (!node) return;
  node.querySelectorAll('i').forEach((dot, i) => { dot.className = last[i] === '1' ? 'yes' : last[i] === '0' ? 'no' : ''; });
  node.querySelector('span').textContent = progress(last, done);
  node.setAttribute('aria-label', `${[...last].filter((x) => x === '1').length} right of the last ${last.length}`);
}

export const passedCount = (store, game, levels) => levels.filter((l) => pathOf(store, game).levels[l.id]?.done).length;

/** The row of levels, and what the chosen one asks. */
export function levelStrip(store, game, levels, current, onPick) {
  const { levels: done } = pathOf(store, game);
  const level = levels.find((l) => l.id === current);
  const last = done[current]?.last ?? '';
  return h('section', { class: 'path' },
    h('div', { class: 'levels', role: 'group', 'aria-label': 'Levels' },
      ...levels.map((l, i) => {
        // The lesson is not a level: the levels after it are numbered from 1.
        const n = levels[0].id === 'basics' ? i : i + 1;
        return h('button', { type: 'button', 'data-level': l.id, 'aria-pressed': String(l.id === current), class: done[l.id]?.done ? 'passed' : '', 'aria-label': `${l.id === 'basics' ? l.name : `Level ${n}: ${l.name}`}${done[l.id]?.done ? ', passed' : ''}`, onclick: () => onPick(l.id) }, l.id === 'basics' ? '?' : done[l.id]?.done ? '✓' : String(n));
      }),
      h('button', { type: 'button', 'data-level': 'free', 'aria-pressed': String(current === 'free'), onclick: () => onPick('free') }, 'Any')),
    level ? h('p', { class: 'goal-line' }, h('b', {}, level.name), ` · ${level.goal}`) : h('p', { class: 'goal-line' }, h('b', {}, 'Any hand'), ' · No level, just practice.'),
    level ? h('p', { class: 'pips', 'aria-label': `${[...last].filter((x) => x === '1').length} right of the last ${last.length}` },
      ...Array.from({ length: WINDOW }, (_, i) => h('i', { class: last[i] === '1' ? 'yes' : last[i] === '0' ? 'no' : '' })),
      h('span', {}, progress(last, done[current]?.done))) : null);
}

/** After passing `id`: the next level not yet passed, going round, or any hand. */
export function moveOn(store, game, levels, id) {
  const { levels: done } = pathOf(store, game);
  const from = levels.findIndex((l) => l.id === id) + 1;
  const next = [...levels.slice(from), ...levels.slice(0, from)].find((l) => l.id !== id && !done[l.id]?.done);
  const to = next?.id ?? 'free';
  chooseLevel(store, game, to);
  return to;
}

/** A lesson finished (or skipped) is passed outright. */
export function markDone(store, game, id) {
  const all = pathOf(store, game).levels;
  savePath(store, game, { levels: { ...all, [id]: { last: '1111', done: true } } });
}

export const BASICS_LEVEL = { id: 'basics', name: 'How it works', goal: 'One thing at a time.' };
