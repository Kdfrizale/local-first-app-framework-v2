// A server with a `call` policy does not just pass a request on: it makes a call of its own, waits for the
// answer with its own patience, and may try again. Each try is a separate piece of work below it, so a try
// that was given up on can still be running while the next one starts. That is how retries multiply.
//
//   node.cfg.call = { timeoutMs, retries, backoffMs, maxBackoffMs, jitter: 'full' | 'none',
//                     budget: 0.1, breaker: true | {...}, throttle: true | {...}, cancel: false }
//
// The waiting request is `parent`; one try is `call`. The call holds its own slots, locks and spans.
import { RetryBudget, Breaker, Throttle, backoff } from './overload.js';
import { RETRYABLE, ANSWERED } from './reasons.js';

const us = (ms) => Math.round(ms * 1000);

export class Calls {
  states = new Map(); // caller node -> its budget, throttle and one breaker per target
  constructor(sim) { this.sim = sim; }

  /** What a node remembers about its calls. Lost when it crashes, and started again when a setting changes. */
  state(node) {
    let s = this.states.get(node);
    if (!s) this.states.set(node, (s = { budget: null, throttle: null, throttleCfg: null, breakers: new Map(), breakerCfg: null }));
    return s;
  }
  forget(node) { this.states.delete(node); }
  budget(state, p) {
    if (state.budget?.ratio !== p.budget) state.budget = new RetryBudget(p.budget, p.budgetBurst);
    return state.budget;
  }
  throttle(state, p) {
    if (state.throttleCfg !== p.throttle) {
      state.throttleCfg = p.throttle;
      state.throttle = new Throttle(p.throttle, this.sim.rng.throttle);
    }
    return state.throttle;
  }
  breaker(state, to, cfg) {
    if (state.breakerCfg !== cfg) { state.breakerCfg = cfg; state.breakers.clear(); }
    let b = state.breakers.get(to);
    if (!b) state.breakers.set(to, (b = new Breaker(cfg === true ? {} : cfg)));
    return b;
  }

  /** `parent`, at `from`, needs an answer from further down. */
  start(parent, from) {
    const p = from.cfg.call, state = this.state(from);
    parent.tries = 0;
    parent.lastTarget = null;
    if (p.budget != null) this.budget(state, p).deposit();
    this.attempt(parent, from);
  }

  attempt(parent, from) {
    const sim = this.sim;
    if (parent.stopped) return;
    // No time left: nothing is sent, and it says nothing about the other side.
    if (sim.sc.deadlineAware && sim.t >= parent.deadline) return sim.complete(parent, false, 'deadline_exceeded');
    const p = from.cfg.call || {}, state = this.state(from), count = sim.stats.overload;
    let cands = sim.targetsFor(from.id, parent);
    if (!cands.length) return sim.complete(parent, false, sim.noHealthy ? 'no_healthy_target' : 'incomplete_path');
    if (p.throttle && this.throttle(state, p).refuses(sim.t)) {
      count.throttled++;
      return sim.complete(parent, false, 'throttled');
    }
    if (p.breaker) {
      cands = cands.filter((n) => this.breaker(state, n, p.breaker).allows(sim.t));
      if (!cands.length) {
        count.circuitRefused++;
        return sim.complete(parent, false, 'circuit_open');
      }
    }
    // A retry goes somewhere else when there is somewhere else.
    if (cands.length > 1 && parent.lastTarget) cands = cands.filter((n) => n !== parent.lastTarget);
    const to = sim.choose(from, cands);
    parent.lastTarget = to;

    const call = sim.newRequest(parent.type, parent);
    call.parent = parent;
    call.caller = call.at = from;
    call.target = to;
    call.vis = parent.vis;
    call.visited = parent.visited.slice();
    call.probe = p.breaker ? this.breaker(state, to, p.breaker).start() : false;
    call.memory = state; // the caller's memory when the call was made: a restart loses it
    call.published = false;
    const patience = p.timeoutMs ?? sim.timeoutMs;
    call.deadline = sim.t + patience;
    // Passing the deadline down: nothing below has longer than the request that asked for it.
    if (sim.sc.deadlineAware) call.deadline = Math.min(call.deadline, parent.deadline);
    call.due = call.deadline === Infinity ? Infinity : us(call.deadline);
    parent.child = call;
    sim.live.add(call);
    count.calls++;
    parent.callSpan = sim.openSpan(parent, 'call', to.id, from.id);
    parent.callSpan.a = `try ${parent.tries + 1}`;
    call.timer = sim.loop.at(call.due, () => this.giveUp(call));
    sim.hop(call, from, to);
  }

