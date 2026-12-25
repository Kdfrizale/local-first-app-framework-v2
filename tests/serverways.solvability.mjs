// The five practice challenges have no shipped design. This shows each can be won,
// and that the same design with one tier cut back cannot. It takes several minutes,
// so it is not part of `npm test`: node tests/serverways.solvability.mjs
import assert from 'node:assert/strict';
import { PRACTICE_SCENARIOS } from '../apps/serverways/scenarios.js';
import { graph, run } from './serverways-kit.mjs';

/** A balancer in front of caches, services and queues; every service reaches every database. */
function fleet({ caches = 0, services = 1, dbs = 1, queues = 0, index = 3, size = 3, cacheMb }) {
  const nodes = [{ k: 'lb', size: 3 }];
  const add = (count, node) => Array.from({ length: count }, () => nodes.push(structuredClone(node)) - 1);
  const c = add(caches, { k: 'cache', size, cfg: { invalidateOnWrite: true, ...(cacheMb && { cacheMb, memMb: cacheMb * 2 }) } });
  const s = add(services, { k: 'service', size });
  const q = add(queues, { k: 'queue', size });
  const d = add(dbs, { k: 'db', size, cfg: { indexCount: index } });
  const edges = [[-1, 0], ...[...c, ...s, ...q].map((i) => [0, i])];
  for (const i of c) for (const j of s) edges.push([i, j]);
  for (const i of q) for (const j of s) edges.push([i, j]);
  for (const i of s) for (const j of d) edges.push([i, j]);
  return graph(nodes, edges);
}

// Large (size 3) nodes unless a design says otherwise.
const DESIGNS = {
  launch: { pass: { services: 2, dbs: 2 }, fail: { services: 1, dbs: 1, size: 2 } },
  viral: { pass: { services: 3, queues: 1, dbs: 1 }, fail: { services: 2, queues: 1, dbs: 2 } },
  stampede: { pass: { caches: 2, services: 4, dbs: 4, cacheMb: 12_000 }, fail: { caches: 2, services: 4, dbs: 8 } },
  writes: { pass: { services: 4, dbs: 4, index: 2 }, fail: { services: 4, dbs: 2, index: 2 } },
  blackfriday: { pass: { caches: 2, services: 4, queues: 2, dbs: 4 }, fail: { caches: 2, services: 2, queues: 2, dbs: 4 } },
};

let failed = 0;
for (const sc of PRACTICE_SCENARIOS) {
  for (const [want, spec] of Object.entries(DESIGNS[sc.id])) {
    const r = run(fleet(spec), sc, { seed: 7 }).result();
    const ok = r.win === (want === 'pass');
    failed += ok ? 0 : 1;
    console.log(`${ok ? '✓' : '✗'} ${sc.id} should ${want}: ${(r.failRate * 100).toFixed(2)}% failed (limit ${sc.maxFailRate * 100}%), p95 ${Math.round(r.p95)} ms (limit ${sc.maxP95}) ${JSON.stringify(spec)}`);
  }
}
assert.equal(failed, 0, `${failed} checks failed`);
