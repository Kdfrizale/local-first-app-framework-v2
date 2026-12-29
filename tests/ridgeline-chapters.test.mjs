import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../apps/ridgeline/terrain.js';
import * as Z from '../apps/ridgeline/analyze.js';
import * as N from '../apps/ridgeline/nav.js';
import { G } from '../apps/ridgeline/common.js';
import { CHAPTERS } from '../apps/ridgeline/chapters.js';
import { matchShare, saddleOf, twoHills, KINDS, CLIFF } from '../apps/ridgeline/ch2.js';
import { snap, BASIN_GOAL } from '../apps/ridgeline/ch3.js';
import { LIMIT, START, TOP, quickest } from '../apps/ridgeline/ch4.js';
import { gridLines, named } from '../apps/ridgeline/ch5.js';
import { northQuestion, walkTolerance } from '../apps/ridgeline/ch6.js';
import { features, away, COLORS, land } from '../apps/ridgeline/ch7.js';
import { KNOB, clue, fitsClues, leg, seesKnob } from '../apps/ridgeline/ch8.js';

const close = (a, b, by) => assert.ok(Math.abs(a - b) <= by, `${a} vs ${b}`);

test('UTM matches a published point (CN Tower, 17N 630084 4833438)', () => {
  const at = N.utm(43.642567, -79.387139);
  assert.equal(at.zone, 17);
  close(at.e, 630084, 1);
  close(at.n, 4833439, 1);
});

test('the UTM grid turns cells into metres and back', () => {
  const grid = N.utmGrid(G.oldrag);
  const [e, n] = grid.toUtm([30, 70]);
  const [x, y] = grid.toCell([e, n]);
  close(x, 30, 1e-6);
  close(y, 70, 1e-6);
  close(Math.hypot(...grid.toUtm([0, 0]).map((v, i) => v - grid.toUtm([120, 0])[i])), 2400, 25);
  assert.equal(N.gridRef(732712, 4271655), '327 716');
  assert.ok(gridLines().paths.length >= 4);
});

test('bearings, declination and walking', () => {
  assert.equal(N.bearing([0, 0], [0, -1]), 0);
  assert.equal(N.bearing([0, 0], [1, 0]), 90);
  assert.equal(N.toCompass(90, -10), 100); // west declination: add going to the compass
  assert.equal(N.toTrue(100, -10), 90);
  assert.equal(N.toCompass(90, 12), 78);
  const g = G.oldrag, to = N.walk(g, [50, 50], 90, g.cellFt * 10);
  close(to[0], 60, 1e-9);
  close(to[1], 50, 1e-9);
  for (let i = 0; i < 200; i++) {
    const q = northQuestion();
    assert.equal(new Set(q.options).size, 3);
    assert.equal(q.right, q.toCompass ? N.toCompass(q.given, q.decl) : N.toTrue(q.given, q.decl));
  }
});

test('water runs down a V valley and collects at its foot', () => {
  const g = Z.shape(41, 400, (x, y) => Math.abs(x - 20) * 5 + (40 - y) * 2);
  const path = Z.dropPath(g, [5, 5]);
  const [x, y] = path.at(-1);
  assert.deepEqual([x, y], [20, 40]);
  const mark = Z.watershed(g, [20, 39]);
  assert.ok(mark[5 * 41 + 5]);
  assert.ok(Z.flow(g).area[39 * 41 + 20] > 1000);
});

test('every drop on Old Rag reaches the edge, never climbing the filled ground', () => {
  const g = G.oldrag, { down, filled } = Z.flow(g);
  for (let k = 0; k < down.length; k++) if (down[k] >= 0) assert.ok(filled[down[k]] < filled[k]);
  let best = 0;
  for (let y = 4; y < g.n - 4; y += 4) for (let x = 4; x < g.n - 4; x += 4) {
    best = Math.max(best, Z.watershed(g, snap(g, [x, y])).reduce((a, v) => a + v, 0) / g.z.length);
  }
  assert.ok(best >= BASIN_GOAL, `largest basin ${best}`);
});

