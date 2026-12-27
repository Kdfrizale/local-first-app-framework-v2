// The shell: a few pages behind one header. It needs only a store, so it also
// runs on a try-out page.
import { h, toast } from './lib/ui.js';
import LEVELS from './data/levels.js';
import { openCode } from './core/code.js';
import { WARMUP } from './core/coach.js';
import { compile } from './core/rules.js';
import { solve } from './core/solver.js';
import { homePage, lobbyPage, joinPage, helpSheet } from './ui/pages.js';
import { playPage } from './ui/play.js';
import { makePage } from './ui/make.js';
import { share } from './ui/sheet.js';
import { storySheet } from './ui/story.js';

export function mountApp({ store, keepStorage = () => {} }) {
  const $ = (sel) => document.querySelector(sel);
  const main = $('#main');
  const memory = new Map();
  const games = new Map(); // codes already opened, so a surprise is built once
  let leaving = new AbortController();
  let route = location.hash.slice(1);

  const local = {
    read(key) {
      try {
        return JSON.parse(localStorage.getItem(key));
      } catch {
        return null;
      }
    },
    write(key, value) {
      try {
        if (value === null) localStorage.removeItem(key);
        else localStorage.setItem(key, JSON.stringify(value));
      } catch { /* private mode: the half-drawn route is simply not kept */ }
    },
  };
  const open = (code) => {
    if (!games.has(code)) {
      const game = openCode(code, LEVELS);
      if (!game) return null;
      games.set(code, game);
    }
    return games.get(code);
  };

  const ctx = {
    store, toast, levels: LEVELS,
    help: () => helpSheet(ctx),
    seen: () => local.read('two-maps:seen') ?? [],
    see: (types) => local.write('two-maps:seen', [...new Set([...(local.read('two-maps:seen') ?? []), ...types])]),
    share: (code) => share(code, toast),
    remember: (key, make) => memory.get(key) ?? memory.set(key, make()).get(key),
    // A route in progress survives switching apps to talk to each other.
    session: (code) => memory.get(`s:${code}`) ?? local.read(`two-maps:session:${code}`) ?? {},
    keepSession(code, value) {
      if (value) memory.set(`s:${code}`, value);
      else memory.delete(`s:${code}`);
      local.write(`two-maps:session:${code}`, value);
    },
    solved: () => Object.fromEntries(store.all('solved').map((r) => [r.id, r])),
    par: (puzzle) => solve(compile(puzzle))?.length ?? puzzle.budget,
    async save(collection, id, values) {
      if (store.has(collection, id)) await store.update(collection, id, values);
      else await store.insert(collection, { id, ...values });
      keepStorage();
    },
    async record(code, { stars, steps, title }) {
      const old = store.get('solved', code);
      await ctx.save('solved', code, { title, stars: Math.max(stars, old?.stars ?? 0), steps: Math.min(steps, old?.steps ?? 99) });
    },
    async drop(id) {
      await store.remove('made', id);
      render(true);
      toast('Room deleted', 'Undo', async () => {
        await store.restore('made', id);
        render(true);
      });
    },
    played: (code) => local.write('two-maps:last', code),
    last: () => local.read('two-maps:last'),
    next(code) {
      const i = LEVELS.findIndex((l) => l.id === code);
      return i >= 0 ? LEVELS[i + 1]?.id : undefined;
    },
    go(next) {
      try {
        history.pushState({ from: route }, '', `#${next}`);
      } catch { /* a sandboxed try-out page has no history */ }
      route = next;
      render();
    },
    get signal() {
      return leaving.signal;
    },
  };

  function render(stay = false) {
    const at = stay ? scrollY : 0;
    leaving.abort();
    leaving = new AbortController();
    for (const d of document.querySelectorAll('dialog[open]')) d.close();
    const [page, code, mode] = route.split('/');
    let title = 'Two maps';
    let parent = null;
    let menu = ctx.help;
    let content;
    if ((page === 'level' || page === 'play') && open(code)) {
      const game = open(code);
      title = game.title;
      if (page === 'play' && ['0', '1', 'pass'].includes(mode)) {
        parent = `level/${code}`;
        const play = playPage(ctx, game, mode);
        content = [play.el];
        menu = play.menu;
      } else {
        parent = '';
        content = lobbyPage(ctx, game);
      }
    } else if (page === 'warmup') {
      title = WARMUP.title;
      parent = '';
      const play = playPage(ctx, WARMUP, '0');
      content = [play.el];
    } else if (page === 'join') {
      title = 'Join';
      parent = '';
      content = joinPage(ctx);
    } else if (page === 'make') {
      title = 'Draw a room';
      parent = '';
      content = makePage(ctx);
    } else content = homePage(ctx);
    main.replaceChildren(...content.filter(Boolean));
    document.body.dataset.page = page === 'warmup' ? 'play' : content.length === 1 && page === 'play' ? 'play' : page || 'home';
    $('#title').textContent = title;
    $('#back').hidden = parent === null;
    $('#back').dataset.to = parent ?? '';
    $('#menu').onclick = menu;
    scrollTo(0, at);
  }

  $('#back').addEventListener('click', () => {
    const to = $('#back').dataset.to;
    // Step back when that is where we came from, so Android's back button agrees.
    if (history.state && history.state.from === to) history.back();
    else ctx.go(to);
  });
  addEventListener('popstate', () => {
    route = location.hash.slice(1);
    render();
  });
  store.subscribe(({ source }) => source !== 'local' && !route && render(true));
  // The very first visit opens on a map, not on a menu or a page of rules.
  if (!local.read('two-maps:welcomed')) {
    local.write('two-maps:welcomed', true);
    if (!route) route = 'warmup';
  }
  render();
  // The story, once, over whatever is on screen. One tap puts it away.
  if (!local.read('two-maps:story')) storySheet(() => local.write('two-maps:story', true));
}
