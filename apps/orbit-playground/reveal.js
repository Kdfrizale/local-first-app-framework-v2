// How much of a flight you get to see before you launch it. Early missions show
// the whole path. Later ones show only a short way past the first thing you
// changed, so that the rest has to be predicted.
import { DAY } from './bodies.js';

const real = (plan) => (plan ?? []).filter((b) => b.pro || b.out).sort((a, b) => a.day - b.day);
const same = (a, b) => a.day === b.day && a.pro === b.pro && a.out === b.out;

/** Seconds into the flight up to which the path may be drawn. */
export function knownUntil(mission, plan, flown) {
  if (mission.free || mission.preview == null) return Infinity;
  const now = real(plan), before = real(flown);
  for (let i = 0; i < Math.max(now.length, before.length); i++) {
    if (now[i] && before[i] && same(now[i], before[i])) continue;
    // with no burn left there is nothing to hide: it is only the drift
    if (!now[i] && i === 0) return Infinity;
    // always as far as the changed burn itself, and a short way past it
    return ((now[i] ?? before[i]).day + mission.preview) * DAY;
  }
  return Infinity; // nothing changed since it was flown (or nothing burnt)
}