test('landforms read correctly on made-up shapes', () => {
  const make = (f) => Z.classify(Z.shape(41, 4000, f), 20, 20, 6);
  assert.equal(make((x, y) => 900 - 30 * Math.hypot(x - 20, y - 20)), 'summit');
  assert.equal(make((x, y) => 100 + 30 * Math.hypot(x - 20, y - 20)), 'hollow');
  assert.equal(make((x, y) => 900 - 40 * Math.abs(x - 20) - 5 * y), 'ridge');
  assert.equal(make((x, y) => 100 + 40 * Math.abs(x - 20) - 3 * y + 200), 'valley');
  assert.equal(make((x, y) => 500 + 3 * ((x - 20) ** 2 - (y - 20) ** 2)), 'saddle');
  assert.equal(make((x) => 100 + 20 * x), 'slope');
  for (const kind of KINDS) assert.ok(Z.spotsOf(G.oldrag, kind).length >= 3, kind);
});

test('the sandbox steps can be finished', () => {
  assert.equal(matchShare(Z.shape(61, 4000, (x, y) => 100 + Z.hill(x, y, 30, 30, 600, x < 30 ? 14 : 7, 14))), 100);
  assert.equal(saddleOf(twoHills(6)), null);
  const low = saddleOf(twoHills(28));
  assert.ok(low[0] > 20 && low[0] < 40);
  assert.ok(Z.steepestSpot(G.halfdome).slope >= CLIFF);
});

test('the climb can be done with a handful of taps, and not in a straight line', () => {
  const g = G.oldrag, best = quickest();
  assert.ok(best.steepest <= LIMIT, `quickest is ${best.steepest}`);
  const path = Z.bestRoute(g, START, TOP, 0.3), taps = [START];
  for (let i = 0; i < path.length - 1; ) {
    let j = path.length - 1;
    while (j > i + 1 && Z.routeStats(g, [path[i], path[j]]).steepest > LIMIT - 0.03) j--;
    taps.push(path[j]);
    i = j;
  }
  const route = [...taps.slice(0, -1), TOP];
  assert.ok(route.length <= 11, `${route.length - 1} taps`);
  assert.ok(Z.routeStats(g, route).steepest <= LIMIT, `${Z.routeStats(g, route).steepest}`);
  assert.ok(Z.routeStats(g, [START, TOP]).steepest > LIMIT);
  console.log(`climb: ${route.length - 1} taps`);
});

test('each thing to find on the practice sheet is there and can be tapped alone', () => {
  for (const f of features) {
    if (f.pts) continue;
    const points = features.filter((o) => !o.pts);
    const nearest = points.reduce((a, b) => (away([f.x, f.y], b) < away([f.x, f.y], a) ? b : a));
    assert.equal(nearest.type, f.type);
  }
  for (const c of COLORS) {
    let found = false;
    for (let y = 0; y < land.n && !found; y++) for (let x = 0; x < land.n && !found; x++) found = c.ok([x, y]);
    assert.ok(found, c.ask);
  }
});

test('expedition legs stay on the map and clues fit their own spot', () => {
  const g = G.mcafee;
  close(T.heightAt(g, ...KNOB), g.summitFt, 10);
  for (let i = 0; i < 50; i++) {
    const l = leg(), q = clue();
    assert.ok(N.onMap(g, l.end));
    close(N.distanceFt(g, l.a, l.end), l.ft, 1);
    assert.ok(fitsClues(q, q.at), JSON.stringify(q));
  }
});

test('every step starts, draws its view and speaks', () => {
  for (const chapter of CHAPTERS) {
    for (const step of chapter.steps) {
      const state = step.start(), g = typeof step.grid === 'function' ? step.grid(state) : step.grid;
      assert.ok(g.n > 1 && step.title && step.ask && step.lesson, step.title);
      step.view?.(state);
      assert.equal(typeof step.say(state), 'string');
      assert.equal(step.done(state), false, step.title);
    }
  }
});

test('where-am-I spots can see the Knob, and grid questions have both lines on the map', () => {
  for (let i = 0; i < 30; i++) assert.ok(seesKnob(clue().at));
  const squares = CHAPTERS[4].steps[2];
  for (let i = 0; i < 40; i++) {
    const state = squares.start();
    assert.ok(named(N.utmGrid(G.oldrag).toUtm(state.q.at)));
  }
  assert.equal(walkTolerance(1000), 200);
  assert.equal(walkTolerance(3500), 350);
});
