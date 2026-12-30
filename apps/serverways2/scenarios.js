// The incidents and the practice challenges. Real outages that inspired some are anonymised.

import { BASIC_SCENARIOS } from './basics.js';
import { NEXT_SCENARIOS } from './next.js';

/* ============================ incidents ============================ */
// Each incident opens with the shipped architecture. Investigate it (a run that collects evidence),
// diagnose the cause from the evidence, then fix the design.
export const INCIDENT_SCENARIOS = [
  {
    id: 'easy-launch-reads', name: 'Incident: product page at launch', durationSec: 60, baseRps: 900,
    spike: { at: 15, dur: 20, mult: 1.8 },
    mix: { cache_read: 0.8, db_read: 0.2, write: 0, cpu: 0, webhook: 0 },
    required: ['lb', 'service', 'db'], maxFailRate: 0.02, maxP95: 250, datasetMb: 6000, workingSetMb: 2000, skew: 1.0,
    incident: {
      tier: 'easy', title: 'The product page that melted at launch',
      alert: 'Product page latency went from 40 ms to over 900 ms within two minutes of a press mention.',
      brief: 'You inherited this architecture. Investigate it before you change anything.',
      constraint: 'Do not resize the database during this incident.',
      preset: { nodes: [{ k: 'lb', x: 330, y: 410 }, { k: 'service', size: 2, x: 600, y: 410 }, { k: 'db', size: 2, x: 880, y: 410 }], edges: [[-1, 0], [0, 1], [1, 2]] },
      diagnose: {
        question: 'What is actually limiting the product page?',
        options: [
          { label: 'The database is too small', ok: false, why: 'A bigger database helps for a few minutes, but it still does every read. The repeated work is the problem.' },
          { label: 'The same product rows are read again and again and nothing absorbs the repeats', ok: true, why: 'A few hundred products make up most views, and every view goes to the database. A cache in front of those reads removes most of that work.' },
          { label: 'The network between the service and the database is slow', ok: false, why: 'Hops inside the cluster take well under a millisecond. The busy tier is the database CPU, not the wire.' },
        ],
      },
      postmortem: {
        mechanism: 'Every product view reads the same few rows from the database. Nothing sits in front of the database to absorb the repeats.',
        fixes: ['Add a cache in front of the product reads, sized to hold the hot products.'],
        traps: ['Doubling the database size helps for a while but leaves the same repeated work in place.'],
      },
    },
  },
  {
    id: 'int-uneven-workers', name: 'Incident: uneven workers', durationSec: 60, baseRps: 1150,
    spike: { at: 15, dur: 20, mult: 1.4 },
    mix: { cache_read: 0, db_read: 0.2, write: 0.2, cpu: 0.6, webhook: 0 },
    required: ['lb', 'service', 'db'], maxFailRate: 0.03, maxP95: 500, datasetMb: 4000, workingSetMb: 2000, skew: 1.0,
    incident: {
      tier: 'intermediate', title: 'Uneven workers',
      alert: 'One large Service node sits at about 40% CPU while a small one saturates and times out. The traffic split looks even on the dashboard.',
      brief: 'The shipped load balancer uses round robin. Investigate the run, then find out why the split looks even but the load is not.',
      constraint: 'Keep the database the same size. Changing the balancer alone may not be enough at this load.',
      preset: {
        nodes: [
          { k: 'lb', x: 300, y: 410, cfg: { lbAlgo: 'round_robin' } },
          { k: 'service', size: 3, x: 640, y: 260 },
          { k: 'service', size: 1, x: 640, y: 560 },
          { k: 'db', size: 3, x: 1000, y: 410 },
        ],
        edges: [[-1, 0], [0, 1], [0, 2], [1, 3], [2, 3]],
      },
      diagnose: {
        question: 'Which of these is the root cause?',
        options: [
          { label: 'The database is too slow', ok: false, why: 'Database CPU stays low. It is not the busy tier.' },
          { label: 'The load balancer sends each service the same share of requests, so the small node runs out of cores', ok: true, why: 'Round robin ignores node size. The small node gets half the CPU jobs with a third of the cores, so it saturates while the large node has headroom.' },
          { label: 'CPU jobs are too expensive', ok: false, why: 'Each job costs the same on both nodes. The problem is where they land, not what they cost.' },
        ],
      },
      postmortem: {
        mechanism: 'Round robin gives every node the same share of requests regardless of size or current load. The smaller node saturates first and its requests queue and time out.',
        fixes: ['Switch the load balancer to least load, so busy nodes receive fewer requests.', 'Also add a third Service node. At this load the two remaining nodes lack headroom even when the split is fair.'],
        traps: ['Adding a small node while keeping round robin spreads the same mismatch more thinly without fixing it.', 'Switching to least load alone still times out a share of requests at this load.'],
      },
    },
  },
  {
    id: 'int-prices-lingered', name: 'Incident: prices that lingered', durationSec: 60, baseRps: 1600,
    spike: { at: 15, dur: 20, mult: 1.6 },
    mix: { cache_read: 0.6, db_read: 0.3, write: 0.1, cpu: 0, webhook: 0 },
    required: ['lb', 'service', 'db', 'cache'], maxFailRate: 0.005, maxP95: 150, datasetMb: 4000, workingSetMb: 2000, skew: 1.0,
    incident: {
      tier: 'intermediate', title: 'Prices that lingered',
      alert: 'Customers see a price on the page that differs from the price charged at checkout. Checkout rejects a growing share of carts.',
      brief: 'Cache looks healthy. Investigate the run and check what the cache is actually returning.',
      constraint: 'Prices change about every five minutes for the hot products.',
      preset: {
        nodes: [
          { k: 'lb', x: 300, y: 410 },
          { k: 'cache', size: 2, x: 520, y: 410, cfg: { ttlSec: 600, invalidateOnWrite: false } },
          { k: 'service', size: 2, x: 740, y: 410 },
          { k: 'db', size: 2, x: 980, y: 410, cfg: { indexCount: 0 } },
        ],
        edges: [[-1, 0], [0, 1], [1, 2], [2, 3]],
      },
      diagnose: {
        question: 'What does the telemetry point to?',
        options: [
          { label: 'The cache is too small', ok: false, why: 'A larger cache raises the hit rate. Here that makes stale answers more common, not fewer.' },
          { label: 'Cache entries outlive the prices they copy, so reads return old prices', ok: true, why: 'Hits are high and many of them are stale. Price writes do not remove cached entries, so an old price lives until the 10-minute TTL expires.' },
          { label: 'The database is overloaded', ok: false, why: 'Database load is low because the cache serves almost every read.' },
        ],
      },
      postmortem: {
        mechanism: 'Prices are cached for ten minutes. Price changes do not invalidate the cache, so reads return the old price until the entry expires. Hit rate and latency look fine, but the answers are wrong. The uncached price reads also scan the table, because no index covers them.',
        fixes: ['Invalidate the cache entry on every price write, before the write is acknowledged.', 'Add an index that covers the price lookup, so the uncached reads stop scanning the table.'],
        traps: ['Adding cache capacity raises the hit rate and makes the wrong answers more common.', 'Invalidating on write alone still leaves the uncached reads scanning the table, and requests time out during the spike.'],
      },
    },
  },
  {
    id: 'adv-search-scans', name: 'Incident: search that scanned', durationSec: 75, baseRps: 2000,
    spike: { at: 25, dur: 20, mult: 1.5 },
    mix: { cache_read: 0.3, db_read: 0.3, write: 0.4, cpu: 0, webhook: 0 },
    required: ['lb', 'service', 'db'], maxFailRate: 0.025, maxP95: 250, datasetMb: 12000, workingSetMb: 4000, skew: 0.9,
    incident: {
      tier: 'advanced', title: 'Search that scanned',
      alert: 'Database disk is saturated and write latency climbs with it. Read p95 goes past 1 second in the spike and stays there after traffic falls back.',
      brief: 'The database has the same CPU and memory as last quarter. Investigate what the disk is doing before you resize anything.',
      constraint: 'Keep the database on the same disk. Changes to the write path are out of scope this week.',
      preset: { nodes: [{ k: 'lb', x: 300, y: 410 }, { k: 'service', size: 2, x: 600, y: 410 }, { k: 'db', size: 2, x: 900, y: 410, cfg: { indexCount: 0, iops: 4000 } }], edges: [[-1, 0], [0, 1], [1, 2]] },
      diagnose: {
        question: 'What is the database spending its disk on?',
        options: [
          { label: 'The disk just needs more IOPS', ok: false, why: 'More IOPS helps a little, but reads still touch far more pages than they need, and the same disk carries every write.' },
          { label: 'Reads scan the whole table because no index covers them, and popular reads repeat without a cache absorbing them', ok: true, why: 'Each uncovered read touches most of the table. The same hot reads then repeat on the disk. Both fixes are needed: index coverage cuts each read, and a cache removes the repeats.' },
          { label: 'The service tier is sending too many queries', ok: false, why: 'Service nodes are waiting on the database, not saturated themselves. Their queue is downstream of the disk.' },
        ],
      },
      postmortem: {
        mechanism: 'Read queries have no matching index, so each one scans most of the table. The scans and the writes share one disk, and popular reads repeat, adding more disk work. Adding one index or one cache is not enough at this load.',
        fixes: ['Add an index that covers the common query shapes.', 'Add a cache in front of the service that is invalidated on every write, so repeated popular reads stop reaching the database without going stale.'],
        traps: ['Adding only an index still leaves enough repeated reads to saturate the disk at peak.', 'A cache that is never invalidated serves stale results to nearly every hit, because the hot keys change under constant writes.', 'Raising IOPS without changing either read path leaves the scans in place.'],
      },
    },
  },
  {
    id: 'int-dead-backend', name: 'Incident: the node that kept getting requests', durationSec: 60, baseRps: 900,
    spike: { at: 9999, dur: 1, mult: 1 },
    mix: { cache_read: 0, db_read: 0.6, write: 0, cpu: 0.4, webhook: 0 },
    required: ['lb', 'service', 'db'], maxFailRate: 0.01, maxP95: 300, datasetMb: 1000, workingSetMb: 100, skew: 0.9, timeoutMs: 1500,
    events: [{ type: 'crash', at: 20, node: 2, recoverAt: 45 }],
    incident: {
      tier: 'intermediate', title: 'The node that kept getting requests',
      alert: 'Errors start the moment one service node stops responding. They continue for several seconds, then stop. Nobody changed anything.',
      brief: 'The balancer uses least load. At 20 s one service node stops. Investigate the timeline before you change any setting.',
      timeline: 'At 20 s one service node stops. It comes back at 45 s.',
      constraint: 'Keep the same three service nodes and the same database. Change settings only.',
      preset: {
        nodes: [
          { k: 'lb', x: 300, y: 410, cfg: { lbAlgo: 'least_load' } },
          { k: 'service', size: 2, x: 620, y: 230 },
          { k: 'service', size: 2, x: 620, y: 410 },
          { k: 'service', size: 2, x: 620, y: 590 },
          { k: 'db', size: 3, x: 960, y: 410 },
        ],
        edges: [[-1, 0], [0, 1], [0, 2], [0, 3], [1, 4], [2, 4], [3, 4]],
      },
      diagnose: {
        question: 'Why do requests keep failing after the node stops?',
        options: [
          { label: 'The database failed over and lost connections', ok: false, why: 'The database stays healthy the whole time. Its CPU and connections are flat.' },
          { label: 'The balancer keeps sending requests to the stopped node until its heartbeat check gives up, and least load favours it because it looks idle', ok: true, why: 'A stopped node reports no load, so least load keeps choosing it. It only leaves rotation after three missed one-second heartbeats.' },
          { label: 'The services are leaking memory', ok: false, why: 'Memory on the healthy nodes is flat. The failures start at the moment one node stops, not as a slow climb.' },
        ],
      },
      postmortem: {
        mechanism: 'The balancer marks a node down only after three missed heartbeats, one per second. Until then it keeps routing to the stopped node. With least-load balancing, the stopped node reports zero load, so it attracts a larger share of requests, not a smaller one.',
        fixes: ['Shorten the heartbeat interval and the miss count, so a stopped node leaves rotation in about half a second.'],
        traps: ['Switching to round robin only trims the failures. The stopped node still takes its share until the heartbeat check fires.', 'Adding a service node does not shorten the detection window at all.'],
      },
    },
  },
  {
    id: 'int-ghost-products', name: 'Incident: lookups for products that do not exist', durationSec: 60, baseRps: 4000,
    spike: { at: 9999, dur: 1, mult: 1 },
    mix: { cache_read: 1, db_read: 0, write: 0, cpu: 0, webhook: 0 },
    required: ['lb', 'service', 'db', 'cache'], maxFailRate: 0.02, maxP95: 250, datasetMb: 1000, workingSetMb: 100, skew: 1.0, timeoutMs: 1500,
    keySpace: 20000, missingFrom: 2000, prewarm: true,
    incident: {
      tier: 'intermediate', title: 'Lookups for products that do not exist',
      alert: 'Database read load climbed as a crawler started asking for product IDs that no longer exist. Database CPU is the busiest tier, and the cache looks busy but not healthy.',
      brief: 'The cache hit rate looks fine on the dashboard. Investigate which reads reach the database and why.',
      timeline: 'The traffic is steady. The crawler is already in the mix from the first second.',
      constraint: 'Keep the database the same size this week.',
      preset: {
        nodes: [
          { k: 'lb', x: 300, y: 410 },
          { k: 'cache', size: 2, x: 520, y: 410, cfg: { cacheMb: 100, ttlSec: 600 } },
          { k: 'service', size: 2, x: 740, y: 410 },
          { k: 'db', size: 1, x: 960, y: 410, cfg: { cores: 1 } },
        ],
        edges: [[-1, 0], [0, 1], [1, 2], [2, 3]],
      },
      diagnose: {
        question: 'Why do the repeated lookups keep reaching the database?',
        options: [
          { label: 'The cache is too small to hold the product rows', ok: false, why: 'The hot products stay cached. The misses come from IDs that do not exist, and those answers are never stored.' },
          { label: 'Lookups for IDs that do not exist are never cached, so every repeat goes to the database', ok: true, why: 'A cache stores what the database returns. Nothing is returned for a missing ID, so the cache stores nothing and each repeat goes to the database.' },
          { label: 'The database query is slow', ok: false, why: 'Each lookup is cheap. The database is busy because it receives far more lookups than it needs to answer.' },
        ],
      },
      postmortem: {
        mechanism: 'A crawler asks for product IDs that no longer exist. A cache stores only answers that exist, so every repeat lookup misses and reaches the database. The database spends its one core on work that returns nothing.',
        fixes: ['Cache "not found" answers for about a minute, so repeated lookups for missing IDs stop reaching the database.'],
        traps: ['A bigger cache does not help. Missing answers are never stored, so a bigger cache keeps the same misses.', 'Keeping existing entries longer does nothing for missing IDs, which are never cached in the first place.'],
      },
    },
  },
  {
    id: 'adv-rollout-cache-storm', name: 'Incident: the restart at peak', durationSec: 75, baseRps: 1800,
    spike: { at: 9999, dur: 1, mult: 1 },
    mix: { cache_read: 0.8, db_read: 0.2, write: 0, cpu: 0, webhook: 0 },
    required: ['lb', 'service', 'db', 'cache'], maxFailRate: 0.02, maxP95: 250, datasetMb: 1000, workingSetMb: 100, skew: 1.0, timeoutMs: 1500,
    keySpace: 20000, prewarm: true,
    events: [{ type: 'rollout', at: 20, nodes: [2, 3, 4], waves: 1, gapSec: 4, downSec: 6 }],
    incident: {
      tier: 'advanced', title: 'The restart at peak',
      alert: 'A routine cache upgrade started at peak. Database reads jump several times over, and a share of requests fail for as long as the restart lasts.',
      brief: 'The upgrade restarts all three cache nodes in one wave. Investigate the timeline before you change the rollout.',
      timeline: 'At 20 s all three cache nodes restart at the same time. Each is down for six seconds, then returns with an empty cache.',
      constraint: 'Keep the same three cache nodes and the same sizes. The rollout tool itself is not changing this week.',
      preset: {
        nodes: [
          { k: 'lb', x: 260, y: 410 },
          { k: 'cache', size: 2, x: 500, y: 240, cfg: { cacheMb: 100, ttlSec: 600 } },
          { k: 'cache', size: 2, x: 500, y: 410, cfg: { cacheMb: 100, ttlSec: 600 } },
          { k: 'cache', size: 2, x: 500, y: 580, cfg: { cacheMb: 100, ttlSec: 600 } },
          { k: 'service', size: 2, x: 740, y: 410 },
          { k: 'db', size: 2, x: 980, y: 410 },
        ],
        edges: [[-1, 0], [0, 1], [0, 2], [0, 3], [1, 4], [2, 4], [3, 4], [4, 5]],
      },
      diagnose: {
        question: 'What makes the restart hurt so much at peak?',
        options: [
          { label: 'The database is too slow to answer reads', ok: false, why: 'The database is idle between the restart waves. The cost comes from the cache tier going empty.' },
          { label: 'All cache nodes stop together and return empty, while requests keep arriving and the balancer still sends to the stopped nodes', ok: true, why: 'The whole cache tier disappears at once. Requests still arrive, and each refill goes to the database together.' },
          { label: 'The network between the balancer and the cache drops packets', ok: false, why: 'The network is healthy. The failures track the restart times, not packet loss.' },
        ],
      },
      postmortem: {
        mechanism: 'The upgrade stops all three cache nodes in one wave. Each stop is abrupt: in-flight requests are cut off, and the balancer keeps sending to the stopped node until its heartbeat check fires. Each node returns with an empty cache, so the database takes every miss at once.',
        fixes: ['Drain each cache node before its restart, so the balancer stops sending to it first and its in-flight requests finish.', 'Restart the cache nodes in waves, so only one cache is cold at a time.'],
        traps: ['Draining alone still fails the availability target, because the nodes still restart together.', 'Restarting in waves alone still fails, because each stop is abrupt and the balancer keeps routing to the stopped node.'],
      },
    },
  },
  {
    id: 'adv-global-rule-cpu', name: 'Incident: one rule on every node', durationSec: 60, baseRps: 1900,
    spike: { at: 9999, dur: 1, mult: 1 },
    mix: { cpu: 0.6, db_read: 0.4, cache_read: 0, write: 0, webhook: 0 },
    required: ['lb', 'service', 'db'], maxFailRate: 0.02, maxP95: 300, datasetMb: 1000, workingSetMb: 100, skew: 0.9, timeoutMs: 1500,
    rules: [{ id: 'waf', cpuMs: 0.8 }],
    events: [{ type: 'disableRule', at: 0, rule: 'waf' }, { type: 'enableRule', at: 20, rule: 'waf' }],
    incident: {
      tier: 'advanced', title: 'One rule on every node',
      alert: 'At 20 s service CPU saturated on every node at once, and requests began timing out. Traffic did not change.',
      brief: 'A managed rule update reached every service node at once. Investigate what the new rule costs per request.',
      timeline: 'At 20 s a managed rule is enabled on every service node at once.',
      constraint: 'Keep the fleet at three service nodes. Security has asked that the rule stay enabled on every service node.',
      preset: {
        nodes: [
          { k: 'lb', x: 300, y: 410 },
          { k: 'service', size: 2, x: 640, y: 230 },
          { k: 'service', size: 2, x: 640, y: 410 },
          { k: 'service', size: 2, x: 640, y: 590 },
          { k: 'db', size: 3, x: 1000, y: 410 },
        ],
        edges: [[-1, 0], [0, 1], [0, 2], [0, 3], [1, 4], [2, 4], [3, 4]],
      },
      diagnose: {
        question: 'Why did every service node saturate at the same moment?',
        options: [
          { label: 'The database is saturated', ok: false, why: 'Database CPU stays low. The busy tier is the service tier.' },
          { label: 'The new rule costs far more CPU per request than the rule it replaced, and it runs on every service node at once', ok: true, why: 'Each request pays the rule cost on the node that serves it. The cost is much higher than before, so every node saturates together.' },
          { label: 'Traffic doubled at 20 s', ok: false, why: 'Requests per second did not change. The same traffic now costs much more CPU.' },
        ],
      },
      postmortem: {
        mechanism: 'At 20 s a managed rule is enabled on every service node at once. Each request pays the rule CPU cost on its node. A regular expression in the rule backtracks on ordinary input, so the cost is far above the rule it replaced, and every node saturates together.',
        fixes: ['Replace the rule with a linear-time version on every service node. The protection stays on, and the CPU cost falls back to the earlier level.'],
        traps: ['Turning the rule off would recover service fastest, but security has asked for the protection to stay on.', 'The real rollout reached every node in seconds with no staging. Staging is the process fix, and it does not change this run.'],
      },
    },
  },
];

