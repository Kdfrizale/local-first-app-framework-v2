/* Game effects. The rule: a routine card stays quiet, and only a big moment gets big. */
(function () {
  "use strict";
  const layer = document.getElementById("fx");
  const canvas = document.getElementById("sparks");
  const flashEl = document.getElementById("flash");
  const app = document.getElementById("app");
  /* less motion: asked for by the device, or switched on in Settings */
  const system = () => !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const calm = () => document.documentElement.classList.contains("calm") || system();
  let g = null, bits = [], running = false, last = 0;
  try { g = canvas.getContext("2d"); } catch (e) { g = null; }

  const rnd = (a, b) => a + Math.random() * (b - a);
  function size() {
    if (!g) return;
    const r = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = window.innerWidth * r; canvas.height = window.innerHeight * r;
    g.setTransform(r, 0, 0, r, 0, 0);
  }
  window.addEventListener("resize", size); size();

  function add(list) {
    if (!g || calm()) return;
    bits.push(...list);
    if (bits.length > 220) bits.splice(0, bits.length - 220);
    if (!running) { running = true; last = 0; requestAnimationFrame(frame); }
  }
  function frame(now) {
    const dt = last ? Math.min((now - last) / 1000, 0.04) : 0.016; last = now;
    g.clearRect(0, 0, window.innerWidth, window.innerHeight);
    bits = bits.filter(p => {
      p.age += dt;
      if (p.age < 0) return true;
      const k = p.age / p.life;
      if (k >= 1) return false;
      p.vy += p.grav * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.spin * dt;
      g.globalAlpha = 1 - k * k * k;
      g.fillStyle = g.strokeStyle = p.color;
      g.save(); g.translate(p.x, p.y); g.rotate(p.rot);
      if (p.kind === "ring") { g.lineWidth = 2.5 * (1 - k) + 0.5; g.beginPath(); g.arc(0, 0, p.size * (1 - Math.pow(1 - k, 4)), 0, Math.PI * 2); g.stroke(); }
      else if (p.kind === "cut") { const reach = p.size * Math.min(1, k * 3); g.lineWidth = 3 * (1 - k); g.beginPath(); g.moveTo(-p.size / 2, 0); g.lineTo(-p.size / 2 + reach, 0); g.stroke(); }
      else if (p.kind === "half") { g.fillRect(-p.size / 2, -p.size * 0.3, p.size, p.size * 0.6); }
      else g.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
      g.restore();
      return true;
    });
    g.globalAlpha = 1;
    if (bits.length) requestAnimationFrame(frame); else running = false;
  }
  const bit = o => Object.assign({ x: 0, y: 0, vx: 0, vy: 0, grav: 900, age: 0, life: 0.6, size: 6, rot: 0, spin: 0, color: "#eee8d8", kind: "chip" }, o);
  const chips = (x, y, n, speed, color) => Array.from({ length: n }, () => bit({ x: x + rnd(-14, 14), y: y + rnd(-10, 10), vx: rnd(-speed, speed), vy: rnd(-speed * 1.3, -speed * 0.2), rot: rnd(0, 6), spin: rnd(-12, 12), size: rnd(4, 8), life: rnd(0.45, 0.8), color }));

  function el(tag, cls, text) { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; }
  function place(node, x, y, ms) { node.style.left = x + "px"; node.style.top = y + "px"; layer.append(node); setTimeout(() => node.remove(), ms); }

  const Fx = {
    calm,
    system,
    /* a card strikes a number: one bright stroke and a few chips */
    hit(x, y, color, streak) {
      add([bit({ x, y, kind: "cut", size: 78, rot: rnd(-0.9, -0.45), grav: 0, life: 0.24, color: "#fff6df" })]);
      add(chips(x, y, 4 + Math.min(streak, 6), 150, color));
    },
    /* zero: the flap splits and its two halves drop away */
    zero(x, y, big, width) {
      const w = width || 70;
      add([bit({ x, y: y - 14, kind: "half", size: w * 0.8, color: "#2f333d", vx: -60, vy: -170, spin: -4, life: 0.75 }),
        bit({ x, y: y + 14, kind: "half", size: w * 0.8, color: "#262a32", vx: 70, vy: -60, spin: 5, life: 0.75 }),
        bit({ x, y, kind: "ring", size: 78 * big, grav: 0, life: 0.5, color: "#d6a956" })]);
      add(chips(x, y, Math.round(12 * big), 260, "#d6a956"));
      add(chips(x, y, Math.round(8 * big), 200, "#eee8d8"));
    },
    shake(level) {
      if (calm()) return;
      app.classList.remove("shake1", "shake2", "shake3");
      void app.offsetWidth;
      app.classList.add("shake" + Math.max(1, Math.min(3, level)));
    },
    flash(color) {
      flashEl.style.setProperty("--c", color);
      flashEl.classList.remove("on"); void flashEl.offsetWidth; flashEl.classList.add("on");
    },
    /* a number that pops off and falls, thrown to one side */
    toss(x, y, text, color) {
      const u = el("u", "toss", text);
      u.style.setProperty("--c", color); u.style.setProperty("--dx", (Math.random() < 0.5 ? -1 : 1) * rnd(26, 52) + "px");
      place(u, x, y, 850);
    },
    /* a quiet line of text that lifts and fades */
    note(x, y, text, color) {
      const u = el("u", "note", text);
      if (color) u.style.setProperty("--c", color);
      place(u, x, y, 1100);
    },
    /* a small slip that travels from one spot to another, used to carry points to the score */
    send(from, to, text) {
      if (calm()) return;
      const n = el("s", "slip", text);
      place(n, from[0], from[1], 330);
      requestAnimationFrame(() => requestAnimationFrame(() => { n.style.transform = "translate(-50%,-50%) translate(" + (to[0] - from[0]) + "px," + (to[1] - from[1]) + "px) scale(.6)"; n.style.opacity = "0.2"; }));
    },
    /* the played card itself lifts out of the hand and lands on its number */
    throwCard(card, to) {
      if (calm() || !card) return;
      const r = card.getBoundingClientRect(), n = card.cloneNode(true);
      n.className = n.className.replace(/\b(deal|sel|off|no)\b/g, "") + " thrown";
      n.removeAttribute("style");
      n.style.left = r.left + "px"; n.style.top = r.top + "px"; n.style.width = (card.offsetWidth || 70) + "px"; n.style.height = (card.offsetHeight || 100) + "px";
      layer.append(n); setTimeout(() => n.remove(), 230);
      const dx = to[0] - (r.left + r.width / 2), dy = to[1] - (r.top + r.height / 2);
      requestAnimationFrame(() => requestAnimationFrame(() => { n.style.transform = "translate(" + dx + "px," + dy + "px) scale(.72) rotate(" + rnd(-9, 9) + "deg)"; }));
    },
    /* the name of the next round */
    title(title, sub, color) {
      layer.querySelectorAll(".title-card").forEach(n => n.remove());
      const b = el("div", "title-card");
      if (color) b.style.setProperty("--c", color);
      const row = el("div", "letters");
      [...title.toUpperCase()].forEach((ch, i) => { const f = el("span", ch === " " ? "gap" : "flap", ch === " " ? "" : ch); f.style.animationDelay = i * 35 + "ms"; row.append(f); });
      b.append(row);
      if (sub) b.append(el("span", "sub", sub));
      layer.append(b); setTimeout(() => b.remove(), 1150);
    },
    /* end of a round: the takings are read out one line at a time. Tapping it skips ahead. */
    sheet(title, rows, onTap, onRow) {
      layer.querySelectorAll(".sheet, .title-card").forEach(n => n.remove());
      const box = el("div", "sheet"), inner = el("div", "paper");
      inner.append(el("b", "head", title));
      rows.forEach(([name, value], i) => {
        const row = el("div", "row"); row.style.animationDelay = 160 + i * 230 + "ms";
        row.append(el("span", "", name), el("strong", "", value));
        inner.append(row);
        setTimeout(() => { if (box.isConnected && onRow) onRow(i); }, 160 + i * 230);
      });
      box.append(inner); box.onclick = () => onTap && onTap();
      layer.append(box);
    },
    clear() { layer.replaceChildren(); bits = []; }
  };
  window.Fx = Fx;
})();
