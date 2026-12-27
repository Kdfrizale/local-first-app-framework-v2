// The puzzles. Each check returns a list of conditions so the screen can show
// which ones are met: [{ label, ok, now }]. Flat puzzles are judged with exact
// geometry; the others fold the paper and measure it.

import { dist } from './geom.js';
import { footprint, corners, apply, why } from './analyze.js';
import { creaseLength, creaseCount } from './pattern.js';
import { LESSONS } from './lessons.js';
import { measure, stiffness, point } from './measure.js';

const near = (a, b, tol = 0.012) => Math.abs(a - b) <= tol;
const pct = (v) => `${(v * 100).toFixed(1)}%`;
/** One condition; `tip` says what to change while it is not met. */
const c = (label, ok, now = '', tip = '') => ({ label, ok: !!ok, now, tip: ok ? '' : tip });
const off = (v) => Math.abs(v).toFixed(2);

/** Conditions every flat puzzle shares. */
function flatBase(x) {
  const half = x.creases.filter((l) => l.t !== 'G' && l.deg !== 180).length;
  const verdict = x.verdict();
  return {
    verdict,
    list: [
      c('Every crease pressed flat (180°)', creaseCount(x.creases) > 0 && !half, half ? `${half} still at another angle` : '',
        half ? 'Set those creases to 180° with the Angle tool.' : 'Drag across the paper to draw a crease.'),
      c('Folds flat', verdict.flat, verdict.bad.length ? `${verdict.bad.length} point${verdict.bad.length > 1 ? 's' : ''} broke a rule (red dots)` : verdict.fold.closes ? '' : 'the paper would tear',
        verdict.bad.length ? `At a red dot: ${why(verdict.bad[0])}${/^(Maekawa|Big)/.test(why(verdict.bad[0])) ? ' Flip one of its creases.' : ''}` : 'These layers would tear: move or remove a crease.'),
    ],
  };
}

/** A flat puzzle judged by the folded outline. */
function shape(test) {
  return (x) => {
    const base = flatBase(x);
    if (!base.list.every((i) => i.ok)) return [...base.list, c('The folded shape', false, 'fold it flat first', 'The shape is checked once it folds flat.')];
    const f = footprint(x.mesh(), base.verdict.fold);
    return [...base.list, ...test(f, x)];
  };
}

const rectangle = (long, short, label, tol = 0.012) => (f) => {
  const square = f.hullArea > f.rect.long * f.rect.short * 0.985;
  const side = (have, want, name) => (near(have, want, tol) ? '' : `The ${name} side is ${off(have - want)} too ${have > want ? 'long' : 'short'}: ${have > want ? 'fold more of it over' : 'fold less of it over'}.`);
  const tip = !square ? 'It has slanted corners: each crease should run straight across.' : side(f.rect.long, long, 'longer') || side(f.rect.short, short, 'shorter');
  return [c(label, square && near(f.rect.long, long, tol) && near(f.rect.short, short, tol), `${f.rect.long.toFixed(3)} × ${f.rect.short.toFixed(3)}${square ? '' : ', not a rectangle'}`, tip)];
};

/** How far the paper's edge stands above the middle face. */
function walls(solver) {
  const { mesh, X } = solver;
  const centre = mesh.tris.findIndex((tri) => {
    const [a, b, p] = tri.map((i) => mesh.nodes[i]);
    const s = [[a, b], [b, p], [p, a]].map(([u, v]) => (v[0] - u[0]) * (0.503 - u[1]) - (v[1] - u[1]) * (0.502 - u[0]));
    return s.every((v) => v <= 0) || s.every((v) => v >= 0);
  });
  const face = mesh.faces[centre];
  const normal = [0, 0, 0];
  const origin = [0, 0, 0];
  let area = 0, count = 0;
  mesh.tris.forEach((tri, t) => {
    if (mesh.faces[t] !== face) return;
    const [A, B, C] = tri.map((i) => point(X, i));
    const u = B.map((v, k) => v - A[k]), v = C.map((w, k) => w - A[k]);
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    for (let k = 0; k < 3; k++) {
      normal[k] += n[k];
      origin[k] += A[k] + B[k] + C[k];
    }
    area += Math.hypot(...n) / 2;
    count += 3;
  });
  const len = Math.hypot(...normal) || 1;
  const up = normal.map((v) => v / len);
  const at = origin.map((v) => v / count);
  const rim = new Set();
  for (const e of mesh.edges) if (e.tris.length === 1) rim.add(e.a).add(e.b);
  const heights = [...rim].map((i) => point(X, i).reduce((s, v, k) => s + (v - at[k]) * up[k], 0));
  const lowest = Math.max(Math.min(...heights), -Math.max(...heights));
  return { lowest, base: area };
}