export const PRACTICE_SCENARIOS = [
  {
    id: 'launch', name: 'First product launch', durationSec: 75, baseRps: 3000,
    spike: { at: 20, dur: 20, mult: 3 },
    mix: { cache_read: 0.45, db_read: 0.2, write: 0.2, cpu: 0.05, webhook: 0.1 },
    prewarm: true, // steady state: caches start holding the popular keys
    required: ['lb', 'service', 'db'], maxFailRate: 0.05, maxP95: 150, datasetMb: 6000, workingSetMb: 3000, skew: 1.0,
    challenge: 'Launch day. Most traffic is cacheable reads, but two in five requests need a Service and a Database. Reads that no index covers scan the whole table, so the Database is only fast for queries its indexes match. Add capacity and indexes before the spike.',
  },
  {
    id: 'viral', name: 'Viral spike with webhooks', durationSec: 75, baseRps: 2000,
    spike: { at: 15, dur: 22, mult: 4 },
    mix: { cache_read: 0.25, db_read: 0.1, write: 0.1, cpu: 0.05, webhook: 0.5 },
    prewarm: true, // steady state: caches start holding the popular keys
    required: ['lb', 'service', 'db', 'queue'], maxFailRate: 0.03, maxP95: 250, datasetMb: 8000, workingSetMb: 5000, skew: 0.9,
    challenge: 'Half the traffic is webhooks, and each one costs Service CPU. Payloads vary a lot in size, so a few large ones cost far more than the rest. A queue smooths a burst, but it drains at worker speed, so a sustained flood still backs up.',
  },
  {
    id: 'stampede', name: 'Cache stampede', durationSec: 80, baseRps: 8000,
    spike: { at: 25, dur: 20, mult: 2.5 },
    mix: { cache_read: 0.85, db_read: 0.1, write: 0.05, cpu: 0, webhook: 0 },
    prewarm: true, // steady state: caches start holding the popular keys
    required: ['lb', 'cache', 'db'], maxFailRate: 0.04, maxP95: 120, datasetMb: 14000, workingSetMb: 9000, skew: 0.6,
    challenge: 'Four in five requests are cacheable reads, and popularity is spread across a large working set. Hit rate follows how much of the popular data fits in the cache. Misses fall through to a very large table, so index coverage and cache size decide whether the Database survives.',
  },
  {
    id: 'writes', name: 'Write storm', durationSec: 80, baseRps: 2500,
    spike: { at: 20, dur: 25, mult: 3.5 },
    mix: { cache_read: 0.2, db_read: 0.1, write: 0.6, cpu: 0.05, webhook: 0.05 },
    prewarm: true, // steady state: caches start holding the popular keys
    required: ['lb', 'service', 'db'], maxFailRate: 0.04, maxP95: 200, datasetMb: 12000, workingSetMb: 4000, skew: 0.9,
    challenge: 'Most traffic writes. Each write needs a durable log flush, and each index on the table adds a page write to every insert and to updates of its column. Extra indexes help reads but slow writes, so count them carefully.',
  },
  {
    id: 'blackfriday', name: 'Black Friday', durationSec: 90, baseRps: 6000,
    spike: { at: 30, dur: 25, mult: 3.5 },
    mix: { cache_read: 0.35, db_read: 0.15, write: 0.25, cpu: 0.05, webhook: 0.2 },
    prewarm: true, // steady state: caches start holding the popular keys
    required: ['lb', 'service', 'db', 'cache', 'queue'], maxFailRate: 0.02, maxP95: 250, datasetMb: 10000, workingSetMb: 6000, skew: 0.8,
    challenge: 'Everything at once for 90 seconds, with a spike peaking near 21,000 requests a second. Every tier matters. Expect to size several components, and use the telemetry to find which one saturates first.',
  },
];

