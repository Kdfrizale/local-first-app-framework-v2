// Spreads a simulation over a few workers in small chunks, so results can be
// shown while it runs and a run can be dropped the moment the question changes.
// Each chunk has its own seed, so an answer does not depend on how many workers
// there were or which finished first.
import { mergeTally } from './core.js';
import { subSeed } from './rng.js';

export function createPool(size = Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 1))) {
  const slots = []; // { send(message), busy }
  const waiting = []; // chunks not yet started
  const pending = new Map(); // id -> chunk
  let nextId = 1;
  let inline = false;

  let heard = false; // a worker has answered at least once
  let watchdog;

  function settle(slot, reply) {
    heard = true;
    clearTimeout(watchdog);
    slot.busy = false;
    const chunk = pending.get(reply.id);
    pending.delete(reply.id);
    if (chunk && !chunk.run.stopped) chunk.done(reply);
    pump();
  }

  async function useThisThread() {
    inline = true;
    for (const chunk of pending.values()) waiting.unshift(chunk);
    pending.clear();
    for (const s of slots) s.stop?.();
    slots.length = 0;
    const { createHandler } = await import('./handle.js');
    const handle = createHandler();
    const slot = { busy: false, send: (message) => setTimeout(() => settle(slot, handle(message)), 0) };
    slots.push(slot);
    pump();
  }

  function addWorker() {
    const worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
    const slot = { busy: false, send: (m) => worker.postMessage(m), stop: () => worker.terminate() };
    worker.onmessage = ({ data }) => settle(slot, data);
    worker.onerror = (event) => {
      event.preventDefault?.();
      if (!inline) useThisThread();
    };
    slots.push(slot);
  }

  try {
    for (let i = 0; i < size; i++) addWorker();
  } catch {
    useThisThread();
  }

  function pump() {
    for (const slot of slots) {
      if (slot.busy) continue;
      let chunk = waiting.shift();
      while (chunk?.run.stopped) chunk = waiting.shift();
      if (!chunk) return;
      slot.busy = true;
      pending.set(chunk.message.id, chunk);
      slot.send(chunk.message);
      // Some places refuse workers without saying so. If none ever answers, do the work here.
      if (!heard && !inline && !watchdog) watchdog = setTimeout(() => !heard && useThisThread(), 10_000);
    }
  }

  const queue = (run, message, done) => waiting.push({ run, message: { id: nextId++, ...message }, done });

  return {
    /** A counted (not sampled) answer. Resolves to null if stopped. */
    exact(game, kind, input) {
      const run = { stopped: false };
      const promise = new Promise((resolve, reject) => {
        run.resolve = resolve;
        queue(run, { type: 'exact', game, kind, input }, (reply) => (reply.error ? reject(new Error(reply.error)) : resolve(reply.result)));
        pump();
      });
      return { promise, stop: () => ((run.stopped = true), run.resolve(null)) };
    },
    /**
     * `trials` worlds of a simulation. onProgress(tally, finished, wanted) is called
     * after each chunk. `from` and `tally` continue an earlier run.
     */
    run({ game, kind, input, trials, chunk = 250, seed = 1, from = 0, tally = null, onProgress }) {
      const run = { stopped: false };
      const job = `${kind}:${seed}:${JSON.stringify(input)}`;
      const chunks = Math.ceil(trials / chunk);
      let left = chunks;
      const parts = new Array(chunks);
      let merged = 0;
      let total = tally;
      const promise = new Promise((resolve, reject) => {
        run.resolve = resolve;
        for (let i = 0; i < chunks; i++) {
          queue(run, { type: 'sim', job, game, kind, input, trials: chunk, seed: subSeed(seed, from + i) }, (reply) => {
            if (reply.error) {
              run.stopped = true;
              return reject(new Error(reply.error));
            }
            // Add the parts in order, so the total is the same every time.
            parts[i] = reply.tally;
            while (parts[merged]) total = mergeTally(total, parts[merged++]);
            left--;
            if (total) onProgress?.(total, (chunks - left) * chunk, chunks * chunk);
            if (!left) resolve({ tally: total, next: from + chunks });
          });
        }
        pump();
      });
      return { promise, stop: () => ((run.stopped = true), run.resolve(null)) };
    },
  };
}
