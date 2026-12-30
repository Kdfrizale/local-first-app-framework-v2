// The request simulation on the event loop. No DOM here: it runs in a worker or under Node.
// What it models and what it only approximates: README.md.
import { ENTRY, ENTRY_POS, REQ_TYPES, PREFER, defaultCfg, baseMemMb, memNow, resetRuntime, MEMORY } from './model.js';
import { Loop } from './loop.js';
import { SharedCpu, FifoServer, Deque } from './stations.js';
import { Network } from './net.js';
import { Wire } from './wire.js';
import { stream, gauss, gammaSample, exponential, zipfSample, zipfHit } from './random.js';
import { spikeMult, expected, timeFor } from './arrivals.js';
import { Calls } from './calls.js';
import { RetryBudget, Throttle, backoff, ASSUMED } from './overload.js';
import { RETRYABLE, ANSWERED } from './reasons.js';
import { Data } from './data.js';

export { mulberry32, gammaSample, zipfTable, zipfHit, zipfSample } from './random.js';

export const VIS_HOP_MS = 240; // how long a hop is drawn, in playback time (display only, not timing)
const ERROR_PROPAGATION_MS = 2; // a failure found downstream reaches the caller this long later
const REPORT_MS = 0.25; // a worker's word back to its queue
const DRAIN_POLL_MS = 20; // how often a draining node checks whether it is idle
const DEFAULT_TIMEOUT_MS = 1500; // the client's patience for one attempt
const VERDICT_MS = 10_000; // the latency limit is judged over the last this-long of a run
const us = (ms) => Math.round(ms * 1000);

/** Every cost and rate in the model. */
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
  cacheItemsPerMb: MEMORY.itemsPerMb,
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

/** The k-th smallest (from 0) of the first n numbers, found without sorting them all. Reorders them. */
export function select(xs, n, k) {
  let lo = 0, hi = n - 1;
  while (lo < hi) {
    const a = xs[lo], b = xs[(lo + hi) >> 1], c = xs[hi];
    const pivot = a < b ? (b < c ? b : a < c ? c : a) : (a < c ? a : b < c ? c : b); // the middle of three
    let i = lo, j = hi;
    while (i <= j) {
      while (xs[i] < pivot) i++;
      while (xs[j] > pivot) j--;
      if (i <= j) { const t = xs[i]; xs[i++] = xs[j]; xs[j--] = t; }
    }
    if (k <= j) hi = j;
    else if (k >= i) lo = i;
    else break; // between the two parts: equal to the pivot
  }
  return xs[k];
}

export class Sim {
  constructor(g, sc, seed = 1) {
    if (sc.batch > 1) throw new Error('batching is not supported: every request is simulated');
    this.g = g; this.seed = seed; this.nextId = 1;
    this.loop = new Loop();
    this.active = new Set(); // attempts the client is still waiting for
    this.live = new Set(); // attempts some server is still working on
    this.blocked = new Set(); // transactions waiting for a row lock
    this.deadlockCheck = null;
    this.deadlines = new Deque(); // attempts in the order their clients will give up
    this.deadlineEv = null;
    this.listeners = {};
    this.visRate = 1; // share of requests drawn on screen (display only)
    this.rng = {};
    for (const name of ['keys', 'sizes', 'routing', 'retries', 'display', 'calls', 'throttle', 'users', 'data']) this.rng[name] = stream(seed, name);
    const byType = {};
    for (const t of REQ_TYPES) byType[t] = { ok: 0, fail: 0 };
    this.stats = {
      ok: 0, fail: 0, byType, reasons: {}, lat: [],
      retries: 0, wasted: 0, deadlocks: 0, lockWaits: 0,
      peak: { gc: 0, diskQ: 0, cpuQ: 0, nicQ: 0 },
      cache: { hit: 0, miss: 0, stale: 0, neg: 0 },
      db: { idxReads: 0, scanReads: 0, poolHit: 0, poolMiss: 0, idxWrites: 0, walFsync: 0 },
      net: { bytes: 0 },
      overload: { calls: 0, callRetries: 0, budgetRefused: 0, opened: 0, circuitRefused: 0, throttled: 0, shed: 0, reclicks: 0 },
    };
    this.calls = new Calls(this);
    this.budget = null; // the clients' retry budget and throttle, when the scenario has them
    this.throttle = null;
    this.net = new Network(this.loop, this.stats.net);
    for (const n of g.nodes.values()) this.resetNode(n);
    // Replicas, failover, shards, shared fetches and acknowledged queues (data.js), only when asked for.
    this.data = Data.needed(g, sc) ? new Data(this, MODEL.walFsyncMs) : null;
    // With `sc.net` set, requests travel over connections (wire.js). Without it, over fixed delays (net.js).
    this.wire = sc.net ? new Wire(this, sc.net) : null;
    // A handshake can use a CPU before anything has taken memory, so memory pressure counts from the start.
    if (this.wire) for (const n of g.nodes.values()) this.pressure(n);
    this._sc = sc;
    this.skew = sc.skew ?? MODEL.zipfExponent; // Zipf exponent of key popularity
    this.keySpace = Math.max(1, Math.round(sc.keySpace ?? sc.workingSetMb * MODEL.cacheItemsPerMb));
    this.pagesDS = Math.max(1, sc.datasetMb * 1024 / 8); // 8 KB database pages
    this.timeoutMs = sc.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.keysPerWrite = sc.keysPerWrite ?? 1;
    this.keyVersion = new Map(); // key -> number of committed writes
    // Traces: every failure, every success over the latency target, and 1 in 500 other successes.
    this.traces = { fail: [], slow: [], ok: [], seen: 0, kept: 0 };
    this.traceCaps = { fail: 60, slow: 40, ok: 20 };
    this.p95Room = new Float64Array(0); // scratch space for p95()
    this.headEvery = 500;
    if (sc.prewarm) this.prewarm();
    this.ruleOn = Object.fromEntries((sc.rules || []).map((r) => [r.id, true]));
    for (const ev of sc.events || []) this.scheduleEvent(ev);
    this.arr = {};
    this.planArrivals(sc);
  }

  /* ---------- clock and observers ---------- */

