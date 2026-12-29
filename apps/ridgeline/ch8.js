// Chapter 8: an expedition with only the map.
import * as N from './nav.js';
import * as Z from './analyze.js';
import { G, feet, pick, spot, pair, pin, A, levels, rounds, between } from './common.js';
import { eastWest, walkTolerance } from './ch6.js';

const g = G.mcafee;
export const KNOB = [60, 60];
const BLUE = '#1668b0';
const round = (v, to) => Math.round(v / to) * to;
const slider = (q, key, label, min, max, step, fmt) => ({ label, min, max, step, value: q[key], fmt, set: (v) => (q[key] = v) });
const compassTo = (a, b) => Math.round(N.toCompass(N.bearing(a, b), g.decl)) % 360;
const track = (a, b) => ({ pts: [a, b], color: BLUE, width: 2.5 });
/** Can someone standing here see the top of the Knob? */
export function seesKnob(p) {
  const from = N.altitude(g, p) + 6, to = N.altitude(g, KNOB) + 6;
  for (let t = 0.02; t < 0.97; t += 0.01) {
    if (N.altitude(g, [p[0] + (KNOB[0] - p[0]) * t, p[1] + (KNOB[1] - p[1]) * t]) > from + (to - from) * t) return false;
  }
  return true;
}
const ground = (p) => ({ ridge: 'on a ridge', valley: 'in a valley', summit: 'on a high point', saddle: 'in a saddle', hollow: 'in a hollow', slope: 'on a hillside' })[Z.classify(g, ...p, 6)];

/** A leg to walk: a start, a compass heading and a distance that stay on the map. */
export function leg() {
  for (;;) {
    const a = spot(g, 20), heading = Math.floor(between(0, 360)), ft = round(between(1500, 3500), 100);
    const end = N.walk(g, a, N.toTrue(heading, g.decl), ft);
    if (N.onMap(g, end, 6)) return { a, heading, ft, end };
  }
}
export function clue() {
  for (;;) {
    const at = spot(g, 10);
    if (N.distanceFt(g, at, KNOB) < 1500 || !seesKnob(at)) continue;
    return { at, alt: round(N.altitude(g, at), 10), bearing: compassTo(at, KNOB), ground: ground(at) };
  }
}
export const fitsClues = (q, p) => Math.abs(N.altitude(g, p) - q.alt) <= 60 && N.angleBetween(compassTo(p, KNOB), q.bearing) <= 4;

export default {
  id: 'expedition',
  name: 'Expedition',
  about: 'Cross real ground with only the map.',
  steps: [
    rounds({
      grid: g, title: 'Where will you end up?', n: 3, hideLand: true,
      ask: `McAfee Knob, Virginia. Declination ${eastWest(g.decl)}. Tap where this walk will leave you, before you walk it.`,
      make: leg,
      view: (q, answered) => ({ levels: levels(g), dial: answered ? null : { x: q.a[0], y: q.a[1] }, paths: answered ? [track(q.a, q.end)] : [], marks: [A(q.a), ...(q.guess ? [pin(q.guess)] : []), ...(answered ? [pin(q.end, '', BLUE)] : [])] }),
      tap: (q, p) => {
        q.guess = p;
        const miss = N.distanceFt(g, p, q.end);
        return [miss <= 300, `You called it ${feet(miss)} off. You arrive at ${feet(N.altitude(g, q.end))}, ${ground(q.end)}.`];
      },
      hint: (q) => `From A: compass ${q.heading}° for ${feet(q.ft)}.`,
      lesson: 'Working out where you are from heading and distance is dead reckoning. Turn compass into map bearing first.',
    }),
    rounds({
      grid: g, title: 'Where am I?', n: 3, hideLand: true,
      ask: `You can see the Knob (K). Your compass bearing to it, minus ${Math.round(-g.decl)}° for the declination, is the map bearing from you to K. Add or take 180° to get the direction from K back to you, and tap there. Example: 268° − 9° = 259°, so you are on 79° from K.`,
      make: clue,
      view: (q, answered) => ({ levels: levels(g), dial: { x: KNOB[0], y: KNOB[1] }, marks: [pin(KNOB, 'K', '#333'), ...(q.guess ? [pin(q.guess)] : []), ...(answered ? [pin(q.at, '', BLUE)] : [])], paths: answered ? [track(q.at, KNOB)] : [] }),
      tap: (q, p) => {
        q.guess = p;
        const miss = N.distanceFt(g, p, q.at);
        if (miss <= 400) return [true, `Found: ${feet(miss)} from the true spot.`];
        if (fitsClues(q, p)) return [true, 'Your spot fits every clue too, so it counts. The blue pin is where this walker was.'];
        return [false, `${feet(miss)} off. There you would read ${feet(N.altitude(g, p))} and see the Knob on ${compassTo(p, KNOB)}°.`];
      },
      hint: (q) => `The Knob is on compass ${q.bearing}°. Altimeter ${feet(q.alt)}. You are ${q.ground}.`,
      lesson: 'One bearing puts you on a line. A height, a ridge or a valley tells you where on that line.',
    }),
    rounds({
      grid: g, title: 'Reach the Knob', n: 2, go: 'Walk', hideLand: true,
      ask: 'Last leg. From S, set a compass heading and distance that put you on McAfee Knob (K).',
      make: () => { const [a] = pair(g, 100, 6000, (p) => N.distanceFt(g, p, KNOB) > 2000 && N.distanceFt(g, p, KNOB) < 4200); return { a, heading: 0, ft: 1000 }; },
      view: (q) => ({ levels: levels(g), dial: q.end ? null : { x: q.a[0], y: q.a[1] }, paths: q.end ? [track(q.a, q.end)] : [], marks: [pin(q.a, 'S', '#333'), pin(KNOB, 'K', '#c2362f'), ...(q.end ? [pin(q.end, '', BLUE)] : [])] }),
      sliders: (q) => [slider(q, 'heading', 'Compass heading', 0, 359, 1, (v) => `${v}°`), slider(q, 'ft', 'Distance', 500, 4500, 100, feet)],
      check: (q) => {
        q.end = N.walk(g, q.a, N.toTrue(q.heading, g.decl), q.ft);
        const miss = N.distanceFt(g, q.end, KNOB);
        const ok = miss <= walkTolerance(N.distanceFt(g, q.a, KNOB));
        return [ok, `${ok ? 'You are on the Knob' : `You stopped ${feet(miss)} from it`}. It was ${compassTo(q.a, KNOB)}° for ${feet(N.distanceFt(g, q.a, KNOB))}, and it stands at ${feet(N.altitude(g, KNOB))}.`];
      },
      hint: () => 'Read the map bearing, then allow for declination.',
      lesson: 'You read contours, landforms, water, slope, scale and compass. That is reading a topographic map.',
    }),
  ],
};
