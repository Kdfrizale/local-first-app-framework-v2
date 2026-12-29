// Chapter 6: bearings and the two norths.
import * as N from './nav.js';
import { G, feet, pick, shuffle, pair, pin, A, B, levels, rounds } from './common.js';

const g = G.oldrag;
const BLUE = '#1668b0', RED = '#c2362f';
const ray = (grid, from, deg, share) => ({ pts: [from, N.walk(grid, from, deg, grid.sizeFt * share)], color: BLUE, width: 2.5 });
/** A tenth of the walk, which is about 6 degrees of aim. */
export const walkTolerance = (ft) => Math.round(Math.max(200, ft * 0.1) / 10) * 10;
export const eastWest = (decl) => `${Math.round(Math.abs(decl))}° ${decl < 0 ? 'west' : 'east'}`;
const slider = (q, key, label, min, max, step, fmt) => ({ label, min, max, step, value: q[key], fmt, set: (v) => (q[key] = v) });

export function northQuestion() {
  const place = pick([G.oldrag, G.halfdome, G.capulin, G.mcafee]);
  const decl = Math.round(place.decl), given = 10 * Math.floor(3 + Math.random() * 30), toCompass = Math.random() < 0.5;
  const right = toCompass ? N.toCompass(given, decl) : N.toTrue(given, decl);
  const wrong = toCompass ? N.toTrue(given, decl) : N.toCompass(given, decl);
  return { place, decl, given, toCompass, right, options: shuffle([right, wrong, given]) };
}
const norths = ({ place, decl, given, toCompass }) => {
  const c = [60, 92];
  const north = N.walk(place, c, 0, place.sizeFt * 0.55), magnetic = N.walk(place, c, decl, place.sizeFt * 0.55);
  return {
    levels: [],
    paths: [{ pts: [c, north], color: '#222', width: 2.5 }, { pts: [c, magnetic], color: RED, width: 2.5 }, ray(place, c, toCompass ? given : N.toTrue(given, decl), 0.3)],
    texts: [{ x: north[0] - (decl < 0 ? -10 : 10), y: north[1] - 4, text: 'true N', color: '#222' }, { x: magnetic[0] + (decl < 0 ? -10 : 10), y: magnetic[1] - 4, text: 'compass N', color: RED }],
  };
};

export default {
  id: 'compass',
  name: 'Compass and declination',
  about: 'Take bearings on the map and on the ground.',
  steps: [
    rounds({
      grid: g, title: 'Take a bearing', n: 3,
      ask: 'A bearing is a direction in degrees: north 0, east 90, south 180, west 270. Aim the blue line from A to B.',
      make: () => { const [a, b] = pair(g, 2000, 5000); return { a, b, aim: 0 }; },
      view: (q) => ({ levels: levels(g), dial: { x: q.a[0], y: q.a[1] }, paths: [ray(g, q.a, q.aim, 0.45)], marks: [A(q.a), B(q.b)] }),
      sliders: (q) => [slider(q, 'aim', 'Bearing', 0, 359, 1, (v) => `${v}°`)],
      check: (q) => {
        const real = N.bearing(q.a, q.b);
        return [N.angleBetween(q.aim, real) <= 5, `B is on a bearing of ${Math.round(real) % 360}°. You set ${q.aim}°.`];
      },
      hint: () => 'Within 5° counts.',
      lesson: 'To take a bearing, put the protractor’s centre on your spot, its zero to the north, and read where the line leaves.',
    }),
    rounds({
      noLand: true, grid: (q) => q.place, title: 'Two norths', n: 4,
      ask: 'A compass points to magnetic north. The gap from true north is the declination. Map to compass: add west, subtract east. Compass to map: the reverse. So with 10° west, 90° on the map is 100° on the compass.',
      make: northQuestion,
      view: norths,
      choices: (q) => q.options.map((v) => `${v}°`),
      answer: (q, i) => [q.options[i] === q.right, `${q.toCompass ? 'Map to compass' : 'Compass to map'} with ${eastWest(q.decl)}: ${q.given}° ${(q.toCompass ? q.decl < 0 : q.decl > 0) ? '+' : '−'} ${Math.abs(q.decl)}° = ${q.right}°.`],
      hint: (q) => `${q.place.name}: ${eastWest(q.decl)}. ${q.toCompass ? `The map bearing is ${q.given}°. What do you set on the compass?` : `Your compass reads ${q.given}°. What is that on the map?`}`,
      lesson: 'Going from map to compass: add west declination, subtract east. From compass to map, do the opposite.',
    }),
    rounds({
      grid: g, title: 'Walk it', n: 3, go: 'Walk',
      ask: `You are at A. Set your compass heading and distance to reach B. Old Rag’s declination is ${eastWest(g.decl)}.`,
      make: () => { const [a, b] = pair(g, 1500, 3500); return { a, b, heading: 0, ft: 1000 }; },
      view: (q) => ({ levels: levels(g), dial: q.end ? null : { x: q.a[0], y: q.a[1] }, paths: q.end ? [{ pts: [q.a, q.end], color: BLUE, width: 2.5 }] : [], marks: [A(q.a), B(q.b), ...(q.end ? [pin(q.end, '', BLUE)] : [])] }),
      sliders: (q) => [slider(q, 'heading', 'Compass heading', 0, 359, 1, (v) => `${v}°`), slider(q, 'ft', 'Distance', 200, 4000, 100, feet)],
      check: (q) => {
        q.end = N.walk(g, q.a, N.toTrue(q.heading, g.decl), q.ft);
        const miss = N.distanceFt(g, q.end, q.b), real = N.bearing(q.a, q.b), want = Math.round(N.toCompass(real, g.decl)) % 360;
        const forgot = N.angleBetween(q.heading, real) <= 4;
        return [miss <= walkTolerance(N.distanceFt(g, q.a, q.b)), `You ended ${feet(miss)} from B. ${forgot ? 'You used the map bearing and forgot the declination. ' : ''}The heading was ${want}° for ${feet(N.distanceFt(g, q.a, q.b))}.`];
      },
      hint: (q) => `Land within ${feet(walkTolerance(N.distanceFt(g, q.a, q.b)))} of B.`,
      lesson: 'Forget 10° of declination and you drift about 175 ft for every 1,000 ft you walk.',
    }),
  ],
};
