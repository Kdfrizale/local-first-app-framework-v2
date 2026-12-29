// Chapter 1: contour lines.
import * as T from './terrain.js';
import { G, INTERVAL, feet, pin, A, B, levels, rounds } from './common.js';
import { INDEX_EVERY } from './draw.js';

const capulin = G.capulin, oldrag = G.oldrag;
const lines = levels(capulin);
const hollow = T.highestHollow(capulin, INTERVAL);
const steep = T.slopeQuantile(capulin, 0.85), gentle = T.slopeQuantile(capulin, 0.2);
const per100 = (slope) => `${Math.round(slope * 100)} ft for every 100 ft across`;
const waterSlider = (s, move) => [{ label: 'Water level', min: Math.ceil(capulin.min), max: Math.floor(capulin.max), step: 1, value: s.water, fmt: feet, set: (v) => { s.water = v; move?.(); } }];
const cut = (s) => T.profile(capulin, [8, hollow.y], [capulin.n - 9, hollow.y]);

export default {
  id: 'contours',
  name: 'Contour lines',
  about: 'Flood a mountain and see what each line means.',
  steps: [
    {
      grid: capulin, title: 'Flood it', landFirst: true,
      ask: 'This is a real volcano. Drag the water up: everything lower turns blue. Stop when only the very top is dry.',
      start: () => ({ water: Math.ceil(capulin.min) + 180 }),
      sliders: (s) => waterSlider(s),
      view: (s) => ({ water: s.water, levels: [] }),
      say: (s) => `Water at ${feet(s.water)}. The dark shoreline on your map joins points that are all ${feet(s.water)} high.`,
      done: (s) => s.water >= capulin.max - 120,
      lesson: 'A contour line is a shoreline: every point on it is the same height.',
    },
    {
      grid: capulin, title: 'Draw the map', landFirst: true,
      ask: `Raise the water again. This time it leaves a line behind every ${INTERVAL} ft.`,
      start: () => ({ water: Math.ceil(capulin.min), top: 0 }),
      sliders: (s) => waterSlider(s, () => (s.top = Math.max(s.top, s.water))),
      view: (s) => ({ water: s.water, levels: lines.filter((v) => v <= s.top) }),
      say: (s) => `${lines.filter((v) => v <= s.top).length} of ${lines.length} lines drawn. Water at ${feet(s.water)}.`,
      done: (s) => s.top >= lines.at(-1),
      lesson: `You drew a contour map. The ${INTERVAL} ft step between lines is the contour interval. Every ${INDEX_EVERY}th line is bold and labeled, so you can count from it.`,
    },
    {
      grid: capulin, title: 'Steep or gentle',
      ask: 'On the map, tap the steepest ground you can find. Then tap gentle ground.',
      start: () => ({ want: 'steep' }),
      view: (s) => ({ levels: lines, marks: s.spot ? [pin(s.spot)] : [] }),
      tap: (s, p) => {
        if (s.want === 'done') return;
        const slope = T.slopeAt(capulin, ...p);
        s.spot = p;
        if (s.want === 'steep' && slope >= steep) { s.want = 'gentle'; s.note = `Yes: ${per100(slope)}. The lines there are crowded. Now tap gentle ground.`; }
        else if (s.want === 'gentle' && slope <= gentle) { s.want = 'done'; s.note = `Yes: only ${per100(slope)}. The lines there are far apart.`; }
        else s.note = `That spot climbs ${per100(slope)}. Look for lines ${s.want === 'steep' ? 'closer together' : 'farther apart'}.`;
      },
      say: (s) => s.note ?? 'Look at how far apart the lines are.',
      done: (s) => s.want === 'done',
      lesson: 'Close lines mean steep. Wide gaps mean gentle.',
    },
    {
      grid: capulin, title: 'The ring with ticks',
      ask: 'Near the top, one ring has little ticks pointing inward. Tap the lowest spot inside it.',
      start: () => ({}),
      view: (s) => ({ levels: lines, marks: s.spot ? [pin(s.spot)] : [], paths: s.found ? [{ pts: [[8, hollow.y], [capulin.n - 9, hollow.y]], color: '#c2362f', dash: [6, 4] }] : [] }),
      tap: (s, p) => {
        if (s.found) return;
        s.spot = p;
        const z = T.heightAt(capulin, ...p);
        if (!T.inside(p, hollow.ring)) s.note = `That is ${feet(z)}, outside the ticked ring. Look at the summit.`;
        else if (z > hollow.z + 60) s.note = `Inside the ring at ${feet(z)}. It drops further: aim for the middle.`;
        else { s.found = true; s.note = `Yes: ${feet(z)}, down in the crater. The side view below is cut along the dashed line.`; }
      },
      say: (s) => s.note ?? 'Ticks point downhill, into a hollow.',
      profile: (s) => (s.found ? { walk: cut(s), caption: 'West to east' } : null),
      done: (s) => !!s.found,
      lesson: 'A ring with ticks is a depression: the ground inside goes down, not up. This one is the crater.',
    },
    rounds({
      grid: oldrag, title: 'Which is higher?', n: 5, hideLand: true,
      ask: 'New ground: Old Rag Mountain, Virginia. Which pin is higher, A or B? Read the map, then check the land.',
      make: () => T.pickPair(oldrag),
      view: ([a, b]) => ({ levels: levels(oldrag), marks: [A(a), B(b)] }),
      choices: () => ['A is higher', 'B is higher'],
      answer: (q, i) => {
        const [a, b] = q.map((p) => T.heightAt(oldrag, ...p));
        return [(a > b ? 0 : 1) === i, `A is ${feet(a)}, B is ${feet(b)}.`];
      },
      hint: () => 'Start from a bold labeled line and count.',
      lesson: 'To find a height, start at a labeled line and count lines up or down.',
    }),
  ],
};
