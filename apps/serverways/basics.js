// First steps: five short levels, one new part in each. Each starts with something that
// breaks (or is missing), so the player sees the problem before being given the part that
// solves it. `coach` says the one next thing to do and what to light up. No DOM here.
import { ENTRY } from './model.js';

const quiet = { at: 9999, dur: 1, mult: 1 };
const mix = (over) => ({ cache_read: 0, db_read: 0, write: 0, cpu: 0, webhook: 0, ...over });
const Y = 410;

const all = (g, kind) => [...g.nodes.values()].filter((n) => n.kind === kind);
const wired = (g, a, b) => g.edges.some((e) => e.from === a && e.to === b);

/** "Tap the tool, then..." for a part that still has to be put down. */
const place = (s, kind, spot, pick, put) => ({ say: s.tool === `place:${kind}` ? put : pick, tool: `place:${kind}`, ghost: spot });
/** The two taps of one wire. */
function connect(s, a, b, first, second) {
  if (s.tool !== 'connect') return { say: first.tool, tool: 'connect', ring: [a, b] };
  if (s.from === a) return { say: second, ring: [b] };
  return { say: first.from, ring: [a] };
}
const run = (say) => ({ say, tool: 'run' });

export const BASIC_SCENARIOS = [
  {
    id: 'basic-server', name: 'Somewhere to run', basic: true, durationSec: 20, baseRps: 100,
    spike: quiet, mix: mix({ cpu: 1 }),
    required: ['service'], maxFailRate: 0.05, maxP95: 0, datasetMb: 100, workingSetMb: 10,
    par: 0.5, margin: 0.01,
    teaches: 'A request is someone asking your app for something. A server is the computer that does the work.',
    challenge: 'Your app has users and nowhere to run.',
    nudge: 'Put a Service on the board, then wire the users to it.',
    tools: ['service', 'connect'],
    preset: { nodes: [], edges: [] },
    coach(s) {
      const [svc] = all(s.g, 'service');
      if (!svc) return place(s, 'service', { x: 620, y: Y }, 'The blue dot is your users. Their requests need a computer. Tap Service.', 'Now tap an empty spot to put the server there.');
      if (!wired(s.g, ENTRY, svc.id)) return connect(s, ENTRY, svc.id, { tool: 'Requests travel along wires. Tap Connect.', from: 'Tap the users first: the blue dot.' }, 'Now tap the Service.');
      return run('Press Run and watch the requests arrive.');
    },
    broke: () => 'The requests had nowhere to go.',
    why: () => 'Every request travelled the wire, the server worked on it, and the answer went back.',
  },
  {
    id: 'basic-bigger', name: 'A crowd arrives', basic: true, durationSec: 24, baseRps: 120,
    spike: { at: 6, dur: 14, mult: 2.6 }, mix: mix({ cpu: 1 }),
    required: ['service'], maxFailRate: 0.05, maxP95: 0, datasetMb: 100, workingSetMb: 10, timeoutMs: 1500,
    par: 0.25, margin: 0.01,
    teaches: 'A server can only do so much work a second. A bigger one does more, and costs more.',
    challenge: 'This server is fine today. A crowd is coming.',
    nudge: 'Tap the server and make it one size bigger.',
    tools: [],
    preset: { nodes: [{ k: 'service', x: 620, y: Y }], edges: [[-1, 0]] },
    coach(s) {
      const [svc] = all(s.g, 'service');
      if (!s.ran) return run('This server is fine for now. A crowd is coming. Press Run and watch it.');
      if (svc && svc.size === 1) return s.sel === svc.id ? { say: 'M has twice the processors. It costs more too.', size: 2 } : { say: 'It could not keep up. Tap the server to change it.', ring: [svc.id] };
      return run(svc?.size === 3 ? 'L will hold. You also pay for it all day. Press Run.' : 'Run it again and face the same crowd.');
    },
    broke: () => 'Requests arrived faster than one small server could finish them. They queued up until people gave up waiting.',
    why: () => 'Twice the processors, twice the work each second. The queue never built up.',
  },
  {
    id: 'basic-balancer', name: 'Servers die', basic: true, durationSec: 30, baseRps: 100,
    spike: quiet, mix: mix({ cpu: 1 }),
    required: ['service'], maxFailRate: 0.15, maxP95: 0, datasetMb: 100, workingSetMb: 10, timeoutMs: 1500,
    events: [{ type: 'crash', at: 10, node: 1, recoverAt: 999 }],
    par: 0.6, margin: 0.11,
    teaches: 'Any one machine can stop. A load balancer shares requests between several, and stops sending to a dead one.',
    challenge: 'One server does everything. Partway through, it will stop.',
    nudge: 'Two servers, with a balancer in front so requests can reach either.',
    tools: ['lb', 'service', 'connect'],
    preset: { nodes: [{ k: 'service', x: 640, y: Y }], edges: [[-1, 0]] },
    coach(s) {
      if (!s.ran) return run('Watch closely: this server will stop partway through. Press Run.');
      const [lb] = all(s.g, 'lb');
      const services = all(s.g, 'service');
      if (!lb) {
        const first = services[0];
        const put = { say: 'Now tap the wire between the users and the server.', tool: 'place:lb', wire: first && [ENTRY, first.id] };
        return s.tool === 'place:lb' ? put : { say: 'One server means one thing to break. Tap Balancer.', tool: 'place:lb' };
      }
      if (services.length < 2) return place(s, 'service', { x: 640, y: 640 }, 'Now it needs a second server to choose. Tap Service.', 'Tap an empty spot beside the first server.');
      const lonely = services.find((n) => !wired(s.g, lb.id, n.id));
      if (lonely) return connect(s, lb.id, lonely.id, { tool: 'The balancer cannot see that server yet. Tap Connect.', from: 'Tap the balancer first.' }, 'Now tap the new server.');
      if (!wired(s.g, ENTRY, lb.id)) return connect(s, ENTRY, lb.id, { tool: 'Users must reach the balancer. Tap Connect.', from: 'Tap the users first.' }, 'Now tap the balancer.');
      return run('Run it again. One server will still stop.');
    },
    broke: () => 'When the only road led to the server that stopped, every request after that was lost.',
    why: () => 'For about three seconds the balancer had not noticed and kept sending there. After missed check-ins it used only the live server.',
    real: 'GitHub built its own load balancer, GLB, to spread its traffic over many servers.',
  },
  {
    id: 'basic-database', name: 'Remember things', basic: true, durationSec: 20, baseRps: 100,
    spike: quiet, mix: mix({ db_read: 0.5, write: 0.5 }),
    required: ['service'], maxFailRate: 0.05, maxP95: 0, datasetMb: 100, workingSetMb: 10, timeoutMs: 1500,
    par: 0.8, margin: 0.01,
    teaches: 'A server forgets. A database keeps what was saved and hands it back.',
    challenge: 'Now people save things and read them back.',
    nudge: 'Add a Database and wire the server to it.',
    tools: ['db', 'connect'],
    preset: { nodes: [{ k: 'service', size: 2, x: 520, y: Y }], edges: [[-1, 0]] },
    coach(s) {
      if (!s.ran) return run('These people save things and read them back. Press Run and see what is missing.');
      const [svc] = all(s.g, 'service');
      const [db] = all(s.g, 'db');
      if (!db) return place(s, 'db', { x: 860, y: Y }, 'The server has nowhere to keep anything. Tap Database.', 'Tap an empty spot beyond the server.');
      if (svc && !wired(s.g, svc.id, db.id)) return connect(s, svc.id, db.id, { tool: 'The server has to reach it. Tap Connect.', from: 'Tap the server first.' }, 'Now tap the Database.');
      return run('Run it again.');
    },
    broke: () => 'Every request wanted something saved or read, and there was nowhere to keep it.',
    why: () => 'The server passed each save and read on to the database, which keeps the data on disk.',
    real: 'Instagram has written about keeping its data in PostgreSQL databases.',
  },
  {
    id: 'basic-cache', name: 'The same question again', basic: true, durationSec: 24, baseRps: 1500,
    spike: quiet, mix: mix({ cache_read: 1 }),
    required: ['service', 'db'], maxFailRate: 0.02, maxP95: 0, datasetMb: 4000, workingSetMb: 500, timeoutMs: 1500, prewarm: true,
    par: 1.1, margin: 0.01,
    teaches: 'When many people ask for the same thing, a cache keeps a ready answer and spares the database.',
    challenge: 'Thousands of people ask for the same few things.',
    nudge: 'Put a Cache in front, on the wire from the users.',
    tools: ['cache', 'connect'],
    preset: { nodes: [{ k: 'service', size: 2, x: 620, y: Y }, { k: 'db', x: 940, y: Y }], edges: [[-1, 0], [0, 1]] },
    coach(s) {
      if (!s.ran) return run('Thousands of people want the same few things. Press Run.');
      const [cache] = all(s.g, 'cache');
      const [svc] = all(s.g, 'service');
      if (!cache) {
        const bigger = all(s.g, 'db').some((n) => n.size > 1);
        const say = bigger ? 'A bigger database still looks up the same rows again and again. Tap Cache.' : 'The database keeps looking up the same things. Tap Cache.';
        return s.tool === 'place:cache' ? { say: 'Now tap the wire that leaves the users.', tool: 'place:cache', wire: svc && [ENTRY, svc.id] } : { say, tool: 'place:cache' };
      }
      if (!wired(s.g, ENTRY, cache.id)) return connect(s, ENTRY, cache.id, { tool: 'Users have to ask the cache first. Tap Connect.', from: 'Tap the users first.' }, 'Now tap the Cache.');
      if (svc && !wired(s.g, cache.id, svc.id)) return connect(s, cache.id, svc.id, { tool: 'The cache needs somewhere to ask when it has no answer. Tap Connect.', from: 'Tap the Cache first.' }, 'Now tap the server.');
      return run('Run it again and watch how few requests get through.');
    },
    broke: () => 'The database did the same work over and over, fell behind, and people gave up waiting.',
    why: (s) => {
      const c = s.stats.cache, n = c.hit + c.miss;
      return n ? `The cache answered ${Math.min(c.miss ? 99 : 100, Math.round((c.hit / n) * 100))} of every 100 requests itself, so the database was left almost idle.` : 'The same work was done once instead of thousands of times.';
    },
    real: 'Wikipedia keeps ready copies of popular pages in caches, so most views never reach its databases.',
  },
];
