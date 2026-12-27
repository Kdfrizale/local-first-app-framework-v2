// The shell: three tabs and the pages under them. It needs only a store and the
// language data, so it can also run on a try-out page.
import { h, toast } from './lib/ui.js';
import { makeScorer, makeSpacer } from './core/letters.js';
import INTERCEPTS from './data/intercepts.js';
import { roomList, roomPage, ROOMS } from './ui/rooms.js';
import { workshop } from './ui/workshop.js';
import { interceptList, interceptPage, studyPage } from './ui/intercepts.js';

const TABS = [['rooms', 'Ciphers'], ['workshop', 'Workshop'], ['intercepts', 'Challenges']];
const LISTS = new Set(['rooms', 'intercepts', 'workshop']); // these keep your place

export function mountApp({ store, quad, words, keepStorage = () => {} }) {
  const $ = (sel) => document.querySelector(sel);
  const main = $('#main');
  const scorer = makeScorer(quad);
  const space = makeSpacer(words.split('\n'));
  scorer.words = space.cost;
  const memory = new Map(); // half-finished work, kept while the app is open
  let leaving = new AbortController();
  let route = location.hash.slice(1) || 'rooms';

  const ctx = {
    store, scorer, space, memory, intercepts: INTERCEPTS, toast,
    remember: (key, make) => memory.get(key) ?? memory.set(key, make()).get(key),
    async save(collection, id, values) {
      if (id && store.has(collection, id)) await store.update(collection, id, values);
      else await store.insert(collection, id ? { id, ...values } : values);
      keepStorage();
    },
    go(next) {
      keepPlace();
      try {
        history.pushState({ from: route }, '', `#${next}`);
      } catch { /* a sandboxed try-out page has no history */ }
      route = next;
      render();
    },
    render: () => render(true),
    get signal() {
      return leaving.signal;
    },
  };

  const places = new Map(); // how far down each list page was
  const keepPlace = () => LISTS.has(route) && places.set(route, scrollY);
  try {
    history.scrollRestoration = 'manual';
  } catch { /* as above */ }

  function render(stay = false) {
    const at = stay ? scrollY : LISTS.has(route) ? places.get(route) ?? 0 : 0;
    leaving.abort(); // stops any codebreaker still running for the last page
    leaving = new AbortController();
    const [page, id] = route.split('/');
    let title = 'Cipher Room';
    let tab = 'rooms';
    let parent = null;
    let content;
    if (page === 'room') {
      content = roomPage(ctx, id);
      title = ROOMS.find((r) => r.id === id)?.title ?? title;
      parent = 'rooms';
    } else if (page === 'workshop') {
      content = workshop(ctx);
      title = 'Workshop';
      tab = 'workshop';
    } else if (page === 'intercepts') {
      content = interceptList(ctx);
      title = 'Challenges';
      tab = 'intercepts';
    } else if (page === 'intercept' || page === 'study') {
      content = page === 'study' ? studyPage(ctx) : interceptPage(ctx, id);
      title = page === 'study' ? 'Your intercept' : INTERCEPTS.find((c) => c.id === id)?.title ?? 'From a friend';
      tab = 'intercepts';
      parent = 'intercepts';
    } else content = roomList(ctx);
    main.replaceChildren(...content.filter(Boolean));
    $('#title').textContent = title;
    $('#back').hidden = !parent;
    $('#back').dataset.to = parent ?? '';
    $('#tabs').replaceChildren(...TABS.map(([key, label]) => h('button', { type: 'button', 'aria-current': key === tab ? 'page' : false, onclick: () => ctx.go(key) }, label)));
    scrollTo(0, at);
  }

  $('#back').addEventListener('click', () => {
    const to = $('#back').dataset.to || 'rooms';
    // Step back when that is where we came from, so Android's back button agrees.
    if (history.state?.from === to) history.back();
    else ctx.go(to);
  });
  addEventListener('popstate', () => {
    for (const d of document.querySelectorAll('dialog[open]')) d.close();
    keepPlace();
    route = location.hash.slice(1) || 'rooms';
    render();
  });
  // Stars that arrive from another device show up on the list.
  store.subscribe(({ source }) => source !== 'local' && route === 'intercepts' && render(true));
  render();
}
