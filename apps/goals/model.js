// The arithmetic of goals: days, periods, pace and streaks. No DOM and no
// storage, so it can be tested on its own (tests/goals.test.mjs).
//
// A day is a local calendar date written 'YYYY-MM-DD'. Sums are done on day
// numbers (days since 1970), which daylight saving cannot disturb.

const DAY_MS = 86_400_000;

export const toNum = (day) => {
  const [y, m, d] = day.split('-').map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / DAY_MS);
};
export const fromNum = (n) => new Date(n * DAY_MS).toISOString().slice(0, 10);
export const addDays = (day, count) => fromNum(toNum(day) + count);

/** Today (or any instant) as a local calendar day. */
export const localDay = (date = new Date()) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

export const isDay = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && fromNum(toNum(s)) === s;

// ---------------------------------------------------------------- numbers ----

/** Sums of decimals like 0.1 + 0.2 should read 0.3. */
export const tidy = (n) => Math.round(n * 1e6) / 1e6;
export const fmt = (n) => tidy(n).toLocaleString(undefined, { maximumFractionDigits: 2 });
export const isMoney = (unit) => /^\p{Sc}$/u.test(unit ?? '');
/** "185 lb", but "$9,564": a currency sign goes in front. */
export const withUnit = (n, unit) => {
  if (isMoney(unit)) return `${tidy(n) < 0 ? '−' : ''}${unit}${fmt(Math.abs(n))}`;
  return unit ? `${fmt(n)} ${unit}` : fmt(n);
};

// ---------------------------------------------------------------- entries ----

export const entryId = (measureId, day) => `${measureId}.${day}`;

/** What one entry is worth: a tally's count, or the number typed. */
export const amount = (measure, entry) =>
  // Two devices taking one away at once could dip below nothing.
  measure.kind === 'lead' && measure.how === 'count' ? Math.max(0, entry.count ?? 0) : entry.value;

/** [{ day, value, entry }] for one measure, oldest first. */
export function series(measure, entries) {
  return entries
    .filter((e) => isDay(e.date) && Number.isFinite(amount(measure, e)))
    .map((e) => ({ day: e.date, value: tidy(amount(measure, e)), entry: e }))
    .sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0));
}

// -------------------------------------------------------------------- lag ----

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

/**
 * Where a lag measure stands on `today`. `start`/`deadline` bound the straight
 * line from `from` to `to` that says where you should be by now.
 */
export function lagStatus(measure, points, { start, deadline, today }) {
  const { from, to } = measure;
  const past = points.filter((p) => p.day <= today);
  const last = past.at(-1) ?? null;
  const current = last ? last.value : from;
  const range = to - from;
  const way = range < 0 ? -1 : 1; // +1: up is good
  const progress = range === 0 ? (current === to ? 1 : 0) : (current - from) / range;
  const reached = range === 0 ? current === to : (current - to) * way >= 0;
  const expected = paceAt(measure, { start, deadline }, today);
  const gap = expected === null ? null : tidy((current - expected) * way); // positive: ahead

  let state = 'open'; // no deadline: nothing to be ahead of
  if (reached) state = 'reached';
  else if (!last) state = 'empty';
  else if (deadline && today > deadline) state = 'late';
  else if (gap !== null) {
    const slack = Math.abs(range) * 0.02;
    state = Math.abs(gap) <= slack ? 'onpace' : gap > 0 ? 'ahead' : 'behind';
  }
  return { current, last, progress: clamp(progress, 0, 1), rawProgress: progress, expected, gap, state };
}

/** The value the straight line asks for on `day`, or null without a deadline. */
export function paceAt({ from, to }, { start, deadline }, day) {
  if (!isDay(deadline) || !isDay(start) || deadline <= start) return null;
  const part = clamp((toNum(day) - toNum(start)) / (toNum(deadline) - toNum(start)), 0, 1);
  return tidy(from + (to - from) * part);
}

// ------------------------------------------------------------------- lead ----

/** First day of the period holding `day`. Weeks start on Sunday. */
export function periodStart(day, period) {
  if (period === 'week') {
    const n = toNum(day);
    return fromNum(n - ((n + 4) % 7)); // day 0 was a Thursday
  }
  if (period === 'month') return `${day.slice(0, 7)}-01`;
  return day;
}

