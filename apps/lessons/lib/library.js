// The library: lesson files joined with what you have done with them.

import { checkLesson } from './lesson-format.js';
import { schedule } from './fsrs.js';
import { startOfDay } from './review.js';
import { lessonDate } from './dates.js';

export const DEFAULT_PREFS = { retention: 0.9, newPerDay: 10, maxPerDay: 40 };

let files = [];
let byId = new Map();
let problems = [];

/** Read the lesson files: { path: { html, seen? } }. Broken ones are listed, not shown. */
export function useFiles(entries) {
  // A file that has not changed is not checked again.
  const before = new Map(files.map((f) => [f.path, f]));
  files = [];
  problems = [];
  const seen = new Set();
  for (const path of Object.keys(entries).sort()) {
    const { html, sha, seen: arrived } = entries[path];
    const same = before.get(path);
    const { manifest, errors } = same?.html === html ? { manifest: same.manifest, errors: [] } : checkLesson(html);
    if (errors.length) problems.push({ path, errors });
    else if (seen.has(manifest.id)) problems.push({ path, errors: [`Another file already uses the id "${manifest.id}".`] });
    else {
      seen.add(manifest.id);
      files.push({ id: manifest.id, path, html, sha, manifest, when: lessonDate(manifest.created, arrived) });
    }
  }
  byId = new Map(files.map((f) => [f.id, f]));
}
export const fileProblems = () => problems;

const joined = (store, file) => {
  const row = store.get('lessons', file.id) ?? {};
  return { ...file, status: row.status ?? 'new', added: row.since, read: row.read, opened: row.opened, spot: row.spot, done: row.done, notes: row.notes ?? '' };
};
export const lessons = (store) => files.map((file) => joined(store, file));
export const lesson = (store, id) => {
  const file = byId.get(id);
  return file && joined(store, file);
};

export const states = (store) => new Map(store.all('review').map((r) => [r.id, r]));
export const prefs = (store) => ({ ...DEFAULT_PREFS, ...(store.get('prefs', 'prefs') ?? {}) });
export const savePrefs = (store, values) =>
  store.writeMany('prefs', [{ id: 'prefs', values }], { create: true });

// Each pin is its own field, so pins made on two devices both stay. `pins` is the
// list earlier versions saved, and still counts where a pin has no field.
export function pinned(values) {
  const out = new Set(values.pins ?? []);
  for (const [field, on] of Object.entries(values)) {
    if (field.startsWith('pin:')) on ? out.add(field.slice(4)) : out.delete(field.slice(4));
  }
  return out;
}
export const setPin = (store, key, on) => savePrefs(store, { [`pin:${key}`]: on });

/** Remember something about a lesson: status, notes, when it was read. */
export const mark = (store, id, values) => store.writeMany('lessons', [{ id, values }], { create: true });
export const setStatus = (store, id, status) =>
  mark(store, id, { status, ...(status === 'reviewing' && !store.get('lessons', id)?.since && { since: Date.now() }) });

const writeReview = (store, key, values) => store.writeMany('review', [{ id: key, values }], { create: true });
const UNSEEN = { s: 0, d: 0, last: 0, due: 0, reps: 0, lapses: 0 };

/** Record an answer to a card and reschedule it. Returns what undo needs. */
export async function grade(store, { key, rating, confidence, now = Date.now() }) {
  const old = store.get('review', key);
  const before = old ? { ...old } : null;
  await writeReview(store, key, schedule(before, rating, now, prefs(store).retention));
  const logId = await store.insert('log', { key, rating, at: now, first: !before?.s, ...(confidence && { confidence }) });
  return { key, before, logId };
}

export async function undoGrade(store, { key, before, logId }) {
  const { id, ...values } = before ?? {};
  await writeReview(store, key, { ...UNSEEN, ...values });
  await store.remove('log', logId);
}

/** A card you never want asked again (or want back). */
export const skipCard = (store, key, off, now = Date.now()) => writeReview(store, key, { off, skipped: off ? now : 0 });

/** A missed quiz question joins review and is due straight away. */
export const addMissed = (store, lessonId, question, now = Date.now()) =>
  grade(store, { key: `${lessonId}~q:${question.id}`, rating: 1, now });

export function today(store, now = Date.now()) {
  const since = startOfDay(now);
  const rows = store.all('log').filter((r) => r.at >= since);
  // A new card skipped today still used one of today's new places.
  const skipped = store.all('review').filter((r) => r.off && !r.s && r.skipped >= since).length;
  const introduced = rows.filter((r) => r.first && !r.key.includes('~q:')).length + skipped;
  return { answers: rows.length, cards: new Set(rows.map((r) => r.key)).size, introduced };
}
