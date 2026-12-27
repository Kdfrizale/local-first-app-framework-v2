// The shell: the benches as tabs. It needs only a store, so it can also run on
// a try-out page.

import { h } from './lib/ui.js';
import { units, toast } from './ui/kit.js';
import { mountBench, planFromPreset } from './ui/bench.js';
import { mountCookie } from './ui/cookie.js';
import { mountBread } from './ui/bread.js';
import { mountSugar, mountSoup } from './ui/sugar.js';
import { mountLearn } from './ui/learn.js';
import { mountNotebook } from './ui/notebook.js';
import { mountAccuracy } from './ui/accuracy.js';
import { withOrders } from './ui/orders.js';

export const TABS = [
  ['cookie', 'Cookies', mountCookie],
  ['bench', 'Bench', mountBench],
  ['bread', 'Bread', withOrders('bread', mountBread)],
  ['sugar', 'Sugar', withOrders('sugar', mountSugar)],
  ['soup', 'Soup', withOrders('soup', mountSoup)],
  ['learn', 'Lessons', mountLearn],
  ['notebook', 'Notebook', mountNotebook],
  ['accuracy', 'Accuracy', mountAccuracy],
];

export function mountApp({ store, keepStorage = () => {} }) {
  const main = document.querySelector('#main');
  const nav = document.querySelector('#tabs');
  const unitButton = document.querySelector('#units');
  const state = {};
  let current = null;
  let leave = null;

  try {
    units.metric = localStorage.getItem('cooking-lab-units') === 'metric';
  } catch { /* storage may be blocked */ }

  async function save({ kind, title, input, lines }) {
    await store.insert('runs', { kind, title, input: JSON.stringify(input), lines: lines.join('\n'), note: '', created: Date.now() });
    keepStorage();
    toast('Saved to your notebook');
  }

  function show(id) {
    const tab = TABS.find((t) => t[0] === id) ?? TABS[0];
    leave?.();
    current = tab[0];
    for (const b of nav.children) {
      const on = b.dataset.tab === current;
      b.setAttribute('aria-current', on ? 'page' : 'false');
      if (on) b.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
    const root = h('div', {});
    main.replaceChildren(root);
    leave = tab[2]({ root, state, store, save, go }) ?? null;
    scrollTo(0, 0);
  }

  /** Jump to a tab, optionally loading something into it. */
  function go(id, payload) {
    if (id === 'bench' && payload) {
      state.bench = { plan: typeof payload === 'string' ? planFromPreset(payload) : payload, mode: 'food', kept: null, guess: null, mission: 'free' };
    }
    if (id === 'cookie' && payload) state.cookie = { recipe: payload, view: 'bench' };
    if (id === 'bread' && payload) state.bread = { recipe: payload, kept: null };
    if (id === 'sugar' && payload) state.sugar = payload;
    if (id === 'soup' && payload) state.soup = payload;
    // A saved or suggested recipe opens on the free bench.
    if (payload && ['bread', 'sugar', 'soup'].includes(id)) state[`view-${id}`] = 'free';
    try {
      history.replaceState(null, '', `#${id}`);
    } catch { /* a sandboxed try-out page */ }
    show(id);
  }

  // On a phone these two leave the tab row for a line under the page.
  const more = h('footer', { class: 'more-links' },
    h('button', { type: 'button', class: 'quiet', onclick: () => go('notebook') }, 'Notebook'),
    h('button', { type: 'button', class: 'quiet', onclick: () => go('accuracy') }, 'How accurate is this?'));
  main.after(more);

  nav.replaceChildren(...TABS.map(([id, name]) => h('button', { type: 'button', 'data-tab': id, onclick: () => go(id) }, name)));
  const label = () => (unitButton.textContent = units.metric ? '°C · cm' : '°F · in');
  unitButton.addEventListener('click', () => {
    units.metric = !units.metric;
    try {
      localStorage.setItem('cooking-lab-units', units.metric ? 'metric' : 'us');
    } catch { /* as above */ }
    label();
    show(current);
  });
  label();
  addEventListener('hashchange', () => {
    const id = location.hash.slice(1);
    if (id && id !== current && TABS.some((t) => t[0] === id)) show(id);
  });
  // Open on the thing itself.
  show(location.hash.slice(1) || 'cookie');
}
