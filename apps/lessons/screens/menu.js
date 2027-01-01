// The header on home, and the two sheets it opens: practice, and everything else.

import { lessons } from '../lib/library.js';
import { h } from '../lib/ui.js';
import { closeSheets, marksSummary } from './marks.js';
import { mixButton, mixHash, mixSubjects } from './quiz.js';
import { $, button, connection, go, plural, queue, store, tint } from './shared.js';

/** Search and practice show once there are lessons; practice counts what is due. */
export function homeTools() {
  const any = lessons(store).length > 0;
  $('#tools [href="#/search"]').hidden = !any;
  const practice = $('#practice');
  practice.hidden = !any;
  const due = any ? queue().items.length : 0;
  const badge = practice.querySelector('.badge');
  badge.textContent = due > 99 ? '99+' : due || '';
  badge.hidden = !due;
  practice.setAttribute('aria-label', due ? `Practice, ${plural(due, 'card')} due` : 'Practice');
}

/** Pulls up from the bottom, or in from the side on a wide screen. */
function openMenu(title, ...children) {
  closeSheets();
  const dialog = h('dialog', { class: 'sheet menusheet', 'aria-label': title },
    h('header', {}, h('h2', {}, title), button('Close', () => dialog.close(), 'small')),
    ...children);
  dialog.addEventListener('close', () => dialog.remove());
  // A tap on the dimmed page behind closes it.
  dialog.addEventListener('click', (event) => {
    if (event.target !== dialog) return;
    const box = dialog.getBoundingClientRect();
    if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) dialog.close();
  });
  document.body.append(dialog);
  dialog.showModal();
}

export function practiceSheet() {
  const due = queue().items.length;
  const mix = mixButton();
  const subjects = mixSubjects();
  openMenu('Practice',
    due
      ? h('div', { class: 'due' }, h('p', {}, h('b', {}, String(due)), ` ${due === 1 ? 'card' : 'cards'} due`),
        button(`Review ${plural(due, 'card')}`, () => go('#/review'), 'primary wide reviewbtn'))
      : h('p', { class: 'muted' }, 'No cards due right now.'),
    mix && h('section', {}, h('h3', { class: 'sec' }, 'From what you have read'), mix),
    mix && subjects.length > 1 && h('section', {}, h('h3', { class: 'sec' }, 'Or one category'),
      h('div', { class: 'chips wrap' }, ...subjects.map((name) => h('button', { type: 'button', class: 'chip', style: tint(name), onclick: () => go(mixHash(name)) }, name)))));
}

const line = (href, sign, title, sub) => h('a', { class: 'row', href },
  h('span', { class: 'tick', 'aria-hidden': 'true' }, sign), h('span', { class: 'txt' }, h('b', {}, title), h('small', {}, sub)));

export function moreSheet() {
  openMenu('More', h('div', { class: 'group' },
    line('#/marks', '⚑', 'Flags and notes', marksSummary() ?? 'Nothing marked yet'),
    line('#/dates', '◷', 'All lessons by date', 'Newest first'),
    line('#/settings', '⚙︎', 'Settings', connection ? `GitHub: ${connection.repo}` : 'GitHub sync and review limits')));
}
