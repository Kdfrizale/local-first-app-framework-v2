// Home, the "which map are you?" page, the code box and the help sheet.
import { h } from '../lib/ui.js';
import { CHAPTERS } from '../core/recipes.js';
import { openCode, surprise } from '../core/code.js';
import { icon, makeBoard, SIDE, RULES } from './draw.js';
import { viewOf } from '../core/prove.js';
import { compile, startState } from '../core/rules.js';
import { sheet } from './sheet.js';
import { climbArt, storySheet, finaleSheet } from './story.js';

const stars = (n) => h('span', { class: 'stars', 'aria-label': `${n} of 3 stars` }, '★'.repeat(n) + '☆'.repeat(3 - n));

export function helpSheet(ctx) {
  const d = sheet(
    'How to play',
    h('header', {}, h('h2', { tabindex: -1 }, 'How to play'), h('button', { type: 'button', class: 'quiet', onclick: () => d.close() }, 'Close')),
    h('button', { type: 'button', class: 'tonal', onclick: () => { d.close(); ctx.go('warmup'); } }, 'Try the one-minute warm-up'),
    h('button', { type: 'button', class: 'tonal', onclick: () => { d.close(); storySheet(); } }, 'The story'),
    h('p', {}, 'Two partners, one dungeon, a lantern broken in two. Each half shows things the other does not. Walk your two explorers to the stairs together.'),
    h('ol', { class: 'steps' },
      h('li', {}, 'Open the same room on both phones and pick different colours. Or share one phone.'),
      h('li', {}, 'Do not show each other your screen. Say what you see.'),
      h('li', {}, 'Drag or tap to draw a route. “Mark what you hear” puts your partner’s words on your map.'),
      h('li', {}, 'Agree the route, then set out. If it fails, only the player whose map holds the cause sees why.'),
    ),
    h('p', { class: 'muted' }, 'A step limit caps how long a route can be. Stars: reach the stairs, do it on the first expedition, and do it in as few steps as possible.'),
    h('ul', { class: 'rules' }, h('li', {}, icon('us'), h('span', {}, 'You two. You steer them together.')), h('li', {}, icon('chest'), h('span', {}, 'The lit stairs are the way up. Reach them.')), ...Object.entries(RULES).map(([t, text]) => h('li', {}, icon(t, 0), h('span', {}, text)))),
    h('p', { class: 'muted' }, 'A search checks that neither map alone tells a winning route. It cannot stop peeking or learning by trial and error. Whether it makes you a clearer talker has not been tested.'),
  );
}

/** Two little maps side by side, drawn from an early room. */
function emblem(puzzle) {
  return h('div', { class: 'hero-art', 'aria-hidden': 'true' }, ...[0, 1].map((who) => {
    const board = makeBoard({ w: puzzle.w, h: puzzle.h, labels: false });
    const view = viewOf(puzzle, who);
    board.draw({ items: view.items, state: startState(compile(view)) });
    board.move(puzzle.start, true);
    return h('div', { class: `mini mine-${SIDE[who].toLowerCase()}` }, board.el);
  }));
}

export function homePage(ctx) {
  const solved = ctx.solved();
  // Carry on from the temple played last, wherever it was.
  const at = ctx.levels.findIndex((l) => l.id === ctx.last());
  const next = [...ctx.levels.slice(at + 1), ...ctx.levels].find((l) => !solved[l.id]) ?? null;
  const total = ctx.levels.reduce((n, l) => n + (solved[l.id]?.stars ?? 0), 0);
  const cleared = CHAPTERS.map((chapter) => ctx.levels.every((l) => l.chapter !== chapter.id || solved[l.id]));
  const here = Math.max(0, CHAPTERS.findIndex((chapter) => chapter.id === next?.chapter));
  const mine = ctx.store.all('made');
  return [
    h('section', { class: 'hero-card' },
      emblem(ctx.levels[2].puzzle),
      h('div', {},
        h('p', { class: 'tagline' }, 'Neither of you can see the whole dungeon.'),
        h('p', { class: 'muted' }, 'You each hold half a lantern. Talk your way up to the sun.'),
      ),
      next ? h('button', { type: 'button', class: 'primary', onclick: () => ctx.go(`level/${next.id}`) }, `${Object.keys(solved).length ? 'Continue' : 'Start'} · room ${next.id}`) : h('p', {}, 'You made it out. Now draw a room for each other.'),
      h('div', { class: 'row3' },
        h('button', { type: 'button', class: 'tonal', onclick: () => ctx.go('join') }, 'Enter a code'),
        h('button', { type: 'button', class: 'tonal', onclick: () => surpriseSheet(ctx) }, 'Surprise'),
        h('button', { type: 'button', class: 'tonal', onclick: () => ctx.go('make') }, 'Draw one'),
      ),
    ),
    h('section', { class: 'tower' },
      climbArt(cleared, here),
      h('p', { class: 'progress muted' }, `${cleared.every(Boolean) ? 'You are out' : `Floor ${here + 1} of ${CHAPTERS.length}`} · ${total} of ${ctx.levels.length * 3} stars`),
      cleared.every(Boolean) ? h('button', { type: 'button', class: 'tonal', onclick: () => finaleSheet() }, 'See the ending again') : false),
    // The chapter being played is open; the rest are one line each.
    ...CHAPTERS.map((chapter, c) => {
      const temples = ctx.levels.filter((l) => l.chapter === chapter.id);
      const earned = temples.reduce((n, l) => n + (solved[l.id]?.stars ?? 0), 0);
      return h('details', { class: 'chapter', open: chapter.id === (next?.chapter ?? CHAPTERS.at(-1).id) },
        h('summary', {}, h('h2', {}, `Floor ${c + 1} · ${chapter.name}`), h('span', { class: 'muted' }, `★ ${earned}/${temples.length * 3}`)),
        h('p', { class: 'muted' }, chapter.lesson),
        h('div', { class: 'tiles' }, ...temples.map((l, i) =>
          h('button', { type: 'button', class: `tile-level${solved[l.id] ? ' done' : ''}`, 'aria-label': `Room ${l.id}`, onclick: () => ctx.go(`level/${l.id}`) },
            h('b', {}, String(i + 1)), stars(solved[l.id]?.stars ?? 0)))));
    }),
    mine.length ? h('section', { class: 'chapter' }, h('h2', {}, 'Your own rooms'),
      h('ul', { class: 'list' }, ...mine.map((m) => h('li', {},
        h('button', { type: 'button', class: 'body', onclick: () => ctx.go(`level/${m.code}`) }, h('span', { class: 'title' }, m.name)),
        h('button', { type: 'button', class: 'quiet', 'aria-label': `Delete ${m.name}`, onclick: () => ctx.drop(m.id) }, 'Delete'))))) : false,
  ];
}

