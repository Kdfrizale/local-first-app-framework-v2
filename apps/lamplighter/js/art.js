// Original artwork, drawn by code: room illustrations (canvas), portraits, dice and markers (SVG).
(function () {
  const A = (globalThis.Art = {});

  // ---------- small canvas helpers ----------
  const seeded = str => { let h = 2166136261; for (const ch of str) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return () => { h += 0x6d2b79f5; let t = Math.imul(h ^ (h >>> 15), 1 | h); t ^= t + Math.imul(t ^ (t >>> 7), 61 | t); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
  const shade = (hex, f) => { const n = parseInt(hex.slice(1), 16); const c = i => Math.max(0, Math.min(255, Math.round(((n >> i) & 255) * f))); return `rgb(${c(16)},${c(8)},${c(0)})`; };
  function rr(g, x, y, w, h, r) { g.beginPath(); g.roundRect(x, y, w, h, r); }
  function block(g, x, y, w, h, color, r = 4, lift = 7) {
    g.save(); g.shadowColor = 'rgba(0,0,0,.6)'; g.shadowBlur = lift * 1.8; g.shadowOffsetX = lift * .6; g.shadowOffsetY = lift;
    const grad = g.createLinearGradient(x, y, x + w, y + h); grad.addColorStop(0, shade(color, 1.25)); grad.addColorStop(1, shade(color, .72));
    g.fillStyle = grad; rr(g, x, y, w, h, r); g.fill(); g.restore();
    g.strokeStyle = 'rgba(0,0,0,.55)'; g.lineWidth = 1.5; rr(g, x, y, w, h, r); g.stroke();
  }
  function disc(g, x, y, r, color, lift = 6) {
    g.save(); g.shadowColor = 'rgba(0,0,0,.6)'; g.shadowBlur = lift * 1.8; g.shadowOffsetY = lift;
    const grad = g.createRadialGradient(x - r * .4, y - r * .4, r * .1, x, y, r); grad.addColorStop(0, shade(color, 1.35)); grad.addColorStop(1, shade(color, .7));
    g.fillStyle = grad; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.restore();
  }
  function glow(g, x, y, r, color) {
    g.save(); g.globalCompositeOperation = 'lighter';
    const grad = g.createRadialGradient(x, y, 0, x, y, r); grad.addColorStop(0, color); grad.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grad; g.fillRect(x - r, y - r, r * 2, r * 2); g.restore();
  }
  function speckle(g, W, H, rnd, n, a) {
    for (let i = 0; i < n; i++) { g.fillStyle = rnd() < .5 ? `rgba(255,240,210,${a * rnd()})` : `rgba(0,0,0,${a * 2 * rnd()})`; const s = 1 + rnd() * 2.5; g.fillRect(rnd() * W, rnd() * H, s, s); }
  }
  function blotch(g, W, H, rnd, n, color, max) {
    for (let i = 0; i < n; i++) { const x = rnd() * W, y = rnd() * H, r = 10 + rnd() * max; const grad = g.createRadialGradient(x, y, 0, x, y, r); grad.addColorStop(0, color); grad.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = grad; g.fillRect(x - r, y - r, r * 2, r * 2); }
  }

  // ---------- floors ----------
  const FLOORS = {
    marble(g, W, H, p, rnd) {
      const s = p * .875;
      for (let x = 0; x < W; x += s) for (let y = 0; y < H; y += s) { g.fillStyle = (Math.round(x / s) + Math.round(y / s)) % 2 ? '#8d8a7e' : '#3f4543'; g.fillRect(x, y, s, s); g.strokeStyle = 'rgba(0,0,0,.35)'; g.strokeRect(x, y, s, s); }
      g.strokeStyle = 'rgba(255,255,255,.12)';
      for (let i = 0; i < W * H / 2600; i++) { let x = rnd() * W, y = rnd() * H; g.lineWidth = rnd() * 1.4; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 4; k++) g.lineTo((x += rnd() * 26 - 9), (y += rnd() * 26 - 13)); g.stroke(); }
    },
    wood(g, W, H, p, rnd, base = '#6b4a2f') {
      const s = p * .42;
      for (let y = 0; y < H; y += s) {
        for (let x = -rnd() * p * 2; x < W; ) { const len = p * (1.2 + rnd() * 1.8); g.fillStyle = shade(base, .8 + rnd() * .4); g.fillRect(x, y, len, s); g.fillStyle = 'rgba(0,0,0,.45)'; g.fillRect(x, y, 2, s); g.strokeStyle = 'rgba(30,14,4,.3)'; g.lineWidth = 1; for (let k = 0; k < 3; k++) { const gy = y + 4 + rnd() * (s - 8); g.beginPath(); g.moveTo(x + 4, gy); g.bezierCurveTo(x + len * .3, gy + rnd() * 6 - 3, x + len * .6, gy + rnd() * 6 - 3, x + len - 4, gy); g.stroke(); } g.fillStyle = 'rgba(0,0,0,.5)'; g.fillRect(x + 7, y + s / 2, 3, 3); x += len; }
        g.fillStyle = 'rgba(0,0,0,.45)'; g.fillRect(0, y, W, 2);
      }
    },
    darkwood(g, W, H, p, rnd) { FLOORS.wood(g, W, H, p, rnd, '#46301f'); },
    carpet(g, W, H, p, rnd) {
      FLOORS.wood(g, W, H, p, rnd, '#4a3322');
      const m = p * .55; block(g, m, m, W - 2 * m, H - 2 * m, '#6e2730', 3, 3);
      g.strokeStyle = '#c99d55'; g.lineWidth = 5; g.strokeRect(m + 14, m + 14, W - 2 * m - 28, H - 2 * m - 28); g.lineWidth = 2; g.strokeRect(m + 26, m + 26, W - 2 * m - 52, H - 2 * m - 52);
      g.fillStyle = 'rgba(201,157,85,.45)';
      for (let x = m + 50; x < W - m - 40; x += p * .55) for (let y = m + 50; y < H - m - 40; y += p * .55) { g.save(); g.translate(x, y); g.rotate(Math.PI / 4); g.fillRect(-4, -4, 8, 8); g.restore(); }
      for (const [rx, ry, c] of [[.34, .26, '#4b1a26'], [.24, .18, '#27333a'], [.11, .08, '#8a6434']]) { g.fillStyle = c; g.beginPath(); g.ellipse(W / 2, H / 2, W * rx, H * ry, 0, 0, 7); g.fill(); g.strokeStyle = '#c99d55'; g.lineWidth = 2; g.stroke(); }
    },
    stairs(g, W, H, p, rnd) { FLOORS.wood(g, W, H, p, rnd, '#553a27'); },
    stone(g, W, H, p, rnd) {
      g.fillStyle = '#1c2221'; g.fillRect(0, 0, W, H);
      for (let y = 0, row = 0; y < H; row++) { const h = p * (.6 + rnd() * .3); for (let x = -(row % 2) * p * .5; x < W; ) { const w = p * (.6 + rnd() * .7); g.fillStyle = shade('#57615e', .65 + rnd() * .55); rr(g, x + 3, y + 3, w - 6, h - 6, 9); g.fill(); g.strokeStyle = 'rgba(255,255,255,.09)'; g.lineWidth = 2; g.stroke(); x += w; } y += h; }
    },
    water(g, W, H, p, rnd) {
      const grad = g.createRadialGradient(W * .65, H * .4, 20, W * .5, H * .5, Math.max(W, H) * .8); grad.addColorStop(0, '#2b6a68'); grad.addColorStop(1, '#0a2228'); g.fillStyle = grad; g.fillRect(0, 0, W, H);
      blotch(g, W, H, rnd, 30, 'rgba(3,14,18,.5)', p);
      g.lineCap = 'round';
      for (let i = 0; i < W * H / 1400; i++) { const x = rnd() * W, y = rnd() * H, l = 8 + rnd() * 30; g.strokeStyle = `rgba(160,225,215,${.05 + rnd() * .22})`; g.lineWidth = 1 + rnd() * 1.5; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + l / 2, y - 3 - rnd() * 3, x + l, y); g.stroke(); }
    },
    cobble(g, W, H, p, rnd) {
      g.fillStyle = '#17191a'; g.fillRect(0, 0, W, H);
      const s = p * .34;
      for (let y = 0, row = 0; y < H; y += s * .85, row++) for (let x = (row % 2) * s * .5; x < W; x += s) disc(g, x + rnd() * 4, y + s / 2 + rnd() * 4, s * (.38 + rnd() * .1), shade('#5b6062', .6 + rnd() * .5).replace(/rgb\((\d+),(\d+),(\d+)\)/, (_, r, gr, b) => '#' + [r, gr, b].map(v => (+v).toString(16).padStart(2, '0')).join('')), 2);
    },
    grass(g, W, H, p, rnd) {
      g.fillStyle = '#25331f'; g.fillRect(0, 0, W, H); blotch(g, W, H, rnd, 40, 'rgba(84,66,40,.55)', p * .9);
      for (let i = 0; i < W * H / 90; i++) { const x = rnd() * W, y = rnd() * H; g.strokeStyle = `rgba(${90 + rnd() * 70},${120 + rnd() * 60},70,.45)`; g.beginPath(); g.moveTo(x, y); g.lineTo(x + rnd() * 6 - 3, y - 4 - rnd() * 7); g.stroke(); }
    },
    sand(g, W, H, p, rnd) { g.fillStyle = '#8c7a55'; g.fillRect(0, 0, W, H); blotch(g, W, H, rnd, 50, 'rgba(60,48,30,.35)', p); speckle(g, W, H, rnd, W * H / 120, .25); },
    deck(g, W, H, p, rnd) { FLOORS.wood(g, W, H, p, rnd, '#5d513f'); },
    metal(g, W, H, p, rnd) {
      const s = p * 1.2;
      g.fillStyle = '#2b3236'; g.fillRect(0, 0, W, H);
      for (let x = 0; x < W; x += s) for (let y = 0; y < H; y += s) { g.fillStyle = shade('#3c464b', .8 + rnd() * .4); g.fillRect(x + 2, y + 2, s - 4, s - 4); g.fillStyle = 'rgba(200,215,220,.35)'; for (const [dx, dy] of [[8, 8], [s - 10, 8], [8, s - 10], [s - 10, s - 10]]) g.fillRect(x + dx, y + dy, 3, 3); }
      blotch(g, W, H, rnd, 18, 'rgba(120,70,35,.35)', p * .8);
    }
  };

  // ---------- furniture ----------
  // Each takes (g, x, y, p, W, H, rnd) with x,y in pixels and p pixels per inch.
  const DECOR = {
    table(g, x, y, p) { block(g, x - p * .8, y - p * .5, p * 1.6, p, '#5a3a22', 8); },
    register(g, x, y, p) { block(g, x - p * .75, y - p * .45, p * 1.5, p * .9, '#4a2f1c'); block(g, x - p * .45, y - p * .3, p * .45, p * .6, '#d8ccae', 2, 2); block(g, x + .02 * p, y - p * .3, p * .45, p * .6, '#cfc2a2', 2, 2); g.strokeStyle = 'rgba(60,40,20,.5)'; for (let i = 0; i < 6; i++) { g.beginPath(); g.moveTo(x - p * .4, y - p * .2 + i * p * .08); g.lineTo(x - p * .05, y - p * .2 + i * p * .08); g.stroke(); } },
    coats(g, x, y, p) { disc(g, x, y, p * .2, '#2a1a10'); for (const [a, c] of [[0, '#31404a'], [1.3, '#4a3b2b'], [2.6, '#2d2f26'], [3.9, '#3d2730'], [5.1, '#6b5f45']]) { g.save(); g.translate(x, y); g.rotate(a); block(g, p * .12, -p * .2, p * .55, p * .4, c, 14, 3); g.restore(); } },
    doormat(g, x, y, p) { block(g, x - p * .8, y - p * .45, p * 1.6, p * .9, '#6b5a35', 5, 1); g.strokeStyle = 'rgba(0,0,0,.4)'; g.strokeRect(x - p * .68, y - p * .33, p * 1.36, p * .66); },
    lamp(g, x, y, p) { disc(g, x, y, p * .24, '#b98d3c'); disc(g, x, y, p * .11, '#ffe3a0', 0); glow(g, x, y, p * 1.6, 'rgba(255,183,82,.35)'); },
    piano(g, x, y, p) { block(g, x - p, y - p * .5, p * 2, p, '#16110f'); g.fillStyle = '#e7e0cc'; g.fillRect(x - p * .88, y + p * .18, p * 1.76, p * .2); g.fillStyle = '#111'; for (let i = 0; i < 16; i++) if (i % 4 !== 3) g.fillRect(x - p * .84 + i * p * .11, y + p * .18, p * .055, p * .12); block(g, x - p * .35, y + p * .65, p * .7, p * .35, '#4a1f22'); },
    armchair(g, x, y, p) { block(g, x - p * .6, y - p * .6, p * 1.2, p * 1.2, '#4d5a3a', 22); block(g, x - p * .34, y - p * .28, p * .68, p * .7, '#66754a', 14, 2); },
    teatable(g, x, y, p) { disc(g, x, y, p * .55, '#4b2f1b'); disc(g, x - p * .12, y - p * .05, p * .2, '#d9d0bd', 3); disc(g, x + p * .22, y + p * .2, p * .11, '#d9d0bd', 3); disc(g, x + p * .22, y + p * .2, p * .07, '#56683c', 0); },
    sofa(g, x, y, p) { block(g, x - p * 1.1, y - p * .55, p * 2.2, p * 1.1, '#3c2a44', 18); for (const i of [-1, 0, 1]) block(g, x + i * p * .6 - p * .28, y - p * .2, p * .56, p * .65, '#554064', 10, 2); },
    fireplace(g, x, y, p) { block(g, x - p * .35, y - p, p * .7, p * 2, '#46433d', 3); block(g, x - p * .22, y - p * .6, p * .44, p * 1.2, '#140c08', 3, 0); glow(g, x, y, p * 1.8, 'rgba(255,110,40,.5)'); },
    desk(g, x, y, p) { block(g, x - p * 1.05, y - p * .55, p * 2.1, p * 1.1, '#43291a'); block(g, x - p * .75, y - p * .3, p * .9, p * .6, '#3e5238', 3, 2); block(g, x - p * .55, y - p * .18, p * .45, p * .38, '#ddd2b4', 1, 1); disc(g, x + p * .6, y - p * .18, p * .18, '#b98d3c'); glow(g, x + p * .6, y - p * .18, p, 'rgba(255,190,90,.35)'); },
    lensbox(g, x, y, p) { block(g, x - p * .7, y - p * .5, p * 1.4, p, '#4a2f1c'); block(g, x - p * .5, y - p * .28, p, p * .56, '#a87f3b', 6, 3); ['#f2b33d', '#d0634f', '#6fbf73', '#6f9bd8'].forEach((c, i) => disc(g, x - p * .33 + i * p * .22, y, p * .08, c, 1)); glow(g, x, y, p, 'rgba(255,200,110,.25)'); },
    shelf(g, x, y, p, W, H, rnd, len = .6) { const h = H * len; block(g, x - p * .28, y - h / 2, p * .56, h, '#35210f', 2); for (let yy = y - h / 2 + 4; yy < y + h / 2 - 8; ) { const t = 5 + rnd() * 9; g.fillStyle = ['#6b2d2a', '#2f4a40', '#8a6a38', '#2d3a55', '#59492f'][Math.floor(rnd() * 5)]; g.fillRect(x - p * .2, yy, p * .4, t - 2); yy += t; } },
    lectern(g, x, y, p) { block(g, x - p * .6, y - p * .42, p * 1.2, p * .84, '#4a2f1c'); block(g, x - p * .48, y - p * .32, p * .47, p * .64, '#e6dbbd', 2, 2); block(g, x + p * .01, y - p * .32, p * .47, p * .64, '#dccfae', 2, 2); glow(g, x, y, p, 'rgba(150,210,220,.3)'); },
    mirror(g, x, y, p) { block(g, x - p * .7, y - p * .2, p * 1.4, p * .4, '#a87f3b', 10); const gr = g.createLinearGradient(x - p * .6, y, x + p * .6, y); gr.addColorStop(0, '#2c4a54'); gr.addColorStop(.45, '#a9c9cc'); gr.addColorStop(1, '#28404a'); g.fillStyle = gr; g.fillRect(x - p * .58, y - p * .08, p * 1.16, p * .16); },
    dining(g, x, y, p, W, H) { for (let i = 0; i < 5; i++) { const a = -1.57 + (i / 5) * 6.283; block(g, x + Math.cos(a) * p * 2.05 - p * .34, y + Math.sin(a) * p * 2.05 - p * .34, p * .68, p * .68, '#3a2213', 10, 4); } disc(g, x, y, p * 1.75, '#4a2a17', 10); disc(g, x, y, p * 1.35, '#d5ccb6', 2); for (let i = 0; i < 5; i++) { const a = -1.57 + (i / 5) * 6.283, cx = x + Math.cos(a) * p, cy = y + Math.sin(a) * p; disc(g, cx, cy, p * .28, '#efe9da', 2); disc(g, cx, cy, p * .18, '#1f5660', 0); } disc(g, x, y, p * .2, '#b98d3c'); glow(g, x, y, p * 2.2, 'rgba(255,180,80,.22)'); },
    sideboard(g, x, y, p) { block(g, x - p * .45, y - p * 1.1, p * .9, p * 2.2, '#4a2a17'); for (const i of [-.7, -.2, .3, .75]) disc(g, x, y + i * p, p * .17, '#cfc6b0', 2); },
    stairs(g, x, y, p, W, H) { const n = 11, top = p * 1.0, h = (H - p * 2.1) / n; for (let i = 0; i < n; i++) { g.fillStyle = shade('#6a4a31', 1.25 - i * .08); g.fillRect(p * .45, top + i * h, W - p * .9, h); g.fillStyle = 'rgba(0,0,0,.6)'; g.fillRect(p * .45, top + i * h, W - p * .9, 4); g.fillStyle = '#5c232b'; g.fillRect(W / 2 - p * .6, top + i * h + 4, p * 1.2, h - 4); } block(g, p * .38, top, p * .16, n * h, '#8a6434', 3); block(g, W - p * .54, top, p * .16, n * h, '#8a6434', 3); },
    footprints(g, x, y, p) { g.fillStyle = 'rgba(150,205,200,.4)'; for (let i = 0; i < 6; i++) { g.beginPath(); g.ellipse(x + (i % 2 ? 1 : -1) * p * .18, y + p * 1.6 - i * p * .55, p * .1, p * .17, 0, 0, 7); g.fill(); } },
    bed(g, x, y, p) { block(g, x - p * 1.35, y - p * .85, p * 2.7, p * 1.7, '#3a2416'); block(g, x - p * 1.2, y - p * .72, p * 2.45, p * 1.44, '#a79d8a', 8, 3); block(g, x - p * 1.08, y - p * .55, p * .55, p * 1.1, '#e3dccb', 10, 3); block(g, x - p * .35, y - p * .72, p * 1.6, p * 1.44, '#5b6a6f', 6, 2); },
    wardrobe(g, x, y, p) { block(g, x - p * .55, y - p, p * 1.1, p * 2, '#33200f'); g.fillStyle = 'rgba(0,0,0,.6)'; g.fillRect(x - 1.5, y - p * .9, 3, p * 1.8); disc(g, x - p * .12, y, p * .07, '#b98d3c', 1); disc(g, x + p * .12, y, p * .07, '#b98d3c', 1); },
    coal(g, x, y, p, W, H, rnd) { for (let i = 0; i < 60; i++) disc(g, x + (rnd() - .5) * p * 1.7, y + (rnd() - .5) * p * 1.3, p * (.06 + rnd() * .13), '#15181a', 3); block(g, x - p * .2, y - p * 1.25, p * .4, p * .8, '#4d4a45', 2); },
    barrel(g, x, y, p) { disc(g, x, y, p * .5, '#6a4526'); g.strokeStyle = '#2b2b2b'; g.lineWidth = 4; g.beginPath(); g.arc(x, y, p * .4, 0, 7); g.stroke(); g.lineWidth = 1.5; g.beginPath(); g.arc(x, y, p * .2, 0, 7); g.stroke(); },
    crate(g, x, y, p) { block(g, x - p * .5, y - p * .5, p, p, '#7a5a34', 3); g.strokeStyle = 'rgba(0,0,0,.45)'; g.lineWidth = 3; g.beginPath(); g.moveTo(x - p * .45, y - p * .45); g.lineTo(x + p * .45, y + p * .45); g.stroke(); },
    puddle(g, x, y, p, W, H, rnd) { for (let i = 0; i < 5; i++) { g.fillStyle = 'rgba(25,75,80,.6)'; g.beginPath(); g.ellipse(x + (rnd() - .5) * p * 1.4, y + (rnd() - .5) * p, p * (.3 + rnd() * .5), p * (.2 + rnd() * .3), rnd() * 3, 0, 7); g.fill(); } },
    pipes(g, x, y, p, W) { for (const d of [0, p * .3]) { block(g, x - W * .3, y + d, W * .6, p * .14, '#6d5640', 6, 4); disc(g, x, y + d + p * .07, p * .13, '#8a3f2a', 2); } },
    seawall(g, x, y, p, W, H, rnd) { for (let yy = p * .3; yy < H - p * .3; ) { const h = p * (.45 + rnd() * .35); block(g, p * .28, yy, p * (.7 + rnd() * .5), h - 4, '#56605c', 9, 5); yy += h; } },
    greatlamp(g, x, y, p) { glow(g, x, y, p * 3.2, 'rgba(255,178,66,.4)'); disc(g, x, y, p * .85, '#3b3631', 12); disc(g, x, y, p * .58, '#8a6c35', 3); disc(g, x, y, p * .34, '#ffd57a', 0); glow(g, x, y, p * .8, 'rgba(255,240,190,.7)'); g.strokeStyle = '#1d1a17'; g.lineWidth = 5; for (let i = 0; i < 4; i++) { const a = i * 1.571 + .785; g.beginPath(); g.moveTo(x + Math.cos(a) * p * .3, y + Math.sin(a) * p * .3); g.lineTo(x + Math.cos(a) * p * .84, y + Math.sin(a) * p * .84); g.stroke(); } },
    chain(g, x, y, p) { g.strokeStyle = '#8b9b86'; g.lineWidth = 4; for (let i = 0; i < 8; i++) { g.beginPath(); g.ellipse(x - i * p * .08, y - i * p * .24, p * (i % 2 ? .08 : .13), p * (i % 2 ? .13 : .08), 0, 0, 7); g.stroke(); } },
    trees(g, x, y, p, W, H, rnd) { for (let i = 0; i < 9; i++) disc(g, x + (rnd() - .5) * p * 2, y + (rnd() - .5) * p * 1.6, p * (.25 + rnd() * .35), '#1e3a24', 10); },
    graves(g, x, y, p) { for (const [dx, dy] of [[-1.2, -.6], [0, -.6], [1.2, -.6], [-.6, .8], [.6, .8]]) { block(g, x + dx * p - p * .25, y + dy * p - p * .35, p * .5, p * .7, '#6b6f6b', 14); } },
    seats(g, x, y, p) { for (const dx of [-1.05, .45]) { block(g, x + dx * p, y - p * .55, p * .6, p * 1.1, '#4a2830', 10, 4); block(g, x + dx * p + (dx < 0 ? 0 : p * .38), y - p * .55, p * .22, p * 1.1, '#5d333c', 6, 2); } },
    sacks(g, x, y, p, W, H, rnd) { for (let i = 0; i < 7; i++) { const sx = x + (rnd() - .5) * p * 1.6, sy = y + (rnd() - .5) * p * 1.6; disc(g, sx, sy, p * (.34 + rnd() * .16), '#7d6a48', 6); disc(g, sx, sy, p * .08, '#3a2f20', 0); } },
    idol(g, x, y, p) { disc(g, x, y, p * .7, '#5f6a55', 10); disc(g, x, y - p * .12, p * .32, '#7d8a6c', 3); for (const d of [-.12, .12]) disc(g, x + d * p, y - p * .16, p * .06, '#c8ff9a', 0); },
    case_(g, x, y, p) { block(g, x - p * .7, y - p * .45, p * 1.4, p * .9, '#3b3a3c', 3, 6); g.fillStyle = 'rgba(150,200,215,.35)'; g.fillRect(x - p * .6, y - p * .35, p * 1.2, p * .7); disc(g, x, y, p * .16, '#c9a24a', 3); },
    rail(g, x, y, p, W, H) { const flat = Math.min(y, H - y) < Math.min(x, W - x), len = (flat ? W : H) * .8; for (let i = 0; i <= len; i += p * .7) disc(g, flat ? x - len / 2 + i : x, flat ? y : y - len / 2 + i, p * .08, '#b98d3c', 3); g.strokeStyle = '#d9c89a'; g.lineWidth = 4; g.beginPath(); g.moveTo(flat ? x - len / 2 : x, flat ? y : y - len / 2); g.lineTo(flat ? x + len / 2 : x, flat ? y : y + len / 2); g.stroke(); },
    lifebelt(g, x, y, p) { disc(g, x, y, p * .5, '#d8d0bc'); disc(g, x, y, p * .25, '#3a2f22', 0); g.strokeStyle = '#a8382c'; g.lineWidth = p * .2; for (let i = 0; i < 4; i++) { g.beginPath(); g.arc(x, y, p * .38, i * 1.571, i * 1.571 + .5); g.stroke(); } },
    bunk(g, x, y, p) { block(g, x - p * 1.15, y - p * .55, p * 2.3, p * 1.1, '#3a2416'); block(g, x - p * 1.02, y - p * .44, p * 2.05, p * .88, '#8d8a7c', 6, 2); block(g, x - p * .92, y - p * .32, p * .45, p * .64, '#dcd6c6', 8, 2); block(g, x - p * .25, y - p * .44, p * 1.28, p * .88, '#3f5560', 5, 2); },
    wheel(g, x, y, p) { disc(g, x, y, p * .7, '#5a3a22'); disc(g, x, y, p * .5, '#2a1a10', 0); g.strokeStyle = '#8a6434'; g.lineWidth = p * .09; for (let i = 0; i < 8; i++) { const a = i * .785; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * p * .92, y + Math.sin(a) * p * .92); g.stroke(); } disc(g, x, y, p * .18, '#b98d3c', 2); },
    wireless(g, x, y, p) { block(g, x - p * .7, y - p * .5, p * 1.4, p, '#2d2620'); for (const dx of [-.35, .05]) disc(g, x + dx * p, y - p * .14, p * .15, '#c9c2ae', 2); for (let i = 0; i < 6; i++) disc(g, x - p * .45 + i * p * .18, y + p * .24, p * .05, '#b98d3c', 1); glow(g, x + p * .45, y - p * .2, p * .6, 'rgba(120,220,190,.55)'); },
    chart(g, x, y, p) { block(g, x - p * 1.2, y - p * .75, p * 2.4, p * 1.5, '#4a2f1c'); block(g, x - p, y - p * .6, p * 2, p * 1.2, '#d9cda8', 2, 2); g.strokeStyle = 'rgba(40,70,80,.55)'; g.lineWidth = 2; for (let i = 0; i < 4; i++) { g.beginPath(); g.ellipse(x - p * .3, y, p * (.15 + i * .17), p * (.1 + i * .12), .4, 0, 7); g.stroke(); } g.strokeStyle = '#8a2f28'; g.beginPath(); g.moveTo(x + p * .85, y + p * .45); g.lineTo(x - p * .3, y); g.stroke(); },
    cot(g, x, y, p) { block(g, x - p * 1.1, y - p * .5, p * 2.2, p, '#5d6b6a'); block(g, x - p, y - p * .4, p * 2, p * .8, '#dfe0d8', 8, 2); block(g, x - p * .9, y - p * .28, p * .4, p * .56, '#f1f0ea', 8, 2); g.fillStyle = 'rgba(130,30,30,.6)'; g.beginPath(); g.ellipse(x + p * .2, y + p * .05, p * .2, p * .13, .5, 0, 7); g.fill(); },
    cabinet(g, x, y, p) { block(g, x - p, y - p * .3, p * 2, p * .6, '#c9c6ba'); for (let i = 0; i < 9; i++) disc(g, x - p * .82 + i * p * .2, y, p * .075, ['#6b4a22', '#2f5a4a', '#7a3030'][i % 3], 2); },
    boiler(g, x, y, p) { block(g, x - p * .75, y - p * 1.1, p * 1.5, p * 2.2, '#3f3a34', p * .6); for (const dy of [-.6, 0, .6]) { g.strokeStyle = '#1c1915'; g.lineWidth = 5; g.beginPath(); g.moveTo(x - p * .75, y + dy * p); g.lineTo(x + p * .75, y + dy * p); g.stroke(); } disc(g, x, y + p * .85, p * .24, '#1a1410', 0); glow(g, x, y + p * .85, p, 'rgba(255,120,40,.6)'); },
    bath(g, x, y, p, W, H) { const w = W * .62, h = H * .62; block(g, x - w / 2 - p * .25, y - h / 2 - p * .25, w + p * .5, h + p * .5, '#c9c6b8', p * .4); const gr = g.createLinearGradient(x - w / 2, y - h / 2, x + w / 2, y + h / 2); gr.addColorStop(0, '#3d8d86'); gr.addColorStop(1, '#0c2f36'); g.fillStyle = gr; rr(g, x - w / 2, y - h / 2, w, h, p * .3); g.fill(); g.strokeStyle = 'rgba(190,235,225,.3)'; g.lineWidth = 2; for (let i = 1; i < 6; i++) { g.beginPath(); g.moveTo(x - w / 2 + p * .3, y - h / 2 + (i * h) / 6); g.quadraticCurveTo(x, y - h / 2 + (i * h) / 6 - p * .5, x + w / 2 - p * .3, y - h / 2 + (i * h) / 6); g.stroke(); } },
    winch(g, x, y, p) { block(g, x - p * .9, y - p * .6, p * 1.8, p * 1.2, '#3b4348', 6); disc(g, x, y, p * .5, '#5b5148'); g.strokeStyle = '#9aa092'; g.lineWidth = 3; for (let r = .12; r < .48; r += .09) { g.beginPath(); g.arc(x, y, p * r, 0, 7); g.stroke(); } block(g, x + p * .5, y - p * .12, p * .8, p * .24, '#b98d3c', 8, 3); },
    boat(g, x, y, p) { g.save(); g.translate(x, y); block(g, -p * 1.5, -p * .55, p * 3, p * 1.1, '#5a3a22', p * .5); block(g, -p * 1.1, -p * .3, p * 2.2, p * .6, '#2d1c10', p * .3, 0); g.restore(); }
  };

  // Guess a floor and furnishings from a tile's name, for tiles with no hand-placed decor.
  A.look = function (name) {
    const n = name.toLowerCase();
    const has = (...k) => k.some(w => n.includes(w));
    if (has('street', 'alley', 'square', 'station', 'tracks', 'market', 'plaza', 'corner 3')) return ['cobble', [['crate', .18, .3], ['lamp', .82, .3], ['barrel', .75, .72]]];
    if (has('yard', 'park', 'garden', 'graveyard', 'forest', 'oak', 'grove', 'hill', 'campsite', 'clearing', 'marsh', 'jungle', 'path', 'pen', 'well', 'scarecrow', 'ravine', 'ritual')) return ['grass', has('graveyard') ? [['graves', .5, .5]] : [['trees', .18, .3], ['trees', .84, .72]]];
    if (has('beach')) return ['sand', [['boat', .5, .55]]];
    if (has('river', 'pond', 'sewer', 'pool')) return ['water', [['barrel', .18, .72]]];
    if (has('dock', 'pier', 'deck', 'prow', 'boat', 'bridge')) return ['deck', [['crate', .2, .35], ['barrel', .8, .65]]];
    if (has('cellar', 'basement', 'cave', 'crypt', 'chamber', 'vault', 'dungeon', 'tunnel', 'temple', 'chasm', 'sanctum', 'hut', 'storage', 'warehouse', 'shed', 'coal')) return ['stone', [['crate', .2, .3], ['barrel', .8, .7]]];
    if (has('bedroom', 'cabin', 'sleeper')) return ['wood', [['bed', .34, .5], ['wardrobe', .85, .5]]];
    if (has('library', 'study', 'office', 'archive', 'research')) return ['darkwood', [['desk', .5, .55], ['shelf', .1, .5]]];
    if (has('dining', 'kitchen', 'diner', 'cafe')) return ['wood', [['dining', .5, .5]]];
    if (has('lobby', 'lounge', 'ball', 'parlor', 'portrait', 'gallery', 'exhibit', 'museum')) return ['carpet', [['sofa', .3, .2], ['piano', .72, .75]]];
    if (has('stairs', 'attic', 'tower')) return ['stairs', [['stairs', .5, .5]]];
    if (has('hall', 'entry', 'porch', 'foyer')) return ['marble', [['coats', .82, .5], ['table', .2, .35]]];
    return ['wood', [['table', .5, .5], ['crate', .18, .3]]];
  };

  const cache = new Map();
  // o: {name, floor, decor, w, h (inches), ppi, doors:[{x,y (inches),side}], corner}
  A.room = function (o) {
    const key = JSON.stringify(o);
    if (cache.has(key)) return cache.get(key);
    const p = o.ppi || 100, W = Math.round(o.w * p), H = Math.round(o.h * p);
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const g = cv.getContext && cv.getContext('2d');
    if (!g) return '';
    const rnd = seeded(o.name), [gf, gd] = A.look(o.name), floor = o.floor || gf;
    (FLOORS[floor] || FLOORS.wood)(g, W, H, p, rnd);
    blotch(g, W, H, rnd, 14, 'rgba(0,0,0,.28)', p * 1.4);
    for (const [kind, fx, fy, extra] of o.decor || gd) DECOR[kind] && DECOR[kind](g, fx * W, fy * H, p, W, H, rnd, extra);
    speckle(g, W, H, rnd, (W * H) / 260, .2);
    const v = g.createRadialGradient(W / 2, H / 2, Math.min(W, H) * .35, W / 2, H / 2, Math.max(W, H) * .75); v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,.55)'); g.fillStyle = v; g.fillRect(0, 0, W, H);
    // walls, then doorways cut through them
    const t = p * .24;
    g.fillStyle = '#17110d'; g.fillRect(0, 0, W, t); g.fillRect(0, H - t, W, t); g.fillRect(0, 0, t, H); g.fillRect(W - t, 0, t, H);
    g.strokeStyle = '#b97a36'; g.lineWidth = p * .06; g.strokeRect(t + 1, t + 1, W - 2 * t - 2, H - 2 * t - 2);
    for (const d of o.doors || []) {
      const vert = d.side === 'e' || d.side === 'w', cx = d.x * p, cy = d.y * p, long = p * 1.6;
      const x = vert ? (d.side === 'w' ? 0 : W - t - 8) : cx - long / 2, y = vert ? cy - long / 2 : d.side === 'n' ? 0 : H - t - 8;
      const w = vert ? t + 8 : long, h = vert ? long : t + 8;
      g.fillStyle = '#8a5f34'; g.fillRect(x, y, w, h); g.fillStyle = 'rgba(0,0,0,.35)';
      for (let k = 0; k < long; k += p * .2) vert ? g.fillRect(x, y + k, w, 2) : g.fillRect(x + k, y, 2, h);
      for (const e of [0, 1]) block(g, vert ? x : x + e * (w - p * .14), vert ? y + e * (h - p * .14) : y, vert ? w : p * .14, vert ? p * .14 : h, '#e0bd7c', 2, 2);
    }
    // name plate, on the same corner as the printed name
    if (o.corner) {
      let fs = p * .36; g.font = `${fs}px 'IM Fell English', Georgia, serif`;
      let tw = g.measureText(o.name).width; const room = W - p * 1.1;
      if (tw > room) { fs *= room / tw; g.font = `${fs}px 'IM Fell English', Georgia, serif`; tw = g.measureText(o.name).width; }
      const bw = tw + p * .34, bh = p * .52, m = t + p * .06;
      const x = o.corner[1] === 'l' ? m : W - m - bw, y = o.corner[0] === 't' ? m : H - m - bh;
      block(g, x, y, bw, bh, '#d9cba6', 6, 4);
      g.fillStyle = '#2a1c10'; g.textBaseline = 'middle'; g.textAlign = 'center'; g.fillText(o.name, x + bw / 2, y + bh / 2 + 2);
    }
    const url = cv.toDataURL('image/jpeg', .86);
    cache.set(key, url);
    return url;
  };
  A.clearCache = () => cache.clear();

  // ---------- portraits ----------
  let gid = 0;
  const frame = (bg, inner) => { const id = 'pg' + ++gid; return `<svg class="portrait" viewBox="0 0 100 100" aria-hidden="true"><defs><radialGradient id="${id}" cx=".4" cy=".3" r=".8"><stop offset="0" stop-color="${bg}"/><stop offset="1" stop-color="#0b1011"/></radialGradient><clipPath id="${id}c"><circle cx="50" cy="50" r="47"/></clipPath></defs><circle cx="50" cy="50" r="48" fill="url(#${id})"/><g clip-path="url(#${id}c)">${inner}</g><circle cx="50" cy="50" r="47" fill="none" stroke="#b98d3c" stroke-width="3"/></svg>`; };
  const bust = c => `<path d="M12 100c2-24 18-34 38-34s36 10 38 34z" fill="${c}"/>`;
  const face = (skin, rx = 17, ry = 21, cy = 45) => `<ellipse cx="50" cy="${cy}" rx="${rx}" ry="${ry}" fill="${skin}"/><path d="M${50 + 2} ${cy - ry}q${rx - 2} 4 ${rx - 2} ${ry}t-${rx - 4} ${ry}q8-10 7-22t-5-19z" fill="#000" opacity=".22"/>`;
  const eyes = (y, c = '#2a1c14', r = 2) => `<circle cx="43" cy="${y}" r="${r}" fill="${c}"/><circle cx="57" cy="${y}" r="${r}" fill="${c}"/>`;
  const PEOPLE = {
    nell: () => frame('#4d6a74', bust('#3b2f3e') + '<path d="M26 74c-6-30 2-52 24-52s30 22 24 52l-12-8H38z" fill="#6b4a33"/>' + face('#d9ab88') + '<path d="M31 42c2-16 10-21 20-21s19 7 18 22c-8-3-14-8-17-13-5 7-12 11-21 12z" fill="#4a2f20"/>' + eyes(46) + '<path d="M44 58q6 2 12 0" stroke="#7a3b30" stroke-width="2" fill="none"/><path d="M24 100c4-20 12-28 26-31 14 3 22 11 26 31l-14-18-12 10-12-10z" fill="#7b2f33"/>'),
    marlowe: () => frame('#6e3a3a', bust('#241b26') + '<circle cx="50" cy="20" r="11" fill="#8d8a86"/>' + face('#cfa58c', 18, 21) + '<path d="M32 44c0-15 8-21 18-21s18 6 18 21c-6-8-12-11-18-11s-12 3-18 11z" fill="#8d8a86"/>' + eyes(46, '#163c42', 2.6) + '<path d="M38 56q12 10 24 0" stroke="#5b1f22" stroke-width="2.4" fill="none"/><path d="M36 68l14 14 14-14" stroke="#d8cdb6" stroke-width="4" fill="none"/>'),
    ashby: () => frame('#2f4a66', bust('#14233a') + face('#c99a78') + '<path d="M33 52c2 18 9 23 17 23s15-5 17-23c-5 6-11 7-17 7s-12-1-17-7z" fill="#a9a59a"/>' + eyes(43) + '<path d="M29 33c2-17 40-17 42 0z" fill="#e4dfd0"/><path d="M27 34h46" stroke="#101a2b" stroke-width="7"/><circle cx="50" cy="27" r="4" fill="#d9a93c"/><path d="M40 82v16M60 82v16" stroke="#d9a93c" stroke-width="3"/>'),
    sailor: () => frame('#3d5a55', bust('#33424a') + face('#d0a283', 16, 20) + eyes(45) + '<path d="M32 40c0-16 9-21 18-21s18 5 18 21c-10-5-26-5-36 0z" fill="#27333b"/><path d="M32 40h36" stroke="#8a6434" stroke-width="3"/><path d="M43 58q7-3 14 0" stroke="#6b352c" stroke-width="2" fill="none"/><path d="M36 72l14 12 14-12" stroke="#c9c4b4" stroke-width="5" fill="none"/>'),
    selwyn: () => frame('#53606a', bust('#d4d2c6') + face('#c7a590', 16, 22) + '<path d="M34 38c0-12 6-18 16-18s16 6 16 18c-8-7-22-8-32 0z" fill="#41302a"/>' + eyes(45) + '<circle cx="43" cy="45" r="6" fill="none" stroke="#b98d3c" stroke-width="1.6"/><circle cx="57" cy="45" r="6" fill="none" stroke="#b98d3c" stroke-width="1.6"/><path d="M49 45h2" stroke="#b98d3c" stroke-width="1.6"/><path d="M44 58h12" stroke="#6b352c" stroke-width="2"/><path d="M40 70l10 20 10-20" fill="#6b2f36"/>'),
    keeper: () => frame('#3b4f55', bust('#2b3236') + face('#9fb0ac', 17, 23) + '<path d="M33 40c0-13 7-19 17-19s17 6 17 19l-6-8-22 0z" fill="#c7cfcb"/><ellipse cx="43" cy="45" rx="5" ry="6" fill="#071012"/><ellipse cx="57" cy="45" rx="5" ry="6" fill="#071012"/><ellipse cx="50" cy="60" rx="5" ry="8" fill="#071012" opacity=".85"/><path d="M36 70l14 9 14-9-4 14H40z" fill="#dfe6e2"/>'),
    ephraim: () => frame('#8a642c', bust('#5a4a33') + face('#c99a78') + '<path d="M32 50c2 22 10 28 18 28s16-6 18-28c-6 8-12 8-18 8s-12 0-18-8z" fill="#c9c4b8"/>' + eyes(43) + '<path d="M28 34c4-18 40-18 44 0z" fill="#232d38"/><path d="M26 34h48" stroke="#11171e" stroke-width="5"/><path d="M50 98c-9-6-6-14 0-20 6 6 9 14 0 20z" fill="#ffd57a"/>')
  };
  const BEASTS = {
    Cultist: () => frame('#5a2a26', bust('#1d1a14') + '<path d="M22 70c-2-36 10-56 28-56s30 20 28 56c-8-6-14-8-28-8s-20 2-28 8z" fill="#3b3620"/><ellipse cx="50" cy="46" rx="17" ry="21" fill="#0a0907"/>' + eyes(43, '#d8f0c0', 2.4) + '<path d="M38 55q12 9 24 0l-3 5-3-3-3 4-3-3-3 4-3-3-3 3z" fill="#d9d2b8"/>'),
    DeepOneHybrid: () => frame('#2f5a52', bust('#30352c') + face('#8fa68a', 20, 22) + '<circle cx="40" cy="42" r="6" fill="#e6e2a8"/><circle cx="60" cy="42" r="6" fill="#e6e2a8"/><circle cx="40" cy="42" r="2.4" fill="#111"/><circle cx="60" cy="42" r="2.4" fill="#111"/><path d="M37 58q13-5 26 0" stroke="#2a3b30" stroke-width="3" fill="none"/><path d="M30 56l8 2M30 62l9 1M70 56l-8 2M70 62l-9 1" stroke="#2a3b30" stroke-width="2"/>'),
    Warlock: () => frame('#4a2a5a', bust('#1a1420') + face('#b9a695', 16, 23) + '<path d="M30 44c-4-24 8-32 20-32s24 8 20 32c-6-12-12-16-20-16s-14 4-20 16z" fill="#14101a"/>' + eyes(43, '#e8b8ff', 2.6) + '<ellipse cx="50" cy="61" rx="6" ry="9" fill="#0a070c"/><path d="M14 30l8 6M86 30l-8 6M12 54h10M88 54H78" stroke="#c9a3e8" stroke-width="2.5"/>'),
    HuntingDeepOne: () => frame('#4a3a20', bust('#27402f') + '<path d="M22 30l16 6 12-20 12 20 16-6-8 22c2 24-8 34-20 34S28 76 30 52z" fill="#3f6a52"/><path d="M34 42l14 8-14 3zM66 42l-14 8 14 3z" fill="#ffb13d"/><path d="M34 64q16-6 32 0l-4 14q-12 8-24 0z" fill="#0b130f"/><path d="M36 64l4 9 4-10 6 11 6-11 4 10 4-9" stroke="#eee6cc" stroke-width="2.2" fill="none"/>'),
    DimensionalShambler: () => frame('#2a2a5a', '<path d="M14 100c2-30 10-46 14-50-10-14-2-34 22-34s32 20 22 34c4 4 12 20 14 50z" fill="#6a5f78"/><path d="M28 50c-10 6-18 18-20 30M72 50c10 6 18 18 20 30" stroke="#8a7f98" stroke-width="8" stroke-linecap="round" fill="none"/><circle cx="42" cy="38" r="4" fill="#d8fff4"/><circle cx="60" cy="34" r="3" fill="#d8fff4"/><circle cx="54" cy="48" r="2" fill="#d8fff4"/><path d="M36 58q14 10 28 0" stroke="#17121f" stroke-width="5" fill="none"/><path d="M6 20q20 10 10 28M94 14q-22 8-14 30" stroke="#8fd0c0" stroke-width="1.5" fill="none" opacity=".7"/>'),
    Ghost: () => frame('#2c4658', '<path d="M24 100c0-44 4-80 26-80s26 36 26 80l-8-9-6 9-6-9-6 9-6-9-6 9-6-9z" fill="#bcd6da" opacity=".75"/><ellipse cx="42" cy="44" rx="5" ry="7" fill="#08141a"/><ellipse cx="58" cy="44" rx="5" ry="7" fill="#08141a"/><ellipse cx="50" cy="62" rx="6" ry="10" fill="#08141a"/>'),
    DeepOne: () => frame('#14433f', bust('#1f4a3c') + '<path d="M50 4l8 18 14-6-4 16 16 4-14 10H30L16 36l16-4-4-16 14 6z" fill="#27685a"/><path d="M26 52c0-20 10-30 24-30s24 10 24 30c0 16-10 30-24 30S26 68 26 52z" fill="#4f7d66"/><circle cx="36" cy="44" r="8" fill="#f0d86a"/><circle cx="64" cy="44" r="8" fill="#f0d86a"/><ellipse cx="36" cy="44" rx="1.8" ry="6" fill="#111"/><ellipse cx="64" cy="44" rx="1.8" ry="6" fill="#111"/><path d="M32 64q18-8 36 0-6 14-18 14T32 64z" fill="#0d1a16"/><path d="M35 63l3 6 3-7 3 7 3-7 3 7 3-7 3 7 3-7 3 6 2-4" stroke="#e8e2c8" stroke-width="2" fill="none"/>')
  };
  // Anyone without a hand-drawn portrait gets one built from their name, always the same.
  const madePerson = k => {
    const r = seeded(k), one = a => a[Math.floor(r() * a.length)];
    const skin = one(['#d9ab88', '#cfa58c', '#b9845f', '#8d5f43', '#e0bba0', '#a97452']), hair = one(['#2b1d14', '#4a2f20', '#8d8a86', '#1d1a18', '#7a4a22', '#c9c4b8']), coat = one(['#2e3b44', '#4a3345', '#3d4a33', '#4f3a28', '#23303f', '#5a2f2f']);
    const top = one([
      `<path d="M32 42c0-15 8-22 18-22s18 7 18 22c-7-9-12-11-18-11s-11 2-18 11z" fill="${hair}"/>`,
      `<circle cx="50" cy="22" r="10" fill="${hair}"/><path d="M32 46c0-17 8-23 18-23s18 6 18 23c-5-10-11-13-18-13s-13 3-18 13z" fill="${hair}"/>`,
      `<path d="M28 34h44" stroke="${coat}" stroke-width="6"/><path d="M34 33c1-16 31-16 32 0z" fill="${coat}"/>`,
      `<path d="M29 66c-6-28 3-46 21-46s27 18 21 46l-10-10V40q-11-8-22 0v16z" fill="${hair}"/>`
    ]);
    const beard = r() < .3 ? `<path d="M35 52c2 18 8 22 15 22s13-4 15-22c-5 6-10 7-15 7s-10-1-15-7z" fill="${hair}"/>` : `<path d="M43 58q7 ${one([4, 0, -2])} 14 0" stroke="#6b352c" stroke-width="2" fill="none"/>`;
    const specs = r() < .25 ? '<circle cx="43" cy="45" r="6" fill="none" stroke="#b98d3c" stroke-width="1.6"/><circle cx="57" cy="45" r="6" fill="none" stroke="#b98d3c" stroke-width="1.6"/>' : '';
    return frame(one(['#4d6a74', '#6e3a3a', '#8a642c', '#3d5a55', '#53466a', '#4a5a34']), bust(coat) + face(skin) + top + eyes(45) + beard + specs);
  };
  const madeBeast = k => {
    const r = seeded(k), one = a => a[Math.floor(r() * a.length)];
    const hide = one(['#5d6a55', '#6a5f78', '#7a5a48', '#4f6a70', '#6b6b5a', '#705060']), glow = one(['#ffd36a', '#d8f0c0', '#ff9a7a', '#bfe9ff', '#e8b8ff']);
    const horns = one(['<path d="M32 34L20 8l22 20zM68 34L80 8 58 28z" fill="#1c1712"/>', '<path d="M50 6l8 18 14-6-4 16H32l-4-16 14 6z" fill="#1c1712"/>', '', '<path d="M28 40Q4 30 10 8q12 20 26 22zM72 40q24-10 18-32-12 20-26 22z" fill="#2a2420"/>']);
    const eyeset = one([[[41, 44, 5], [59, 44, 5]], [[38, 42, 3], [50, 36, 4], [62, 42, 3]], [[44, 46, 2.5], [56, 46, 2.5]], [[50, 43, 8]]]);
    const mouth = one(['<path d="M36 62q14 12 28 0l-4 8-4-6-4 7-4-7-4 7-4-7-4 6z" fill="#efe8d0"/>', '<ellipse cx="50" cy="63" rx="7" ry="10" fill="#0b0a0c"/>', '<path d="M36 62q14 6 28 0" stroke="#120e0c" stroke-width="4" fill="none"/>', '<path d="M40 58q-2 20-12 26M47 60q0 22-4 30M54 60q2 20 6 30M61 58q4 18 14 24" stroke="#2a201c" stroke-width="4" fill="none" stroke-linecap="round"/>']);
    return frame(one(['#3a2430', '#1f3a36', '#3a3018', '#242a48']), bust('#17130f') + horns + `<ellipse cx="50" cy="48" rx="${18 + r() * 6}" ry="${22 + r() * 5}" fill="${hide}"/>` + eyeset.map(([x, y, s]) => `<circle cx="${x}" cy="${y}" r="${s}" fill="${glow}"/><circle cx="${x}" cy="${y}" r="${s / 2.8}" fill="#0c0a08"/>`).join('') + mouth);
  };
  A.person = k => (PEOPLE[k] ? PEOPLE[k]() : madePerson(k || 'stranger'));
  A.monster = k => (BEASTS[k] ? BEASTS[k]() : madeBeast(k || 'thing'));
  A.investigator = (name, i) => frame(['#7a5a2a', '#2f5d66', '#6b2f45', '#48613a', '#46406e'][i % 5], `<text x="50" y="65" text-anchor="middle" font-family="'IM Fell English', Georgia, serif" font-size="42" fill="#f1e6c8">${name.split(/\s+/).map(w => w[0]).slice(0, 2).join('')}</text>`);

  // ---------- dice and markers ----------
  A.die = face => `<svg viewBox="0 0 40 40" aria-label="${face}"><path d="M20 2l17 10v16L20 38 3 28V12z" fill="${face === 'success' ? '#e8dcc0' : face === 'clue' ? '#8fc4b7' : '#263537'}" stroke="#b98d3c" stroke-width="1.5"/>${
    face === 'success' ? '<path d="M20 9l3.2 7 7.8.8-5.8 5.2 1.7 7.6-6.9-4-6.9 4 1.7-7.6L9 16.8l7.8-.8z" fill="#2a1c10"/>' : face === 'clue' ? '<circle cx="18" cy="18" r="6.5" fill="none" stroke="#10201f" stroke-width="3"/><path d="M23 23l7 7" stroke="#10201f" stroke-width="4" stroke-linecap="round"/>' : ''}</svg>`;

  const ICON = {
    search: '<circle cx="-.08" cy="-.08" r=".24" fill="none" stroke="#1a1410" stroke-width=".11"/><path d="M.1.1L.36.36" stroke="#1a1410" stroke-width=".14" stroke-linecap="round"/>',
    interact: '<path d="M0-.42L.12-.12.42 0 .12.12 0 .42-.12.12-.42 0-.12-.12z" fill="#1a1410"/>',
    person: '<path d="M-.34-.3h.68v.46H.04L-.2.38V.16h-.14z" fill="#1a1410"/><path d="M-.2-.15h.4M-.2.01h.3" stroke="#e8dcc0" stroke-width=".07"/>',
    explore: '<path d="M-.22.34V-.14a.22.24 0 01.44 0V.34z" fill="#1a1410"/><circle cx=".09" cy=".1" r=".05" fill="#e8dcc0"/>',
    darkness: '<path d="M.14-.34a.36.36 0 10.2.5.3.3 0 01-.2-.5z" fill="#e8dcc0"/>'
  };
  A.RING = { search: '#e2bd78', interact: '#8fd0c0', person: '#efe5c8', explore: '#f2b33d', darkness: '#55537a' };
  A.marker = type => `<circle r=".66" fill="${A.RING[type]}" stroke="#14100d" stroke-width=".11"/><circle r=".52" fill="none" stroke="#14100d" stroke-width=".03" opacity=".5"/>${ICON[type]}`;
  A.icon = type => `<svg viewBox="-.75 -.75 1.5 1.5" width="28" height="28" aria-hidden="true">${A.marker(type)}</svg>`;
})();
