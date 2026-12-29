// The shell: the list of games and the screen of the one that is open. It needs
// only a store and a pool (see app.js), so it can also run on a try-out page.
import { h } from './lib/ui.js';
import { mountCribbage } from './games/cribbage/ui.js';
import { mountKingsCribbage } from './games/kings-cribbage/ui.js';
import { mountHoldem } from './games/holdem/ui.js';
import { mountTripoly } from './games/tripoly/ui.js';
import { mountFarkle } from './games/farkle/ui.js';
import { mountCatan } from './games/catan/ui.js';
import { mountWingspan } from './games/wingspan/ui.js';
import { tallyOf, tallyText, pathOf } from './games/shared/practice.js';

export const LIBRARY = [
  { id: 'cribbage', name: 'Cribbage', blurb: 'A two-player card race to 121 points. What to throw and what to play.', mount: mountCribbage },
  { id: 'kings-cribbage', name: 'Kings Cribbage', blurb: 'Cribbage scoring with tiles on a board. Find the best turn.', mount: mountKingsCribbage },
  { id: 'tripoly', name: 'Tripoly', blurb: 'Chips, poker and a race to shed your cards, all in one deal.', mount: mountTripoly },
  { id: 'holdem', name: 'Texas Hold’em', blurb: 'Poker: guess your chance to win, and when a call pays.', mount: mountHoldem },
  { id: 'farkle', name: 'Farkle', blurb: 'Six dice: what to set aside, and when to stop rolling.', mount: mountFarkle },
  { id: 'catan', name: 'Catan', blurb: 'Where to settle, and how long until you can build.', mount: mountCatan },
  { id: 'wingspan', name: 'Wingspan', blurb: 'Points now or power later, and what the feeder will give.', mount: mountWingspan },
];

export function mountApp({ store, pool, keepStorage = () => {} }) {
  const $ = (sel) => document.querySelector(sel);
  const main = $('#main');
  let leave = null;

  const fromHash = () => LIBRARY.find((g) => g.mount && location.hash === `#${g.id}`);

  function render(game) {
    leave?.();
    leave = null;
    main.replaceChildren();
    $('#back').hidden = !game;
    $('#title').textContent = game ? game.name : 'Board Game Simulator';
    $('#subtitle').textContent = game ? '' : 'Play it thousands of times, see what works';
    if (game) {
      leave = game.mount({ root: main, store, pool, keepStorage });
    } else {
      // Someone new has one obvious thing to do.
      const begun = LIBRARY.some((g) => Object.keys(pathOf(store, g.id === 'cribbage' ? 'cribbage-throw' : g.id).levels).length);
      if (!begun) main.append(h('button', { type: 'button', class: 'primary wide', id: 'start', onclick: () => open(LIBRARY[0]) }, 'New here? Start with cribbage'));
      main.append(h('ul', { class: 'games' }, ...LIBRARY.map((g) => h('li', {},
        h('button', { type: 'button', class: 'game', 'data-game': g.id, disabled: !g.mount, onclick: () => open(g) },
          h('b', {}, g.name), h('span', {}, g.blurb),
          tallyText(tallyOf(store, g.id)) ? h('span', { class: 'tally' }, tallyText(tallyOf(store, g.id))) : null)))));
    }
    scrollTo(0, 0);
  }

  function open(game) {
    try {
      history.pushState({ inApp: true }, '', `#${game.id}`);
    } catch { /* a sandboxed try-out page has no history */ }
    render(game);
  }

  $('#back').addEventListener('click', () => {
    if (history.state?.inApp) return history.back();
    try {
      history.replaceState(null, '', location.pathname + location.search);
    } catch { /* as above */ }
    render(null);
  });
  addEventListener('popstate', () => {
    for (const d of document.querySelectorAll('dialog[open]')) d.close();
    render(fromHash());
  });
  render(fromHash());
}
