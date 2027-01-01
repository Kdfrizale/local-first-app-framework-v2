// The shape of the home screen: categories (a lesson's subject) and the courses
// inside them, read off the lesson files so there is nothing to file by hand.
// Pure functions.

import { subjectOf } from './glance.js';
import { sequences, sequenceKey } from './sequence.js';

const part = encodeURIComponent;
const seen = (l) => Math.max(l.opened ?? 0, l.read ?? 0);
const lastUsed = (list) => list.reduce((at, l) => Math.max(at, seen(l), l.when?.at ?? 0), 0);
const lastRead = (list) => list.reduce((at, l) => Math.max(at, seen(l)), 0);

/**
 * A Map of categories by name. `lessons` are the ones to show (not archived) and
 * `done` says whether one has been worked through. Each course lists its
 * sequence first, in order, then any lessons that stand alone, newest first.
 */
export function categories(lessons, done) {
  const paths = sequences(lessons);
  const found = new Map();
  for (const l of lessons) {
    const name = subjectOf(l.manifest);
    const category = found.get(name) ?? { name, lessons: [], courses: new Map() };
    const course = category.courses.get(l.manifest.course) ?? { name: l.manifest.course, subject: name, lessons: [], sequence: paths.get(sequenceKey(l.manifest)) ?? null };
    course.lessons.push(l);
    category.lessons.push(l);
    category.courses.set(course.name, course);
    found.set(name, category);
  }
  const count = (x) => {
    x.total = x.lessons.length;
    x.done = x.lessons.filter(done).length;
    x.begun = x.lessons.some((l) => done(l) || !!l.opened);
    x.used = lastUsed(x.lessons);
  };
  for (const category of found.values()) {
    count(category);
    for (const course of category.courses.values()) {
      const step = (l) => { const i = course.sequence?.steps.findIndex((s) => s.id === l.id) ?? -1; return i < 0 ? Infinity : i; };
      course.lessons.sort((a, b) => step(a) - step(b) || (b.when?.at ?? 0) - (a.when?.at ?? 0));
      count(course);
    }
  }
  return found;
}

/** A course gets its own page once there is something to choose between or wait for. */
export const hasPage = (course) => course.lessons.length > 1 || !!course.sequence?.upcoming.length;

/** A category of one course skips the course level: its page lists the lessons. */
export const onlyCourse = (category) => (category.courses.size === 1 ? category.courses.values().next().value : null);

export const categoryHash = (name) => `#/subject/${part(name)}`;
export const courseHash = (course) => `#/course/${part(course.subject)}/${part(course.name)}`;

/** The page that lists this lesson: where its "back" control leads. */
export function pageOf(found, lesson) {
  const category = found.get(subjectOf(lesson.manifest));
  const course = category?.courses.get(lesson.manifest.course);
  if (!course?.lessons.some((l) => l.id === lesson.id)) return '#/';
  return onlyCourse(category) || !hasPage(course) ? categoryHash(category.name) : courseHash(course);
}

/**
 * Sequences begun and not finished, the most recently read first:
 * { course, next }. With none begun, `start` offers one to begin.
 */
export function keepGoing(found, done, limit = 3) {
  const all = [...found.values()].flatMap((c) => [...c.courses.values()])
    .filter((course) => course.sequence)
    .map((course) => ({ course, next: course.sequence.steps.find((l) => !done(l)), steps: course.sequence.steps }))
    .filter((x) => x.next);
  const begun = all.filter((x) => x.steps.some((l) => done(l) || !!l.opened))
    .sort((a, b) => lastRead(b.steps) - lastRead(a.steps))
    .slice(0, limit);
  if (begun.length) return { begun, start: null };
  const start = all.sort((a, b) => lastUsed(b.steps) - lastUsed(a.steps))[0] ?? null;
  return { begun, start };
}