export function nextPeriod(start, period) {
  if (period === 'week') return addDays(start, 7);
  if (period === 'month') {
    const [y, m] = start.split('-').map(Number);
    return m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`;
  }
  return addDays(start, 1);
}

/**
 * Every period from `from` to `to` (both days), with what was logged in it.
 * `logged` is false when nothing at all was entered, which matters for "at most"
 * measures: silence is not the same as staying under.
 */
export function periods(measure, points, from, to) {
  const totals = new Map();
  for (const { day, value } of points) {
    const key = periodStart(day, measure.period);
    totals.set(key, tidy((totals.get(key) ?? 0) + value));
  }
  const out = [];
  for (let start = periodStart(from, measure.period); start <= to; start = nextPeriod(start, measure.period)) {
    const logged = totals.has(start);
    const total = totals.get(start) ?? 0;
    const met = measure.dir === 'atMost' ? logged && total <= measure.target : total >= measure.target;
    const over = measure.dir === 'atMost' && total > measure.target;
    out.push({ start, end: addDays(nextPeriod(start, measure.period), -1), total, logged, met, over });
  }
  return out;
}

/** The day a lead measure's record begins: when it was made, or an earlier entry. */
export const since = (measure, points, today) => {
  const made = isDay(measure.since) ? measure.since : today;
  const first = points[0]?.day ?? made;
  return [made, first, today].sort()[0];
};

/**
 * This period, the run of met periods, and how many of the last `window` finished
 * periods were met. The period still running counts only once it is met.
 */
export function leadStatus(measure, points, today, window = 8) {
  const all = periods(measure, points, since(measure, points, today), today);
  const current = all.at(-1);
  const done = all.slice(0, -1);

  let streak = 0;
  if (current.met) streak = 1;
  // An "at most" period that is already over breaks the run now, not tomorrow.
  if (!current.over) for (let i = done.length - 1; i >= 0 && done[i].met; i--) streak++;

  // For "at most", a period with nothing entered says nothing either way.
  const counted = (current.met || current.over ? all : done)
    .filter((p) => measure.dir !== 'atMost' || p.logged)
    .slice(-window);
  return { current, streak, met: counted.filter((p) => p.met).length, of: counted.length };
}

/**
 * What one bar covers. `room` is how many bars fit on the screen: when there are
 * more days than that, daily measures are averaged by week.
 */
export function bucketFor(period, days, room = 100) {
  if (period === 'day') return days > 400 ? 'month' : days > room ? 'week' : 'day';
  if (period === 'week') return days > 800 ? 'month' : 'week';
  return 'month';
}

/**
 * Bars for a lead chart. When the bar is longer than the measure's own period it
 * shows the average per period, so the target line still means the same thing.
 */
export function leadBars(measure, points, from, to, today, room) {
  const bucket = bucketFor(measure.period, toNum(to) - toNum(from) + 1, room);
  const begin = since(measure, points, today);
  const lo = from > begin ? from : begin;
  const hi = to < today ? to : today;
  if (lo > hi) return { bucket, bars: [] };
  const list = periods(measure, points, lo, hi);
  if (bucket === measure.period) {
    return { bucket, bars: list.map((p) => ({ ...p, value: p.total, averaged: false })) };
  }
  const groups = new Map();
  for (const p of list) {
    const key = periodStart(p.start, bucket);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(p);
  }
  const bars = [...groups].map(([start, inside]) => {
    const seen = measure.dir === 'atMost' ? inside.filter((p) => p.logged) : inside;
    const value = seen.length ? tidy(seen.reduce((sum, p) => sum + p.total, 0) / seen.length) : 0;
    const logged = seen.some((p) => p.logged);
    return {
      start,
      end: addDays(nextPeriod(start, bucket), -1),
      value,
      logged,
      met: measure.dir === 'atMost' ? logged && value <= measure.target : value >= measure.target,
      over: measure.dir === 'atMost' && value > measure.target,
      averaged: true,
      hit: inside.filter((p) => p.met).length,
      count: seen.length,
    };
  });
  return { bucket, bars };
}

// ------------------------------------------------------------------ range ----

export const RANGES = [['1m', '1 month'], ['3m', '3 months'], ['1y', '1 year'], ['all', 'All'], ['custom', 'Custom']];

/**
 * The first and last day the charts show. "All" runs to the deadline so the whole
 * plan is in view; the others end today.
 */
export function rangeDays(choice, { start, deadline, first, today, custom }) {
  if (choice === 'custom' && isDay(custom?.from) && isDay(custom?.to) && custom.from < custom.to) {
    return { from: custom.from, to: custom.to };
  }
  const begin = [start, first, today].filter(isDay).sort()[0];
  if (choice === '1m' || choice === '3m' || choice === '1y') {
    const span = { '1m': 30, '3m': 91, '1y': 365 }[choice];
    const from = addDays(today, -(span - 1));
    // No point showing months before there was anything to show.
    const lo = from > begin ? from : begin;
    return { from: lo < addDays(today, -6) ? lo : addDays(today, -6), to: today };
  }
  const end = [deadline, today].filter(isDay).sort().at(-1);
  return { from: begin < end ? begin : addDays(end, -6), to: end > addDays(begin, 6) ? end : addDays(begin, 6) };
}

/** Round axis values covering lo..hi. */
export function ticks(lo, hi, count = 4) {
  if (!(hi > lo)) {
    const pad = Math.abs(lo) * 0.1 || 1;
    [lo, hi] = [lo - pad, lo + pad];
  }
  const rough = (hi - lo) / count;
  const unit = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * unit).find((s) => s >= rough);
  const out = [];
  for (let v = Math.floor(lo / step) * step; v < hi + step * 0.999; v += step) out.push(tidy(v));
  return out;
}
