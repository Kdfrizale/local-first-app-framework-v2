// "Guess the fold": see the creases, say what shape comes out, then watch.
// The right answer is not written down anywhere. It is worked out from each
// pattern with the exact flat-folding geometry.

import { buildMesh } from './mesh.js';
import { flatVerdict, footprint, corners } from './analyze.js';
import { normalize, outlineOf } from './pattern.js';

const line = (a, b, t = 'V') => ({ a, b, t, deg: 180 });
const HALF = Math.SQRT1_2;

/** Easiest first: one crease, then two, then more. */
export const ROUNDS = [
  { id: 'half', creases: [line([0, 0.5], [1, 0.5])], why: 'Folding on the middle line halves one side and leaves the other alone.' },
  { id: 'diagonal', creases: [line([0, 0], [1, 1])], why: 'A fold along the diagonal lays one corner on the opposite one: a triangle.' },
  { id: 'side', creases: [line([0.25, 0], [0.25, 1])], why: 'Only the strip past the crease moves, so a quarter of the width is hidden.' },
  { id: 'corner', creases: [line([0, 0.5], [0.5, 0])], why: 'The corner mirrors over the crease and lands on the centre.' },
  { id: 'cupboard', creases: [line([0.25, 0], [0.25, 1]), line([0.75, 0], [0.75, 1])], why: 'Both sides come in to the middle, so the width halves.' },
  { id: 'kite', creases: [line([0, 0], [1, Math.SQRT2 - 1]), line([0, 0], [Math.SQRT2 - 1, 1])], why: 'Each crease lays an edge along the diagonal.' },
  { id: 'deep', creases: [line([0, 0.8], [0.8, 0])], why: 'The corner travels past the centre: the crease is the halfway line of its journey.' },
  { id: 'quarters', creases: [line([0, 0.5], [0.5, 0.5]), line([0.5, 0.5], [1, 0.5]), line([0.5, 0], [0.5, 0.5]), line([0.5, 0.5], [0.5, 1], 'M')], why: 'Half, then half again: a quarter of the area, four layers.' },
  { id: 'blintz', creases: [line([0.5, 0], [1, 0.5]), line([1, 0.5], [0.5, 1]), line([0.5, 1], [0, 0.5]), line([0, 0.5], [0.5, 0])], why: 'All four corners meet at the centre, leaving a square turned 45°.' },
  { id: 'waterbomb', creases: [line([0, 0.5], [0.5, 0.5]), line([0.5, 0.5], [1, 0.5]), line([0, 0], [0.5, 0.5], 'M'), line([0.5, 0.5], [1, 1], 'M'), line([1, 0], [0.5, 0.5], 'M'), line([0.5, 0.5], [0, 1], 'M')], why: 'The sides tuck in between the top and bottom, leaving a triangle half as tall.' },
];

const made = new Map();

/** The shape a round folds into: triangles (in sheet units) and its measures. */
export function shapeOf(round) {
  if (!made.has(round.id)) {
    const outline = outlineOf('square');
    const creases = normalize(round.creases, outline);
    const mesh = buildMesh(creases, outline, { spacing: 1 });
    const verdict = flatVerdict(creases, outline, mesh);
    const f = footprint(mesh, verdict.fold);
    made.set(round.id, { creases, flat: verdict.flat, shapes: f.shapes, area: f.area, rect: f.rect, corners: corners(f.hull) });
  }
  return made.get(round.id);
}

/** Two shapes a person could not tell apart count as the same answer. */
export const sameShape = (a, b) => Math.abs(a.area - b.area) < 0.02 && Math.abs(a.rect.long - b.rect.long) < 0.03
  && Math.abs(a.rect.short - b.rect.short) < 0.03 && a.corners === b.corners;

/**
 * Three answers for a round, one of them right. The wrong ones are other
 * rounds' shapes, nearest in size first, so a good run gets harder to call.
 */
export function choices(index, random = Math.random) {
  const right = ROUNDS[index % ROUNDS.length];
  const answer = shapeOf(right);
  const wrong = [];
  const near = ROUNDS.filter((r) => r !== right).sort((x, y) => Math.abs(shapeOf(x).area - answer.area) - Math.abs(shapeOf(y).area - answer.area));
  for (const r of near) {
    const s = shapeOf(r);
    if (wrong.length < 2 && !sameShape(s, answer) && !wrong.some((w) => sameShape(shapeOf(w), s))) wrong.push(r);
  }
  const list = [right, ...wrong];
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return { right, list };
}
