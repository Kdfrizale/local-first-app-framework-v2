// One direction of a connection, a round trip at a time: the sender puts as many segments on the wire
// as its window allows, hears about them a round trip later, and grows or cuts the window.
// Not modelled: single packets and their acknowledgements, delayed ACKs, tail loss probes, CUBIC, BBR.
// The congestion control is Reno.
import { N } from './netconfig.js';

const us = (ms) => Math.round(ms * 1000);

/** Which of the next n segments are lost: each one independently with chance p, or in bursts. */
export class Loss {
  constructor(p, rng, burst = 0) {
    this.p = p; this.rng = rng; this.burst = burst > 1 ? burst : 0;
    this.bad = false;
    this.left = p > 0 ? this.run(false) : Infinity;
  }
  /** Failures before the first success at chance q. */
  geometric(q) { return q >= 1 ? 0 : Math.floor(Math.log(1 - this.rng()) / Math.log(1 - q)); }
  /** Length of the next good or bad stretch (Gilbert's two states, whose long-run loss share is p). */
  run(bad) {
    if (!this.burst) return this.geometric(this.p);
    const q = bad ? 1 / this.burst : this.p / (this.burst * (1 - this.p));
    return this.geometric(q) + 1;
  }
  /** Offsets (ascending) of the lost segments among the next n. */
  next(n) {
    if (this.p <= 0) return NONE;
    let out = NONE;
    if (!this.burst) {
      while (this.left < n) { if (out === NONE) out = []; out.push(this.left); this.left += 1 + this.geometric(this.p); }
      this.left -= n;
      return out;
    }
    for (let i = 0; i < n;) {
      const k = Math.min(this.left, n - i);
      if (this.bad) { if (out === NONE) out = []; for (let j = 0; j < k; j++) out.push(i + j); }
      i += k; this.left -= k;
      if (!this.left) { this.bad = !this.bad; this.left = this.run(this.bad); }
    }
    return out;
  }
}
const NONE = Object.freeze([]);

/**
 * `path`: { owd, jitter (both µs), loss, rng, stages }. A stage is one link with a limited rate that
 * serialises what crosses it, first come first served: { q: FifoServer, mbps, buffer (bytes), queued }.
 * `ordered`: true for TCP (nothing is handed up past a missing segment), false for QUIC streams.
 */
export class Sender {
  cwnd = N.initialWindow;
  ssthresh = Infinity;
  maxWindow = N.maxWindow;
  inflight = 0;
  unsent = 0; // segments waiting for their first send
  queue = []; // messages with unsent segments, taken in turn
  turn = 0;
  rtx = []; // lost segments waiting to be sent again: { msg, seq }
  nextSeq = 0;
  recover = 0; // losses below this sequence number have already cut the window
  holes = new Set(); // lost and not yet arrived (TCP)
  blocked = []; // messages that are complete but stuck behind a hole (TCP)
  acks = []; // rounds that need no reaction, applied when something is next sent
  wake = null;
  srtt = null; rttvar = 0; backoff = 1;
  rounds = 0; // rounds sent, so later ones can be told from earlier ones
  pending = []; // losses not yet shown by enough later acknowledgements, each waiting on its timer
  lastSend = null; lastArrival = 0;
  closed = false;
  live = new InOrder();

  constructor(loop, path, { ordered = true, slowStartAfterIdle = true, stats = {} } = {}) {
    this.loop = loop; this.path = path; this.ordered = ordered;
    this.idleRestart = slowStartAfterIdle; this.stats = stats;
  }

  count(name, by = 1) { this.stats[name] = (this.stats[name] || 0) + by; }

  /** A round trip time sample, in µs (RFC 6298). */
  sample(rtt) {
    if (this.srtt === null) { this.srtt = rtt; this.rttvar = rtt / 2; }
    else { this.rttvar = 0.75 * this.rttvar + 0.25 * Math.abs(this.srtt - rtt); this.srtt = 0.875 * this.srtt + 0.125 * rtt; }
  }
  /** TCP's retransmission timeout (RFC 6298, Linux floor), or QUIC's probe timeout (RFC 9002). */
  rto() {
    if (this.srtt === null) return us(N.initialRtoMs);
    return Math.round(this.ordered ? this.srtt + Math.max(us(N.minRtoMs), 4 * this.rttvar)
      : this.srtt + Math.max(us(1), 4 * this.rttvar) + us(N.quicAckDelayMs));
  }
  oneWay() { const p = this.path; return p.owd + (p.jitter ? Math.round(p.rng() * p.jitter) : 0); }

