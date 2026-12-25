// The Serverways simulator against things that can be worked out by hand: queueing
// theory, probability, conservation and hard capacity limits. MODEL.md says what
// each mechanic approximates.
import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultCfg, baseMemMb } from '../apps/serverways/model.js';
import { MODEL, Sim, gammaSample, mulberry32, zipfSample, zipfTable, zipfHit } from '../apps/serverways/sim.js';
import { bench, chain, graph, run, drain, scenario, incidentCases } from './serverways-kit.mjs';

const close = (actual, expected, tolerance, what) =>
  assert.ok(Math.abs(actual - expected) <= expected * tolerance, `${what}: got ${actual.toFixed(3)}, expected ${expected.toFixed(3)} within ${tolerance * 100}%`);
const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;

/** Every client-visible latency of a run, with its time. */
function latencies(sim) {
  const all = [];
  sim.on('record', () => {
    const last = sim.stats.lat.at(-1);
    all.push({ t: last.t, ms: last.ms });
  });
  return all;
}

/* ---------- randomness ---------- */

test('gamma inter-arrival draws have the right mean and variance', () => {
  for (const shape of [0.5, 1, 4]) {
    const rng = mulberry32(11);
    const xs = Array.from({ length: 200_000 }, () => gammaSample(shape, rng));
    const m = mean(xs);
    close(m, shape, 0.02, `mean at shape ${shape}`);
    close(mean(xs.map((x) => (x - m) ** 2)), shape, 0.04, `variance at shape ${shape}`);
  }
});

test('Zipf key draws follow the exact distribution', () => {
  const N = 20_000, s = 0.9, draws = 400_000, rng = mulberry32(5);
  const seen = new Float64Array(N);
  for (let i = 0; i < draws; i++) seen[zipfSample(rng(), N, s) - 1]++;
  let harmonic = 0;
  for (let i = 1; i <= N; i++) harmonic += i ** -s;
  close(seen[0] / draws, 1 / harmonic, 0.03, 'share of the hottest key');
  const cdf = zipfTable(N, s);
  let acc = 0, worst = 0;
  for (let i = 0; i < N; i++) {
    acc += seen[i] / draws;
    worst = Math.max(worst, Math.abs(acc - cdf[i]));
  }
  assert.ok(worst < 0.004, `Kolmogorov-Smirnov distance ${worst}`);
  assert.equal(zipfHit(N, N, s), 1);
});

test('requests arrive at the offered rate, as a Poisson process', () => {
  const sim = new Sim(chain({ k: 'service' }, { k: 'db', size: 3 }), bench({ baseRps: 500 }), 3);
  const perWindow = [];
  let last = 0;
  for (let t = 1; t <= 200_000; t++) {
    sim.step(1);
    if (t % 100 === 0) {
      perWindow.push(sim.nextId - 1 - last);
      last = sim.nextId - 1;
    }
  }
  const m = mean(perWindow);
  close(m, 50, 0.02, 'arrivals per 100 ms');
  close(mean(perWindow.map((x) => (x - m) ** 2)) / m, 1, 0.08, 'variance over mean (1 for Poisson)');
});

test('the same seed gives the same run, another seed does not', () => {
  const sc = scenario('int-prices-lingered');
  const once = (seed) => run(incidentCases(sc.id).lose['invalidate alone'](), sc, { seed, seconds: 10 }).stats;
  assert.deepEqual(once(4), once(4));
  assert.notDeepEqual(once(4), once(5));
});

test('reading the live figures does not change the verdict', () => {
  const sc = scenario('easy-launch-reads');
  const make = incidentCases(sc.id).lose['as shipped'];
  const quiet = run(make(), sc, { seed: 2, seconds: 25 }).result();
  const watched = run(make(), sc, { seed: 2, seconds: 25, each: (sim) => sim.t % 200 === 0 && sim.p95() }).result();
  assert.deepEqual(watched, quiet);
});

/* ---------- queueing theory ---------- */

