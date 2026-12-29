// Chapter 3: water.
import * as T from './terrain.js';
import * as Z from './analyze.js';
import { G, feet, pick, A, B, pin, levels, rounds } from './common.js';

const g = G.oldrag;
const cellsFor = (ac) => (ac * Z.ACRE_SQFT) / g.cellFt ** 2;
const BLUE = '#1668b0';
const streamPaths = (ac) => Z.streams(g, cellsFor(ac)).map((pts) => ({ pts, color: BLUE, width: 2 }));
let long = null;
const reach = () => {
  long ??= Z.streams(g, cellsFor(8)).filter((s) => s.length >= 26);
  for (;;) {
    const line = pick(long), from = Math.floor(Math.random() * (line.length - 24)), pts = line.slice(from, from + 24);
    const drop = T.heightAt(g, ...pts[0]) - T.heightAt(g, ...pts.at(-1));
    if (drop >= 100) return { pts, flip: Math.random() < 0.5 };
  }
};
const ends = ({ pts, flip }) => (flip ? [pts.at(-1), pts[0]] : [pts[0], pts.at(-1)]); // [A, B]

/** A tap snaps to the busiest channel within three cells. */
export function snap(grid, [x, y]) {
  const { area } = Z.flow(grid);
  let best = Z.cellOf(grid, [x, y]);
  for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) {
    const px = Math.round(x) + i, py = Math.round(y) + j;
    if (px < 0 || py < 0 || px >= grid.n || py >= grid.n) continue;
    if (area[py * grid.n + px] > area[best]) best = py * grid.n + px;
  }
  return Z.spotOf(grid, best);
}
export const BASIN_GOAL = 0.12;

export default {
  id: 'water',
  name: 'Water and V shapes',
  about: 'Make it rain, then read where streams run.',
  steps: [
    {
      grid: g, title: 'Make it rain',
      ask: 'Tap the map to drop water. Try high spots on different sides, five times.',
      start: () => ({ drops: [] }),
      tap: (s, p) => { if (s.drops.length < 12) s.drops.push({ pts: Z.dropPath(g, p), shown: 1 }); },
      tick: (s) => {
        let moving = false;
        for (const d of s.drops) if (d.shown < d.pts.length) { d.shown += 2; moving = true; }
        return moving;
      },
      view: (s) => ({
        levels: levels(g),
        paths: s.drops.map((d) => ({ pts: d.pts.slice(0, d.shown), color: BLUE, width: 2.5 })),
        marks: s.drops.map((d) => pin(d.pts[Math.min(d.shown, d.pts.length) - 1], '', BLUE)),
      }),
      say: (s) => `${Math.min(5, s.drops.length)} of 5 drops. Watch where their paths join.`,
      done: (s) => s.drops.length >= 5,
      lesson: 'Water takes the steepest way down, so it crosses each contour line head on. Drops from a wide area end up in the same few channels.',
    },
    {
      grid: g, title: 'Where streams form',
      ask: 'Slide to draw a channel wherever enough land drains through. Then look where a channel crosses a brown line.',
      start: () => ({ ac: 25 }),
      sliders: (s) => [{ label: 'Land draining in', min: 5, max: 60, step: 5, value: s.ac, fmt: (v) => `${v} acres`, set: (v) => (s.ac = v) }],
      view: (s) => ({ levels: levels(g), paths: streamPaths(s.ac) }),
      buttons: (s) => (s.right ? [] : ['The V points uphill', 'The V points downhill'].map((label, i) => ({ label, run: () => { s.right = i === 0; s.note = i === 0 ? 'Yes. The line reaches up the valley before it crosses the water.' : 'Look again: follow one line into a channel. Which way does its bend aim, at higher or lower numbers?'; } }))),
      say: (s) => s.note ?? 'Which way does the bend in the line point?',
      done: (s) => !!s.right,
      lesson: 'Contour lines make a V where they cross a stream, and the V points upstream.',
    },
    rounds({
      grid: g, title: 'Which way does it flow?', n: 5, hideLand: true,
      ask: 'The blue line is a stream bed. Does water run from A to B, or from B to A?',
      make: reach,
      view: (q) => { const [a, b] = ends(q); return { levels: levels(g), paths: [{ pts: q.pts, color: BLUE, width: 2.5 }], marks: [A(a), B(b)] }; },
      choices: () => ['A to B', 'B to A'],
      answer: (q, i) => {
        const [a, b] = ends(q).map((p) => T.heightAt(g, ...p));
        return [(a > b ? 0 : 1) === i, `A is ${feet(a)} and B is ${feet(b)}. Water runs down from ${a > b ? 'A to B' : 'B to A'}.`];
      },
      hint: () => 'The V shapes point uphill, so water runs the other way.',
      lesson: 'You can read the direction of a stream with no arrows: it flows away from where the V shapes point.',
    }),
    {
      grid: g, title: 'Catch the rain',
      ask: `Tap a spot, and everything that drains through it turns blue. Find one that catches at least ${BASIN_GOAL * 100}% of this map.`,
      start: () => ({ best: 0 }),
      tap: (s, p) => {
        s.at = snap(g, p);
        s.mask = Z.watershed(g, s.at);
        const cells = s.mask.reduce((a, v) => a + v, 0);
        s.share = cells / s.mask.length;
        s.acres = Z.acres(g, cells);
        s.best = Math.max(s.best, s.share);
      },
      view: (s) => ({ levels: levels(g), shade: s.mask, marks: s.at ? [pin(s.at, '', BLUE)] : [] }),
      say: (s) => (s.at ? `That spot drains ${Math.round(s.acres)} acres, ${Math.round(s.share * 100)}% of the map.` : 'Low ground near the edge of the map collects the most.'),
      done: (s) => s.best >= BASIN_GOAL,
      lesson: 'The blue area is a watershed. Its edges run along ridges: rain on the other side goes somewhere else.',
    },
  ],
};
