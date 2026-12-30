// The new steps in Serverways 2: connections between servers, piling up under pressure,
// and copies of a database. Same shape as First steps, and no imports, so tests read it as is.
const Y = 410;
const quiet = { at: 9999, dur: 1, mult: 1 };
const mix = (over) => ({ cache_read: 0, db_read: 0, write: 0, cpu: 0, webhook: 0, ...over });
const all = (g, kind) => [...g.nodes.values()].filter((n) => n.kind === kind);
const run = (say) => ({ say, tool: 'run' });

export const NEXT_SCENARIOS = [
  {
    id: 'next-pool', name: 'Idle, and still slow', basic: true, next: true, durationSec: 30, baseRps: 600,
    spike: quiet, mix: mix({ db_read: 1 }),
    required: ['service', 'db'], maxFailRate: 0.05, maxP95: 200, datasetMb: 1000, workingSetMb: 200,
    timeoutMs: 1000, par: 1.25, margin: 0.01,
    net: { dns: false, clients: [{ rttMs: 20 }], dc: { rttMs: 20 } },
    teaches: 'A server talks to its database over a few connections it keeps open. Each one carries one question at a time, so a long distance means each is busy longer.',
    challenge: 'The database moved to another region, 20 ms there and back. Nothing is busy, yet requests fail.',
    nudge: 'Count it: questions each second, times the seconds each holds a connection, is how many connections are busy at once.',
    real: 'HikariCP, a common Java connection pool, keeps 10 connections unless told otherwise.',
    tools: [],
    preset: { nodes: [{ k: 'service', size: 2, x: 560, y: Y }, { k: 'db', size: 2, x: 900, y: Y }], edges: [[-1, 0], [0, 1]] },
    levers: {
      service: [{ title: 'Connections kept open to the database', options: [
        { label: '10 (usual default)', set: { poolSize: null } },
        { label: '12', set: { poolSize: 12 } },
        { label: '16', set: { poolSize: 16 } },
        { label: '50', set: { poolSize: 50 } },
      ] }],
      db: [],
    },
    coach(s) {
      const [svc] = all(s.g, 'service');
      if (!s.ran) return run('The database now sits far from the server. Press Run and watch both.');
      if (svc && !(svc.cfg.poolSize >= 16)) return s.sel === svc.id ? { say: '600 questions a second, each about 0.02 s: how many connections are busy at once? Pick a little more.' } : { say: 'Both machines had room to spare. Tap the server.', ring: [svc.id] };
      return run('Run it again.');
    },
    broke: (s) => `The server and the database were mostly idle. Requests stood in line for one of the ${s.g.nodes.get(1)?.cfg.poolSize ?? 10} connections, and gave up.`,
    why: () => 'By hand: 600 questions a second, each holding a connection about 0.0215 s, keeps about 13 connections busy. 12 is still too few.',
  },
  {
    id: 'next-pileup', name: 'The hiccup that never ends', basic: true, next: true, durationSec: 40, baseRps: 500,
    spike: quiet, mix: mix({ cpu: 1 }), cpuJob: { dist: 'det', meanMs: 10 },
    required: ['service'], maxFailRate: 0.2, maxP95: 0, datasetMb: 100, workingSetMb: 10,
    timeoutMs: 200, retries: 3, par: 0.36, margin: 0.12, fixedSize: true,
    events: [{ type: 'slow', node: 1, factor: 0.25, at: 8, until: 13 }],
    teaches: 'When a line is longer than people will wait, a server works hard on answers nobody is waiting for. Letting some go early saves the rest.',
    challenge: 'This server has room to spare. At 8 seconds it runs slow for just 5 seconds. People give up after 0.2 s, then ask again.',
    nudge: 'The line is the problem. Look at what the server does with someone who has already waited too long.',
    real: 'Google’s SRE book and Amazon’s Builders’ Library both describe this: retries and long lines keep a system down after the first fault is gone.',
    tools: [],
    preset: { nodes: [{ k: 'service', x: 620, y: Y, cfg: { cores: 8, maxConn: 8, backlog: 2000 } }], edges: [[-1, 0]] },
    levers: {
      service: [{ title: 'When requests pile up', options: [
        { label: 'Everyone waits in line', set: { shed: null, backlog: 2000 } },
        { label: 'Room for far more in line', set: { shed: null, backlog: 6000 } },
        { label: 'Turn away anyone who has waited 0.1 s', set: { shed: { waitMs: 100 }, backlog: 2000 } },
        { label: 'Serve the newest first', set: { shed: { lifo: true }, backlog: 2000 } },
      ] }],
    },
    coach(s) {
      const [svc] = all(s.g, 'service');
      if (!s.ran) return run('It will slow down for 5 seconds, then recover. Or will it? Press Run.');
      if (svc && !svc.cfg.shed) return s.sel === svc.id ? { say: 'Choose what the server does when requests pile up.' } : { say: 'The slow patch ended and it stayed broken. Tap the server.', ring: [svc.id] };
      return run('Run it again, with the same slow patch.');
    },
    broke: () => 'The slow patch ended, but the line was still long. Everyone served had already given up and asked again, which made the line longer.',
    why: () => 'The server spent its time on people who were still waiting, so it recovered when the slow patch ended.',
  },
  {
    id: 'next-copies', name: 'Too many questions for one database', basic: true, next: true, durationSec: 30, baseRps: 2400,
    spike: { at: 8, dur: 22, mult: 1.6 }, mix: mix({ db_read: 0.95, write: 0.05 }),
    required: ['service', 'db'], maxFailRate: 0.05, maxP95: 300, datasetMb: 4000, workingSetMb: 1000, skew: 1.0,
    timeoutMs: 1000, par: 2.85, margin: 0.01,
    teaches: 'A copy of the database can answer questions while the first one takes the changes. A copy runs a little behind, so it can give an old answer.',
    challenge: 'This database is already the biggest there is, and busier times are coming.',
    nudge: 'Put a second database on the board, then tell it to be a copy of the first.',
    real: 'GitHub runs MySQL with copies for reads. In October 2018 a 43-second network break made distant copies take over before they had every change. Setting that right took about a day.',
    tools: ['db'], copies: true,
    preset: { nodes: [{ k: 'service', size: 3, x: 480, y: Y }, { k: 'db', size: 3, x: 860, y: 300 }], edges: [[-1, 0], [0, 1]] },
    levers: {},
    coach(s) {
      const [first, second] = all(s.g, 'db');
      if (!s.ran) return run('One database answers everything. Press Run.');
      if (!second) {
        const put = s.tool === 'place:db';
        return { say: put ? 'Tap an empty spot below the database.' : 'It ran out of processor, and it cannot grow. Tap Database to add another.', tool: 'place:db', ghost: { x: 860, y: 580 } };
      }
      if (second.cfg.replicaOf == null) return s.sel === second.id ? { say: 'Make this one a copy of the first.' } : { say: 'On its own it gets no work. Tap the new database.', ring: [second.id] };
      return run('No wire to draw: the server now sends some questions to the copy. Press Run.');
    },
    broke: (s) => (s.data ? 'The copy helped, but it was too small for its share, and requests still waited too long on it.' : 'Every question went to one database. Its processor filled up and the line behind it grew past what people would wait.'),
    why: (s) => `The copy took a good share of the questions. Changes still go to the first, which passes each one on. ${s.stats.data?.staleReads ?? 0} answers came back old, because the copy had not caught up yet.`,
  },
];
