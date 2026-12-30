// A connection (handshake, two senders) and a pool of connections to one server.
import { Loss, Sender } from './transport.js';
import { Deque } from './stations.js';
import { N } from './netconfig.js';

const us = (ms) => Math.round(ms * 1000);

export class Connection {
  state = 'connecting';
  streams = 0; // requests using it now
  waiting = []; // to tell when the handshake ends
  timer = null;
  rounds = 0; // handshake round trips the client had to wait for

  /**
   * opts: { loop, http: 'h1'|'h2'|'h3', tls, resumed, earlyData, up, down (paths), maxStreams,
   * slowStartAfterIdle, stats, serverCpu(ms, then) -> job, cancelCpu(job), signMs, refused() -> bool }
   */
  constructor(opts) {
    this.o = opts;
    this.loop = opts.loop;
    this.http = opts.http;
    this.max = opts.http === 'h1' ? 1 : opts.maxStreams;
    const s = { ordered: opts.http !== 'h3', slowStartAfterIdle: opts.slowStartAfterIdle, stats: opts.stats };
    this.up = new Sender(opts.loop, opts.up, s);
    this.down = new Sender(opts.loop, opts.down, s);
    this.born = opts.loop.now;
    this.idleSince = opts.loop.now;
  }

  /** Start the handshake. Ready runs at once when nothing has to be waited for. */
  open() {
    const o = this.o, quic = this.http === 'h3';
    const early = o.resumed && o.earlyData && (quic || o.tls);
    const cpuMs = !o.tls && !quic ? 0 : o.resumed ? o.resumeMs : o.signMs;
    const secure = (then) => {
      if (early) { if (cpuMs) this.job = o.serverCpu(cpuMs, () => { this.job = null; }); return then(); }
      this.exchange(cpuMs, then);
    };
    if (quic) return secure(() => this.ready());
    this.exchange(0, () => (o.tls ? secure(() => this.ready()) : this.ready()));
  }

  /** One handshake round trip, with server work in the middle. A lost packet waits for the timer. */
  exchange(cpuMs, then, tries = 0) {
    if (this.state === 'closed') return;
    const { up, down } = this;
    const lost = up.path.loss.next(1).length || down.path.loss.next(1).length;
    if (lost) {
      const rto = (up.srtt === null ? us(N.initialRtoMs) : up.rto()) * 2 ** Math.min(tries, 6);
      this.o.stats.handshakeRetries = (this.o.stats.handshakeRetries || 0) + 1;
      this.timer = this.loop.after(rto, () => this.exchange(cpuMs, then, tries + 1));
      return;
    }
    const out = up.oneWay(), back = down.oneWay();
    const reply = (at) => {
      this.timer = this.loop.after(at, () => {
        if (this.state === 'closed') return;
        if (this.o.refused()) return this.close(true);
        this.rounds++;
        up.sample(out + back); down.sample(out + back);
        then();
      });
    };
    if (!cpuMs) return reply(out + back);
    this.timer = this.loop.after(out, () => {
      if (this.state === 'closed') return;
      if (this.o.refused()) { this.timer = this.loop.after(back, () => this.close(true)); return; }
      this.job = this.o.serverCpu(cpuMs, () => { this.job = null; reply(back); });
    });
  }

  ready() {
    if (this.state !== 'connecting') return;
    this.state = 'ready';
    const w = this.waiting;
    this.waiting = [];
    for (const x of w) x.ready(this);
  }

  /** Kill it. Anyone waiting for the handshake, or for bytes, is told. */
  close(refused = false) {
    if (this.state === 'closed') return;
    this.state = 'closed';
    this.loop.cancel(this.timer);
    // Handshake work still waiting for the server's CPU goes with the connection: a server drops a closed socket.
    if (this.job) { this.o.cancelCpu(this.job); this.job = null; }
    const w = this.waiting, msgs = [...this.up.close(), ...this.down.close()];
    this.waiting = [];
    this.pool?.drop(this);
    this.onClose?.();
    for (const x of w) x.fail(refused);
    for (const m of msgs) m.fail?.();
    this.pool?.serve();
  }
}

