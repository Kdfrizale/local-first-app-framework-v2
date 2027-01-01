// A quiz across lessons that keeps away from what you were just asked.
// Pure functions; `asked` remembers each question: { last, score, streak }.

import { stateKey } from './review.js';

const DAY = 86_400_000;
const AGAIN_AFTER_A_MISS = 20 * 3_600_000;
const MAX_MISSES = 3;

/** How long a question you keep getting right stays away: 1 week, then doubling. */
export const rest = (streak) => Math.min(180, 7 * 2 ** Math.max(0, streak - 1)) * DAY;

/** What to remember after an answer. `score` is 1, 0.5 or 0. */
export const answered = (before, score, now) => ({ last: now, score, streak: score === 1 ? (before?.streak ?? 0) + 1 : 0 });

export function shuffle(list, random = Math.random) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

const FIXED_OPTION = /^(both|neither)\b|\b(all|none|both|either|neither) of (the|these|those|them)\b|\b(the )?(above|below)$/i;
const NAMES_A_PLACE = /\b(option|answer|choice) [A-D1-4]\b|\b(first|second|third|fourth|last) (option|answer|choice|one)\b/i;

/** The order to show a choice question's options in, as their original indexes. */
export function optionOrder(q, random = Math.random) {
  const order = q.options.map((_, i) => i);
  const pinned = q.options.some((o) => FIXED_OPTION.test(String(o).trim())) || NAMES_A_PLACE.test(q.why ?? '');
  return pinned ? order : shuffle(order, random);
}

/**
 * Pick questions from `lessons`. Recent misses come back first (a few), then
 * questions never asked, then rested ones, and only then the least recently
 * asked. One per lesson while that fills the quiz, then two.
 */
export function pickQuestions({ lessons, asked, now, count = 10, random = Math.random }) {
  const pool = lessons.flatMap((l) => (l.manifest.questions ?? []).map((q) => ({ lessonId: l.id, q })));
  const groups = [[], [], [], []];
  for (const item of shuffle(pool, random)) {
    const seen = asked.get(stateKey(item.lessonId, item.q.id));
    if (!seen) groups[1].push(item);
    else if (seen.score < 1 && now - seen.last >= AGAIN_AFTER_A_MISS) groups[0].push({ ...item, seen });
    else if (seen.score === 1 && now - seen.last >= rest(seen.streak)) groups[2].push({ ...item, seen });
    else groups[3].push({ ...item, seen });
  }
  const oldest = (a, b) => a.seen.last - b.seen.last;
  groups[0].sort(oldest);
  groups[3].sort(oldest);
  const ranked = [...groups[0].slice(0, MAX_MISSES), ...groups[1], ...groups[2], ...groups[0].slice(MAX_MISSES), ...groups[3]];
  const taken = new Set();
  const perLesson = new Map();
  for (const most of [1, 2, Infinity]) {
    for (const item of ranked) {
      if (taken.size >= count) break;
      if (taken.has(item) || (perLesson.get(item.lessonId) ?? 0) >= most) continue;
      taken.add(item);
      perLesson.set(item.lessonId, (perLesson.get(item.lessonId) ?? 0) + 1);
    }
  }
  return shuffle([...taken].map(({ lessonId, q }) => ({ lessonId, q })), random);
}
