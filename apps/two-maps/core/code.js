// Temple codes. Three kinds, all of which work with no server:
//   3-2        a chapter temple
//   R32-K7QM   a fresh temple, made from the same recipe and seed on both phones
//   X…         a temple someone drew, written out in full
import { TYPES, BOTH, neighbour } from './rules.js';
import { CHAPTERS } from './recipes.js';
import { generate } from './generate.js';
import { satchelSizes } from './coach.js';

const ABC = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'; // no I, L, O or U to misread
const clean = (text) => text.toUpperCase().replace(/O/g, '0').replace(/[IL]/g, '1').replace(/[^0-9A-Z]/g, '');

const toText = (n, length) => Array.from({ length }, (_, i) => ABC[(n >>> (5 * (length - 1 - i))) & 31]).join('');
const fromText = (text) => [...text].reduce((n, c) => n * 32 + ABC.indexOf(c), 0);

export const freshCode = (chapter, level, seed) => `R${chapter + 1}${level + 1}-${toText(seed, 4)}`;

export function makeFresh(chapter, level, seed) {
  const made = generate(CHAPTERS[chapter].recipes[level], seed, { restarts: 4 });
  return made && { ...made, code: freshCode(chapter, level, seed) };
}

/** Try seeds from `random` until a few temples work, and keep the longest. */
export function surprise(chapter, level, random = Math.random, want = 6) {
  let best = null;
  for (let tries = 0, found = 0; tries < 60 && found < want; tries++) {
    const made = makeFresh(chapter, level, Math.floor(random() * 32 ** 4));
    if (!made) continue;
    found++;
    if (!best || made.par > best.par) best = made;
  }
  return best;
}

const checksum = (bits) => {
  let a = 1;
  for (let i = 0; i < bits.length; i++) a = (a * 31 + Number(bits[i]) + 7) % 32749;
  return a % 1024;
};

export function encode(puzzle) {
  let bits = '';
  const put = (value, width) => (bits += value.toString(2).padStart(width, '0'));
  put(1, 4);
  put(puzzle.w - 3, 3);
  put(puzzle.h - 3, 3);
  put(puzzle.budget, 6);
  put(puzzle.turn, 2);
  put(puzzle.labels ? 1 : 0, 1);
  put(puzzle.start, 6);
  put(puzzle.items.length, 6);
  for (const item of puzzle.items) {
    put(TYPES.indexOf(item.t), 4);
    put(item.who, 2);
    put(item.at, 6);
    if (item.t === 'key' || item.t === 'door') put(item.k ?? 0, 1);
    if (item.t === 'mark') put(item.k ?? 0, 2);
    if (item.t === 'ghost') {
      put(item.path.length, 3);
      for (const at of item.path) put(at, 6);
    }
  }
  put(checksum(bits), 10);
  while (bits.length % 5) bits += '0';
  const text = bits.match(/.{5}/g).map((five) => ABC[parseInt(five, 2)]).join('');
  return `X${text}`.match(/.{1,5}/g).join('-');
}

/** The puzzle in a code made by `encode`, or null if it is not one. */
export function decode(code) {
  const text = clean(code);
  if (text[0] !== 'X') return null;
  let bits = '';
  for (const c of text.slice(1)) {
    const v = ABC.indexOf(c);
    if (v < 0) return null;
    bits += v.toString(2).padStart(5, '0');
  }
  let at = 0;
  let short = false;
  const take = (width) => {
    if (at + width > bits.length) short = true;
    const v = parseInt(bits.slice(at, at + width) || '0', 2);
    at += width;
    return v;
  };
  if (take(4) !== 1) return null;
  const w = take(3) + 3;
  const h = take(3) + 3;
  const puzzle = { w, h, budget: take(6), turn: take(2), labels: take(1) === 1, start: take(6), items: [] };
  const count = take(6);
  for (let i = 0; i < count && !short; i++) {
    const item = { t: TYPES[take(4)], who: take(2), at: take(6) };
    if (!item.t || item.who > BOTH) return null;
    if (item.t === 'key' || item.t === 'door') item.k = take(1);
    if (item.t === 'mark') item.k = take(2);
    if (item.t === 'ghost') item.path = Array.from({ length: take(3) }, () => take(6));
    puzzle.items.push(item);
  }
  const body = bits.slice(0, at);
  if (short || take(10) !== checksum(body) || short) return null;
  return valid(puzzle) ? puzzle : null;
}

/** One thing to a square, everything on the board, ghost beats straight. */
export function valid(puzzle) {
  const { w, h, start, items, budget } = puzzle;
  if (w < 3 || w > 7 || h < 3 || h > 7 || start >= w * h || budget < 1 || budget > 40) return false;
  const solid = items.filter((i) => i.t !== 'ghost').map((i) => i.at);
  if (new Set(solid).size !== solid.length || solid.includes(start)) return false;
  if (items.filter((i) => i.t === 'chest').length !== 1) return false;
  if (items.filter((i) => i.t === 'stone').length > 3 || items.filter((i) => i.t === 'ghost').length > 2) return false;
  return items.every((i) => {
    if (i.at >= w * h) return false;
    if (i.t !== 'ghost') return true;
    const p = i.path;
    if (p.length < 2 || p.length > 5 || p[0] !== i.at || p.includes(start)) return false;
    const dir = [1, 2].find((d) => neighbour(w, h, p[0], d) === p[1]);
    return !!dir && p.every((cell, n) => cell < w * h && (!n || neighbour(w, h, p[n - 1], dir) === cell));
  });
}

/**
 * Read anything typed into the code box. Returns { code, puzzle, par?, title }
 * or null.
 */
export function openCode(typed, levels) {
  const game = readCode(typed, levels);
  // From the second chapter there is only room for a few marks: choose what to ask.
  // The first two temples of a chapter allow one spare mark; later ones do not.
  const tight = /^R?([2-8])-?([1-4])/.exec(game?.code ?? '');
  return game && (tight ? { ...game, satchel: satchelSizes(game.puzzle, tight[2] <= 2 ? 1 : 0) } : game);
}

function readCode(typed, levels) {
  const text = typed.trim().toUpperCase();
  const chapter = /^([1-8])\s*[-. ·]?\s*([1-4])$/.exec(text);
  if (chapter) {
    const level = levels.find((l) => l.id === `${chapter[1]}-${chapter[2]}`);
    return level && { code: level.id, puzzle: level.puzzle, par: level.par, title: `${CHAPTERS[chapter[1] - 1].name} ${chapter[2]}`, level };
  }
  const fresh = /^R\s*([1-8])([1-4])\s*[- ]?\s*([0-9A-Z]{4})$/.exec(text);
  if (fresh) {
    const seed = clean(fresh[3]);
    if (seed.length !== 4 || [...seed].some((c) => !ABC.includes(c))) return null;
    const made = makeFresh(fresh[1] - 1, fresh[2] - 1, fromText(seed));
    return made && { code: made.code, puzzle: made.puzzle, par: made.par, title: `Surprise · ${CHAPTERS[fresh[1] - 1].name}` };
  }
  const puzzle = decode(text);
  return puzzle && { code: encode(puzzle), puzzle, title: 'A room from a friend' };
}
