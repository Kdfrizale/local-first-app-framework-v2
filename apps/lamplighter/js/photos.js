// The player's own tile photos: stored on this device only, straightened from four tapped corners.
(function () {
  const P = (globalThis.Photos = {});
  const mem = new Map();
  let db = null;
  P.persistent = false;

  const open = () => new Promise((res, rej) => {
    const r = indexedDB.open('keeper-tiles', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('tiles');
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });

  P.load = async function () {
    try {
      db = await open();
      await new Promise((res, rej) => {
        const cur = db.transaction('tiles').objectStore('tiles').openCursor();
        cur.onsuccess = () => { const c = cur.result; if (!c) return res(); mem.set(c.key, c.value); c.continue(); };
        cur.onerror = () => rej(cur.error);
      });
      P.persistent = true;
    } catch {
      db = null;
      try { for (const [k, v] of Object.entries(JSON.parse(localStorage.getItem('keeper.photos') || '{}'))) mem.set(k, v); P.persistent = true; } catch {}
    }
  };
  P.get = id => mem.get(id);
  const persist = async (id, val) => {
    try {
      if (db) await new Promise((res, rej) => { const tx = db.transaction('tiles', 'readwrite'); val ? tx.objectStore('tiles').put(val, id) : tx.objectStore('tiles').delete(id); tx.oncomplete = res; tx.onerror = tx.onabort = () => rej(tx.error); });
      else localStorage.setItem('keeper.photos', JSON.stringify(Object.fromEntries(mem)));
      return true;
    } catch { return false; }
  };
  P.set = async (id, val) => { mem.set(id, val); return persist(id, val); };
  P.remove = async id => { mem.delete(id); return persist(id, null); };

  // ---------- straightening ----------
  // Solve for the map from the output rectangle to the four tapped points (TL, TR, BR, BL).
  P.homography = function (w, h, q) {
    const src = [[0, 0], [w, 0], [w, h], [0, h]], A = [];
    for (let i = 0; i < 4; i++) {
      const [u, v] = src[i], [x, y] = q[i];
      A.push([u, v, 1, 0, 0, 0, -u * x, -v * x, x], [0, 0, 0, u, v, 1, -u * y, -v * y, y]);
    }
    for (let c = 0; c < 8; c++) {
      let best = c;
      for (let r = c + 1; r < 8; r++) if (Math.abs(A[r][c]) > Math.abs(A[best][c])) best = r;
      [A[c], A[best]] = [A[best], A[c]];
      for (let r = 0; r < 8; r++) if (r !== c) { const f = A[r][c] / A[c][c]; for (let k = c; k < 9; k++) A[r][k] -= f * A[c][k]; }
    }
    return A.map((row, i) => row[8] / row[i]);
  };
  function warp(source, quad, w, h) {
    const sw = source.width, sh = source.height, s = source.getContext('2d').getImageData(0, 0, sw, sh).data;
    const out = document.createElement('canvas'); out.width = w; out.height = h;
    const g = out.getContext('2d'), img = g.createImageData(w, h), d = img.data;
    const [a, b, c, e, f, k, m, n] = P.homography(w, h, quad);
    for (let y = 0, o = 0; y < h; y++) for (let x = 0; x < w; x++, o += 4) {
      const z = m * x + n * y + 1, fx = Math.max(0, Math.min(sw - 1.001, (a * x + b * y + c) / z)), fy = Math.max(0, Math.min(sh - 1.001, (e * x + f * y + k) / z));
      const x0 = fx | 0, y0 = fy | 0, tx = fx - x0, ty = fy - y0, i = (y0 * sw + x0) * 4;
      for (let ch = 0; ch < 3; ch++) d[o + ch] = (s[i + ch] * (1 - tx) + s[i + 4 + ch] * tx) * (1 - ty) + (s[i + sw * 4 + ch] * (1 - tx) + s[i + sw * 4 + 4 + ch] * tx) * ty;
      d[o + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    return out;
  }

  const readImage = file => new Promise((res, rej) => {
    const url = URL.createObjectURL(file), im = new Image();
    im.onload = () => { res(im); URL.revokeObjectURL(url); };
    im.onerror = () => rej(new Error('That file could not be read as a picture. Try a JPEG or PNG.'));
    im.src = url;
  });
  function toCanvas(im, turns, max = 1500) {
    const k = Math.min(1, max / Math.max(im.width, im.height)), w = Math.round(im.width * k), h = Math.round(im.height * k);
    const cv = document.createElement('canvas'); cv.width = turns % 2 ? h : w; cv.height = turns % 2 ? w : h;
    const g = cv.getContext('2d'); g.translate(cv.width / 2, cv.height / 2); g.rotate((turns * Math.PI) / 2); g.drawImage(im, -w / 2, -h / 2, w, h);
    return cv;
  }

  // A set's printed symbol: frame it with a square, which is all that is kept.
  P.symbol = function (id, name, done) {
    const el = document.createElement('div');
    el.className = 'overlay editor';
    el.setAttribute('role', 'dialog');
    document.body.appendChild(el);
    let src = null, at = null, size = 0;
    const close = () => { el.remove(); done && done(); };
    const head = sub => `<div class="ed-head"><div><h2>${name} symbol</h2><p class="muted">${sub}</p></div><button data-e="close">Close</button></div>`;
    const fileInput = '<label class="btn go" for="symfile">Take or choose a photo<input id="symfile" type="file" accept="image/*" hidden></label>';
    function start() {
      const has = P.get(id);
      el.innerHTML = head('Find the symbol printed on a tile or card from this set, and photograph it close up.') +
        (has ? `<img class="symnow" src="${has.img}" alt="Your symbol"><div class="row">${fileInput}<button data-e="remove">Use our mark again</button></div>` : `<div class="row">${fileInput}</div>`);
    }
    // The square, kept inside the picture.
    function frame() {
      const half = size / 2;
      at = [Math.max(half, Math.min(src.width - half, at[0])), Math.max(half, Math.min(src.height - half, at[1]))];
      return [at[0] - half, at[1] - half];
    }
    function pick() {
      const short = Math.min(src.width, src.height);
      at = [src.width / 2, src.height / 2]; size = short * .25;
      el.innerHTML = head('Tap the symbol, then size the square around it.') +
        `<div class="crop"><canvas></canvas><svg viewBox="0 0 ${src.width} ${src.height}"></svg></div>
        <label class="slider"><span>Square size</span><input type="range" min="5" max="100" value="25"></label><button class="go" data-e="save">Save symbol</button>`;
      const cv = el.querySelector('canvas'); cv.width = src.width; cv.height = src.height; cv.getContext('2d').drawImage(src, 0, 0);
      const svg = el.querySelector('.crop svg');
      const draw = () => { const [x, y] = frame(); svg.innerHTML = `<rect x="${x}" y="${y}" width="${size}" height="${size}" fill="none" stroke="#f2b33d" stroke-width="${short / 120}"/>`; };
      let held = false;
      const move = ev => { const b = svg.getBoundingClientRect(); at = [((ev.clientX - b.left) / b.width) * src.width, ((ev.clientY - b.top) / b.height) * src.height]; draw(); };
      svg.onpointerdown = ev => { held = true; move(ev); try { svg.setPointerCapture(ev.pointerId); } catch {} };
      svg.onpointermove = ev => { if (held) move(ev); };
      svg.onpointerup = svg.onpointercancel = () => (held = false);
      el.querySelector('input[type=range]').oninput = ev => { size = (short * ev.target.value) / 100; draw(); };
      draw();
    }
    el.addEventListener('change', async ev => {
      const f = ev.target.files && ev.target.files[0];
      if (!f) return;
      try { src = toCanvas(await readImage(f), 0); pick(); } catch (e) { el.insertAdjacentHTML('beforeend', `<p class="rule">${e.message}</p>`); }
    });
    el.addEventListener('click', async ev => {
      const b = ev.target.closest('[data-e]');
      if (!b) return;
      if (b.dataset.e === 'close') close();
      if (b.dataset.e === 'remove') { await P.remove(id); start(); }
      if (b.dataset.e === 'save') {
        const [x, y] = frame(), out = document.createElement('canvas');
        out.width = out.height = 128;
        out.getContext('2d').drawImage(src, x, y, size, size, 0, 0, 128, 128);
        if (await P.set(id, { img: out.toDataURL('image/jpeg', .9) })) close();
        else el.insertAdjacentHTML('beforeend', '<p class="rule">This browser would not save the photo. It will be kept until you close the page.</p>');
      }
    });
    start();
  };

  // Full-screen editor for one tile side. Calls done() after saving or closing.
  P.edit = function (id, def, done) {
    const [W, H] = def.size, ow = Math.round(W * 90), oh = Math.round(H * 90);
    const el = document.createElement('div');
    el.className = 'overlay editor';
    el.setAttribute('role', 'dialog');
    document.body.appendChild(el);
    let image = null, turns = 0, src = null, quad = null, result = null;
    let doors = new Set((P.get(id) && P.get(id).doors) || Object.keys(def.doors));
    const close = () => { el.remove(); done && done(); };
    const head = sub => `<div class="ed-head"><div><h2>${def.name}</h2><p class="muted">${sub}</p></div><button data-e="close">Close</button></div>`;
    const fileInput = '<label class="btn go" for="tilefile">Take or choose a photo<input id="tilefile" type="file" accept="image/*" hidden></label>';
    const slots = () => { const all = []; for (const [side, n] of [['N', W / 3.5], ['S', W / 3.5], ['W', H / 3.5], ['E', H / 3.5]]) for (let i = 0; i < n; i++) all.push(side + i); return all; };
    const slotStyle = s => { const [x, y] = Engine.slot(def, s); return `left:${(x / W) * 100}%;top:${(-y / H) * 100}%`; };

    function start() {
      const has = P.get(id);
      el.innerHTML = head('Lay the tile flat in even light and shoot from straight above.') +
        (has ? `<div class="shot" style="aspect-ratio:${W}/${H}"><img src="${has.img}" alt="Your photo"></div><div class="row">${fileInput}<button data-e="doors">Edit doorways</button><button data-e="remove">Remove photo</button></div>` : `<div class="row">${fileInput}</div>`);
    }
    function corners() {
      src = toCanvas(image, turns);
      const x = src.width * .1, y = src.height * .1;
      quad = [[x, y], [src.width - x, y], [src.width - x, src.height - y], [x, src.height - y]];
      el.innerHTML = head('Drag the four dots onto the tile corners. Dot 1 goes on the corner with the printed name.') +
        `<div class="crop"><canvas></canvas><svg viewBox="0 0 ${src.width} ${src.height}"></svg></div><div class="row"><button data-e="turn">Turn photo</button><button class="go" data-e="straighten">Straighten</button></div>`;
      const cv = el.querySelector('canvas'); cv.width = src.width; cv.height = src.height; cv.getContext('2d').drawImage(src, 0, 0);
      const svg = el.querySelector('.crop svg');
      const r = Math.max(src.width, src.height) * .035;
      const draw = () => { svg.innerHTML = `<polygon points="${quad.join(' ')}" fill="none" stroke="#f2b33d" stroke-width="${r / 5}"/>` + quad.map((p, i) => `<circle cx="${p[0]}" cy="${p[1]}" r="${r}" fill="#f2b33dcc" stroke="#14100d"/><text x="${p[0]}" y="${p[1] + r * .4}" font-size="${r * 1.2}" text-anchor="middle" fill="#14100d">${i + 1}</text>`).join(''); };
      draw();
      let grab = -1;
      const at = ev => { const b = svg.getBoundingClientRect(); return [Math.max(0, Math.min(src.width, ((ev.clientX - b.left) / b.width) * src.width)), Math.max(0, Math.min(src.height, ((ev.clientY - b.top) / b.height) * src.height))]; };
      svg.onpointerdown = ev => { const p = at(ev); grab = quad.map((q, i) => [Math.hypot(q[0] - p[0], q[1] - p[1]), i]).sort((a, b) => a[0] - b[0])[0][1]; try { svg.setPointerCapture(ev.pointerId); } catch {} };
      svg.onpointermove = ev => { if (grab >= 0) { quad[grab] = at(ev); draw(); } };
      svg.onpointerup = svg.onpointercancel = () => (grab = -1);
    }
    function doorStep() {
      const url = result || (P.get(id) && P.get(id).img);
      el.innerHTML = head('Tap each spot where the tile has a doorway. Gold means doorway.') +
        `<div class="shot doors" style="aspect-ratio:${W}/${H}"><img src="${url}" alt="Straightened tile">${slots().map(s => `<button class="slot ${doors.has(s) ? 'on' : ''}" style="${slotStyle(s)}" data-e="slot" data-s="${s}" aria-pressed="${doors.has(s)}" aria-label="Doorway spot ${s}"></button>`).join('')}</div>
        <div class="row">${image ? '<button data-e="back">Redo corners</button>' : ''}<button class="go" data-e="save">Save tile</button></div>`;
    }

    el.addEventListener('change', async ev => {
      const f = ev.target.files && ev.target.files[0];
      if (!f) return;
      try { image = await readImage(f); turns = 0; corners(); } catch (e) { el.insertAdjacentHTML('beforeend', `<p class="rule">${e.message}</p>`); }
    });
    el.addEventListener('click', async ev => {
      const b = ev.target.closest('[data-e]');
      if (!b) return;
      const a = b.dataset.e;
      if (a === 'close') close();
      if (a === 'turn') { turns = (turns + 1) % 4; corners(); }
      if (a === 'back') corners();
      if (a === 'straighten') { result = warp(src, quad, ow, oh).toDataURL('image/jpeg', .85); doorStep(); }
      if (a === 'doors') doorStep();
      if (a === 'slot') { const s = b.dataset.s; doors.has(s) ? doors.delete(s) : doors.add(s); b.classList.toggle('on'); b.setAttribute('aria-pressed', doors.has(s)); }
      if (a === 'save') {
        const ok = await P.set(id, { img: result || P.get(id).img, doors: [...doors] });
        if (ok) close(); else el.insertAdjacentHTML('beforeend', '<p class="rule">This browser would not save the photo. It will be kept until you close the page.</p>');
      }
      if (a === 'remove') { await P.remove(id); start(); }
    });
    start();
  };
})();
