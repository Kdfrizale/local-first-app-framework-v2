// The crease pattern as an SVG you can print and fold for real.

import { INK } from './draw.js';

export function patternSVG(creases, outline, size = 720) {
  const pad = 24;
  const at = ([x, y]) => `${(pad + x * size).toFixed(2)},${(pad + y * size).toFixed(2)}`;
  const dash = { V: ' stroke-dasharray="14 7"', M: ' stroke-dasharray="18 6 3 6"', G: '' };
  const lines = creases
    .filter((c) => c.t !== 'G')
    .map((c) => {
      const [x1, y1] = at(c.a).split(','), [x2, y2] = at(c.b).split(',');
      return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${INK[c.t]}" stroke-width="2"${dash[c.t]}/>`;
    });
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size + pad * 2}" height="${size + pad * 2 + 30}">`,
    `<polygon points="${outline.map(at).join(' ')}" fill="none" stroke="#333" stroke-width="1.5"/>`,
    ...lines,
    `<text x="${pad}" y="${size + pad * 2 + 16}" font-family="sans-serif" font-size="14" fill="#333">Cut out on the solid line. Blue dashes: valley (fold toward you). Red dash-dot: mountain (away).</text>`,
    '</svg>',
  ].join('\n');
}
