// The puzzle types the owner approved. RULES (see README, "Puzzles"): every instance is solvable, its shortest
// solution is never over 12 moves, most take 4 to 8, and that shortest number is worked out by a solver, not
// assumed from how it was built. No DOM here: state is plain JSON, view() returns markup, tap() changes the state.
(function () {
  const P = (globalThis.PUZZLES = []);
  const LIMIT = 12;
  const rnd = (R, n) => Math.floor(R() * n);
  const one = (R, a) => a[rnd(R, a.length)];
  const mix = (R, a) => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = rnd(R, i + 1); [b[i], b[j]] = [b[j], b[i]]; } return b; };
  const range = n => Array.from({ length: n }, (_, i) => i);
  // Every button on a board reports as data-v="what:which".
  const cell = (a, v, inner, cls, label) => `<button class="${cls}" data-a="pz" data-v="${a}:${v}" aria-label="${label}">${inner}</button>`;

  P.LIMIT = LIMIT;
  // How many moves this instance should take, by the story's difficulty.
  P.moves = function (difficulty, R = Math.random) {
    if (difficulty === 'Introductory') return 4 + rnd(R, 3);
    if (difficulty === 'Hard') return R() < .75 ? 6 + rnd(R, 3) : 9 + rnd(R, 4);
    return R() < .9 ? 4 + rnd(R, 5) : 9 + rnd(R, 2);
  };

  // ---------- sliding pieces of a picture that is drawn anew each time ----------
  function glyph(R, x, y, s) {
    const pt = () => [x + (rnd(R, 3) - 1) * s, y + (rnd(R, 3) - 1) * s];
    let d = '', last = pt();
    for (let i = 0; i < 4; i++) { const next = pt(); d += `M${last}L${next}`; last = next; }
    return d;
  }
  const polar = (cx, cy, r, deg) => [cx + r * Math.sin((deg * Math.PI) / 180), cy - r * Math.cos((deg * Math.PI) / 180)].map(x => +x.toFixed(2));
  function picture(R) {
    const k = 5 + rnd(R, 5), skip = k < 7 ? 2 : 2 + rnd(R, 2), turn = rnd(R, 360);
    const ink = one(R, ['#eeb24a', '#5aa8a0', '#d0705c', '#a693d8']);
    const star = range(k + 1).map(i => polar(150, 150, 92, turn + (360 / k) * ((i * skip) % k)).join(' ')).join(' L ');
    const runes = range(14).map(i => glyph(R, ...polar(150, 150, 118, turn + i * (360 / 14)), 8)).join('');
    const corners = [[28, 28], [272, 28], [28, 272], [272, 272]].map(([x, y]) => `<path d="${glyph(R, x, y, 15)}" stroke-width="4"/>`).join('');
    const [ax, ay] = polar(150, 150, 190, rnd(R, 360)), [bx, by] = polar(150, 150, 190, rnd(R, 360));
    return `<rect width="300" height="300" fill="#1a2b27"/><g fill="none" stroke="${ink}" stroke-linecap="round" stroke-linejoin="round">` +
      `<circle cx="150" cy="150" r="136" stroke-width="5"/><circle cx="150" cy="150" r="101" stroke-width="3"/><path d="M ${star}" stroke-width="4"/><path d="${runes}" stroke-width="3"/>${corners}` +
      `<path d="M98 150Q150 ${104 + rnd(R, 20)} 202 150Q150 ${178 + rnd(R, 20)} 98 150Z" stroke-width="4" fill="#0e1916"/><circle cx="${138 + rnd(R, 25)}" cy="150" r="13" fill="${ink}"/>` +
      `<path d="M${ax} ${ay}L150 ${60 + rnd(R, 40)}L${bx} ${by}" stroke="#e9dcb8" stroke-width="2.5" opacity=".75"/></g>`;
  }
  // A tap moves the piece tapped, and any between it and the gap, one step toward the gap. That is one move.
  function slide(tiles, at, n) {
    const gap = tiles.indexOf(n * n - 1), row = i => Math.floor(i / n), col = i => i % n;
    if (at === gap || (row(at) !== row(gap) && col(at) !== col(gap))) return false;
    const step = row(at) === row(gap) ? Math.sign(at - gap) : Math.sign(at - gap) * n;
    for (let i = gap; i !== at; i += step) [tiles[i], tiles[i + step]] = [tiles[i + step], tiles[i]];
    return true;
  }
  // Every 3 by 3 arrangement up to the limit, sorted by its fewest moves: a breadth-first search out from whole.
  let layers = null;
  function byDistance() {
    if (layers) return layers;
    layers = [['012345678']];
    const seen = new Set(layers[0]);
    for (let d = 1; d <= LIMIT; d++) {
      const next = [];
      for (const key of layers[d - 1]) for (let at = 0; at < 9; at++) {
        const tiles = key.split('').map(Number);
        if (!slide(tiles, at, 3)) continue;
        const to = tiles.join('');
        if (!seen.has(to)) { seen.add(to); next.push(to); }
      }
      layers.push(next);
    }
    return layers;
  }
  P.push({
    id: 'seal', name: 'The Shattered Seal',
    how: 'Slide the pieces until the picture is whole. Tap any piece in line with the gap.',
    make(want, R = Math.random) {
      const need = Math.min(want, LIMIT), tiles = one(R, byDistance()[need]).split('').map(Number);
      return { n: 3, tiles, need, art: picture(R) };
    },
    solved: p => p.tiles.every((t, i) => t === i),
    solve: p => { p.tiles.sort((a, b) => a - b); },
    tap: (p, a, v) => a === 'tile' && slide(p.tiles, +v, p.n),
    view(p, caption = 'As it should be') {
      const { n } = p, s = 300 / n, done = this.solved(p);
      return `<div class="goalpic"><svg viewBox="0 0 300 300">${p.art}</svg><span>${caption}</span></div>` +
        `<div class="grid seal" style="--n:${n}">${p.tiles.map((t, i) => (t === n * n - 1 && !done ? '<i class="gap"></i>' : cell('tile', i, `<svg viewBox="${(t % n) * s} ${Math.floor(t / n) * s} ${s} ${s}">${p.art}</svg>`, 'piece', `Piece ${i + 1}`))).join('')}</div>`;
    }
  });

  // ---------- turn the gas pipes until every lamp is fed ----------
  const SIDES = [[1, 0, -1], [2, 1, 0], [4, 0, 1], [8, -1, 0]]; // bit, dx, dy: north, east, south, west
  const opposite = b => (b < 4 ? b << 2 : b >> 2);
  const turnMask = m => ((m << 1) | (m >> 3)) & 15;
  function fed(p, cells = p.cells) {
    const seen = new Set([p.source]), q = [p.source];
    while (q.length) {
      const i = q.pop(), x = i % p.w, y = Math.floor(i / p.w);
      for (const [b, dx, dy] of SIDES) {
        const nx = x + dx, ny = y + dy, j = ny * p.w + nx;
        if (cells[i] & b && nx >= 0 && nx < p.w && ny >= 0 && ny < p.h && cells[j] & opposite(b) && !seen.has(j)) { seen.add(j); q.push(j); }
      }
    }
    return seen;
  }
  const leaks = p => p.cells.some((m, i) => SIDES.some(([b, dx, dy]) => {
    const x = (i % p.w) + dx, y = Math.floor(i / p.w) + dy;
    return m & b && (x < 0 || x >= p.w || y < 0 || y >= p.h || !(p.cells[y * p.w + x] & opposite(b)));
  }));
  // The fewest taps that reach any arrangement that counts as solved, if that is below `bound`.
  function cheapest(p, bound) {
    const { w, h } = p, set = Array(w * h);
    const turns = p.cells.map(m => { const out = []; for (let v = m, k = 0; k < 4; k++, v = turnMask(v)) if (!out.some(o => o[0] === v)) out.push([v, k]); return out; });
    let best = bound;
    (function place(i, cost) {
      if (i === w * h) { if (fed(p, set).size === w * h) best = cost; return; }
      const x = i % w, y = Math.floor(i / w), north = y ? (set[i - w] & 4 ? 1 : 0) : 0, west = x ? (set[i - 1] & 2 ? 8 : 0) : 0;
      for (const [m, k] of turns[i]) {
        if (cost + k >= best || (m & 1) !== north || (m & 8) !== west || (x === w - 1 && m & 2) || (y === h - 1 && m & 4)) continue;
        set[i] = m;
        place(i + 1, cost + k);
      }
    })(0, 0);
    return best;
  }
  P.push({
    id: 'gas', name: 'The Gas Lines',
    how: 'Tap a pipe to turn it. Carry gas from the valve to every lamp, with no open ends.',
    make(want, R = Math.random) {
      const need = Math.min(want, LIMIT), [w, h] = need <= 6 ? [4, 4] : need <= 9 ? [4, 5] : [5, 5];
      for (;;) {
        const cells = Array(w * h).fill(0), source = rnd(R, w * h);
        // A random tree reaching every square, grown from the valve.
        const seen = new Set([source]), stack = [source];
        while (stack.length) {
          const i = stack[R() < .7 ? stack.length - 1 : rnd(R, stack.length)], x = i % w, y = Math.floor(i / w);
          const open = SIDES.filter(([, dx, dy]) => x + dx >= 0 && x + dx < w && y + dy >= 0 && y + dy < h && !seen.has((y + dy) * w + x + dx));
          if (!open.length) { stack.splice(stack.indexOf(i), 1); continue; }
          const [b, dx, dy] = one(R, open), j = (y + dy) * w + x + dx;
          cells[i] |= b; cells[j] |= opposite(b); seen.add(j); stack.push(j);
        }
        const p = { w, h, source, need, answer: [...cells], cells };
        // Turn a few pieces away from the answer, by exactly as many taps as wanted.
        let left = need;
        for (const i of mix(R, range(w * h))) {
          const m = cells[i];
          if (!left) break;
          if (m === 15) continue;
          const straight = m === 5 || m === 10, k = straight ? 1 : Math.min(left, 1 + rnd(R, 3));
          for (let t = 4 - k; t; t--) p.cells[i] = turnMask(p.cells[i]);
          left -= k;
        }
        // Another arrangement may be nearer than the one it was built from: throw those away.
        if (!left && !this.solved(p) && cheapest(p, need) === need) return p;
      }
    },
    shortest: p => cheapest(p, 99),
    solved: p => !leaks(p) && fed(p).size === p.cells.length,
    solve: p => { p.cells = [...p.answer]; },
    tap(p, a, v) { if (a !== 'pipe') return false; p.cells[+v] = turnMask(p.cells[+v]); return true; },
    view(p) {
      const lit = fed(p);
      return `<div class="grid pipes" style="--n:${p.w}">${p.cells.map((m, i) => {
        const on = lit.has(i), ends = SIDES.filter(([b]) => m & b), c = on ? '#eeb24a' : '#6c7a70';
        const arms = ends.map(([, dx, dy]) => `<path d="M30 30L${30 + dx * 30} ${30 + dy * 30}"/>`).join('');
        const top = i === p.source ? `<rect x="18" y="18" width="24" height="24" rx="4" fill="#b94636" stroke="#e9dcb8" stroke-width="2"/><path d="M23 30H37M30 23V37" stroke="#e9dcb8" stroke-width="3"/>`
          : ends.length === 1 ? `<circle cx="30" cy="30" r="13" fill="${on ? '#ffd47e' : '#1a2b27'}" stroke="${c}" stroke-width="3"/>${on ? '<path d="M30 20q7 9 0 17-7-8 0-17z" fill="#c2571f"/>' : ''}` : `<circle cx="30" cy="30" r="6" fill="${c}"/>`;
        return cell('pipe', i, `<svg viewBox="0 0 60 60"><g stroke="${c}" stroke-width="9" fill="none">${arms}</g>${top}</svg>`, 'pipe', `Pipe ${i + 1}${on ? ', lit' : ''}`);
      }).join('')}</div>`;
    }
  });

  // ---------- put out every candle; each touch spreads ----------
  const SPREADS = { cross: [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]], corner: [[0, 0], [1, 1], [-1, 1], [1, -1], [-1, -1]], line: [[0, 0], [1, 0], [-1, 0]] };
  // What one touch flips, as a number with one bit per candle.
  function reach(n, spread, i) {
    const x = i % n, y = Math.floor(i / n);
    return SPREADS[spread].reduce((bits, [dx, dy]) => (x + dx >= 0 && x + dx < n && y + dy >= 0 && y + dy < n ? bits | (1 << ((y + dy) * n + x + dx)) : bits), 0);
  }
  // The fewest touches that put everything out: solve over two, then try every set of touches that changes nothing.
  function fewest(n, spread, lit) {
    const size = n * n, pivots = [], still = [];
    // Each row is [candles it flips, which touches make it].
    for (let i = 0; i < size; i++) {
      let flips = reach(n, spread, i), uses = 1 << i;
      for (const [bit, f, u] of pivots) if (flips & bit) { flips ^= f; uses ^= u; }
      if (flips) pivots.push([flips & -flips, flips, uses]); else still.push(uses);
    }
    let want = lit, touches = 0;
    for (const [bit, f, u] of pivots) if (want & bit) { want ^= f; touches ^= u; }
    if (want) return Infinity;
    let best = Infinity;
    for (let m = 0; m < 1 << still.length; m++) {
      let t = touches;
      still.forEach((s, k) => { if (m & (1 << k)) t ^= s; });
      let count = 0;
      for (; t; t &= t - 1) count++;
      best = Math.min(best, count);
    }
    return best;
  }
  const bitsOf = lit => lit.reduce((b, on, i) => (on ? b | (1 << i) : b), 0);
  const flame = on => `<svg viewBox="0 0 60 60"><rect x="23" y="30" width="14" height="24" rx="2" fill="#e9dcb8"/><path d="M30 30v-5" stroke="#2a1d10" stroke-width="2"/>${on ? '<circle cx="30" cy="17" r="15" fill="#eeb24a" opacity=".22"/><path d="M30 5q11 13 0 21-11-8 0-21z" fill="#eeb24a"/><path d="M30 14q5 6 0 11-5-5 0-11z" fill="#fff0c4"/>' : '<path d="M30 24q-5-6 0-11t0-9" stroke="#6c7a70" stroke-width="2" fill="none"/>'}</svg>`;
  P.push({
    id: 'candles', name: 'Snuff the Candles',
    how: 'Put every candle out. Touching one also flips others, in the shape shown.',
    make(want, R = Math.random) {
      let need = Math.min(want, LIMIT);
      for (;; need--) {
        // Bigger boards for longer answers: small ones cannot hold them.
        for (const n of need <= 5 ? [3] : need <= 7 ? mix(R, [3, 4]).concat(5) : [5]) {
          for (let tries = 0; tries < 400; tries++) {
            const spread = one(R, Object.keys(SPREADS));
            const lit = mix(R, range(n * n)).slice(0, need).reduce((b, i) => b ^ reach(n, spread, i), 0);
            if (lit && fewest(n, spread, lit) === need) return { n, spread, need, lit: range(n * n).map(i => (lit >> i) & 1) };
          }
        }
      }
    },
    shortest: p => fewest(p.n, p.spread, bitsOf(p.lit)),
    solved: p => p.lit.every(v => !v),
    solve: p => { p.lit = p.lit.map(() => 0); },
    tap(p, a, v) {
      if (a !== 'candle') return false;
      const bits = reach(p.n, p.spread, +v);
      p.lit = p.lit.map((on, i) => on ^ ((bits >> i) & 1));
      return true;
    },
    view(p) {
      const key = range(9).map(i => { const hit = SPREADS[p.spread].some(([dx, dy]) => dx === (i % 3) - 1 && dy === Math.floor(i / 3) - 1); return `<i class="${hit ? (i === 4 ? 'me' : 'hit') : ''}"></i>`; }).join('');
      return `<div class="spread"><div>${key}</div><span>A touch on the middle one flips these</span></div><div class="grid candles" style="--n:${p.n}">${p.lit.map((on, i) => cell('candle', i, flame(on), 'candle', `Candle ${i + 1}, ${on ? 'lit' : 'out'}`)).join('')}</div>`;
    }
  });

  // ---------- shift the crates until the chest reaches the door ----------
  const W = 6, EXIT_ROW = 2;
  const squares = (k, at) => range(k.len).map(i => (k.across ? k.lane * W + at + i : (at + i) * W + k.lane));
  function slides(crates, pos) {
    const taken = Array(W * W).fill(false);
    crates.forEach((k, i) => squares(k, pos[i]).forEach(s => (taken[s] = true)));
    const out = [];
    crates.forEach((k, i) => {
      for (const dir of [-1, 1]) for (let at = pos[i] + dir; at >= 0 && at + k.len <= W; at += dir) {
        const front = dir < 0 ? at : at + k.len - 1;
        if (taken[k.across ? k.lane * W + front : front * W + k.lane]) break;
        out.push([i, at]);
      }
    });
    return out;
  }
  // Every arrangement reachable from here (packed into one number each) and how many slides each is from
  // letting the chest out. Positions run 0 to 4, so five to the power of the crate number holds them.
  function explore(crates, start, cap) {
    const place = crates.map((_, i) => 5 ** i), first = start.reduce((n, at, i) => n + at * place[i], 0);
    const keys = [first], index = new Map([[first, 0]]), links = [];
    for (let h = 0; h < keys.length; h++) {
      const key = keys[h], at = crates.map((_, i) => Math.floor(key / place[i]) % 5), near = [];
      for (const [i, to] of slides(crates, at)) {
        const next = key + (to - at[i]) * place[i];
        let n = index.get(next);
        if (n === undefined) { n = keys.length; if (n >= cap) return null; index.set(next, n); keys.push(next); }
        near.push(n);
      }
      links.push(near);
    }
    const far = new Int16Array(keys.length).fill(-1), queue = [];
    keys.forEach((key, i) => { if (key % 5 === W - 2) { far[i] = 0; queue.push(i); } });
    for (let h = 0; h < queue.length; h++) for (const n of links[queue[h]]) if (far[n] < 0) { far[n] = far[queue[h]] + 1; queue.push(n); }
    return { far, pos: i => crates.map((_, k) => Math.floor(keys[i] / place[k]) % 5) };
  }
  P.push({
    id: 'crates', name: 'The Crate Jam',
    how: 'Slide the crates, only along their length, until the gold chest reaches the door. Tap a crate, then a lit square.',
    make(want, R = Math.random) {
      const need = Math.min(want, LIMIT), count = need <= 5 ? 7 : need <= 8 ? 9 : 11, began = Date.now();
      let best = null;
      for (let tries = 0; ; tries++) {
        // Settle for the nearest one so far rather than keep a player waiting.
        if (best && (tries > 600 || Date.now() - began > 900)) return best;
        const crates = [{ len: 2, across: true, lane: EXIT_ROW }], pos = [W - 2], taken = new Set(squares(crates[0], pos[0]));
        for (let t = 0; t < 80 && crates.length < count; t++) {
          const k = { len: R() < .28 ? 3 : 2, across: R() < .45, lane: rnd(R, W) };
          if (k.across && k.lane === EXIT_ROW) continue;
          const at = rnd(R, W - k.len + 1), s = squares(k, at);
          if (s.some(x => taken.has(x))) continue;
          s.forEach(x => taken.add(x)); crates.push(k); pos.push(at);
        }
        const found = explore(crates, pos, 12000);
        if (!found) continue;
        let top = 0;
        for (const d of found.far) if (d > top) top = d;
        const aim = Math.min(need, top);
        if (!aim || (aim < need && best && aim <= best.need)) continue;
        const ties = [];
        found.far.forEach((d, i) => { if (d === aim) ties.push(i); });
        const made = { crates, pos: found.pos(one(R, ties)), need: aim, held: -1 };
        if (aim === need) return made;
        if (aim >= Math.min(4, need)) best = made;
      }
    },
    shortest: p => { const found = explore(p.crates, p.pos, 1e6); return found.far[0]; },
    solved: p => p.pos[0] === W - 2,
    solve(p) { const found = explore(p.crates, p.pos, 1e6); p.pos = found.pos(found.far.indexOf(0)); p.held = -1; },
    reach: (p, i) => slides(p.crates, p.pos).filter(([k]) => k === i).map(([, at]) => at),
    tap(p, a, v) {
      if (this.solved(p)) return false;
      if (a === 'crate') { p.held = p.held === +v ? -1 : +v; return true; }
      if (a === 'slide' && p.held >= 0 && this.reach(p, p.held).includes(+v)) { p.pos[p.held] = +v; p.held = -1; return true; }
      return false;
    },
    view(p) {
      const pct = n => `${(100 * n) / W}%`;
      const box = (r, c, h, w) => `top:${pct(r)};left:${pct(c)};height:${pct(h)};width:${pct(w)}`;
      const blocks = p.crates.map((k, i) => `<button class="crate ${i ? '' : 'chest'} ${p.held === i ? 'held' : ''}" data-a="pz" data-v="crate:${i}" aria-label="${i ? `Crate ${i}` : 'The chest'}" style="${k.across ? box(k.lane, p.pos[i], 1, k.len) : box(p.pos[i], k.lane, k.len, 1)}"><i></i></button>`).join('');
      let spots = '';
      if (p.held >= 0) {
        const k = p.crates[p.held], now = p.pos[p.held];
        // Light the square the crate's leading end would come to rest on.
        spots = this.reach(p, p.held).map(at => { const s = at > now ? at + k.len - 1 : at; return `<button class="spot" data-a="pz" data-v="slide:${at}" aria-label="Slide here" style="${k.across ? box(k.lane, s, 1, 1) : box(s, k.lane, 1, 1)}"></button>`; }).join('');
      }
      return `<div class="yard">${blocks}${spots}<span class="exit" style="top:${pct(EXIT_ROW)};height:${pct(1)}">Door</span></div>`;
    }
  });

  // ---------- code locks, scored like the code puzzle in the board game's rules ----------
  // Each wrong guess is told only how many pieces are right and in place, and how many are right but elsewhere.
  // Length and number of choices go by level: 3, 4 or 5, as the owner set them.
  P.level = difficulty => ({ Introductory: 0, Intermediate: 1, Hard: 2 })[difficulty] ?? 1;
  const stroke = d => `<path d="${d}" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>`;
  const SIGNS = [
    ['Moon', '#9fc3ee', '<path d="M31 7a18 18 0 1 0 10 27A15 15 0 0 1 31 7z" fill="currentColor"/>'],
    ['Eye', '#c79bf0', stroke('M5 24q19-20 38 0q-19 20-38 0z') + '<circle cx="24" cy="24" r="6" fill="currentColor"/>'],
    ['Key', '#f3c14b', stroke('M18 12a8 8 0 1 0 .1 0M18 28v15M18 36h9M18 43h7')],
    ['Flame', '#f27f45', '<path d="M24 4q19 18 10 33q-10 12-20 0q-7-12 3-21q0 9 6 9q6-9 1-21z" fill="currentColor"/>'],
    ['Spiral', '#7fd28a', stroke('M24 24a4 4 0 0 1 8 0a9 9 0 0 1-18 0a14 14 0 0 1 28 0a18 18 0 0 1-36 2')],
    ['Hourglass', '#e9dcb8', stroke('M12 6h24M12 42h24M14 7q0 12 10 17q10-5 10-17M14 41q0-12 10-17q10 5 10 17') + '<path d="M17 40q7-10 14 0z" fill="currentColor"/>'],
    ['Trident', '#4fc7c2', stroke('M24 12v32M9 8v10q0 9 15 9t15-9V8M24 6v8')],
    ['Bell', '#ec7f9d', '<path d="M24 6q13 0 13 17q0 9 5 12H6q5-3 5-12Q11 6 24 6z" fill="currentColor"/><circle cx="24" cy="41" r="4" fill="currentColor"/>']
  ];
  const sign = i => `<svg viewBox="0 0 48 48" style="color:${SIGNS[i][1]}" aria-hidden="true">${SIGNS[i][2]}</svg>`;
  const STAR = '<svg class="lk-pip in" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2l3 7 7 .6-5.3 4.7 1.6 7.2-6.3-3.8-6.3 3.8 1.6-7.2L2 9.6 9 9z" fill="currentColor"/></svg>';
  const GLASS = '<svg class="lk-pip out" viewBox="0 0 24 24" aria-hidden="true"><circle cx="10" cy="10" r="6.5" fill="none" stroke="currentColor" stroke-width="3"/><path d="M15 15l6 6" stroke="currentColor" stroke-width="3.5" stroke-linecap="round"/></svg>';
  function score(code, guess) {
    let exact = 0, shared = 0;
    const left = {};
    code.forEach(c => (left[c] = (left[c] || 0) + 1));
    guess.forEach((g, i) => { if (g === code[i]) exact++; if (left[g] > 0) { shared++; left[g]--; } });
    return { exact, near: shared - exact };
  }
  function lock(id, name, how, pieces, face, label) {
    return {
      id, name, how, score, byLevel: true,
      make(level, R = Math.random) {
        const n = 3 + level, set = pieces(n, R);
        return { n, set, code: range(n).map(() => one(R, set)), tries: [], row: Array(n).fill(null) };
      },
      solved: p => p.tries.length > 0 && p.tries[p.tries.length - 1].every((g, i) => g === p.code[i]),
      solve(p) { p.tries.push([...p.code]); },
      tap(p, a, v) {
        if (this.solved(p)) return false;
        const empty = p.row.indexOf(null);
        if (a === 'pick' && empty >= 0 && p.set.includes(+v)) p.row[empty] = +v;
        else if (a === 'spot' && p.row[+v] !== null) p.row[+v] = null;
        else if (a === 'try' && empty < 0) { p.tries.push(p.row); p.row = Array(p.n).fill(null); }
        else return false;
        return true;
      },
      view(p) {
        const done = this.solved(p), row = inner => `<div class="lk-try" style="--n:${p.n}">${inner}</div>`;
        const tried = p.tries.map(g => {
          const { exact, near } = score(p.code, g);
          return row(g.map(x => `<span class="lk-cell" role="img" aria-label="${label(x)}">${face(x)}</span>`).join('') +
            `<span class="lk-result" data-exact="${exact}" data-near="${near}" role="img" aria-label="${exact} in place, ${near} elsewhere">${STAR.repeat(exact)}${GLASS.repeat(near)}${exact + near ? '' : '<em>none</em>'}</span>`);
        }).join('');
        const open = done ? '' : row(p.row.map((s, i) => cell('spot', i, s === null ? '' : face(s), 'lk-cell open', `Spot ${i + 1}, ${s === null ? 'empty' : label(s)}`)).join('') + '<span class="lk-result"></span>');
        const keys = done ? '' : `<div class="lk-pad">${p.set.map(i => cell('pick', i, face(i), 'lk-key', label(i))).join('')}</div><div class="row lk-go"><button class="go big" data-a="pz" data-v="try:0" ${p.row.includes(null) ? 'disabled' : ''}>Guess</button></div>`;
        return `<p class="muted lk-legend">${STAR} right piece, right place<br>${GLASS} right piece, wrong place</p><div class="lk-tries">${tried}${open}</div>${keys}`;
      }
    };
  }
  P.push(lock('sigils', 'The Sigil Lock', 'Find the code. Fill every bracket, then guess. A sign can be used more than once.',
    (n, R) => mix(R, range(SIGNS.length)).slice(0, n).sort((a, b) => a - b), sign, i => SIGNS[i][0]));
  P.push(lock('numbers', 'The Number Lock', 'Find the code. Fill every bracket, then guess. A number can be used more than once.',
    n => range(n).map(i => i + 1), i => `<em>${i}</em>`, i => `${i}`));

  P.get = id => P.find(x => x.id === id);
})();