  /** The caller's patience is over. The work below carries on unless it is cancelled. */
  giveUp(call) {
    if (call.settled) return;
    const sim = this.sim;
    call.clientGone = true;
    const cancel = call.caller.cfg.call?.cancel || sim.sc.cancelOnTimeout;
    const probe = call.probe;
    if (cancel && !call.stopped) this.abort(call);
    else if (sim.wire) sim.wire.giveUp(call);
    call.probe = probe;
    call.settled = false;
    this.result(call, false, 'dependency_timeout');
  }

  /**
   * A queue has stored the message. That answers the publish: nobody waiting above gives up on it or sends
   * it again. What is left is the job itself, which only the client's own patience limits.
   */
  published(leaf) {
    for (let call = leaf; call.parent; call = call.parent) {
      if (call.published) continue;
      this.record(call, true);
      call.published = true;
      this.sim.loop.cancel(call.timer);
      call.deadline = call.root.deadline;
    }
  }
  /** Tell the caller's breaker and throttle how the other side coped. */
  record(call, healthy) {
    const p = call.caller.cfg.call || {}, state = call.memory;
    if (p.breaker && this.breaker(state, call.target, p.breaker).record(this.sim.t, healthy, call.probe)) this.sim.stats.overload.opened++;
    state.throttle?.answered(this.sim.t, healthy);
  }

  /** Stop a call whose answer is no longer wanted, with everything below it. */
  abort(call) {
    const sim = this.sim;
    call.settled = true;
    sim.loop.cancel(call.timer);
    if (call.probe) { // it will never report back: let another probe go
      const b = call.memory.breakers.get(call.target);
      if (b) b.probing = false;
      call.probe = false;
    }
    if (call.stopped) return;
    call.aborted = true;
    sim.cancelJob(call);
    sim.complete(call, false, 'cancelled');
  }

  /** One try is over, one way or another. */
  result(call, ok, reason) {
    if (call.settled) return;
    call.settled = true;
    const sim = this.sim, { parent, caller: from } = call;
    sim.loop.cancel(call.timer);
    const p = from.cfg.call || {}, state = this.state(from), count = sim.stats.overload;
    if (!call.published) this.record(call, ok || ANSWERED.has(reason));
    if (parent.child !== call || parent.stopped) return;
    parent.child = null;
    sim.closeSpan(parent.callSpan);
    // Copies, so that closing the parent's trace does not touch a try that is still running.
    for (const sp of call.spans) parent.spans.push(sp.e < 0 ? { ...sp, e: sim.t, st: 'cut' } : { ...sp });
    if (ok) {
      parent.readV = call.readV; // what the source held, for a cache that fills from this answer (data.js)
      return sim.complete(parent, true);
    }
    const late = sim.sc.deadlineAware && sim.t >= parent.deadline;
    if (RETRYABLE.has(reason) && parent.tries < (p.retries ?? 0) && !late && !call.published) {
      if (p.budget != null && !this.budget(state, p).take()) count.budgetRefused++;
      else {
        parent.tries++;
        count.callRetries++;
        const wait = backoff(p.backoffMs, p.maxBackoffMs, p.jitter, parent.tries, sim.rng.calls);
        parent.retryEv = sim.schedule(wait, () => { parent.retryEv = null; this.attempt(parent, from); });
        return;
      }
    }
    sim.complete(parent, false, reason);
  }
}
