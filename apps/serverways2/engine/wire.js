// The simulation's side of the network: who the clients are, DNS, the pools on both sides, and the way
// an answer travels back. An answer goes back along the path the request took, hop by hop.
import { Connection, Pool, Loss } from './connection.js';
import { FifoServer } from './stations.js';
import { stream } from './random.js';
import { N, netSettings } from './netconfig.js';
import { ENTRY } from './model.js';

const us = (ms) => Math.round(ms * 1000);
const RESET_MS = 2; // a broken connection is noticed this long after

export class Wire {
  users = new Map();
  pools = new Set();
  nodePools = new Map(); // `from:to` -> { pool, tickets: whether a session can be resumed }
  resolver = new Map(); // request type -> { ids, until }
  nics = new Map(); // node -> the stage for its uplink

  constructor(sim, net) {
    this.sim = sim;
    this.loop = sim.loop;
    this.cfg = netSettings(net);
    this.stats = sim.stats.net;
    for (const name of ['who', 'loss', 'jitter', 'dns']) this[name] = stream(sim.seed, 'net:' + name);
  }

  /* ---------- clients ---------- */

  /** A user, chosen at random for each new request. Users are split between the groups by their shares. */
  pickUser() {
    const { users, clients, total } = this.cfg;
    const id = Math.floor(this.who() * users);
    let u = this.users.get(id);
    if (u) return u;
    let at = ((id + 0.5) / users) * total, g = 0;
    while (g < clients.length - 1 && at >= clients[g].share) at -= clients[g++].share;
    const group = clients[g];
    const link = (mbps) => (mbps > 0 ? { q: new FifoServer(this.loop), mbps, buffer: group.bufferKb * 1024, queued: 0 } : null);
    u = { id, group, dns: new Map(), pools: new Map(), tickets: new Set(), up: link(group.upMbps), down: link(group.downMbps) };
    this.users.set(id, u);
    return u;
  }

  /** The request leaves the client: look the name up, then send it. */
  enter(req) {
    const dns = this.cfg.dns;
    if (!dns) {
      const cands = this.sim.targetsFor(ENTRY, req);
      if (!cands.length) return this.noTarget(req);
      return this.request(req, null, this.sim.choose(null, cands));
    }
    const u = req.user, kept = u.dns.get(req.type);
    // A kept answer is used even if that server has since died: the client has no way to know.
    // A connection that is still open is used without asking DNS again, as browsers do.
    const pool = kept && u.pools.get(kept.node.id);
    pool?.expire();
    const open = pool?.conns.some((c) => c.state === 'ready');
    if (kept && (open || this.loop.now < kept.until) && this.sim.g.edges.some((e) => e.from === ENTRY && e.to === kept.node.id)) {
      this.count('dnsHits');
      return this.request(req, null, kept.node);
    }
    this.count('dnsMisses');
    let shared = this.resolver.get(req.type);
    const asks = !shared || this.loop.now >= shared.until;
    const span = this.sim.openSpan(req, 'dns', ENTRY);
    this.loop.after(us(dns.resolverMs + (asks ? dns.lookupMs : 0)), () => {
      this.sim.closeSpan(span);
      if (req.stopped) return;
      shared = this.resolver.get(req.type);
      if (!shared || this.loop.now >= shared.until) {
        // The name server answers with the servers that are healthy now.
        const ids = this.sim.targetsFor(ENTRY, req).map((n) => n.id);
        if (!ids.length) return this.noTarget(req);
        shared = { ids, until: this.loop.now + us(dns.ttlSec * 1000) };
        this.resolver.set(req.type, shared);
      }
      const node = this.sim.g.nodes.get(shared.ids[Math.floor(this.dns() * shared.ids.length)]);
      u.dns.set(req.type, { node, until: shared.until }); // the time left, as a resolver passes it on
      this.request(req, null, node);
    });
  }
  noTarget(req) { this.sim.complete(req, false, this.sim.noHealthy ? 'no_healthy_target' : 'incomplete_path'); }

  count(name, by = 1) { this.stats[name] = (this.stats[name] || 0) + by; }

  /* ---------- pools and connections ---------- */

