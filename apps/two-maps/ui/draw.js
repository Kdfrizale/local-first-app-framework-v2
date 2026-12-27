// The maps, drawn as SVG. Glyphs live in a 100 by 100 square.
import { neighbour, patrolLoop } from '../core/rules.js';

const NS = 'http://www.w3.org/2000/svg';

export function s(tag, attrs = {}, ...children) {
  const node = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v != null && v !== false) node.setAttribute(k, v);
  node.append(...children.filter((c) => c != null && c !== false));
  return node;
}
const p = (d, cls) => s('path', { d, class: cls });
const c = (cx, cy, r, cls) => s('circle', { cx, cy, r, class: cls });
const r = (x, y, width, height, rx, cls) => s('rect', { x, y, width, height, rx, class: cls });

// ---- dungeon art ------------------------------------------------------------
// Every piece is painted in the same way: dark outline, light from the top
// left, three tones. `hi`, `mid` and `lo` take the colour of the map the piece
// is on (orange, blue, or plain stone for both). The rest are materials.
const t = (x, y, text, cls) => s('text', { x, y, class: cls }, text);
const o = (d, cls) => p(d, `${cls} o`);
const line = (d, cls, width) => s('path', { d, class: `stroke ${cls}`, 'stroke-width': width });
const dot = (cx, cy, radius, cls) => c(cx, cy, radius, `${cls} o`);
const block = (x, y, width, height, cls, rx = 4) => r(x, y, width, height, rx, `${cls} o`);
const oval = (cx, cy, rx, ry, cls) => s('ellipse', { cx, cy, rx, ry, class: cls });
const shadow = (cx = 50, cy = 88, rx = 40) => oval(cx, cy, rx, 8, 'shadow');
const glint = (x, y, k = 8) => p(`M${x} ${y - k}l${k / 4} ${k * 0.75} ${k * 0.75} ${k / 4}-${k * 0.75} ${k / 4}-${k / 4} ${k * 0.75}-${k / 4}-${k * 0.75}-${k * 0.75}-${k / 4} ${k * 0.75}-${k / 4}z`, 'spark');

/** A sunburst or a crescent, centred on (x, y): the sign a key and its door share. */
const sign = (k, x, y, size) => s('g', { transform: `translate(${x} ${y}) scale(${size / 40})` }, ...(k
  ? [p('M4-18A19 19 0 1 0 18 10 16 16 0 0 1 4-18z', 'ink-dark')]
  : [c(0, 0, 9, 'ink-dark'), p('M0-20l4 9h-8zM0 20l-4-9h8zM-20 0l9-4v8zM20 0l-9 4v-8zM-14-14l9 3-6 6zM14 14l-9-3 6-6zM-14 14l3-9 6 6zM14-14l-3 9-6-6z', 'ink-dark')]));

/** One hooded adventurer, feet at y = 40. */
export const hooded = (x, side) => s('g', { transform: `translate(${x} 0)`, class: side },
  block(-13, 30, 11, 11, 'boot', 4), block(2, 30, 11, 11, 'boot', 4),
  o('M-19 34C-18 6-11-4 0-4S18 6 19 34Q0 40-19 34z', 'mid'),
  p('M2-3C14-1 18 8 19 34Q12 37 6 37 10 14 2-3z', 'lo'),
  line('M-15 19Q0 25 15 19', 'gold-line', 5),
  dot(0, -17, 18, 'mid'), dot(0, -13, 11.5, 'skin'),
  p('M-11-16c3-10 19-10 22 0-7-4-15-4-22 0z', 'lo'),
  c(-4.5, -13, 2.4, 'ink-dark'), c(4.5, -13, 2.4, 'ink-dark'), line('M-4-6q4 3.5 8 0', 'ink-line', 2.2));

