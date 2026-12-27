// Each practice challenge can take all three stars with settings the screen offers.
// Slow, so it is not part of `npm test`: node tests/serverways-stars.mjs [level]
import assert from 'node:assert/strict';
import { costPerHour } from '../apps/serverways/model.js';
import { PRACTICE_SCENARIOS } from '../apps/serverways/scenarios.js';
import { graph, run } from './serverways-kit.mjs';

/** A balancer in front of caches, services and queues; every service reaches every database. */
function fleet({ lb = 1, caches = 0, cs = 1, cacheGb, services = 1, ss = 3, queues = 0, qs = 1, dbs = 1, ds = 3, index = 3 }) {
  const nodes = [{ k: 'lb', size: lb }];
  const add = (count, node) => Array.from({ length: count }, () => nodes.push(structuredClone(node)) - 1);
  const memory = cacheGb && { cacheMb: cacheGb * 1024, memMb: cacheGb * 2048 };
  const c = add(caches, { k: 'cache', size: cs, cfg: { invalidateOnWrite: true, ...memory } });
  const s = add(services, { k: 'service', size: ss });
  const q = add(queues, { k: 'queue', size: qs });
  const d = add(dbs, { k: 'db', size: ds, cfg: { indexCount: index } });
  const edges = [[-1, 0], ...[...c, ...s, ...q].map((i) => [0, i])];
  for (const i of [...c, ...q]) for (const j of s) edges.push([i, j]);
  for (const i of s) for (const j of d) edges.push([i, j]);
  return graph(nodes, edges);
}

const DESIGNS = {
  launch: { services: 2 },
  viral: { services: 3, queues: 1, qs: 3, ds: 2 },
  stampede: { caches: 1, cacheGb: 12, ss: 1, dbs: 2 },
  writes: { services: 4, ss: 1, dbs: 4, ds: 2, index: 2 },
  blackfriday: { lb: 3, caches: 1, cs: 2, services: 4, queues: 2, qs: 2, dbs: 2 },
};

let missed = 0;
for (const sc of PRACTICE_SCENARIOS.filter((s) => !process.argv[2] || s.id === process.argv[2])) {
  for (const seed of [1, 2, 7]) {
    const g = fleet(DESIGNS[sc.id]);
    const r = run(g, sc, { seed }).result();
    const cost = costPerHour(g);
    const ok = r.win && r.failRate <= sc.margin && cost <= sc.par;
    missed += ok ? 0 : 1;
    console.log(`${ok ? '✓' : '✗'} ${sc.id} seed ${seed}: ${(r.failRate * 100).toFixed(2)}% failed (margin ${sc.margin * 100}%), p95 ${Math.round(r.p95)} ms, $${cost.toFixed(2)} of $${sc.par.toFixed(2)}`);
  }
}
assert.equal(missed, 0, `${missed} runs fell short of three stars`);