// The level list reads easiest first.
const TIERS = ['easy', 'intermediate', 'advanced'];
const byTier = [...INCIDENT_SCENARIOS].sort((a, b) => TIERS.indexOf(a.incident.tier) - TIERS.indexOf(b.incident.tier));
export const SCENARIOS = [...BASIC_SCENARIOS, ...NEXT_SCENARIOS, ...byTier, ...PRACTICE_SCENARIOS];

// The two extra stars. `par`: dollars an hour to stay within. `margin`: failure rate to stay
// under (half the limit where not given). `nudge`: shown after two lost runs, short of the answer.
// tests/serverways-teaching.test.mjs and serverways-stars.mjs show all three can be won at once.
const GOALS = {
  'easy-launch-reads': { par: 2.10, nudge: 'Count how often the database reads the same row. What could answer the repeats?' },
  'int-uneven-workers': { par: 2.45, nudge: 'Compare the two services: their sizes, and how many requests each is sent. Then check whether both together are enough.' },
  'int-prices-lingered': { par: 2.10, nudge: 'What happens to a cached price when the price changes? Then look at what a missed read costs the database.' },
  'adv-search-scans': { par: 2.00, margin: 0.016, nudge: 'Two costs stack up on one disk: how much each read scans, and how often the same read repeats.' },
  'int-dead-backend': { par: 2.45, margin: 0.0095, nudge: 'How long does the balancer take to notice a stopped node? Tap the balancer.' },
  'int-ghost-products': { par: 1.50, nudge: 'What does the cache remember when the answer is "no such product"?' },
  'adv-rollout-cache-storm': { par: 3.30, nudge: 'Two things hurt: requests cut off by the stop, and every cache going cold at once. Tap each cache.' },
  'adv-global-rule-cpu': { par: 2.45, nudge: 'What does each request cost on a service now? Tap the services, and check every one.' },
  launch: { par: 2.80, nudge: 'Indexes are cheap. Big nodes are not. Tap the database.' },
  viral: { par: 3.00, nudge: 'Find which tier pays for webhooks, then grow only that one.' },
  stampede: { par: 4.50, nudge: 'Misses go to a very large table. How much of the working set does one cache hold? Tap it.' },
  writes: { par: 5.40, nudge: 'Every index is one more page to write. Writes spread over more databases.' },
  blackfriday: { par: 6.50, nudge: 'Open Telemetry, find the part that fills first, fix it, and run again.' },
};
for (const s of [...byTier, ...PRACTICE_SCENARIOS]) Object.assign(s, { margin: s.maxFailRate / 2 }, GOALS[s.id]); // first steps carry their own
