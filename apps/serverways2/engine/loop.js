// The event loop. Time is a whole number of microseconds. Events at the same time run in the order
// they were scheduled, so a run is fully determined by what was scheduled.
import { Heap } from './heap.js';

export class Loop {
  now = 0;
  seq = 0;
  processed = 0;
  queue = new Heap();

  /** Run fn at time t (µs). A time in the past means now. Returns a handle for cancel(). */
  at(t, fn, arg) {
    if (Number.isNaN(t)) throw new Error('event time is NaN');
    if (t === Infinity) return null; // never
    return this.queue.push({ key: Math.max(this.now, Math.round(t)), seq: this.seq++, fn, pos: -1, arg });
  }
  after(delay, fn) { return this.at(this.now + delay, fn); }
  /** Move an event that is still waiting to time t, as if it were cancelled and scheduled again. */
  move(ev, t) {
    ev.key = Math.max(this.now, Math.round(t));
    ev.seq = this.seq++;
    this.queue.update(ev);
  }
  cancel(ev) { if (ev) this.queue.remove(ev); }

  /** Run every event up to and including time t, then set the clock to t. */
  runUntil(t) {
    const q = this.queue;
    while (q.size && q.peek().key <= t) {
      const ev = q.pop();
      this.now = ev.key;
      this.processed++;
      ev.fn(ev.arg);
    }
    if (t > this.now) this.now = t;
  }
}