/** Connections from one client (a user, or a server) to one server. */
export class Pool {
  conns = [];
  queue = new Deque(); // requests waiting for a connection
  constructor({ loop, size, timeoutMs, idleMs, maxAgeMs = 0, keepAlive = true, make, stats }) {
    Object.assign(this, { loop, size, timeoutMs, idleMs, maxAgeMs, keepAlive, make, stats });
  }

  /** Close what has been idle or alive too long. Looked at when a connection is wanted. */
  expire() {
    const now = this.loop.now;
    for (let i = this.conns.length - 1; i >= 0; i--) {
      const c = this.conns[i];
      if (!c || c.streams) continue;
      if (now - c.idleSince > us(this.idleMs) || (this.maxAgeMs && now - c.born > us(this.maxAgeMs))) c.close();
    }
  }

  drop(c) {
    const i = this.conns.indexOf(c);
    if (i >= 0) this.conns.splice(i, 1);
  }

  /** Past its maximum age: it takes no new requests and closes when the last one is done. */
  old(c) { return this.maxAgeMs > 0 && this.loop.now - c.born > us(this.maxAgeMs); }

  free() {
    // The least loaded ready connection, else one still connecting.
    let best = null;
    for (const c of this.conns) {
      if (c.streams >= c.max || this.old(c)) continue;
      if (!best || (c.state === 'ready') > (best.state === 'ready') || (c.state === best.state && c.streams < best.streams)) best = c;
    }
    return best;
  }

  /** `got(conn)` when a connection is ready for this request, else `failed(reason)`. Returns a ticket. */
  acquire(got, failed) {
    const ticket = { got, failed, conn: null, done: false, timer: null, released: false };
    this.expire();
    const c = this.free();
    if (c && !this.queue.length) this.use(ticket, c);
    else if (this.conns.length < this.size && !this.queue.length) this.use(ticket, this.open(), true);
    else {
      this.stats.poolWaits = (this.stats.poolWaits || 0) + 1;
      this.queue.push(ticket);
      ticket.timer = this.loop.after(us(this.timeoutMs), () => {
        if (ticket.done || ticket.conn) return;
        ticket.done = true;
        this.queue.remove(ticket);
        this.stats.poolTimeouts = (this.stats.poolTimeouts || 0) + 1;
        failed('pool_timeout');
      });
    }
    return ticket;
  }

  open() {
    const c = this.make();
    c.pool = this;
    this.conns.push(c);
    return c;
  }

  use(ticket, c, fresh = false) {
    this.loop.cancel(ticket.timer);
    ticket.conn = c;
    c.streams++;
    if (!fresh) this.stats.reused = (this.stats.reused || 0) + 1;
    if (c.state === 'ready') { if (!ticket.done) ticket.got(c); return; }
    this.await(ticket, c, fresh);
  }

  /** Apart from use(), so that a connection that is ready costs no closures. */
  await(ticket, c, fresh) {
    c.waiting.push({
      ready: () => { if (!ticket.done) ticket.got(c); },
      fail: () => { if (!ticket.done) { ticket.done = true; ticket.failed('node_down'); } },
    });
    if (fresh) c.open();
  }

  /** A request is finished with its connection (or gave up waiting for one). */
  release(ticket, { broken = false } = {}) {
    if (ticket.released) return;
    ticket.released = true;
    ticket.done = true;
    this.loop.cancel(ticket.timer);
    const c = ticket.conn;
    if (!c) { this.queue.remove(ticket); return; }
    if (c.state !== 'closed') {
      c.streams--;
      c.idleSince = this.loop.now;
      // HTTP/1.1 cannot abandon a request without closing the connection.
      if ((broken && c.http === 'h1') || (!c.streams && (!this.keepAlive || this.old(c)))) return c.close();
    }
    this.serve();
  }

  /** Give waiting requests whatever has come free. */
  serve() {
    if (this.serving) return;
    this.serving = true;
    for (;;) {
      const t = this.queue.peek();
      if (!t) break;
      if (t.done) { this.queue.shift(); continue; }
      const c = this.free();
      if (c) { this.queue.shift(); this.use(t, c); }
      else if (this.conns.length < this.size) { this.queue.shift(); this.use(t, this.open(), true); }
      else break;
    }
    this.serving = false;
  }

  closeAll() {
    for (const c of [...this.conns]) c.close();
  }
}
export { Loss };
