// Lessons: predict, run the experiment, see why, use it.

import { h, units, duration, percent, card, lineChart, working, fill } from './kit.js';
import { LESSONS, NO_HEAT } from '../data/lessons.js';

const show = (value, kind) => {
  if (kind === 'temp') return units.temp(value);
  if (kind === 'delta') return units.delta(value);
  if (kind === 'time') return duration(value);
  if (kind === 'pct') return percent(value);
  if (kind === 'len') return value > 1 ? (units.metric ? `${value.toFixed(1)} m` : `${(value * 3.281).toFixed(0)} ft`) : units.length(value);
  return String(value);
};

export function mountLearn({ root, state, store, go }) {
  // The cookie course keeps its own steps in the same collection.
  const progress = () => new Map(store.all('progress').filter((p) => LESSONS.some((l) => l.id === p.id)).map((p) => [p.id, p]));
  const list = h('div', {});
  root.append(list);

  function drawList() {
    const done = progress();
    const groups = [...new Set(LESSONS.map((l) => l.group))];
    fill(list,
      done.size ? null : card('New here?',
        h('p', {}, 'This is a kitchen you can see inside. Guess what will happen in a lesson below, or go straight to cooking.'),
        h('div', { class: 'actions' },
          h('button', { type: 'button', class: 'primary', onclick: () => open(LESSONS[0]) }, 'Try a first guess'),
          h('button', { type: 'button', onclick: () => go('bench') }, 'Cook something'))),
      h('p', { class: 'intro' }, `Each lesson asks you to guess, then runs the experiment. ${done.size} of ${LESSONS.length} tried.`),
      h('div', { class: 'columns' }, ...groups.map((g) => card(g, h('ul', { class: 'lesson-list' }, ...LESSONS.filter((l) => l.group === g).map((l) => h('li', {},
        h('button', { type: 'button', onclick: () => open(l) },
          h('b', {}, done.has(l.id) ? l.title : l.ask),
          h('span', { class: 'muted' }, done.has(l.id) ? (done.get(l.id).right ? 'You called it' : 'Surprised you') : 'Not tried')))))),
      ),
      card('Cooking without heat', ...NO_HEAT.map((n) => h('div', {}, h('h3', {}, n.title), h('p', {}, n.text))))));
  }

  function open(lesson) {
    state.lesson = lesson.id;
    const out = h('div', { class: 'results' });
    let picked = null;
    const buttons = lesson.choices.map((c, i) => h('button', { type: 'button', class: 'choice', onclick: () => answer(i) }, c));

    function answer(i) {
      if (picked != null) return;
      picked = i;
      buttons[i].setAttribute('aria-pressed', 'true');
      working(out, () => {
        const result = lesson.run();
        const right = i === result.answer;
        buttons[result.answer].classList.add('right');
        const values = { right, at: Date.now() };
        if (store.has('progress', lesson.id)) store.update('progress', lesson.id, values);
        else store.insert('progress', { id: lesson.id, ...values });
        const most = Math.max(...result.bars.map((b) => Math.abs(b[1])), 1e-9);
        fill(out,
          card(right ? 'You called it' : 'Not what you guessed',
            h('h3', {}, lesson.title),
            h('dl', { class: 'result-bars' }, ...result.bars.flatMap(([label, value, kind]) => {
              const bar = h('i', {});
              bar.style.width = `${Math.max((Math.abs(value) / (result.bars.every((b) => b[2] === kind) ? most : Math.max(...result.bars.filter((b) => b[2] === kind).map((b) => Math.abs(b[1])), 1e-9))) * 100, 1)}%`;
              return [h('dt', {}, label), h('dd', {}, h('span', { class: 'track' }, bar), h('b', {}, show(value, kind)))];
            })),
            h('p', {}, lesson.idea),
            h('p', {}, lesson.why),
            h('p', {}, h('b', {}, 'In your kitchen: '), lesson.kitchen),
            lesson.real ? h('p', {}, h('b', {}, 'In the real world: '), lesson.real) : null),
          result.series ? card('What the experiment saw', lineChart({
            label: 'Temperature over time in the experiment',
            series: result.series.map((s, j) => ({ name: s.name, cls: j ? 'hot' : 'core', points: s.points })),
            xFormat: duration, yFormat: (v) => units.temp(v),
          })) : null,
          h('div', { class: 'actions' },
            lesson.bench ? h('button', { type: 'button', onclick: () => go('bench', lesson.bench) }, 'Play with this on the bench') : null,
            lesson.id === 'cookie' ? h('button', { type: 'button', onclick: () => go('cookie') }, 'Try it on the cookie bench') : null,
            h('button', { type: 'button', class: 'primary', onclick: () => open(LESSONS[(LESSONS.indexOf(lesson) + 1) % LESSONS.length]) }, 'Next lesson')));
        out.scrollIntoView({ behavior: 'smooth' });
      });
    }

    list.replaceChildren(
      h('button', { type: 'button', class: 'quiet', onclick: () => { state.lesson = null; drawList(); } }, '‹ All lessons'),
      card(lesson.ask, h('p', { class: 'question' }, lesson.question), h('div', { class: 'choices' }, ...buttons)),
      out);
    scrollTo(0, 0);
  }

  const current = LESSONS.find((l) => l.id === state.lesson);
  if (current) open(current);
  else drawList();
}