  get t() { return this.loop.now / 1000; } // ms
  get events() { return this.loop.processed; }
  on(name, fn) { (this.listeners[name] ||= []).push(fn); return this; }
  emit(name, ...args) { const L = this.listeners[name]; if (L) for (const f of L) f(...args); }
  schedule(delayMs, fn) { return this.loop.after(us(delayMs), fn); }

  /** Advance dt ms of simulated time. How a run is cut into steps does not change what happens in it. */
  step(dt) {
    this.loop.runUntil(this.loop.now + us(dt));
    for (const n of this.g.nodes.values()) {
      this.pressure(n); // picks up a size change made between steps
      n.busy = n.cpu.busyUs() / 1000; // core-ms of work done
      n.diskBusy = n.disk.busyUs() / 1000;
      n.nicBusy = n.nic.busyUs() / 1000;
    }
  }

  /* ---------- traffic ---------- */

  /** Assign a new scenario object to change the traffic while running. */
  get sc() { return this._sc; }
  set sc(next) {
    const old = this._sc, now = this.t / 1000;
    for (const type in this.arr) {
      const a = this.arr[type];
      this.loop.cancel(a.ev);
      const rps = old.baseRps * (old.mix[type] || 0);
      if (now > a.from) { a.need = Math.max(0, a.need - expected(old, rps, a.from, now)); a.from = now; }
    }
    this._sc = next;
    // A changed setting starts its record again.
    if (next.retryBudget !== old.retryBudget || next.retryBudgetBurst !== old.retryBudgetBurst) this.budget = null;
    if (next.throttle !== old.throttle) this.throttle = null;
    this.planArrivals(next);
  }
  currentRps() { return this.sc.baseRps * spikeMult(this.sc, this.t / 1000); }

  /** One renewal process per request type, each with its own random stream. */
  planArrivals(sc) {
    for (const type of REQ_TYPES) {
      let a = this.arr[type];
      if (!a) {
        if (!(sc.mix[type] > 0)) continue;
        const rng = stream(this.seed, 'arrivals:' + type);
        a = this.arr[type] = { rng, from: this.t / 1000, need: this.gap(rng), ev: null };
      }
      this.nextArrival(type, a);
    }
  }
  gap(rng) { const shape = this.sc.arrivalShape ?? 1; return gammaSample(shape, rng) / shape; } // mean 1
  nextArrival(type, a) {
    const at = timeFor(this.sc, this.sc.baseRps * (this.sc.mix[type] || 0), a.from, a.need);
    a.ev = this.loop.at(at * 1e6, () => {
      a.from = at; // the exact time, so rounding to µs never accumulates
      a.need = this.gap(a.rng);
      this.nextArrival(type, a);
      this.startRequest(this.newRequest(type));
    });
  }

  /** One attempt. A retry copies `old`, so retries never shift the keys or sizes of later requests. */
  newRequest(type, old = null) {
    const id = this.nextId++;
    const req = {
      id, type, t0: this.t, attempt: old ? old.attempt + 1 : 1, root: old ? old.root || old : null,
      deadline: this.t + this.timeoutMs, due: this.loop.now + us(this.timeoutMs),
      held: [], visited: [], spans: [], published: false, memory: null, head: id % this.headEvery === 0,
      vis: this.rng.display() < this.visRate,
      stopped: false, aborted: false, settled: false, clientGone: false,
      job: null, jobAt: null, blockedOn: null, lockSpan: null, waitSpan: null, txn: null, fills: null, at: undefined, prev: undefined,
      bytes: 0, respBytes: 0, cpuMs: 0, keys: null,
      user: null, path: null,
      clicks: 0, patienceEv: null, shedEv: null, thr: 0, // overload: see overload.js and calls.js
      msg: null, dedupe: false, applied: false, stores: null, logged: null, passedOn: false, flight: null, gen: undefined, missAt: 0, readV: undefined, // data.js
      parent: null, child: null, caller: null, target: null, tries: 0, lastTarget: null, retryEv: null, callSpan: null, timer: null, probe: false,
    };
    if (this.wire) { req.user = old ? old.user : this.wire.pickUser(); req.path = []; }
    if (old) { req.clicks = old.clicks; req.thr = old.thr; } // the same user, on the same program
    if (old) { req.bytes = old.bytes; req.respBytes = old.respBytes; req.cpuMs = old.cpuMs; req.keys = old.keys.slice(); }
    else { this.drawSizes(req); req.keys = this.drawKeys(type); }
    return req;
  }

  drawSizes(req) {
    const type = req.type, z = SIZE[type], r = this.rng.sizes;
    const lognorm = (median, sigma) => median * Math.exp(sigma * gauss(r));
    req.bytes = lognorm(z.req * 1024, 1.0);
    req.respBytes = lognorm(z.resp * 1024, z.sigma);
    if (type === 'cpu') {
      const job = this.sc.cpuJob; // { dist: 'det' | 'exp', meanMs }: a known distribution, used by the theory tests
      req.cpuMs = !job ? lognorm(MODEL.cpuJobMedianMs, MODEL.cpuJobSigma)
        : job.dist === 'det' ? job.meanMs
        : job.dist === 'exp' ? exponential(job.meanMs, r)
        : lognorm(job.meanMs * Math.exp(-(job.sigma ** 2) / 2), job.sigma);
    }
    // Fixed sizes for tests. The draws above still happen, so nothing else shifts.
    if (this.sc.sizes) { req.bytes = this.sc.sizes.reqBytes ?? req.bytes; req.respBytes = this.sc.sizes.respBytes ?? req.respBytes; }
  }

  /** Reads touch one key. Writes touch keysPerWrite keys in the order the scenario sets. */
  drawKeys(type) {
    const n = type === 'write' ? this.keysPerWrite : 1, ks = [];
    for (let i = 0; i < n; i++) ks.push(zipfSample(this.rng.keys(), this.keySpace, this.skew));
    if (type === 'write' && this.sc.lockOrder === 'sorted') ks.sort((a, b) => a - b);
    return ks;
  }

