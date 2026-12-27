// The stars: every level asks for something that can be had, and size changes keep the player's choices.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BASIC_SCENARIOS } from '../apps/serverways/basics.js';
import { costPerHour, graphFromPreset, makeNode, resized } from '../apps/serverways/model.js';
import { createProgress } from '../apps/serverways/progress.js';
import { INCIDENT_SCENARIOS, SCENARIOS } from '../apps/serverways/scenarios.js';
import { graph, incidentCases, run } from './serverways-kit.mjs';

const stars = (sc, g, seed) => {
  const r = run(g, sc, { seed }).result();
  return !r.win ? 0 : 1 + (r.failRate <= sc.margin) + (costPerHour(g) <= sc.par + 1e-9);
};

test('every level has a budget, a margin inside its limit and a nudge', () => {
  for (const sc of SCENARIOS) {
    assert.ok(sc.par > 0, sc.id);
    assert.ok(sc.margin > 0 && sc.margin < sc.maxFailRate, sc.id);
    assert.ok(sc.nudge.length > 10, sc.id);
  }
});

for (const sc of INCIDENT_SCENARIOS) {
  test(`${sc.id}: one design can take all three stars, and the shipped one takes none`, () => {
    const { win, lose } = incidentCases(sc.id);
    for (const seed of [1, 2, 3]) {
      assert.equal(stars(sc, Object.values(win)[0](), seed), 3, `seed ${seed}`);
      assert.equal(stars(sc, lose['as shipped'](), seed), 0, `seed ${seed}`);
    }
  });
}

test('a resize changes the hardware and keeps the choices', () => {
  const db = makeNode(1, 'db', 0, 0, 1);
  db.cfg.indexCount = 3;
  const cfg = resized(db, 3);
  assert.equal(cfg.indexCount, 3);
  assert.equal(cfg.cores, 12);
  const price = (c) => costPerHour({ nodes: new Map([[1, { cfg: c }]]) });
  assert.ok(price(cfg) > price(db.cfg));
});

test('a single star is kept, and a better run adds to it', async () => {
  const progress = createProgress(null);
  await progress.record('launch', { win: true }, 1);
  assert.equal(progress.stars('launch'), 1);
  await progress.record('launch', { win: true }, 3);
  await progress.record('launch', { win: false }, 0);
  assert.equal(progress.stars('launch'), 3);
});

/* ---------- first steps ---------- */
const S = (size = 1) => ({ k: 'service', size });
const C = -1; // the users
/** For each first step: a design that wins with all three stars, and ones that fall short. */
const STEPS = {
  'basic-server': { win: [[S()], [[C, 0]]], lose: [] },
  'basic-bigger': { win: [[S(2)], [[C, 0]]], lose: [[[S()], [[C, 0]]]] },
  'basic-balancer': { win: [[S(), { k: 'lb' }, S()], [[C, 1], [1, 0], [1, 2]]], lose: [[[S()], [[C, 0]]], [[S(), { k: 'lb' }], [[C, 1], [1, 0]]]] },
  'basic-database': { win: [[S(2), { k: 'db' }], [[C, 0], [0, 1]]], lose: [[[S(2)], [[C, 0]]]] },
  'basic-cache': { win: [[S(2), { k: 'db' }, { k: 'cache' }], [[C, 2], [2, 0], [0, 1]]], lose: [[[S(2), { k: 'db' }], [[C, 0], [0, 1]]]] },
};

for (const sc of BASIC_SCENARIOS) {
  test(`${sc.id}: the fix earns three stars and what comes before it does not hold`, () => {
    for (const seed of [1, 2, 3]) {
      assert.equal(stars(sc, graph(...structuredClone(STEPS[sc.id].win)), seed), 3, `seed ${seed}`);
      for (const spec of STEPS[sc.id].lose) assert.equal(stars(sc, graph(...structuredClone(spec)), seed), 0, `seed ${seed}`);
    }
  });
}

test('buying a bigger database solves the cache step, but over budget', () => {
  const sc = BASIC_SCENARIOS.find((s) => s.id === 'basic-cache');
  assert.equal(stars(sc, graph([S(2), { k: 'db', size: 2 }], [[C, 0], [0, 1]]), 1), 2);
});

test('the coach says one thing from the start to the run, and never repeats a finished step', () => {
  for (const sc of BASIC_SCENARIOS) {
    const solved = graph(...structuredClone(STEPS[sc.id].win));
    const state = { g: solved, tool: 'select', from: null, sel: null, ran: true };
    assert.equal(sc.coach(state).tool, 'run', `${sc.id}: a finished design only needs running`);
    const start = sc.coach({ ...state, g: graphFromPreset(sc.preset), ran: false });
    assert.ok(start.say.length > 10 && start.tool, sc.id);
  }
});

test('the level list starts with the first steps and runs easy to advanced', () => {
  assert.deepEqual(SCENARIOS.slice(0, 5).map((s) => s.id), BASIC_SCENARIOS.map((s) => s.id));
  const tiers = SCENARIOS.filter((s) => s.incident).map((s) => ['easy', 'intermediate', 'advanced'].indexOf(s.incident.tier));
  assert.deepEqual(tiers, [...tiers].sort((a, b) => a - b));
});
