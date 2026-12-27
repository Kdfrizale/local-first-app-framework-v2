// Classic patterns to open on the bench, built from their geometry. The proof
// page (proofs.js) folds each of these and checks the result.

const line = (x1, y1, x2, y2, t, deg = 180, turn = 1) => ({ a: [x1, y1], b: [x2, y2], t, deg, ...(turn > 1 ? { turn } : {}) });
const M = 'M', V = 'V';
const TAN = Math.tan(Math.PI / 8); // tan 22.5°

/** Miura-ori: straight rows, zigzag columns. Folds in both directions at once. */
export function miura(columns = 4, rows = 4, skew = 0.08) {
  const out = [];
  const at = (i, j) => [i === 0 ? 0 : i === columns ? 1 : i / columns + (j % 2 ? skew : -skew) / 2, j / rows];
  const column = (i) => (i % 2 ? V : M);
  for (let i = 1; i < columns; i++) {
    for (let j = 0; j < rows; j++) out.push({ a: at(i, j), b: at(i, j + 1), t: column(i), deg: 180 });
  }
  for (let j = 1; j < rows; j++) {
    for (let i = 0; i < columns; i++) out.push({ a: at(i, j), b: at(i + 1, j), t: j % 2 ? column(i) : column(i + 1), deg: 180 });
  }
  return out;
}

/** A square rotates in the middle as four pleats close up. */
export function squareTwist() {
  return [
    line(0.5, 0.3, 0.7, 0.5, V), line(0.7, 0.5, 0.5, 0.7, V), line(0.5, 0.7, 0.3, 0.5, V), line(0.3, 0.5, 0.5, 0.3, V),
    line(0.5, 0.3, 0.5, 0, V), line(0.5, 0.3, 1, 0.3, M),
    line(0.7, 0.5, 1, 0.5, V), line(0.7, 0.5, 0.7, 1, M),
    line(0.5, 0.7, 0.5, 1, V), line(0.5, 0.7, 0, 0.7, M),
    line(0.3, 0.5, 0, 0.5, V), line(0.3, 0.5, 0.3, 0, M),
  ];
}

/** Yoshimura diamonds: the sheet curls into a vault. */
function yoshimura() {
  const out = [];
  const rows = 4, cols = 3, h = 1 / rows, w = 1 / cols;
  for (let j = 1; j < rows; j++) out.push(line(0, j * h, 1, j * h, V, 60));
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const x = i * w, up = j % 2;
      const top = j * h, bottom = (j + 1) * h;
      const tip = [x + w / 2, up ? top : bottom];
      out.push({ a: [x, up ? bottom : top], b: tip, t: M, deg: 60 }, { a: tip, b: [x + w, up ? bottom : top], t: M, deg: 60 });
    }
  }
  return out;
}

export const bookFold = () => [line(0, 0.5, 1, 0.5, V)];
export const cornerFold = () => [line(0, 0, 1, 1, V)];
export const zFold = () => [line(1 / 3, 0, 1 / 3, 1, V), line(2 / 3, 0, 2 / 3, 1, M)];
// The middle panel is a little wider, as in a real letter, so the flap clears the first fold.
export const letterFold = () => [line(0.32, 0, 0.32, 1, V), line(0.68, 0, 0.68, 1, V, 180, 2)];
export const pleats = () => [1, 2, 3, 4, 5].map((i) => line(i / 6, 0, i / 6, 1, i % 2 ? V : M));
export const quarters = () => [line(0, 0.5, 1, 0.5, V), line(0.5, 0, 0.5, 0.5, V, 180, 2), line(0.5, 0.5, 0.5, 1, M, 180, 2)];
export const blintz = () => [line(0.5, 0, 1, 0.5, V), line(1, 0.5, 0.5, 1, V), line(0.5, 1, 0, 0.5, V), line(0, 0.5, 0.5, 0, V)];
export const kite = () => [line(0, 0, 1, TAN, V), line(0, 0, TAN, 1, V)];
export const waterbomb = () => [line(0, 0, 1, 1, M), line(1, 0, 0, 1, M), line(0, 0.5, 1, 0.5, V)];
export const preliminary = () => [line(0.5, 0, 0.5, 1, V), line(0, 0.5, 1, 0.5, V), line(0, 0, 1, 1, M)];

/** Two rabbit ears, one each side of the diagonal. */
export function fishBase() {
  const r = (2 - Math.SQRT2) / 2; // incircle radius of half the square
  const out = [line(0, 0, 1, 1, M)];
  for (const [p, corner, foot] of [[[1 - r, r], [1, 0], [1, r]], [[r, 1 - r], [0, 1], [r, 1]]]) {
    out.push(line(0, 0, ...p, V), line(1, 1, ...p, V), line(...corner, ...p, V), line(...p, ...foot, M));
  }
  return out;
}

