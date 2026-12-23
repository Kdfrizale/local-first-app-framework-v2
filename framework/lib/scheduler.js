// Decides WHEN to sync, so typing does not turn into a stream of commits.

export const DEFAULT_TIMING = {
  idle: 15_000, // push after this long without edits...
  maxWait: 120_000, // ...but never hold an edit longer than this
  minGap: 30_000, // never commit more often than this (GitHub allows 500 writes/hour)
  poll: 300_000, // look for other devices' changes while the app is on screen
  stale: 15_000, // on focus, skip the check if we looked this recently
};

/** Time (ms since epoch) at which pending edits should be pushed. */
export function pushDue({ now, firstChange, lastChange, lastPush }, timing = DEFAULT_TIMING) {
  const wanted = Math.min(lastChange + timing.idle, firstChange + timing.maxWait);
  return Math.max(now, wanted, lastPush + timing.minGap);
}

export function backoff(failures, random = Math.random()) {
  const base = Math.min(5_000 * 2 ** (failures - 1), 300_000);
  return Math.round(base * (0.5 + random / 2));
}

/**
 * Drives the engine from edits and browser events, and reports a status object:
 * { state, pending, lastSync, message, retryAt }
 */
export function createScheduler(store, engine, timing = store.config.timing) {
  const t = { ...DEFAULT_TIMING, ...timing };
  const listeners = new Set();
  let status = { state: 'idle', pending: false, lastSync: 0, message: '', retryAt: 0 };
  let pushTimer, retryTimer, running, again;
  let firstChange = 0, lastChange = 0, lastPush = 0, failures = 0, blockedUntil = 0;
  let halted = false; // needs the user (bad token, newer app version, corrupt file)

  const set = (patch) => {
    status = { ...status, ...patch };
    listeners.forEach((fn) => fn(status));
  };
  const refreshPending = async () => set({ pending: (await store.dirtyShards()).length > 0 });

  async function sync() {
    if (running) {
      again = true;
      return running;
    }
    if (halted || Date.now() < blockedUntil) return;
    clearTimeout(pushTimer);
    clearTimeout(retryTimer);
    if (!(await store.getMeta('settings'))) {
      await refreshPending();
      return set({ state: 'local', message: '', retryAt: 0 });
    }
    running = (async () => {
      set({ state: 'syncing', message: '', retryAt: 0 });
      const seen = lastChange;
      try {
        const { commits } = await engine.run();
        if (commits) lastPush = Date.now();
        failures = 0;
        blockedUntil = 0;
        if (lastChange === seen) firstChange = 0;
        await refreshPending();
        set({ state: 'synced', lastSync: Date.now() });
        if (status.pending) schedulePush();
      } catch (error) {
        await refreshPending();
        fail(error);
      }
    })().finally(() => {
      running = null;
      if (again) {
        again = false;
        if (!halted && !failures) sync();
      }
    });
    return running;
  }

  function fail(error) {
    const kind = error.kind;
    // A bad token or repository will not fix itself: stop until the user acts.
    // A damaged file or an outdated app can be fixed elsewhere, so keep checking
    // on the normal poll (nothing is pushed while the pull keeps failing).
    const blocked = error.name === 'UpdateRequiredError' || error.name === 'CorruptShardError';
    if (kind === 'auth' || kind === 'missing' || blocked) {
      halted = !blocked;
      return set({ state: 'attention', message: [error.message, error.detail].filter(Boolean).join(' ') });
    }
    failures++;
    const retryAt = error.retryAt || Date.now() + backoff(failures);
    if (kind === 'ratelimit') blockedUntil = retryAt;
    set({ state: kind === 'offline' || !navigator.onLine ? 'offline' : 'waiting', message: error.message, retryAt });
    retryTimer = setTimeout(sync, Math.max(1_000, retryAt - Date.now()));
  }

  function schedulePush() {
    if (halted || failures) return; // a retry is already scheduled
    clearTimeout(pushTimer);
    const now = Date.now();
    firstChange ||= now;
    pushTimer = setTimeout(sync, pushDue({ now, firstChange, lastChange: lastChange || now, lastPush }, t) - now);
  }

  const syncIfStale = () => Date.now() - status.lastSync > t.stale && sync();

  function onVisibility() {
    if (document.visibilityState === 'visible') return syncIfStale();
    // Leaving the app: push now. Best effort, the outbox survives if cut off.
    if (status.pending) sync();
  }

  return {
    start() {
      store.subscribe(({ source }) => {
        if (source !== 'local') return;
        lastChange = Date.now();
        firstChange ||= lastChange;
        set({ pending: true });
        // An edit saved while the app is being closed goes out right away.
        if (document.visibilityState === 'hidden') sync();
        else schedulePush();
      });
      document.addEventListener('visibilitychange', onVisibility);
      window.addEventListener('focus', syncIfStale);
      window.addEventListener('online', () => {
        failures = 0;
        sync();
      });
      window.addEventListener('offline', () => set({ state: status.state === 'local' ? 'local' : 'offline' }));
      setInterval(() => document.visibilityState === 'visible' && sync(), t.poll);
      return sync();
    },
    /** "Sync now" button, and after the user fixes a problem. */
    now() {
      halted = false;
      failures = 0;
      return sync();
    },
    get status() {
      return status;
    },
    subscribe(fn) {
      listeners.add(fn);
      fn(status);
      return () => listeners.delete(fn);
    },
  };
}