  startRequest(req) {
    this.active.add(req);
    this.live.add(req);
    this.deadlines.push(req); // same patience for all, so the line is already in order
    this.deadlineEv ||= this.loop.at(this.deadlines.peek().due, this.onDeadline);
    this.emit('send', req);
    const sc = this.sc;
    if (sc.retryBudget != null && req.attempt === 1 && !req.clicks) (this.budget ||= new RetryBudget(sc.retryBudget, sc.retryBudgetBurst)).deposit();
    if (sc.throttle) this.throttle ||= new Throttle(sc.throttle, this.rng.throttle, ASSUMED.throttleClients);
    if (sc.throttle && req.attempt === 1 && !req.clicks) req.thr = this.throttle.pick();
    if (sc.throttle && this.throttle.refuses(this.t, req.thr)) {
      this.stats.overload.throttled++;
      this.live.delete(req);
      return this.settle(req, false, 'throttled'); // never sent
    }
    const im = sc.impatience;
    if (im && req.clicks < (im.max ?? 1) && im.afterMs < this.timeoutMs && this.rng.users() < (im.chance ?? 1))
      req.patienceEv = this.schedule(im.afterMs, () => this.reclick(req));
    if (this.wire) return this.wire.enter(req);
    const cands = this.targetsFor(ENTRY, req);
    if (!cands.length) return this.complete(req, false, this.noHealthy ? 'no_healthy_target' : 'incomplete_path');
    this.hop(req, null, this.choose(null, cands));
  }

  /** The client gives up at its deadline. The server may keep working (wasted work) unless told to cancel. */
  onDeadline = () => {
    this.deadlineEv = null;
    const q = this.deadlines;
    while (q.length && (q.peek().settled || q.peek().due <= this.loop.now)) {
      const req = q.shift();
      if (!req.settled) this.expire(req);
    }
    if (q.length) this.deadlineEv ||= this.loop.at(q.peek().due, this.onDeadline);
  };
  expire(req) {
    req.clientGone = true;
    this.settle(req, false, req.held.length > 1 || req.child ? 'dependency_timeout' : 'timeout');
    this.abandon(req);
  }

  /** A user who has waited long enough presses again: the old attempt is given up and a new one sent. */
  reclick(req) {
    if (req.settled) return;
    req.settled = true;
    req.clientGone = true;
    this.active.delete(req);
    this.stats.overload.reclicks++;
    this.throttle?.answered(this.t, false, req.thr); // given up on: not accepted
    const again = this.newRequest(req.type, req);
    again.attempt = req.attempt; // a click is not one of the client's retries
    again.clicks = req.clicks + 1;
    this.abandon(req);
    this.startRequest(again);
  }

  /** The client no longer wants an attempt: cancel the work, or only let go of the connection. */
  abandon(req) {
    // Without cancelling, or when the answer is already on its way back, only the connection is affected.
    if (this.wire && (!this.sc.cancelOnTimeout || req.stopped)) return this.wire.giveUp(req);
    if (this.sc.cancelOnTimeout) {
      req.aborted = true;
      this.cancelJob(req);
      this.complete(req, false, 'cancelled');
    }
  }

  /** Drop whatever a request is waiting for: a message, CPU time, a disk operation or a turn in line. */
  cancelJob(req) {
    if (req.job) req.jobAt.remove(req.job);
    req.job = null;
    this.loop.cancel(req.shedEv);
  }

  /* ---------- routing ---------- */

  targetsFor(fromId, req) {
    if (this.data) return this.data.targets(fromId, req);
    const all = [];
    let hidden = 0;
    for (const e of this.g.edges) {
      if (e.from !== fromId) continue;
      const n = this.g.nodes.get(e.to);
      if (!n || req.visited.includes(n.id)) continue;
      if (n.lbDown || n.draining) hidden++; else all.push(n); // no new traffic to a node marked down or draining
    }
    this.noHealthy = !all.length && hidden > 0;
    for (const k of PREFER[req.type]) {
      const pref = all.filter((n) => n.kind === k);
      if (pref.length) return pref;
    }
    return all;
  }

  choose(from, c) {
    if (c.length === 1) return c[0];
    const algo = from && from.kind === 'lb' ? from.cfg.lbAlgo : 'least_load';
    if (algo === 'round_robin' && from) { from.rr = (from.rr + 1) % c.length; return c[from.rr]; }
    if (algo === 'random') return c[Math.floor(this.rng.routing() * c.length)];
    const score = (n) => (algo === 'least_conn' ? this.connLoad(n) : this.fullLoad(n));
    return c.reduce((best, n) => (score(n) < score(best) ? n : best));
  }
  connLoad(n) {
    if (n.kind === 'queue') return n.queue.length / Math.max(1, n.cfg.queueMax);
    return n.inUse / Math.max(1, n.cfg.maxConn);
  }
  fullLoad(n) {
    return this.connLoad(n) + (n.cpu.length / Math.max(1, n.cfg.cores)) * 0.5 + (n.waitQ.length / Math.max(1, n.cfg.backlog)) * 0.5;
  }

  forward(req, from) {
    if (from.cfg.call && from.kind !== 'queue') return this.calls.start(req, from);
    const cands = this.targetsFor(from.id, req);
    if (!cands.length) return this.complete(req, false, this.noHealthy ? 'no_healthy_target' : 'incomplete_path');
    this.hop(req, from, this.choose(from, cands));
  }

  /** One message from a client (a = null) or a node to node b. */
  hop(req, a, b) {
    if (req.aborted) return;
    this.emit('hop', req, a || ENTRY_POS, b);
    req.prev = a || ENTRY_POS; // so a failure can travel back
    // A request already failed (its caller died) can still finish a piece of work here: it goes no further.
    if (this.wire) { if (!req.stopped) this.wire.request(req, a, b); return; }
    const sp = this.openSpan(req, 'net', b.id, a ? a.id : ENTRY);
    req.jobAt = this.net;
    req.job = this.net.send(a, b, req.bytes, () => {
      req.job = null;
      this.closeSpan(sp);
      this.arrive(req, b);
    });
    if (a) this.stats.peak.nicQ = Math.max(this.stats.peak.nicQ, a.nic.length);
  }

  /* ---------- work on a node ---------- */

