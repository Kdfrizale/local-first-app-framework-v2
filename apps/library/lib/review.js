// Which cards to review now. Pure functions.
// A lesson joins review only when its status is 'reviewing'; archived and new
// lessons never ask for anything.

import { retrievability, DAY } from './fsrs.js';

export const startOfDay = (now) => new Date(now).setHours(0, 0, 0, 0);
export const endOfDay = (now) => new Date(now).setHours(23, 59, 59, 999);
export const stateKey = (lessonId, cardId) => `${lessonId}~${cardId}`;

/** A missed quiz question, turned into a recall card. */
export function questionCard(q) {
  if (q.type === 'written') return { id: `q:${q.id}`, kind: 'why', front: q.q, back: q.model, fromQuiz: true };
  return { id: `q:${q.id}`, kind: 'why', front: q.q, options: q.options, back: `${q.options[q.answer]}${q.why ? `\n${q.why}` : ''}`, fromQuiz: true };
}

/** Every card a lesson has: its own, plus quiz questions that were missed. */
export function lessonCards(manifest, states) {
  const missed = (manifest.questions ?? []).filter((q) => states.has(stateKey(manifest.id, `q:${q.id}`))).map(questionCard);
  return [...(manifest.cards ?? []), ...missed];
}

/** Spread items so neighbours come from different lessons where possible (interleaving). */
export function interleave(items) {
  const byLesson = new Map();
  for (const item of items) {
    if (!byLesson.has(item.lessonId)) byLesson.set(item.lessonId, []);
    byLesson.get(item.lessonId).push(item);
  }
  const queues = [...byLesson.values()];
  const out = [];
  while (out.length < items.length) for (const queue of queues) if (queue.length) out.push(queue.shift());
  return out;
}

/**
 * lessons: [{ id, status, manifest, added }], states: Map(key -> state),
 * introducedToday: how many never-seen cards were already started today.
 */
export function buildQueue({ lessons, states, now, newPerDay = 10, maxPerDay = 40, doneToday = 0, introducedToday = 0 }) {
  const due = [];
  const fresh = [];
  const ordered = [...lessons].filter((l) => l.status === 'reviewing').sort((a, b) => (a.added ?? 0) - (b.added ?? 0));
  for (const lesson of ordered) {
    for (const card of lessonCards(lesson.manifest, states)) {
      const key = stateKey(lesson.id, card.id);
      const state = states.get(key);
      if (state?.off) continue;
      const item = { key, lessonId: lesson.id, card, state };
      if (!state?.s) fresh.push(item);
      else if (state.due <= endOfDay(now)) due.push(item);
    }
  }
  // The most nearly forgotten first, so a skipped day costs the least.
  due.sort((a, b) => retrievability(a.state, now) - retrievability(b.state, now));
  const room = Math.max(0, maxPerDay - doneToday);
  const dueNow = due.slice(0, room);
  const newNow = fresh.slice(0, Math.max(0, Math.min(newPerDay - introducedToday, room - dueNow.length)));
  return { items: interleave([...dueNow, ...newNow]), due: dueNow.length, fresh: newNow.length, waiting: due.length - dueNow.length };
}

/** Average chance of recalling a lesson's started cards, or null if none yet. */
export function strength(manifest, states, now) {
  const seen = lessonCards(manifest, states).map((c) => states.get(stateKey(manifest.id, c.id))).filter((s) => s?.s && !s.off);
  if (!seen.length) return null;
  return { recall: seen.reduce((sum, s) => sum + retrievability(s, now), 0) / seen.length, seen: seen.length };
}

/** Started cards of lessons in review. */
function started(lessons, states) {
  return lessons.filter((l) => l.status === 'reviewing')
    .flatMap((l) => lessonCards(l.manifest, states).map((c) => states.get(stateKey(l.id, c.id))))
    .filter((s) => s?.s && !s.off);
}

/** How many cards come due on each of the next `days` days, tomorrow first. */
export function forecast(lessons, states, now, days = 7) {
  const out = Array(days).fill(0);
  const tomorrow = endOfDay(now) + 1;
  for (const { due } of started(lessons, states)) {
    const at = Math.floor((due - tomorrow) / DAY);
    if (at >= 0 && at < days) out[at]++;
  }
  return out;
}

/** When the next card comes due, or null. */
export function nextDue(lessons, states) {
  const all = started(lessons, states).map((s) => s.due);
  return all.length ? Math.min(...all) : null;
}
