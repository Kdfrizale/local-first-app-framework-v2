// Made-up lessons for tests. Nothing here comes from anyone's real library: this
// repository is public.
import { manifestTag } from '../apps/lessons/lib/lesson-format.js';

export function lessonFile({ id, title, subject, course, order, created, upcoming, related, words = `Words about ${title}.`, body = '', cards = true, questions = true, widget = true }) {
  const manifest = {
    format: 1, id, title, subject, course, ...(order && { order }), created, ...(upcoming && { upcoming }), ...(related && { related }),
    summary: `What ${title} is about.`, tags: [course.toLowerCase()],
    glance: {
      idea: `The one idea of ${title}.`,
      topics: ['One', 'Two'],
      stats: [{ value: '42', label: 'a number worth knowing' }],
      picture: { type: 'flow', nodes: [{ label: 'In' }, { label: 'Out' }] },
      parts: [{ title: 'First part', gist: `The gist of ${title}.`, points: ['A point with `code`.'], widgets: widget ? ['knob'] : [] }],
      examples: [{ who: 'A bakery', what: 'used it', result: 'and it worked' }],
    },
    widgets: widget ? [{ id: 'knob', title: `${title} knob`, about: 'turn it and watch', tags: ['slider'] }] : [],
    cards: cards ? [
      { id: 'c1', kind: 'fact', front: `What is the key fact of ${title}?`, back: `The key fact of ${title}.` },
      { id: 'c2', kind: 'number', front: `How many in ${title}?`, back: 'About 100.', answer: 100, unit: 'things' },
    ] : [],
    questions: questions ? [
      { id: 'q1', type: 'choice', q: `Pick the right one for ${title}`, options: ['right', 'wrong', 'also wrong'], answer: 0, why: 'Because it is right.' },
      { id: 'q2', type: 'written', q: `Explain ${title}`, model: `A model answer for ${title}.` },
    ] : [],
  };
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${title}</title>
${manifestTag(manifest)}</head><body><h1>${title}</h1>
<section id="intro"><h2>Intro</h2><p>${words}</p>${widget ? '<div data-widget="knob"><input type="range" aria-label="knob"><output id="out">0</output></div>' : ''}</section>
${body}
<script>document.title += '';</script></body></html>`;
}

/** A small library: two subjects, a sequence with one still to come, and a loner. */
export const SAMPLE = {
  'q-01': lessonFile({ id: 'q-01', title: 'Queues fill up', subject: 'Computing', course: 'Queues', order: 1, created: '2026-12-01T09:00-05:00', words: 'A queue near capacity grows without bound. Backpressure helps.', body: '<p>See <span data-lesson="q-02">the next one</span>.</p>' }),
  'q-02': lessonFile({ id: 'q-02', title: 'Retries and jitter', subject: 'Computing', course: 'Queues', order: 2, created: '2026-12-02T09:00-05:00', upcoming: ['Circuit breakers'], words: 'A thundering herd of retries; add jitter.' }),
  'net-01': lessonFile({ id: 'net-01', title: 'A map of the network', subject: 'Computing', course: 'Networking', order: 1, created: '2026-12-03T09:00-05:00' }),
  'knot-01': lessonFile({ id: 'knot-01', title: 'Why rope holds', subject: 'Making', course: 'Knots', created: '2026-12-04T09:00-05:00', words: 'Friction holds a hitch.' }),
};

/** Put lesson files in a fakeGitHub repository, as an AI agent would. */
export function publish(github, lessons = SAMPLE) {
  for (const [name, html] of Object.entries(lessons)) github.handEdit(`lessons/lessons/${name}.lesson.html`, html);
  return github;
}
