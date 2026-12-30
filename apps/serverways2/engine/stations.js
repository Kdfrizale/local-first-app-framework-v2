// The three kinds of hardware queue. Work is measured in microseconds.
import { Heap } from './heap.js';

/** A queue that stays fast when long. */
export class Deque {
  a = [];
  h = 0;
  get length() { return this.a.length - this.h; }
  push(x) { this.a.push(x); }
  unshift(x) { if (this.h) this.a[--this.h] = x; else this.a.unshift(x); }
  peek() { return this.a[this.h]; }
  last() { return this.length ? this.a[this.a.length - 1] : undefined; }
  pop() { return this.length ? this.a.pop() : undefined; }
  shift() {
    if (this.h === this.a.length) return undefined;
    const x = this.a[this.h];
    this.a[this.h++] = undefined;
    if (this.h > 64 && this.h * 2 > this.a.length) { this.a = this.a.slice(this.h); this.h = 0; }
    return x;
  }
  remove(x) { const i = this.a.indexOf(x, this.h); if (i >= 0) this.a.splice(i, 1); return i >= 0; }
}

/**
 * Processor sharing: n jobs on c cores each run at min(1, c / n) of a core.
 * `v` is virtual time, the work every running job has received. A job that needs `work` finishes when
 * v reaches v + work, so only the next finish is ever scheduled and no job is stepped.
 * v changes only when the set of jobs or the capacity changes, so reading figures cannot alter a run.
 */
export class SharedCpu {
  v = 0;
  last = 0;
  seq = 0;
  jobs = new Heap();
  ev = null;
  done_ = 0; // core-microseconds of work delivered up to `last`
  constructor(loop, cores, usl = null) { this.loop = loop; this.cores = cores; this.usl = usl; }
  get length() { return this.jobs.size; }
  /** With `usl` ({ alpha, beta }), jobs also get in each other's way: Gunther's Universal Scalability Law. */
  rate() {
    const n = this.jobs.size;
    if (!n) return 0;
    const r = Math.min(1, this.cores / n), u = this.usl;
    return u ? r / (1 + (u.alpha ?? 0) * (n - 1) + (u.beta ?? 0) * n * (n - 1)) : r;
  }
  busyUs() { return this.done_ + (this.loop.now - this.last) * this.rate() * this.jobs.size; }

  advance() {
    const dt = this.loop.now - this.last;
    if (dt > 0) {
      const r = this.rate();
      this.v += dt * r;
      this.done_ += dt * r * this.jobs.size;
      this.last = this.loop.now;
    }
  }
  add(work, done) {
    this.advance();
    this.last = this.loop.now;
    const job = this.jobs.push({ key: this.v + Math.max(0, work), seq: this.seq++, done, pos: -1 });
    this.plan();
    return job;
  }
  remove(job) {
    this.advance();
    if (this.jobs.remove(job)) this.plan();
  }
  setCores(c) {
    if (c === this.cores) return;
    this.advance();
    this.cores = c;
    this.plan();
  }
  clear() {
    this.advance();
    this.loop.cancel(this.ev);
    this.ev = null;
    this.jobs = new Heap();
    this.v = 0;
  }
  plan() {
    const r = this.rate();
    if (r <= 0) { // idle, or no cores at all
      this.loop.cancel(this.ev);
      this.ev = null;
      if (!this.jobs.size) this.v = 0; // restart from 0 so the number never loses precision
      return;
    }
    const at = this.loop.now + Math.max(0, Math.ceil((this.jobs.peek().key - this.v) / r - 1e-6));
    if (this.ev) this.loop.move(this.ev, at); // one event, moved as jobs come and go
    else this.ev = this.loop.at(at, this.onDue);
  }
  onDue = () => this.complete();
  complete() {
    this.ev = null;
    this.advance();
    const done = [this.jobs.pop()]; // the job this event was planned for
    while (this.jobs.size && this.jobs.peek().key <= this.v + 1e-6) done.push(this.jobs.pop());
    this.plan();
    for (const j of done) j.done();
  }
}

/** One server, first come first served: a disk, or a node's network uplink. */
export class FifoServer {
  q = new Deque();
  head = null; // item in service
  ev = null;
  start = 0;
  done_ = 0;
  constructor(loop) { this.loop = loop; }
  get length() { return this.q.length + (this.head ? 1 : 0); }
  busyUs() { return this.done_ + (this.head ? this.loop.now - this.start : 0); }
  add(serviceUs, done) {
    const item = { service: serviceUs, done };
    this.q.push(item);
    if (!this.head) this.next();
    return item;
  }
  next() {
    const item = this.q.shift();
    this.head = item || null;
    if (!item) return;
    this.start = this.loop.now;
    this.ev = this.loop.after(item.service, this.onDue);
  }
  onDue = () => {
    const item = this.head;
    this.done_ += this.loop.now - this.start;
    this.head = null;
    this.ev = null;
    this.next();
    item.done();
  };
  /** Drop an item, waiting or in service. */
  remove(item) {
    if (this.head !== item) { this.q.remove(item); return; }
    this.loop.cancel(this.ev);
    this.done_ += this.loop.now - this.start;
    this.head = null;
    this.next();
  }
  clear() {
    this.done_ = this.busyUs();
    this.loop.cancel(this.ev);
    this.ev = null;
    this.head = null;
    this.q = new Deque();
  }
}