/** Creases pressed flat add no depth, which is the first thing to know about a beam. */
const FLAT_TIP = 'These creases are pressed flat, so they add no depth. Set them near 90° with Angle.';

function bridgeChecks(x, times, budget) {
  const { solver } = x.solve(1);
  const test = stiffness(solver, x.outline);
  const m = measure(solver);
  const reaches = test.span >= 0.75;
  const pressed = x.creases.some((l) => l.t !== 'G' && l.deg === 180);
  const why = (tip) => (pressed ? FLAT_TIP : tip);
  const list = [
    c('Spans at least 0.75 of the sheet', reaches, test.span.toFixed(2), why(`The ends are ${off(0.75 - test.span)} too close: creases across the gap shorten it, so turn them along the span.`)),
    c('A deck at least 0.6 wide', m.size[1] >= 0.6, m.size[1].toFixed(2), why(`The deck is ${off(0.6 - m.size[1])} too narrow. The angle sets the width: give the creases a smaller angle.`)),
    c(`At least ${times}× stiffer than the flat sheet`, reaches && test.times >= times, reaches ? `${test.times.toFixed(test.times < 10 ? 1 : 0)}×` : 'first it has to reach', why('It sags too much. Add another pleat along the span: more walls stop the sheet splaying, up to about five.')),
  ];
  if (budget) list.push(c(`No more than ${budget} sheet-widths of crease`, creaseLength(x.creases) <= budget + 0.02, creaseLength(x.creases).toFixed(1), `${off(creaseLength(x.creases) - budget)} sheet-widths over: remove a crease.`));
  return Object.assign(list, { score: reaches ? test.times : 0 });
}

