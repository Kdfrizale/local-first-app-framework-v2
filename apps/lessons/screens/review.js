// Reviewing cards.

import { label, schedule } from '../lib/fsrs.js';
import { grade, lesson, lessons, prefs, skipCard, states, undoGrade } from '../lib/library.js';
import { lessonCards, nextDue, stateKey } from '../lib/review.js';
import { h, toast } from '../lib/ui.js';
import { up, upLink } from './nav.js';
import { button, inTime, link, part, plural, queue, rich, store, tint, wayOut } from './shared.js';

let session = null;
let keys = null;

function startSession(only) {
  const review = states(store);
  let items;
  if (only) {
    // Practising one lesson: every card, due or not. Also works when archived.
    const l = lesson(store, only);
    items = l ? lessonCards(l.manifest, review).map((card) => ({ key: stateKey(l.id, card.id), lessonId: l.id, card })).filter((i) => !review.get(i.key)?.off) : [];
  } else items = queue().items;
  return { only: only ?? null, items: [...items], total: items.length, done: new Set(), history: [] };
}

export const focusBar = (back, value, max, right) => h('div', { class: 'focusbar' },
  upLink('✕', back, 'round', 'Close'),
  h('progress', { max, value }),
  h('span', { class: 'muted' }, right));

export function reviewScreen(only) {
  if (!session || session.only !== (only ?? null) || (!session.items.length && !session.history.length)) session = startSession(only);
  const box = h('div', { class: 'session' });
  const back = only ? `#/lesson/${part(only)}` : '#/';
  // Saving takes a moment. If you have left by the time it is done, the answer is
  // kept and there is no screen to move on.
  const current = session;

  // Put the last answer back, and show that card again.
  const undo = async () => {
    const step = session.history.pop();
    if (!step) return;
    keys = null;
    await undoGrade(store, step.undo);
    if (session !== current) return;
    session.items = step.items;
    session.done = step.done;
    draw();
  };

  const done = () => {
    const n = session.done.size;
    const forgot = session.history.filter((s) => s.rating === 1).length;
    const sure = session.history.filter((s) => s.confidence === 'sure');
    const due = nextDue(lessons(store), states(store));
    box.replaceChildren(...[
      h('section', { class: 'panel finish' },
        h('p', { class: 'big' }, n ? '✓' : '0'),
        h('h2', {}, n ? 'Done for now' : 'Nothing to review'),
        n ? h('p', {}, `${plural(n, 'card')} reviewed${forgot ? `, ${plural(forgot, 'retry', 'retries')}` : ''}.`) : h('p', { class: 'muted' }, 'Cards come from lessons you keep in review.'),
        sure.length ? h('p', {}, `When you said you knew it, you were right ${sure.filter((s) => s.rating > 1).length} of ${sure.length} times.`) : null,
        due && due > Date.now() ? h('p', { class: 'muted' }, `Next card due in ${inTime(due - Date.now())}.`) : null),
      ...(only ? wayOut(only) : [button('Done', () => up('#/'), 'primary wide')]),
      session.history.length ? button('Undo last answer', undo, 'wide quiet') : null,
    ].filter(Boolean));
  };

  const draw = () => {
    keys = null;
    const item = session.items[0];
    if (!item) return done();
    const l = lesson(store, item.lessonId);
    const card = item.card;
    const typed = h('textarea', { rows: 2, 'aria-label': 'Your answer', placeholder: 'Say it, or type it here first' });
    const numberBox = card.kind === 'number' ? h('input', { type: 'text', inputmode: 'decimal', 'aria-label': 'Your estimate', placeholder: `Your estimate${card.unit ? ` in ${card.unit}` : ''}` }) : null;
    const answer = h('div', { class: 'answer', hidden: true });
    const reveal = h('div', { class: 'dock actions three' });
    const grades = h('div', { class: 'dock actions grades', hidden: true });
    const after = h('div', { class: 'after', hidden: true });
    const show = (confidence) => {
      let verdict = null;
      let suggested = null;
      if (numberBox) {
        const guess = Number(numberBox.value.replace(/[, $%]/g, ''));
        if (guess > 0) {
          const off = Math.max(guess / card.answer, card.answer / guess);
          suggested = off <= 1.1 ? 3 : off <= (card.tolerance ?? 2) ? 2 : 1;
          verdict = h('p', { class: suggested === 1 ? 'bad' : 'good' }, off <= 1.1 ? 'Spot on.' : `${off.toFixed(1)}× ${guess > card.answer ? 'high' : 'low'}${suggested === 1 ? '.' : ', close enough.'}`);
        }
      }
      const w = card.widget && l.manifest.widgets?.find((x) => x.id === card.widget);
      answer.replaceChildren(...[verdict, rich(card.back),
        h('p', { class: 'muted' }, `From ${l.manifest.title}. `, w ? link(`Play with “${w.title}”`, `#/widget/${part(l.id)}/${part(w.id)}`) : link('Reread', `#/read/${part(l.id)}${card.section ? `/${part(card.section)}` : ''}`))].filter(Boolean));
      answer.hidden = false;
      after.hidden = false;
      reveal.hidden = true;
      typed.hidden = !typed.value;
      typed.readOnly = true;
      if (numberBox) numberBox.readOnly = true;
      const now = Date.now();
      const before = store.get('review', item.key);
      const rate = async (rating) => {
        keys = null;
        const step = { rating, confidence, items: [...session.items], done: new Set(session.done) };
        step.undo = await grade(store, { key: item.key, rating, confidence });
        if (session !== current) return;
        session.history.push(step);
        session.items.shift();
        // Forgotten cards come round again until recalled once.
        if (rating === 1) session.items.splice(Math.min(3, session.items.length), 0, item);
        else session.done.add(item.key);
        draw();
      };
      grades.replaceChildren(...['Forgot', 'Hard', 'Good', 'Easy'].map((text, i) => {
        const next = schedule(before, i + 1, now, prefs(store).retention);
        return h('button', { type: 'button', class: `g${i + 1}${suggested === i + 1 ? ' suggested' : ''}`, onclick: () => rate(i + 1) }, h('b', {}, text), h('small', {}, label(next.due - now)));
      }));
      grades.hidden = false;
      keys = { 1: () => rate(1), 2: () => rate(2), 3: () => rate(3), 4: () => rate(4) };
    };
    if (numberBox) {
      reveal.className = 'dock actions';
      reveal.append(button('Check', () => show(), 'primary wide'));
      numberBox.addEventListener('keydown', (e) => e.key === 'Enter' && show());
    } else {
      reveal.append(button('I know it', () => show('sure'), 'primary'), button('Not sure', () => show('unsure')), button('No idea', () => show('none')));
      keys = { ' ': () => show('unsure') };
    }
    after.append(button('Stop asking this card', async () => {
      await skipCard(store, item.key, true);
      if (session !== current) return;
      session.items = session.items.filter((i) => i.key !== item.key);
      session.total--;
      draw();
      toast('You will not be asked that again', 'Undo', async () => {
        await skipCard(store, item.key, false);
        if (session !== current || !box.isConnected) return;
        session.items.unshift(item);
        session.total++;
        draw();
      });
    }, 'small quiet'));
    box.replaceChildren(...[
      focusBar(back, session.done.size, Math.max(1, session.total), `${session.items.length} left`),
      h('p', { class: 'eyebrow', style: tint(l) }, l.manifest.course),
      rich(card.front, 'h2', 'front'),
      card.options ? h('ul', { class: 'options' }, ...card.options.map((o) => rich(o, 'li'))) : null,
      numberBox ?? typed,
      answer, after,
      session.history.length ? button('Undo last answer', undo, 'small quiet undo') : null,
      reveal, grades,
    ].filter(Boolean));
  };
  draw();
  return [box];
}
addEventListener('keydown', (event) => {
  if (!keys?.[event.key] || /INPUT|TEXTAREA|BUTTON/.test(event.target.tagName)) return;
  event.preventDefault();
  keys[event.key]();
});
/** Keyboard shortcuts stop when the screen changes. */
export const dropKeys = () => { keys = null; };
export const endSession = () => { session = null; };
