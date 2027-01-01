// Marks you make while reading: highlights, and flags asking for a lesson to be
// fixed or taken further. They are your data (the `marks` collection). An AI
// that acts on a flag never edits that: it writes what it did to RESOLVED,
// beside the lessons, and the app reads it. One writer per file, so nothing clashes.

export const RESOLVED = 'lessons/flags-done.json';

export const KINDS = {
  highlight: { label: 'Highlight', ask: null },
  wrong: { label: 'Wrong', ask: 'Check this against a source and correct it.' },
  confusing: { label: 'Confusing', ask: 'Explain this more clearly.' },
  deeper: { label: 'Go deeper', ask: 'Go into more depth here.' },
};
export const isFlag = (mark) => !!KINDS[mark.kind]?.ask;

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
export function flagState(mark, resolved = {}) {
  const done = resolved[mark.id];
  const theirs = done ? Date.parse(done.at) || 1 : 0;
  const closedAt = Math.max(theirs, mark.closed ?? 0);
  const open = isFlag(mark) && !(closedAt && closedAt >= (mark.reopened ?? 0));
  return { open, reply: typeof done?.reply === 'string' ? done.reply : '' };
}

/** Marks in reading order as far as it is known: oldest first. */
export const byMade = (a, b) => (a.made ?? 0) - (b.made ?? 0) || a.id.localeCompare(b.id);
export const marksOf = (marks, lessonId) => marks.filter((m) => m.lesson === lessonId).sort(byMade);
export const openFlags = (marks, resolved) => marks.filter((m) => flagState(m, resolved).open).sort(byMade);

const clip = (v, n) => String(v ?? '').slice(0, n);

/** A selection reported by a lesson frame, trimmed to what a mark may hold. */
export function picked(data) {
  if (!data || typeof data.quote !== 'string' || !data.quote.trim()) return null;
  return {
    quote: clip(data.quote, 600),
    prefix: clip(data.prefix, 64),
    suffix: clip(data.suffix, 64),
    heading: clip(data.heading, 200),
    section: clip(data.section, 100),
    widget: clip(data.widget, 100),
  };
}

/** What to tell an AI so it can act on the open flags. */
export const askToFix = (repo) => `Fix the open flags in my Lessons app. Follow lessons/FLAGS.md in my private data repository${repo ? ` (${repo})` : ''}.`;
