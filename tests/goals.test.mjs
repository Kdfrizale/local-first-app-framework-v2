// The goals app's arithmetic: days, pace, periods, streaks and chart ranges.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as m from '../apps/goals/model.js';

test('days add up across months, leap years and clock changes', () => {
  assert.equal(m.addDays('2028-02-28', 1), '2028-02-29');
  assert.equal(m.addDays('2026-03-07', 2), '2026-03-09');
  assert.equal(m.toNum('2027-01-01') - m.toNum('2026-01-01'), 365);
  assert.equal(m.isDay('2026-02-30'), false);
});

test('a lag measure that should go down counts down as progress', () => {
  const weight = { kind: 'lag', from: 200, to: 180 };
  const plan = { start: '2026-01-01', deadline: '2026-01-21' };
  const at = (value, today = '2026-01-11') => m.lagStatus(weight, [{ day: today, value }], { ...plan, today });
  assert.equal(at(190).progress, 0.5);
  assert.equal(at(190).expected, 190);
  assert.equal(at(190).state, 'onpace');
  assert.equal(at(186).state, 'ahead');
  assert.equal(at(186).gap, 4);
  assert.equal(at(195).state, 'behind');
  assert.equal(at(179).state, 'reached');
  assert.equal(at(185, '2026-02-01').state, 'late');
  assert.equal(at(203).progress, 0); // worse than the start never draws a negative bar
});

test('pace needs a deadline, and nothing logged is not "behind"', () => {
  const books = { kind: 'lag', from: 0, to: 24 };
  assert.equal(m.lagStatus(books, [], { start: '2026-01-01', deadline: '2026-12-31', today: '2026-06-01' }).state, 'empty');
  const open = m.lagStatus(books, [{ day: '2026-05-01', value: 6 }], { start: '2026-01-01', deadline: '', today: '2026-06-01' });
  assert.equal(open.state, 'open');
  assert.equal(open.progress, 0.25);
  assert.equal(open.expected, null);
});

test('weeks start on Sunday and months roll over the year', () => {
  assert.equal(m.periodStart('2026-12-23', 'week'), '2026-12-20'); // a Wednesday
  assert.equal(m.periodStart('2026-12-20', 'week'), '2026-12-20');
  assert.equal(m.periodStart('2026-12-19', 'week'), '2026-12-13');
  assert.equal(m.nextPeriod('2026-12-01', 'month'), '2027-01-01');
});

test('a weekly "at least" adds the days up; the running week counts once met', () => {
  const gym = { kind: 'lead', dir: 'atLeast', period: 'week', target: 3, since: '2026-12-01' };
  const points = ['2026-12-01', '2026-12-03', '2026-12-05', '2026-12-07', '2026-12-09', '2026-12-11', '2026-12-21']
    .map((day) => ({ day, value: 1 }));
  const status = m.leadStatus(gym, points, '2026-12-23');
  assert.equal(status.current.total, 1);
  assert.equal(status.current.met, false);
  assert.equal(status.streak, 0); // the week of the 13th was empty
  assert.equal(status.of, 3); // three finished weeks
  assert.equal(status.met, 2);
  const more = [...points, { day: '2026-12-22', value: 2 }];
  assert.equal(m.leadStatus(gym, more, '2026-12-23').streak, 1);
});

test('"at most" does not call a silent day a success, and over ends the streak at once', () => {
  const sweets = { kind: 'lead', dir: 'atMost', period: 'day', target: 1, since: '2026-12-18' };
  const points = [{ day: '2026-12-19', value: 1 }, { day: '2026-12-20', value: 0 }, { day: '2026-12-22', value: 1 }];
  const status = m.leadStatus(sweets, points, '2026-12-23');
  assert.equal(status.current.met, false);
  assert.equal(status.streak, 1); // the 21st had nothing logged
  assert.deepEqual([status.met, status.of], [3, 3]);
  const over = m.leadStatus(sweets, [...points, { day: '2026-12-23', value: 2 }], '2026-12-23');
  assert.equal(over.streak, 0);
  assert.equal(over.current.over, true);
});

test('long ranges of daily measures become weekly averages against the same target', () => {
  const steps = { kind: 'lead', dir: 'atLeast', period: 'day', target: 8000, since: '2026-06-01' };
  const points = [{ day: '2026-06-01', value: 10_000 }, { day: '2026-06-02', value: 6000 }];
  const short = m.leadBars(steps, points, '2026-06-01', '2026-06-30', '2026-06-30');
  assert.equal(short.bucket, 'day');
  assert.equal(short.bars.length, 30);
  const long = m.leadBars(steps, points, '2026-06-01', '2026-12-23', '2026-12-23');
  assert.equal(long.bucket, 'week');
  assert.equal(long.bars[0].averaged, true);
  assert.equal(long.bars[0].count, 6); // June 1 2026 is a Monday
  assert.equal(long.bars[0].value, m.tidy(16_000 / 6));
});

test('chart ranges: "all" reaches the deadline, short ones end today', () => {
  const plan = { start: '2026-10-01', deadline: '2027-03-31', first: '2026-10-02', today: '2026-12-23' };
  assert.deepEqual(m.rangeDays('all', plan), { from: '2026-10-01', to: '2027-03-31' });
  assert.deepEqual(m.rangeDays('1m', plan), { from: '2026-11-24', to: '2026-12-23' });
  assert.deepEqual(m.rangeDays('1y', plan), { from: '2026-10-01', to: '2026-12-23' });
  assert.deepEqual(m.rangeDays('custom', { ...plan, custom: { from: '2026-11-01', to: '2026-11-15' } }), { from: '2026-11-01', to: '2026-11-15' });
  // Brand new goal: still a week wide.
  assert.deepEqual(m.rangeDays('3m', { start: '2026-12-23', today: '2026-12-23' }), { from: '2026-12-17', to: '2026-12-23' });
});

test('currency signs go in front, other units behind', () => {
  assert.equal(m.withUnit(80, '$'), '$80');
  assert.equal(m.withUnit(-5, '€'), '−€5');
  assert.equal(m.withUnit(7.5, 'h'), '7.5 h');
  assert.equal(m.withUnit(3, ''), '3');
});

test('axis ticks are round and cover the data', () => {
  assert.deepEqual(m.ticks(0, 9), [0, 2.5, 5, 7.5, 10]);
  const t = m.ticks(183.4, 201);
  assert.ok(t[0] <= 183.4 && t.at(-1) >= 201);
  assert.ok(m.ticks(5, 5).length >= 2);
});