const BURNING = { orange: ['flame', 'flame-core'], blue: ['flame-blue', 'flame-core-blue'] };
/** Half of the witch's lantern, broken edge inward, with a flame of its own. */
export const halfLantern = (side) => {
  const [outer, inner] = BURNING[side];
  return s('g', { transform: `translate(${side === 'orange' ? -37 : 37} 12) scale(${side === 'orange' ? 1 : -1} 1)` },
    c(-4, 1, 15, `lamp-glow ${side}`), line('M-4-14q-7-9 1-10', 'ink-line', 3), o('M-11-9H7L1-11 5-15H-7z', 'iron'),
    o('M-11-9H7L-3-4 8 1-2 6 7 10 1 14H-11z', 'glass'), p('M-4-8C3-2 3 5-1 9-4 12-9 10-10 6-11 1-7-2-4-8z', outer), p('M-4 0c4 3 4 7 0 9-4-1-4-5 0-9z', inner), o('M-13 14H1L7 17 0 19H-10z', 'iron'));
};

/** The piece both players steer: the two of you, each holding half the lantern. */
export const pair = () => [oval(0, 33, 46, 16, 'us-light'), oval(0, 34, 43, 13, 'us-ring'), hooded(-16, 'orange'), hooded(16, 'blue'), halfLantern('orange'), halfLantern('blue')];

