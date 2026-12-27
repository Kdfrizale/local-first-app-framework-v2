// Line icons on a 24px grid, built as SVG nodes (the page's policy allows no
// inline markup strings), and a thumbnail of any crease pattern.

const NS = 'http://www.w3.org/2000/svg';
const node = (tag, attrs) => {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  return el;
};

const PATHS = {
  line: 'M5 19 19 5 M5 16.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5Z M19 2.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5Z',
  build: 'M12 3.2a2 2 0 1 0 0 4 2 2 0 0 0 0-4Z M10.8 7 5 21 M13.2 7 19 21 M7.4 15.2c3 1.9 6.2 1.9 9.2 0',
  flip: 'M7 4 3 8l4 4 M3 8h13 M17 12l4 4-4 4 M21 16H8',
  angle: 'M20 19H4L15 5 M10 19a6 6 0 0 0-2.3-4.7',
  erase: 'M15.5 4.5 20 9l-9.5 9.5h-4L3 15Z M9 9l6 6 M10.5 20H20',
  why: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Z M9.6 9.4a2.5 2.5 0 1 1 3.5 2.5c-.8.4-1.1.9-1.1 1.8 M12 17h.01',
  undo: 'M9 5 4 10l5 5 M4 10h10a6 6 0 0 1 0 12h-2',
  redo: 'M15 5l5 5-5 5 M20 10H10a6 6 0 0 0 0 12h2',
  puzzles: 'M9 4a2 2 0 0 1 4 0v1h4v4h1a2 2 0 0 1 0 4h-1v6H5v-5h1a2 2 0 0 0 0-4H5V5h4Z',
  library: 'M4 5h7v15H4Z M13 5h7v15h-7Z M6.5 9h2 M15.5 9h2',
  proof: 'M12 3 20 6v6c0 4.6-3.4 7.8-8 9-4.6-1.2-8-4.4-8-9V6Z M8.5 12.2l2.4 2.4 4.6-4.8',
  help: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Z M12 11v6 M12 7.5h.01',
  grid: 'M4 4h16v16H4Z M4 9.33h16 M4 14.66h16 M9.33 4v16 M14.66 4v16',
  mirror: 'M12 3v18 M9 7 3 17h6Z M15 7l6 10h-6Z',
  whole: 'M3 21 21 3 M8 20l-4 0 0-4 M16 4h4v4',
  play: 'M8 5v14l11-7Z',
  pause: 'M8 5v14 M16 5v14',
  close: 'M6 6l12 12 M18 6 6 18',
  back: 'M14.5 5 8 12l6.5 7',
  strain: 'M3 12h4l2.5-7 4 14 2.5-7h5',
  load: 'M12 3v11 M7.5 10l4.5 4.5 4.5-4.5 M4 20h16',
  target: 'M12 6a6 6 0 1 0 0 12 6 6 0 0 0 0-12Z M12 2v4 M12 18v4 M2 12h4 M18 12h4',
  trash: 'M4 7h16 M9 7V4h6v3 M6 7l1 13h10l1-13 M10 11v5 M14 11v5',
  save: 'M5 4h11l3 3v13H5Z M8 4v5h7V4 M8 20v-6h8v6',
  print: 'M7 9V4h10v5 M7 17H4v-8h16v8h-3 M7 14h10v6H7Z',
  check: 'M5 12.5 10 17.5 19 7',
  cross: 'M7 7l10 10 M17 7 7 17',
  clear: 'M5 5h14v14H5Z M9 9l6 6 M15 9l-6 6',
  more: 'M5 12h.01 M12 12h.01 M19 12h.01',
  share: 'M12 15V4 M8 8l4-4 4 4 M5 12v7h14v-7',
  guess: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Z M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z M12 12h.01',
  next: 'M5 12h13 M13 6l6 6-6 6',
};