const PUZZLES = [
  {
    id: 'half', group: 'Learn', title: 'Fold it in half', par: 1,
    real: 'Lay one edge of a square exactly on the opposite edge and press. The crease lands in the middle without any measuring.',
    picture: { fill: [[[0, 0.25], [1, 0.25], [1, 0.75], [0, 0.75]]] },
    goal: 'Make a rectangle half the size of the sheet.',
    hints: ['One crease is enough. Run it from the middle of one side to the middle of the other.'],
    lesson: 'The crease is a mirror line: the part that folds over lands as a mirror image of where it started.',
    check: shape(rectangle(1, 0.5, 'A 1 × ½ rectangle')),
  },
  {
    id: 'triangle', group: 'Learn', title: 'Make a triangle', par: 1,
    real: 'Put one corner on the opposite corner and press. Open it: the crease runs through the other two corners.',
    picture: { fill: [[[0, 0], [1, 0], [0, 1]]] },
    goal: 'Make a triangle half the size of the sheet.',
    hints: ['Try folding one corner onto the opposite one.', 'With Construct, “Point to point” draws that crease for you.'],
    lesson: 'Putting one point on another always creases the line halfway between them, at right angles.',
    check: shape((f) => [c('A triangle of half the area', corners(f.hull) === 3 && near(f.area, 0.5, 0.012), `${corners(f.hull)} corners, area ${f.area.toFixed(2)}`,
      corners(f.hull) !== 3 ? `That has ${corners(f.hull)} corners and a triangle has 3. Which single crease lays one corner on another?` : `The area is ${off(f.area - 0.5)} too ${f.area > 0.5 ? 'big' : 'small'}: move the crease.`)]),
  },
  {
    id: 'quarter', group: 'Learn', title: 'A quarter square', par: 4,
    picture: { fill: [[[0.25, 0.25], [0.75, 0.25], [0.75, 0.75], [0.25, 0.75]]] },
    goal: 'Make a square half as wide as the sheet.',
    hints: ['Fold in half, then in half again. That makes four creases meeting in the middle.', 'Think back to “Which ones fold?”. How did mountains and valleys compare?'],
    lesson: 'Three one way and one the other. That is Maekawa’s theorem again, now on a shape you made.',
    check: shape(rectangle(0.5, 0.5, 'A ½ × ½ square')),
  },
  {
    id: 'blintz', group: 'Learn', title: 'Turn the square', par: 4,
    picture: { fill: [[[0.5, 0], [1, 0.5], [0.5, 1], [0, 0.5]]] },
    goal: 'Make a square of half the area, turned 45° to the sheet.',
    hints: ['Where could all four corners go at once?', 'Bring each corner to the centre.'],
    lesson: 'This is the blintz fold, the start of many models: it hides a second layer to work with.',
    check: shape((f) => {
      const side = Math.SQRT1_2;
      const turned = Math.abs((((f.rect.angle * 180) / Math.PI) % 90 + 90) % 90 - 45) < 3;
      return [c('A square of area ½', near(f.rect.long, side, 0.015) && near(f.rect.short, side, 0.015) && f.hullArea > 0.49, `${f.rect.long.toFixed(3)} × ${f.rect.short.toFixed(3)}`,
        f.area > 0.52 ? 'Still too big: more corners need to come in, all the way to the centre.' : 'Not that size yet: each corner should land exactly on the centre.'),
      c('Turned 45°', turned, '', 'The new edges should run corner-ways: crease across each corner, not parallel to a side.')];
    }),
  },
  {
    id: 'thirds', group: 'Learn', title: 'Thirds without a ruler', par: 2, grid: 0,
    real: 'Crease one diagonal, then a line from another corner to the middle of a far side, as you drew them. Where they cross is one third of the way across.',
    picture: { fill: [[[0, 0.3333], [1, 0.3333], [1, 0.6667], [0, 0.6667]]] },
    goal: 'Fold the sheet into a strip exactly one third as wide. There is no grid: find the third yourself.',
    hints: ['Guide lines do not fold. Draw two slanting ones: where they cross can mark a third.', 'Join two opposite corners. Then join a third corner to the middle of the far side.', '“Perpendicular” through that crossing, against the top edge, gives a vertical crease at one third.'],
    lesson: 'The two diagonals you drew cut each other in the ratio 2:1. Folders have used tricks like this for centuries: geometry instead of measuring.',
    check: shape(rectangle(1, 1 / 3, 'A 1 × ⅓ strip', 0.004)),
  },
  {
    id: 'mend', group: 'Learn', title: 'Mend the point', par: 4,
    picture: { line: [[[0.5, 0.5], [1, 0.5]], [[0, 0], [0.5, 0.5]]], fill: [] },
    goal: 'Two creases are fixed and will not fold flat as they are. Add creases until every point can.',
    hints: ['At least two more creases must leave the middle point.', 'Think back to “Aim the last crease”: what did the two colours add up to?', 'Tap a dot to see its angles.'],
    lesson: 'Kawasaki and Maekawa are the two tests every flat origami passes at every point inside the paper.',
    preset: [{ a: [0.5, 0.5], b: [1, 0.5], t: 'V', deg: 180, lock: true }, { a: [0.5, 0.5], b: [0, 0], t: 'V', deg: 180, lock: true }],
    check: (x) => {
      const base = flatBase(x);
      const locked = x.creases.filter((l) => l.lock && l.t === 'V').reduce((s, l) => s + dist(l.a, l.b), 0);
      const middle = base.verdict.points.find((v) => dist(v.p, [0.5, 0.5]) < 1e-4);
      return [...base.list, c('The two fixed creases are still there', near(locked, 0.5 + Math.SQRT1_2, 0.002), '', 'Press undo: a fixed crease has been lost.'), c('The middle point is mended', middle?.ok, '', middle ? why(middle) : 'Add creases that meet at the middle.')];
    },
  },
  {
    id: 'accordion', group: 'Shape', title: 'Squeeze it', par: 4,
    real: 'Pleat a sheet of paper and hold one end: you have made a fan.',
    picture: { fill: [[[0, 0.4], [1, 0.4], [1, 0.6], [0, 0.6]]] },
    goal: 'Make the sheet as long as before but no wider than a fifth.',
    hints: ['Folding in half again and again is hard. Fold back and forth instead.'],
    lesson: 'Pleats shrink one direction and leave the other alone. Fans, bellows and camera accordions all do this.',
    check: shape((f) => [c('Still 1 long', near(f.rect.long, 1, 0.01), f.rect.long.toFixed(3), 'It got shorter too: keep every crease running the same way.'), c('No wider than 0.2', f.rect.short <= 0.205, f.rect.short.toFixed(3), `Still ${off(f.rect.short - 0.2)} too wide: add another pleat, or space them evenly.`)]),
  },
  {
    id: 'twist', group: 'Shape', title: 'The twist', par: 12,
    picture: { fill: [[[0.5, 0.2], [0.8, 0.5], [0.5, 0.8], [0.2, 0.5]]], line: [[[0.82, 0.18], [0.92, 0.32], [0.9, 0.16]]] },
    goal: 'Fold flat so that a patch in the middle, touching no edge, ends up turned (not mirrored) by 30° to 150°.',
    hints: ['Two folds make a turn: the angle of the turn is twice the angle between the creases.', 'Draw a tilted square in the middle. From each of its corners, run two creases at right angles to the sheet’s edges.', 'At each corner, three creases go one way and one the other.'],
    lesson: 'Reflect twice and you have rotated. The square twist turns its middle a quarter turn while everything around it only slides.',
    check: (x) => {
      const base = flatBase(x);
      let turn = 0;
      if (base.verdict.flat) {
        const mesh = x.mesh();
        const faces = new Map();
        const onEdge = new Set();
        for (const e of mesh.edges) if (e.tris.length === 1) onEdge.add(mesh.faces[e.tris[0]]);
        mesh.tris.forEach((tri, t) => {
          if (base.verdict.fold.flipped[t] || (base.verdict.fold.faceArea[mesh.faces[t]] ?? 0) < 0.02) return;
          const m = base.verdict.fold.motion[t];
          faces.set(mesh.faces[t], (Math.atan2(m[1], m[0]) * 180) / Math.PI);
        });
        const inner = [...faces].filter(([face]) => !onEdge.has(face));
        for (const [, a] of inner) {
          for (const b of faces.values()) {
            const d = Math.abs(((a - b + 540) % 360) - 180);
            if (Math.abs(d - 90) <= Math.abs(turn - 90)) turn = d;
          }
        }
      }
      return [...base.list, c('A middle patch turned 30° to 150°', turn >= 29.5 && turn <= 150.5, `${turn.toFixed(0)}°`, turn < 5 ? 'No patch in the middle turns yet. It needs creases all round it, touching no edge of the sheet.' : `It turns ${turn.toFixed(0)}°: change the angle between the creases.`)];
    },
  },
  {
    id: 'wall', group: 'Shape', title: 'Stand up a wall', par: 1, full: true,
    picture: { line: [[[0.12, 0.7], [0.7, 0.7], [0.7, 0.2]]], fill: [] },
    goal: 'So far every crease closed all the way. Make the strip past this one stand straight up.',
    hints: ['Tap the crease, then drag the angle.', '180° is pressed shut. 0° is not folded at all.'],
    lesson: 'A crease has a direction and an angle. 180° presses flat; 90° makes a wall.',
    preset: [{ a: [0.75, 0], b: [0.75, 1], t: 'V', deg: 180 }],
    check: (x) => {
      const folds = x.creases.filter((l) => l.t !== 'G');
      const deg = folds[0]?.deg ?? 0;
      return [c('The wall stands at 90°', folds.length === 1 && near(deg, 90, 4), `${deg}°`,
        folds.length !== 1 ? 'Press undo: one crease is all it needs.' : deg > 90 ? `${deg - 90}° past upright: open it a little.` : `${90 - deg}° short of upright: close it more.`)];
    },
  },
  {
    id: 'tuck', group: 'Shape', title: 'Free the corner', par: 5, fold: true,
    picture: { line: [[[0.1, 0.55], [0.5, 0.75], [0.9, 0.5]], [[0.1, 0.55], [0.1, 0.3]], [[0.5, 0.75], [0.5, 0.5]], [[0.9, 0.5], [0.9, 0.25]], [[0.1, 0.3], [0.5, 0.5], [0.9, 0.25]]], fill: [] },
    goal: 'Two walls meet at a corner and fight over the paper there. Add a crease so that both stand without stretching it.',
    hints: ['Watch the corner square while it folds. Where does the spare paper want to go?', 'A diagonal across the corner square, a mountain pressed flat, tucks the spare paper away.'],
    lesson: 'A corner has more paper than two walls can use. One diagonal turns the spare into a flap: the heart of a folded tray.',
    preset: [{ a: [0.2, 0], b: [0.2, 1], t: 'V', deg: 90, lock: true }, { a: [0, 0.2], b: [1, 0.2], t: 'V', deg: 90, lock: true }],
    check: (x) => {
      const m = measure(x.solve(1).solver);
      return [
        c('Both walls stand', m.size[2] >= 0.18, `${m.size[2].toFixed(2)} tall`, 'The walls have fallen: leave them at 90°.'),
        c('Paper not stretched', m.stretch < 0.008, pct(m.stretch), 'The corner is still being stretched. The spare paper there needs somewhere to go.'),
      ];
    },
  },
  {
    id: 'tray', group: 'Shape', title: 'A tray with no cuts', par: 16, fold: true,
    real: 'Do this with a sheet of baking paper and you have a tray that holds a cake.',
    picture: { fill: [[[0.1, 0.45], [0.5, 0.25], [0.9, 0.45], [0.5, 0.65]]], line: [[[0.1, 0.45], [0.1, 0.65], [0.5, 0.85], [0.9, 0.65], [0.9, 0.45]], [[0.5, 0.65], [0.5, 0.85]]] },
    goal: 'Stand every edge of the sheet at least 0.15 above a flat base, without stretching the paper.',
    hints: ['Walls stand at 90°. Use Angle to set a crease’s fold angle.', 'The corners have too much paper. A diagonal in each corner square, pressed flat the other way, tucks it away.', 'Run four creases at 0.2 from each edge, right across the sheet, at 90°. Then a mountain diagonal at 180° in each corner square.'],
    lesson: 'No scissors needed: the spare paper at each corner becomes a flap. Paper trays and take-away boxes work this way.',
    check: (x) => {
      const { solver } = x.solve(1);
      const w = walls(solver);
      const m = measure(solver);
      return [
        c('Every edge at least 0.15 high', w.lowest >= 0.15, Math.max(0, w.lowest).toFixed(2), `The lowest edge is ${off(0.15 - Math.max(0, w.lowest))} short: stand the walls up, or move their creases further in.`),
        c('A flat base of at least 0.2 of the sheet’s area', w.base >= 0.2, w.base.toFixed(2), 'The base is too small: move the wall creases out toward the edges.'),
        c('Paper not stretched', m.stretch < 0.01, pct(m.stretch), 'The corners are fighting: they have spare paper that needs a crease to tuck into.'),
        c('Faces stay flat', m.bend < 8, `${m.bend.toFixed(0)}° of bending`, 'Some face is bending: it needs a crease where it bends.'),
      ];
    },
  },
  {
    id: 'onepull', group: 'Engineer', title: 'One-pull map', par: 24, fold: true,
    real: 'Fold this in a sheet of printer paper, then pull two opposite corners.',
    picture: { fill: [[[0.3, 0.35], [0.7, 0.3], [0.7, 0.65], [0.3, 0.7]]], line: [[[0.02, 0.5], [0.22, 0.5]], [[0.98, 0.5], [0.78, 0.5]]] },
    goal: 'A map that folds small and opens with one pull: it must shrink in both directions at the same time.',
    hints: ['Plain halves and quarters fold one direction first. Slide the fold bar to half way and watch.', 'Keep the rows straight and make the columns zigzag, only slightly.', 'At each point: the two zigzag creases match, and the straight ones differ.'],
    lesson: 'This is the Miura fold, from the astrophysicist Koryo Miura. The slight zigzag ties every crease to every other, so one motion drives them all.',
    check: (x) => {
      const halfway = measure(x.solve(0.5).solver);
      const full = measure(x.solve(1).solver);
      return [
        c('Folded, no more than a fifth of the area and 0.65 long', full.size[0] <= 0.65 && full.size[0] * full.size[1] <= 0.2, `${full.size[0].toFixed(2)} × ${full.size[1].toFixed(2)}`, 'Still too big folded: add more folds.'),
        c('Half folded, already smaller both ways', halfway.size[0] <= 0.95 && halfway.size[1] <= 0.95, `${halfway.size[0].toFixed(2)} × ${halfway.size[1].toFixed(2)}`, 'Half way, one direction has not moved yet: tie the two together with a slight zigzag.'),
        c('Faces stay flat on the way', halfway.bend < 1.3 && halfway.stretch < 0.01, `${halfway.bend.toFixed(1)}° of bending`, 'Faces bend on the way: make the zigzag gentler and even.'),
      ];
    },
  },
  {
    id: 'lean', group: 'Engineer', title: 'Choose the angle', par: 1, fold: true, load: true,
    picture: { line: [[[0.1, 0.35], [0.5, 0.7], [0.9, 0.35]]], fill: [] },
    goal: 'One crease makes a beam. Find an angle that is stiff and still leaves a deck.',
    hints: ['Tap the crease and set an angle, then Fold and check.', 'Deeper is stiffer but narrower. The answer lies a little past upright.'],
    lesson: 'Depth buys stiffness and costs width. Engineers make this trade in every beam.',
    preset: [{ a: [0, 0.5], b: [1, 0.5], t: 'V', deg: 180 }],
    check: (x) => {
      const { solver } = x.solve(1);
      const test = stiffness(solver, x.outline);
      const wide = measure(solver).size[1];
      return Object.assign([
        c('A deck at least 0.6 wide', wide >= 0.6, wide.toFixed(2), 'Too narrow: open the angle a little (a smaller number).'),
        c('At least 5.2× stiffer than the flat sheet', test.times >= 5.2, `${test.times.toFixed(1)}×`, 'Not stiff enough: fold it further for more depth.'),
      ], { score: test.times });
    },
  },
  {
    id: 'bridge', group: 'Engineer', title: 'Paper bridge', par: 5, fold: true, load: true,
    real: 'Rest a flat sheet on two books and add coins until it falls. Pleat it along the gap and count again.',
    picture: { fill: [[[0, 0.62], [0.22, 0.62], [0.22, 0.85], [0, 0.85]], [[0.78, 0.62], [1, 0.62], [1, 0.85], [0.78, 0.85]]], line: [[[0.02, 0.58], [0.14, 0.4], [0.26, 0.58], [0.38, 0.4], [0.5, 0.58], [0.62, 0.4], [0.74, 0.58], [0.86, 0.4], [0.98, 0.58]], [[0.5, 0.1], [0.5, 0.34], [0.43, 0.27]], [[0.5, 0.34], [0.57, 0.27]]] },
    goal: 'The left and right ends rest on two blocks. Fold the sheet so it barely sags under a load in the middle.',
    hints: ['Creases that cross the gap fold like hinges. Which way should they run?', 'A fold gives the sheet depth. One deep fold splays open under the load: what would stop that?', 'Try three or more pleats, mountain and valley in turn, near 100°. Compare each try.'],
    lesson: 'Depth makes paper stiff, and several walls hold that depth better than one, which splays open. Corrugated card and steel roofing do the same.',
    medals: [30, 60, 100],
    check: (x) => bridgeChecks(x, 30),
  },
  {
    id: 'budget', group: 'Engineer', title: 'Bridge on a budget', par: 3, fold: true, load: true,
    picture: { fill: [[[0, 0.62], [0.22, 0.62], [0.22, 0.85], [0, 0.85]], [[0.78, 0.62], [1, 0.62], [1, 0.85], [0.78, 0.85]]], line: [[[0.02, 0.58], [0.34, 0.34], [0.66, 0.58], [0.98, 0.34]]] },
    goal: 'The same bridge, with crease to spare for only three lines across the sheet.',
    hints: ['Spend all three along the span.', 'Choose the angle as carefully as the places.'],
    lesson: 'Good structures put a little material in the right place.',
    medals: [20, 40, 65],
    check: (x) => bridgeChecks(x, 20, 3),
  },
];