// Every shape reads without its colour: block wall, spiked hole, ice sheet,
// boulder, sun or moon key and door, lever, portcullis, open treasure chest.
export const GLYPHS = {
  wall: () => [block(2, 3, 96, 94, 'lo', 6),
    block(5, 6, 42, 26, 'mid'), block(49, 6, 46, 26, 'mid'), block(5, 34, 24, 26, 'mid'), block(31, 34, 40, 26, 'mid'), block(73, 34, 22, 26, 'mid'),
    line('M9 11h34M53 11h38M9 39h16M35 39h32M77 39h14', 'hi-line', 4),
    p('M3 63h94v31H3z', 'lo'), line('M3 63h94', 'ink-line', 5), line('M3 79h94M34 64v15M68 64v15M18 80v16M51 80v16M84 80v16', 'ink-line', 3.5)],
  // A square shaft broken into the floor, with rows of iron spikes down in it.
  pit: () => [o('M5 9L32 6 66 9 94 7 92 40 96 92 62 94 30 91 6 94 8 56z', 'mid'), block(15, 18, 70, 66, 'void', 2),
    p('M15 18H85L75 38H25z', 'lo'), p('M15 18L25 38V76L15 84z', 'pit-side'), p('M85 18L75 38V76L85 84z', 'pit-side'), line('M25 38H75', 'ink-line', 3),
    o('M28 59L35 38 42 59zM43 59L50 36 57 59zM58 59L65 38 72 59z', 'iron-light'), o('M20 82L28 57 36 82zM36 82L44 55 52 82zM50 82L58 57 66 82zM65 82L73 55 80 82z', 'iron-light'),
    line('M12 13L32 11 66 14 88 12', 'hi-line', 4)],
  ice: () => [o('M9 14Q30 2 56 7T92 18Q99 40 93 62T84 90Q60 99 36 94T8 84Q1 60 6 40z', 'mid'),
    o('M15 20Q33 11 55 15T85 24Q90 42 85 60T78 82Q58 90 38 86T16 78Q11 60 14 42z', 'ice-sheet'),
    line('M21 44L45 21M22 62L62 24', 'gleam', 8), line('M54 80L78 57', 'gleam', 5),
    line('M52 48l15 9 3 17M67 57l15-6M52 48L34 58l-2 17M34 58l-13-1', 'crack-ice', 3), glint(70, 33, 13)],
  stone: () => [shadow(52, 88, 43), o('M8 70L14 41 32 20 57 9 79 19 93 45 90 73 70 89 32 91z', 'mid'),
    p('M16 43L33 23 56 13 62 34 38 47z', 'hi'), p('M62 34L77 22 90 46 87 72 69 86 58 62z', 'lo'), p('M12 70L38 47 58 62 69 86 33 88z', 'mid'),
    line('M16 43L38 47 62 34 56 13M38 47L58 62 87 72M58 62L69 86M38 47L12 70M62 34L90 46', 'ink-line', 3), line('M24 74l12 3M72 50l8 8', 'ink-line', 2.5)],
  // Sun key: a rayed round bow. Moon key: a crescent bow. The outline says which.
  key: (k) => [shadow(52, 82, 42),
    block(48, 43, 47, 14, 'mid'), block(72, 54, 10, 22, 'mid', 2), block(86, 54, 9, 15, 'mid', 2), line('M52 47h38', 'hi-line', 3),
    ...(k
      ? [o('M16 17C44 8 62 30 60 50S44 92 16 83C36 76 40 64 40 50S36 24 16 17z', 'mid'), line('M28 19Q52 24 54 48', 'hi-line', 4), dot(50, 50, 6, 'gem')]
      : [o('M31 13L39 27 55 26 53 41 66 50 53 59 55 74 39 73 31 87 23 73 7 74 9 59-4 50 9 41 7 26 23 27z', 'mid'), dot(31, 50, 15, 'hi'), dot(31, 50, 6, 'gem')])],
  // A plank door in a stone arch: round for sun, pointed for moon.
  door: (k) => [o(k ? 'M5 97V42C8 24 30 9 50 2C70 9 92 24 95 42V97z' : 'M5 97V48C5 22 25 4 50 4S95 22 95 48V97z', 'mid'),
    line(k ? 'M11 42C15 28 32 16 50 9' : 'M11 46C13 25 30 11 50 11', 'hi-line', 4),
    o(k ? 'M18 97V46C20 33 35 23 50 16C65 23 80 33 82 46V97z' : 'M18 97V50C18 31 32 18 50 18S82 31 82 50V97z', 'wood'),
    line('M34 30V97M50 20V97M66 30V97', 'wood-line', 3), block(17, 75, 66, 9, 'iron', 2), c(24, 79.5, 2.5, 'rivet'), c(76, 79.5, 2.5, 'rivet'),
    dot(50, 47, 22, 'gold'), sign(k, 50, 47, 34)],
  lever: () => [shadow(50, 91, 44), o('M9 92L18 62H82L91 92z', 'mid'), o('M18 62L26 54H74L82 62z', 'hi'), line('M30 78h40', 'ink-line', 3), block(36, 54, 28, 9, 'void', 3),
    line('M50 59L73 24', 'ink-line', 17), line('M50 59L73 24', 'wood-shaft', 9), dot(76, 20, 15, 'mid'), c(71, 15, 4.5, 'spark'), dot(50, 62, 8, 'iron')],
  // Iron bars in a stone arch. Down is shut; drawn up into the arch is open.
  gate: (open) => {
    const bars = open
      ? [line('M30 22v12M43 22v12M57 22v12M70 22v12', 'ink-line', 11), line('M30 22v12M43 22v12M57 22v12M70 22v12', 'iron-bar', 6), o('M25 34h10l-5 13zM38 34h10l-5 13zM52 34h10l-5 13zM65 34h10l-5 13z', 'iron-light'),
        o('M19 97L30 74H70L81 97z', 'light-floor')]
      : [line('M31 20v64M44 20v64M57 20v64M70 20v64M19 42h62M19 66h62', 'ink-line', 12), line('M31 20v64M44 20v64M57 20v64M70 20v64M19 42h62M19 66h62', 'iron-bar', 6),
        o('M26 82h10l-5 15zM39 82h10l-5 15zM52 82h10l-5 15zM65 82h10l-5 15z', 'iron-light')];
    return [block(17, 14, 66, 83, 'void', 2), ...bars, block(3, 22, 17, 75, 'mid', 3), block(80, 22, 17, 75, 'mid', 3),
      o('M3 27C3 10 24 2 50 2S97 10 97 27H80C76 21 65 18 50 18S24 21 20 27z', 'mid'), line('M3 50h17M3 73h17M80 50h17M80 73h17M34 5l3 14M66 5l-3 14', 'ink-line', 3)];
  },
  // The goal: a flight of stairs climbing into a lit doorway (the last one opens
  // on the sky). The item is still called `chest` in saved rooms and codes.
  chest: (k) => [c(70, 26, 34, 'halo'), p('M79 24L60-8H78zM79 24L106-6 108 14zM79 24L38 2 36 22zM79 24L110 34 106 52z', 'ray'),
    shadow(50, 94, 48),
    o('M62 36V19C63 8 70 3 80 3S97 8 98 19V36z', 'rock'), o('M69 36V20C70 13 74 10 80 10S90 13 91 20V36z', k === 'sun' ? 'sky' : 'daylight'),
    ...(k === 'sun' ? [c(80, 22, 6, 'sun')] : []),
    o('M3 95V80H20V66H37V52H54V36H97V95z', 'stair'),
    line('M5 82h13M22 68h13M39 54h13M56 39h39', 'stair-lit', 5.5), line('M20 80v12M37 66v26M54 52v40', 'stair-shade', 3),
    glint(20, 32, 11), glint(46, 16, 7)],
  ghost: () => [c(50, 50, 47, 'aura'), o('M19 92C27 76 23 62 23 45C23 22 35 7 50 7S77 22 77 45C77 62 73 76 81 92C72 85 68 83 62 92C58 83 52 83 49 92C43 83 37 83 32 92C29 86 25 87 19 92z', 'spirit'),
    p('M64 14C74 22 77 33 77 45C77 62 73 76 81 92C74 87 70 85 66 87C62 66 72 38 64 14z', 'mid'),
    oval(39, 42, 7.5, 10, 'ink-dark'), oval(61, 42, 7.5, 10, 'ink-dark'), c(40, 44, 3, 'eye-glow'), c(60, 44, 3, 'eye-glow'), oval(50, 64, 6, 9, 'ink-dark')],
  // Landmarks: things to name a place by. They stop nobody.
  mark: (k) => [
    // a dead tree
    [shadow(50, 90, 34), o('M39 92C44 78 43 66 42 56L20 44 12 26 19 25 26 38 40 44 36 24 27 14 33 9 45 20 48 34 55 16 68 6 72 13 61 24 57 46 74 36 79 18 86 20 82 40 59 59C58 70 59 80 65 92L54 87 50 93 46 87z', 'bark'), line('M50 82V58L46 44', 'bark-line', 4)],
    // a broken watchtower
    [shadow(50, 91, 36), o('M24 92L28 34 23 32V12H35V21H44V10H58V21H65V14H77V32L72 34 76 92z', 'rock'), p('M58 24h12l4 68H56z', 'rock-lo'), line('M29 48h26M27 66h18M52 72h22M44 34v14M36 66v14', 'ink-line', 2.5), o('M41 92V74a9 9 0 0 1 18 0v18z', 'void'), o('M43 52V44a7 7 0 0 1 14 0v8z', 'flame-core')],
    // a clump of cave mushrooms
    [c(46, 46, 40, 'glow-cap'), shadow(50, 91, 40), o('M37 90C40 74 39 60 36 52H56C53 62 53 76 57 90z', 'stem'), o('M8 52C10 10 82 10 84 52Q46 62 8 52z', 'cap'), c(30, 36, 7, 'spot'), c(52, 28, 8, 'spot'), c(68, 42, 6, 'spot'), o('M66 91C68 82 68 78 66 74H78C76 80 76 86 80 91z', 'stem'), o('M55 76C57 54 90 54 92 76Q73 82 55 76z', 'cap'), c(74, 67, 4, 'spot')],
  ][k % 3],
  note: () => [o('M22 18L76 14 80 80 26 86 18 68z', 'parchment'), t(49, 51, '?', 'note-text')],
  hero: (k) => [s('g', { transform: 'translate(50 52) scale(1.1)' }, hooded(0, k ? 'blue' : 'orange'))],
  us: () => [s('g', { transform: 'translate(50 52)' }, ...pair())],
};

