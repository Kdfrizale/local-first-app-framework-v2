// Runs one simulation for another thread. Messages in, plain data out, so it can be tested without a Worker.
//   { type: 'init', preset, scenario, seed }   preset: { nodes: [{ k, size?, cfg? }], edges } as in model.js
//   { type: 'advance', ms }                    move simulated time on
//   { type: 'scenario', scenario }             change the traffic
import { graphFromPreset, memNow } from './model.js';
import { Sim } from './sim.js';

export function createHost() {
  let sim = null;
  return (msg) => {
    if (msg.type === 'init') sim = new Sim(graphFromPreset(msg.preset), msg.scenario, msg.seed);
    else if (!sim) return { type: 'error', message: 'send init first' };
    else if (msg.type === 'advance') sim.step(msg.ms);
    else if (msg.type === 'scenario') sim.sc = msg.scenario;
    else return { type: 'error', message: `unknown message ${msg.type}` };
    return snapshot(sim);
  };
}

export function snapshot(sim) {
  const { ok, fail, retries, wasted, deadlocks, reasons, cache, db, overload } = sim.stats;
  return {
    type: 'snapshot', t: sim.t, events: sim.events, requests: sim.nextId - 1, inFlight: sim.active.size, p95: sim.p95(),
    stats: { ok, fail, retries, wasted, deadlocks, reasons: { ...reasons }, cache: { ...cache }, db: { ...db }, overload: { ...overload } },
    nodes: [...sim.g.nodes.values()].map((n) => ({
      id: n.id, inUse: n.inUse, waiting: n.waitQ.length, queued: n.queue.length, cpu: n.cpu.length,
      memUsed: memNow(n), busy: n.busy || 0, diskBusy: n.diskBusy || 0, nicBusy: n.nicBusy || 0, down: n.down, limit: sim.limit(n),
    })),
  };
}