// One request is 25 ms from the client, the job, then 25 ms back. Time moves in 1 ms
// ticks: a request's first hop starts in the tick that creates it (1 ms early), and a
// job counts its first tick in full (about 0.5 ms early). MODEL.md records this.
const TICK_EARLY_MS = 1.5;
const onCpu = (lat) => mean(lat.map((x) => x.ms)) - 50 + TICK_EARLY_MS;
const cpuJobs = (rps) => bench({ baseRps: rps, mix: { cpu: 1 }, timeoutMs: 60_000 });
const jobMs = MODEL.cpuJobMedianMs * Math.exp(MODEL.cpuJobSigma ** 2 / 2); // mean of the lognormal

test('one core shared by jobs matches M/G/1 processor sharing', () => {
  for (const rps of [40, 80]) {
    const sim = new Sim(chain({ k: 'service', cfg: { cores: 1 } }), cpuJobs(rps), 21);
    const lat = latencies(sim);
    while (sim.t < 1_500_000) sim.step(1);
    const rho = (rps * jobMs) / 1000;
    close(onCpu(lat), jobMs / (1 - rho), 0.04, `time on the CPU at load ${rho.toFixed(2)}`);
  }
});

test('four cores match M/M/4 (insensitive under processor sharing)', () => {
  const c = 4, rps = 300;
  const sim = new Sim(chain({ k: 'service', size: 2, cfg: { cores: c } }), cpuJobs(rps), 8);
  const lat = latencies(sim);
  while (sim.t < 600_000) sim.step(1);
  const a = (rps * jobMs) / 1000, rho = a / c;
  let term = 1, sum = 1;
  for (let n = 1; n < c; n++) sum += term *= a / n;
  const top = (term * (a / c)) / (1 - rho);
  const erlangC = top / (sum + top);
  close(onCpu(lat), (erlangC * jobMs) / (c - a) + jobMs, 0.06, `time on the CPU at load ${rho.toFixed(2)}`);
});

test("Little's law: in flight equals arrival rate times time in the system", () => {
  const sim = new Sim(chain({ k: 'service' }, { k: 'db', size: 2 }), bench({ baseRps: 800 }), 6);
  const lat = latencies(sim);
  let inFlight = 0;
  const ticks = 120_000;
  for (let t = 0; t < ticks; t++) {
    sim.step(1);
    inFlight += sim.active.size;
  }
  close(inFlight / ticks, (lat.length / (ticks / 1000)) * (mean(lat.map((x) => x.ms)) / 1000), 0.01, 'requests in flight');
});

test('a slow link takes as long as the bytes need', () => {
  const at = (netMbps) => {
    const sim = new Sim(chain({ k: 'service', cfg: { netMbps } }, { k: 'db' }), bench({ baseRps: 5 }), 9);
    const lat = latencies(sim);
    while (sim.t < 60_000) sim.step(1);
    return { ms: mean(lat.map((x) => x.ms)), bytes: sim.stats.net.bytes / lat.length };
  };
  const slow = at(2), fast = at(10_000);
  // The service sends the query on (~0.5 ms at 2 Mbps); the database's own link stays fast.
  assert.ok(slow.ms > fast.ms + 1, `${slow.ms} against ${fast.ms}`);
  assert.ok(slow.bytes > 0);
});

/* ---------- conservation and limits ---------- */

const settled = (sim) => sim.stats.ok + sim.stats.fail;

test('every request ends exactly once and leaves nothing held', () => {
  for (const id of ['int-uneven-workers', 'adv-search-scans', 'adv-rollout-cache-storm']) {
    const sc = { ...scenario(id), retries: 0 };
    const sim = run(incidentCases(id).lose['as shipped'](), sc, { seed: 13, seconds: 30 });
    let offered = sim.nextId - 1;
    drain(sim);
    offered = sim.nextId - 1;
    assert.equal(sim.active.size, 0, id);
    assert.equal(settled(sim), offered, `${id}: ${offered} offered`);
    for (const n of sim.g.nodes.values()) {
      assert.equal(n.inUse, 0, `${id} node ${n.id} connections`);
      assert.ok(Math.abs(n.memUsed - baseMemMb(n)) < 1e-6, `${id} node ${n.id} memory ${n.memUsed}`);
      assert.equal(n.locks.size, 0, `${id} node ${n.id} locks`);
      assert.equal(n.cpu.length + n.disk.length + n.nic.length + n.waitQ.length + n.queue.length, 0, `${id} node ${n.id} queues`);
    }
  }
});

