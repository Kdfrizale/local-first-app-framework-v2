// Your marks: the sheet for one, your tags, and the list of them all.

import { locate } from '../lib/anchor.js';
import { lesson } from '../lib/library.js';
import { COLORS, askToFix, bothNotes, byMade, closing, flagState, isFlag, menuTags, openFlags, reopening, tagOf } from '../lib/marks.js';
import { h, toast } from '../lib/ui.js';
import { group } from './home.js';
import { dot, sendMarks, tags } from './read.js';
import { button, connection, copy, fold, link, part, plural, render, resolved, store, tint } from './shared.js';

/** After a change to a mark or tag: repaint the reader, or redraw the screen. */
const marksChanged = () => (document.body.dataset.screen === 'read' ? sendMarks() : render());

export const closeSheets = () => document.querySelectorAll('dialog.marksheet, dialog.menusheet').forEach((d) => d.close());

/** A sheet that saves as you go, with whatever closes it. */
function openSheet(label, before, ...children) {
  closeSheets();
  const dialog = h('dialog', { class: 'sheet marksheet', 'aria-label': label }, ...children);
  dialog.addEventListener('close', async () => {
    await before?.();
    dialog.remove();
    marksChanged();
  });
  document.body.append(dialog);
  dialog.showModal();
  return dialog;
}

export const noteOf = (mark) => bothNotes(mark.note, store.conflicts('marks', mark.id).note);

/** One mark: its tag, your note, and what was done about it. */
export function editMark(id, typing) {
  const mark = store.get('marks', id);
  if (!mark) return;
  const all = tags();
  const state = flagState(mark, resolved, all);
  let kind = mark.kind;
  let gone = false;
  let timer;
  const note = h('textarea', { rows: 4, 'aria-label': 'Note', placeholder: 'Add a note (optional)' });
  // Only what you change here is saved: the rest may have moved on, on another
  // device, while this was open.
  let shownKind = mark.kind;
  let shownNote = noteOf(mark);
  note.value = shownNote;
  const choices = [...new Set([...menuTags(all).map((t) => t.id), mark.kind])].map((x) => tagOf(all, x));
  const write = async () => {
    const now = !gone && store.get('marks', id);
    if (!now) return;
    const values = {};
    if (kind !== shownKind) values.kind = shownKind = kind;
    const typed = note.value.trim();
    if (typed !== shownNote) {
      const theirs = noteOf(now);
      // Rewritten elsewhere as you typed: yours first, theirs kept below it.
      values.note = theirs === shownNote ? typed : bothNotes(typed, [theirs]);
      if (values.note !== typed) {
        const caret = [note.selectionStart, note.selectionEnd];
        note.value = values.note;
        note.setSelectionRange(...caret);
      }
      shownNote = values.note;
    }
    if (Object.keys(values).length) await store.update('marks', id, values);
  };
  let saving = Promise.resolve();
  const save = () => {
    clearTimeout(timer);
    saving = saving.then(write);
    return saving;
  };
  const chips = choices.map((tag) => h('button', { type: 'button', class: 'chip', onclick: () => { kind = tag.id; press(); save(); } }, dot(tag.color), tag.name));
  const press = () => chips.forEach((b, i) => b.setAttribute('aria-pressed', String(choices[i].id === kind)));
  press();
  note.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(save, 500); });
  const finish = async (values) => {
    await save();
    await store.update('marks', id, values(store.get('marks', id) ?? mark));
    dialog.close();
  };
  const remove = async () => {
    gone = true;
    clearTimeout(timer);
    await store.remove('marks', id);
    dialog.close();
    toast('Removed', 'Undo', async () => { await store.restore('marks', id); marksChanged(); });
  };
  const dialog = openSheet('Your mark', save,
    h('header', {}, h('strong', {}, mark.heading || 'Your mark'), button('Done', () => dialog.close(), 'small primary')),
    h('blockquote', {}, mark.quote),
    h('div', { class: 'chips wrap' }, ...chips),
    note,
    state.reply ? h('p', { class: 'reply' }, h('b', {}, 'What your AI did: '), state.reply) : h('span', {}),
    h('div', { class: 'row-panel' },
      button('Remove', remove, 'small quiet'),
      !isFlag(mark, all) ? h('span', {})
        : state.open ? button('Mark as fixed', () => finish((m) => closing(m)), 'small')
          : button('Reopen flag', () => finish((m) => reopening(m, resolved)), 'small')));
  if (typing) note.focus();
}

const saveTag = (id, values) => store.writeMany('tags', [{ id, values }], { create: true });