  /** Queue `bytes`. `done` runs when the receiver has all of them, `fail` if the connection dies first. */
  send(bytes, done, fail) {
    const segs = Math.max(1, Math.ceil(bytes / N.mssBytes));
    const msg = { bytes, segs, unsent: segs, left: segs, maxSeq: -1, done, fail, over: false };
    if (this.idleRestart && this.lastSend !== null) {
      this.drain();
      if (!this.inflight && this.loop.now - this.lastSend > this.rto()) this.cwnd = Math.min(this.cwnd, N.initialWindow);
    }
    if (this.queue.length) this.queue.push(msg); else this.queue = [msg];
    this.live.add(msg);
    this.unsent += segs;
    this.pump();
    return msg;
  }

  /** The receiver no longer wants a message. What is already in a TCP stream still has to get through. */
  cancel(msg) {
    if (msg.over) return;
    msg.over = true;
    this.live.delete(msg);
    const i = this.queue.indexOf(msg);
    if (i >= 0) { this.queue.splice(i, 1); this.unsent -= msg.unsent; msg.unsent = 0; if (i < this.turn) this.turn--; }
    if (!this.ordered) this.rtx = this.rtx.filter((r) => r.msg !== msg);
    this.pump();
  }

  close() {
    if (this.closed) return [];
    this.closed = true;
    this.loop.cancel(this.wake);
    for (const p of this.pending) this.loop.cancel(p.timer);
    this.pending = [];
    const lost = [...this.live];
    for (const m of lost) m.over = true;
    this.live.clear(); this.queue = []; this.rtx = []; this.blocked = []; this.unsent = 0;
    return lost;
  }

  /** Apply the rounds whose acknowledgement is due: free the window and grow it. */
  drain() {
    const acks = this.acks, now = this.loop.now;
    for (let i = 0; i < acks.length;) {
      const a = acks[i];
      if (a.at > now) { i++; continue; }
      // As splice(i, 1), without making an array for what was removed.
      for (let j = i + 1; j < acks.length; j++) acks[j - 1] = acks[j];
      acks.pop();
      this.inflight -= a.w;
      this.sample(a.rtt);
      this.backoff = 1;
      if (a.limited) this.grow(a.w);
      if (this.pending.length) this.seen(a.no, a.w);
    }
  }

  /** A later round arrived: each of its segments is one more acknowledgement showing an earlier gap. */
  seen(no, segments) {
    for (const p of this.pending.slice()) {
      if (no <= p.no) continue;
      p.dups += segments;
      if (p.dups >= N.dupAcks) { this.forget(p); p.recover(); }
    }
  }
  forget(p) {
    this.loop.cancel(p.timer);
    const i = this.pending.indexOf(p);
    if (i >= 0) this.pending.splice(i, 1);
  }
  grow(acked) {
    if (this.cwnd < this.ssthresh) { // slow start: one more segment per segment acknowledged
      const room = this.ssthresh - this.cwnd;
      if (acked <= room) this.cwnd += acked;
      else this.cwnd = this.ssthresh + (acked - room) / this.ssthresh;
    } else this.cwnd += acked / Math.floor(this.cwnd); // one more segment per round trip
    this.cwnd = Math.min(this.cwnd, this.maxWindow);
  }

  pump() {
    if (this.closed) return;
    this.drain();
    for (;;) {
      const room = Math.floor(this.cwnd) - this.inflight, w = Math.min(room, this.rtx.length + this.unsent);
      if (w <= 0) break;
      this.transmit(this.fill(w));
    }
    if (this.rtx.length || this.unsent || this.pending.length) this.arm();
  }

  /** Something is waiting for the window: wake at the next acknowledgement. */
  arm() {
    let at = Infinity;
    for (const a of this.acks) at = Math.min(at, a.at);
    if (at === Infinity) return;
    if (this.wake) { if (this.wake.key <= at) return; this.loop.cancel(this.wake); }
    this.wake = this.loop.at(at, () => { this.wake = null; this.pump(); });
  }

