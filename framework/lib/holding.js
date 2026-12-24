// Do you have it? Kept apart from everything else about a thing (read, rating,
// tags, notes), so any collection can have a wish list. Two plain fields:
//
//   owned   false when you do not have it (missing means you do)
//   wished  true when you want to get it
//
// which make three states, 'own', 'want' and 'none'. Each app names them:
//   createHolding(store, 'gear', { own: 'Have', want: 'Shopping list', none: 'Gave away' })

import { h } from './ui.js';

export const STATES = ['own', 'want', 'none'];
export const holdingOf = (item) => (item.owned !== false ? 'own' : item.wished ? 'want' : 'none');
/** The fields to write (on insert or update) to put something in a state. */
export const holdingValues = (state) => ({ owned: state === 'own', wished: state === 'want' });

export function createHolding(store, collection, labels) {
  return {
    states: STATES,
    labels,
    of: holdingOf,
    values: holdingValues,
    set: (id, state) => store.update(collection, id, holdingValues(state)),

    /** Move many items in one write. Resolves to how many moved, and how to undo it. */
    async move(items, state) {
      const moving = items.filter((item) => holdingOf(item) !== state);
      const before = moving.map((item) => ({ id: item.id, values: holdingValues(holdingOf(item)) }));
      await store.writeMany(collection, moving.map(({ id }) => ({ id, values: holdingValues(state) })));
      return { count: moving.length, undo: () => store.writeMany(collection, before) };
    },

    /** Fill `box` with the three choices for one item, for an editor. */
    picker(box, item, onPick = () => {}) {
      box.replaceChildren(...STATES.map((state) =>
        h('button', { type: 'button', class: 'chip', 'aria-pressed': String(holdingOf(item) === state), onclick: async () => {
          const before = holdingOf(item);
          if (before === state) return;
          await store.update(collection, item.id, holdingValues(state));
          onPick(state, before);
        } }, labels[state])));
    },
  };
}