function surpriseSheet(ctx) {
  let chapter = 0;
  let level = 1;
  const chips = (label, names, current, set) => {
    const box = h('div', { class: 'chips', role: 'group', 'aria-label': label }, ...names.map((name, i) =>
      h('button', { type: 'button', class: 'chip', 'aria-pressed': String(i === current), onclick: (e) => {
        set(i);
        for (const b of box.children) b.setAttribute('aria-pressed', String(b === e.currentTarget));
      } }, name)));
    return box;
  };
  const make = h('button', { type: 'button', class: 'primary', onclick: () => {
    make.disabled = true;
    make.textContent = 'Digging…';
    setTimeout(() => {
      const made = surprise(chapter, level);
      d.close();
      if (made) ctx.go(`level/${made.code}`);
      else ctx.toast('No luck this time. Try again.');
    }, 30);
  } }, 'Make a new room');
  const d = sheet(
    'Surprise room',
    h('header', {}, h('h2', { tabindex: -1 }, 'Surprise room'), h('button', { type: 'button', class: 'quiet', onclick: () => d.close() }, 'Close')),
    h('h3', {}, 'What is in it'),
    chips('What is in it', CHAPTERS.map((c) => c.name), chapter, (i) => (chapter = i)),
    h('h3', {}, 'How hard'),
    chips('How hard', ['Gentle', 'Fair', 'Hard', 'Fiendish'], level, (i) => (level = i)),
    make,
    h('p', { class: 'muted' }, 'You get a short code. The other phone builds the very same room from it.'),
  );
}

export function lobbyPage(ctx, game) {
  const chapter = CHAPTERS.find((c) => c.id === game.level?.chapter);
  const start = (mode) => ctx.go(`play/${game.code}/${mode}`);
  return [
    chapter ? h('p', { class: 'floor' }, `Floor ${CHAPTERS.indexOf(chapter) + 1} of ${CHAPTERS.length}. ${chapter.story}`) : false,
    chapter ? h('p', { class: 'lesson' }, chapter.lesson) : false,
    h('h2', {}, 'Which map are you?'),
    h('div', { class: 'sides' }, ...SIDE.map((name, who) =>
      h('button', { type: 'button', class: `side-card ${name.toLowerCase()}`, onclick: () => start(who) }, icon('hero', who), h('b', {}, name), h('span', {}, who && game.puzzle.turn ? 'This map is turned' : 'My own phone')))),
    h('button', { type: 'button', class: 'tonal wide', onclick: () => start('pass') }, 'One phone: pass it between us'),
    h('div', { class: 'card codecard' },
      h('h3', {}, 'Room code'),
      h('p', { class: `code${game.code.length > 10 ? ' long' : ''}` }, game.code),
      h('p', { class: 'muted' }, 'Your partner opens Two maps, taps “Enter a code” and picks the other colour.'),
      h('button', { type: 'button', class: 'tonal', onclick: () => ctx.share(game.code) }, 'Share the code'),
    ),
  ];
}

export function joinPage(ctx) {
  const box = h('input', { id: 'code', autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', enterkeyhint: 'go', placeholder: '3-2 or R32-K7QM', 'aria-label': 'Room code' });
  const error = h('p', { class: 'error', role: 'alert' });
  return [
    h('h2', {}, 'Enter your partner’s code'),
    h('form', { class: 'joinform', onsubmit: (e) => {
      e.preventDefault();
      const game = openCode(box.value, ctx.levels);
      if (!game) error.textContent = 'That code did not open a room. Check it letter by letter.';
      else ctx.go(`level/${game.code}`);
    } }, box, error, h('button', { type: 'submit', class: 'primary' }, 'Open')),
  ];
}
