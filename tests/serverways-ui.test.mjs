// What the Serverways screen adds on top of the simulator: the top-to-bottom picture,
// the pointer to the part that broke, and what is saved. None of it changes a result.
import test from 'node:test';
import assert from 'node:assert/strict';
import { layoutFor, toView, toWorld, frame, freeSpot, overlaps } from '../apps/serverways/layout.js';
import { newTele, sampleTelemetry, noteFailure, SAMPLE_MS } from '../apps/serverways/telemetry.js';
import { blame } from '../apps/serverways/blame.js';
import { createProgress } from '../apps/serverways/progress.js';
import { INCIDENT_SCENARIOS } from '../apps/serverways/scenarios.js';
import { ENTRY_POS, graphFromPreset } from '../apps/serverways/model.js';
import { Sim } from '../apps/serverways/sim.js';
import { incidentCases, run } from './serverways-kit.mjs';

const phone = layoutFor(390, 545);
const desk = layoutFor(1000, 700);

test('a tall stage reads top to bottom, a wide one left to right', () => {
  assert.equal(phone.portrait, true);
  assert.equal(desk.portrait, false);
  const a = toView(phone, { x: 300, y: 410 }), b = toView(phone, { x: 600, y: 410 });
  assert.equal(a.x, b.x);
  assert.ok(b.y > a.y, 'the next tier is below');
  for (const layout of [phone, desk]) {
    const back = toWorld(layout, toView(layout, { x: 123, y: 456 }));
    assert.ok(Math.abs(back.x - 123) < 1e-9 && Math.abs(back.y - 456) < 1e-9);
  }
});

test('no shipped design has cards on top of each other, either way up', () => {
  for (const sc of INCIDENT_SCENARIOS) {
    const nodes = [...graphFromPreset(sc.incident.preset).nodes.values()];
    for (const layout of [phone, desk]) {
      const at = nodes.map((n) => toView(layout, n));
      at.forEach((p, i) => at.slice(i + 1).forEach((q) => assert.ok(!overlaps(layout, p, q), `${sc.id} portrait=${layout.portrait}`)));
    }
  }
});

test('on a phone each shipped design fits the screen at a readable size', () => {
  for (const sc of INCIDENT_SCENARIOS) {
    const nodes = [...graphFromPreset(sc.incident.preset).nodes.values()];
    const f = frame(phone, 390, 545, nodes);
    assert.ok(f.z >= 0.7, `${sc.id}: zoom ${f.z}`);
    for (const n of nodes) {
      const x = (toView(phone, n).x - f.x) * f.z;
      assert.ok(x - (phone.w / 2) * f.z >= 0 && x + (phone.w / 2) * f.z <= 390, `${sc.id}: a card is off the side`);
    }
  }
});

test('a part placed on another slides to a free spot', () => {
  for (const layout of [phone, desk]) {
    const taken = [{ x: 600, y: 410 }];
    for (const want of [{ x: 600, y: 410 }, { x: 630, y: 420 }, { ...ENTRY_POS }]) {
      const got = freeSpot(layout, want, taken);
      assert.ok(!overlaps(layout, toView(layout, got), toView(layout, taken[0])));
      const at = toView(layout, got), clients = toView(layout, ENTRY_POS);
      assert.ok(Math.abs(at.x - clients.x) >= layout.w / 2 + 26 || Math.abs(at.y - clients.y) >= layout.h / 2 + 26, 'clear of the clients');
    }
    assert.deepEqual(freeSpot(layout, { x: 900, y: 200 }, taken), { x: 900, y: 200 });
  }
});

/** A run read the way the screen reads it. */
function watched(graph, sc, seed) {
  const tele = newTele();
  const sim = new Sim(graph, sc, seed);
  sim.on('record', (o) => !o.ok && noteFailure(tele, o.at, o.w));
  let bucket = 0;
  while (sim.t < sc.durationSec * 1000) {
    sim.step(1);
    const now = Math.floor(sim.t / SAMPLE_MS);
    if (now > bucket) { bucket = now; sampleTelemetry(tele, sim); }
  }
  return { sim, tele };
}

/** The part each shipped design should point at: its kind, then what to chart. */
const CULPRITS = {
  'easy-launch-reads': ['db', 'cpu'],
  'int-uneven-workers': ['service', 'cpu'],
  'int-prices-lingered': ['cache', 'cpu'],
  'adv-search-scans': ['db', 'diskU'],
  'int-dead-backend': ['service', 'cpu'],
  'int-ghost-products': ['db', 'cpu'],
  'adv-rollout-cache-storm': ['cache', 'conns'],
  'adv-global-rule-cpu': ['service', 'cpu'],
};

for (const sc of INCIDENT_SCENARIOS) {
  test(`${sc.id}: the shipped design points at the ${CULPRITS[sc.id][0]}`, () => {
    for (const seed of [7, 8]) {
      const graph = incidentCases(sc.id).lose['as shipped']();
      const { sim, tele } = watched(graph, sc, seed);
      const found = blame(sim, tele, graph);
      assert.deepEqual([graph.nodes.get(found.id).kind, found.metric], CULPRITS[sc.id], `seed ${seed}: ${found.saw}`);
    }
  });
}

test('watching a run does not change its result', () => {
  const sc = INCIDENT_SCENARIOS[0];
  const make = incidentCases(sc.id).lose['as shipped'];
  const plain = run(make(), sc, { seed: 3 }).result();
  assert.deepEqual(watched(make(), sc, 3).sim.result(), plain);
});

test('stars are only ever added, and the last run is the newest', async () => {
  const progress = createProgress(null);
  assert.equal(progress.stars('launch'), 0);
  assert.equal(progress.lastRun('launch'), null);
  await progress.record('launch', { win: true, p95: 90 }, 3);
  await progress.record('launch', { win: false, p95: 900 }, 0);
  await progress.record('launch', { win: true, p95: 120 }, 2);
  assert.equal(progress.stars('launch'), 3);
  assert.deepEqual(progress.lastRun('launch'), { win: true, p95: 120 });
});
