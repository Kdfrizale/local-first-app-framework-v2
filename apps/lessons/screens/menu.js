// The header on home, and the two sheets it opens: practice, and everything else.

import { lessons } from '../lib/library.js';
import { h } from '../lib/ui.js';
import { closeSheets, marksSummary } from './marks.js';
import { mixButton, mixHash, mixSubjects } from './quiz.js';
import { $, button, connection, go, plural, queue, scheduler, store, tint } from './shared.js';

// When it last synced is kept, so it still shows after reopening with no network.
let lastSync = 0;
export async function watchSync() {
  lastSync = (await store.getMeta('last-sync')) ?? 0;
  scheduler.subscribe((status) => {
    if (status.lastSync <= lastSync) return;
    lastSync = status.lastSync;
    store.setMeta('last-sync', lastSync);
  });
}

function ago(ms) {
  const minutes = Math.floor((Date.now() - ms) / 60_000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  return new Date(ms).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
}

/** The sync state in words, kept current while its sheet is open. Tap for the rest. */
function syncRow(dialog) {
  const dot = h('span', { class: 'dot', 'aria-hidden': 'true' });
  const title = h('b', {});
  const sub = h('small', {});
  const row = h('button', { type: 'button', class: 'row sync', onclick: () => { dialog.close(); $('#sync').click(); } },
    h('span', { class: 'tick' }, dot), h('span', { class: 'txt' }, title, sub));
  const stop = scheduler.subscribe((status) => {
    // The header's pill already names the state, even where it only shows a dot.
    const pill = $('#sync');
    dot.dataset.tone = pill.dataset.tone;
    title.textContent = pill.textContent;
    const when = Math.max(status.lastSync, lastSync);
    const last = when ? `Last synced ${ago(when)}` : 'Not synced yet';
    sub.textContent = status.state === 'local' ? 'GitHub sync is off. Tap to connect.'
      : status.state === 'attention' ? `${last}. Tap to see why.` : last;
  });
  dialog.addEventListener('close', stop);
  return row;
}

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
  return dialog;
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
  const list = h('div', { class: 'group' },
    line('#/marks', '⚑', 'Flags and notes', marksSummary() ?? 'Nothing marked yet'),
    line('#/dates', '◷', 'All lessons by date', 'Newest first'),
    line('#/settings', '⚙︎', 'Settings', connection ? `GitHub: ${connection.repo}` : 'GitHub sync and review limits'));
  const dialog = openMenu('More', list);
  if (scheduler) list.prepend(syncRow(dialog));
}
