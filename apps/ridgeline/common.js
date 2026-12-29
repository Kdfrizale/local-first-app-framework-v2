// Shared by the chapters: the real places, and the "several rounds" kind of step.
import * as T from './terrain.js';
import * as N from './nav.js';
import { PLACES } from './places.js';
import { feet } from './draw.js';

export const INTERVAL = 80;
export const G = Object.fromEntries(PLACES.map((p) => [p.id, T.decodePlace(p)]));
export const levels = (g, interval = INTERVAL) => T.levelsFor(g, interval);
export const pct = (slope) => `${Math.round(slope * 100)}%`;

export const between = (lo, hi) => lo + Math.random() * (hi - lo);
export const pick = (list) => list[Math.floor(Math.random() * list.length)];
export const shuffle = (list) => list.map((v) => [Math.random(), v]).sort((a, b) => a[0] - b[0]).map((p) => p[1]);
export const spot = (g, margin = 10) => [between(margin, g.n - 1 - margin), between(margin, g.n - 1 - margin)];

export const pin = ([x, y], label, tone) => ({ x, y, label, tone });
export const A = (p) => pin(p, 'A', '#c2362f');
export const B = (p) => pin(p, 'B', '#2c5fd0');

/** Two spots on the map whose straight distance in feet is between lo and hi. */
export function pair(g, lo, hi, fits = () => true) {
  for (let i = 0; i < 2000; i++) {
    const a = spot(g), b = spot(g), ft = N.distanceFt(g, a, b);
    if (ft >= lo && ft <= hi && fits(a, b)) return [a, b];
  }
  throw new Error('no pair fits');
}

export { feet };

/**
 * A step of n questions. make(i) builds one; then one of choices/answer, tap,
 * check (with sliders) or cards settles it with [right?, what to say].
 */
export function rounds(spec) {
  const settle = (s, result) => {
    if (!result) return;
    s.answered = true;
    s.note = `${result[0] ? '✓' : '✗'} ${result[1]}`;
    if (result[0]) s.got++;
  };
  const fresh = (i, got) => ({ i, got, q: spec.make(i), answered: false, note: null });
  return {
    title: spec.title,
    ask: spec.ask,
    lesson: spec.lesson,
    noMap: spec.noMap,
    noLand: spec.noLand,
    grid: (s) => (typeof spec.grid === 'function' ? spec.grid(s.q) : spec.grid),
    start: () => fresh(0, 0),
    view: (s) => spec.view?.(s.q, s.answered) ?? {},
    hideLand: (s) => !!spec.hideLand && !s.answered,
    tap: spec.tap && ((s, p) => { if (!s.answered) settle(s, spec.tap(s.q, p)); }),
    sliders: spec.sliders && ((s) => (s.answered ? [] : spec.sliders(s.q))),
    cards: spec.cards && ((s) => spec.cards(s.q, s.answered).map((c, i) => ({ ...c, run: () => { if (!s.answered) settle(s, spec.answer(s.q, i)); } }))),
    profile: spec.profile && ((s) => spec.profile(s.q, s.answered)),
    pic: spec.pic && ((s) => spec.pic(s.q)),
    buttons: (s) => {
      if (!s.answered) {
        if (spec.check) return [{ label: spec.go ?? 'Check', primary: true, run: () => settle(s, spec.check(s.q)) }];
        return spec.choices?.(s.q).map((label, i) => ({ label, run: () => settle(s, spec.answer(s.q, i)) })) ?? [];
      }
      return s.i < spec.n - 1 ? [{ label: 'Next one', primary: true, run: () => Object.assign(s, fresh(s.i + 1, s.got)) }] : [];
    },
    say: (s) => `${s.i + 1} of ${spec.n}. ${s.note ?? spec.hint?.(s.q) ?? ''}${s.i || s.answered ? ` (${s.got} right so far)` : ''}`,
    done: (s) => s.answered && s.i === spec.n - 1,
    score: (s) => [s.got, spec.n],
  };
}
