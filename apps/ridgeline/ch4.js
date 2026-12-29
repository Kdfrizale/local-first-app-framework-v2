// Chapter 4: slope, side views and planning a climb.
import * as T from './terrain.js';
import * as Z from './analyze.js';
import { G, feet, pct, pair, pin, A, B, levels, rounds, shuffle, between } from './common.js';

const capulin = G.capulin, g = G.oldrag;
const slopeOf = ([a, b]) => Math.abs(T.heightAt(capulin, ...a) - T.heightAt(capulin, ...b)) / (Math.hypot(b[0] - a[0], b[1] - a[1]) * capulin.cellFt);
const line = (pts, color = '#c2362f') => ({ pts, color, width: 2.5 });

// Three side views; only one belongs to the line on the map.
const side = () => {
  const y = between(15, g.n - 16), x = between(8, 40);
  return [[x, y], [x + 70, y]];
};
const shapeOf = (walk) => walk.map((p) => p.z);
export const differ = (a, b) => shapeOf(a).reduce((sum, z, i) => sum + Math.abs(z - b[i].z), 0) / a.length;
function profiles() {
  const lines = [side()], walks = [T.profile(g, ...lines[0])];
  while (walks.length < 3) {
    const next = side(), walk = T.profile(g, ...next);
    if (walks.every((w) => differ(w, walk) > 140)) walks.push(walk);
  }
  const order = shuffle([0, 1, 2]);
  return { ends: lines[0], walks: order.map((k) => walks[k]), right: order.indexOf(0) };
}

export const START = [112, 100], TOP = [59, 59];
export const LIMIT = 0.45;
let par = null;
export const quickest = () => {
  if (!par) {
    const points = Z.bestRoute(g, START, TOP, 0.4);
    par = { points, ...Z.routeStats(g, points) };
  }
  return par;
};
const clock = (h) => {
  const min = Math.round(h * 60);
  return `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')} min`;
};
const tell = (r) => `${(r.dist / Z.MILE).toFixed(2)} mi, ${feet(r.climb)} of climbing, steepest ${pct(r.steepest)}, about ${clock(r.hours)}`;
const stats = (s) => (s.route.length > 1 ? Z.routeStats(g, s.route) : null);
const arrived = (s) => s.route.at(-1) === TOP;

export default {
  id: 'slope',
  name: 'Slope and profiles',
  about: 'Plan a climb and see its side view first.',
  steps: [
    rounds({
      grid: capulin, title: 'How steep?', n: 3,
      ask: 'How steep is the straight walk from A to B? Count lines for the climb, and use the scale bar for the distance.',
      make: () => ({ ends: pair(capulin, 1200, 2600, (a, b) => Math.abs(T.heightAt(capulin, ...a) - T.heightAt(capulin, ...b)) >= 200), guess: 30 }),
      view: ({ ends }) => ({ levels: levels(capulin), paths: [line(ends)], marks: [A(ends[0]), B(ends[1])] }),
      sliders: (q) => [{ label: 'Your guess', min: 0, max: 80, step: 1, value: q.guess, fmt: (v) => `${v}%`, set: (v) => (q.guess = v) }],
      check: ({ ends, guess }) => {
        const slope = slopeOf(ends), [a, b] = ends.map((p) => T.heightAt(capulin, ...p));
        const run = Math.hypot(ends[1][0] - ends[0][0], ends[1][1] - ends[0][1]) * capulin.cellFt;
        return [Math.abs(guess - slope * 100) <= 5, `${feet(Math.abs(b - a))} up or down over ${feet(run)} across is ${pct(slope)}, or ${Math.round((Math.atan(slope) * 180) / Math.PI)}°.`];
      },
      profile: ({ ends }, answered) => (answered ? { walk: T.profile(capulin, ...ends), caption: 'A to B' } : null),
      hint: () => 'Within 5 points counts.',
      lesson: 'Slope is climb divided by distance across: 200 ft up over 1,000 ft across is 20%.',
    }),
    rounds({
      grid: g, title: 'Match the side view', n: 4, hideLand: true,
      ask: 'Imagine cutting the mountain along the red line, west to east. Which side view would you see? Tap it.',
      make: profiles,
      view: ({ ends }) => ({ levels: levels(g), paths: [line(ends)], marks: [A(ends[0]), B(ends[1])] }),
      cards: ({ walks, right }, answered) => {
        const all = walks.flat().map((p) => p.z), lo = Math.min(...all), hi = Math.max(...all);
        return walks.map((walk, i) => ({ walk, lo, hi, caption: answered && i === right ? '✓ this one' : '' }));
      },
      answer: ({ right }, i) => [i === right, i === right ? 'That is the cut along the line.' : 'The marked view is the right one. Check where the line crosses the most lines.'],
      hint: () => 'Follow the line from A: does it go up or down first?',
      lesson: 'Read along a line: each contour it crosses is a step up or down, and close crossings are steep parts.',
    }),
    {
      grid: g, title: 'Plan the climb',
      ask: `Tap a chain of points from S to the top (T). Keep every stretch at ${pct(LIMIT)} or gentler, and be quick.`,
      start: () => ({ route: [START], show: false }),
      tap: (s, p) => {
        if (arrived(s)) return;
        s.route.push(Math.hypot(p[0] - TOP[0], p[1] - TOP[1]) <= 4 ? TOP : p);
      },
      view: (s) => ({
        levels: levels(g),
        paths: [...(s.show ? [{ pts: quickest().points, color: '#1d8a55', width: 3, dash: [6, 3] }] : []), line(s.route)],
        marks: [pin(START, 'S', '#333'), pin(TOP, 'T', '#2c5fd0'), ...s.route.slice(1).filter((p) => p !== TOP).map((p) => pin(p))],
      }),
      buttons: (s) => [
        ...(s.route.length > 1 ? [{ label: 'Undo', run: () => s.route.pop() }, { label: 'Start over', run: () => (s.route = [START]) }] : []),
        ...(arrived(s) && !s.show ? [{ label: 'Show quickest', run: () => (s.show = true) }] : []),
      ],
      say: (s) => {
        const r = stats(s);
        if (!r) return 'The straight line is too steep. Look for wider gaps between lines.';
        const over = r.steepest > LIMIT ? ' Too steep somewhere.' : arrived(s) ? ' You made it.' : '';
        return `${tell(r)}.${over}${s.show ? ` Green, quickest found: ${tell(quickest())}.` : ''}`;
      },
      profile: (s) => (stats(s) ? { walk: stats(s).samples, caption: `${(stats(s).dist / Z.MILE).toFixed(2)} mi` } : null),
      done: (s) => arrived(s) && stats(s).steepest <= LIMIT,
      score: (s) => [arrived(s) && stats(s).steepest <= LIMIT && stats(s).hours <= quickest().hours * 1.2 ? 1 : 0, 1],
      lesson: 'A gentler way round is longer and often a little slower, but safer and easier on your legs. Time here is Naismith’s rule: 3 miles an hour, plus an hour for every 2,000 ft climbed.',
    },
  ],
};