test('no node ever does more than its hardware allows', () => {
  for (const id of ['int-uneven-workers', 'adv-search-scans', 'int-dead-backend']) {
    const last = new Map();
    run(incidentCases(id).lose['as shipped'](), scenario(id), {
      seed: 3,
      seconds: 25,
      each: (sim) => {
        for (const n of sim.g.nodes.values()) {
          const was = last.get(n.id) ?? { busy: 0, disk: 0, nic: 0 };
          assert.ok(n.busy - was.busy <= n.cfg.cores + 1e-6, `${id}: CPU of node ${n.id}`);
          assert.ok(n.diskBusy - was.disk <= 1 + 1e-6, `${id}: disk of node ${n.id}`);
          assert.ok(n.nicBusy - was.nic <= 1 + 1e-6, `${id}: link of node ${n.id}`);
          assert.ok(n.inUse <= n.cfg.maxConn, `${id}: connections of node ${n.id}`);
          assert.ok(n.waitW <= n.cfg.backlog, `${id}: backlog of node ${n.id}`);
          assert.ok(n.memUsed <= n.cfg.memMb + 1e-6, `${id}: memory of node ${n.id}`);
          last.set(n.id, { busy: n.busy, disk: n.diskBusy, nic: n.nicBusy });
        }
      },
    });
  }
});

test('a full connection pool and backlog turn callers away', () => {
  const g = chain({ k: 'service', cfg: { maxConn: 4, backlog: 2, cores: 1 } });
  const sim = run(g, cpuJobs(400), { seconds: 20 });
  assert.ok(sim.stats.reasons.connection_limit > 1000);
});

/* ---------- cache ---------- */

test("an LRU cache hits as often as Che's approximation says", () => {
  const keySpace = 20_000, capacity = 2_000, s = 0.9;
  const g = chain({ k: 'cache', size: 3, cfg: { cacheMb: capacity / MODEL.cacheItemsPerMb, ttlSec: 100_000 } }, { k: 'db', size: 3 });
  const sim = new Sim(g, bench({ baseRps: 2000, mix: { cache_read: 1 }, keySpace, skew: s }), 17);
  while (sim.t < 120_000) sim.step(1);
  const warm = { ...sim.stats.cache };
  while (sim.t < 320_000) sim.step(1);
  const hit = sim.stats.cache.hit - warm.hit, miss = sim.stats.cache.miss - warm.miss;

  const cdf = zipfTable(keySpace, s);
  const p = Array.from(cdf, (v, i) => v - (i ? cdf[i - 1] : 0));
  const filled = (T) => p.reduce((a, q) => a + 1 - Math.exp(-q * T), 0);
  let lo = 0, hi = 1e9;
  while (hi - lo > 0.5) filled((lo + hi) / 2) < capacity ? (lo = (lo + hi) / 2) : (hi = (lo + hi) / 2);
  const che = p.reduce((a, q) => a + q * (1 - Math.exp(-q * lo)), 0);
  close(hit / (hit + miss), che, 0.02, 'hit ratio');
  assert.ok(g.nodes.get(1).store.size <= capacity);
});

test('writes make cached copies stale unless they invalidate them', () => {
  const sc = bench({ baseRps: 1500, mix: { cache_read: 0.8, write: 0.2 }, keySpace: 500 });
  const make = (invalidateOnWrite) => chain({ k: 'cache', size: 2, cfg: { invalidateOnWrite } }, { k: 'service', size: 2 }, { k: 'db', size: 3 });
  assert.ok(run(make(false), sc, { seconds: 30 }).stats.cache.stale > 1000);
  // The delete runs on the tick after the commit, so a read in that tick can still hit: allow a trace.
  const invalidated = run(make(true), sc, { seconds: 30 }).stats.cache;
  assert.ok(invalidated.stale <= invalidated.hit * 0.001, `${invalidated.stale} stale of ${invalidated.hit} hits`);
});

test('"not found" answers are only remembered when the cache is told to', () => {
  const sc = bench({ baseRps: 500, mix: { cache_read: 1 }, keySpace: 2000, missingFrom: 1000, skew: 0.5 });
  const dbReads = (negTtlSec) => {
    const sim = run(chain({ k: 'cache', size: 2, cfg: { negTtlSec } }, { k: 'db', size: 3 }), sc, { seconds: 40 });
    return sim.stats.db.idxReads + sim.stats.db.scanReads;
  };
  assert.ok(dbReads(60) < dbReads(0) * 0.5, `${dbReads(60)} against ${dbReads(0)}`);
});

