// Making temples: place things at random, then keep changing one thing at a time
// while the puzzle gets better, until it passes every check. Deterministic for a
// given recipe and seed.
import { ORANGE, BLUE, BOTH, compile, run } from './rules.js';
import { solve, countWins } from './solver.js';
import { findWitness, soloGuessWorks, randomBeat } from './prove.js';
import { makeRandom, randomInt, pick } from './random.js';

const budgetFor = (recipe, par) => par + (recipe.slack ?? 2);

/** Which side each thing is drawn on. Partners (key and door, …) never share a map. */
function draft(rng, recipe) {
  const { w, h } = recipe;
  const flip = randomInt(rng, 2);
  const side = (n) => (n + flip) % 2;
  const items = [];
  const start = randomInt(rng, w * h);
  const used = new Set([start]);
  const freeSquare = () => {
    let at;
    do at = randomInt(rng, w * h);
    while (used.has(at));
    used.add(at);
    return at;
  };
  const add = (t, count, who, extra = () => ({})) => {
    for (let i = 0; i < count; i++) items.push({ t, at: freeSquare(), who: who(i), ...extra(i) });
  };
  add('chest', 1, () => side(0));
  add('wall', recipe.wall ?? 0, (i) => side(i));
  add('pit', recipe.pit ?? 0, (i) => side(i + 1));
  add('ice', recipe.ice ?? 0, (i) => side(i < (recipe.ice ?? 0) / 2 ? 1 : 0));
  add('stone', recipe.stone ?? 0, (i) => side(i));
  add('door', recipe.door ?? 0, (i) => side(i), (i) => ({ k: i }));
  add('key', recipe.door ?? 0, (i) => side(i + 1), (i) => ({ k: i }));
  add('gate', recipe.gate ?? 0, () => side(1));
  add('lever', recipe.gate ? 1 : 0, () => side(0));
  for (let i = 0; i < (recipe.ghost ?? 0); i++) {
    let path;
    do path = randomBeat(rng, w, h, recipe.beat ?? 3);
    while (path.includes(start));
    items.push({ t: 'ghost', at: path[0], path, who: side(i + 1) });
  }
  add('mark', recipe.mark ?? 0, () => BOTH, (i) => ({ k: i }));
  return { w, h, start, budget: 0, turn: 0, labels: true, items };
}

function mutate(rng, puzzle) {
  const items = puzzle.items.slice();
  let { start } = puzzle;
  const used = new Set([start, ...items.filter((i) => i.t !== 'ghost').map((i) => i.at)]);
  const free = [];
  for (let at = 0; at < puzzle.w * puzzle.h; at++) if (!used.has(at)) free.push(at);
  const roll = randomInt(rng, 10);
  const n = randomInt(rng, items.length);
  const item = items[n];
  if (roll === 0) start = pick(rng, free);
  else if (item.t === 'ghost') {
    const path = randomBeat(rng, puzzle.w, puzzle.h, item.path.length);
    items[n] = { ...item, at: path[0], path };
  } else if (roll === 1) {
    // swap two things: changes what stands where without changing the counts
    const m = randomInt(rng, items.length);
    if (m !== n && items[m].t !== 'ghost') {
      items[n] = { ...item, at: items[m].at };
      items[m] = { ...items[m], at: item.at };
    }
  } else items[n] = { ...item, at: pick(rng, free) };
  return { ...puzzle, start, items };
}

const without = (puzzle, types, instead) => ({
  ...puzzle,
  items: puzzle.items.flatMap((i) => (types.includes(i.t) ? (instead ? [{ ...i, t: instead }] : []) : [i])),
});
const beatable = (puzzle, max) => !!solve(compile(puzzle), max);