/** The single vertex with sectors 60, 100, 120 and 80 degrees. */
export function oneVertex(types) {
  return [0, 60, 160, 280].map((deg, i) => {
    const a = (deg * Math.PI) / 180;
    return line(0.5, 0.5, 0.5 + Math.cos(a), 0.5 - Math.sin(a), types[i]);
  });
}

/** An open box: walls a fifth of the sheet high, spare paper tucked at the corners. */
export function tray() {
  const out = [];
  for (const k of [0.2, 0.8]) {
    for (const [from, to, deg] of [[0, 0.2, 45], [0.2, 0.8, 90], [0.8, 1, 45]]) out.push(line(k, from, k, to, V, deg), line(from, k, to, k, V, deg));
  }
  out.push(line(0, 0, 0.2, 0.2, M), line(1, 0, 0.8, 0.2, M), line(1, 1, 0.8, 0.8, M), line(0, 1, 0.2, 0.8, M));
  return out;
}

/**
 * The crane's bird base: first the preliminary base, then the petal folds, which
 * send some of the first creases back the other way.
 */
export function birdBase() {
  const t = TAN / 2;
  const centre = [0.5, 0.5];
  const P = [[0.5, t], [1 - t, 0.5], [0.5, 1 - t], [t, 0.5]];
  const out = [];
  // [from, to, kind at the end, angle after the preliminary base]
  const add = (a, b, type, first) => out.push({ a, b, t: type, deg: 180, path: [first, type === V ? 180 : -180] });
  const petals = [[[0, 0], P[0], P[3]], [[1, 0], P[0], P[1]], [[1, 1], P[1], P[2]], [[0, 1], P[2], P[3]]];
  petals.forEach(([corner, p, q], k) => {
    const mid = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
    const side = k % 2 === 1; // the two corners that stay down
    add(corner, p, V, 0);
    add(corner, q, V, 0);
    add(p, mid, M, 0);
    add(mid, q, M, 0);
    add(corner, mid, [V, V, M, V][k], side ? -180 : 0);
    add(mid, centre, [M, M, V, M][k], side ? -180 : 0);
  });
  [[[0.5, 0], P[0]], [[1, 0.5], P[1]], [[0.5, 1], P[2]], [[0, 0.5], P[3]]].forEach(([edge, p]) => {
    add(edge, p, V, 180);
    add(p, centre, V, 180);
  });
  return out;
}

export const LIBRARY = [
  { id: 'book', name: 'Book fold', note: 'In half.', make: bookFold },
  { id: 'corner', name: 'Corner to corner', note: 'Into a triangle.', make: cornerFold },
  { id: 'zfold', name: 'Z fold', note: 'A zigzag in thirds.', make: zFold },
  { id: 'letter', name: 'Letter fold', note: 'One flap, then the other over it: two turns.', make: letterFold },
  { id: 'pleats', name: 'Pleats', note: 'Parallel folds, one each way.', make: pleats },
  { id: 'quarters', name: 'Fold in quarters', note: 'Half, then half again: two turns.', make: quarters },
  { id: 'blintz', name: 'Blintz base', note: 'All four corners to the middle.', make: blintz },
  { id: 'kite', name: 'Kite base', note: 'Two edges to the diagonal.', make: kite },
  { id: 'waterbomb', name: 'Waterbomb base', note: 'Three creases collapse a square into a triangle.', make: waterbomb },
  { id: 'preliminary', name: 'Preliminary base', note: 'The start of the crane: a quarter-size square.', make: preliminary },
  { id: 'fish', name: 'Fish base', note: 'Two rabbit ears make a long, thin shape.', make: fishBase },
  { id: 'twist', name: 'Square twist', note: 'The middle square turns a quarter as the pleats close.', make: squareTwist },
  { id: 'miura', name: 'Miura map fold', note: 'Opens and closes with one pull. Flown on a Japanese space mission.', make: () => miura() },
  { id: 'vertex', name: 'One lopsided point', note: 'Four creases, four different angles.', make: () => oneVertex('MVMM') },
  { id: 'yoshimura', name: 'Yoshimura vault', note: 'Diamonds that curl the sheet into an arch.', make: yoshimura },
  { id: 'tray', name: 'Paper tray', note: 'Solves the tray puzzle.', make: tray },
  { id: 'bird', name: 'Bird base (crane)', note: 'Too hard for the bench: it does not fold cleanly here.', make: birdBase },
];
