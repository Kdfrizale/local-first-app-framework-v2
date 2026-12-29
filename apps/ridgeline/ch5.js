// Chapter 5: distance, scale and grid references.
import * as N from './nav.js';
import { onMap } from './nav.js';
import { G, feet, pick, shuffle, spot, pin, levels, rounds } from './common.js';

const g = G.oldrag;
const grid = N.utmGrid(g);
const BLUE = '#2c5fd0';

/** The kilometre lines of the UTM grid, with their two-digit names. */
export function gridLines() {
  const corners = [[0, 0], [g.n - 1, 0], [0, g.n - 1], [g.n - 1, g.n - 1]].map(grid.toUtm);
  const paths = [], texts = [];
  for (const axis of [0, 1]) {
    const lo = Math.min(...corners.map((c) => c[axis])), hi = Math.max(...corners.map((c) => c[axis]));
    for (let v = Math.ceil(lo / 1000) * 1000; v < hi; v += 1000) {
      const other = corners.map((c) => c[1 - axis]), span = [Math.min(...other) - 100, Math.max(...other) + 100];
      const pts = span.map((o) => grid.toCell(axis === 0 ? [v, o] : [o, v]));
      paths.push({ pts, color: BLUE, width: 1.2 });
      const name = String((v / 1000) % 100).padStart(2, '0');
      const edge = axis === 0 ? (g.n - 1) * 0.95 : (g.n - 1) * 0.05;
      const [a, b] = pts, t = axis === 0 ? (edge - a[1]) / (b[1] - a[1]) : (edge - a[0]) / (b[0] - a[0]);
      texts.push({ x: a[0] + (b[0] - a[0]) * t, y: a[1] + (b[1] - a[1]) * t, text: name, color: BLUE });
    }
  }
  return { paths, texts };
}
const lines = gridLines();
const view = (marks = []) => ({ levels: levels(g), ...lines, marks });
const square = ([e, n]) => [e, n].map((v) => String(Math.floor(v / 1000) % 100).padStart(2, '0')).join(' ');

export const named = ([e, n]) => onMap(g, grid.toCell([Math.floor(e / 1000) * 1000, n])) && onMap(g, grid.toCell([e, Math.floor(n / 1000) * 1000]));

function gridQuestion(i) {
  // Only squares whose west and south lines are both on the map can be named from it.
  let at, e, n;
  do {
    at = spot(g, 10);
    [e, n] = grid.toUtm(at);
  } while (!named([e, n]));
  if (i === 0) return { kind: 'square', at, ref: square([e, n]) };
  if (i < 3) return { kind: 'tap', at, ref: N.gridRef(e, n), centre: grid.toCell([Math.floor(e / 100) * 100 + 50, Math.floor(n / 100) * 100 + 50]) };
  const ref = N.gridRef(e, n), [x, y] = ref.split(' ');
  const off = (s, d) => String((Number(s) + d + 1000) % 1000).padStart(3, '0');
  return { kind: 'read', at, ref, options: shuffle([ref, `${y} ${x}`, `${off(x, 3)} ${off(y, -3)}`]) };
}

export const scaleChoices = (inches) => [inches * 2000, inches * 24000, inches * 5280];

export default {
  id: 'scale',
  name: 'Scale and grid references',
  about: 'Measure real distances and name a spot.',
  steps: [
    rounds({
      grid: g, title: 'Step it out', n: 3,
      ask: 'Use the scale bar. Tap a spot that far from the pin, in a straight line.',
      make: (i) => {
        const want = [1000, 2500, 4000][i];
        return { want, from: pick([[30, 30], [90, 30], [30, 90], [90, 90]]) };
      },
      view: (q) => ({ levels: levels(g), marks: [pin(q.from, 'S', '#333'), ...(q.at ? [pin(q.at)] : [])], paths: q.at ? [{ pts: [q.from, q.at], color: '#c2362f', dash: [5, 3] }] : [] }),
      tap: (q, p) => {
        q.at = p;
        const d = N.distanceFt(g, q.from, p);
        return [Math.abs(d - q.want) <= Math.max(120, q.want * 0.06), `That is ${feet(d)}. You were after ${feet(q.want)}.`];
      },
      hint: (q) => `Find ${feet(q.want)} from S.`,
      lesson: 'Lay the scale bar along your path in your head, or mark it on the edge of a paper.',
    }),
    rounds({
      noLand: true, grid: g, title: 'What 1:24,000 means', n: 3,
      ask: 'USGS hiking maps are printed at 1:24,000: one inch on paper is 24,000 inches on the ground.',
      make: (i) => { const inches = [1.5, 3, 4.5][i]; return { inches, options: shuffle(scaleChoices(inches)) }; },
      view: () => ({ levels: levels(g) }),
      choices: (q) => q.options.map(feet),
      answer: (q, i) => [q.options[i] === q.inches * 2000, `24,000 inches is 2,000 ft, so ${q.inches} inches is ${feet(q.inches * 2000)}.`],
      hint: (q) => `Two camps are ${q.inches} inches apart on the paper. How far is that?`,
      lesson: 'At 1:24,000, one inch is 2,000 ft, and 2.64 inches is one mile.',
    }),
    rounds({
      grid: g, title: 'Grid references', n: 4,
      ask: `The blue lines are the UTM grid, one kilometre apart (zone ${grid.zone}). Read right first, then up.`,
      make: gridQuestion,
      view: (q, answered) => view(q.kind === 'read' || answered ? [pin(q.at, '', '#c2362f'), ...(q.tapped ? [pin(q.tapped, '', '#333')] : [])] : []),
      tap: (q, p) => {
        if (q.kind === 'read') return null;
        q.tapped = p;
        const [e, n] = grid.toUtm(p);
        if (q.kind === 'square') return [square([e, n]) === q.ref, `You tapped square ${square([e, n])}. A square is named by its west line, then its south line.`];
        const [ce, cn] = grid.toUtm(q.centre);
        return [Math.hypot(e - ce, n - cn) <= 120, `You tapped ${N.gridRef(e, n)}. The red pin is ${q.ref}.`];
      },
      choices: (q) => (q.kind === 'read' ? q.options : []),
      answer: (q, i) => [q.options[i] === q.ref, `The pin is ${q.ref}: the first three digits go east, the last three north.`],
      hint: (q) => (q.kind === 'square' ? `Tap anywhere in square ${q.ref}.` : q.kind === 'tap' ? `Tap ${q.ref}. The third digit counts tenths of a square.` : 'What is the reference of the red pin?'),
      lesson: 'A six-figure reference names a 100 metre square: enough for a friend to find you.',
    }),
  ],
};
