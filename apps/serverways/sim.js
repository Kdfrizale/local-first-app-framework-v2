// The simulator. No DOM here, so tests run it under Node. How it works and what it
// approximates: MODEL.md.
import { ENTRY, ENTRY_POS, REQ_TYPES, PREFER, defaultCfg, baseMemMb, resetRuntime } from './model.js';

/* ============================ simulator ============================ */
// One tick = 1 simulated millisecond.
//
// Randomness comes from named streams (arrivals, keys, sizes, routing, retries, display). Each stream
// is seeded separately, so adding a feature does not shift the draws that other features see.
//
// A packet stands for w real requests that share one path. By default w is 1, so each request is simulated on
// its own and latency is per request. Larger batches (sc.batch) are a speed option that inflates latency. Writes
// always travel one at a time, because locks and deadlocks are between individual transactions. Every counter
// in stats is in real requests, not packets.

const ERROR_PROPAGATION_MS = 2; // a failure found downstream reaches the caller this long later
const DRAIN_POLL_MS = 20; // how often a draining node checks whether it is idle
const WAN_HALF_MS = 25; // client <-> edge, one way (a regional user, about 50 ms round trip)
const PROP_MS = 0.25; // switch and wire inside the datacenter
export const VIS_HOP_MS = 240; // how long a hop is drawn, in playback time (display only, not timing)
const DEFAULT_TIMEOUT_MS = 1500; // the client's patience for one attempt
const DETECT_EVERY = 5; // ticks between timeout sweeps and deadlock checks
const VERDICT_MS = 10_000; // the latency limit is judged over the last this-long of a run

/** Every cost and rate in the model. Change one here and the game changes. */
export const MODEL = {
  lbCpuMs: 0.005, lbCpuPerKbMs: 0.001, // balancer work per request
  cacheCpuMs: 0.01, cachePerKbMs: 0.002, // cache lookup
  svcCpuMs: 0.15, svcPerKbMs: 0.012, // service handling per request
  webhookCpuMs: 1.5, webhookPerKbMs: 0.02, // webhook handling
  cpuJobMedianMs: 8, cpuJobSigma: 0.6, // CPU job cost per request (lognormal)
  dbReadCpuMs: 0.4, // database read overhead per request
  writeCpuBaseMs: 0.6, writeCpuPerIndexMs: 0.08, // write CPU: base plus each index
  walFsyncMs: 0.8, // group-commit log flush, per commit
  probesPerIndexRead: 4, // 3 index levels plus the heap page
  indexableShare: 0.8, // share of reads whose predicate matches an index, when one exists
  indexTouchPerIndex: 0.6, // expected index pages touched per write, per index
  scanCpuMsPerMb: 0.0015, scanIoMsPerMb: 0.002, // table scans, per MB of table
  queueDrainReqPerWorkerMs: 20 / 15, // requests a queue worker drains per ms
  cacheItemsPerMb: 128, // 8 KB cache items
  zipfExponent: 0.9, // default key popularity skew
};

/** Payload sizes: request KB median, response KB median, response spread (lognormal sigma). */
export const SIZE = {
  cache_read: { req: 0.2, resp: 4, sigma: 0.9 },
  db_read: { req: 0.3, resp: 12, sigma: 1.0 },
  write: { req: 2, resp: 0.2, sigma: 0.3 },
  cpu: { req: 4, resp: 2, sigma: 0.5 },
  webhook: { req: 60, resp: 0.1, sigma: 0.3 },
};

/** Failures a client retries. Stale data and bad paths would fail the same way again, so they are not retried. */
const RETRYABLE = new Set(['timeout', 'dependency_timeout', 'connection_limit', 'queue_full', 'oom', 'deadlock', 'node_down']);

/** Exact discrete Zipf(s) over ranks 1..N: cumulative probabilities, built once per (N, s). */
const ZIPF_TABLES = new Map();
export function zipfTable(N, s) {
  const key = N + ':' + s;
  let cdf = ZIPF_TABLES.get(key);
  if (cdf) return cdf;
  cdf = new Float64Array(N);
  let acc = 0;
  for (let i = 1; i <= N; i++) { acc += Math.pow(i, -s); cdf[i - 1] = acc; }
  for (let i = 0; i < N; i++) cdf[i] /= acc;
  ZIPF_TABLES.set(key, cdf);
  return cdf;
}

/** Hit ratio of a Zipf-distributed buffer pool: the share of accesses that land in the top K of N pages. */
export function zipfHit(K, N, s) {
  const cdf = zipfTable(Math.max(1, Math.round(N)), s);
  return cdf[Math.max(1, Math.min(Math.round(K), cdf.length)) - 1];
}

/** Draw a key rank in 1..N from Zipf(s): invert the exact cumulative table by binary search. */
export function zipfSample(u, N, s) {
  const cdf = zipfTable(N, s);
  let lo = 0, hi = cdf.length - 1;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (cdf[mid] < u) lo = mid + 1; else hi = mid; }
  return lo + 1;
}

