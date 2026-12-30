// What happens when there is too much to do: retries between servers, retry budgets, circuit breakers,
// client-side throttling, and users who click again. Refusing work (shedding, adaptive limits) is in sim.js.
// All of it is off unless a scenario or a node asks for it.

export const PUBLISHED = {
  breaker: { failRate: 0.5, minCalls: 20, windowMs: 10_000, openMs: 5_000 }, // Hystrix defaults
  throttleK: 2, // Google, Site Reliability Engineering, "Handling Overload"
};
export const ASSUMED = { throttleWindowSec: 30, throttleClients: 100, budgetBurst: 10, backoffMs: 100 };

/** The wait before retry number n (1 is the first). */
export function backoff(base, cap, jitter, n, rng) {
  const raw = Math.min(cap ?? Infinity, (base ?? ASSUMED.backoffMs) * 2 ** (n - 1));
  if (jitter === 'none') return raw;
  return Math.min(cap ?? Infinity, raw * (jitter === 'full' ? rng() : 0.5 + rng()));
}

/** Retries may be at most `ratio` of first attempts: each attempt earns that much, each retry costs 1. */
export class RetryBudget {
  tokens = 0;
  constructor(ratio, burst = ASSUMED.budgetBurst) { this.ratio = ratio; this.burst = burst; }
  deposit() { this.tokens = Math.min(this.burst, this.tokens + this.ratio); }
  take() {
    if (this.tokens < 1 - 1e-9) return false;
    this.tokens -= 1;
    return true;
  }
}

/** Sums over the last windowMs, kept in ten buckets so old results drop out. */
class Window {
  buckets = [];
  constructor(windowMs) { this.size = windowMs / 10; }
  add(t, a, b) {
    const i = Math.floor(t / this.size);
    let last = this.buckets[this.buckets.length - 1];
    if (!last || last.i !== i) this.buckets.push((last = { i, a: 0, b: 0 }));
    last.a += a; last.b += b;
  }
  sum(t) {
    const from = Math.floor(t / this.size) - 9, q = this.buckets;
    while (q.length && q[0].i < from) q.shift();
    let a = 0, b = 0;
    for (const x of q) { a += x.a; b += x.b; }
    return [a, b];
  }
}

/** Closed until too large a share of calls fails, then open (no calls), then one probe at a time. */
export class Breaker {
  openUntil = null; // null: closed
  probing = false;
  constructor(cfg) {
    this.cfg = { ...PUBLISHED.breaker, ...cfg };
    this.window = new Window(this.cfg.windowMs);
  }
  allows(t) { return this.openUntil === null || (t >= this.openUntil && !this.probing); }
  /** A call is about to be made. Returns true when it is the probe. */
  start() {
    if (this.openUntil === null) return false;
    return (this.probing = true);
  }
  /** Returns true when this result opened the breaker. */
  record(t, ok, probe) {
    if (this.openUntil !== null) {
      if (!probe) return false; // a late answer to a call made before it opened
      this.probing = false;
      if (ok) { this.openUntil = null; this.window = new Window(this.cfg.windowMs); return false; }
      this.openUntil = t + this.cfg.openMs;
      return true;
    }
    this.window.add(t, ok ? 0 : 1, 1);
    const [fails, calls] = this.window.sum(t);
    if (calls < this.cfg.minCalls || fails / calls < this.cfg.failRate) return false;
    this.openUntil = t + this.cfg.openMs;
    return true;
  }
}

/**
 * A caller that rejects some of its own requests when the other side keeps refusing:
 * p = max(0, (requests - K x accepts) / (requests + 1)). An accept is an answer that shows the other side
 * is coping, right or wrong (ANSWERED in reasons.js). A request is
 * counted when its outcome is known (answered, or refused here), so requests still on their way do not
 * look like refusals.
 *
 * Each client program counts only its own requests. That matters: after a total outage each one still
 * lets a few through, so the first success is found sooner than if they shared one count.
 */
export class Throttle {
  windows = [];
  constructor(cfg, rng, clients = 1) {
    const o = cfg === true ? {} : cfg;
    this.k = o.k ?? PUBLISHED.throttleK;
    this.ms = (o.windowSec ?? ASSUMED.throttleWindowSec) * 1000;
    this.clients = Math.max(1, Math.round(o.clients ?? clients));
    this.rng = rng;
  }
  window(i) { return (this.windows[i] ||= new Window(this.ms)); }
  /** Which client a new request comes from. */
  pick() { return this.clients === 1 ? 0 : Math.floor(this.rng() * this.clients); }
  chance(t, i = 0) {
    const [requests, accepts] = this.window(i).sum(t);
    return Math.max(0, (requests - this.k * accepts) / (requests + 1));
  }
  /** Whether client i refuses a request here, without sending it. */
  refuses(t, i = 0) {
    const p = this.chance(t, i);
    if (p <= 0 || this.rng() >= p) return false;
    this.window(i).add(t, 1, 0);
    return true;
  }
  /** A request client i sent has been answered, or given up on. */
  answered(t, ok, i = 0) { this.window(i).add(t, 1, ok ? 1 : 0); }
}
