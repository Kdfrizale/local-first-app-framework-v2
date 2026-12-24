// When a lesson was made. "created" in the manifest is a date and time with its
// offset (a bare date also works), so lessons made the same day stay in order.

const CREATED = /^(\d{4})-(\d{2})-(\d{2})(T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2}))?$/;

export const sameDay = (a, b) => new Date(a).toDateString() === new Date(b).toDateString();

/** { at, timed } for a readable value, otherwise null. A bare date is that day here. */
export function readDate(value) {
  const found = typeof value === 'string' && value.match(CREATED);
  if (!found) return null;
  const [, year, month, day, time] = found;
  const date = new Date(+year, month - 1, +day);
  if (date.getMonth() !== month - 1 || date.getDate() !== +day) return null;
  if (!time) return { at: date.getTime(), timed: false };
  const at = Date.parse(value);
  return Number.isFinite(at) ? { at, timed: true } : null;
}

/** The lesson's date. Without one, when the file reached this device, if known. */
export function lessonDate(created, seen) {
  const date = readDate(created);
  if (!date) return seen ? { at: seen, timed: true, arrived: true } : null;
  // A bare date that arrived that same day takes its place by arrival.
  if (!date.timed && seen && sameDay(seen, date.at)) return { at: seen, timed: false };
  return date;
}

const tie = (a, b) => (b.manifest.order ?? 0) - (a.manifest.order ?? 0) || a.manifest.title.localeCompare(b.manifest.title);
/** Lessons without any date go last, whichever way round. */
export const byNewest = (a, b) => !a.when - !b.when || (b.when?.at ?? 0) - (a.when?.at ?? 0) || tie(a, b);
export const byOldest = (a, b) => !a.when - !b.when || (a.when?.at ?? 0) - (b.when?.at ?? 0) || tie(b, a);

/** "Dec 24", with the year when it is not this one. */
export const shortDate = (at, now = Date.now()) =>
  new Date(at).toLocaleDateString(undefined, { month: 'short', day: 'numeric', ...(new Date(at).getFullYear() !== new Date(now).getFullYear() && { year: 'numeric' }) });

export const clock = (at) => new Date(at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });

/** A timeline heading: "Today · Thu, Dec 24". */
export function dayLabel(at, now = Date.now()) {
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  const full = `${new Date(at).toLocaleDateString(undefined, { weekday: 'short' })}, ${shortDate(at, now)}`;
  return sameDay(at, now) ? `Today · ${full}` : sameDay(at, yesterday) ? `Yesterday · ${full}` : full;
}