  /** The next w segments: retransmissions first, then new data, messages taking turns. */
  fill(w) {
    // Nearly every round is one chunk: a list made around the first one holds no spare room.
    let chunks = null;
    let need = w;
    while (need && this.rtx.length) {
      const r = this.rtx.shift(), c = { msg: r.msg, seq: r.seq, n: 1, again: true, timedOut: r.timedOut };
      if (chunks) chunks.push(c); else chunks = [c];
      need--;
    }
    while (need) {
      if (this.turn >= this.queue.length) this.turn = 0;
      const msg = this.queue[this.turn];
      const n = Math.min(msg.unsent, Math.max(1, Math.ceil(need / this.queue.length)));
      const c = { msg, seq: this.nextSeq, n, again: false, timedOut: undefined };
      if (chunks) chunks.push(c); else chunks = [c];
      this.nextSeq += n;
      msg.maxSeq = this.nextSeq - 1;
      msg.unsent -= n;
      this.unsent -= n;
      need -= n;
      if (msg.unsent) this.turn++; else this.queue.splice(this.turn, 1);
    }
    // Every field a round ever has, so that setting one later does not grow the object.
    return { chunks: chunks ?? [], w, sent: 0, no: 0, limited: false, ser: 0, lost: NONE, missing: NONE, rtt: 0, at: 0, sender: null };
  }

  transmit(f) {
    this.inflight += f.w;
    this.lastSend = this.loop.now;
    f.sent = this.loop.now;
    f.no = ++this.rounds;
    // Only a sender that is using its window may grow it (as Linux does).
    f.limited = this.cwnd < this.ssthresh ? this.cwnd < 2 * this.inflight : this.inflight >= Math.floor(this.cwnd);
    const p = this.path;
    let lost = p.loss.next(f.w);
    let bytes = 0;
    for (const c of f.chunks) bytes += c.n * (c.msg.bytes / c.msg.segs);
    f.ser = 0;
    this.count('segments', f.w);
    if (!p.stages.length) return this.onWire(f, lost); // no link to queue for
    const cross = (i) => {
      const s = p.stages[i];
      if (!s) return this.onWire(f, lost);
      let size = bytes;
      // Past what the path holds in one round trip plus the link's buffer, the end of the round is dropped.
      const room = s.buffer && s.buffer + (s.mbps * 2 * p.owd) / 8 - s.queued;
      if (s.buffer && size > room) {
        const fits = Math.max(0, Math.floor((room / size) * f.w));
        const all = new Set(lost);
        for (let k = fits; k < f.w; k++) all.add(k);
        this.count('bufferDrops', f.w - fits);
        lost = [...all].sort((a, b) => a - b);
        size = (size * fits) / f.w;
      }
      const t = Math.round((size * 8) / s.mbps);
      f.ser = Math.max(f.ser, t);
      s.queued += size;
      s.q.add(t, () => { s.queued -= size; cross(i + 1); });
    };
    cross(0);
  }

  /** The last bit of a round has left the slowest link. */
  onWire(f, lost) {
    if (this.closed) return;
    const now = this.loop.now;
    f.lost = lost;
    this.count('lostSegments', lost.length);
    // Each missing segment is remembered, so TCP holds later data back.
    f.missing = lost.length ? lost.map((k) => locate(f.chunks, k)) : NONE;
    if (this.ordered) for (const m of f.missing) this.holes.add(m.seq);
    const arrive = this.lastArrival = Math.max(this.lastArrival, now + this.oneWay());
    f.sender = this;
    this.loop.at(arrive, deliverRound, f);
    const back = this.oneWay(), rtt = arrive + back - f.sent; // time queued behind other rounds included
    f.rtt = rtt;
    if (!lost.length) {
      // The first segment's acknowledgement is what lets the next round start. A window bigger than
      // the path (its sending takes longer than the round trip) keeps the link busy with no gap.
      f.at = Math.max(now, arrive + back - f.ser + Math.round(f.ser / f.w));
      this.acks.push(f);
      if (this.rtx.length || this.unsent || this.pending.length) this.arm();
    } else this.loop.at(arrive + back, () => this.onLoss(f));
  }

  deliver(f) {
    if (this.closed) return;
    let k = 0, j = 0;
    const lost = f.lost;
    for (const c of f.chunks) {
      let got = 0;
      for (let i = 0; i < c.n; i++, k++) {
        if (j < lost.length && lost[j] === k) { j++; continue; }
        got++;
        if (c.again && this.ordered) this.holes.delete(c.seq);
      }
      const msg = c.msg;
      msg.left -= got;
      if (got && !msg.left) this.blocked.push(msg);
    }
    this.release();
  }

