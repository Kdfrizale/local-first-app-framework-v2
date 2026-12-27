// What a system is made of: node kinds, their default hardware and the graph.

/* ============================ model ============================ */

export const ENTRY = -1;
export const WORLD_W = 1400, WORLD_H = 820;
export const ENTRY_POS = { x: 110, y: WORLD_H / 2 };
export const REQ_TYPES = ['cache_read', 'db_read', 'write', 'cpu', 'webhook'];
export const REQ_COLOR = { cache_read: '#34d399', db_read: '#60a5fa', write: '#fbbf24', cpu: '#c084fc', webhook: '#f472b6' };
export const REQ_LABEL = { cache_read: 'Cacheable read', db_read: 'Uncached read', write: 'Write', cpu: 'CPU job', webhook: 'Webhook' };
export const KIND_LABEL = { lb: 'Load balancer', service: 'Service', cache: 'Cache', db: 'Database', queue: 'Queue' };
export const KIND_ICON = { lb: 'lb', service: 'service', cache: 'cache', db: 'db', queue: 'queue' };
const KIND_COST = { lb: 0.1, service: 0.2, cache: 0.15, db: 0.6, queue: 0.1 };
export const KIND_HUE = { lb: '#94a3b8', service: '#22d3ee', cache: '#facc15', db: '#818cf8', queue: '#fb923c' };
export const PREFER = { cache_read: ['cache', 'db'], db_read: ['db'], write: ['db'], cpu: ['service'], webhook: ['queue', 'service'] };
export const BLURB = {
  lb: 'Shares requests between servers, and stops sending to one that has stopped.',
  service: 'Runs your app. Each request it is working on holds a place until it is answered, including time spent waiting on others.',
  cache: 'Keeps recent answers in memory, so the same question is not worked out twice.',
  db: 'Keeps the data. An index lets it find a row without reading the whole table.',
  queue: 'A waiting line for work that can be done a little later.',
};
export const ALGO_LABEL = { round_robin: 'Round robin', least_conn: 'Least connections', least_load: 'Least load (conns + CPU + backlog)', random: 'Random' };
export const REASON_TEXT = {
  stale_read: 'The cache returned data older than the source. The response was fast and wrong, so it counts as a failure.',
  connection_limit: 'Connection pool and backlog were full, so callers were turned away.',
  queue_full: 'The queue reached its max depth and rejected new messages.',
  oom: 'Memory ran out, so the node rejected new work instead of crashing.',
  incomplete_path: 'The request hit a dead end that cannot satisfy its type, such as a write that never reached a Database.',
  dependency_timeout: 'A Service held its connection while waiting on a slow downstream call until the client timed out.',
  timeout: 'The request waited in line for CPU, disk or a queue past the client timeout.',
  deadlock: 'Two write transactions each held a lock the other needed. The database picked the younger one to abort, and the client retries it.',
  deadline_exceeded: 'The request arrived after its deadline, so the server skipped the work.',
  node_down: 'The node had crashed. Requests sent to it, or work it was doing, failed at once.',
  no_healthy_target: 'Every target behind the load balancer is marked down by its health checks.',
};

const MEM = { lb: 512, service: 1024, cache: 2048, db: 4096, queue: 512 };
const CORES = { lb: 2, service: 2, cache: 2, db: 4, queue: 1 };
const CONN = { lb: 50000, service: 200, cache: 5000, db: 100, queue: 5000 };
const BACKLOG = { lb: 0, service: 1000, cache: 2000, db: 1000, queue: 0 };
export const IOPS = { lb: 0, service: 0, cache: 0, db: 4000, queue: 0 };
const NET = { lb: 10000, service: 1000, cache: 10000, db: 10000, queue: 1000 }; // Mbps per size unit