/* ---------- database ---------- */

const writes = (over) => bench({ mix: { write: 1 }, keySpace: 1_000_000, skew: 0.2, ...over });

test('one log flush serves every commit waiting for it', () => {
  const flushes = (rps) => {
    const sim = run(chain({ k: 'db', size: 3, cfg: { iops: 100_000 } }), writes({ baseRps: rps }), { seconds: 20 });
    return (sim.stats.ok + sim.stats.fail) / sim.stats.db.walFsync;
  };
  assert.ok(flushes(20) < 1.1, 'a lone commit pays for its own flush');
  assert.ok(flushes(5000) > 2, 'busy commits share');
});

test('row locks deadlock when taken in random order, never in sorted order', () => {
  const go = (lockOrder) => run(chain({ k: 'db', size: 2 }), writes({ baseRps: 1500, keySpace: 8, keysPerWrite: 2, lockOrder }), { seconds: 20 }).stats;
  const random = go('random'), sorted = go('sorted');
  assert.ok(random.deadlocks > 20, `${random.deadlocks} deadlocks`);
  assert.equal(sorted.deadlocks, 0);
  assert.ok(sorted.lockWaits > 0);
});

test('an index turns a table scan into a few page reads', () => {
  const ms = (indexCount) => {
    const sim = new Sim(chain({ k: 'db', cfg: { indexCount } }), bench({ baseRps: 20, datasetMb: 20_000 }), 2);
    const lat = latencies(sim);
    while (sim.t < 30_000) sim.step(1);
    return mean(lat.map((x) => x.ms));
  };
  assert.ok(ms(0) > ms(3) * 1.5, `${ms(0)} without an index, ${ms(3)} with three`);
});

/* ---------- failure ---------- */

test('retries re-send what can succeed, and each request is counted once', () => {
  const g = () => chain({ k: 'service', cfg: { maxConn: 4, backlog: 2, cores: 1 } });
  const sc = cpuJobs(150);
  const plain = drain(run(g(), sc, { seconds: 20 }));
  const retried = drain(run(g(), { ...sc, retries: 3 }, { seconds: 20 }));
  assert.ok(retried.stats.retries > 100);
  assert.equal(settled(retried), retried.nextId - 1 - retried.stats.retries);
  assert.ok(retried.stats.fail < plain.stats.fail);
});

test('a stopped node keeps receiving requests until its heartbeats are missed', () => {
  const rps = 900, detectSec = 3;
  const sc = bench({ baseRps: rps, events: [{ type: 'crash', at: 10, node: 2 }] });
  const g = graph([{ k: 'lb', cfg: { lbAlgo: 'random' } }, { k: 'service' }, { k: 'service' }, { k: 'service' }, { k: 'db', size: 3 }], [[-1, 0], [0, 1], [0, 2], [0, 3], [1, 4], [2, 4], [3, 4]]);
  const sim = run(g, sc, { seed: 4, seconds: 30 });
  close(sim.stats.reasons.node_down, (rps * detectSec) / 3, 0.08, 'requests lost in the detection window');
});

test('a service rule costs exactly its CPU, and a kill switch removes it', () => {
  const sc = bench({ baseRps: 100, rules: [{ id: 'r', cpuMs: 0.5 }] });
  const busy = (over) => {
    const sim = drain(run(chain({ k: 'service' }, { k: 'db', size: 3 }), { ...sc, ...over }, { seed: 7, seconds: 30 }));
    return { ms: sim.g.nodes.get(1).busy, n: settled(sim) };
  };
  const on = busy({}), off = busy({ events: [{ type: 'disableRule', at: 0, rule: 'r' }] });
  close((on.ms - off.ms) / on.n, 0.5, 0.01, 'CPU per request');
});

test('default hardware grows with size', () => {
  for (const kind of ['lb', 'service', 'cache', 'db', 'queue']) {
    assert.equal(defaultCfg(kind, 3).cores, defaultCfg(kind, 1).cores * 3, kind);
  }
});