  /** Hand complete messages up. TCP can only do so up to the first missing segment. */
  release() {
    if (!this.blocked.length) return;
    if (this.blocked.length === 1 && !this.holes.size) { // the usual case: one message, nothing missing
      const m = this.blocked.pop();
      if (m.over) return;
      m.over = true;
      this.live.delete(m);
      return m.done?.();
    }
    let first = Infinity;
    if (this.ordered) for (const s of this.holes) first = Math.min(first, s);
    const ready = [], wait = [];
    for (const m of this.blocked) (m.maxSeq < first ? ready : wait).push(m);
    this.blocked = wait;
    if (wait.length && ready.length === 0) return;
    if (this.ordered) ready.sort((a, b) => a.maxSeq - b.maxSeq);
    for (const m of ready) {
      if (m.over) continue;
      m.over = true;
      this.live.delete(m);
      m.done?.();
    }
  }

  onLoss(f) {
    if (this.closed) return;
    this.drain(); // rounds already acknowledged are no longer in flight
    const n = f.lost.length, got = f.w - n, first = f.lost[0];
    this.inflight -= got; // what arrived is acknowledged; what was lost is still counted
    if (got) { this.sample(f.rtt); if (this.pending.length) this.seen(f.no, got); }
    // Acknowledgements that show the gap: segments behind the first hole, and new data that the
    // acknowledgements before the hole release at once. Later rounds are counted as they arrive.
    const dups = f.w - 1 - first - (n - 1) + Math.min(this.unsent, first);
    // TCP cannot tell that a retransmission was lost again. QUIC can: each sending has a new number.
    const again = this.ordered && f.chunks.some((c) => c.again && f.missing.some((m) => m.seq === c.seq));
    const timedOut = f.chunks.some((c) => c.timedOut);
    const flight = f.w + Math.max(0, this.inflight - n);
    const resend = (byTimer, atOnce) => {
      if (this.closed) return;
      this.inflight -= n;
      for (const m of f.missing) if (this.ordered || !m.msg.over) this.rtx.push({ msg: m.msg, seq: m.seq, timedOut: byTimer });
      if (atOnce && this.rtx.length && Math.floor(this.cwnd) <= this.inflight) this.transmit(this.fill(1));
      this.pump();
    };
    const halve = () => {
      if (f.missing[n - 1].seq < this.recover) return; // one cut for each window of data (RFC 6582)
      this.ssthresh = Math.max(Math.floor(flight / 2), 2);
      this.cwnd = this.ssthresh;
      this.recover = this.nextSeq;
    };
    // A fast retransmit goes out at once, even with the new window already full (RFC 5681).
    const recover = () => { this.count('fastRetransmits'); halve(); resend(false, true); };
    if (dups >= N.dupAcks && !again) return recover();
    // The timer restarts when an acknowledgement moves on (RFC 6298), which segments before the hole do.
    const from = first > 0 ? this.loop.now : f.sent;
    const p = { no: f.no, dups: again ? -Infinity : dups, recover, timer: null };
    p.timer = this.loop.at(Math.max(this.loop.now, from + this.rto() * this.backoff), () => {
      if (this.closed) return;
      this.forget(p);
      this.count('timeouts');
      this.backoff = Math.min(64, this.backoff * 2);
      if (!this.ordered) halve(); // a QUIC probe does not collapse the window (RFC 9002)
      else {
        // A segment already resent by the timer does not lower the threshold again (RFC 5681).
        if (!timedOut) this.ssthresh = Math.max(Math.floor(flight / 2), 2);
        this.cwnd = 1;
        this.recover = this.nextSeq;
      }
      resend(true);
    });
    this.pending.push(p);
    if (this.acks.length) this.arm();
  }
}

const deliverRound = (f) => f.sender.deliver(f);

/** The messages on the way, oldest first. Seldom more than a few, where a list costs less than a Set. */
class InOrder {
  a = [];
  get size() { return this.a.length; }
  add(x) { this.a.push(x); }
  delete(x) {
    const a = this.a, i = a.indexOf(x);
    if (i < 0) return;
    for (let j = i + 1; j < a.length; j++) a[j - 1] = a[j];
    a.pop();
  }
  clear() { this.a.length = 0; }
  [Symbol.iterator]() { return this.a[Symbol.iterator](); }
}

/** The message and sequence number of the k-th segment of a round. */
function locate(chunks, k) {
  for (const c of chunks) {
    if (k < c.n) return { msg: c.msg, seq: c.seq + k };
    k -= c.n;
  }
  throw new Error('segment outside its round');
}
