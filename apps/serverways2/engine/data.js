// The data layer: replicas and failover, shards, cache fetch sharing, and queues that wait for an
// acknowledgement. Built only when a design or scenario asks for it (`Data.needed`), so a run without it
// takes the same path as before.
//
//   db.cfg     replicaOf: <leader id>, linkMs, applyMs        on a copy
//              ack: 'none' | 'one' | 'majority', reads: 'any' | 'replicas' | 'leader',
//              failover: true | { detectMs, electMs }          on the leader
//              idempotent: true, contention: { alpha, beta }
//   any node   route: 'key'                                    pick the target by the request's key
//   cache.cfg  coalesce: true, lease: true, earlyRefresh: true | { beta }
//   queue.cfg  consume: true | { visibilityMs, maxDeliveries, concurrency, ordered, dedupe }
//   events     { type: 'partition', node, at, until }
import { Deque } from './stations.js';
import { PREFER, ENTRY } from './model.js';

const us = (ms) => Math.round(ms * 1000);

/** Defaults. Visibility is the Amazon SQS default; the rest are assumed. */
export const DATA = { linkMs: 0.25, applyMs: 0.2, detectMs: 3000, electMs: 1000, visibilityMs: 30_000, maxDeliveries: 5, beta: 1 };

const NODE_KEYS = ['replicaOf', 'route', 'consume', 'idempotent', 'coalesce', 'lease', 'earlyRefresh'];

