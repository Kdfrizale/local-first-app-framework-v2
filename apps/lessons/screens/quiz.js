// A lesson's quiz, and the mixed quiz.

import { subjectOf } from '../lib/glance.js';
import { categoryHash, courseHash } from '../lib/hub.js';
import { addMissed, lesson, lessons, setStatus } from '../lib/library.js';
import { answered, optionOrder, pickQuestions, shuffle } from '../lib/mixed.js';
import { stateKey } from '../lib/review.js';
import { h } from '../lib/ui.js';
import { up, upLink } from './nav.js';
import { focusBar } from './review.js';
import { button, done, go, part, plural, render, rich, store, tint, wayOut } from './shared.js';

let quiz = null;
const askedNow = () => new Map(store.all('asked').map((r) => [r.id, r]));
const withOrder = (items) => items.map((item) => ({ ...item, order: item.q.type === 'choice' ? optionOrder(item.q) : null }));

/** One lesson's questions: as written the first time, shuffled after that. */
function startQuiz(id) {
  const items = (lesson(store, id)?.manifest.questions ?? []).map((q) => ({ lessonId: id, q }));
  const asked = askedNow();
  const again = items.some((i) => asked.has(stateKey(id, i.q.id)));
  return { key: id, items: withOrder(again ? shuffle(items) : items), at: 0, results: [] };
}

/** Lessons you have worked through, in a category or course or anywhere. */
const mixPool = (subject, course) => lessons(store).filter((l) => l.status !== 'archived' && done(l) && l.manifest.questions?.length
  && (!subject || subjectOf(l.manifest) === subject) && (!course || l.manifest.course === course));
export const mixHash = (subject, course) => ['#/mix', subject, course].filter(Boolean).map((x, i) => (i ? part(x) : x)).join('/');

/** Categories with enough read to quiz on their own. */
export const mixSubjects = () => [...new Set(mixPool().map((l) => subjectOf(l.manifest)))].filter((name) => mixPool(name).length > 1).sort((a, b) => a.localeCompare(b));

export function mixButton(subject, course) {
  if (mixPool(subject, course).length < 2) return null;
  return button(subject ? 'Mixed quiz from what you have read' : 'Mixed quiz', () => go(mixHash(subject, course)), 'wide');
}

function startMix(subject, course) {
  const items = pickQuestions({ lessons: mixPool(subject, course), asked: askedNow(), now: Date.now() });
  return { key: mixHash(subject, course), items: withOrder(items), at: 0, results: [] };
}

export function quizScreen(id) {
  if (!quiz || quiz.key !== id) quiz = startQuiz(id);
  return runQuiz(`#/lesson/${part(id)}`, () => wayOut(id));
}

export function mixScreen(subject, course) {
  const key = mixHash(subject, course);
  if (!quiz || quiz.key !== key) quiz = startMix(subject, course);
  const back = course ? courseHash({ subject, name: course }) : subject ? categoryHash(subject) : '#/';
  const another = () => { quiz = null; render(); scrollTo(0, 0); };
  return runQuiz(back, () => [button('Another mixed quiz', another, 'primary wide'), button('Done', () => up(back), 'wide')], true);
}

function runQuiz(back, ways, mixed = false) {
  const run = quiz;
  const box = h('div', { class: 'session' });
  const finish = async () => {
    const right = run.results.filter((r) => r.score === 1).length;
    const perLesson = new Map();
    for (const r of run.results) {
      const p = perLesson.get(r.lessonId) ?? { right: 0, total: 0 };
      p.total++; if (r.score === 1) p.right++;
      perLesson.set(r.lessonId, p);
    }
    const missed = run.results.filter((r) => r.score < 1);
    const total = run.results.length;
    quiz = null;
    for (const [lessonId, p] of perLesson) await store.insert('attempts', { lesson: lessonId, at: Date.now(), ...p, mixed });
    for (const r of missed) await addMissed(store, r.lessonId, r.q);
    const outside = [...new Set(missed.map((r) => r.lessonId))].map((x) => lesson(store, x)).filter((l) => l && l.status !== 'reviewing');
    const keep = async (e) => { e.target.disabled = true; for (const l of outside) await setStatus(store, l.id, 'reviewing'); };
    box.replaceChildren(...[
      h('section', { class: 'panel finish' },
        h('p', { class: 'big' }, `${right}/${total}`),
        missed.length ? h('p', {}, `${plural(missed.length, 'miss', 'misses')} saved as review cards.`) : h('p', {}, 'All of them.')),
      outside.length ? button(outside.length === 1 ? `Keep “${outside[0].manifest.title}” in review` : `Keep those ${outside.length} lessons in review`, keep, 'wide') : null,
      ...ways(),
    ].filter(Boolean));
  };
  const draw = () => {
    const item = run.items[run.at];
    if (!item) return run.results.length ? finish() : box.replaceChildren(h('p', {}, 'No questions yet.'), upLink('Back', back));
    const { q, lessonId, order } = item;
    const l = lesson(store, lessonId);
    const answer = (score) => {
      run.results.push({ lessonId, q, score });
      const key = stateKey(lessonId, q.id);
      store.writeMany('asked', [{ id: key, values: answered(store.get('asked', key), score, Date.now()) }], { create: true });
    };
    const advance = () => { run.at++; draw(); scrollTo(0, 0); };
    const next = button(run.at + 1 === run.items.length ? 'See score' : 'Next', advance, 'primary wide');
    const dock = h('div', { class: 'dock', hidden: true }, next);
    const feedback = h('div', { class: 'answer', hidden: true, 'aria-live': 'polite' });
    let body;
    if (q.type === 'choice') {
      const opts = order.map((i) => h('button', { type: 'button', onclick: (e) => {
        opts.forEach((b, j) => { b.disabled = true; if (order[j] === q.answer) b.classList.add('right'); });
        const ok = i === q.answer;
        if (!ok) e.currentTarget.classList.add('wrong');
        answer(ok ? 1 : 0);
        feedback.replaceChildren(h('p', { class: ok ? 'good' : 'bad' }, ok ? 'Right.' : 'Not quite.'), rich(q.why));
        feedback.hidden = false;
        dock.hidden = false;
      } }, q.options[i]));
      body = h('div', { class: 'choices' }, ...opts);
    } else {
      const typed = h('textarea', { rows: 4, 'aria-label': 'Your answer', placeholder: 'Write it in your own words, then compare.' });
      const compare = button('Compare with a model answer', () => {
        compare.hidden = true;
        const rate = (score) => { answer(score); advance(); };
        feedback.replaceChildren(rich(q.model), h('p', { class: 'muted' }, 'How did you do?'),
          h('div', { class: 'actions three' }, button('Got it', () => rate(1)), button('Partly', () => rate(0.5)), button('Missed it', () => rate(0))));
        feedback.hidden = false;
      }, 'primary wide');
      body = h('div', {}, typed, compare);
    }
    box.replaceChildren(
      focusBar(back, run.at, run.items.length, `${run.at + 1} of ${run.items.length}`),
      h('p', { class: 'eyebrow', style: tint(l) }, [l.manifest.title, q.tag].filter(Boolean).join(' · ')),
      rich(q.q, 'h2', 'front'), body, feedback, dock);
  };
  draw();
  return [box];
}
export const endQuiz = () => { quiz = null; };