/** Each special thing in the recipe has to matter, or it is only decoration. */
const needs = {
  key: (p, plan) => !beatable(without(p, ['key']), p.budget),
  lever: (p) => !beatable(without(p, ['lever']), p.budget),
  ice: (p, plan) => run(compile(p), plan).steps.filter((s) => s.path.length > 1).length >= 2 && !run(compile(without(p, ['ice'])), plan).out.startsWith('win'),
  stone: (p, plan) => run(compile(p), plan).steps.some((s) => s.pushed) && !beatable(without(p, ['stone'], 'wall'), p.budget),
  ghost: (p, plan) => run(compile(without(p, ['ghost'])), plan).out === 'win' && (solve(compile(without(p, ['ghost'])), p.budget)?.length ?? 99) < plan.length,
  wait: (p, plan) => plan.includes(4),
};

/**
 * How good a draft is, and whether it passes. `strict` also demands the proof
 * that neither player can do it alone.
 */
function judge(rng, recipe, puzzle, tries) {
  const world = compile(puzzle);
  if (world.ghosts.some((loop) => loop[0] === puzzle.start)) return { score: 0 };
  const [low, high] = recipe.par;
  const plan = solve(world, high + 3);
  if (!plan) return { score: 1 };
  const par = plan.length;
  let score = 10 + 2 * Math.min(par, low);
  if (par < low || par > high) return { score };
  puzzle.budget = budgetFor(recipe, par);
  score += 20;
  let missing = 0;
  for (const need of recipe.must ?? []) {
    if (needs[need](puzzle, plan)) score += 10;
    else missing++;
  }
  if (missing) return { score };
  for (const who of [ORANGE, BLUE]) {
    if (soloGuessWorks(puzzle, who)) missing++;
    else score += 10;
  }
  if (missing) return { score };
  const witnesses = [];
  for (const who of [ORANGE, BLUE]) {
    const other = findWitness(puzzle, who, rng, tries);
    if (!other) return { score };
    score += 20;
    witnesses.push(other);
  }
  return { score, pass: true, par, witnesses };
}

/** Take away things that change nothing, keeping a couple as honest clutter. */
function tidy(rng, recipe, puzzle, verdict, tries, keep = 2) {
  let spare = keep;
  for (let i = puzzle.items.length - 1; i >= 0; i--) {
    const item = puzzle.items[i];
    if (!['wall', 'pit', 'ice', 'stone'].includes(item.t)) continue;
    const smaller = { ...puzzle, items: puzzle.items.filter((_, j) => j !== i) };
    if (countWins(compile(puzzle), puzzle.budget) !== countWins(compile(smaller), smaller.budget)) continue;
    if (spare > 0) {
      spare--;
      continue;
    }
    if (smaller.items.filter((x) => x.who === item.who).length < 2) continue;
    const next = judge(rng, recipe, smaller, tries);
    if (next.pass) {
      puzzle = smaller;
      verdict = next;
    }
  }
  return { puzzle, verdict };
}

/**
 * Returns { puzzle, par, witnesses } or null. `restarts` × `steps` bounds the
 * work; the same arguments always give the same answer.
 */
export function generate(recipe, seed, { restarts = 60, steps = 500, tries = 150 } = {}) {
  const rng = makeRandom(seed);
  for (let r = 0; r < restarts; r++) {
    let puzzle = draft(rng, recipe);
    let verdict = judge(rng, recipe, puzzle, tries);
    let stale = 0;
    for (let s = 0; s < steps && !verdict.pass && stale < 120; s++) {
      const next = mutate(rng, puzzle);
      const v = judge(rng, recipe, next, tries);
      if (v.score >= verdict.score) {
        stale = v.score > verdict.score ? 0 : stale + 1;
        puzzle = next;
        verdict = v;
      } else stale++;
    }
    if (!verdict.pass) continue;
    ({ puzzle, verdict } = tidy(rng, recipe, puzzle, verdict, tries));
    if (recipe.turn) puzzle = { ...puzzle, turn: 1 + randomInt(rng, 3) };
    if (recipe.labels === false) puzzle = { ...puzzle, labels: false };
    return { puzzle, par: verdict.par, witnesses: verdict.witnesses };
  }
  return null;
}
