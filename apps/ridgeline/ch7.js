// Chapter 7: colours and symbols, on a made-up practice sheet so that no real
// place gets features it does not have.
import * as T from './terrain.js';
import * as Z from './analyze.js';
import { SYMBOLS } from './symbols.js';
import { INTERVAL, pick, shuffle, pin, levels, rounds } from './common.js';

export const land = Z.shape(121, 6000, (x, y) => 600
  + Z.hill(x, y, 28, 30, 520, 26, 30) + Z.hill(x, y, 100, 45, 430, 22, 34) + Z.hill(x, y, 55, 8, 260, 30, 18)
  + (120 - y) * 1.6 - 90 * Math.exp(-(((x - 62 - 8 * Math.sin(y / 17)) / 9) ** 2)));

const channels = Z.streams(land, 110).filter((s) => s.length > 10);
const tributary = Z.streams(land, 40).filter((s) => s.length > 14 && s[0][0] < 50);
const woods = Uint8Array.from(land.z, (z, k) => (z > 860 && (k % land.n) < 95 ? 1 : 0));
const head = tributary[0]?.[0] ?? [40, 50];

const L = (type, ...pts) => ({ type, pts });
const P = (type, x, y) => ({ type, x, y });
export const features = [
  ...channels.map((pts) => ({ type: 'stream', pts })),
  { type: 'intermittent', pts: tributary[0] ?? [[40, 50], [60, 70]] },
  L('highway', [0, 108], [45, 104], [75, 107], [120, 100]),
  L('railroad', [0, 116], [60, 113], [120, 110]),
  L('road', [76, 107], [74, 80], [76, 55], [70, 30], [74, 0]),
  L('dirt', [74, 80], [92, 76], [104, 66]),
  L('trail', [76, 55], [58, 52], [48, 40], [36, 38], [28, 30]),
  L('power', [2, 82], [50, 92], [118, 80]),
  P('building', 81, 86), P('building', 81, 90), P('building', 70, 96),
  P('school', 86, 97), P('church', 69, 84), P('cemetery', 56, 98),
  P('spring', head[0], head[1]), P('marsh', 48, 84), P('mine', 108, 64),
  P('camp', 80, 42), P('benchmark', 28, 30),
];

export const toLine = ([px, py], pts) => Math.min(...pts.slice(1).map(([bx, by], i) => {
  const [ax, ay] = pts[i], dx = bx - ax, dy = by - ay;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(px - ax - dx * t, py - ay - dy * t);
}));
export const away = (p, f) => (f.pts ? toLine(p, f.pts) : Math.hypot(p[0] - f.x, p[1] - f.y));
const nearest = (p, types) => Math.min(Infinity, ...features.filter((f) => types.includes(f.type)).map((f) => away(p, f)));
const onContour = (p) => {
  const z = T.heightAt(land, ...p), gap = Math.abs(z - Math.round(z / INTERVAL) * INTERVAL);
  return gap / Math.max(1, T.slopeAt(land, ...p) * land.cellFt) <= 2.5;
};

export const COLORS = [
  { ask: 'Tap water.', ok: (p) => nearest(p, ['stream', 'intermittent', 'spring', 'marsh']) <= 4, why: 'Blue is water: streams, springs, marshes and lakes.' },
  { ask: 'Tap woods.', ok: (p) => woods[Z.cellOf(land, p)] === 1, why: 'Green is vegetation, mostly woodland. White is open ground.' },
  { ask: 'Tap a line of equal height.', ok: onContour, why: 'Brown is the shape of the ground: the contour lines.' },
  { ask: 'Tap something people made that is drawn in black.', ok: (p) => nearest(p, ['building', 'school', 'church', 'cemetery', 'mine', 'camp', 'benchmark', 'trail', 'dirt', 'road', 'railroad', 'power']) <= 4, why: 'Black is what people made: buildings, trails, rail and most roads.' },
  { ask: 'Tap the main highway.', ok: (p) => nearest(p, ['highway']) <= 4, why: 'Red marks important roads.' },
];

const sheet = (marks = []) => ({ levels: levels(land), woods, symbols: features, marks });
const types = Object.keys(SYMBOLS);
let deck = [], hunt = [];

export default {
  id: 'symbols',
  name: 'Symbols and colors',
  about: 'Read the colors and marks of a USGS-style map.',
  steps: [
    rounds({
      noLand: true, grid: land, title: 'Five colors', n: 5,
      ask: 'This practice sheet is made up, drawn with the colors USGS maps use. Each color means one kind of thing.',
      make: (i) => ({ c: COLORS[i] }),
      view: (q) => sheet(q.at ? [pin(q.at)] : []),
      tap: (q, p) => { q.at = p; return [q.c.ok(p), q.c.why]; },
      hint: (q) => q.c.ask,
      lesson: 'Brown is ground, blue water, green plants, black things people built, red main roads.',
    }),
    rounds({
      noLand: true, noMap: true, grid: land, title: 'Symbol cards', n: 8,
      ask: 'What does this mark mean?',
      make: (i) => {
        if (i === 0) deck = shuffle(types);
        const type = deck[i];
        return { type, options: shuffle([type, ...shuffle(types.filter((t) => t !== type && !!SYMBOLS[t].line === !!SYMBOLS[type].line)).slice(0, 3)]) };
      },
      pic: (q) => ({ type: q.type, line: !!SYMBOLS[q.type].line }),
      choices: (q) => q.options.map((t) => SYMBOLS[t].name),
      answer: (q, i) => [q.options[i] === q.type, `${SYMBOLS[q.type].name}.`],
      lesson: 'A real map prints a key, but knowing these by sight means you never stop to look.',
    }),
    rounds({
      noLand: true, grid: land, title: 'Find it on the sheet', n: 6,
      ask: 'Now find each one among everything else.',
      make: (i) => {
        if (i === 0) hunt = shuffle(['school', 'church', 'spring', 'marsh', 'mine', 'camp', 'benchmark', 'cemetery', 'railroad', 'trail', 'intermittent', 'power', 'dirt']);
        return { type: hunt[i] };
      },
      view: (q) => sheet(q.at ? [pin(q.at)] : []),
      tap: (q, p) => {
        q.at = p;
        const d = nearest(p, [q.type]);
        const closest = features.reduce((a, f) => (away(p, f) < away(p, a) ? f : a));
        const hit = d <= 5 || (closest.type === q.type && d <= 9);
        return [hit, hit ? `That is the ${SYMBOLS[q.type].name.toLowerCase()}.` : `The closest thing there is: ${SYMBOLS[closest.type].name.toLowerCase()}.`];
      },
      hint: (q) => `Tap: ${SYMBOLS[q.type].name.toLowerCase()}.`,
      lesson: 'Scan by color first, then look for the shape.',
    }),
  ],
};
