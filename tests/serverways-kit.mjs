// Shared by the Serverways tests: build a small system, run it, and name the
// designs each incident and challenge is meant to fail or pass with.
import { graphFromPreset } from '../apps/serverways/model.js';
import { INCIDENT_SCENARIOS, PRACTICE_SCENARIOS } from '../apps/serverways/scenarios.js';
import { Sim } from '../apps/serverways/sim.js';

export const scenario = (id) => [...INCIDENT_SCENARIOS, ...PRACTICE_SCENARIOS].find((s) => s.id === id);

/** A quiet scenario for measuring one mechanic: no spike, limits that never matter. */
export const bench = (over = {}) => ({
  durationSec: 60, baseRps: 100, spike: { at: 9999, dur: 1, mult: 1 }, mix: { db_read: 1 },
  required: [], maxFailRate: 1, maxP95: 0, datasetMb: 100, workingSetMb: 10, skew: 1.0, ...over,
});

/** nodes: [{ k, size?, cfg? }]; edges: pairs of indexes, -1 is the clients. */
export const graph = (nodes, edges) => graphFromPreset({ nodes: nodes.map((n) => ({ x: 0, y: 0, ...n })), edges });
export const chain = (...nodes) => graph(nodes, nodes.map((_, i) => [i - 1, i]));

export function run(g, sc, { seed = 1, seconds = sc.durationSec, each } = {}) {
  const sim = new Sim(g, sc, seed);
  while (sim.t < seconds * 1000) {
    sim.step(1);
    each?.(sim);
  }
  return sim;
}

/** Stop new arrivals and let what is in flight finish. */
export function drain(sim, seconds = 30) {
  sim.sc = { ...sim.sc, baseRps: 0 };
  for (let i = 0; i < seconds * 1000; i++) sim.step(1);
  return sim;
}

/* ---------- incidents: the shipped design and what a player changes ---------- */

const shipped = (sc) => structuredClone(sc.incident.preset);
const edit = (sc, fn) => {
  const p = shipped(sc);
  fn(p);
  return p;
};
const set = (p, kind, cfg) => p.nodes.filter((n) => n.k === kind).forEach((n) => (n.cfg = { ...n.cfg, ...cfg }));
/** Put a new node on the wire that leaves node `from`. */
const insertAfter = (p, from, node) => {
  const i = p.nodes.push({ x: 0, y: 0, ...node }) - 1;
  p.edges = p.edges.map(([a, b]) => (a === from ? [i, b] : [a, b]));
  p.edges.push([from, i]);
};
/** Add another Service beside the others, wired like them: balancer in, database out. */
const addService = (p, size) => {
  const i = p.nodes.push({ k: 'service', size, x: 0, y: 0 }) - 1;
  p.edges.push([0, i], [i, p.nodes.findIndex((n) => n.k === 'db')]);
};

export function incidentCases(id) {
  const sc = scenario(id);
  const make = (fn) => graphFromPreset(edit(sc, fn));
  const cases = (win, lose) => ({
    sc,
    win: Object.fromEntries(Object.entries(win).map(([k, fn]) => [k, () => make(fn)])),
    lose: { 'as shipped': () => graphFromPreset(shipped(sc)), ...Object.fromEntries(Object.entries(lose).map(([k, fn]) => [k, () => make(fn)])) },
  });
  const addCache = (p) => insertAfter(p, 0, { k: 'cache', size: 2 });
  switch (id) {
    case 'easy-launch-reads':
      return cases({ 'add a cache': addCache }, {});
    case 'int-uneven-workers': {
      const leastLoad = (p) => set(p, 'lb', { lbAlgo: 'least_load' });
      return cases({ 'least load and a third service': (p) => (leastLoad(p), addService(p, 2)) }, { 'least load alone': leastLoad });
    }
    case 'int-prices-lingered': {
      const invalidate = (p) => set(p, 'cache', { invalidateOnWrite: true });
      const index = (p) => set(p, 'db', { indexCount: 1 });
      return cases({ 'invalidate and index': (p) => (invalidate(p), index(p)) }, { 'invalidate alone': invalidate, 'index alone': index });
    }
    case 'adv-search-scans': {
      const index = (p) => set(p, 'db', { indexCount: 4 });
      const cache = (p) => insertAfter(p, 0, { k: 'cache', size: 2, cfg: { invalidateOnWrite: true } });
      return cases({ 'index and invalidating cache': (p) => (index(p), cache(p)) }, { 'index alone': index, 'cache alone': cache });
    }
    case 'int-dead-backend': {
      const hb = (ms, misses) => (p) => set(p, 'lb', { hbIntervalMs: ms, hbMisses: misses });
      return cases({ 'heartbeat every 250 ms': hb(250, 2) }, {
        'heartbeat every 500 ms': hb(500, 2),
        'round robin': (p) => set(p, 'lb', { lbAlgo: 'round_robin' }),
        'a fourth node': (p) => addService(p, 2),
      });
    }
    case 'int-ghost-products':
      return cases({ 'cache not-found for 60 s': (p) => set(p, 'cache', { negTtlSec: 60 }) }, { 'a bigger cache': (p) => set(p, 'cache', { cacheMb: 800 }) });
    case 'adv-rollout-cache-storm': {
      const drainFirst = (p) => set(p, 'cache', { drainSec: 5 });
      const waves = (p) => p.nodes.filter((n) => n.k === 'cache').forEach((n, i) => (n.cfg.restartWave = i + 1));
      return cases({ 'drain and waves': (p) => (drainFirst(p), waves(p)) }, { 'drain alone': drainFirst, 'waves alone': waves });
    }
    case 'adv-global-rule-cpu':
      return cases({ 'rewrite the rule everywhere': (p) => set(p, 'service', { ruleCostMs: 0.2 }) }, {
        'rewrite one node only': (p) => (p.nodes.find((n) => n.k === 'service').cfg = { ruleCostMs: 0.2 }),
      });
    default:
      throw new Error(`no cases for incident ${id}`);
  }
}

