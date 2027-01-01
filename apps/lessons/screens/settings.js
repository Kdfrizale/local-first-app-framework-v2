// Settings.

import { FOLDER } from '../lib/files.js';
import { fileProblems, lessons, prefs, savePrefs } from '../lib/library.js';
import { h, toast } from '../lib/ui.js';
import { pull } from './loading.js';
import { editTags } from './marks.js';
import { $, askForLesson, button, connection, copy, plural, scheduler, store } from './shared.js';

export function settingsScreen() {
  const p = prefs(store);
  const number = (key, text, min, max, step, show = (v) => v) => {
    const out = h('output', {}, String(show(p[key])));
    const input = h('input', { type: 'range', id: key, min, max, step, value: p[key], oninput: (e) => (out.textContent = String(show(+e.target.value))), onchange: (e) => savePrefs(store, { [key]: +e.target.value }) });
    return h('label', { for: key, class: 'setting' }, h('span', {}, text, out), input);
  };
  const problems = fileProblems();
  const count = plural(lessons(store).length, 'lesson');
  const check = async (e) => {
    e.target.disabled = true;
    try {
      // Compare what is on screen before and after: a sync already under way may
      // be the one that brings the files in.
      const before = new Map(lessons(store).map((l) => [l.id, l.html]));
      await scheduler.now();
      await pull(true);
      const after = lessons(store);
      const counts = {
        added: after.filter((l) => !before.has(l.id)).length,
        updated: after.filter((l) => before.has(l.id) && before.get(l.id) !== l.html).length,
        removed: [...before.keys()].filter((id) => !after.some((l) => l.id === id)).length,
      };
      const bits = Object.entries(counts).filter(([, n]) => n).map(([what, n]) => `${n} ${what}`);
      if (bits.length) toast(`Lessons: ${bits.join(', ')}`);
      else if (['synced', 'syncing'].includes(scheduler.status.state)) toast('No changes');
      else toast('Could not sync. See the status at the top.');
    } catch (error) {
      toast(error.message);
    }
    e.target.disabled = false;
  };
  return [
    h('h3', {}, 'Your lessons'),
    h('section', { class: 'panel' },
      connection
        ? h('p', {}, `${count} from `, h('code', {}, FOLDER), ' in ', h('strong', {}, connection.repo), '.')
        : h('p', {}, `${count} on this device. Connect your private data repository to bring in the files in its `, h('code', {}, FOLDER), ' folder.'),
      problems.length ? h('div', { class: 'problems' }, h('strong', {}, `${plural(problems.length, 'file')} could not be read`),
        ...problems.map((x) => h('p', {}, h('code', {}, x.path), ` ${x.errors[0]}`))) : null,
      h('div', { class: 'stack' },
        connection ? button('Check for new lessons', check, 'primary') : scheduler ? button('Connect GitHub', () => $('#sync').click(), 'primary') : null,
        connection && scheduler ? button('Sync and GitHub connection', () => $('#sync').click()) : null,
        button('Copy what to ask your AI', () => copy(askForLesson())))),
    h('h3', {}, 'Marking'),
    h('section', { class: 'panel' },
      h('p', {}, 'Hold a word while reading, drag to what you want, then pick a tag.'),
      h('div', { class: 'stack' }, button('Edit tags', editTags))),
    h('h3', {}, 'Review'),
    h('section', { class: 'panel' },
      number('retention', 'Aim to remember', 0.8, 0.97, 0.01, (v) => `${Math.round(v * 100)}%`),
      h('p', { class: 'muted' }, 'Higher means shorter gaps and more reviews.'),
      number('newPerDay', 'New cards a day', 0, 30, 1),
      number('maxPerDay', 'Most cards a day', 10, 200, 5)),
  ];
}
