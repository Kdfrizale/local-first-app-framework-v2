// Reading a lesson: the page itself, turning to the next one, and marking.

import { pageOf } from '../lib/hub.js';
import { lesson, mark, setStatus, states } from '../lib/library.js';
import { NOTE, flagState, isFlag, marksOf, menuTags, picked, spot, tagMap, tagOf } from '../lib/marks.js';
import { keepStorage } from '../lib/pwa.js';
import { lessonCards } from '../lib/review.js';
import { placeOf } from '../lib/sequence.js';
import { h, toast } from '../lib/ui.js';
import { setDone } from './lesson.js';
import { editMark, editTags, noteOf } from './marks.js';
import { missingLesson, spotOn, step, upLink } from './nav.js';
import { button, copy, done, found, go, lessonFrame, part, paths, resolved, spots, store, tint } from './shared.js';

// Opening a lesson does not finish it: reaching its end does, or the Done button.
// The button changes in place, since redrawing would lose your spot on the page.
function readMark(l, position) {
  let value = done(l);
  const before = position ? `${position} · ` : '';
  const node = h('button', { type: 'button', class: 'mark', onclick: () => {
    show(!value);
    setDone(l.id, value, () => show(!value));
  } });
  const show = (next) => {
    value = next;
    node.textContent = value ? `${before}✓ Done` : `${before}Mark done`;
    node.setAttribute('aria-pressed', String(value));
  };
  show(value);
  if (reading) reading.showDone = show;
  return node;
}

const along = (l, name, text) => h('button', { type: 'button', class: 'turnlink', 'aria-label': name, onclick: () => step(`#/read/${part(l.id)}`) }, text);

function turn(l) {
  const place = placeOf(paths, l);
  if (!place) return h('div', { class: 'turn', style: tint(l) }, h('span', {}), readMark(l), h('span', {}));
  const { sequence, at, previous, next } = place;
  return h('div', { class: 'turn', role: 'navigation', style: tint(l), 'aria-label': `${sequence.course} lessons` },
    previous ? along(previous, `Previous lesson: ${previous.manifest.title}`, '‹ Previous') : h('span', {}),
    readMark(l, `${at} of ${sequence.steps.length}`),
    next ? along(next, `Next lesson: ${next.manifest.title}`, 'Next ›') : h('span', {}));
}

// Keep it in review, from the reader. Changes in place, like the done mark.
// Off leaves the cards' history alone, so on again picks up where it was.
function reviewToggle(l) {
  if (l.status === 'archived' || !lessonCards(l.manifest, states(store)).length) return null;
  let on = l.status === 'reviewing';
  const node = h('button', { type: 'button', class: 'small keeptoggle', 'aria-label': 'Keep in review', onclick: async () => {
    const was = on;
    const set = async (next) => { show(next); await setStatus(store, l.id, next ? 'reviewing' : 'new'); };
    await set(!was);
    keepStorage();
    toast(was ? 'Out of review' : 'Kept in review', 'Undo', () => set(was));
  } });
  const show = (next) => {
    on = next;
    node.textContent = on ? '✓ In review' : 'Review';
    node.setAttribute('aria-pressed', String(on));
  };
  show(on);
  return node;
}

let reading = null; // { id, frame, menu, picked, at, focus } for the lesson on screen

export const tags = () => tagMap(store.all('tags'));
export const dot = (color) => h('i', { class: 'dot', style: `background:${color}`, 'aria-hidden': 'true' });

export function sendMarks(focus) {
  if (!reading) return;
  const all = tags();
  const shown = marksOf(store.all('marks'), reading.id).filter((m) => !isFlag(m, all) || flagState(m, resolved, all).open || m.id === focus);
  reading.frame.contentWindow?.postMessage({
    // Notes stay here: the lesson's own scripts share that frame.
    marks: shown.map((m) => ({ id: m.id, quote: m.quote, prefix: m.prefix, suffix: m.suffix, note: !!noteOf(m), color: tagOf(all, m.kind).color, flag: isFlag({ kind: m.kind }, all) })),
    focus,
  }, '*');
}
const dropSelection = () => {
  if (!reading) return;
  reading.picked = null;
  reading.menu.hidden = true;
  reading.frame.contentWindow?.postMessage({ clearSelection: true }, '*');
};

/** Under the end of the selection, or above its start, and always on screen. */
function placeMenu() {
  const { menu, frame, at, picked: selection } = reading ?? {};
  if (!selection || !at) return;
  menu.hidden = false;
  const inside = frame.getBoundingClientRect();
  const height = menu.offsetHeight;
  const width = menu.offsetWidth;
  let top = inside.top + at.last.bottom + 30;
  if (top + height > innerHeight - 8) top = inside.top + at.first.top - height - 12;
  if (top < 8 || top + height > innerHeight - 8) top = innerHeight - height - 16;
  menu.style.top = `${Math.max(8, top)}px`;
  menu.style.left = `${Math.max(8, Math.min(inside.left + at.last.right - width / 2, document.documentElement.clientWidth - width - 8))}px`;
}