export function defaultCfg(kind, size, lbAlgo = 'least_load') {
  const perConn = kind === 'lb' || kind === 'queue' ? 1 : size;
  return {
    cores: CORES[kind] * size, memMb: MEM[kind] * size, maxConn: CONN[kind] * perConn,
    backlog: BACKLOG[kind] * size, iops: IOPS[kind] * size, netMbps: NET[kind] * size,
    cacheMb: kind === 'cache' ? MEM.cache * size * 0.5 : 0,
    queueMax: kind === 'queue' ? 500 * size : 0, workers: kind === 'queue' ? 4 * size : 0,
    indexCount: kind === 'db' ? 1 : 0, lbAlgo,
    ttlSec: kind === 'cache' ? 600 : 0, invalidateOnWrite: false,
    negTtlSec: 0, // how long a "not found" answer is cached (0: never cached)
    restartWave: null, // deploy wave for this node (1 is first; null: spread by the scenario's rollout)
    drainSec: 0, // before a restart: stop new traffic and wait up to this long for work to finish (0: restart at once)
    ruleCostMs: null, // CPU per request for the scenario's rules at this service (null: as configured by the scenario)
    hbIntervalMs: 1000, hbMisses: 3, // health checks, used by load balancers
  };
}

/** What the whole design costs an hour. Assumed prices; only the differences matter. */
export function costPerHour(g) {
  let c = 0;
  for (const { cfg: k } of g.nodes.values()) c += k.cores * 0.04 + (k.memMb / 1024) * 0.006 + (k.iops / 1000) * 0.03 + (k.netMbps / 1000) * 0.02;
  return c;
}

/** A node's settings at another size: hardware follows the size, the player's choices stay. */
const CHOICES = ['lbAlgo', 'indexCount', 'ttlSec', 'invalidateOnWrite', 'negTtlSec', 'restartWave', 'drainSec', 'ruleCostMs', 'hbIntervalMs', 'hbMisses'];
export function resized(n, size) {
  const cfg = defaultCfg(n.kind, size, n.cfg.lbAlgo);
  for (const k of CHOICES) if (k in n.cfg) cfg[k] = n.cfg[k];
  return cfg;
}

export function baseMemMb(n) {
  switch (n.kind) {
    case 'cache': return n.cfg.cacheMb;
    case 'db': return n.cfg.memMb * 0.6;
    case 'service': return n.cfg.memMb * 0.35;
    case 'queue': return n.cfg.memMb * 0.2;
    default: return n.cfg.memMb * 0.1;
  }
}

export function resetRuntime(n) {
  n.memUsed = baseMemMb(n);
  n.inUse = 0; n.waitQ = []; n.waitW = 0; n.cpu = []; n.disk = []; n.nic = []; n.queue = []; n.queueW = 0; n.drainAcc = 0; n.rr = 0;
  n.store = new Map(); // cache entries, in LRU order: key -> { v, fillT }
  n.locks = new Map(); // database row locks: key -> { holder, queue }
  n.wal = []; n.walBusy = false; // commits waiting for the next log flush
  n.busy = 0; n.diskBusy = 0; n.nicBusy = 0;
  n.down = false; n.lbDown = false; n.draining = false; n.hbGen = 0; // down: crashed. lbDown: the balancer believes it is down. draining: being drained for a restart.
}

export function makeNode(id, kind, x, y, size = 1) {
  const n = { id, kind, x, y, size, cfg: defaultCfg(kind, size) };
  resetRuntime(n);
  return n;
}

export function graphFromPreset(p) {
  const g = { nodes: new Map(), edges: [], nextId: 1 };
  const ids = p.nodes.map(d => {
    const id = g.nextId++;
    const n = makeNode(id, d.k, d.x, d.y, d.size || 1);
    if (d.cfg) Object.assign(n.cfg, d.cfg);
    g.nodes.set(id, n);
    return id;
  });
  for (const [a2, b2] of p.edges) g.edges.push({ from: a2 < 0 ? ENTRY : ids[a2], to: ids[b2] });
  return g;
}
