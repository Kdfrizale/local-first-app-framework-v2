// Lessons in a sequence: the same subject and course, each with an "order".
// Worked out from the lesson files, so there is no list to keep in step.
// Pure functions, used by the app and the checker.

import { subjectOf } from './glance.js';

export const sequenceKey = (manifest) => `${subjectOf(manifest)}\n${manifest.course}`;
const numbered = (manifest) => Number.isFinite(manifest.order);
const names = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string' && x.trim()).map((x) => x.trim()) : []);

/**
 * Whether a lesson counts as worked through. Your own mark wins; without one it
 * was opened in full, put in review or quizzed. `tried` is a set of quizzed ids.
 */
export const isDone = (lesson, tried = new Set()) =>
  lesson.done ?? (!!lesson.read || lesson.status === 'reviewing' || tried.has(lesson.id));

const inOrder = (a, b) => a.manifest.order - b.manifest.order
  || (a.when?.at ?? 0) - (b.when?.at ?? 0)
  || a.manifest.title.localeCompare(b.manifest.title);

/**
 * Every sequence, by key: { key, course, subject, steps, upcoming }. `steps` are
 * lessons in order. `upcoming` are titles planned but not written yet, taken from
 * the last step only, so an older plan is never shown.
 * A lesson alone, with nothing planned after it, is not a sequence.
 */
export function sequences(lessons) {
  const groups = new Map();
  for (const l of lessons) {
    if (!numbered(l.manifest)) continue;
    const key = sequenceKey(l.manifest);
    groups.set(key, [...(groups.get(key) ?? []), l]);
  }
  const found = new Map();
  for (const [key, list] of groups) {
    const steps = list.sort(inOrder);
    const last = steps.at(-1).manifest;
    const written = new Set(steps.map((l) => l.manifest.title.toLowerCase()));
    const upcoming = names(last.upcoming).filter((title) => !written.has(title.toLowerCase()));
    if (steps.length + upcoming.length < 2) continue;
    found.set(key, { key, course: last.course, subject: subjectOf(last), steps, upcoming });
  }
  return found;
}

/** Where a lesson stands: { sequence, at (from 1), previous, next }, or null. */
export function placeOf(all, lesson) {
  const sequence = all.get(sequenceKey(lesson.manifest));
  const i = sequence?.steps.findIndex((l) => l.id === lesson.id) ?? -1;
  return i < 0 ? null : { sequence, at: i + 1, previous: sequence.steps[i - 1] ?? null, next: sequence.steps[i + 1] ?? null };
}

/**
 * What only shows when lessons are checked together. Returns { gaps, warnings },
 * each a list of { id, message }.
 */
export function checkSequences(manifests) {
  const gaps = [];
  const warnings = [];
  const groups = new Map();
  for (const m of manifests) groups.set(sequenceKey(m), [...(groups.get(sequenceKey(m)) ?? []), m]);
  for (const list of groups.values()) {
    const steps = list.filter(numbered).sort((a, b) => a.order - b.order);
    if (!steps.length) continue;
    const name = steps[0].course;
    const taken = new Map();
    for (const m of steps) {
      if (taken.has(m.order)) gaps.push({ id: m.id, message: `"order" ${m.order} in course "${name}" is already used by "${taken.get(m.order)}".` });
      else taken.set(m.order, m.id);
    }
    steps.forEach((m, i) => {
      const before = i ? steps[i - 1].order : 0;
      if (m.order - before > 1) warnings.push({ id: m.id, message: `Course "${name}" jumps from ${before || 'the start'} to ${m.order}.` });
    });
    for (const m of list.filter((x) => !numbered(x))) warnings.push({ id: m.id, message: `Course "${name}" is a sequence, and this lesson has no "order", so it stands alone.` });
    for (const m of steps.slice(0, -1)) if (names(m.upcoming).length) warnings.push({ id: m.id, message: '"upcoming" is read from the last lesson of a course only. Move it there.' });
  }
  return { gaps, warnings };
}
