// A lesson at a glance, and one widget on a page of its own.
// Which widget is open in which part, kept while the screen redraws.

import { dayLabel } from '../lib/dates.js';
import { widgetFile } from '../lib/frame.js';
import { glanceOf } from '../lib/glance.js';
import { pageOf } from '../lib/hub.js';
import { lesson, lessons, mark, setStatus, skipCard, states } from '../lib/library.js';
import { marksOf, openFlags } from '../lib/marks.js';
import { picture } from '../lib/pictures.js';
import { keepStorage } from '../lib/pwa.js';
import { relatedTo } from '../lib/related.js';
import { lessonCards, stateKey } from '../lib/review.js';
import { placeOf } from '../lib/sequence.js';
import { h, toast } from '../lib/ui.js';
import { group, row } from './home.js';
import { markRow, wordsOnce } from './marks.js';
import { missingLesson, step, upLink } from './nav.js';
import { tags } from './read.js';
import { button, copy, done, fold, found, lessonFrame, link, part, paths, plural, preview, resolved, rich, saveFile, store, tint, unfolded, where } from './shared.js';

const playing = new Map();

/** Widgets inside a part: a button each, the chosen one running right there. */
function playground(l, key, ids) {
  const widgets = ids.map((id) => l.manifest.widgets.find((w) => w.id === id)).filter(Boolean);
  if (!widgets.length) return [];
  const slot = h('div', { class: 'slot' });
  const buttons = widgets.map((w) => h('button', { type: 'button', 'aria-pressed': 'false', onclick: () => { playing.set(key, playing.get(key) === w.id ? null : w.id); draw(); } }, `▶ ${w.title}`));
  const draw = () => {
    const open = widgets.find((w) => w.id === playing.get(key));
    buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(widgets[i] === open)));
    slot.replaceChildren(...(open ? [lessonFrame(l, { widget: open.id, auto: true }, 'auto', open.title), link('Open on its own, or share it', `#/widget/${part(l.id)}/${part(open.id)}`, 'alone')] : []));
  };
  draw();
  return [h('div', { class: 'try' }, ...buttons), slot];
}

/** The lessons this one points at, and those that point back. */
function related(l) {
  const all = lessons(store);
  const byId = new Map(all.map((x) => [x.id, x]));
  const list = (relatedTo(all).get(l.id) ?? []).map((id) => byId.get(id)).filter(Boolean);
  if (!list.length) return null;
  return h('div', { class: 'group' }, h('h3', { class: 'sec' }, 'Related lessons'), ...list.map((x) => row(x, { sub: x.manifest.course })));
}

/** Your highlights and flags on this lesson. */
function marksFold(l) {
  const mine = marksOf(store.all('marks'), l.id);
  if (!mine.length) return null;
  const open = openFlags(mine, resolved, tags()).length;
  const words = wordsOnce();
  return fold(`${l.id}:marks`, `Your marks · ${mine.length}${open ? ` (${plural(open, 'open flag')})` : ''}`, [group(...mine.map((m) => markRow(m, words)))], 'group');
}

/** "What's inside": each part shows its gist, and opens for detail and widgets. */
function inside(l, parts) {
  if (!parts.length) return [];
  const rows = parts.map((p, i) => {
    const key = `${l.id}:part:${i}`;
    let filled = false;
    const more = h('div', { class: 'more' });
    const head = h('button', { type: 'button', class: 'head', onclick: () => { if (unfolded.has(key)) unfolded.delete(key); else unfolded.add(key); draw(); } },
      h('span', { class: 'n' }, String(i + 1)),
      h('span', {}, h('b', {}, p.title), h('span', { class: 'take' }, p.gist), p.widgets.length ? h('span', { class: 'play' }, `▶ ${plural(p.widgets.length, 'widget')}`) : null),
      h('span', { class: 'sign', 'aria-hidden': 'true' }, '›'));
    const node = h('section', { class: 'part' }, head, more);
    const draw = () => {
      const open = unfolded.has(key);
      node.toggleAttribute('data-open', open);
      head.setAttribute('aria-expanded', String(open));
      // Built on first opening, so closed parts load no widgets.
      if (open && !filled) {
        filled = true;
        more.append(...[p.points.length ? h('ul', {}, ...p.points.map((x) => rich(x, 'li'))) : null, ...playground(l, key, p.widgets)].filter(Boolean));
      }
    };
    draw();
    return node;
  });
  return [h('h3', { class: 'sec' }, 'What’s inside'), h('div', { class: 'parts' }, ...rows)];
}

/** Your own mark, which then outranks what the app would guess from reading. */
export function setDone(id, value, undone) {
  const was = lesson(store, id)?.done ?? null;
  mark(store, id, { done: value });
  toast(value ? 'Marked done' : 'Marked not done', 'Undo', () => { mark(store, id, { done: was }); undone?.(); });
}

