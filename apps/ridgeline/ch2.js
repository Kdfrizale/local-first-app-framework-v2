// Chapter 2: hills, saddles, cliffs, ridges and valleys.
import * as T from './terrain.js';
import * as Z from './analyze.js';
import { G, INTERVAL, feet, pct, pick, shuffle, pin, levels, rounds } from './common.js';

const N = 61, C = 30;
const oneHill = ({ h, w, e }) => Z.shape(N, 4000, (x, y) => 100 + Z.hill(x, y, C, C, h, x < C ? w : w * e, w));
const target = oneHill({ h: 600, w: 14, e: 0.5 });
export const matchShare = (g) => {
  let off = 0, all = 0;
  for (let k = 0; k < g.z.length; k++) { off += Math.abs(g.z[k] - target.z[k]); all += target.z[k] - 100; }
  return Math.max(0, Math.round(100 * (1 - off / all)));
};
let built = null;
const mine = (s) => {
  const key = `${s.h} ${s.w} ${s.e}`;
  if (built?.key !== key) built = { key, g: oneHill(s) };
  return built.g;
};

export const twoHills = (gap) => Z.shape(N, 4000, (x, y) => 100 + Z.hill(x, y, C - gap / 2, C, 520, 10) + Z.hill(x, y, C + gap / 2, C, 430, 10));
/** The low point of the crest between the two tops, or null while they are one hill. */
export function saddleOf(g) {
  const row = Array.from({ length: N }, (_, x) => g.z[C * N + x]);
  const tops = row.map((v, x) => x).filter((x) => x > 0 && x < N - 1 && row[x] >= row[x - 1] && row[x] > row[x + 1]);
  if (tops.length < 2) return null;
  let low = tops[0];
  for (let x = tops[0]; x <= tops.at(-1); x++) if (row[x] < row[low]) low = x;
  return [low, C];
}
let pairBuilt = null;
const pairGrid = (s) => {
  if (pairBuilt?.gap !== s.gap) pairBuilt = { gap: s.gap, g: twoHills(s.gap) };
  return pairBuilt.g;
};

const dome = G.halfdome;
export const CLIFF = 1.5; // 150 ft up for every 100 across, about 56 degrees

const oldrag = G.oldrag;
export const KINDS = ['summit', 'ridge', 'valley', 'saddle'];
const WHY = {
  summit: 'Summit: the ground falls away on every side.',
  ridge: 'Ridge: high ground running along, falling away on both sides. Its V shapes point downhill.',
  valley: 'Valley: low ground running along, rising on both sides. Its V shapes point uphill.',
  saddle: 'Saddle: a dip between two high points, up two ways and down the other two.',
};
let spots = null, order = [];
const landform = (i) => {
  spots ??= Object.fromEntries(KINDS.map((k) => [k, Z.spotsOf(oldrag, k)]));
  if (i === 0) order = shuffle([...KINDS, 'ridge', 'valley']);
  return { kind: order[i], at: pick(spots[order[i]]) };
};

export default {
  id: 'landforms',
  name: 'Hills, ridges, valleys, saddles',
  about: 'Shape the land and watch the lines change.',
  steps: [
    {
      title: 'Build the hill',
      ask: 'The red dashed lines are a hill you have not built yet. Move the sliders until your brown lines sit on them.',
      grid: mine,
      start: () => ({ h: 300, w: 14, e: 1 }),
      sliders: (s) => [
        { label: 'Height', min: 200, max: 800, step: 50, value: s.h, fmt: (v) => `${v} ft`, set: (v) => (s.h = v) },
        { label: 'Width', min: 8, max: 20, step: 1, value: s.w, fmt: String, set: (v) => (s.w = v) },
        { label: 'East side', min: 0.4, max: 1.6, step: 0.1, value: s.e, fmt: (v) => (v < 0.95 ? 'steep' : v > 1.05 ? 'gentle' : 'even'), set: (v) => (s.e = v) },
      ],
      view: (s) => ({ levels: levels(mine(s)), ghost: { grid: target, levels: levels(target) } }),
      say: (s) => `${matchShare(mine(s))}% matched. You need 92%.`,
      done: (s) => matchShare(mine(s)) >= 92,
      lesson: 'Rings inside rings are a hill, and the smallest ring is the top. Rings squeezed on one side mean that side is steep.',
    },
    {
      title: 'Make a saddle',
      ask: 'Pull the two hills apart until each has its own top. Then tap the saddle: the low point on the crest between them.',
      grid: pairGrid,
      start: () => ({ gap: 6 }),
      sliders: (s) => [{ label: 'Distance apart', min: 6, max: 34, step: 1, value: s.gap, fmt: (v) => feet(v * pairGrid(s).cellFt), set: (v) => { s.gap = v; s.found = false; s.spot = null; s.note = null; } }],
      view: (s) => ({ levels: levels(pairGrid(s)), marks: s.spot ? [pin(s.spot)] : [] }),
      tap: (s, p) => {
        const low = saddleOf(pairGrid(s));
        s.spot = p;
        if (!low) s.note = 'These still make one top. Pull them farther apart.';
        else if (Math.hypot(p[0] - low[0], p[1] - low[1]) <= 4) { s.found = true; s.note = `Yes: the saddle, at ${feet(T.heightAt(pairGrid(s), ...low))}.`; }
        else s.note = 'Not there. Look for the pinch between the two sets of rings.';
      },
      say: (s) => s.note ?? (saddleOf(pairGrid(s)) ? 'Two tops now. Tap the dip between them.' : 'One top so far.'),
      done: (s) => !!s.found,
      lesson: 'A saddle looks like an hourglass between two sets of rings. Hikers cross ridges there because it is the lowest way over.',
    },
    {
      grid: dome, title: 'Find the cliff',
      ask: 'This is Half Dome in Yosemite. Tap where the lines crowd so tightly they almost merge.',
      start: () => ({}),
      view: (s) => ({ levels: levels(dome), marks: s.spot ? [pin(s.spot)] : [] }),
      tap: (s, p) => {
        if (s.found) return;
        const slope = T.slopeAt(dome, ...p, 1);
        s.spot = p;
        s.found = slope >= CLIFF;
        s.note = s.found ? `Yes: ${pct(slope)}, more up than across. That is a cliff.` : `That spot is ${pct(slope)}. Look for almost solid brown.`;
      },
      say: (s) => s.note ?? 'A 100% slope climbs 100 ft for every 100 ft across.',
      done: (s) => !!s.found,
      lesson: 'Lines merged into a dark band mean a cliff. Turn the land to see the face.',
    },
    rounds({
      grid: oldrag, title: 'Name the ground', n: 6, hideLand: true,
      ask: 'Back to Old Rag. What is inside the red circle?',
      make: landform,
      view: ({ at }) => ({ levels: levels(oldrag, INTERVAL), ring: { x: at[0], y: at[1], r: 7 } }),
      choices: () => ['Summit', 'Ridge', 'Valley', 'Saddle'],
      answer: ({ kind }, i) => [KINDS[i] === kind, WHY[kind]],
      hint: () => 'Find which way is uphill first.',
      lesson: 'V shapes point uphill in a valley and downhill on a ridge.',
    }),
  ],
};