export function mulberry32(seed) {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Gamma(shape, 1) draw (Marsaglia and Tsang). Shape 1 is exponential, so arrivals are Poisson. */
export function gammaSample(shape, rng) {
  if (shape < 1) return gammaSample(shape + 1, rng) * Math.pow(rng(), 1 / shape);
  const d = shape - 1 / 3, c = 1 / Math.sqrt(9 * d);
  for (;;) {
    let x, v;
    do {
      const u1 = Math.max(1e-12, rng()), u2 = rng();
      x = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
      v = 1 + c * x;
    } while (v <= 0);
    v = v * v * v;
    const u = rng();
    if (u < 1 - 0.0331 * x * x * x * x) return d * v;
    if (Math.log(u) < 0.5 * x * x + d * (1 - v + Math.log(v))) return d * v;
  }
}

function gaussFrom(rng) {
  const u = Math.max(1e-9, rng()), v = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

export class Sim {
  constructor(g, sc, seed = 1) {
    this.g = g; this.sc = sc; this.t = 0; this.nextId = 1;
    this.net = []; this.active = new Set(); this.timers = []; this.sweepTick = 0;
    this.listeners = {};
    this.visRate = 1; // share of requests drawn on screen (display only)
    this.streams = {};
    ['arrivals', 'keys', 'sizes', 'routing', 'retries', 'display'].forEach((name, i) => {
      this.streams[name] = mulberry32(((seed * 7919) ^ Math.imul(i + 1, 0x9e3779b9)) | 0);
    });
    this.arr = {}; // per-type arrival processes
    for (const n of g.nodes.values()) resetRuntime(n);
    const byType = {};
    for (const t of REQ_TYPES) byType[t] = { ok: 0, fail: 0 };
    this.stats = {
      ok: 0, fail: 0, byType, reasons: {}, lat: [],
      retries: 0, wasted: 0, deadlocks: 0, lockWaits: 0,
      peak: { gc: 0, diskQ: 0, cpuQ: 0, nicQ: 0 },
      cache: { hit: 0, miss: 0, stale: 0, neg: 0 },
      db: { idxReads: 0, scanReads: 0, poolHit: 0, poolMiss: 0, idxWrites: 0, walFsync: 0 },
      net: { bytes: 0 },
    };
    this.skew = sc.skew ?? MODEL.zipfExponent; // Zipf exponent of key popularity
    this.keySpace = Math.max(1, Math.round(sc.keySpace ?? sc.workingSetMb * MODEL.cacheItemsPerMb));
    this.pagesDS = Math.max(1, sc.datasetMb * 1024 / 8); // 8 KB database pages
    // Requests per packet. 1 is the per-request model, so latency is right. Larger batches make every request in a
    // packet wait for the whole packet's work, which inflates latency about k-fold (see tests/tests.cjs, group 15).
    this.k = sc.batch ?? 1;
    this.timeoutMs = sc.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.keysPerWrite = sc.keysPerWrite ?? 1;
    this.keyVersion = new Map(); // key -> number of committed writes
    // Tracing. Spans exist only while a request is in flight and are freed when it ends.
    // Kept traces: every failure, every success over the latency target, and 1 in 500 other successes.
    this.traces = { fail: [], slow: [], ok: [], seen: 0, kept: 0 };
    this.traceCaps = { fail: 60, slow: 40, ok: 20 };
    this.headEvery = 500;
    // Steady-state start: each cache begins holding the most popular keys (rank 1 is the hottest), without versions.
    if (sc.prewarm) {
      for (const n of g.nodes.values()) {
        if (n.kind !== 'cache') continue;
        const cap = Math.min(this.keySpace, Math.max(1, Math.round(n.cfg.cacheMb * MODEL.cacheItemsPerMb)));
        const firstMissing = sc.missingFrom ?? Infinity; // keys that do not exist are never cached as present
        for (let rank = Math.min(cap, firstMissing - 1); rank >= 1; rank--) n.store.set(rank, { v: 0, fillT: 0 }); // newest last, so rank 1 is the freshest
      }
    }
    // Rules are on until a scenario turns them off (a kill switch).
    this.ruleOn = Object.fromEntries((sc.rules || []).map(r => [r.id, true]));
    for (const ev of sc.events || []) this.scheduleEvent(ev);
  }

  /** Observers: the UI listens to 'hop' and 'record' without the engine knowing about the UI. */
  on(name, fn) { (this.listeners[name] ||= []).push(fn); return this; }
  emit(name, ...args) { const L = this.listeners[name]; if (L) for (const f of L) f(...args); }

  get packets() { return this.net; }
  currentRps() { return this.sc.baseRps * this.spikeMult(this.t); }

  /**
   * Weighted 95th percentile of client-visible latency over the last windowMs. Failures are included.
   * Asking does not change the answer to a later, longer question: only entries older than the verdict's
   * own window are dropped, so what the screen shows cannot move a pass or a fail.
   */
  p95(windowMs = 5000) {
    const L = this.stats.lat, keep = this.t - Math.max(windowMs, VERDICT_MS);
    let k = 0;
    while (k < L.length && L[k].t < keep) k++; // entries are appended in time order
    if (k) L.splice(0, k);
    const cut = this.t - windowMs;
    const xs = L.filter(x => x.t >= cut).sort((a, b) => a.ms - b.ms);
    if (!xs.length) return 0;
    const total = xs.reduce((a, x) => a + x.w, 0);
    if (!total) return 0;
    let acc = 0;
    for (const x of xs) { acc += x.w; if (acc >= 0.95 * total) return x.ms; }
    return xs[xs.length - 1].ms;
  }

  result() {
    const total = this.stats.ok + this.stats.fail;
    const failRate = total ? this.stats.fail / total : 1;
    const p95 = this.p95(VERDICT_MS);
    const latOk = !this.sc.maxP95 || p95 <= this.sc.maxP95;
    return { win: total >= 50 && failRate <= this.sc.maxFailRate && latOk, failRate, total, p95, latOk };
  }

  step(dt) {
    this.t += dt;
    this.runTimers();
    this.arrivals(dt);
    this.runNet(dt);
    this.runCpu(dt);
    this.runDisk(dt);
    this.runNic(dt);
    this.runQueues(dt);
    this.sweepTick = (this.sweepTick + 1) % DETECT_EVERY;
    if (this.sweepTick === 0) { this.detectDeadlocks(); this.sweep(); }
  }

  schedule(delay, fn) { this.timers.push({ at: this.t + delay, fn }); }

  runTimers() {
    if (!this.timers.length) return;
    const due = [];
    let w = 0;
    for (const tm of this.timers) { if (tm.at <= this.t) due.push(tm); else this.timers[w++] = tm; }
    this.timers.length = w;
    for (const tm of due) tm.fn();
  }

  /** Keys at or above sc.missingFrom do not exist until something writes them. */
  exists(key) { return key < (this.sc.missingFrom ?? Infinity) || (this.keyVersion.get(key) || 0) > 0; }

  /** Rules run on every request at a service. Each enabled rule adds its CPU cost, per real request. */
  ruleCpu(req, n) {
    let base = 0, on = false;
    for (const r of this.sc.rules || []) if (this.ruleOn[r.id] !== false) { base += r.cpuMs; on = true; }
    if (!on) return 0;
    return (n.cfg.ruleCostMs ?? base) * req.w; // a service can run a cheaper rule (a rewritten one)
  }

  /** Health-check settings of the first load balancer. It decides when a node is down, or back. */
  hbCfg() { const lb = [...this.g.nodes.values()].find(n => n.kind === 'lb'); return lb ? lb.cfg : defaultCfg('lb', 1); }
  hbDetectMs() { const c = this.hbCfg(); return c.hbIntervalMs * c.hbMisses; } // missed heartbeats before it is marked down
  hbRecoverMs() { return this.hbCfg().hbIntervalMs; } // one heartbeat that gets through

  scheduleEvent(ev) {
    const at = ev.at * 1000;
    const node = id => {
      const n = this.g.nodes.get(id);
      if (!n) throw new Error(`scenario event "${ev.type}" refers to node ${id}, which is not in this graph`);
      return n;
    };
    const add = (t, fn) => this.timers.push({ at: t, fn });
    if (ev.type === 'flush') add(at, () => this.flushCaches());
    else if (ev.type === 'crash') {
      const n = node(ev.node);
      add(at, () => this.crashNode(n));
      if (ev.recoverAt != null) add(ev.recoverAt * 1000, () => this.recoverNode(n));
    } else if (ev.type === 'rollout') {
      // Restart the listed nodes in waves. Wave k starts gapSec after wave k-1. Each node is down for downSec.
      const W = Math.max(1, ev.waves || 1), gap = (ev.gapSec || 0) * 1000, down = (ev.downSec || 0) * 1000;
      (ev.nodes || []).forEach((id, i) => {
        const n = node(id);
        const wave = n.cfg.restartWave ? n.cfg.restartWave - 1 : i % W; // a design can set each node's own restart wave
        const t0 = at + wave * gap;
        add(t0, () => this.restartNode(n, down));
      });
    } else if (ev.type === 'disableRule' || ev.type === 'enableRule') {
      const on = ev.type === 'enableRule';
      add(at, () => { this.ruleOn[ev.rule] = on; });
    }
  }

  /** Let the node finish its work and take no more: the drain a deploy does before it restarts a node. */
  restartNode(n, downMs) {
    if (n.down || n.draining) return;
    const drainMs = (n.cfg.drainSec || 0) * 1000;
    if (drainMs <= 0) {
      this.crashNode(n);
      this.schedule(downMs, () => this.recoverNode(n));
      return;
    }
    n.draining = true;
    const deadline = this.t + drainMs;
    const poll = () => {
      if (!n.draining) return;
      if (this.nodeIdle(n) || this.t >= deadline) { // anything still running at the deadline is cut off
        this.crashNode(n); // still marked draining: the balancer already stopped sending here, so nothing is lost to a black hole
        this.schedule(downMs, () => this.recoverNode(n));
      } else this.schedule(DRAIN_POLL_MS, poll);
    };
    this.schedule(DRAIN_POLL_MS, poll);
  }

  nodeIdle(n) {
    return n.inUse === 0 && !n.cpu.length && !n.disk.length && !n.nic.length && !n.queue.length
      && !n.waitQ.length && !n.wal.length && !n.walBusy;
  }

  /** Release what the request holds on one node only. Its other holds stay until the request completes. */
  releaseHeldOn(req, n) {
    const keep = [];
    for (const h of req.held) {
      if (h.n === n) { n.inUse -= h.slots; n.memUsed -= h.mem; } else keep.push(h);
    }
    req.held = keep;
  }

  /**
   * The node stops. Work on it is lost. A request that was on the node does not leave by it: its caller gets the
   * failure after ERROR_PROPAGATION_MS, or at once if the caller is gone too. A request that only held a connection
   * here fails through its own path. Nothing new is admitted to the node.
   */
  crashNode(n) {
    if (n.down) return;
    n.down = true;
    const gen = ++n.hbGen;
    this.schedule(this.hbDetectMs(), () => { if (n.down && n.hbGen === gen) n.lbDown = true; });
    const victims = [...this.active].filter(r => !r.settled && (r.at === n || r.held.some(h => h.n === n) || (r.txn && r.txn.node === n)));
    for (const r of victims) if (r.at === n) r.stopped = true;
    for (const r of victims) {
      if (r.at !== n) { this.complete(r, false, 'node_down'); continue; }
      this.releaseLocks(r);
      const caller = r.prev && r.prev !== ENTRY_POS && !r.prev.down && r.prev !== n ? r.prev : null;
      if (!caller) { this.releaseAll(r); this.settle(r, false, 'node_down'); continue; }
      this.releaseHeldOn(r, n);
      r.at = caller; r.stopped = false; // the caller now owns the failure
      this.schedule(ERROR_PROPAGATION_MS, () => { if (!r.settled) this.complete(r, false, 'node_down'); });
    }
    n.cpu = []; n.disk = []; n.nic = []; n.waitQ = []; n.waitW = 0; n.queue = []; n.queueW = 0;
    n.wal = []; n.walBusy = false; n.locks = new Map(); n.inUse = 0; n.drainAcc = 0; n.memUsed = baseMemMb(n);
  }

  /** The node is back, with a cold cache. Load balancers send to it again after one heartbeat. */
  recoverNode(n) {
    if (!n.down) return;
    n.down = false; n.draining = false;
    const gen = ++n.hbGen;
    n.store = new Map();
    this.schedule(this.hbRecoverMs(), () => { if (!n.down && n.hbGen === gen) n.lbDown = false; });
  }

  flushCaches() {
    for (const n of this.g.nodes.values()) if (n.kind === 'cache') n.store.clear();
  }

  spikeMult(t) {
    const { at, dur, mult } = this.sc.spike;
    const x = (t / 1000 - at) / dur;
    if (x < 0 || x > 1) return 1;
    return 1 + (mult - 1) * Math.sin(Math.PI * x);
  }

  /** One renewal process per request type. Gamma inter-arrivals: shape 1 is Poisson, below 1 is bursty. */
  arrivals(dt) {
    const rps = this.currentRps();
    const shape = this.sc.arrivalShape ?? 1;
    for (const type of REQ_TYPES) {
      const share = this.sc.mix[type] || 0;
      if (share <= 0) continue;
      const a = this.arr[type] || (this.arr[type] = { acc: 0, thr: this.gammaUnit(shape) });
      const w = type === 'write' ? 1 : this.k;
      a.acc += (rps * share * dt) / (1000 * w); // packets this tick
      while (a.acc >= a.thr) {
        a.acc -= a.thr;
        a.thr = this.gammaUnit(shape);
        this.spawn1(type);
      }
    }
  }

  gammaUnit(shape) { return gammaSample(shape, this.streams.arrivals) / shape; } // mean 1

  /** A new packet of w requests of one type. root is the first attempt when this is a retry. */
  newPacket(type, w, root, attempt) {
    const id = this.nextId++;
    const req = {
      id, type, w, t0: this.t, attempt, root: root || null,
      deadline: this.t + this.timeoutMs,
      held: [], visited: new Set(), spans: [], head: id % this.headEvery === 0,
      vis: this.streams.display() < this.visRate,
      stopped: false, aborted: false, settled: false, clientGone: false,
      blockedOn: null, lockSpan: null, waitSpan: null, txn: null, fills: null, at: undefined,
      ...this.sizesFor(type),
      keys: this.drawKeys(type, w),
    };
    return req;
  }

  spawn1(type) {
    const req = this.newPacket(type, type === 'write' ? 1 : this.k, null, 1);
    this.startRequest(req);
  }

  startRequest(req) {
    this.active.add(req);
    const cands = this.targetsFor(ENTRY, req);
    if (!cands.length) return this.complete(req, false, this.noHealthy ? 'no_healthy_target' : 'incomplete_path');
    const to = this.choose(null, cands);
    this.hop(req, ENTRY_POS, to, () => this.arrive(req, to));
  }

  /** Keys a packet touches. Reads: one per request. Writes: keysPerWrite keys in the order the scenario sets. */
  drawKeys(type, w) {
    const r = this.streams.keys, N = this.keySpace, s = this.skew;
    const n = type === 'write' ? this.keysPerWrite : w;
    const ks = [];
    for (let i = 0; i < n; i++) ks.push(zipfSample(r(), N, s));
    if (type === 'write' && this.sc.lockOrder === 'sorted') ks.sort((a, b) => a - b);
    return ks;
  }

  targetsFor(fromId, req) {
    const all = [], hidden = [];
    for (const e of this.g.edges) {
      if (e.from !== fromId) continue;
      const n = this.g.nodes.get(e.to);
      if (!n || req.visited.has(n.id)) continue;
      (n.lbDown || n.draining ? hidden : all).push(n); // no new traffic to a node that is marked down or draining
    }
    this.noHealthy = !all.length && hidden.length > 0;
    for (const k of PREFER[req.type]) {
      const pref = all.filter(n => n.kind === k);
      if (pref.length) return pref;
    }
    return all;
  }

  choose(from, c) {
    if (c.length === 1) return c[0];
    const algo = from && from.kind === 'lb' ? from.cfg.lbAlgo : 'least_load';
    if (algo === 'round_robin' && from) { from.rr = (from.rr + 1) % c.length; return c[from.rr]; }
    if (algo === 'random') return c[Math.floor(this.streams.routing() * c.length)];
    const score = n => (algo === 'least_conn' ? this.connLoad(n) : this.fullLoad(n));
    return c.reduce((best, n) => (score(n) < score(best) ? n : best));
  }

  connLoad(n) {
    if (n.kind === 'queue') return n.queueW / Math.max(1, n.cfg.queueMax);
    return n.inUse / Math.max(1, n.cfg.maxConn);
  }

  fullLoad(n) {
    return this.connLoad(n)
      + (n.cpu.length / Math.max(1, n.cfg.cores)) * 0.5
      + (n.waitW / Math.max(1, n.cfg.backlog)) * 0.5;
  }

  forward(req, from) {
    const cands = this.targetsFor(from.id, req);
    if (!cands.length) return this.complete(req, false, this.noHealthy ? 'no_healthy_target' : 'incomplete_path');
    const to = this.choose(from, cands);
    this.hop(req, from, to, () => this.arrive(req, to));
  }

  /** One network hop: sender's uplink first (bandwidth-limited), then propagation. Clients are WAN. */
  hop(req, a, b, then) {
    this.emit('hop', req, a, b); // display only
    req.prev = a; // the node the request came from, so a failure can travel back to it
    const sp = this.openSpan(req, 'net', b.id, a === ENTRY_POS ? ENTRY : a.id);
    const arrived = then;
    then = () => { this.closeSpan(sp); arrived(); };
    if (a === ENTRY_POS) {
      this.net.push({ rem: WAN_HALF_MS, total: WAN_HALF_MS, req, from: a, to: b, then });
      return;
    }
    this.nicSend(a, req, req.bytes, false, () => this.net.push({ rem: PROP_MS, total: PROP_MS, req, from: a, to: b, then }));
  }

  nicSend(n, req, bytes, keep, then) {
    this.stats.net.bytes += bytes * req.w;
    n.nic.push({ rem: (bytes * req.w * 8) / (n.cfg.netMbps * 1000), req, keep, then }); // ms on the link
  }

  arrive(req, n) {
    if (req.stopped) return;
    if (n.down) return this.complete(req, false, 'node_down'); // connection refused; the reply comes from the previous hop
    if (this.sc.deadlineAware && this.t >= req.deadline) return this.complete(req, false, 'deadline_exceeded');
    req.visited.add(n.id);
    req.at = n;
    if (n.kind === 'lb') {
      return this.work(req, n, (MODEL.lbCpuMs + (req.bytes / 1024) * MODEL.lbCpuPerKbMs) * req.w, () => this.forward(req, n));
    }
    if (n.kind === 'queue') {
      if (n.queueW + req.w > n.cfg.queueMax) return this.complete(req, false, 'queue_full');
      this.releaseAll(req);
      n.queue.push(req);
      n.queueW += req.w;
      return;
    }
    const mem = this.memCharge(n.kind, req);
    if (n.memUsed + mem > n.cfg.memMb) return this.complete(req, false, 'oom');
    if (n.inUse + this.slotsFor(n, req) > n.cfg.maxConn) {
      if (n.waitW + req.w > n.cfg.backlog) return this.complete(req, false, 'connection_limit');
      req.waitSpan = this.openSpan(req, 'conn_wait', n.id);
      n.waitQ.push(req);
      n.waitW += req.w;
      return;
    }
    this.hold(req, n, mem);
    this.proceed(req, n);
  }

  /** Connection slots a packet occupies: one per real request in it, up to the pool size. */
  slotsFor(n, req) { return Math.min(req.w, n.cfg.maxConn); }

  proceed(req, n) {
    switch (n.kind) {
      case 'service': {
        const kb = (req.bytes + req.respBytes) / 1024;
        const cost = req.type === 'cpu' ? req.cpuMs * req.w
          : req.type === 'webhook' ? (MODEL.webhookCpuMs + kb * MODEL.webhookPerKbMs) * req.w
          : (MODEL.svcCpuMs + kb * MODEL.svcPerKbMs) * req.w;
        return this.work(req, n, cost + this.ruleCpu(req, n), () => {
          if (req.type === 'cpu' || req.type === 'webhook') return this.complete(req, true);
          this.forward(req, n);
        });
      }
      case 'cache':
        return this.work(req, n, (MODEL.cacheCpuMs + (req.bytes / 1024) * MODEL.cachePerKbMs) * req.w, () => this.cacheStep(req, n));
      case 'db': {
        if (req.type === 'cpu' || req.type === 'webhook') {
          return this.work(req, n, MODEL.dbReadCpuMs * req.w, () => this.forward(req, n));
        }
        if (req.type === 'write') {
          if (!req.txn) req.txn = { keys: req.keys, i: 0, held: [], node: n };
          return this.acquireNext(req, n);
        }
        const cov = this.coveredShare(n) * MODEL.indexableShare;
        const cost = (MODEL.dbReadCpuMs + (1 - cov) * this.sc.datasetMb * MODEL.scanCpuMsPerMb) * req.w;
        return this.work(req, n, cost, () => this.dbRead(req, n));
      }
      default:
        this.forward(req, n);
    }
  }

  /** Cache lookup for each key in the packet: hits answer now, stale hits fail, misses go on to the source. */
  cacheStep(req, n) {
    if (req.type !== 'cache_read') return this.forward(req, n);
    const now = this.t, ttl = n.cfg.ttlSec * 1000, negTtl = n.cfg.negTtlSec * 1000;
    const misses = [];
    let hits = 0, stale = 0, neg = 0;
    for (const key of req.keys) {
      const e = n.store.get(key);
      if (!e || now - e.fillT >= (e.neg ? negTtl : ttl)) { if (e) n.store.delete(key); misses.push(key); continue; }
      n.store.delete(key); n.store.set(key, e); // move to the newest end: this is LRU order
      if (e.neg) neg++;
      // A cached "not found" is wrong once the key exists. A cached value is wrong once a newer write committed.
      const wrong = e.neg ? this.exists(key) : (this.keyVersion.get(key) || 0) > e.v;
      if (wrong) stale++; else hits++;
    }
    this.stats.cache.neg += neg;
    this.stats.cache.hit += hits;
    this.stats.cache.miss += misses.length;
    this.stats.cache.stale += stale;
    const cs = req.spans[req.spans.length - 1]; // this lookup's span: nothing else opens on this request meanwhile
    if (cs) {
      cs.a = hits === req.w ? 'hit' : misses.length === req.w ? 'miss'
        : stale === req.w ? 'stale' : `${hits} hit · ${misses.length} miss · ${stale} stale`;
    }
    if (stale) this.countSplit(req, false, 'stale_read', stale);
    if (hits) this.countSplit(req, true, '', hits);
    req.w = misses.length;
    req.keys = misses;
    if (!misses.length) return this.complete(req, true);
    req.fills = n; // misses fill this cache when the source answers
    this.forward(req, n);
  }

  /** Read: index probes when an index covers the query, otherwise a scan of the whole table. */
  coveredShare(n) { return Math.min(1, n.cfg.indexCount / 3); } // n indexes cover n of 3 query shapes

  dbRead(req, n) {
    const d = this.stats.db, w = req.w;
    const miss = 1 - this.poolHit(n), per = 1000 / n.cfg.iops;
    const cov = this.coveredShare(n) * MODEL.indexableShare;
    d.idxReads += cov * w;
    d.scanReads += (1 - cov) * w;
    d.poolHit += (1 - miss) * w;
    d.poolMiss += miss * w;
    const probes = cov * MODEL.probesPerIndexRead * miss * w * per;
    const scan = (1 - cov) * miss * this.sc.datasetMb * MODEL.scanIoMsPerMb * w;
    this.ioList(req, n, [probes + scan], () => this.complete(req, true));
  }

  /** Buffer pool hit ratio for database pages. */
  poolHit(n) { return zipfHit(n.cfg.memMb * 0.6 * 128, this.pagesDS, this.skew); }

  // --- Writes are transactions. Each takes exclusive locks on its keys in order, holds them through the
  // --- commit, and releases them at commit. A transaction that waits on a lock keeps its connection.

  acquireNext(req, n) {
    const tx = req.txn;
    while (tx.i < tx.keys.length) {
      const key = tx.keys[tx.i];
      let L = n.locks.get(key);
      if (!L) { L = { holder: null, queue: [] }; n.locks.set(key, L); }
      if (L.holder === req) { tx.i++; continue; }
      if (!L.holder) { L.holder = req; tx.held.push(key); tx.i++; continue; }
      L.queue.push(req);
      req.blockedOn = { n, key };
      this.stats.lockWaits += req.w;
      req.lockSpan = this.openSpan(req, 'lock_wait', n.id);
      req.lockSpan.a = `key ${key}`;
      return;
    }
    const cost = (MODEL.writeCpuBaseMs + MODEL.writeCpuPerIndexMs * n.cfg.indexCount) * req.w;
    this.work(req, n, cost, () => this.dbWrite(req, n));
  }

  /** Hand a released lock to the next live waiter, if any. */
  grantNext(n, key) {
    const L = n.locks.get(key);
    if (!L) return;
    L.holder = null;
    while (L.queue.length) {
      const w = L.queue.shift();
      if (w.stopped) continue;
      L.holder = w;
      w.blockedOn = null;
      this.closeSpan(w.lockSpan);
      w.txn.held.push(key);
      w.txn.i++;
      this.acquireNext(w, w.txn.node);
      break;
    }
    if (!L.holder && !L.queue.length) n.locks.delete(key);
  }

  releaseLocks(req) {
    if (req.blockedOn) {
      const { n, key } = req.blockedOn;
      const L = n.locks.get(key);
      if (L) { const i = L.queue.indexOf(req); if (i >= 0) L.queue.splice(i, 1); }
      this.closeSpan(req.lockSpan);
      req.blockedOn = null;
    }
    const tx = req.txn;
    if (!tx) return;
    const keys = tx.held;
    tx.held = [];
    for (const key of keys) this.grantNext(tx.node, key);
  }

  /** Write: the commit waits in line for the next log flush. One flush serves every commit waiting at that moment. */
  dbWrite(req, n) {
    this.stats.db.idxWrites += MODEL.indexTouchPerIndex * n.cfg.indexCount * req.w;
    req.walSpan = this.openSpan(req, 'disk', n.id);
    req.walSpan.a = 'group commit';
    n.wal.push(req);
    if (!n.walBusy) this.startFlush(n);
  }

  /** One WAL fsync on the disk queue, covering every commit that is waiting now (group commit). */
  startFlush(n) {
    n.walBusy = true;
    const batch = n.wal.splice(0);
    this.stats.db.walFsync++;
    const flush = { id: 0, w: 0, aborted: false, stopped: false, spans: [], held: [] }; // a flush is not a request
    n.disk.push({ rem: MODEL.walFsyncMs, req: flush, then: () => {
      n.walBusy = false;
      for (const r of batch) { this.closeSpan(r.walSpan); this.pageWrite(r, n); }
      if (n.wal.length) this.startFlush(n);
    } });
  }

  /** After the log is durable, the data page and index pages are written on a buffer-pool miss. */
  pageWrite(req, n) {
    const d = this.stats.db, w = req.w;
    const miss = 1 - this.poolHit(n), per = 1000 / n.cfg.iops;
    const idxTouch = MODEL.indexTouchPerIndex * n.cfg.indexCount;
    d.poolHit += (1 - miss) * w;
    d.poolMiss += miss * w;
    this.ioList(req, n, [(1 + idxTouch) * miss * w * per], () => this.commitWrite(req, n));
  }

  /** A commit bumps each key's version, so cached copies become stale. Invalidating caches hear about it later. */
  commitWrite(req, n) {
    for (const key of req.keys) {
      this.keyVersion.set(key, (this.keyVersion.get(key) || 0) + 1);
      for (const c of this.g.nodes.values()) {
        if (c.kind === 'cache' && c.cfg.invalidateOnWrite) {
          this.schedule(c.cfg.invalidateLagMs ?? 0, () => c.store.delete(key)); // 0: deleted before the write is acknowledged
        }
      }
    }
    this.complete(req, true);
  }

  /** Lock cycles: each waiting transaction waits on one key, so the wait-for graph is a set of chains. */
  detectDeadlocks() {
    let any = false;
    for (const r of this.active) if (r.blockedOn) { any = true; break; }
    if (!any) return;
    const state = new Map(); // 1 = on the current chain, 2 = finished
    for (const start of this.active) {
      if (!start.blockedOn || state.has(start)) continue;
      const path = [];
      let cur = start;
      while (cur && cur.blockedOn && !state.has(cur)) {
        state.set(cur, 1);
        path.push(cur);
        const L = cur.blockedOn.n.locks.get(cur.blockedOn.key);
        cur = L && L.holder && L.holder !== cur ? L.holder : null;
      }
      if (cur && state.get(cur) === 1) {
        const cycle = path.slice(path.indexOf(cur));
        const victim = cycle.reduce((a, b) => (b.t0 > a.t0 ? b : a)); // youngest transaction is aborted
        this.stats.deadlocks += victim.w;
        this.complete(victim, false, 'deadlock');
      }
      for (const p of path) state.set(p, 2);
    }
  }

  ioList(req, n, list, then) {
    if (!list.length) return then();
    const sp = this.openSpan(req, 'disk', n.id);
    n.disk.push({ rem: list[0], req, then: () => { this.closeSpan(sp); this.ioList(req, n, list.slice(1), then); } });
  }

  memCharge(kind, req) {
    const w = req.w;
    const mb = ((req.bytes + req.respBytes) * 2 * w) / 1048576; // payload copies, whole packet
    if (kind === 'service') return 0.5 * w + mb; // worker threads, one per real request
    if (kind === 'db') return 0.1 * w + (req.respBytes * 2 * w) / 1048576;
    return 0.05 * w + mb * 0.5;
  }

  /** CPU work of a packet, in core-milliseconds. The packet can use up to w cores at once. */
  work(req, n, cpuMs, then) {
    const sp = this.openSpan(req, 'cpu', n.id);
    n.cpu.push({ rem: cpuMs, par: req.w, req, then: () => { this.closeSpan(sp); then(); } });
  }

  hold(req, n, mem) {
    const slots = this.slotsFor(n, req);
    n.inUse += slots; n.memUsed += mem;
    req.held.push({ n, mem, slots });
  }

  releaseAll(req) {
    const touched = [];
    for (const h of req.held) { h.n.inUse -= h.slots; h.n.memUsed -= h.mem; touched.push(h.n); }
    req.held = [];
    for (const n of touched) this.drainWait(n);
  }

  drainWait(n) {
    while (n.waitQ.length) {
      const w = n.waitQ[0];
      if (w.stopped) { n.waitQ.shift(); n.waitW -= w.w; continue; } // abandoned while waiting
      if (n.inUse + this.slotsFor(n, w) > n.cfg.maxConn) break;
      n.waitQ.shift();
      n.waitW -= w.w;
      this.closeSpan(w.waitSpan);
      if (this.sc.deadlineAware && this.t >= w.deadline) { this.complete(w, false, 'deadline_exceeded'); continue; }
      this.hold(w, n, this.memCharge(n.kind, w));
      this.proceed(w, n);
    }
  }

  runNet(dt) {
    const net = this.net;
    if (!net.length) return;
    let ready = null, w = 0;
    for (let i = 0; i < net.length; i++) {
      const k = net[i];
      k.rem -= dt;
      if (k.rem <= 0) (ready || (ready = [])).push(k);
      else net[w++] = k;
    }
    net.length = w;
    if (ready) for (const a of ready) a.then();
  }

  /** Processor sharing with water-filling: each task gets an equal share of the cores, up to its parallelism. */
  runCpu(dt) {
    for (const n of this.g.nodes.values()) {
      if (!n.cpu.length) continue;
      this.stats.peak.cpuQ = Math.max(this.stats.peak.cpuQ, n.cpu.length);
      const p = n.memUsed / n.cfg.memMb;
      const gc = p > 0.85 ? Math.min(0.85, (p - 0.85) * 5) : 0;
      this.stats.peak.gc = Math.max(this.stats.peak.gc, gc);
      const tasks = n.cpu.filter(t => !t.req.aborted); // abandoned work is dropped; zombie work still runs
      let remaining = n.cfg.cores * (1 - gc);
      const order = tasks.slice().sort((a, b) => a.par - b.par);
      order.forEach((t, i) => {
        const share = remaining / (order.length - i);
        t.alloc = Math.min(t.par, share);
        remaining -= t.alloc;
      });
      const finished = [];
      for (const t of tasks) {
        const used = Math.min(t.rem, t.alloc * dt);
        t.rem -= used;
        n.busy += used; // measured core-milliseconds
        if (t.rem <= 1e-9) finished.push(t);
      }
      n.cpu = tasks.filter(t => t.rem > 1e-9);
      for (const t of finished) t.then();
    }
  }

  runDisk(dt) {
    for (const n of this.g.nodes.values()) {
      if (!n.disk.length) continue;
      this.stats.peak.diskQ = Math.max(this.stats.peak.diskQ, n.disk.length);
      let cap = dt;
      while (cap > 1e-9 && n.disk.length) {
        const h = n.disk[0];
        if (h.req.aborted) { n.disk.shift(); continue; }
        const use = Math.min(h.rem, cap);
        h.rem -= use;
        cap -= use;
        n.diskBusy += use;
        if (h.rem > 1e-9) break;
        n.disk.shift();
        h.then();
      }
    }
  }

  runNic(dt) {
    for (const n of this.g.nodes.values()) {
      if (!n.nic.length) continue;
      this.stats.peak.nicQ = Math.max(this.stats.peak.nicQ, n.nic.length);
      let cap = dt;
      while (cap > 1e-9 && n.nic.length) {
        const h = n.nic[0];
        if (h.req.aborted && !h.keep) { n.nic.shift(); continue; }
        const use = Math.min(h.rem, cap);
        h.rem -= use;
        cap -= use;
        n.nicBusy += use;
        if (h.rem > 1e-9) break;
        n.nic.shift();
        h.then();
      }
    }
  }

  runQueues(dt) {
    for (const n of this.g.nodes.values()) {
      if (n.kind !== 'queue' || !n.queue.length) continue;
      n.drainAcc += n.cfg.workers * dt * MODEL.queueDrainReqPerWorkerMs; // budget in requests
      while (n.queue.length && n.drainAcc >= n.queue[0].w) {
        const r = n.queue.shift();
        n.drainAcc -= r.w;
        n.queueW -= r.w;
        if (r.aborted) continue;
        if (this.sc.deadlineAware && this.t >= r.deadline) { this.complete(r, false, 'deadline_exceeded'); continue; }
        this.forward(r, n);
      }
      if (!n.queue.length) { n.drainAcc = 0; n.queueW = 0; }
    }
  }

  /**
   * The server is done with a packet. Its connections and memory are freed and it goes back to the client,
   * unless the client has already given up (then the work was wasted) or the packet was cancelled.
   */
  complete(req, ok, reason) {
    if (req.stopped) return;
    req.stopped = true;
    this.releaseAll(req);
    this.releaseLocks(req);
    if (req.aborted) { this.active.delete(req); return; } // a cancelled packet has no response to send
    if (ok && req.fills) this.applyFills(req);
    if (ok && req.clientGone) this.stats.wasted += req.w;
    const at = req.at || ENTRY_POS;
    // Spans still open when the request ends were cut short (timeout, rejection or stale read).
    for (const sp of req.spans) if (sp.e < 0) { sp.e = this.t; sp.st = sp.st || 'cut'; }
    const rsp = this.openSpan(req, 'response', at === ENTRY_POS ? ENTRY : at.id);
    const back = () => this.net.push({
      rem: WAN_HALF_MS, total: WAN_HALF_MS, req, from: at, to: ENTRY_POS, ret: true,
      then: () => { this.closeSpan(rsp); this.settle(req, ok, reason); },
    });
    // The response leaves the last node's uplink first, then travels back to the client.
    if (at === ENTRY_POS) back();
    else this.nicSend(at, req, req.respBytes, true, back);
  }

  /** Misses that came back from the source fill the cache, as long as the cache has room. */
  applyFills(req) {
    const n = req.fills;
    const cap = Math.max(1, Math.round(n.cfg.cacheMb * MODEL.cacheItemsPerMb));
    for (const key of req.keys) {
      n.store.delete(key);
      const v = this.keyVersion.get(key) || 0;
      if (this.exists(key)) n.store.set(key, { v, fillT: this.t });
      else if (n.cfg.negTtlSec > 0) n.store.set(key, { v, fillT: this.t, neg: true }); // cache "not found" too
      else continue; // a miss is not cached
      while (n.store.size > cap) n.store.delete(n.store.keys().next().value); // evict the least recently used
    }
  }

  /** Client-side outcome of one attempt. Retries it if it can, otherwise counts it once. */
  settle(req, ok, reason) {
    if (req.settled) return;
    req.settled = true;
    this.active.delete(req); // the response has reached the client (or the client gave up)
    if (ok && this.t > req.deadline) { ok = false; reason = 'timeout'; } // answered after the client gave up
    this.keepTrace(req, ok, reason);
    if (!ok && RETRYABLE.has(reason) && req.attempt <= (this.sc.retries ?? 0)) {
      this.stats.retries += req.w;
      const delay = (this.sc.retryBackoffMs ?? 100) * Math.pow(2, req.attempt - 1) * (0.5 + this.streams.retries());
      this.schedule(delay, () => this.launch(req));
      return;
    }
    this.countOutcome(req.type, (req.root || req).t0, ok, reason, req.w, req.at);
  }

  launch(old) {
    const r = this.newPacket(old.type, old.w, old.root || old, old.attempt + 1);
    r.keys = old.keys.slice();
    r.bytes = old.bytes; r.respBytes = old.respBytes; r.cpuMs = old.cpuMs;
    this.startRequest(r);
  }

  /** Requests that reached an outcome inside a packet, without ending the packet (cache splits). */
  countSplit(req, ok, reason, w) {
    if (w > 0) this.countOutcome(req.type, (req.root || req).t0, ok, reason, w, req.at);
  }

  countOutcome(type, t0, ok, reason, w, at) {
    if (w <= 0) return;
    const b = this.stats.byType[type];
    if (ok) { b.ok += w; this.stats.ok += w; } else {
      b.fail += w; this.stats.fail += w;
      if (reason) this.stats.reasons[reason] = (this.stats.reasons[reason] || 0) + w;
    }
    this.stats.lat.push({ t: this.t, ms: this.t - t0, w });
    this.emit('record', { type, ok, reason, at, w });
  }

  /** The client gives up on an attempt at its deadline. The server may keep working on it (zombie work). */
  sweep() {
    for (const r of [...this.active]) {
      if (!r.settled && this.t >= r.deadline) {
        r.clientGone = true;
        this.settle(r, false, r.held.length > 1 ? 'dependency_timeout' : 'timeout');
        if (this.sc.cancelOnTimeout) { r.aborted = true; this.complete(r, false, 'cancelled'); }
      }
    }
  }

  openSpan(req, name, node, from) {
    const sp = { n: name, node, from: from ?? null, s: this.t, e: -1, a: '', st: '' };
    req.spans.push(sp);
    return sp;
  }

  closeSpan(sp, st) {
    if (sp && sp.e < 0) { sp.e = this.t; if (st) sp.st = st; }
  }

  /** Decide whether a finished attempt's trace is kept. Everything else is dropped with the request. */
  keepTrace(req, ok, reason) {
    const lat = this.t - req.t0;
    this.traces.seen++;
    const bucket = !ok ? 'fail' : lat > (this.sc.maxP95 || 500) ? 'slow' : req.head ? 'ok' : null;
    if (!bucket) return;
    const t0 = req.t0;
    const label = id => (id === ENTRY ? 'client' : `${this.g.nodes.get(id)?.kind || 'node'} #${id}`);
    const spans = req.spans.map(sp => ({
      n: sp.n, at: label(sp.node), from: sp.from == null ? '' : label(sp.from),
      s: Math.round((sp.s - t0) * 10) / 10, e: Math.round(((sp.e < 0 ? this.t : sp.e) - t0) * 10) / 10,
      a: sp.a, st: sp.st,
    }));
    const tr = { id: req.id, type: req.type, ok, reason: reason || '', lat: Math.round(lat * 10) / 10, t0: Math.round(t0), spans, bucket };
    const list = this.traces[bucket];
    list.push(tr);
    if (list.length > this.traceCaps[bucket]) list.shift();
    this.traces.kept++;
  }

  /** Approximate memory held by kept traces (about 90 bytes per span, 120 per trace). */
  traceKb() {
    let spans = 0, n = 0;
    for (const k of ['fail', 'slow', 'ok']) for (const t of this.traces[k]) { spans += t.spans.length; n++; }
    return (spans * 90 + n * 120) / 1024;
  }

  inFlightSpans() {
    let n = 0;
    for (const r of this.active) n += r.spans.length;
    return n;
  }

  sizesFor(type) {
    const z = SIZE[type], r = this.streams.sizes;
    const lognorm = (median, sigma) => median * Math.exp(sigma * gaussFrom(r));
    return {
      bytes: lognorm(z.req * 1024, 1.0),
      respBytes: lognorm(z.resp * 1024, z.sigma),
      cpuMs: type === 'cpu' ? lognorm(MODEL.cpuJobMedianMs, MODEL.cpuJobSigma) : 0,
    };
  }
}