/** Name your tags, and say what your AI should do with each. */
export function editTags() {
  const body = h('div', {});
  const draw = (fresh) => {
    const all = [...tags().values()];
    const rows = all.filter((t) => !t.off).map((tag) => {
      const off = h('button', { type: 'button', class: 'tagbtn', 'aria-label': `Remove ${tag.name}`, onclick: async () => { await saveTag(tag.id, { off: true }); draw(); } }, '✕');
      const name = h('input', { type: 'text', maxlength: 24, 'aria-label': 'Tag name' });
      name.value = tag.name;
      name.addEventListener('input', () => { if (name.value.trim()) saveTag(tag.id, { name: name.value.trim() }); });
      const ask = h('input', { type: 'text', class: 'ask', maxlength: 500, 'aria-label': 'What your AI should do', placeholder: 'What should your AI do? Blank: nothing' });
      ask.value = tag.ask;
      ask.addEventListener('input', () => saveTag(tag.id, { ask: ask.value.trim() }));
      const color = h('button', { type: 'button', class: 'tagbtn', 'aria-label': 'Change color', onclick: async () => {
        await saveTag(tag.id, { color: COLORS[(COLORS.indexOf(tag.color) + 1) % COLORS.length] });
        draw();
      } }, dot(tag.color));
      return h('div', { class: 'tagrow' }, color, name, off, ask);
    });
    const add = button('+ New tag', async () => {
      const id = `t-${crypto.randomUUID().slice(0, 8)}`;
      await saveTag(id, { name: 'New tag', color: COLORS[all.length % COLORS.length], ask: '', off: false, made: Date.now() });
      draw(id);
    }, 'wide');
    const gone = all.filter((t) => t.off);
    body.replaceChildren(...[...rows, add,
      gone.length ? h('div', { class: 'gone' }, h('span', {}, 'Not in the menu (old marks keep them):'), ...gone.map((t) => button(`+ ${t.name}`, async () => { await saveTag(t.id, { off: false }); draw(); }, 'small'))) : null,
    ].filter(Boolean));
    if (fresh) [...body.querySelectorAll('[aria-label="Tag name"]')].at(-1)?.select();
  };
  draw();
  const dialog = openSheet('Your tags', null,
    h('header', {}, h('strong', {}, 'Your tags'), button('Done', () => dialog.close(), 'small primary')),
    body);
}

/** The words of a lesson as it stands, to say when a marked passage has changed. */
function pageWords(html) {
  const page = new DOMParser().parseFromString(html, 'text/html');
  page.querySelectorAll('script, style, noscript, template').forEach((n) => n.remove());
  return page.body.textContent;
}

/** A mark in a list: tap to read it where it is. */
export function markRow(mark, words) {
  const l = lesson(store, mark.lesson);
  const all = tags();
  const tag = tagOf(all, mark.kind);
  const { reply } = flagState(mark, resolved, all);
  // Words inside a widget are drawn by its script, so they cannot be checked here.
  const moved = l && !mark.widget && !locate(words(l), mark);
  return h('div', { class: 'markrow' },
    h('a', { href: l ? `#/read/${part(l.id)}/mark~${part(mark.id)}` : '#/marks' },
      h('span', { class: 'kind' }, dot(tag.color), tag.name, mark.heading ? h('em', {}, mark.heading) : null),
      h('q', { class: 'clamp' }, mark.quote),
      noteOf(mark) ? h('span', { class: 'note' }, noteOf(mark)) : null,
      reply ? h('span', { class: 'reply' }, reply) : null,
      moved ? h('small', {}, reply ? 'The passage has been rewritten.' : 'The lesson has changed and this passage is gone.') : null),
    h('button', { type: 'button', class: 'small', 'aria-label': 'Edit this mark', onclick: () => editMark(mark.id) }, '⋯'));
}
export function wordsOnce() {
  const seen = new Map();
  return (l) => {
    if (!seen.has(l.id)) seen.set(l.id, pageWords(l.html));
    return seen.get(l.id);
  };
}

/** Marks under a heading for each lesson. */
function byLesson(list, words) {
  const groups = new Map();
  for (const m of list) groups.set(m.lesson, [...(groups.get(m.lesson) ?? []), m]);
  return [...groups].flatMap(([id, items]) => {
    const l = lesson(store, id);
    return [h('h4', { style: l ? tint(l) : '' }, l ? link(l.manifest.title, `#/lesson/${part(id)}`) : `${items[0].title || id} (lesson removed)`), group(...items.map((m) => markRow(m, words)))];
  });
}

function sortedMarks() {
  const all = [...store.all('marks')].sort(byMade);
  const known = tags();
  const flags = openFlags(all, resolved, known);
  return {
    flags,
    notes: all.filter((m) => !isFlag(m, known)),
    fixed: all.filter((m) => isFlag(m, known) && !flags.includes(m)),
  };
}

export function marksScreen() {
  const { flags, notes, fixed } = sortedMarks();
  const words = wordsOnce();
  const edit = button('Edit tags', editTags, 'wide');
  if (!flags.length && !notes.length && !fixed.length) return [h('p', { class: 'empty' }, 'Nothing yet. While reading, hold a word to select it, then pick a tag.'), edit];
  return [
    h('h3', {}, `Open flags · ${flags.length}`),
    flags.length ? button('Copy what to ask your AI', () => copy(askToFix(connection?.repo)), 'primary wide') : h('p', { class: 'muted' }, 'Nothing waiting for your AI.'),
    ...byLesson(flags, words),
    ...(notes.length ? [h('h3', {}, `Notes and other tags · ${notes.length}`), ...byLesson(notes, words)] : []),
    fixed.length ? fold('fixed-flags', `Fixed · ${fixed.length}`, byLesson(fixed, words), 'quiet-fold') : null,
    edit,
  ];
}

/** "2 open flags · 1 note", or nothing when there is nothing marked. */
export function marksSummary() {
  const { flags, notes, fixed } = sortedMarks();
  return [flags.length && plural(flags.length, 'open flag'), notes.length && plural(notes.length, 'note'), fixed.length && `${fixed.length} fixed`].filter(Boolean).join(' · ') || null;
}