/** The ladder, in order. Levels with a `kind` are played on their own board. */
const ORDER = ['half', 'triangle', 'call', 'flip', 'quarter', 'blintz', 'aim', 'mend', 'thirds', 'tight', 'will', 'accordion', 'twist', 'wall', 'tuck', 'tray', 'onepull', 'lean', 'bridge', 'budget'];

/**
 * What each level shows, so that a beginner meets one new thing at a time.
 * `tools` are the drawing tools; `has` the other controls (undo, mv, tabs, play,
 * load, grid); `start` the first thing to do; `add` what is new and why.
 */
const GUIDE = {
  half: { across: true, tools: ['line'], has: [], start: 'Drag your finger across the paper.', add: 'A crease is a fold line. Draw one and the paper folds there.' },
  triangle: { across: true, tools: ['line'], has: [], start: 'Drag one crease. The shading shows where the paper will land.' },
  quarter: { tools: ['line', 'flip'], has: ['undo'], start: 'Draw creases, one at a time.', add: 'Flip swaps a crease between valley (toward you) and mountain (away).' },
  blintz: { across: true, tools: ['line', 'flip'], has: ['undo'], start: 'One crease for each corner.' },
  mend: { tools: ['line', 'flip'], has: ['undo'], start: 'Draw new creases that start at the red dot.' },
  thirds: { tools: ['line', 'build', 'erase'], has: ['undo', 'mv'], start: 'No grid here. Make a third from lines you can trust.', add: 'Guide lines never fold. Construct draws exact lines for you.' },
  accordion: { tools: ['line', 'flip'], has: ['undo'], start: 'Make the sheet narrower, crease by crease.' },
  twist: { tools: ['line', 'build', 'flip', 'erase', 'why'], has: ['undo', 'mv', 'tabs'], start: 'Start with a tilted square in the middle.', add: '“Flat fold”, at the top, shows the finished shape.' },
  wall: { tools: ['angle'], has: [], start: 'Tap the blue crease.', add: 'A crease can stop part way. Walls, boxes and bridges are made like that.' },
  tuck: { tools: ['line', 'erase'], has: ['undo', 'mv', 'play'], start: 'Press ▶ and watch the corner. Then add one crease there.', add: 'The play button folds and unfolds, so you can watch.' },
  tray: { tools: ['line', 'build', 'flip', 'angle', 'erase', 'why'], has: ['undo', 'mv', 'play', 'tabs', 'grid'], start: 'Walls first: a crease near each edge.' },
  onepull: { tools: ['line', 'build', 'flip', 'angle', 'erase', 'why'], has: ['undo', 'mv', 'play', 'tabs', 'grid'], start: 'Start with pleats. Slide the bar half way and watch.' },
  lean: { tools: ['angle'], has: ['load'], start: 'Tap the crease and give it an angle.', add: '“Fold and check” rests the sheet on two blocks and loads it. A flat sheet sags.' },
  bridge: { tools: ['line', 'flip', 'angle', 'erase'], has: ['undo', 'mv', 'load', 'grid', 'play'], start: 'Draw creases running from one block to the other.' },
  budget: { tools: ['line', 'flip', 'angle', 'erase'], has: ['undo', 'mv', 'load', 'grid', 'play'], start: 'Three creases. Make each one count.' },
};

const REAL = {
  quarter: 'Fold a square in half and in half again, then open it. Count the mountains and valleys meeting in the middle.',
  blintz: 'Fold all four corners of a square to its centre. Turn it over and do it again: the square halves each time.',
};

export const CHALLENGES = ORDER.map((id) => {
  const level = [...PUZZLES, ...LESSONS].find((l) => l.id === id);
  return { ...level, ...GUIDE[id], ...(REAL[id] ? { real: REAL[id] } : {}) };
});
