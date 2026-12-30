// What each node was doing, sampled every SAMPLE_MS of simulated time. No DOM, so the
// tests read a run exactly the way the screen does.
import { KIND_LABEL, memNow } from './model.js';

export const SAMPLE_MS = 250;

export function newTele() {
  return { t: [], nodes: {}, offered: [], done: [], p95: [], succ: [], lastOk: 0, lastFail: 0, failAt: {} };
}

export function sampleTelemetry(T, s) {
  T.t.push(s.t / 1000);
  for (const n of s.g.nodes.values()) {
    if (!T.nodes[n.id]) {
      T.nodes[n.id] = { kind: n.kind, name: KIND_LABEL[n.kind], cpu: [], mem: [], diskU: [], nicU: [], conns: [], gc: [], runq: [], disk: [], queue: [] };
    }
    const N = T.nodes[n.id];
    const memPct = memNow(n) / n.cfg.memMb;
    // The engine reports busy time since the run began.
    const was = N.was ?? { cpu: 0, disk: 0, nic: 0 };
    N.cpu.push(Math.min(1, (n.busy - was.cpu) / (n.cfg.cores * SAMPLE_MS)));
    N.diskU.push(Math.min(1, (n.diskBusy - was.disk) / SAMPLE_MS));
    N.nicU.push(Math.min(1, (n.nicBusy - was.nic) / SAMPLE_MS));
    N.was = { cpu: n.busy, disk: n.diskBusy, nic: n.nicBusy };
    N.mem.push(Math.min(1, memPct));
    N.conns.push(n.kind === 'queue' ? 0 : Math.min(1, n.inUse / Math.max(1, n.cfg.maxConn)));
    N.gc.push(memPct > 0.85 ? Math.min(0.85, (memPct - 0.85) * 5) : 0);
    N.runq.push(n.cpu.length);
    N.disk.push(n.disk.length);
    N.queue.push(n.queue.length);
  }
  const dOk = s.stats.ok - T.lastOk, dFail = s.stats.fail - T.lastFail;
  T.lastOk = s.stats.ok;
  T.lastFail = s.stats.fail;
  const tot = dOk + dFail;
  T.offered.push(s.currentRps());
  T.done.push(tot * (1000 / SAMPLE_MS));
  T.p95.push(s.p95());
  T.succ.push(tot ? dOk / tot : NaN);
}

/** Count which node each failed request had reached. */
export function noteFailure(T, at, w = 1) {
  if (at && at.id !== undefined) T.failAt[at.id] = (T.failAt[at.id] || 0) + w;
}
