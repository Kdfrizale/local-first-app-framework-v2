# What the simulator models, and what it only approximates

`sim.js` has no DOM, so tests run it under Node. Time moves in 1 ms ticks at every
playback speed; a slow device plays slower, never coarser. Randomness comes from
separately seeded streams, so a seed reproduces a run. A screen run picks a new
seed each time.

## Modelled, and checked against something worked out by hand

| Mechanic | Checked against (`tests/serverways.test.mjs`) |
| --- | --- |
| Arrivals: a gamma renewal process (Poisson by default) | rate, variance over mean |
| Key popularity: exact discrete Zipf | hottest key's share, Kolmogorov-Smirnov distance |
| CPU: processor sharing, one request at most one core | M/G/1-PS and M/M/4 |
| Requests in the system | Little's law |
| Cache: LRU with TTL, keys, invalidation, "not found" entries | Che's approximation; stale and negative cases |
| Database: indexes against scans, buffer pool, group commit, row locks, deadlocks | with and without each |
| Connections, backlog, memory, disk and link bandwidth | never exceeded, tick by tick |
| Retries, stopped nodes, heartbeats, rules and a kill switch | counts against the arithmetic |
| Accounting | every request ends once and leaves nothing held |

`tests/serverways-incidents.test.mjs` runs each incident as shipped, with its fix and
with each trap, on three seeds. `node tests/serverways.solvability.mjs` shows each
practice challenge can be won.

## Approximations to keep in mind

* **Latency reads about 1.5 ms low.** A request's first hop starts in the tick that
  creates it, and a CPU job counts its first tick in full. A hop inside the
  datacenter (0.25 ms) takes up to one whole tick.
* **Several cores read a few percent high**, because capacity left over inside a
  tick is not handed to another job.
* **Costs are assumed, not measured.** The table `MODEL` in `sim.js` (CPU per
  request, fsync time, scan cost per MB and the rest) is plausible, not calibrated
  against real hardware or a real system.
* **Stale reads are under-counted** in one case: a write that commits between a
  database read and the cache fill leaves an entry treated as current.
* Client to data centre is a fixed 25 ms each way.
* The disk is one first-in, first-out queue. There is no query planner: each index
  covers a third of read shapes. Reads take no locks and there are no isolation levels.
* A planned restart without draining cuts off work in progress.
* The first balancer's health-check settings apply to the whole graph. Heartbeats
  cost nothing and do not fail under load.
* Not modelled: replication, sharding, autoscaling, network partitions, packet loss,
  slow-but-alive nodes.

## Stars and prices

A node costs $0.04 an hour a core, $0.006 a GB of memory, $0.03 a thousand disk
IOPS and $0.02 a Gbit/s of link. The prices are assumed; only the differences matter.

A level gives a star for holding (its failure and latency limits), one for margin
(failures at or under a tighter rate) and one for budget (an hourly cost). All three
can be won at once: `tests/serverways-teaching.test.mjs` shows it for the incidents
and `node tests/serverways-stars.mjs` for the challenges. A screen run picks a new
seed, so a design close to a limit can pass one run and miss the next.

It has not been tested that playing this teaches anything.
