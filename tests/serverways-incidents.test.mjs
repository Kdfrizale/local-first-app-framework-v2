// Every incident must behave as its postmortem says: the shipped design fails,
// the documented fix passes and each half-fix or trap still fails. A player's run
// uses a random seed, so each case is checked on several.
import test from 'node:test';
import assert from 'node:assert/strict';
import { INCIDENT_SCENARIOS } from '../apps/serverways/scenarios.js';
import { incidentCases, run } from './serverways-kit.mjs';

const SEEDS = (process.env.SERVERWAYS_SEEDS ?? '7,8,9').split(',').map(Number);

test('each incident has one correct diagnosis', () => {
  assert.equal(INCIDENT_SCENARIOS.length, 8);
  for (const sc of INCIDENT_SCENARIOS) {
    assert.equal(sc.incident.diagnose.options.filter((o) => o.ok).length, 1, sc.id);
    assert.ok(sc.incident.postmortem.fixes.length && sc.incident.postmortem.traps.length, sc.id);
  }
});

for (const sc of INCIDENT_SCENARIOS) {
  const { win, lose } = incidentCases(sc.id);
  for (const [expected, cases] of [[true, win], [false, lose]]) {
    for (const [name, make] of Object.entries(cases)) {
      test(`${sc.id}: ${name} ${expected ? 'resolves it' : 'does not'}`, () => {
        for (const seed of SEEDS) {
          const r = run(make(), sc, { seed }).result();
          assert.equal(r.win, expected, `seed ${seed}: ${(r.failRate * 100).toFixed(2)}% failed, p95 ${Math.round(r.p95)} ms`);
        }
      });
    }
  }
}