export const icon = (name, k, cls = '') => s('svg', { viewBox: '0 0 100 100', class: `glyph ${cls}`, 'aria-hidden': 'true' }, ...GLYPHS[name](k));

export const NAMES = {
  wall: 'Wall', pit: 'Pit', ice: 'Ice', stone: 'Stone', key: 'Key', door: 'Door', lever: 'Lever', gate: 'Gate', chest: 'Stairs', ghost: 'Ghost', mark: 'Landmark', note: 'Note',
};
export const nameOf = (t, k) => (t === 'key' || t === 'door' ? `${k ? 'Moon' : 'Sun'} ${t}` : t === 'mark' ? ['Tree', 'Tower', 'Mushroom'][k % 3] : NAMES[t]);

export const RULES = {
  wall: 'A wall stops the expedition. So does walking off the map.',
  pit: 'A pit ends it.',
  key: 'A key opens the door with the same sign.',
  ice: 'On ice you slide until something stops you, or you leave the ice.',
  stone: 'Walk into a stone to push it. It fills a pit, and slides on ice.',
  lever: 'Stepping on the lever swaps every gate between shut and open.',
  ghost: 'A ghost takes one step each time you do, and is drawn where it will be when your route ends. Touching it ends the expedition.',
};

export const SIDE = ['Orange', 'Blue'];
export const LETTERS = ['N', 'E', 'S', 'W'];
export const squareName = (w, at) => `${'ABCDEFG'[at % w]}${((at / w) | 0) + 1}`;