  nic(node) {
    let s = this.nics.get(node);
    if (!s) {
      s = { get q() { return node.nic; }, get mbps() { return node.cfg.netMbps; }, buffer: 0, queued: 0 };
      this.nics.set(node, s);
    }
    return s;
  }

  /** The pool this user keeps for this server. */
  clientPool(u, to) {
    let p = u.pools.get(to.id);
    if (p) return p;
    const g = u.group, half = us(g.rttMs) / 2, jitter = us(g.jitterMs) / 2;
    const path = (stages) => ({ owd: half, jitter, rng: this.jitter, loss: new Loss(g.loss, this.loss, g.burst), stages: stages.filter(Boolean) });
    p = this.pool({
      from: null, to, size: g.http === 'h1' ? N.h1ConnsPerHost : 1, timeoutMs: Infinity, idleMs: this.cfg.keepAliveMs,
      http: g.http, tls: g.tls, earlyData: g.earlyData,
      paths: () => ({ up: path([u.up]), down: path([this.nic(to), u.down]) }),
      resumed: () => g.resume && u.tickets.has(to.id),
      remember: () => u.tickets.add(to.id),
    });
    u.pools.set(to.id, p);
    return p;
  }

  /** The pool one server keeps for another. */
  nodePool(from, to) {
    const key = from.id + ':' + to.id;
    let p = this.nodePools.get(key);
    if (p && p.from === from && p.to === to) return p;
    const c = this.cfg.pool, dc = this.cfg.dc;
    const path = (node) => ({ owd: us(dc.rttMs) / 2, jitter: us(dc.jitterMs) / 2, rng: this.jitter, loss: new Loss(dc.loss, this.loss, dc.burst), stages: [this.nic(node)] });
    let known = false;
    p = this.pool({
      from, to,
      size: from.cfg.poolSize ?? c.size ?? (to.kind === 'db' ? N.dbPoolSize : N.internalPoolSize),
      timeoutMs: c.timeoutMs, idleMs: c.idleMs, maxAgeMs: c.maxAgeMs, keepAlive: c.keepAlive,
      http: c.http, tls: c.tls, earlyData: false,
      paths: () => ({ up: path(from), down: path(to) }),
      resumed: () => known,
      remember: () => (known = true),
    });
    this.nodePools.set(key, p);
    return p;
  }

  pool({ from, to, size, timeoutMs, idleMs, maxAgeMs, keepAlive, http, tls, earlyData, paths, resumed, remember }) {
    const p = new Pool({
      loop: this.loop, size: Math.max(1, size), timeoutMs, idleMs, maxAgeMs, keepAlive, stats: this.stats,
      make: () => {
        const again = resumed();
        this.count('handshakes');
        if (again) this.count('resumed');
        const conn = new Connection({
          loop: this.loop, http, tls, earlyData, resumed: again, ...paths(),
          maxStreams: this.cfg.maxStreams, slowStartAfterIdle: this.cfg.slowStartAfterIdle, stats: this.stats,
          signMs: this.cfg.signMs, resumeMs: this.cfg.resumeMs, refused: () => to.down,
          serverCpu: (ms, then) => { const job = to.cpu.add((ms * 1000) / to.speed, then); this.sim.stats.peak.cpuQ = Math.max(this.sim.stats.peak.cpuQ, to.cpu.length); return job; },
          cancelCpu: (job) => to.cpu.remove(job),
        });
        if (to.kind === 'db') { // an open connection takes memory there, busy or not
          to.openConns++;
          this.sim.pressure(to);
          conn.onClose = () => { to.openConns--; this.sim.pressure(to); };
        }
        conn.waiting.push({ ready: () => { if (tls || http === 'h3') remember(); }, fail: () => this.count('refused') });
        return conn;
      },
    });
    p.from = from; p.to = to;
    this.pools.add(p);
    return p;
  }

  /* ---------- a request, hop by hop ---------- */

