import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../apps/ridgeline/terrain.js';
import { PLACES } from '../apps/ridgeline/places.js';

const N = 101;
const grid = (f) => T.makeGrid(N, (N - 1) * 10, Float64Array.from({ length: N * N }, (_, k) => f(k % N, Math.floor(k / N))));
const cone = grid((x, y) => 1000 - 10 * Math.hypot(x - 50, y - 50));
const place = (id) => T.decodePlace(PLACES.find((p) => p.id === id));

test('a cone contours to circles of the right radius', () => {
  for (const level of [900, 800, 600]) {
    const lines = T.contours(cone, level);
    assert.equal(lines.length, 1);
    assert.ok(lines[0].closed);
    const radius = (1000 - level) / 10;
    for (const [x, y] of lines[0].points) assert.ok(Math.abs(Math.hypot(x - 50, y - 50) - radius) < 0.1);
    assert.equal(T.isDepression(cone, lines[0], level), false);
  }
});

test('a bowl is marked as a hollow and its floor found', () => {
  const bowl = grid((x, y) => 500 + 10 * Math.hypot(x - 40, y - 60));
  assert.ok(T.isDepression(bowl, T.contours(bowl, 600)[0], 600));
  const hollow = T.highestHollow(bowl, 100);
  assert.deepEqual([hollow.x, hollow.y], [40, 60]);
});

test('every point of every line is at the line height', () => {
  const g = place('oldrag');
  for (const level of T.levelsFor(g, 200)) {
    for (const line of T.contours(g, level)) {
      for (const [x, y] of line.points) assert.ok(Math.abs(T.heightAt(g, x, y) - level) < 0.01);
    }
  }
});

test('slope, profile and flood on a plane', () => {
  const plane = grid((x) => 100 + 5 * x); // 5 ft per 10 ft cell
  assert.ok(Math.abs(T.slopeAt(plane, 50, 50) - 0.5) < 1e-9);
  assert.ok(Math.abs(T.slopeAt(plane, 0, 0) - 0.5) < 1e-9);
  const walk = T.profile(plane, [0, 0], [100, 0]);
  assert.equal(walk.at(-1).ft, 1000);
  assert.equal(walk.at(-1).z, 600);
  assert.equal(T.floodedShare(plane, 350), 50 / 101);
});

test('real mountains match their published summit heights', () => {
  for (const p of PLACES) assert.ok(Math.abs(place(p.id).max - p.summitFt) <= 10, `${p.id} ${place(p.id).max}`);
});

test('Capulin has a crater near its top', () => {
  const g = place('capulin'), hollow = T.highestHollow(g, 80);
  assert.ok(hollow.rim > g.max - 500);
  const summit = g.z.indexOf(g.max);
  assert.ok(Math.hypot(hollow.x - (summit % g.n), hollow.y - Math.floor(summit / g.n)) * g.cellFt < 1500);
});

test('which-is-higher pairs are fair', () => {
  const g = place('oldrag');
  let seed = 1;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 200; i++) {
    const [a, b] = T.pickPair(g, random);
    const gap = Math.abs(T.heightAt(g, ...a) - T.heightAt(g, ...b));
    assert.ok(gap >= 150 && gap <= 600);
  }
});
