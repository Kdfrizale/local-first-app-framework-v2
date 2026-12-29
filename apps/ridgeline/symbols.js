// USGS-style map symbols, drawn by hand on a canvas.
const BLACK = '#1f1f1f', BLUE = '#1668b0', RED = '#c22d26';

export const SYMBOLS = {
  stream: { name: 'Stream that always flows', line: true },
  intermittent: { name: 'Stream that dries up', line: true },
  trail: { name: 'Trail', line: true },
  dirt: { name: 'Dirt road', line: true },
  road: { name: 'Paved local road', line: true },
  highway: { name: 'Main highway', line: true },
  railroad: { name: 'Railroad', line: true },
  power: { name: 'Power line', line: true },
  building: { name: 'House or building' },
  school: { name: 'School' },
  church: { name: 'Church' },
  cemetery: { name: 'Cemetery' },
  spring: { name: 'Spring' },
  marsh: { name: 'Marsh or swamp' },
  mine: { name: 'Mine or quarry' },
  camp: { name: 'Campground' },
  benchmark: { name: 'Surveyed height mark' },
};

function path(ctx, pts) {
  ctx.beginPath();
  pts.forEach(([x, y], i) => ctx[i ? 'lineTo' : 'moveTo'](x, y));
}
function stroke(ctx, pts, color, width, dash = []) {
  path(ctx, pts);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.setLineDash(dash);
  ctx.stroke();
  ctx.setLineDash([]);
}

/** Small marks every `gap` pixels along a line, square to it. */
function ticks(ctx, pts, gap, half) {
  let next = gap / 2, walked = 0;
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1], [bx, by] = pts[i], len = Math.hypot(bx - ax, by - ay);
    while (next <= walked + len) {
      const t = (next - walked) / len, x = ax + (bx - ax) * t, y = ay + (by - ay) * t, nx = -(by - ay) / len, ny = (bx - ax) / len;
      stroke(ctx, [[x - nx * half, y - ny * half], [x + nx * half, y + ny * half]], BLACK, 1.4);
      next += gap;
    }
    walked += len;
  }
}

/** A line symbol along pixel points. */
export function drawLine(ctx, type, pts) {
  ctx.lineCap = 'butt';
  if (type === 'stream') stroke(ctx, pts, BLUE, 2);
  if (type === 'intermittent') stroke(ctx, pts, BLUE, 1.6, [9, 3, 2, 3, 2, 3]);
  if (type === 'trail') stroke(ctx, pts, BLACK, 1.3, [5, 4]);
  if (type === 'dirt') { stroke(ctx, pts, BLACK, 4.5, [7, 3]); stroke(ctx, pts, '#fbf8ee', 2.2); }
  if (type === 'road') { stroke(ctx, pts, BLACK, 5); stroke(ctx, pts, '#fbf8ee', 2.4); }
  if (type === 'highway') { stroke(ctx, pts, BLACK, 7); stroke(ctx, pts, RED, 4.5); }
  if (type === 'railroad') { stroke(ctx, pts, BLACK, 1.6); ticks(ctx, pts, 10, 4); }
  if (type === 'power') {
    stroke(ctx, pts, BLACK, 1, [14, 5]);
    for (const [x, y] of [pts[0], pts.at(-1)]) { ctx.fillStyle = BLACK; ctx.fillRect(x - 2, y - 2, 4, 4); }
  }
}

/** A point symbol centred on x, y. `s` scales it (1 is map size). */
export function drawSymbol(ctx, type, x, y, s = 1) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  ctx.fillStyle = BLACK;
  if (type === 'building') ctx.fillRect(-3.5, -3.5, 7, 7);
  if (type === 'school') { ctx.fillRect(-4, -2, 8, 7); stroke(ctx, [[0, -2], [0, -10]], BLACK, 1.2); ctx.fillRect(0, -10, 6, 4); }
  if (type === 'church') { ctx.fillRect(-4, -1, 8, 7); stroke(ctx, [[0, -1], [0, -10]], BLACK, 1.4); stroke(ctx, [[-3.5, -7], [3.5, -7]], BLACK, 1.4); }
  if (type === 'cemetery') {
    stroke(ctx, [[-11, -8], [11, -8], [11, 8], [-11, 8], [-11, -8]], BLACK, 1, [3, 2]);
    ctx.font = '9px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('Cem', 0, 0);
  }
  if (type === 'spring') {
    ctx.strokeStyle = BLUE; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(-3, 0, 3, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(3, -4, 6, 0); ctx.quadraticCurveTo(8, 3, 11, 1); ctx.stroke();
  }
  if (type === 'marsh') {
    for (const [dx, dy] of [[-7, -3], [6, -5], [0, 6]]) {
      stroke(ctx, [[dx - 6, dy], [dx + 6, dy]], BLUE, 1);
      for (const [a, b] of [[-3, -4], [0, -6], [3, -4]]) stroke(ctx, [[dx + a * 0.4, dy], [dx + a, dy + b]], BLUE, 1);
    }
  }
  if (type === 'mine') {
    stroke(ctx, [[-6, 6], [5, -5]], BLACK, 1.6); stroke(ctx, [[6, 6], [-5, -5]], BLACK, 1.6);
    stroke(ctx, [[2, -7], [7, -2]], BLACK, 2.6); stroke(ctx, [[-7, -3], [-4, -8], [1, -6]], BLACK, 1.8);
  }
  if (type === 'camp') { path(ctx, [[-7, 5], [0, -7], [7, 5]]); ctx.closePath(); ctx.fill(); stroke(ctx, [[0, 5], [0, -1]], '#fbf8ee', 2); }
  if (type === 'benchmark') {
    stroke(ctx, [[-3.5, -3.5], [3.5, 3.5]], BLACK, 1.4); stroke(ctx, [[3.5, -3.5], [-3.5, 3.5]], BLACK, 1.4);
    ctx.font = '600 9px system-ui, sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillText('BM', 6, 0);
  }
  ctx.restore();
}