  /** Send a request from a client (from = null) or a server to a server. */
  request(req, from, to) {
    const sim = this.sim;
    const hop = { from, to, ticket: null, pool: null, msg: null, reply: null, span: null, delivered: false, published: false, released: false };
    req.path.push(hop);
    req.jobAt = this;
    req.job = hop;
    hop.pool = from ? this.nodePool(from, to) : this.clientPool(req.user, to);
    let sent = false;
    hop.ticket = hop.pool.acquire((conn) => {
      sent = true;
      sim.closeSpan(hop.span);
      hop.span = sim.openSpan(req, 'net', to.id, from ? from.id : ENTRY);
      if (from) this.count('bytes', req.bytes);
      hop.msg = conn.up.send(req.bytes, () => {
        hop.delivered = true;
        if (req.job === hop) req.job = null;
        sim.closeSpan(hop.span);
        sim.arrive(req, to);
      }, () => this.failLater(req, 'node_down'));
    }, (reason) => (reason === 'pool_timeout' ? sim.complete(req, false, reason) : this.failLater(req, reason)));
    if (!sent && !hop.released) hop.span = sim.openSpan(req, hop.ticket.conn ? 'connect' : 'pool_wait', to.id, from ? from.id : ENTRY);
    if (from) sim.stats.peak.nicQ = Math.max(sim.stats.peak.nicQ, from.nic.length);
  }

  failLater(req, reason) { this.sim.schedule(RESET_MS, () => this.sim.complete(req, false, reason)); }

  /** Stop waiting for what has not reached its server yet. */
  remove(hop) {
    if (hop.delivered || hop.released) return;
    this.free(hop, true);
  }

  /** The hop is over: give the connection back. */
  free(hop, broken = false) {
    if (hop.released) return;
    hop.released = true;
    const conn = hop.ticket?.conn;
    if (conn && hop.msg && !hop.delivered) { conn.up.cancel(hop.msg); broken = true; }
    if (hop.ticket) hop.pool.release(hop.ticket, { broken });
  }

  /** A queue has taken the message: the sender's connection is free, whenever the work gets done. */
  published(req) {
    const hop = req.path.at(-1);
    if (!hop || !hop.from) return; // a client that sent it here is still waiting
    this.free(hop);
    hop.published = true;
  }

  /** Carry the answer back to the client, then call done. */
  respond(req, ok, done) {
    const sim = this.sim, bytes = ok ? req.respBytes : N.errorBytes;
    const step = (i) => {
      if (i < 0) return done();
      const hop = req.path[i], back = () => step(i - 1);
      if (!hop.delivered) { this.free(hop, true); return back(); } // never got there
      const conn = hop.ticket.conn;
      if (i === 0 && req.clientGone) { this.free(hop, true); return done(); }
      const reset = () => { this.free(hop); sim.schedule(RESET_MS, back); };
      if (hop.to.down) return reset();
      if (hop.published) return void this.loop.after(us(this.cfg.dc.rttMs) / 2, back);
      if (conn.state === 'closed') return reset();
      this.count('bytes', bytes);
      hop.reply = conn.down.send(bytes, () => { this.free(hop); back(); }, reset);
      sim.stats.peak.nicQ = Math.max(sim.stats.peak.nicQ, hop.to.nic.length);
    };
    step(req.path.length - 1);
  }

  /** The client has stopped waiting. */
  giveUp(req) {
    const hop = req.path[0];
    // Nothing has reached a server yet, so there is nothing to carry on with.
    if (!req.stopped && (!hop || !hop.delivered)) {
      req.aborted = true;
      this.sim.cancelJob(req);
      this.sim.complete(req, false, 'cancelled');
      return;
    }
    if (!hop || hop.released) return;
    const conn = hop.ticket.conn;
    if (conn.http === 'h1') this.free(hop, true); // closing the connection is the only way to say so
    else if (hop.reply) { conn.down.cancel(hop.reply); this.free(hop); }
  }

  /** Let go of everything a request holds on the network, sending nothing back. */
  abort(req) {
    for (let i = req.path.length - 1; i >= 0; i--) this.free(req.path[i], true);
  }

  /** A server died: every connection to or from it is gone. */
  crash(node) {
    for (const p of this.pools) {
      if (p.from !== node && p.to !== node) continue;
      if (p.from === node) { for (let t; (t = p.queue.shift()); ) t.done = true; } // the callers died with it
      p.closeAll();
    }
  }
}