/** A score per key and node: each key goes to its highest, so losing a node moves only that node's keys. */
export function rank(key, id) {
  let h = Math.imul(key ^ Math.imul(id + 1, 0x9e3779b1), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

export class Data {
  clusters = [];
  of = new Map(); // node -> its cluster
  issued = new Map(); // key -> the highest version number given out

  static needed(g, sc) {
    if (sc.data || sc.events?.some((e) => e.type === 'partition')) return true;
    for (const n of g.nodes.values()) if (NODE_KEYS.some((k) => n.cfg[k])) return true;
    return false;
  }

  constructor(sim, walMs) {
    this.sim = sim;
    this.walMs = walMs;
    this.loop = sim.loop;
    this.stats = sim.stats.data = {
      duplicates: 0, splitDuplicates: 0, deduped: 0, staleReads: 0, lostWrites: 0, failovers: 0, peakLag: 0,
      coalesced: 0, earlyRefresh: 0, fillsRejected: 0,
      published: 0, delivered: 0, redelivered: 0, acked: 0, dead: 0, peakBacklog: 0,
    };
    const nodes = sim.g.nodes;
    for (const n of nodes.values()) {
      if (n.cfg.consume) n.mq = { total: 0, busy: 0, lanes: new Map(), dispatching: false };
      if (n.cfg.replicaOf == null) continue;
      const leader = nodes.get(n.cfg.replicaOf);
      if (!leader || leader.cfg.replicaOf != null) throw new Error(`node ${n.id} is a copy of node ${n.cfg.replicaOf}, which is not a leader in this graph`);
      let c = this.of.get(leader);
      if (!c) this.join((c = { leader, home: leader, members: [], state: new Map(), log: new Deque(), seq: 0, done: 0, epoch: 0, timer: null, promoting: null, old: null, next: new Map(), committed: new Map(), waiting: new Deque() }), leader), this.clusters.push(c);
      this.join(c, n);
    }
    // A node that routes by key splits the data between the databases below it.
    for (const n of nodes.values()) {
      if (n.cfg.route !== 'key') continue;
      const below = sim.g.edges.filter((e) => e.from === n.id).map((e) => nodes.get(e.to)).filter((m) => m.kind === 'db');
      const shards = new Set(below.map((m) => this.of.get(m) ?? m));
      for (const s of shards) for (const m of s.members ?? [s]) m.share = 1 / shards.size;
    }
  }

  join(c, n) {
    c.members.push(n);
    c.state.set(n, { n, ver: new Map(), received: 0, applied: 0, acked: 0, pending: new Deque(), job: null, cut: false, out: false });
    this.of.set(n, c);
  }

  /* ---------- where a request may go ---------- */

  targets(fromId, req) {
    const sim = this.sim, groups = new Set();
    for (const e of sim.g.edges) {
      if (e.from !== fromId) continue;
      const n = sim.g.nodes.get(e.to);
      if (!n || req.visited.includes(n.id)) continue;
      const c = this.of.get(n);
      // A request that has been to one member of a group of copies has been to the group.
      if (!c?.members.some((m) => req.visited.includes(m.id))) groups.add(c ?? n);
    }
    let list = [...groups];
    const kindOf = (x) => (x.members ? x.home.kind : x.kind);
    for (const k of PREFER[req.type]) {
      const pref = list.filter((x) => kindOf(x) === k);
      if (pref.length) { list = pref; break; }
    }
    const route = fromId === ENTRY ? null : sim.g.nodes.get(fromId).cfg.route;
    if (route === 'key' && list.length > 1) {
      // Data stays on its shard whether or not the shard is up. Anything else moves to a node that is.
      const pool = list.filter((x) => x.members || !(x.lbDown || x.draining));
      const key = req.keys[0];
      let best = null, top = -1;
      for (const x of pool) {
        const score = rank(key, x.members ? x.home.id : x.id);
        if (score > top) { best = x; top = score; }
      }
      list = best ? [best] : [];
    }
    const out = [];
    let hidden = 0;
    const offer = (n) => (n.lbDown || n.draining ? hidden++ : out.push(n));
    for (const x of list) {
      if (!x.members) { offer(x); continue; }
      if (req.type === 'write') { if (x.leader) offer(x.leader); else hidden++; continue; }
      const mode = x.home.cfg.reads ?? 'any';
      const copies = x.members.filter((m) => m !== x.leader && !x.state.get(m).out);
      const readers = mode === 'leader' || !x.leader ? [] : copies;
      const before = out.length;
      for (const m of readers) offer(m);
      // The leader serves reads under `any`, and when there is no copy to serve them.
      if (x.leader && (mode !== 'replicas' || out.length === before)) offer(x.leader);
      else if (!x.leader && out.length === before) for (const m of copies) offer(m);
    }
    sim.noHealthy = !out.length && hidden > 0;
    return out;
  }

  /** The number for a newly committed write. Never one used before, even by a write since lost. */
  issue(key) {
    const v = Math.max(this.issued.get(key) || 0, this.sim.keyVersion.get(key) || 0) + 1;
    this.issued.set(key, v);
    return v;
  }

  /* ---------- reads ---------- */

  /** A database answers a read with what it holds. False if that is older than what was committed. */
  read(req, n) {
    const key = req.keys[0], c = this.of.get(n);
    let behind = 0;
    if (c && c.leader !== n) behind = Math.max(0, (c.committed.get(key) || 0) - (c.state.get(n).ver.get(key) || 0));
    req.readV = (this.sim.keyVersion.get(key) || 0) - behind;
    if (!behind) return true;
    this.stats.staleReads++;
    return false;
  }

  /* ---------- writes and copies ---------- */

  /** The write is on the leader's disk. Send it to the copies and wait for as many as `ack` asks. */
  commit(req, n) {
    const sim = this.sim, root = req.root || req, c = this.of.get(n);
    if (c && c.leader !== n) return sim.complete(req, false, 'not_leader');
    // A choice made on the leader holds for whichever copy leads.
    const careful = n.cfg.idempotent || c?.home.cfg.idempotent || req.dedupe;
    // The record of an operation's key lives in the database that did it: a separate database knows nothing.
    const store = c ?? n;
    if (careful && root.stores?.has(store)) { this.stats.deduped++; return sim.complete(req, true); }
    if (!c) { this.apply(root, store); return sim.publishWrite(req); }
    // The same operation is still waiting for copies: wait with it, and write nothing.
    const pending = root.logged?.get(c);
    if (careful && pending) {
      c.waiting.push({ req, rec: pending, again: true });
      return this.release(c);
    }
    const vers = req.keys.map((k) => {
      const v = (c.next.get(k) || 0) + 1;
      c.next.set(k, v);
      return v;
    });
    const rec = { seq: ++c.seq, keys: req.keys, vers, root, cluster: c };
    (root.logged ||= new Map()).set(c, rec);
    c.log.push(rec);
    const own = c.state.get(n);
    own.received = own.applied = rec.seq;
    rec.keys.forEach((k, i) => own.ver.set(k, vers[i]));
    for (const m of c.members) {
      const f = c.state.get(m);
      if (m === c.leader || f.out) continue;
      this.send(c, f, rec);
      this.stats.peakLag = Math.max(this.stats.peakLag, c.seq - f.applied);
    }
    c.waiting.push({ req, rec });
    this.release(c);
  }

  /** The operation takes effect: in the database `store`, or for other work (no store) wherever it ran.
   *  `splitDuplicates` are the repeats in a second database, which no key check in either could have stopped. */
  apply(root, store) {
    if (root.applied) {
      this.stats.duplicates++;
      if (store && !root.stores?.has(store)) this.stats.splitDuplicates++;
    }
    root.applied = true;
    if (store) (root.stores ||= new Set()).add(store);
  }

  need(c) {
    const ack = c.home.cfg.ack ?? 'none';
    return ack === 'one' ? 1 : ack === 'majority' ? Math.floor(c.members.length / 2) : 0;
  }

  /** Finish the commits that enough copies have stored, oldest first. */
  release(c) {
    const need = this.need(c);
    while (c.waiting.length) {
      const { req, rec, again } = c.waiting.peek();
      if (need) {
        let got = 0;
        for (const f of c.state.values()) if (f.n !== c.leader && !f.out && f.acked >= rec.seq) got++;
        if (got < need) return;
      }
      c.waiting.shift();
      if (again) {
        this.stats.deduped++;
        this.sim.complete(req, true);
        continue;
      }
      c.done = rec.seq;
      rec.keys.forEach((k, i) => c.committed.set(k, Math.max(c.committed.get(k) || 0, rec.vers[i])));
      this.apply(rec.root, c);
      this.sim.publishWrite(req); // a client that gave up does not undo a commit
    }
  }

  linked(c, f) { return !f.cut && !f.n.down && !(c.leader && c.state.get(c.leader).cut); }

  send(c, f, rec) {
    const epoch = c.epoch, link = us(f.n.cfg.linkMs ?? DATA.linkMs);
    this.loop.after(link, () => {
      if (epoch !== c.epoch || !this.linked(c, f) || rec.seq !== f.received + 1) return;
      f.received = rec.seq;
      f.pending.push(rec);
      this.replay(c, f);
      this.loop.after(us(this.walMs / f.n.speed) + link, () => {
        if (epoch !== c.epoch || !this.linked(c, f)) return;
        f.acked = Math.max(f.acked, rec.seq);
        this.trim(c);
        this.release(c);
      });
    });
  }

  /** Forget records that every copy has. */
  trim(c) {
    let min = c.seq;
    for (const f of c.state.values()) if (f.n !== c.leader && !f.out) min = Math.min(min, f.received);
    while (c.log.length && c.log.peek().seq <= min) c.log.shift();
  }

  /** Send again what a copy is missing. */
  catchUp(c, f) {
    if (!c.leader || c.leader.down || f.n === c.leader || f.out || !this.linked(c, f)) return;
    for (let i = c.log.h; i < c.log.a.length; i++) if (c.log.a[i].seq > f.received) this.send(c, f, c.log.a[i]);
    f.acked = f.received;
    this.trim(c);
    this.release(c);
  }

  /** A copy applies changes one at a time on its disk, so they wait behind its reads. */
  replay(c, f) {
    if (f.job || f.out || f.n.down) return;
    const rec = f.pending.peek();
    if (!rec) { if (c.promoting === f) this.promoted(c, f); return; }
    f.job = f.n.disk.add(us((f.n.cfg.applyMs ?? DATA.applyMs) / f.n.speed), () => {
      f.job = null;
      f.pending.shift();
      f.applied = rec.seq;
      rec.keys.forEach((k, i) => f.ver.set(k, rec.vers[i]));
      this.replay(c, f);
    });
  }

  /* ---------- failover ---------- */

  /** The leader cannot be seen. After detection and an election, a copy takes over. */
  watch(c) {
    const f = c.home.cfg.failover;
    if (!f || c.timer) return;
    c.timer = this.sim.schedule((f.detectMs ?? DATA.detectMs) + (f.electMs ?? DATA.electMs), () => {
      c.timer = null;
      this.elect(c);
    });
  }
  unwatch(c) {
    this.loop.cancel(c.timer);
    c.timer = null;
  }

  /**
   * The reachable copy that has received the most takes over. Under `majority` there must be more than
   * half of all members to choose from, so that one of them is sure to have every confirmed write.
   */
  elect(c) {
    let best = null, reachable = 0;
    for (const f of c.state.values()) {
      if (f.n === c.leader || f.out || f.n.down || f.cut) continue;
      reachable++;
      if (!best || f.received > best.received) best = f;
    }
    // Nobody to choose: tried again when a copy comes back.
    if (!best || (c.home.cfg.ack === 'majority' && reachable <= c.members.length / 2)) return;
    c.old ??= c.leader; // it can still be chosen if nobody else finishes taking over
    c.leader = null;
    c.epoch++;
    c.promoting = best;
    this.replay(c, best); // it first applies what it has received
  }

  /** The new leader is ready. Whatever it never received is gone. */
  promoted(c, f) {
    c.promoting = null;
    c.leader = f.n;
    if (c.old && c.old !== f.n) c.state.get(c.old).out = true;
    c.old = null;
    this.stats.failovers++;
    this.stats.lostWrites += Math.max(0, c.done - f.received);
    const versions = this.sim.keyVersion;
    for (const k of new Set([...f.ver.keys(), ...c.committed.keys()])) {
      const d = (f.ver.get(k) || 0) - (c.committed.get(k) || 0);
      // Lost writes go back to the older value. A write that survived unconfirmed gets a new number.
      if (d < 0) versions.set(k, (versions.get(k) || 0) + d);
      else if (d > 0) versions.set(k, this.issue(k));
    }
    c.committed = new Map(f.ver);
    c.next = new Map(f.ver);
    while (c.log.length && c.log.last().seq > f.received) {
      const { root } = c.log.pop();
      root.stores?.delete(c); // it is gone, so doing it again is not doing it twice
      root.applied = Boolean(root.stores?.size);
      root.logged?.delete(c);
    }
    c.seq = c.done = f.received;
    const waiting = c.waiting;
    c.waiting = new Deque();
    for (let w; (w = waiting.shift()); ) {
      if (w.rec.seq <= f.received) { // it survived, though its client hears an error
        w.rec.root.applied = true;
        (w.rec.root.stores ||= new Set()).add(c);
      }
      this.sim.complete(w.req, false, 'not_leader');
    }
    for (const g of c.state.values()) {
      if (g.received > c.seq) g.out = true; // it holds writes the new leader never had
      if (g.out) this.rejoin(c, g);
      else { g.acked = g.n === f.n ? c.seq : Math.min(g.acked, c.seq); this.catchUp(c, g); }
    }
    this.trim(c);
    if (f.n.down || f.cut) this.watch(c);
  }

  /** An old leader comes back as a copy of the new one. The copying itself is instant here. */
  rejoin(c, f) {
    const lead = c.leader && c.state.get(c.leader);
    if (!lead || lead.n.down || lead.cut || f.n.down || f.cut) return; // there is nobody to copy from yet
    f.out = false;
    if (f.job) f.n.disk.remove(f.job);
    f.job = null;
    f.pending = new Deque();
    f.ver = new Map(c.next);
    f.received = f.applied = f.acked = c.seq;
    this.trim(c);
    this.release(c);
  }

  partition(n, cut) {
    const c = this.of.get(n);
    if (!c) return;
    const f = c.state.get(n);
    if (f.cut === cut) return;
    f.cut = cut;
    if (n === c.leader) {
      if (cut) this.watch(c);
      else if (!n.down) this.resume(c);
    } else if (!cut) this.back(c, f);
  }

  /** The leader can be reached again: no takeover, and the copies get what they miss. */
  resume(c) {
    this.unwatch(c);
    for (const g of c.state.values()) {
      if (g.out) this.rejoin(c, g);
      else this.catchUp(c, g);
    }
    this.release(c);
  }

  /** A copy can be reached again. */
  back(c, f) {
    if (f.out) this.rejoin(c, f);
    else this.catchUp(c, f);
    const lead = c.leader && c.state.get(c.leader);
    if (!c.leader && !c.promoting) this.elect(c);
    else if (lead && (lead.n.down || lead.cut)) this.watch(c);
  }

  crashed(n) {
    n.flights = n.dels = null;
    const c = this.of.get(n);
    if (!c) return;
    const f = c.state.get(n);
    f.job = null; // the disk was cleared; what was received is still there
    if (n === c.leader) this.watch(c);
    else if (c.promoting === f) {
      c.promoting = null;
      this.elect(c);
    }
  }

  recovered(n) {
    if (n.mq) this.dispatch(n);
    const c = this.of.get(n);
    if (!c) return;
    const f = c.state.get(n);
    if (n === c.leader) {
      if (!f.cut) this.resume(c);
    } else {
      this.replay(c, f);
      this.back(c, f);
    }
  }

  /* ---------- cache ---------- */

  /** A miss. True if this request now waits for another's fetch instead of making its own. */
  miss(req, n, key) {
    req.missAt = this.sim.t;
    // A request already fetching for one cache neither waits at the next nor gathers others there:
    // two such requests crossing between two caches would wait for each other for good.
    const share = n.cfg.coalesce && !req.flight;
    const flight = share ? (n.flights ||= new Map()).get(key) : null;
    if (flight) {
      this.stats.coalesced++;
      req.waitSpan = this.sim.openSpan(req, 'fetch_wait', n.id);
      flight.waiting.push(req);
      return true;
    }
    if (n.cfg.lease) req.gen = n.dels?.get(key) || 0;
    if (share) n.flights.set(key, (req.flight = { n, key, waiting: [] }));
    return false;
  }

  /** A hit close to expiry is sometimes treated as a miss, so one request renews it early (XFetch). */
  early(n, key, e) {
    const o = n.cfg.earlyRefresh;
    if (!o || e.neg || n.flights?.has(key)) return false;
    const due = e.fillT + n.cfg.ttlSec * 1000;
    if (this.sim.t - (e.cost ?? 0) * (o.beta ?? DATA.beta) * Math.log(1 - this.sim.rng.data()) < due) return false;
    this.stats.earlyRefresh++;
    return true;
  }

  /** A fetch is over: those waiting for it get the same answer. */
  landed(req, ok, reason) {
    const { n, key, waiting } = req.flight, sim = this.sim;
    req.flight = null;
    if (n.flights?.get(key)?.waiting === waiting) n.flights.delete(key);
    let next = null;
    for (const w of waiting) {
      if (w.stopped) continue;
      // The fetcher was cancelled, so it fetched nothing: the first still waiting fetches instead.
      if (reason === 'cancelled') {
        if (next) next.flight.waiting.push(w);
        else {
          next = w;
          sim.closeSpan(w.waitSpan);
          (n.flights ||= new Map()).set(key, (w.flight = { n, key, waiting: [] }));
          if (n.cfg.lease) w.gen = n.dels?.get(key) || 0;
          w.fills = n;
        }
        continue;
      }
      sim.closeSpan(w.waitSpan);
      sim.complete(w, ok, reason);
    }
    if (next) sim.forward(next, n);
  }

  /** May this answer be cached? Under a lease, not if the key was deleted while it was being fetched. */
  mayFill(req, n, key) {
    if (!n.cfg.lease || req.gen === undefined || req.gen === (n.dels?.get(key) || 0)) return true;
    this.stats.fillsRejected++;
    return false;
  }

  /** A write deleted a key from an invalidating cache: a fetch under way is out of date. */
  deleted(n, key) {
    if (n.cfg.lease) (n.dels ||= new Map()).set(key, (n.dels.get(key) || 0) + 1);
    n.flights?.delete(key); // later misses fetch afresh
  }

  /* ---------- queues ---------- */

  publish(req, n) {
    const q = n.mq;
    if (q.total >= n.cfg.queueMax) return this.sim.complete(req, false, 'queue_full');
    // A job that only hands the work to another queue has not done it.
    for (let r = req; r; r = r.parent) r.passedOn = true;
    const msg = { n, src: req, key: req.keys[0], visited: req.visited.slice(), tries: 0, last: null, done: false, queued: false };
    q.total++;
    this.stats.published++;
    this.stats.peakBacklog = Math.max(this.stats.peakBacklog, q.total);
    if (n.cfg.consume.ordered) {
      let lane = q.lanes.get(msg.key);
      if (!lane) q.lanes.set(msg.key, (lane = new Deque()));
      lane.push(msg);
      if (lane.length === 1) this.ready(msg);
    } else this.ready(msg);
    this.sim.complete(req, true); // the publisher's answer: it is stored
    this.dispatch(n);
  }

  dispatch(n) {
    const q = n.mq, sim = this.sim, o = n.cfg.consume;
    if (q.dispatching) return;
    q.dispatching = true;
    while (!n.down && q.busy < (o.concurrency ?? n.cfg.workers) && n.queue.length) {
      const msg = n.queue.shift();
      this.sim.pressure(n);
      msg.queued = false;
      if (o.dedupe && (msg.src.root || msg.src).applied) { this.stats.deduped++; this.finish(msg, 'acked'); continue; }
      msg.tries++;
      this.stats.delivered++;
      if (msg.tries > 1) this.stats.redelivered++;
      q.busy++;
      const job = sim.newRequest(msg.src.type, msg.src);
      job.msg = msg;
      job.root = msg.src.root || msg.src;
      job.attempt = msg.tries;
      job.dedupe = !!o.dedupe;
      job.caller = job.at = n;
      job.visited = msg.visited.slice();
      job.deadline = sim.t + (o.visibilityMs ?? DATA.visibilityMs);
      msg.last = job;
      job.timer = this.loop.at(us(job.deadline), () => this.expired(job));
      sim.live.add(job);
      sim.forward(job, n);
    }
    q.dispatching = false;
  }

  /** One delivery is over. A failed one is not reported: the message comes back when its time is up. */
  jobDone(job, ok) {
    const msg = job.msg, n = msg.n;
    job.settled = true;
    if (ok) this.loop.cancel(job.timer); // after a failure the time still has to run out
    n.mq.busy--;
    if (ok) {
      // A write takes effect when it commits; any other job when it succeeds.
      if (job.type !== 'write' && !job.passedOn) {
        if (job.dedupe && job.root.applied) this.stats.deduped++;
        else this.apply(job.root);
      }
      if (!msg.done) this.finish(msg, 'acked');
    }
    this.dispatch(n);
  }

  /** A delivery's time is up: the message is offered again, unless it has been answered since. */
  expired(job) {
    const msg = job.msg, n = msg.n, o = n.cfg.consume;
    if (msg.last === job && !msg.done) {
      msg.last = null;
      if (msg.tries >= (o.maxDeliveries ?? DATA.maxDeliveries)) this.finish(msg, 'dead');
      else this.ready(msg, o.ordered); // under order it goes first: it is still first for its key
    }
    this.dispatch(n);
  }

  ready(msg, first) {
    msg.queued = true;
    if (first) msg.n.queue.unshift(msg);
    else msg.n.queue.push(msg);
    this.sim.pressure(msg.n);
  }

  finish(msg, how) {
    const n = msg.n, q = n.mq;
    msg.done = true;
    if (msg.queued) n.queue.remove(msg); // an earlier delivery answered while it waited for the next
    q.total--;
    this.stats[how]++;
    if (!n.cfg.consume.ordered) return;
    const lane = q.lanes.get(msg.key);
    if (lane.peek() !== msg) return;
    lane.shift();
    if (lane.length) this.ready(lane.peek());
    else q.lanes.delete(msg.key);
  }
}