  arrive(req, n) {
    if (req.stopped) return;
    if (n.down) return this.complete(req, false, 'node_down'); // connection refused
    if (this.tooLate(req, n)) return this.complete(req, false, 'deadline_exceeded');
    if (!req.visited.includes(n.id)) req.visited.push(n.id);
    req.at = n;
    if (n.kind === 'lb') return this.work(req, n, MODEL.lbCpuMs + (req.bytes / 1024) * MODEL.lbCpuPerKbMs, () => this.forward(req, n));
    if (n.kind === 'queue') {
      if (n.cfg.consume && this.data) return this.data.publish(req, n);
      if (n.queue.length >= n.cfg.queueMax) return this.complete(req, false, 'queue_full');
      for (let r = req; r; r = r.parent) this.releaseAll(r); // nobody up the line keeps a slot for it
      this.wire?.published(req);
      if (req.parent) this.calls.published(req);
      n.queue.push(req);
      this.pressure(n);
      if (!n.drainEv) this.drainQueue(n, this.loop.now);
      return;
    }
    const mem = this.memCharge(n.kind, req);
    if (memNow(n) + mem > n.cfg.memMb) return this.complete(req, false, 'oom');
    if (n.inUse >= this.limit(n)) {
      const shed = n.cfg.shed;
      // Refuse the less important early, so there is room for the rest.
      if (shed && n.waitQ.length >= (shed[this.sc.priority?.[req.type] ?? 'normal'] ?? Infinity)) return this.shed(req);
      if (n.waitQ.length >= n.cfg.backlog) return this.complete(req, false, 'connection_limit');
      req.waitSpan = this.openSpan(req, 'conn_wait', n.id);
      n.waitQ.push(req);
      n.waitW = n.waitQ.length;
      this.pressure(n); // waiting takes memory too
      if (shed?.waitMs != null) req.shedEv = this.schedule(shed.waitMs, () => {
        if (!n.waitQ.remove(req)) return;
        n.waitW = n.waitQ.length;
        this.pressure(n);
        this.closeSpan(req.waitSpan);
        this.shed(req);
      });
      return;
    }
    this.hold(req, n, mem);
    this.proceed(req, n);
  }

  /** Workers take one message every 1 / (workers x rate). `from` is when the last one was taken. */
  drainQueue(n, from) {
    const at = from + 1000 / (n.cfg.workers * MODEL.queueDrainReqPerWorkerMs);
    n.drainEv = this.loop.at(at, () => {
      n.drainEv = null;
      const r = n.queue.shift();
      this.pressure(n);
      if (n.queue.length) this.drainQueue(n, at);
      if (!r || r.aborted) return;
      if (this.sc.deadlineAware && this.t >= r.deadline) return this.complete(r, false, 'deadline_exceeded');
      this.forward(r, n);
    });
  }

  proceed(req, n) {
    switch (n.kind) {
      case 'service': {
        const kb = (req.bytes + req.respBytes) / 1024;
        const cost = req.type === 'cpu' ? req.cpuMs
          : req.type === 'webhook' ? MODEL.webhookCpuMs + kb * MODEL.webhookPerKbMs
          : MODEL.svcCpuMs + kb * MODEL.svcPerKbMs;
        return this.work(req, n, cost + this.ruleCpu(n), () => {
          if (req.type === 'cpu' || req.type === 'webhook') return this.complete(req, true);
          this.forward(req, n);
        });
      }
      case 'cache':
        return this.work(req, n, MODEL.cacheCpuMs + (req.bytes / 1024) * MODEL.cachePerKbMs, () => this.cacheStep(req, n));
      case 'db': {
        if (req.type === 'cpu' || req.type === 'webhook') return this.work(req, n, MODEL.dbReadCpuMs, () => this.forward(req, n));
        if (req.type === 'write') {
          if (!req.txn) req.txn = { keys: req.keys, i: 0, held: [], node: n };
          return this.acquireNext(req, n);
        }
        const cov = this.coveredShare(n) * MODEL.indexableShare;
        return this.work(req, n, MODEL.dbReadCpuMs + (1 - cov) * this.sc.datasetMb * n.share * MODEL.scanCpuMsPerMb, () => this.dbRead(req, n));
      }
      default:
        this.forward(req, n);
    }
  }

  /** With deadlines, a node drops work whose time is up, or too nearly up to finish (`shed.minLeftMs`). */
  tooLate(req, n) { return this.sc.deadlineAware && this.t + (n.cfg.shed?.minLeftMs ?? 0) >= req.deadline; }

  shed(req) {
    this.stats.overload.shed++;
    this.complete(req, false, 'shed');
  }

  /** How many requests a node takes at once: its connections, or less under an adaptive limit. */
  limit(n) {
    const a = n.cfg.adaptive;
    if (!a) return n.cfg.maxConn;
    n.limit ??= a.start ?? 20;
    return Math.min(n.cfg.maxConn, Math.max(a.min ?? 1, Math.floor(n.limit)));
  }
  /**
   * Additive increase, multiplicative decrease, from how long each request held its place: over the
   * target, take a tenth off (once for requests admitted together); under it with the limit in use, add
   * one place for each limit's worth of requests.
   */
  adapt(n, since) {
    const a = n.cfg.adaptive, now = this.t;
    this.limit(n);
    if (now - since > a.targetMs) {
      if (since < n.cutAt) return;
      n.cutAt = now;
      n.limit = Math.max(a.min ?? 1, n.limit * (a.cut ?? 0.9));
    } else if ((n.inUse + 1) * 2 >= n.limit) n.limit = Math.min(n.cfg.maxConn, n.limit + 1 / n.limit);
  }

  /** CPU work in core-ms. One request uses at most one core; the cores are shared equally. */
  work(req, n, cpuMs, then) {
    if (req.aborted) return;
    const sp = this.openSpan(req, 'cpu', n.id);
    const cpu = n.cpu;
    req.jobAt = cpu;
    req.job = cpu.add((cpuMs * 1000) / n.speed, () => { req.job = null; this.closeSpan(sp); then(); });
    this.stats.peak.cpuQ = Math.max(this.stats.peak.cpuQ, cpu.length);
  }

  /** Time on a node's disk, in ms. */
  io(req, n, ms, then) {
    if (req.aborted) return;
    const sp = this.openSpan(req, 'disk', n.id);
    const disk = n.disk;
    req.jobAt = disk;
    req.job = disk.add(us(ms / n.speed), () => { req.job = null; this.closeSpan(sp); then(); });
    this.stats.peak.diskQ = Math.max(this.stats.peak.diskQ, disk.length);
  }