export function icon(name, cls = '') {
  const svg = node('svg', { viewBox: '0 0 24 24', class: `icon ${cls}`.trim(), 'aria-hidden': 'true', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.8', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
  svg.append(node('path', { d: PATHS[name] }));
  return svg;
}

/** The line a kind of crease is drawn with, on a scrap of paper. */
export function swatch(kind) {
  const svg = node('svg', { viewBox: '0 0 24 12', class: `swatch ${kind}`, 'aria-hidden': 'true' });
  svg.append(node('rect', { width: 24, height: 12, rx: 3, fill: '#f7f2e6' }));
  if (kind === 'dots') {
    // The two kinds of point: one that folds flat and one that does not.
    svg.append(node('circle', { cx: 7, cy: 6, r: 3, fill: '#1d8a55' }), node('circle', { cx: 17, cy: 6, r: 4, fill: '#e0402f' }));
    return svg;
  }
  const [stroke, dash] = { V: ['#2253c9', '5 3'], M: ['#c02b2b', '7 2 2 2'], G: ['#8b8679', '24'] }[kind];
  svg.append(node('path', { d: 'M2.5 6H21.5', fill: 'none', stroke, 'stroke-width': kind === 'G' ? 1.4 : 2.4, 'stroke-dasharray': dash }));
  return svg;
}

/** A small drawing of a crease pattern: mountain solid red, valley dashed blue. */
export function thumbnail(creases, outline) {
  const xs = outline.map((p) => p[0]), ys = outline.map((p) => p[1]);
  const x = (Math.min(...xs) + Math.max(...xs)) / 2 - 0.5, y = (Math.min(...ys) + Math.max(...ys)) / 2 - 0.5;
  const at = ([px, py]) => `${((px - x) * 100).toFixed(1)} ${((py - y) * 100).toFixed(1)}`;
  const svg = node('svg', { viewBox: '-5 -5 110 110', class: 'thumb', 'aria-hidden': 'true' });
  svg.append(node('path', { d: `M${outline.map(at).join(' L')} Z`, fill: '#f7f2e6', stroke: '#a89c83', 'stroke-width': 1.6 }));
  for (const [kind, stroke, dash] of [['M', '#c02b2b', ''], ['V', '#2253c9', '7 5']]) {
    const d = creases.filter((c) => c.t === kind).map((c) => `M${at(c.a)} L${at(c.b)}`).join(' ');
    if (d) svg.append(node('path', { d, fill: 'none', stroke, 'stroke-width': 2.2, 'stroke-linecap': 'round', ...(dash && { 'stroke-dasharray': dash }) }));
  }
  return svg;
}

/** A folded shape as a flat silhouette, at the same scale for every shape. */
export function silhouette(shapes) {
  const pts = shapes.flat();
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const x = (Math.min(...xs) + Math.max(...xs)) / 2, y = (Math.min(...ys) + Math.max(...ys)) / 2;
  const at = ([px, py]) => `${((px - x) * 100).toFixed(1)} ${((py - y) * 100).toFixed(1)}`;
  const svg = node('svg', { viewBox: '-58 -58 116 116', class: 'silhouette', 'aria-hidden': 'true' });
  // The sheet it started as, dashed, for scale.
  svg.append(node('path', { d: 'M-50-50H50V50H-50Z', fill: 'none', stroke: 'currentColor', 'stroke-width': 1, 'stroke-dasharray': '4 4', opacity: 0.35 }));
  // Wound one way, so that layers fill as one shape.
  const d = shapes.map(([a, b, c]) => {
    const turn = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    const [p, q] = turn > 0 ? [b, c] : [c, b];
    return `M${at(a)}L${at(p)}L${at(q)}Z`;
  }).join('');
  svg.append(node('path', { d, fill: '#d4533c', stroke: '#d4533c', 'stroke-width': 0.6, 'stroke-linejoin': 'round' }));
  return svg;
}

/**
 * What a puzzle asks for, drawn: { fill: [polygon], line: [path] } in sheet units
 * (0 to 1), over the dashed sheet it starts from.
 */
export function goalPicture({ fill = [], line = [] }) {
  const svg = node('svg', { viewBox: '-6 -6 112 112', class: 'goal-picture', role: 'img', 'aria-label': 'The goal' });
  const at = ([x, y]) => `${(x * 100).toFixed(1)} ${(y * 100).toFixed(1)}`;
  svg.append(node('path', { d: 'M0 0H100V100H0Z', fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-dasharray': '5 5', opacity: 0.4 }));
  for (const poly of fill) svg.append(node('path', { d: `M${poly.map(at).join('L')}Z`, fill: '#d4533c', 'fill-opacity': 0.85, stroke: '#a93a27', 'stroke-width': 2, 'stroke-linejoin': 'round' }));
  for (const path of line) svg.append(node('path', { d: `M${path.map(at).join('L')}`, fill: 'none', stroke: 'currentColor', 'stroke-width': 3, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
  return svg;
}