/** Where a point of the north-up temple lands on a map turned `turn` quarters clockwise. */
export function turned(turn, x, y, w, h) {
  if (turn === 1) return [h - y, x];
  if (turn === 2) return [w - x, h - y];
  if (turn === 3) return [y, w - x];
  return [x, y];
}

// Cracks and pebbles, so the floor is flagstones and not a chessboard.
const FLOOR = ['M18 24l12 9 3 12', 'M70 80l8-9 11 2', '', 'M76 20l-9 13M16 74h6M27 80h4', '', 'M44 10l6 10-4 9', 'M12 56l13-3 8 8'];

/**
 * A board for one puzzle. `draw` repaints it; `move` slides the explorer. Only
 * what is passed in `items` is ever put in the page.
 */
export function makeBoard({ w, h, turn = 0, labels = true, onSquare, last = false }) {
  const sideways = turn % 2 === 1;
  const cols = sideways ? h : w;
  const rows = sideways ? w : h;
  const pad = labels ? 34 : 8;
  const svg = s('svg', { viewBox: `${-pad} ${-pad} ${cols * 100 + pad * 2} ${rows * 100 + pad * 2}`, class: 'board', role: 'img' });
  const ground = s('g');
  const things = s('g');
  const trail = s('g', { class: 'trail' });
  const hero = s('g', { class: 'hero' }, ...pair());
  const marks = s('g');
  const hits = s('g');
  let low = new Set(); // squares where US steps aside so the piece under it shows
  let stood = null;
  const settle = () => {
    if (stood == null) return;
    const [x, y] = centre(stood);
    hero.style.transform = `translate(${x}px, ${y}px)${low.has(stood) ? ' translate(24px, 24px) scale(.62)' : ''}`;
  };
  svg.append(ground, things, trail, marks, hero, hits);

  const centre = (at) => turned(turn, (at % w) + 0.5, ((at / w) | 0) + 0.5, w, h).map((v) => v * 100);
  const corner = (at) => centre(at).map((v) => v - 50);

  for (let at = 0; at < w * h; at++) {
    const [x, y] = corner(at);
    ground.append(r(x + 2, y + 2, 96, 96, 7, ((at % w) + ((at / w) | 0)) % 2 ? 'tile alt' : 'tile'),
      p(`M${x + 6} ${y + 92}V${y + 9}Q${x + 6} ${y + 6} ${x + 9} ${y + 6}H${x + 92}`, 'bevel'), p(FLOOR[(at * 7 + (at % w)) % FLOOR.length], `wear`));
    ground.lastChild.setAttribute('transform', `translate(${x} ${y})`);
    if (onSquare) {
      const hit = s('rect', { x, y, width: 100, height: 100, class: 'hit', 'data-at': at, tabindex: 0, role: 'button', 'aria-label': labels ? `Square ${squareName(w, at)}` : 'Square' });
      hit.addEventListener('click', () => onSquare(at));
      hit.addEventListener('keydown', (e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onSquare(at)));
      hits.append(hit);
    }
  }
  if (labels) {
    const label = (text, x, y) => {
      const [sx, sy] = turned(turn, x, y, w, h);
      ground.append(s('text', { x: sx * 100, y: sy * 100, class: 'coord' }, text));
    };
    for (let x = 0; x < w; x++) label('ABCDEFG'[x], x + 0.5, -0.17);
    for (let y = 0; y < h; y++) label(String(y + 1), -0.17, y + 0.5);
  }

  const place = (at, node, cls = '') => {
    const [x, y] = corner(at);
    return s('g', { transform: `translate(${x} ${y})`, class: cls }, ...node);
  };
  const whose = (who) => (who === 0 ? 'orange' : who === 1 ? 'blue' : 'shared');

  return {
    el: svg,
    centre,
    /**
     * items: what this map shows. state: keys taken, gates, stones, time.
     * pins: the player's own marks. route: squares walked. stop: trouble square.
     */
    draw({ items, state, pins = [], route = [], stop = null, ask = null, wrong = [], arrows = [] }) {
      things.replaceChildren();
      marks.replaceChildren();
      low = new Set(items.filter((i) => ['lever', 'key', 'gate', 'ice'].includes(i.t)).map((i) => i.at));
      const order = ['ice', 'mark', 'pit', 'lever', 'gate', 'door', 'key', 'wall', 'chest'];
      const open = !!state.flipped;
      for (const item of [...items].sort((a, b) => order.indexOf(a.t) - order.indexOf(b.t))) {
        if (item.t === 'stone' || item.t === 'ghost') continue;
        const taken = item.t === 'key' && state.keys & (1 << (item.k ?? 0));
        const filled = item.t === 'pit' && state.filled.includes(item.at);
        const g = GLYPHS[item.t](item.t === 'gate' ? open : item.t === 'chest' && last ? 'sun' : (item.k ?? 0));
        things.append(place(item.at, g, `item ${item.t} ${whose(item.who)}${taken ? ' spent' : ''}${filled ? ' filled' : ''}`));
      }
      const stoneSide = (at) => items.find((i) => i.t === 'stone' && i.at === at);
      const stoneOwner = items.find((i) => i.t === 'stone');
      for (const at of state.stones) {
        things.append(place(at, GLYPHS.stone(), `item stone ${whose((stoneSide(at) ?? stoneOwner)?.who)}`));
      }
      for (const ghost of items.filter((i) => i.t === 'ghost')) {
        const loop = patrolLoop(ghost.path);
        const line = ghost.path.map((at) => centre(at).join(' ')).join(' L ');
        things.append(s('g', { class: `item ${whose(ghost.who)}` }, p(`M ${line}`, 'beat'), ...ghost.path.map((at) => c(...centre(at), 7, 'beat-dot'))));
        things.append(place(loop[state.t % loop.length], GLYPHS.ghost(), `item ghost ${whose(ghost.who)}`));
        const next = loop[(state.t + 1) % loop.length];
        const [ax, ay] = centre(loop[state.t % loop.length]);
        const [bx, by] = centre(next);
        const len = Math.hypot(bx - ax, by - ay) || 1;
        const ux = (bx - ax) / len;
        const uy = (by - ay) / len;
        // An arrowhead shows which way it steps next.
        things.append(s('g', { class: `item ${whose(ghost.who)}` }, p(`M ${ax + ux * 56 - uy * 13} ${ay + uy * 56 + ux * 13} L ${ax + ux * 72} ${ay + uy * 72} L ${ax + ux * 56 + uy * 13} ${ay + uy * 56 - ux * 13}`, 'own-line')));
      }
      // Marks are in the partner’s colour: they are what you were told.
      for (const pin of pins) {
        if (pin.t === 'stone' && !state.stones.includes(pin.at)) continue;
        // A dashed frame says “heard, not seen”; red says it turned out wrong.
        const bad = wrong.includes(pin) ? ' wrong' : '';
        if (pin.t === 'ghost') {
          const loop = patrolLoop(pin.path);
          marks.append(s('g', { class: `item pin ${whose(1 - pin.who)}${bad}` }, p(`M ${pin.path.map((at) => centre(at).join(' ')).join(' L ')}`, 'beat')));
          marks.append(place(loop[state.t % loop.length], [r(5, 5, 90, 90, 12, 'heard'), ...GLYPHS.ghost()], `item pin ghost ${whose(1 - pin.who)}${bad}`));
          continue;
        }
        marks.append(place(pin.at, [r(5, 5, 90, 90, 12, 'heard'), ...GLYPHS[pin.t](pin.k ?? 0)], `item pin ${pin.t} ${whose(1 - pin.who)}${bad}`));
      }
      if (ask != null) marks.append(place(ask, [c(50, 50, 44, 'ask-ring')]));
      // From where a mark was put to where the thing really was.
      for (const [from, to] of arrows) {
        const [ax, ay] = centre(from);
        const [bx, by] = centre(to);
        const len = Math.hypot(bx - ax, by - ay) || 1;
        const [ux, uy] = [(bx - ax) / len, (by - ay) / len];
        marks.append(p(`M ${ax} ${ay} L ${bx - ux * 34} ${by - uy * 34} M ${bx - ux * 58 - uy * 16} ${by - uy * 58 + ux * 16} L ${bx - ux * 34} ${by - uy * 34} L ${bx - ux * 58 + uy * 16} ${by - uy * 58 - ux * 16}`, 'fix-arrow'));
      }
      // The goal stays on top of anything that drifts over it.
      for (const node of [...things.children]) if (node.classList.contains('chest')) things.append(node);
      trail.replaceChildren();
      if (route.length > 1) trail.append(c(...centre(route[0]), 36, 'from-ring'));
      if (route.length > 1) trail.append(p(`M ${route.map((at) => centre(at).join(' ')).join(' L ')}`, 'route'), ...route.slice(1).map((at) => c(...centre(at), 6, 'route-dot')));
      if (stop != null) marks.append(place(stop, [p('M28 28l44 44M72 28l-44 44', 'stop-x')]));
      settle();
    },
    celebrate(at) {
      const [x, y] = centre(at);
      marks.append(s('g', { transform: `translate(${x} ${y})`, class: 'burst' }, c(0, 0, 40, 'burst-ring'), c(0, 0, 40, 'burst-ring late')));
    },
    move(at, fast = false) {
      hero.classList.toggle('jump', fast);
      stood = at;
      settle();
    },
  };
}

export const stepToward = (w, h, from, to) => [0, 1, 2, 3].find((d) => {
  for (let at = neighbour(w, h, from, d); at >= 0; at = neighbour(w, h, at, d)) if (at === to) return true;
  return false;
});