  /** Rules run on every request at a service. A node can carry a cheaper rewrite of them. */
  ruleCpu(n) {
    let base = 0, on = false;
    for (const r of this.sc.rules || []) if (this.ruleOn[r.id] !== false) { base += r.cpuMs; on = true; }
    return on ? n.cfg.ruleCostMs ?? base : 0;
  }

  /* ---------- connections and memory ---------- */

  memCharge(kind, req) {
    const mb = ((req.bytes + req.respBytes) * 2) / 1048576; // payload copies
    if (kind === 'service') return 0.5 + mb; // one worker thread each
    if (kind === 'db') return MEMORY.dbConnMb + (req.respBytes * 2) / 1048576; // the connection's own memory
    return 0.05 + mb * 0.5;
  }

  /** Past 85% of memory, garbage collection takes a share of the cores. */
  pressure(n) {
    const p = memNow(n) / n.cfg.memMb;
    const gc = p > 0.85 ? Math.min(0.85, (p - 0.85) * 5) : 0;
    if (gc > this.stats.peak.gc) this.stats.peak.gc = gc;
    n.cpu.setCores(n.cfg.cores * (1 - gc));
  }

  hold(req, n, mem) {
    n.inUse++;
    n.memUsed += mem;
    req.held.push({ n, mem, since: this.t });
    this.pressure(n);
  }
  releaseHold(h) {
    h.n.inUse--;
    h.n.memUsed -= h.mem;
    this.pressure(h.n);
    if (h.n.cfg.adaptive) this.adapt(h.n, h.since);
  }
  releaseAll(req) {
    const held = req.held;
    if (!held.length) return;
    req.held = [];
    for (const h of held) this.releaseHold(h);
    for (const h of held) this.drainWait(h.n);
  }
  drainWait(n) {
    if (n.down) return; // a crashed node admits nobody
    for (;;) {
      // Newest first under `lifo`: its caller is the most likely to still be waiting.
      const lifo = n.cfg.shed?.lifo, w = lifo ? n.waitQ.last() : n.waitQ.peek();
      if (!w) break;
      if (!w.stopped && n.inUse >= this.limit(n)) break;
      if (lifo) n.waitQ.pop(); else n.waitQ.shift();
      n.waitW = n.waitQ.length;
      this.pressure(n);
      if (w.stopped) continue; // abandoned while waiting
      this.loop.cancel(w.shedEv);
      this.closeSpan(w.waitSpan);
      if (this.tooLate(w, n)) { this.complete(w, false, 'deadline_exceeded'); continue; }
      const mem = this.memCharge(n.kind, w);
      if (memNow(n) + mem > n.cfg.memMb) { this.complete(w, false, 'oom'); continue; } // memory is checked on admission too
      this.hold(w, n, mem);
      this.proceed(w, n);
    }
  }

  /* ---------- cache ---------- */

  prewarm() {
    for (const n of this.g.nodes.values()) {
      if (n.kind !== 'cache') continue;
      const cap = Math.min(this.keySpace, Math.max(1, Math.round(n.cfg.cacheMb * MODEL.cacheItemsPerMb)));
      const firstMissing = this.sc.missingFrom ?? Infinity; // keys that do not exist are never cached as present
      for (let rank = Math.min(cap, firstMissing - 1); rank >= 1; rank--) n.store.set(rank, { v: 0, fillT: 0 }); // rank 1 is freshest
      this.pressure(n);
    }
  }

  /** Keys at or above sc.missingFrom do not exist until something writes them. */
  exists(key) { return key < (this.sc.missingFrom ?? Infinity) || (this.keyVersion.get(key) || 0) > 0; }

  cacheStep(req, n) {
    if (req.type !== 'cache_read') return this.forward(req, n);
    const key = req.keys[0], stats = this.stats.cache;
    const cs = req.spans[req.spans.length - 1]; // this lookup's span
    const e = n.store.get(key);
    const ttlMs = e && (e.neg ? n.cfg.negTtlSec : n.cfg.ttlSec) * 1000;
    if (!e || this.t - e.fillT >= ttlMs) {
      if (e) { n.store.delete(key); this.pressure(n); }
      stats.miss++;
      if (cs) cs.a = 'miss';
      if (this.data?.miss(req, n, key)) return;
      req.fills = n; // the answer from the source fills this cache
      return this.forward(req, n);
    }
    n.store.delete(key); n.store.set(key, e); // newest end: LRU order
    if (n.oldest) this.age(n);
    if (this.data?.early(n, key, e)) {
      stats.miss++;
      if (cs) cs.a = 'early';
      this.data.miss(req, n, key);
      req.fills = n;
      return this.forward(req, n);
    }
    if (e.neg) stats.neg++;
    // A cached "not found" is wrong once the key exists. A cached value is wrong once a newer write committed.
    // Older than the source, or a value the source has since lost in a failover.
    const wrong = e.neg ? this.exists(key) : (this.keyVersion.get(key) || 0) !== e.v;
    if (wrong) stats.stale++; else stats.hit++;
    if (cs) cs.a = wrong ? 'stale' : 'hit';
    this.complete(req, !wrong, wrong ? 'stale_read' : undefined);
  }

  applyFills(req) {
    const n = req.fills, key = req.keys[0];
    const cap = Math.max(1, Math.round(n.cfg.cacheMb * MODEL.cacheItemsPerMb));
    if (this.data && !this.data.mayFill(req, n, key)) return;
    n.store.delete(key);
    if (n.oldest) this.age(n);
    const v = req.readV ?? (this.keyVersion.get(key) || 0); // under data.js, what the source held when read
    if (this.exists(key)) n.store.set(key, { v, fillT: this.t, cost: this.t - req.missAt });
    else if (n.cfg.negTtlSec > 0) n.store.set(key, { v, fillT: this.t, neg: true }); // cache "not found" too
    else return;
    while (n.store.size > cap) n.store.delete(this.oldestKey(n)); // evict the least recently used
    this.pressure(n);
  }

  /**
   * The least recently used key. A Map keeps a gap where an entry was deleted until it tidies itself, so a
   * new iterator walks every gap at the front each time. One kept from the last eviction starts past them.
   */
  oldestKey(n) {
    n.aged = 0;
    const next = n.oldest?.next();
    if (next && !next.done) return next.value;
    n.oldest = n.store.keys();
    return n.oldest.next().value;
  }
  /** A kept iterator holds on to the Map's old tables, so one long unused is dropped. */
  age(n) { if (++n.aged > n.store.size) n.oldest = null; }

