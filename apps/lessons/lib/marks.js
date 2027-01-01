// Marks you make while reading: a stretch of text with a tag on it. Tags are
// yours to name; one that says what an AI should do makes its marks flags. Both
// are your data (the `marks` and `tags` collections). An AI that acts on a flag
// never edits them: it writes what it did to RESOLVED, beside the lessons, and
// the app reads it. One writer per file, so nothing clashes.

export const RESOLVED = 'lessons/flags-done.json';
export const COLORS = ['#e8a300', '#f0820a', '#3c78ff', '#e84040', '#10a37f', '#a855c8', '#64748b'];
/** The tag that opens a note box. Marks made as plain highlights belong to it. */
export const NOTE = 'highlight';
const GREY = COLORS.at(-1);
const LONGEST = 20_000;

// "ask" is what an AI should do with the tag; blank means leave it alone. "off"
// keeps a tag out of the menu while its marks keep their name and color.
export const DEFAULT_TAGS = [
  { id: NOTE, name: 'Note', color: '#e8a300', ask: '' },
  { id: 'confusing', name: 'Confusing', color: '#f0820a', ask: 'Explain this more clearly.' },
  { id: 'deeper', name: 'Go deeper', color: '#3c78ff', ask: 'Go into more depth here.' },
  { id: 'wrong', name: 'Wrong', color: '#e84040', ask: 'Check this against a source and correct it.', off: true },
];

const clip = (v, n) => String(v ?? '').slice(0, n);

/** The fields of a saved tag that can be trusted to show. */
function clean(r) {
  const out = {};
  if (typeof r.name === 'string' && r.name.trim()) out.name = clip(r.name.trim(), 24);
  if (/^#[0-9a-f]{6}$/i.test(r.color)) out.color = r.color;
  if (typeof r.ask === 'string') out.ask = clip(r.ask.trim(), 500);
  if (typeof r.off === 'boolean') out.off = r.off;
  return out;
}

/** Every tag by id: the ones it starts with, changed and added to by what was saved. */
export function tagMap(records = []) {
  const map = new Map(DEFAULT_TAGS.map((t) => [t.id, { off: false, ...t }]));
  for (const r of [...records].sort((a, b) => (a.made ?? 0) - (b.made ?? 0) || a.id.localeCompare(b.id))) {
    map.set(r.id, { ...(map.get(r.id) ?? { id: r.id, name: 'Tag', color: GREY, ask: '', off: false }), ...clean(r) });
  }
  return map;
}
export const menuTags = (tags) => [...tags.values()].filter((t) => !t.off);
export const tagOf = (tags, id) => tags.get(id) ?? { id, name: String(id), color: GREY, ask: '', off: true };
export const isFlag = (mark, tags) => !!tagOf(tags, mark.kind).ask;

/** What the AI wrote: { "<mark id>": { "at": date, "reply": text } }. Bad input is empty. */
export function readResolved(text) {
  try {
    const value = JSON.parse(text);
    return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  } catch {
    return {};
  }
}

/**
 * Whether a flag has been dealt with, by the AI or by you, and not reopened
 * since. Returns { open, reply }.
 */
export function flagState(mark, resolved = {}, tags = tagMap()) {
  const done = resolved[mark.id];
  const closedAt = Math.max(resolvedAt(mark, resolved), mark.closed ?? 0);
  const open = isFlag(mark, tags) && !(closedAt && closedAt >= (mark.reopened ?? 0));
  return { open, reply: typeof done?.reply === 'string' ? done.reply : '' };
}

/**
 * A note written on two devices at once is kept twice by sync. Show every
 * version as one note, so editing it never silently drops one.
 */
export function bothNotes(shown, others = []) {
  const out = [];
  for (const text of [shown, ...others].map((t) => String(t ?? '').trim())) {
    if (text && !out.some((kept) => kept.includes(text))) out.push(text);
  }
  return out.join('\n\n');
}

// Closing and reopening are compared by time, and devices' clocks differ. Whoever
// acts on what they can see must win, so the new time is always past the old one.
const resolvedAt = (mark, resolved) => (resolved[mark.id] ? Date.parse(resolved[mark.id].at) || 1 : 0);
export const closing = (mark, now = Date.now()) => ({ closed: Math.max(now, (mark.reopened ?? 0) + 1) });
export const reopening = (mark, resolved = {}, now = Date.now()) => ({ reopened: Math.max(now, (mark.closed ?? 0) + 1, resolvedAt(mark, resolved) + 1) });

/** Marks in reading order as far as it is known: oldest first. */
export const byMade = (a, b) => (a.made ?? 0) - (b.made ?? 0) || a.id.localeCompare(b.id);
export const marksOf = (marks, lessonId) => marks.filter((m) => m.lesson === lessonId).sort(byMade);
export const openFlags = (marks, resolved, tags) => marks.filter((m) => flagState(m, resolved, tags).open).sort(byMade);

/** A selection reported by a lesson frame, trimmed to what a mark may hold. */
export function picked(data) {
  if (!data || typeof data.quote !== 'string' || !data.quote.trim()) return null;
  return {
    quote: clip(data.quote, LONGEST),
    prefix: clip(data.prefix, 64),
    suffix: clip(data.suffix, 64),
    heading: clip(data.heading, 200),
    section: clip(data.section, 100),
    widget: clip(data.widget, 100),
  };
}

/** Where a selection sits in the frame, for placing the menu. Null if unreadable. */
export function spot(at) {
  const box = (r) => (r && ['top', 'bottom', 'left', 'right'].every((k) => Number.isFinite(r[k])) ? r : null);
  const first = box(at?.first);
  const last = box(at?.last);
  return first && last ? { first, last } : null;
}

/** What to tell an AI so it can act on the open flags. */
export const askToFix = (repo) => `Fix the open flags in my Lessons app. Follow lessons/FLAGS.md in my private data repository${repo ? ` (${repo})` : ''}.`;
