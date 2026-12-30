// After a lost run: which part to look at first. It is a pointer drawn from the run's own
// counters, not a diagnosis, and it says what was seen.

const PINNED = 0.95; // a resource this busy has nothing left
const NOTICEABLE = 0.05; // pinned for this share of the run (about 3 s of a minute)

const RESOURCES = [
  { metric: 'cpu', word: 'CPU' },
  { metric: 'diskU', word: 'disk' },
  { metric: 'nicU', word: 'network link' },
];

const share = (xs, test) => (xs.length ? xs.filter(test).length / xs.length : 0);
const avg = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const pct = (v) => `${Math.round(v * 100)}%`;
const top = (obj) => Object.entries(obj).sort((a, b) => b[1] - a[1])[0];

/**
 * Returns { id, metric, saw, look } or null. `saw` is what happened to that node and
 * `look` is what to inspect there.
 */
export function blame(sim, tele, graph) {
  const nodes = [...graph.nodes.values()];
  if (!nodes.length) return null;
  const reason = top(sim.stats.reasons)?.[0];

  if (reason === 'stale_read') {
    const cache = nodes.find((n) => n.kind === 'cache');
    if (cache) return { id: cache.id, metric: 'cpu', saw: 'It served answers older than the source', look: 'how long entries live, and what removes them when data changes' };
  }
  if (reason === 'node_down' || reason === 'no_healthy_target') {
    for (const e of sim.sc.events || []) {
      if (e.type === 'crash' && graph.nodes.has(e.node)) return { id: e.node, metric: 'cpu', saw: 'It stopped, and requests were still sent to it', look: 'how quickly the load balancer notices a stopped node' };
      const restarted = e.type === 'rollout' && (e.nodes || []).find((id) => graph.nodes.has(id));
      if (restarted) return { id: restarted, metric: 'conns', saw: 'It restarted under load, and requests had nowhere to go', look: 'how and when this tier restarts' };
    }
  }

  // Something with no spare capacity. The one that stayed pinned longest is what the rest waited on.
  let busiest = null;
  for (const n of nodes) {
    const N = tele.nodes[n.id];
    if (!N) continue;
    for (const r of RESOURCES) {
      const s = share(N[r.metric], (v) => v >= PINNED);
      if (s >= NOTICEABLE && (!busiest || s > busiest.s)) busiest = { id: n.id, s, ...r };
    }
  }
  if (busiest) {
    return { id: busiest.id, metric: busiest.metric, saw: `Its ${busiest.word} was full for ${pct(busiest.s)} of the run`, look: `its ${busiest.word} chart, and what each request costs there` };
  }

  // Nothing ran out of CPU, disk or network: a limit was hit instead.
  const at = top(tele.failAt);
  if (at && graph.nodes.has(Number(at[0]))) {
    const id = Number(at[0]);
    const metric = { queue_full: 'queue', oom: 'mem', connection_limit: 'conns' }[reason] || 'conns';
    const saw = { queue_full: 'Its queue filled up', oom: 'It ran out of memory', connection_limit: 'It ran out of connections' }[reason] || 'Most failed requests got this far';
    return { id, metric, saw, look: { queue: 'how fast the queue drains', mem: 'its memory chart', conns: 'its connections, and what it waits on' }[metric] };
  }

  // Too slow without failing: point at the node with the least room.
  let slow = null;
  for (const n of nodes) {
    const N = tele.nodes[n.id];
    if (!N) continue;
    for (const r of RESOURCES) {
      const a = avg(N[r.metric]);
      if (!slow || a > slow.a) slow = { id: n.id, a, ...r };
    }
  }
  return slow && { id: slow.id, metric: slow.metric, saw: `It had the least room: its ${slow.word} was ${pct(slow.a)} busy on average`, look: 'a slow trace, to see where the time goes' };
}