  /* ---------- database ---------- */

  coveredShare(n) { return Math.min(1, n.cfg.indexCount / 3); } // n indexes cover n of 3 query shapes
  poolHit(n) { return zipfHit(n.cfg.memMb * 0.6 * 128, this.pagesDS * n.share, this.skew); } // share: a shard holds part

  dbRead(req, n) {
    const d = this.stats.db;
    const miss = 1 - this.poolHit(n), per = 1000 / n.cfg.iops;
    const cov = this.coveredShare(n) * MODEL.indexableShare;
    d.idxReads += cov;
    d.scanReads += 1 - cov;
    d.poolHit += 1 - miss;
    d.poolMiss += miss;
    const probes = cov * MODEL.probesPerIndexRead * miss * per;
    const scan = (1 - cov) * miss * this.sc.datasetMb * n.share * MODEL.scanIoMsPerMb;
    this.io(req, n, probes + scan, () => {
      if (this.data && !this.data.read(req, n)) return this.complete(req, false, 'stale_read');
      this.complete(req, true);
    });
  }

  // Writes are transactions. Each takes exclusive locks on its keys in order, holds them through the
  // commit and releases them at commit. A transaction waiting on a lock keeps its connection.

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
      this.blocked.add(req);
      this.stats.lockWaits++;
      req.lockSpan = this.openSpan(req, 'lock_wait', n.id);
      req.lockSpan.a = `key ${key}`;
      // A cycle can only appear when a transaction starts to wait.
      this.deadlockCheck ||= this.loop.after(0, () => { this.deadlockCheck = null; this.detectDeadlocks(); });
      return;
    }
    this.work(req, n, MODEL.writeCpuBaseMs + MODEL.writeCpuPerIndexMs * n.cfg.indexCount, () => this.dbWrite(req, n));
  }

  grantNext(n, key) {
    const L = n.locks.get(key);
    if (!L) return;
    L.holder = null;
    while (L.queue.length) {
      const w = L.queue.shift();
      if (w.stopped) continue;
      L.holder = w;
      w.blockedOn = null;
      this.blocked.delete(w);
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
      this.blocked.delete(req);
    }
    const tx = req.txn;
    if (!tx) return;
    const keys = tx.held;
    tx.held = [];
    for (const key of keys) this.grantNext(tx.node, key);
  }

  /** Each waiting transaction waits on one key, so the wait-for graph is a set of chains. */
  detectDeadlocks() {
    const state = new Map(); // 1 = on the current chain, 2 = finished
    for (const start of [...this.blocked]) {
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
        const victim = cycle.reduce((a, b) => (b.t0 > a.t0 ? b : a)); // youngest is aborted
        this.stats.deadlocks++;
        this.complete(victim, false, 'deadlock');
      }
      for (const p of path) state.set(p, 2);
    }
  }

  /** The commit waits for the next log flush. One flush serves every commit waiting at that moment. */
  dbWrite(req, n) {
    this.stats.db.idxWrites += MODEL.indexTouchPerIndex * n.cfg.indexCount;
    const sp = this.openSpan(req, 'disk', n.id);
    sp.a = 'group commit';
    n.wal.push({ req, sp });
    if (!n.walBusy) this.startFlush(n);
  }
  startFlush(n) {
    n.walBusy = true;
    const batch = n.wal.splice(0);
    this.stats.db.walFsync++;
    n.disk.add(us(MODEL.walFsyncMs / n.speed), () => {
      n.walBusy = false;
      for (const { req, sp } of batch) { this.closeSpan(sp); this.pageWrite(req, n); }
      if (n.wal.length && !n.walBusy) this.startFlush(n);
    });
  }
  /** After the log is durable, the data and index pages are written on a buffer-pool miss. */
  pageWrite(req, n) {
    const d = this.stats.db;
    const miss = 1 - this.poolHit(n), per = 1000 / n.cfg.iops;
    d.poolHit += 1 - miss;
    d.poolMiss += miss;
    this.io(req, n, (1 + MODEL.indexTouchPerIndex * n.cfg.indexCount) * miss * per,
      () => (this.data ? this.data.commit(req, n) : this.publishWrite(req)));
  }
  /** A commit bumps each key's version, so cached copies become stale. Invalidating caches hear a moment later. */
  publishWrite(req) {
    for (const key of req.keys) {
      this.keyVersion.set(key, this.data ? this.data.issue(key) : (this.keyVersion.get(key) || 0) + 1);
      for (const c of this.g.nodes.values()) {
        if (c.kind === 'cache' && c.cfg.invalidateOnWrite) {
          const lag = c.cfg.invalidateLagMs ?? 0;
          if (lag > 0) this.schedule(lag, () => this.invalidate(c, key));
          else this.invalidate(c, key); // deleted before the write is acknowledged
        }
      }
    }
    this.complete(req, true);
  }

  invalidate(c, key) {
    c.store.delete(key);
    this.pressure(c);
    this.data?.deleted(c, key);
  }

  /* ---------- the end of a request ---------- */

  /**
   * The server is done with a request. Its connections, memory and locks are freed and the answer goes
   * back, unless the client has already given up or the work was cancelled.
   */
  complete(req, ok, reason) {
    if (req.stopped) return;
    req.stopped = true;
    this.live.delete(req);
    this.loop.cancel(req.shedEv);
    this.loop.cancel(req.retryEv);
    if (req.aborted && req.at?.cfg.shed && req.at.waitQ.remove(req)) { req.at.waitW = req.at.waitQ.length; this.pressure(req.at); }
    if (req.child) { // its own call: cancelled with it, or left to finish for nobody
      if (req.aborted) this.calls.abort(req.child);
      req.child = null;
    }
    this.releaseAll(req);
    this.releaseLocks(req);
    if (req.aborted) {
      if (req.flight) this.data.landed(req, false, 'cancelled');
      this.active.delete(req); this.wire?.abort(req); return;
    }
    if (ok && req.fills) this.applyFills(req);
    if (req.flight) this.data.landed(req, ok, reason);
    if (ok && req.clientGone) this.stats.wasted++;
    const at = req.at || null;
    for (const sp of req.spans) if (sp.e < 0) { sp.e = this.t; sp.st = sp.st || 'cut'; }
    const rsp = this.openSpan(req, 'response', at ? at.id : ENTRY);
    if (this.wire) return this.wire.respond(req, ok, () => { this.closeSpan(rsp); this.settle(req, ok, reason); });
    // A worker's report to its queue, and the answer to a call past a queue (which has no timer of its own),
    // are not tied to a link a crash could empty, so they always arrive.
    if (req.msg || req.published) return void this.schedule(REPORT_MS, () => { this.closeSpan(rsp); this.settle(req, ok, reason); });
    this.net.send(at, req.caller, req.respBytes, () => { this.closeSpan(rsp); this.settle(req, ok, reason); });
    if (at) this.stats.peak.nicQ = Math.max(this.stats.peak.nicQ, at.nic.length);
  }

  /** The client's outcome for one attempt. It is retried if it can be, otherwise counted once. */
  settle(req, ok, reason) {
    if (req.settled) return;
    if (req.parent) { // a server's call: the answer is for that server
      if (ok && this.t > req.deadline) { ok = false; reason = 'dependency_timeout'; }
      return this.calls.result(req, ok, reason);
    }
    if (req.msg) return this.data.jobDone(req, ok); // a message taken from a queue: the queue is told
    req.settled = true;
    this.active.delete(req);
    this.loop.cancel(req.patienceEv);
    if (ok && this.t > req.deadline) { ok = false; reason = 'timeout'; }
    if (reason !== 'throttled') this.throttle?.answered(this.t, ok || ANSWERED.has(reason), req.thr);
    this.keepTrace(req, ok, reason);
    const sc = this.sc;
    if (!ok && RETRYABLE.has(reason) && req.attempt <= (sc.retries ?? 0)) {
      if (sc.retryBudget != null && !this.budget?.take()) this.stats.overload.budgetRefused++;
      else {
        this.stats.retries++;
        const delay = backoff(sc.retryBackoffMs, sc.maxBackoffMs, sc.jitter, req.attempt, this.rng.retries);
        this.schedule(delay, () => this.startRequest(this.newRequest(req.type, req)));
        return;
      }
    }
    const t0 = (req.root || req).t0, b = this.stats.byType[req.type];
    if (ok) { b.ok++; this.stats.ok++; } else {
      b.fail++; this.stats.fail++;
      if (reason) this.stats.reasons[reason] = (this.stats.reasons[reason] || 0) + 1;
    }
    this.stats.lat.push({ t: this.t, ms: this.t - t0, w: 1 });
    this.emit('record', { type: req.type, ok, reason, at: req.at, w: 1 });
  }

  /* ---------- failures and scheduled events ---------- */

  hbCfg() { const lb = [...this.g.nodes.values()].find((n) => n.kind === 'lb'); return lb ? lb.cfg : defaultCfg('lb', 1); }
  hbDetectMs() { const c = this.hbCfg(); return c.hbIntervalMs * c.hbMisses; }
  hbRecoverMs() { return this.hbCfg().hbIntervalMs; }

  scheduleEvent(ev) {
    const add = (sec, fn) => this.loop.at(sec * 1e6, fn);
    const node = (id) => {
      const n = this.g.nodes.get(id);
      if (!n) throw new Error(`scenario event "${ev.type}" refers to node ${id}, which is not in this graph`);
      return n;
    };
    if (ev.type === 'flush') add(ev.at, () => this.flushCaches());
    else if (ev.type === 'crash') {
      const n = node(ev.node);
      add(ev.at, () => this.crashNode(n));
      if (ev.recoverAt != null) add(ev.recoverAt, () => this.recoverNode(n));
    } else if (ev.type === 'rollout') {
      // Restart the listed nodes in waves, gapSec apart. Each node is down for downSec.
      const W = Math.max(1, ev.waves || 1), down = (ev.downSec || 0) * 1000;
      (ev.nodes || []).forEach((id, i) => {
        const n = node(id);
        const wave = n.cfg.restartWave ? n.cfg.restartWave - 1 : i % W;
        add(ev.at + wave * (ev.gapSec || 0), () => this.restartNode(n, down));
      });
    } else if (ev.type === 'slow') {
      // New CPU and disk work on the node takes 1 / factor as long, from `at` until `until`.
      const n = node(ev.node);
      if (!(ev.factor > 0)) throw new Error('a slow event needs a factor above 0');
      // Slowdowns that overlap multiply; each one ends on its own.
      const apply = () => { n.speed = n.slows.reduce((a, e) => a * e.factor, 1); };
      add(ev.at, () => { n.slows.push(ev); apply(); });
      if (ev.until != null) add(ev.until, () => { n.slows = n.slows.filter((e) => e !== ev); apply(); });
    } else if (ev.type === 'partition') {
      const n = node(ev.node);
      add(ev.at, () => this.data.partition(n, true));
      if (ev.until != null) add(ev.until, () => this.data.partition(n, false));
    } else if (ev.type === 'disableRule' || ev.type === 'enableRule') {
      add(ev.at, () => { this.ruleOn[ev.rule] = ev.type === 'enableRule'; });
    }
  }

  /** Drain (stop new traffic, let work finish), then restart. */
  restartNode(n, downMs) {
    if (n.down || n.draining) return;
    const stop = () => { this.crashNode(n); this.schedule(downMs, () => this.recoverNode(n)); };
    const drainMs = (n.cfg.drainSec || 0) * 1000;
    if (drainMs <= 0) return stop();
    n.draining = true;
    const deadline = this.t + drainMs;
    const poll = () => {
      if (!n.draining) return;
      if (this.nodeIdle(n) || this.t >= deadline) stop(); // work still running at the deadline is cut off
      else this.schedule(DRAIN_POLL_MS, poll);
    };
    this.schedule(DRAIN_POLL_MS, poll);
  }
  nodeIdle(n) {
    return n.inUse === 0 && !n.cpu.length && !n.disk.length && !n.nic.length && !n.queue.length
      && !n.waitQ.length && !n.wal.length && !n.walBusy
      && !(n.cfg.call && [...this.live].some((r) => r.at === n && (r.child || r.retryEv)));
  }

  /** The node stops and the work on it is lost. Callers hear after ERROR_PROPAGATION_MS. */
  crashNode(n) {
    if (n.down) return;
    n.down = true;
    const gen = ++n.hbGen;
    this.schedule(this.hbDetectMs(), () => { if (n.down && n.hbGen === gen) n.lbDown = true; });
    const victims = [...this.live].filter((r) => r.at === n || r.held.some((h) => h.n === n) || r.txn?.node === n);
    for (const r of victims) if (r.at === n) r.stopped = true;
    this.wire?.crash(n);
    for (const r of victims) {
      if (r.at !== n) { this.complete(r, false, 'node_down'); continue; }
      this.releaseLocks(r);
      this.cancelJob(r);
      this.loop.cancel(r.retryEv);
      r.child = null; // a dead server cancels nothing: what it asked for carries on
      if (this.wire) { // the way back finds the broken connection by itself
        r.stopped = false;
        this.complete(r, false, 'node_down');
        continue;
      }
      const caller = r.prev && r.prev !== ENTRY_POS && !r.prev.down && r.prev !== n ? r.prev : null;
      if (!caller) {
        this.releaseAll(r);
        this.live.delete(r);
        if (r.flight) this.data.landed(r, false, 'node_down');
        this.settle(r, false, 'node_down');
        continue;
      }
      const gone = r.held.filter((h) => h.n === n);
      r.held = r.held.filter((h) => h.n !== n);
      for (const h of gone) this.releaseHold(h);
      r.at = caller; r.stopped = false; // the caller now owns the failure
      this.schedule(ERROR_PROPAGATION_MS, () => this.complete(r, false, 'node_down'));
    }
    n.cpu.clear(); n.disk.clear(); n.nic.clear();
    this.loop.cancel(n.drainEv);
    n.drainEv = null;
    n.waitQ = new Deque(); n.waitW = 0;
    if (!(n.cfg.consume && this.data)) n.queue = new Deque(); // a queue that awaits acknowledgement keeps its messages
    n.wal = []; n.walBusy = false; n.locks = new Map(); n.inUse = 0; n.memUsed = baseMemMb(n);
    n.limit = null; n.cutAt = 0;
    this.calls.forget(n);
    this.pressure(n);
    this.data?.crashed(n);
  }

  /** The node is back, with a cold cache. Balancers send to it again after one heartbeat. */
  recoverNode(n) {
    if (!n.down) return;
    n.down = false; n.draining = false;
    const gen = ++n.hbGen;
    n.store = new Map();
    n.oldest = null;
    this.pressure(n);
    this.schedule(this.hbRecoverMs(), () => { if (!n.down && n.hbGen === gen) n.lbDown = false; });
    this.data?.recovered(n);
  }
  flushCaches() { for (const n of this.g.nodes.values()) if (n.kind === 'cache') { n.store.clear(); this.pressure(n); } }

  resetNode(n) {
    resetRuntime(n);
    n.cpu = new SharedCpu(this.loop, n.cfg.cores, n.cfg.contention);
    n.oldest = null; n.aged = 0;
    n.share = 1; n.flights = null; n.dels = null; n.mq = null;
    n.disk = new FifoServer(this.loop);
    n.nic = new FifoServer(this.loop);
    n.waitQ = new Deque();
    n.queue = new Deque();
    n.drainEv = null;
    n.speed = 1;
    n.slows = [];
    n.limit = null;
    n.cutAt = 0;
  }

  /* ---------- figures ---------- */

  /** 95th percentile of client-visible latency over the last windowMs, failures included. */
  p95(windowMs = 5000) {
    const L = this.stats.lat, keep = this.t - Math.max(windowMs, VERDICT_MS);
    let k = 0;
    while (k < L.length && L[k].t < keep) k++;
    if (k) L.splice(0, k);
    const cut = this.t - windowMs;
    // Outcomes are recorded in time order, so those inside the window are all at the end.
    let lo = 0, hi = L.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (L[mid].t >= cut) hi = mid; else lo = mid + 1; }
    const n = L.length - lo;
    if (!n) return 0;
    if (this.p95Room.length < n) this.p95Room = new Float64Array(n * 2);
    const xs = this.p95Room;
    for (let i = 0; i < n; i++) xs[i] = L[lo + i].ms;
    return select(xs, n, Math.ceil(0.95 * n) - 1);
  }

  result() {
    const total = this.stats.ok + this.stats.fail;
    const failRate = total ? this.stats.fail / total : 1;
    const p95 = this.p95(VERDICT_MS);
    const latOk = !this.sc.maxP95 || p95 <= this.sc.maxP95;
    return { win: total >= 50 && failRate <= this.sc.maxFailRate && latOk, failRate, total, p95, latOk };
  }

  openSpan(req, name, node, from) {
    const sp = { n: name, node, from: from ?? null, s: this.t, e: -1, a: '', st: '' };
    req.spans.push(sp);
    return sp;
  }
  closeSpan(sp) { if (sp && sp.e < 0) sp.e = this.t; }

  keepTrace(req, ok, reason) {
    const lat = this.t - req.t0;
    this.traces.seen++;
    const bucket = !ok ? 'fail' : lat > (this.sc.maxP95 || 500) ? 'slow' : req.head ? 'ok' : null;
    if (!bucket) return;
    const t0 = req.t0;
    const label = (id) => (id === ENTRY ? 'client' : `${this.g.nodes.get(id)?.kind || 'node'} #${id}`);
    const r = (x) => Math.round(x * 10) / 10;
    const spans = req.spans.map((sp) => ({
      n: sp.n, at: label(sp.node), from: sp.from == null ? '' : label(sp.from),
      s: r(sp.s - t0), e: r((sp.e < 0 ? this.t : sp.e) - t0), a: sp.a, st: sp.st,
    }));
    const list = this.traces[bucket];
    list.push({ id: req.id, type: req.type, ok, reason: reason || '', lat: r(lat), t0: Math.round(t0), spans, bucket });
    if (list.length > this.traceCaps[bucket]) list.shift();
    this.traces.kept++;
  }
  traceKb() {
    let spans = 0, n = 0;
    for (const k of ['fail', 'slow', 'ok']) for (const t of this.traces[k]) { spans += t.spans.length; n++; }
    return (spans * 90 + n * 120) / 1024;
  }
  inFlightSpans() {
    let n = 0;
    for (const r of this.active) { n += r.spans.length; for (let c = r.child; c; c = c.child) n += c.spans.length; }
    return n;
  }
}
