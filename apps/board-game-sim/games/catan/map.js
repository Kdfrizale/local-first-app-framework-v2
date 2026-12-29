// The board, drawn from plain shapes. Colours are set as drawing attributes, which
// the page's security rules allow.
import { CORNERS, HEXES, RESOURCES, DESERT, ways } from './rules.js';

const SCALE = 40;
export const COLOURS = ['#b4553a', '#2f6b45', '#9bc46a', '#e2b73f', '#8590a3', '#dccfa6'];
const INK = ['#fff', '#fff', '#1d1d1b', '#1d1d1b', '#fff', '#1d1d1b'];

function s(tag, attrs = {}, ...children) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else if (v !== false && v != null) node.setAttribute(k, v);
  }
  node.append(...children.filter((c) => c != null && c !== false));
  return node;
}

const at = (v) => Math.round(v * SCALE * 10) / 10;

const tappable = (label, run) => ({
  role: 'button', tabindex: 0, 'aria-label': label, onclick: run,
  onkeydown: (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      run();
    }
  },
});

/**
 * `marks` maps a corner to { text, fill }. With `onCorner`, the places in `open`
 * (all, if not given) can be tapped; with `onHex`, the hexes can.
 */
export function drawMap(board, { marks = new Map(), onCorner = null, open = null, onHex = null, picked = null } = {}) {
  const hexes = HEXES.map((hex, h) => {
    const [terrain, number] = board[h];
    const points = Array.from({ length: 6 }, (_, k) => {
      const a = (Math.PI / 180) * (60 * k - 90);
      return `${at(hex.x + Math.cos(a) * 0.97)},${at(hex.y + Math.sin(a) * 0.97)}`;
    }).join(' ');
    const name = terrain === DESERT ? 'desert' : RESOURCES[terrain];
    const red = number === 6 || number === 8;
    return s('g', { 'data-hex': h, ...(onHex ? tappable(`${name} ${number || ''}`, () => onHex(h)) : {}) },
      s('polygon', { points, fill: COLOURS[terrain], stroke: picked === h ? '#f47230' : '#fff', 'stroke-width': picked === h ? 4 : 2 }),
      s('text', { x: at(hex.x), y: at(hex.y - 0.45), 'text-anchor': 'middle', 'font-size': 10, fill: INK[terrain] }, name),
      number ? s('circle', { cx: at(hex.x), cy: at(hex.y + 0.12), r: 14, fill: '#fffdf5' }) : null,
      number ? s('text', { x: at(hex.x), y: at(hex.y + 0.12) + 3, 'text-anchor': 'middle', 'font-size': 14, 'font-weight': 700, fill: red ? '#b3261e' : '#1d1d1b' }, String(number)) : null,
      ...(number ? Array.from({ length: ways(number) }, (_, i) => s('circle', { cx: at(hex.x) + (i - (ways(number) - 1) / 2) * 4, cy: at(hex.y + 0.12) + 8.5, r: 1.3, fill: red ? '#b3261e' : '#1d1d1b' })) : []));
  });
  const spots = CORNERS.map((corner, c) => {
    const mark = marks.get(c);
    const free = onCorner && (!open || open.has(c));
    if (!mark && !free) return null;
    return s('g', { 'data-corner': c, ...(free ? tappable(`place ${c + 1}${mark ? `, ${mark.text}` : ''}`, () => onCorner(c)) : {}) },
      // A wider, clear circle so a finger can find the spot.
      s('circle', { cx: at(corner.x), cy: at(corner.y), r: 15, fill: '#000', 'fill-opacity': 0 }),
      mark ? s('circle', { cx: at(corner.x), cy: at(corner.y), r: 12, fill: mark.fill, stroke: '#fff', 'stroke-width': 2.5 }) : s('circle', { cx: at(corner.x), cy: at(corner.y), r: 4.5, fill: '#fff', stroke: '#1d1d1b', 'stroke-width': 1 }),
      mark ? s('text', { x: at(corner.x), y: at(corner.y) + 4.5, 'text-anchor': 'middle', 'font-size': 13, 'font-weight': 700, fill: '#fff' }, mark.text) : null);
  });
  return s('svg', { viewBox: '-176 -166 352 332', class: 'island', role: 'group', 'aria-label': 'The board' }, ...hexes, ...spots.filter(Boolean));
}