function choose(data) {
  if (!reading) return;
  reading.picked = picked(data);
  reading.at = spot(data?.at);
  reading.text = typeof data?.text === 'string' ? data.text.slice(0, 20000) : '';
  reading.menu.hidden = true;
  if (!reading.picked) return;
  fillMenu();
  placeMenu();
}

async function addMark(kind) {
  if (!reading?.picked) return;
  const { id: lessonId, picked: selection } = reading;
  dropSelection();
  const id = await store.insert('marks', { lesson: lessonId, title: lesson(store, lessonId)?.manifest.title ?? '', kind, note: '', made: Date.now(), ...selection });
  keepStorage();
  sendMarks();
  if (kind === NOTE) return editMark(id, true);
  toast(tagOf(tags(), kind).name, 'Add note', () => editMark(id, true));
}

function fillMenu() {
  const { menu, text } = reading;
  menu.replaceChildren(
    h('div', { class: 'list' }, ...menuTags(tags()).map((tag) => h('button', { type: 'button', class: 'item', onclick: () => addMark(tag.id) }, dot(tag.color), tag.name))),
    h('div', { class: 'foot' },
      button('Copy', () => { copy(text); dropSelection(); }),
      button('Edit tags', () => { dropSelection(); editTags(); })));
}
const markMenu = () => h('div', { class: 'tagmenu', role: 'menu', 'aria-label': 'Tag the selected words', hidden: true });

addEventListener('message', (event) => {
  if (!reading || event.source !== reading.frame.contentWindow) return;
  const data = event.data;
  if (data?.marksReady) {
    sendMarks(reading.focus);
    reading.focus = null;
  } else if (data?.progress) progressed(data.progress);
  else if (data && typeof data === 'object' && 'picked' in data) choose(data.picked);
  else if (data?.moved) {
    reading.at = spot(data.moved) ?? reading.at;
    placeMenu();
  } else if (typeof data?.openMark === 'string' && store.get('marks', data.openMark)) editMark(data.openMark);
});
addEventListener('resize', placeMenu);

// Where you are in a lesson, saved when you pause, so it reopens there.
let unsaved = null; // { id, at }
let saving;
function savePlace() {
  clearTimeout(saving);
  if (!unsaved) return;
  const { id, at } = unsaved;
  unsaved = null;
  const l = lesson(store, id);
  if (l && Math.abs((l.spot ?? 0) - at) >= 0.01) mark(store, id, { spot: at });
}
function progressed(data) {
  const at = Number(data?.at);
  if (!Number.isFinite(at)) return;
  const { id } = reading;
  const end = data.end === true;
  if (end) {
    const l = lesson(store, id);
    if (l && !l.read) {
      mark(store, id, { read: Date.now() });
      if (l.done === undefined) reading.showDone?.(true);
    }
  }
  // Finished, or barely started: the next visit begins at the top.
  unsaved = { id, at: end || at >= 0.97 || at < 0.03 ? 0 : Math.round(at * 1000) / 1000 };
  clearTimeout(saving);
  saving = setTimeout(savePlace, 2000);
}
document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && savePlace());

export function readScreen(id, anchor) {
  const l = lesson(store, id);
  if (!l) return missingLesson();
  savePlace();
  if (!l.opened && !l.read) mark(store, id, { opened: Date.now() });
  const focus = anchor?.startsWith('mark~') ? anchor.slice(5) : null;
  const y = focus ? 0 : spotOn(spots);
  const resume = focus || anchor || y ? 0 : l.spot;
  const frame = lessonFrame(l, { anchor: focus ? undefined : anchor, y, at: resume, track: true, marks: true }, 'reader', l.manifest.title);
  if (resume) toast('Back where you stopped', 'Start over', () => frame.contentWindow?.postMessage({ toTop: true }, '*'));
  const menu = markMenu();
  reading = { id, frame, menu, focus, picked: null, at: null, text: '' };
  return [
    h('div', { class: 'bar', style: tint(l) }, upLink(`‹ ${l.manifest.course}`, pageOf(found, l), 'backc'), h('span', { class: 'space' }),
      reviewToggle(l),
      l.manifest.questions?.length ? button('Quiz', () => go(`#/quiz/${part(id)}`), 'small') : null),
    frame,
    turn(l),
    menu,
  ];
}
export const leaveReader = () => {
  savePlace();
  reading = null;
};
