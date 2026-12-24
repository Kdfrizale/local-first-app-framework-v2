// Original cover art for each story, drawn as SVG. Every picture shows only what the teaser already says.
const Covers = (() => {
  const W = 400, H = 250;
  const INK = '#090c0d', BONE = '#eadfbd', GOLD = '#e0a73f';
  // A small seeded generator, so a cover is drawn the same way every time.
  const rand = seed => () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const times = (n, f) => Array.from({ length: n }, (_, i) => f(i)).join('');
  const grad = (id, stops, x2 = 0, y2 = 1) => `<linearGradient id="${id}" x1="0" y1="0" x2="${x2}" y2="${y2}">${stops.map(([o, c, a = 1]) => `<stop offset="${o}" stop-color="${c}" stop-opacity="${a}"/>`).join('')}</linearGradient>`;
  const glow = (id, c, a = 1) => `<radialGradient id="${id}"><stop offset="0" stop-color="${c}" stop-opacity="${a}"/><stop offset=".4" stop-color="${c}" stop-opacity="${a * .3}"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></radialGradient>`;
  const sky = (top, bottom) => `<rect width="${W}" height="${H}" fill="url(#sky)"/>`;
  const stars = (seed, n, h) => { const r = rand(seed); return times(n, () => `<circle cx="${(r() * W).toFixed(1)}" cy="${(r() * h).toFixed(1)}" r="${(.3 + r() * .9).toFixed(1)}" fill="${BONE}" opacity="${(.25 + r() * .6).toFixed(2)}"/>`); };
  const rect = (x, y, w, h, fill, extra = '') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" ${extra}/>`;
  const path = (d, fill, extra = '') => `<path d="${d}" fill="${fill}" ${extra}/>`;
  const line = (d, c, w, extra = '') => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" ${extra}/>`;
  const dot = (x, y, r, fill, extra = '') => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" ${extra}/>`;

  const wrap = (skyStops, defs, body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="800" height="500"><defs>${grad('sky', skyStops)}${defs}
    <radialGradient id="vig" cx=".5" cy=".45" r=".75"><stop offset=".55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".75"/></radialGradient>
    <filter id="grain" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".85" numOctaves="2" seed="7" stitchTiles="stitch"/><feColorMatrix values="0 0 0 0 .92  0 0 0 0 .87  0 0 0 0 .7  0 0 0 .9 -.33"/></filter></defs>
    ${sky()}${body}${rect(0, 0, W, H, 'url(#vig)')}<rect width="${W}" height="${H}" filter="url(#grain)" opacity=".2"/></svg>`;

  const ART = {
    'night-mail': () => wrap([[0, '#0a1024'], [.65, '#24435a'], [1, '#4a6a70']], glow('moon', BONE, .8) + grad('mist', [[0, '#8fb0ae', 0], [.6, '#8fb0ae', .55], [1, '#8fb0ae', .1]]), `
      ${stars(11, 60, 120)}${dot(300, 62, 72, 'url(#moon)')}${dot(300, 62, 27, BONE)}${dot(292, 56, 6, '#cfc39c')}${dot(309, 72, 4, '#cfc39c')}
      ${path('M0 178L48 142 92 164 150 126 214 168 268 148 330 172 400 140V250H0Z', '#13272f')}
      ${path('M0 162H292l-6 9h-14v79h-12v-56a17 20 0 00-34 0v56h-12v-56a17 20 0 00-34 0v56h-12v-56a17 20 0 00-34 0v56h-12v-56a17 20 0 00-34 0v56h-12v-56a17 20 0 00-34 0v56H0Z', INK)}
      ${line('M0 160H296', '#8a7a52', 1.4)}${line('M302 160h14M326 163l12 3M350 170l10 5M372 180l8 6', '#8a7a52', 1.6, 'opacity=".75"')}
      <g fill="${INK}">${rect(24, 134, 58, 23, INK, 'rx="3"')}${rect(86, 134, 58, 23, INK, 'rx="3"')}${rect(148, 128, 22, 29, INK)}${rect(170, 136, 48, 21, INK, 'rx="9"')}${rect(204, 118, 9, 20, INK)}${path('M201 118h15l-2-7h-11Z', INK)}${path('M218 146l16 12h-16Z', INK)}</g>
      ${times(10, i => dot(34 + i * 14 + (i > 8 ? 30 : 0), 157, 4.6, INK, 'stroke="#3d4a4a" stroke-width="1"'))}${times(2, c => times(5, i => rect(30 + c * 62 + i * 10.4, 140, 6.4, 8, c === 1 && i === 3 ? '#20191a' : GOLD)))}${rect(153, 133, 12, 9, GOLD)}${dot(221, 141, 3, BONE)}
      ${path('M221 141L292 124v38Z', BONE, 'opacity=".13"')}
      ${[[206, 104, 9], [192, 92, 13], [170, 82, 17], [141, 76, 21], [105, 74, 24], [64, 77, 26], [22, 84, 28]].map(([x, y, r], i) => dot(x, y, r, '#b9c3b8', `opacity="${.5 - i * .055}"`)).join('')}
      ${rect(0, 150, W, 100, 'url(#mist)')}${path('M250 250q40-58 150-70v70Z', '#8fb0ae', 'opacity=".28"')}
      ${rect(366, 112, 3, 62, INK)}${rect(361, 104, 13, 17, INK, 'rx="3"')}${dot(367.5, 112, 3.4, '#d8503c')}`),

    'after-hours': () => wrap([[0, '#120f1c'], [1, '#2a2436']], glow('case', '#f2d08a', .55) + grad('beam', [[0, '#f6e3ac', .5], [1, '#f6e3ac', 0]], 1, 0), `
      ${path('M140 108V58a60 46 0 01120 0v50Z', '#5d7390', 'opacity=".8"')}${line('M200 13v95M170 22v86M230 22v86M140 62h120M140 86h120', INK, 3)}
      ${path('M0 180H400V250H0Z', '#1c1826')}
      ${times(5, r => { const y = 180 + [0, 7, 17, 31, 49][r], h = [7, 10, 14, 18, 21][r], s = 22 + r * 12; return times(22, c => (c + r) % 2 ? path(`M${200 + (c - 11) * s} ${y}h${s}l${s * .26} ${h}h-${s}Z`, '#322a40') : ''); })}
      ${[28, 84, 316, 372].map((x, i) => { const w = i === 0 || i === 3 ? 30 : 22, b = i === 0 || i === 3 ? 214 : 190; return `${rect(x - w / 2, 24, w, b - 24, '#40384f')}${times(4, k => rect(x - w / 2 + 3 + k * w / 4.2, 30, 2, b - 38, '#1b1725'))}${rect(x - w / 2 - 6, 14, w + 12, 12, '#554a64')}${rect(x - w / 2 - 6, b, w + 12, 10, '#554a64')}`; }).join('')}
      ${dot(200, 122, 92, 'url(#case)')}
      ${path('M168 168h64l8 46h-80Z', '#0e0b14')}${rect(162, 162, 76, 8, '#6d5a3a')}${rect(166, 68, 68, 94, '#9fc4cc', 'opacity=".12"')}${line('M166 162V68h68v94M166 68l8-8h52l8 8', '#b8975a', 2)}
      ${path('M200 84c19 0 27 14 25 32-2 20-13 34-25 40-12-6-23-20-25-40-2-18 6-32 25-32Z', '#c9a15a')}
      ${path('M181 110q9-8 16 1-8 7-16-1ZM219 110q-9-8-16 1 8 7 16-1ZM189 137q11 9 22 0-4 11-11 11t-11-11Z', INK)}
      ${line('M200 88v20M196 116l-3 12q7 5 14 0l-3-12M188 94q12 7 24 0M179 122q6 5 7 13M221 122q-6 5-7 13', '#6b4a24', 1.6)}
      ${line('M172 78l14-10M172 92l26-20', '#eef6f4', 1.2, 'opacity=".5"')}
      ${path('M62 176L206 92l24 66Z', 'url(#beam)', 'opacity=".55"')}
      ${path('M8 250v-44q4-22 24-28l2-10q-12-2-13-8h52q-2 7-13 8l1 10q18 8 22 30l20-34 8 5-22 42-6-3 2 32Z', '#06050a')}${dot(104, 172, 5, '#f6e3ac')}`),

    'green-mouth': () => wrap([[0, '#b9873c'], [.45, '#57703f'], [1, '#14281f']], grad('river', [[0, '#04100d'], [.45, '#2e5b4b'], [1, '#86a579']]), `
      ${dot(200, 58, 34, '#f3d38a', 'opacity=".85"')}
      ${path('M0 70q30-30 55-8 20-34 52-10 18-28 46-6 20-14 36 4 14-20 40-8 20-24 46-2 30-22 55 6 34-16 70 8V190H0Z', '#35573a')}
      ${path('M92 186c-8-60 34-112 108-112s116 52 108 112Z', '#1b3527')}
      ${path('M132 186c-4-42 24-76 68-76s72 34 68 76Z', '#04100d')}
      ${times(9, i => path(`M${146 + i * 13.5} ${121 - Math.sin((i + .5) / 9 * Math.PI) * 9}q4 14 ${i % 2 ? 2 : 6} ${22 + (i % 3) * 7}q-8-10-${i % 2 ? 8 : 5}-${20 + (i % 3) * 5}Z`, '#1b3527'))}
      ${path('M172 186q28-8 56 0l-10 14q56 18 66 50H76q36-32 112-46Z', 'url(#river)')}
      ${line('M186 196h24M160 214h40M214 222h46M128 236h52M206 241h40', '#b9cf9c', 1.2, 'opacity=".5"')}
      ${path('M168 208q34 12 70 0-8 12-35 12t-35-12Z', INK)}${[[187, 200], [219, 201]].map(([x, y]) => `${dot(x, y - 7, 4.2, INK)}${path(`M${x - 5} ${y + 12}q1-17 5-17t6 17Z`, INK)}`).join('')}${line('M182 196l-14 26M223 198l18 20', INK, 2.4)}
      ${[[0, 1], [400, -1]].map(([x, s]) => `<g transform="translate(${x} 0) scale(${s} 1)">${path('M0 0h96q-20 26-40 34 30-2 46 14-34 0-50 14 30 4 44 30-32-14-50-2 22 16 24 50-20-32-38-32 14 30 4 66-6-42-36-60Z', '#0c2117')}${path('M0 250v-96q40 4 58 34-24-12-36-6 36 14 48 44-24-20-38-16 22 16 26 40Z', '#071711')}${line('M34 0q14 80-6 130M58 0q4 46-10 70', '#0c2117', 4)}${line('M6 190q30-40 70-46M10 220q34-20 70-8', '#1f4630', 2)}</g>`).join('')}`),

    'house-turns': () => wrap([[0, '#0f1030'], [.6, '#3b2c55'], [1, '#77506a']], glow('win', '#ffcf6e', .9), `
      ${stars(23, 70, 210)}
      ${[96, 122, 150, 184].map((r, i) => `<ellipse cx="200" cy="120" rx="${r}" ry="${r * .62}" fill="none" stroke="#d6b8d8" stroke-width="${1.6 - i * .25}" stroke-dasharray="${40 + i * 22} ${18 + i * 9} 6 ${14 + i * 6}" opacity="${.5 - i * .08}"/>`).join('')}
      <g transform="rotate(-17 200 122)">
        ${path('M130 180l8 12 14-4 10 22 12-12 8 30 12-26 14 16 8-24 16 8 6-16 12 2 8-8Z', '#241a22')}${line('M168 196q-4 20-18 30M222 196q10 16 6 34M200 210v24', '#241a22', 2)}
        ${path('M138 106h124v76H138Z', '#0d0a12')}${path('M130 108l34-38h72l34 38Z', '#171020')}${path('M184 72V44l16-24 16 24v28Z', '#0d0a12')}${rect(150, 50, 12, 34, '#0d0a12')}${rect(240, 56, 12, 34, '#0d0a12')}${path('M224 108l20-22 20 22Z', '#0d0a12')}
        ${line('M130 108h140M138 182h124M164 70h72', '#8b6c84', 1.2)}
        ${times(2, r => times(5, c => path(`M${146 + c * 23} ${134 + r * 30}v-12a6 6 0 0112 0v12Z`, r === 0 && c === 3 ? '#ffcf6e' : '#2d2440')))}
        ${dot(221, 127, 30, 'url(#win)')}${line('M221 117v17M215 126h12', '#3a2410', 1)}${rect(192, 168, 16, 14, '#2d2440')}${dot(200, 52, 6, '#2d2440', 'stroke="#8b6c84"')}
      </g>
      <g stroke="${BONE}" stroke-width="2" fill="none" stroke-linecap="round" opacity=".85">
        <g transform="translate(60 74) rotate(38)"><path d="M0 0v34M0 18h18v16M18 18l2 0M0 2h4v16"/></g>
        <g transform="translate(336 58) rotate(-22)"><circle r="13"/><path d="M0-8V0l6 4M-7 13l-3 7M7 13l3 7"/></g>
        <g transform="translate(322 182) rotate(19)"><rect x="-14" y="-18" width="28" height="36"/><ellipse rx="7" ry="10"/></g>
        <g transform="translate(78 182) rotate(-48)"><path d="M0-4a6 6 0 110 .1M0 2v30M0 24h8M0 32h6"/></g>
      </g>`),

    'ward-nine': () => wrap([[0, '#0c1718'], [1, '#16282a']], glow('lamp', '#f4f0c8', .7) + glow('door', '#ffd27a', .8), `
      ${path('M0 0L156 66h88L400 0Z', '#203437')}${path('M0 250l156-86h88l156 86Z', '#122123')}${path('M0 0l156 66v98L0 250Z', '#3c5a57')}${path('M400 0L244 66v98l156 86Z', '#33504e')}
      ${line('M0 0l156 66M400 0L244 66M0 250l156-86M400 250l-156-86M156 66h88v98h-88Z', '#8fb1a6', 1)}
      ${line('M0 170l156-36M400 170l-156-36', '#9cc0b2', 3, 'opacity=".45"')}
      ${times(5, i => line(`M${200 + (i - 2) * 22} 164L${200 + (i - 2) * 100} 250`, '#2b4547', 1))}${line('M130 178h140M92 200h216M40 228h320', '#2b4547', 1)}
      ${[[14, 40], [68, 30], [112, 20]].map(([x, w]) => { const t = k => k * .42 + 6, b = k => 250 - k * .551; return [path(`M${x} ${b(x)}V${t(x) + 22}L${x + w} ${t(x + w) + 20}V${b(x + w)}Z`, '#16292a', 'stroke="#8fb1a6" stroke-width="1"'), path(`M${400 - x} ${b(x)}V${t(x) + 22}L${400 - x - w} ${t(x + w) + 20}V${b(x + w)}Z`, '#132425', 'stroke="#8fb1a6" stroke-width="1"')].join(''); }).join('')}
      ${dot(200, 112, 62, 'url(#door)')}${rect(178, 86, 44, 78, '#4b3522')}${rect(184, 92, 32, 24, '#f7d587')}
      <text x="200" y="112" font-family="Georgia,serif" font-size="23" text-anchor="middle" fill="#3a2410">9</text>${dot(214, 130, 2.4, GOLD)}
      ${line('M200 0v36', INK, 2)}${path('M186 46q2-12 14-12t14 12Z', INK)}${dot(200, 49, 34, 'url(#lamp)')}${dot(200, 48, 4, '#fffbe0')}
      <g transform="rotate(-11 84 205)">${rect(34, 168, 100, 92, BONE)}<text x="84" y="183" font-family="Georgia,serif" font-size="9" letter-spacing="1.5" text-anchor="middle" fill="#2a1d10">ADMISSION</text>${line('M44 193h80M44 201h70M44 209h76M44 217h52', '#8a7652', 1.4)}${line('M46 238h76', '#5b4a30', 1)}${line('M50 235q6-16 9-4t9-6q2 14 10 4t9-3q1 10 9 3t18-3', '#1c2a52', 1.8)}</g>`),

    'vellmouth-1': () => wrap([[0, '#160d0e'], [1, '#341c17']], glow('flame', '#ffc25a', .85) + grad('pane', [[0, '#243a55'], [1, '#48687a']]), `
      ${path('M132 160V72q0-42 68-60 68 18 68 60v88Z', 'url(#pane)')}${line('M200 12v148M166 34v126M234 34v126M132 72h136M132 116h136', '#0d0708', 4)}
      ${(() => { const r = rand(5); return times(46, () => { const x = 136 + r() * 128, y = 30 + r() * 116; return line(`M${x.toFixed(0)} ${y.toFixed(0)}l-4 12`, '#b7cbd6', .8, 'opacity=".45"'); }); })()}
      ${path('M0 0h122q4 60-30 96t-24 84H0Z', '#4a1a1c')}${path('M400 0H278q-4 60 30 96t24 84h68Z', '#4a1a1c')}${line('M24 0q14 90-6 180M56 0q18 70-20 130M376 0q-14 90 6 180M344 0q-18 70 20 130', '#2a0d10', 5)}
      ${[76, 128, 272, 324].map(x => `${path(`M${x - 20} 196V112q0-20 20-22 20 2 20 22v84Z`, '#0d0708')}${line(`M${x - 11} 186v-70q11-14 22 0v70`, '#5a3a24', 1.5)}${dot(x, 90, 4, '#0d0708')}`).join('')}
      ${path('M40 180h320l40 30v10H0v-10Z', '#2b170f')}${line('M40 180h320M0 210h400', '#a5763c', 2)}${rect(0, 218, W, 32, '#0d0708')}
      ${dot(200, 128, 108, 'url(#flame)', 'class="flicker"')}${rect(194, 140, 12, 44, BONE)}${path('M200 112c9 12 9 22 0 28-9-6-9-16 0-28Z', '#ffd774')}${path('M200 124c4 6 4 11 0 14-4-3-4-8 0-14Z', '#fff6d0')}${path('M184 184h32l6 8h-44Z', '#c79a4b')}
      <g transform="rotate(-8 108 198)">${rect(68, 184, 82, 32, '#d9c79a')}${line('M68 184l41 20 41-20', '#8a7246', 1.4)}${dot(109, 204, 8, '#a32d27')}${dot(109, 204, 4, 'none', 'stroke="#5e1512" stroke-width="1.2"')}</g>
      ${line('M262 202l44-8', '#d8cfb4', 3)}${path('M306 194q18-18 34-16-6 16-30 20Z', '#cfc4a4')}`),

    'vellmouth-2': () => wrap([[0, '#0a1114'], [1, '#1a2c2e']], glow('bellglow', '#8fe0c6', .5), `
      ${[[0, '#31474a'], [34, '#263a3e'], [66, '#1c2e32'], [94, '#122024']].map(([k, c]) => path(`M${k} 250V${118 + k * .25}a${200 - k} ${112 - k * .55} 0 01${400 - 2 * k} 0V250Z`, c, 'stroke="#56706c" stroke-width="1.4"')).join('')}
      ${[[0, 200, 112, 118], [34, 166, 93, 126]].map(([k, rx, ry, y]) => times(11, i => { const a = Math.PI * (1.08 + i * .084), x1 = 200 + Math.cos(a) * rx, y1 = y + k * .25 * (k ? 1 : 0) + Math.sin(a) * ry; return line(`M${x1.toFixed(0)} ${y1.toFixed(0)}l${(Math.cos(a) * -30).toFixed(0)} ${(Math.sin(a) * -18).toFixed(0)}`, '#56706c', 1); })).join('')}
      ${[26, 52, 318, 344].map((x, i) => times(3, r => `${rect(x + (i % 2 ? 4 : 0), 132 + r * 30, 30, 20, '#081012', 'stroke="#4a625f"')}${line(`M${x + 8 + (i % 2 ? 4 : 0)} ${146 + r * 30}h14`, '#8c7a4c', 3)}`)).join('')}
      ${dot(200, 128, 110, 'url(#bellglow)')}${line('M200 28v36', '#8c7a4c', 3)}${rect(172, 62, 56, 9, '#3a2a18', 'rx="2"')}
      ${path('M181 78q19-14 38 0c6 26 4 54 26 78h-90c22-24 20-52 26-78Z', '#9a7435')}${path('M181 78q10-8 19-8c-12 30-8 60-24 86h-21c22-24 20-52 26-78Z', '#c99d4c')}${rect(150, 154, 100, 10, '#7d5c28', 'rx="4"')}${line('M168 134q32 8 64 0M176 108q24 6 48 0', '#4d3716', 2)}${dot(200, 172, 8, '#3a2a18')}
      ${line('M206 170q18 26 6 46t8 32', '#b59a63', 3, 'stroke-dasharray="5 2"')}
      ${path('M112 214h176l14 36H98Z', '#31444a')}${rect(106, 208, 188, 9, '#52696c')}${line('M150 232h100', '#81989a', 1)}${line('M200 222v24M191 229h18', '#81989a', 2)}
      ${[96, 304].map(x => `${rect(x - 3, 190, 6, 22, '#cfc19a')}${path(`M${x} 176q5 8 0 13-5-5 0-13Z`, '#ffd774')}${rect(x - 8, 212, 16, 4, '#8c7a4c')}`).join('')}`),

    'vellmouth-3': () => wrap([[0, '#070a18'], [.62, '#2c2b4a'], [.63, '#0b1622'], [1, '#04080d']], glow('halo', '#f0dcae', .65) + glow('lant', '#ffbb52', .9), `
      ${stars(31, 55, 110)}${dot(200, 118, 140, 'url(#halo)')}${path('M112 156a88 88 0 11176 0Z', '#efe0b4')}${dot(170, 112, 14, '#d8c796')}${dot(232, 98, 8, '#d8c796')}${dot(220, 136, 10, '#d8c796')}
      ${line('M108 128q60-12 96 2t92-6', '#3a3558', 6, 'opacity=".7"')}
      ${[[34, 30, 9], [52, 46, 12], [78, 26, 8], [318, 24, 8], [340, 52, 13], [366, 34, 10]].map(([x, h, w]) => path(`M${x - w / 2} 157l2-${h} ${w * .45}-6 ${w * .45} 5 1 ${h + 1}Z`, '#090d17')).join('')}
      ${(() => { const r = rand(9); return times(70, i => { const y = 159 + r() * r() * 90, d = Math.abs(y - 159) / 90, mid = r() < .55, x = mid ? 200 + (r() - .5) * (150 - d * 60) : r() * 400, w = 6 + r() * 26; return line(`M${(x - w / 2).toFixed(0)} ${y.toFixed(0)}h${w.toFixed(0)}`, mid ? '#efe0b4' : '#5d6f8c', 1 + d, `opacity="${(mid ? .8 - d * .5 : .45).toFixed(2)}"`); }); })()}
      ${path('M118 196q76 22 170-2-10 30-78 30t-92-28Z', INK)}${line('M122 199q74 18 160-2', '#8c7a4c', 1.4)}
      ${path('M186 198q2-34 16-40 4-10 12-8t6 12q12 8 12 36Z', INK)}${line('M208 182L128 232M214 182l80 38', INK, 4)}${path('M128 232l-14 12-5-5 13-11ZM294 220l16 10-4 7-17-10Z', INK)}
      ${line('M272 196v-38q0-8-10-8', INK, 3)}${dot(262, 162, 34, 'url(#lant)', 'class="flicker"')}${rect(256, 154, 12, 16, '#ffd27a')}${line('M256 154h12M256 170h12M262 150v4', INK, 2)}`),

    'last-lamp': () => wrap([[0, '#080d14'], [.7, '#1b2c36'], [1, '#26383c']], glow('one', '#ffc45c', .95), `
      ${stars(41, 30, 80)}${path('M338 34a22 22 0 1018 34 18 18 0 11-18-34Z', BONE, 'opacity=".8"')}
      ${path('M0 40h34V24h10v16h44v36h30v26h26v22h20v68H0Z', '#101b22')}${path('M400 70h-40V46h-10v24h-46v40h-32v22h-36v60h164Z', '#101b22')}
      ${path('M248 192V88l58-36 58 36v104Z', '#0a1116')}${line('M242 92l64-41 64 41', '#2f434a', 3)}${rect(330, 50, 12, 28, '#0a1116')}
      ${times(3, r => times(3, c => rect(264 + c * 32, 98 + r * 29, 18, 20, '#1d2d35', 'stroke="#2f434a"')))}${dot(305, 137, 46, 'url(#one)', 'class="flicker"')}${rect(296, 127, 18, 20, '#ffcf6e')}${line('M305 127v20M296 137h18', '#3a2410', 1.4)}${path('M300 147v-7q0-5 4-5 1-6 4-3t1 5q4 1 4 10Z', '#2a1a0c')}
      ${rect(294, 166, 22, 26, '#14222a', 'stroke="#2f434a"')}
      ${path('M0 192h400v58H0Z', '#0d161b')}${times(6, r => { const y = 196 + r * r * 1.4 + r * 4; return times(20, c => line(`M${c * 22 + (r % 2) * 11 - 6} ${y.toFixed(0)}q6-3 13 0`, '#2b3f47', 1.4)); })}
      ${[[62, 208, 1], [122, 196, .74], [164, 190, .55], [194, 187, .4], [214, 186, .3]].map(([x, y, s]) => `<g transform="translate(${x} ${y}) scale(${s})" stroke="#05080a" fill="none"><path d="M0 0V-120" stroke-width="6"/><path d="M-9 0h18M-12-106h24" stroke-width="5"/><path d="M-13-148h26l-5 28h-16Z" fill="#33464e" stroke-width="3"/><path d="M-17-148L0-162l17 14ZM0-162v-8" fill="#05080a" stroke-width="3"/></g>`).join('')}
      ${line('M22 232L86 92', '#8a6a3c', 4)}${path('M82 92q2-12 12-16-2 10-6 17Z', '#8a6a3c')}${line('M74 208l20-92M94 208l14-90M79 186h19M83 166h18M88 146h17M92 128h16', '#5a4a34', 2.4)}`),

    'waterline': () => wrap([[0, '#0b1418'], [1, '#395358']], glow('port', '#ffca68', .8), `
      ${path('M30 0q40 34 90 26t80 18 100-10 100 14V0Z', '#101c22')}
      ${line('M96 0L82 54l16-4-22 58', '#e9f2ee', 2, 'opacity=".75"')}
      <g transform="rotate(14 210 160)">
        ${rect(176, 62, 24, 56, '#0a0d0f')}${rect(176, 72, 24, 9, '#8e3027')}${rect(226, 68, 24, 50, '#0a0d0f')}${rect(226, 78, 24, 9, '#8e3027')}
        ${line('M108 118V44M312 118V58M108 44l-42 78M108 44l68 30M312 58l36 64M312 58l-62 20', '#0a0d0f', 2.6)}
        ${rect(138, 114, 146, 32, '#1a2428')}${times(9, i => rect(148 + i * 15, 122, 8, 11, '#ffca68'))}${line('M134 114h154M60 140h300', '#788c8c', 1.4)}
        ${path('M48 144h316l-22 62H86Z', '#090c0e')}${line('M74 180h280', '#8e3027', 7)}
        ${times(12, i => `${dot(98 + i * 21, 161, 3.6, i === 4 ? '#1a2428' : '#ffca68')}`)}${dot(182, 161, 16, 'url(#port)')}
      </g>
      ${[[58, 24], [34, 12]].map(([r, o]) => dot(52, 40, r, 'none', `stroke="#cfe0dc" stroke-width=".5" opacity="${o / 100}"`)).join('')}
      ${[[188, '#2d474d', 0], [204, '#1d333a', 26], [224, '#0f2027', 8]].map(([y, c, dx]) => path(`M-60 ${y}${times(8, () => `q18-16 36-3q6-12 20-6 -8 2 -8 10 8-4 16 0`)}V250H-60Z`, c, `transform="translate(${dx} 0)"`)).join('')}
      ${(() => { const r = rand(3); return times(120, () => { const x = r() * 440, y = r() * 240; return line(`M${x.toFixed(0)} ${y.toFixed(0)}l-8 20`, '#cfe0dc', .7, `opacity="${(.12 + r() * .25).toFixed(2)}"`); }); })()}`),

    'tomorrows-edition': () => wrap([[0, '#0b0f16'], [1, '#27242a']], glow('lamp', '#ffd27a', .8) + grad('paper', [[0, '#efe4c2'], [1, '#bfae82']]), `
      ${path('M20 40h70v-18h16v18h34v150H20Z', '#10141b')}${path('M268 56l52-30 52 30v134H268Z', '#10141b')}
      ${times(3, r => times(3, c => rect(34 + c * 34, 58 + r * 34, 16, 22, r === 1 && c === 2 ? '#e9b451' : '#1d2530')))}${times(3, r => times(2, c => rect(288 + c * 40, 76 + r * 34, 18, 22, '#1d2530')))}
      ${line('M346 190V52', '#05070a', 5)}${path('M334 52h24l-4-22h-16Z', '#ffd27a')}${path('M330 30l16-10 16 10Z', '#05070a')}${dot(346, 42, 58, 'url(#lamp)', 'class="flicker"')}
      ${path('M0 188h400v62H0Z', '#171519')}${line('M0 202h400M0 224h400M60 188l-24 62M180 188l-6 62M300 188l18 62', '#2b272e', 1.4)}
      <g transform="rotate(-9 196 150)">${rect(108, 62, 184, 176, '#0006')}${rect(100, 54, 184, 176, 'url(#paper)')}
        <text x="192" y="78" font-family="Georgia,serif" font-size="17" text-anchor="middle" fill="#1b140c">The Evening Sentinel</text>
        ${line('M110 86h164M110 90h164', '#1b140c', 1)}<text x="192" y="101" font-family="Georgia,serif" font-size="7" letter-spacing="2" text-anchor="middle" fill="#7a1d14">TOMORROW'S EDITION</text>
        ${rect(114, 108, 156, 13, '#1b140c')}${rect(130, 125, 124, 9, '#1b140c')}
        ${times(3, k => times(11, r => line(`M${114 + k * 55} ${144 + r * 7}h${r % 4 === 3 ? 30 : 46}`, '#6d5c3e', 1.6)))}
        ${rect(169, 141, 46, 40, '#3a2d1b')}${dot(192, 154, 8, '#8c7a55')}${path('M178 181q2-18 14-18t14 18Z', '#8c7a55')}
      </g>
      ${(() => { const r = rand(13); return times(70, () => { const x = r() * 420, y = r() * 250; return line(`M${x.toFixed(0)} ${y.toFixed(0)}l-5 14`, '#c5d3e0', .6, `opacity="${(.1 + r() * .22).toFixed(2)}"`); }); })()}`),

    'black-cargo': () => wrap([[0, '#061012'], [.55, '#153a3a'], [1, '#0a1b1d']], glow('leak', '#7dffc4', .8), `
      ${dot(78, 56, 26, '#cfe6d4', 'opacity=".75"')}${dot(90, 50, 24, '#0c2022')}
      ${path('M0 140q30-34 66-30t40 22q-20-12-30 2 24-2 30 22 28-32 70-20t66 4q34-20 70-4t46-8q14-20 42-18v80H0Z', '#1d4a48')}
      ${line('M40 118q22-10 44 4M300 114q24-18 48-6', '#a9d8c4', 2, 'opacity=".6"')}
      ${line('M0 148h400M0 168h400', '#0a1112', 6)}${times(9, i => line(`M${18 + i * 46} 140v54`, '#0a1112', 7))}
      ${path('M0 190h400v60H0Z', '#1b1712')}${times(11, i => line(`M${200 + (i - 5) * 34} 190L${200 + (i - 5) * 66} 250`, '#0b0907', 2))}
      ${dot(208, 150, 120, 'url(#leak)', 'class="flicker"')}
      ${path('M136 104l24-20h122l-22 20Z', '#3f2f1d')}${path('M260 104l22-20v100l-22 26Z', '#2a1f13')}${rect(136, 104, 124, 106, '#513c24')}
      ${[120, 144, 168, 192].map(y => line(`M140 ${y}h116`, '#9dffd2', 2.4, 'opacity=".85"')).join('')}${line('M148 108v98M248 108v98M150 110l96 94', '#33251599', 9)}
      ${line('M128 118L268 196M268 116L128 196', '#0b0d0d', 7)}${line('M128 118L268 196M268 116L128 196', '#8b9a94', 4, 'stroke-dasharray="7 5"')}${rect(184, 144, 26, 24, '#8b7b4c', 'rx="3"')}${line('M189 145v-7a8 8 0 0116 0v7', '#8b7b4c', 4)}${dot(197, 154, 3.4, INK)}
      ${line('M208 0v40', '#0a0d0d', 4)}${line('M208 38v12q0 14-12 12t-6-14', '#0a0d0d', 5)}${line('M208 0v40', '#8a7a52', 1)}
      ${line('M320 232q-36-6-22-18t40-6q14 14-10 18t-30-8 18-10', '#a08a58', 4)}${line('M338 214q30 6 62-12', '#a08a58', 4)}
      ${line('M20 214q40-6 70 8M96 236q20-8 46-2', '#7dffc4', 1.4, 'opacity=".35"')}`)
  };

  // What each story is about, in a line and a few words. Also what the search looks through.
  const ABOUT = {
    'night-mail': ['A train on a line that no longer exists', ['Train', 'Journey', 'Night']],
    'after-hours': ['A night-time job at a museum', ['Museum', 'Heist', 'City']],
    'green-mouth': ['Upriver after a missing expedition', ['Jungle', 'Expedition', 'River']],
    'house-turns': ['A sleeper and a restless house', ['Old house', 'Sleep', 'Haunting']],
    'ward-nine': ['You wake as a patient', ['Sanatorium', 'Hospital', 'Memory']],
    'vellmouth-1': ['A will read by candlelight', ['Inheritance', 'Family', 'Old house']],
    'vellmouth-2': ['Where the family keeps its dead', ['Crypt', 'Family', 'Bell']],
    'vellmouth-3': ['Out on the spring tide', ['Sea', 'Family', 'Boat']],
    'last-lamp': ['A street where the lamps have gone out', ['City', 'Darkness', 'Missing person']],
    'waterline': ['Sabotage on a night crossing', ['Ship', 'Sea', 'Sabotage']],
    'black-cargo': ['Something in the hold must go overboard', ['Ship', 'Sea', 'Cargo']],
    'tomorrows-edition': ['Tonight\'s paper reports your deaths', ['Newspaper', 'City', 'Murder']]
  };

  const made = {};
  const src = id => made[id] || (made[id] = 'data:image/svg+xml,' + encodeURIComponent((ART[id] || ART['last-lamp'])()));
  const img = (id, cls = '') => `<img class="cover ${cls}" src="${src(id)}" alt="" width="400" height="250">`;
  return { img, about: id => ({ line: (ABOUT[id] || [''])[0], tags: (ABOUT[id] || [, []])[1] }), ids: Object.keys(ART) };
})();