/** The bottom bar: the one done mark, the quiz and the full lesson. */
function dock(l, place) {
  const finished = done(l);
  const questions = l.manifest.questions?.length ?? 0;
  const last = store.all('attempts').filter((a) => a.lesson === l.id && !a.mixed).sort((a, b) => b.at - a.at)[0];
  const next = place?.next;
  return h('div', { class: 'dock3', style: tint(l) },
    finished && next ? h('button', { type: 'button', class: 'nextline', onclick: () => step(`#/lesson/${part(next.id)}`) }, `Next: ${next.manifest.title}  ›`) : null,
    h('div', {},
      h('button', { type: 'button', class: finished ? 'btn on' : 'btn', 'aria-pressed': String(finished), onclick: () => setDone(l.id, !finished) }, finished ? '✓ Done' : 'Mark done'),
      questions ? link(last ? `Quiz · ${last.right}/${last.total}` : 'Quiz', `#/quiz/${part(l.id)}`, 'btn') : null,
      link(l.spot ? 'Continue' : 'Read', `#/read/${part(l.id)}`, 'btn go')));
}

export function lessonScreen(id) {
  const l = lesson(store, id);
  if (!l) return missingLesson();
  const m = l.manifest;
  const g = glanceOf(m);
  const review = states(store);
  const cards = lessonCards(m, review);
  const asked = cards.filter((c) => !review.get(stateKey(id, c.id))?.off);
  const status = async (next, message) => {
    const was = l.status;
    await setStatus(store, id, next);
    keepStorage();
    if (message) toast(message, 'Undo', () => setStatus(store, id, was));
  };
  const facts = cards.map((c) => {
    const key = stateKey(id, c.id);
    const off = !!review.get(key)?.off;
    return fold(key, c.front, [rich(c.back), button(off ? 'Ask this again' : 'Stop asking this', () => skipCard(store, key, !off), 'small')], off ? 'fact off' : 'fact');
  });
  const place = placeOf(paths, l);
  const planned = place?.sequence.upcoming[0];
  const ask = () => copy(planned
    ? `Write the next lesson in my "${m.course}" sequence for the Lessons app: ${planned}`
    : `Add the next lesson to my "${m.course}" sequence in the Lessons app, after "${m.title}".`);
  const home = upLink(`‹ ${where(l)}`, pageOf(found, l), 'backc');
  const more = [
    place && !place.next ? button(planned ? `Copy a request for “${planned}”` : 'Copy a request for the next lesson', ask, 'wide') : null,
    l.status !== 'archived' ? button('Archive lesson', () => status('archived', 'Archived. It will not ask for review.'), 'wide quiet') : null,
  ].filter(Boolean);
  return [
    h('div', { class: 'glance', style: tint(l) }, ...[
      h('div', { class: 'ltop' }, home, h('span', {}, l.when ? dayLabel(l.when.at) : '')),
      h('h2', { class: 'title' }, m.title),
      g.idea ? h('p', { class: 'idea' }, g.idea) : null,
      l.status === 'archived' ? h('section', { class: 'panel row-panel' }, h('span', {}, 'Archived. It will not ask for review.'), button('Reopen', () => status('reviewing', 'Back in review'))) : null,
      g.warning ? h('p', { class: 'warn' }, g.warning) : null,
      g.stats.length ? h('dl', { class: 'nums' }, ...g.stats.map((s) => h('div', {}, h('dt', {}, s.value), h('dd', {}, s.label)))) : null,
      g.footnote ? h('p', { class: 'fine' }, g.footnote) : null,
      ...picture(g.picture),
      ...inside(l, g.parts),
      g.loose.length ? h('div', { class: 'loose' }, h('h3', { class: 'sec' }, g.parts.length ? 'More widgets' : 'Widgets'), ...playground(l, `${id}:loose`, g.loose)) : null,
      marksFold(l),
      related(l),
      h('div', { class: 'gap' }),
      cards.length ? fold(`${id}:facts`, `${plural(cards.length, 'fact')} to remember`, [
        asked.length ? link('Practise these', `#/review/${part(id)}`, 'practise') : null,
        h('div', { class: 'facts-list' }, ...facts),
      ].filter(Boolean), 'group') : null,
      g.examples.length ? fold(`${id}:examples`, `In real systems · ${g.examples.length}`, [h('div', { class: 'examples' }, ...g.examples.map((e) => h('div', {}, h('b', {}, e.who), e.what, e.result ? h('em', {}, e.result) : null)))], 'group') : null,
      more.length ? fold(`${id}:more`, 'More', more, 'group') : null,
    ].filter(Boolean)),
    dock(l, place),
  ];
}

export function widgetScreen(id, widgetId) {
  const l = lesson(store, id);
  const w = l?.manifest.widgets?.find((x) => x.id === widgetId);
  if (!w) return [h('p', {}, 'That widget is not here.'), link('Search', '#/search')];
  const share = async () => {
    const name = `${w.id}.widget.html`;
    const html = widgetFile(l.html, w.id);
    const file = new File([html], name, { type: 'text/html' });
    if (!preview && navigator.canShare?.({ files: [file] })) {
      try { return await navigator.share({ files: [file], title: w.title }); } catch (e) { if (e.name === 'AbortError') return; }
    }
    saveFile(name, html, 'text/html');
  };
  return [
    h('div', { class: 'explain' },
      h('h2', { class: 'title' }, w.title),
      h('p', { class: 'muted' }, w.about),
      lessonFrame(l, { widget: w.id, auto: true }, 'auto', w.title),
      button('Share', share, 'wide share'),
      h('p', { class: 'muted' }, 'From ', link(l.manifest.title, `#/read/${part(id)}/${part(w.id)}`))),
  ];
}
