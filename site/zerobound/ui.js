/* Screens, touch handling and the timing of every effect. Rules live in core.js, content in data.js. */
(function () {
  "use strict";
  const C = window.NCore, D = window.NData, Sound = window.Sound, Fx = window.Fx, A = window.NAch;
  /* only the installed build has this; the preview page plays the same game without it */
  const PWA = window.Pwa || null;
  const Music = window.Music || { unlock() {}, scene() {}, muted: () => true, toggle() {} };
  const app = document.getElementById("app");
  /* saved keys don't carry the name, so a rename keeps every save */
  const SAVE = "numbergame.save", PROFILE = "numbergame.profile";
  const FAM_HEX = { nudge: "#8fb6d8", cut: "#e0b35c", trick: "#bea3d6", sweep: "#97c4a8", guard: "#b9c0c9" };
  const SHAPE = { nudge: "●", cut: "◆", trick: "▲", sweep: "✦", guard: "■" };
  const LINE = ["#d6a956", "#6f9fc4", "#c8503f"];
  const LINE_NAME = ["Brass line", "Blue line", "Red line"];

  const ICONS = {
    music: '<path d="M9 18V6l11-2v12" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><circle cx="6.5" cy="18" r="2.8" fill="currentColor"/><circle cx="17.5" cy="16" r="2.8" fill="currentColor"/>',
    musicoff: '<path d="M9 18V6l11-2v12" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" opacity=".45"/><circle cx="6.5" cy="18" r="2.8" fill="currentColor" opacity=".45"/><circle cx="17.5" cy="16" r="2.8" fill="currentColor" opacity=".45"/><path d="M4 4l16 16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>',
    on: '<path d="M4 9v6h4l5 4V5L8 9H4z" fill="currentColor"/><path d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
    off: '<path d="M4 9v6h4l5 4V5L8 9H4z" fill="currentColor"/><path d="M16 9l6 6M22 9l-6 6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
    sword: '<path d="M19 4h-4l-8 8 5 5 8-8V4zM6 13l5 5M8 16l-4 4" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>',
    fight: '<path d="M5 5l12 12M19 5L7 17M5 15l4 4M19 15l-4 4" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>',
    elite: '<path d="M12 3l8 9-8 9-8-9z" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round"/><circle cx="12" cy="12" r="2.4" fill="currentColor"/>',
    event: '<path d="M9 9a3 3 0 1 1 4.5 2.6c-1 .6-1.5 1.2-1.5 2.4M12 18.5v.5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/>',
    shop: '<circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M14.5 9.5c-.6-1-3.7-1.4-4 .4-.3 2 4.2 1.4 4 3.7-.2 2-3.5 1.8-4.5.6M12 6.5v11" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
    rest: '<path d="M5 10h11v4a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5zM16 11h1.5a2.5 2.5 0 0 1 0 5H16M8 3v3M12 3v3" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>',
    boss: '<path d="M4 18h16M4 18l-1-11 5 4 4-7 4 7 5-4-1 11" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/>',
    deck: '<path d="M8 3h11v14H8zM5 6v15h11" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>',
    gear: '<circle cx="12" cy="12" r="3.2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 2.8v3M12 18.2v3M2.8 12h3M18.2 12h3M5.5 5.5l2.1 2.1M16.4 16.4l2.1 2.1M18.5 5.5l-2.1 2.1M7.6 16.4l-2.1 2.1" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>'
  };
  const SVG = "http://www.w3.org/2000/svg";
  function icon(name, cls) {
    const s = document.createElementNS(SVG, "svg");
    s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("class", "icon " + (cls || "")); s.setAttribute("aria-hidden", "true");
    s.innerHTML = ICONS[name];
    return s;
  }

  /* ---------- saved things ---------- */
  const read = k => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };
  const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* private mode: play without saving */ } };
  /* a stored profile with anything it lacks filled in, and nothing in it the game no longer knows */
  function profile(saved) {
    const p = A.upgrade(Object.assign({ speed: 1, buzz: true, calm: false, act1: false, act2: false, win: false, maxPressure: 0, relics: [], bosses: [], kills: 0, runs: 0, wins: 0, best: 0, daily: {}, lessons: [] }, saved || {}));
    p.relics = p.relics.filter(k => D.RELICS[k]); p.bosses = p.bosses.filter(k => D.BOSSES[k]); p.met = p.met.filter(k => D.BOSSES[k]);
    p.cards = p.cards.filter(k => A.CARD_IDS.includes(k));
    return p;
  }
  const blank = () => profile();
  let P = profile(read(PROFILE));
  let S = { screen: "home", run: null };
  const save = () => write(SAVE, S);
  const saveProfile = () => write(PROFILE, P);
  const live = run => run && run.phase !== "over" && run.tutorial === null;
  const modeOf = run => (run && run.mode === "siege" ? "siege" : "run");
  /* each mode keeps its own game in progress: S.run is the one in front of you, the other waits in S.parked */
  const held = mode => (live(S.run) && modeOf(S.run) === mode ? S.run : (S.parked && S.parked[mode]) || null);
  function bring(mode) {
    S.parked = S.parked || {};
    if (live(S.run) && modeOf(S.run) === mode) return;
    if (live(S.run)) S.parked[modeOf(S.run)] = S.run;
    S.run = S.parked[mode] || null;
    delete S.parked[mode];
  }
  const unlocked = k => !D.KITS[k].need || !!P[D.KITS[k].need];
  const today = () => { const d = new Date(), p = n => String(n).padStart(2, "0"); return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate()); };

  /* Unlocks and records are read off the run after every step, so nothing is missed. */
  function note(run) {
    if (!run || run.tutorial !== null) return;
    const add = (list, x) => { if (x && !list.includes(x)) list.push(x); };
    const fresh = [];
    const unlock = (flag, text) => { if (!P[flag]) { P[flag] = true; fresh.push(text); } };
    A.seen(P, run);
    run.relics.forEach(r => add(P.relics, r));
    const siege = run.mode === "siege";
    if (siege) P.siegeBest = Math.max(P.siegeBest, run.stats.fights);
    run.stats.bosses.forEach(b => add(P.bosses, b));
    if (run.stats.bosses.length >= 1) unlock("act1", "Deck unlocked: " + D.KITS.surgeon.name);
    if (run.stats.bosses.length >= 2) unlock("act2", "Deck unlocked: " + D.KITS.collider.name);
    if (run.won && !siege) {
      unlock("win", "Deck unlocked: " + D.KITS.gambler.name);
      const next = Math.min(D.PRESSURE.length - 1, run.pressure + 1);
      if (next > P.maxPressure) { P.maxPressure = next; fresh.push("Pressure " + next + " unlocked"); }
    }
    if (run.phase === "over" && !run.counted && siege) {
      run.counted = true;
      P.sieges++; if (run.won) P.siegeWins++;
      P.kills += run.stats.kills;
      run.record = run.score > P.siegeScore;
      P.siegeScore = Math.max(P.siegeScore, run.score);
    }
    if (run.phase === "over" && !run.counted) {
      run.counted = true;
      P.runs++; if (run.won) P.wins++;
      P.kills += run.stats.kills;
      run.record = run.score > P.best;
      P.best = Math.max(P.best, run.score);
      if (run.daily) P.daily[run.daily] = Math.max(P.daily[run.daily] || 0, run.score);
    }
    if (fresh.length) run.unlocks = (run.unlocks || []).concat(fresh);
    saveProfile();
    award();
  }

  function award() {
    const fresh = A.check(P, today());
    if (!fresh.length) return;
    saveProfile();
    fresh.forEach(a => toast("Achievement: " + a.name));
    Sound.bonus();
  }
  function toast(text) {
    let box = document.getElementById("toasts");
    if (!box) { box = el("div", { id: "toasts", "aria-live": "polite" }); document.body.append(box); }
    const t = el("div", { class: "toast" }, text);
    box.append(t);
    setTimeout(() => t.remove(), 3200);
  }
  function buzz(pattern) { if (P.buzz && navigator.vibrate) try { navigator.vibrate(pattern); } catch (e) { /* no motor, no matter */ } }

  /* ---------- small builders ---------- */
  function el(tag, attrs, ...kids) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === null || v === undefined || v === false) continue;
      if (k === "onclick") n.onclick = v; else if (k === "class") n.className = v; else n.setAttribute(k, v === true ? "" : v);
    }
    n.append(...kids.flat(Infinity).filter(x => x !== null && x !== undefined && x !== false && x !== ""));
    return n;
  }
  const btn = (label, onclick, cls, attrs) => el("button", Object.assign({ type: "button", class: "btn " + (cls || ""), onclick }, attrs), label);

  const freshUi = () => ({ sel: null, first: null, undo: [], help: false, busy: false, dealt: "", shown: null, announced: false, tallying: false, seq: 0, queue: [], info: "", picking: null, chosen: null, sure: false });
  let ui = freshUi(), demoTimer = null, dom = null;

  /* Beats of an animation. They die with their screen, and a tap can run whatever is left at once. */
  const pace = () => (P.speed === 2 ? 0.55 : 1);
  function later(ms, fn) {
    const mine = ui, job = {};
    job.run = () => { const at = mine.queue.indexOf(job); if (at < 0 || ui !== mine) return; mine.queue.splice(at, 1); clearTimeout(job.timer); fn(); };
    mine.queue.push(job);
    job.timer = setTimeout(job.run, Fx.calm() ? Math.min(ms, 120) : ms * pace());
  }
  function hurry() { const mine = ui; while (ui === mine && mine.queue.length) mine.queue[0].run(); return ui === mine; }
  function lock(on) { ui.busy = on; document.body.dataset.busy = on ? "1" : ""; }
  const MOTION = ["spawn", "hit", "no", "lunge", "deal"];
  function restart(node, cls) {
    if (!node) return;
    node.classList.remove(cls); if (MOTION.includes(cls)) node.classList.remove(...MOTION);
    void node.offsetWidth; node.classList.add(cls);
  }
  function center(node) { const r = node.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }

  /* ---------- split-flap numbers ---------- */
  function paint(box, text, turning) {
    const old = box.dataset.shown || "";
    box.replaceChildren(...[...text].map((d, i) => el("span", { class: "flap" + (turning && old && old[old.length - text.length + i] !== d ? " turn" : "") }, d)));
    box.dataset.shown = text;
  }
  function flaps(value, box) {
    const text = String(value), f = box || el("span", { class: "flaps" });
    if (f.dataset.v === text) return f;
    clearInterval(f.roller);
    paint(f, text, !!f.dataset.v);
    f.dataset.v = text; f.setAttribute("aria-label", text);
    return f;
  }
  function roll(box, from, to) {
    clearInterval(box.roller);
    box.dataset.v = String(to); box.setAttribute("aria-label", String(to));
    if (Fx.calm()) { paint(box, String(to), false); return; }
    const gap = Math.abs(from - to), steps = Math.min(Math.max(gap, 2), 6);
    let i = 0;
    const tick = () => {
      i++;
      const value = i >= steps ? to : gap <= 40 ? Math.round(from + (to - from) * i / steps) : Math.floor(Math.random() * Math.max(from, to));
      paint(box, String(value), true);
      Sound.clack();
      if (i >= steps) clearInterval(box.roller);
    };
    box.roller = setInterval(tick, 40 * pace());
    tick();
  }

  function go(screen, more) {
    clearInterval(demoTimer);
    ui.queue.forEach(j => clearTimeout(j.timer));
    Object.assign(S, { screen }, more);
    Fx.clear();
    ui = freshUi(); lock(false);
    save(); render();
    window.scrollTo(0, 0);
  }
  /* every change to the run goes through here */
  function set(run, screen) { note(run); S.run = run; go(screen || screenFor(run)); }
  const screenFor = run => ({ map: "map", fight: "fight", reward: "reward", rest: "rest", shop: "shop", event: "event", over: "over", lessondone: "lessondone" })[run.phase];

  /* ---------- shared pieces ---------- */
  function soundButton() {
    const b = el("button", { type: "button", class: "sound", "aria-label": "Sound", "aria-pressed": Sound.muted() ? "false" : "true", onclick: () => {
      Sound.toggle(); b.replaceChildren(icon(Sound.muted() ? "off" : "on")); b.setAttribute("aria-pressed", Sound.muted() ? "false" : "true");
    } }, icon(Sound.muted() ? "off" : "on"));
    const m = el("button", { type: "button", class: "music", "aria-label": "Music", "aria-pressed": Music.muted() ? "false" : "true", onclick: () => {
      Music.toggle(); m.replaceChildren(icon(Music.muted() ? "musicoff" : "music")); m.setAttribute("aria-pressed", Music.muted() ? "false" : "true");
    } }, icon(Music.muted() ? "musicoff" : "music"));
    return [b, m];
  }
  const backButton = (to, label) => el("button", { type: "button", onclick: () => { Sound.back(); go(to); }, "aria-label": label || "Back" }, "←");
  const topBar = (to, title, ...extra) => el("div", { class: "bar" }, backButton(to), el("span", { class: "title" }, title || ""), soundButton(), extra);

  const famOf = id => C.card(id).fam;
  function cardFace(id, opts) {
    const c = C.card(id), o = opts || {};
    return el("button", { type: "button", class: "card fam-" + c.fam + (c.up ? " up" : "") + (o.cls ? " " + o.cls : ""), onclick: o.onclick, style: o.style, "data-id": id, "aria-label": c.face + (c.up ? " upgraded, " : ", ") + c.hint },
      el("i", { class: "band", "aria-hidden": "true" }, SHAPE[c.fam]), el("b", null, c.face), el("span", { class: "note-line" }, c.hint),
      c.cost !== 1 ? el("i", { class: "cost" + (c.cost === 0 ? " free" : "") }, c.cost === 0 ? "free" : String(c.cost)) : null,
      c.up ? el("i", { class: "plus" }, "+") : null);
  }
  const token = (key, onclick, cls) => el("button", { type: "button", class: "token " + D.RELICS[key].tier + (cls ? " " + cls : ""), onclick, "aria-label": D.RELICS[key].name }, D.RELICS[key].glyph);
  const relicTile = (key, onclick, extra) => el("button", { type: "button", class: "tile relic-tile", onclick },
    el("span", { class: "token " + D.RELICS[key].tier }, D.RELICS[key].glyph),
    el("span", { class: "words" }, el("b", null, D.RELICS[key].name), el("span", null, D.RELICS[key].text), extra));

  /* health, coins, deck: the strip at the top of every stop on the route */
  function purse() {
    const run = S.run;
    return el("div", { class: "purse" }, el("span", { class: "life" }, "♥ " + run.hp + "/" + run.maxHp), run.mode === "siege" ? null : el("span", { class: "coins" }, "¢ " + run.coins),
      el("button", { type: "button", class: "deck-btn", "aria-label": "Your deck", onclick: () => { Sound.select(); ui.picking = ui.picking === "view" ? null : "view"; render(); } }, icon("deck"), String(run.deck.length)));
  }
  function relicStrip(onTap) {
    const run = S.run;
    return el("div", { class: "relics" }, run.relics.map(k => token(k, () => { Sound.select(); onTap(k); }, "small")));
  }
  function deckList(title, hint, filter, onPick, back) {
    const run = S.run;
    return el("div", { class: "stack" }, el("h2", null, title), el("p", { class: "muted" }, hint),
      el("div", { class: "grid deck" }, run.deck.map((id, i) => {
        const ok = filter ? filter(id, i) : true;
        const node = cardFace(id, { cls: ok ? (ui.chosen === i ? "sel" : "") : "off", onclick: onPick && ok ? () => { Sound.select(); onPick(i); } : null });
        if (!ok) node.disabled = true;
        return node;
      })),
      btn("Back", () => { Sound.back(); back(); }, "quiet"));
  }
  const viewDeck = () => deckList("Your deck", S.run.deck.length + " cards. Upgraded cards carry a +.", null, null, () => { ui.picking = null; render(); });

  /* ---------- title ---------- */
  const DEMO = [[96, ""], [48, "÷2", "cut"], [8, "⌫1", "trick"], [4, "÷2", "cut"], [2, "÷2", "cut"], [0, "−2", "nudge"]];
  function home() {
    let i = 0;
    const word = el("h1", { class: "word", "aria-label": D.TITLE }, [...D.TITLE.toUpperCase()].map((ch, k) => el("span", { class: ch === " " ? "gap" : "flap drop", style: "animation-delay:" + k * 45 + "ms", "aria-hidden": "true" }, ch === " " ? "" : ch)));
    const num = flaps(DEMO[0][0]), played = el("div", { class: "demo-card blank" }, "→0"), hero = el("div", { class: "hero" }, num);
    demoTimer = setInterval(() => {
      i = (i + 1) % DEMO.length;
      const [v, m, fam] = DEMO[i];
      flaps(v, num);
      played.className = "demo-card" + (fam ? " fam-" + fam : " blank"); played.textContent = m || "→0";
      restart(played, "toss-in"); if (i > 0) restart(hero, "hit");
      if (v === 0) { const [x, y] = center(hero); Fx.zero(x, y, 1, 90); }
    }, 1200);
    const main = held("run"), siege = held("siege"), date = today(), newPlayer = !P.lessons.length && !P.runs && !P.sieges && !main && !siege;
    const resume = mode => () => { bring(mode); Sound.pick(); go(screenFor(S.run)); };
    return el("div", { class: "stack" },
      el("div", { class: "bar" }, el("span", { class: "title" }), soundButton(),
        el("button", { type: "button", class: "gear", "aria-label": "Settings", onclick: () => { Sound.select(); go("settings"); } }, icon("gear"))),
      PWA && PWA.waiting() ? btn("A new version is ready. Update", update_app, "update") : null,
      word, el("p", { class: "tagline" }, "Bring every number to nothing."),
      el("div", { class: "demo" }, hero, played),
      main ? btn("Continue: " + LINE_NAME[main.act], resume("run"), "primary") : null,
      siege ? btn("Continue siege: wave " + (siege.wave + 1), resume("siege"), main ? "" : "primary") : null,
      newPlayer ? btn("Learn in six short lessons", () => { Sound.pick(); startLesson(0); }, "primary") : null,
      btn("New run", () => { Sound.select(); go("newrun", { newMode: "run" }); }, main || siege || newPlayer ? "" : "primary"),
      el("button", { type: "button", class: "tile siege-tile", onclick: () => { Sound.select(); go("newrun", { newMode: "siege" }); } }, el("b", null, "Siege"),
        el("span", null, "Numbers march down three columns. New enemies, bosses and ground as you go. Hold the wall for " + C.SIEGE.waves + " waves." + (P.siegeBest ? " Best: " + P.siegeBest + "." : ""))),
      el("button", { type: "button", class: "tile", onclick: () => { if (held("run") && !ui.sure) { ui.sure = true; Sound.nope(); render(); return; } Sound.pick(); startRun(C.daily(date)); } }, el("b", null, "Daily run"),
        el("span", null, ui.sure ? "Tap again to end your current run and start today's." : "Same route and deck for everyone today." + (P.daily[date] ? " Your best today: " + P.daily[date].toLocaleString() + "." : ""))),
      el("div", { class: "duo" },
        btn("Lessons " + P.lessons.length + "/" + D.LESSONS.length, () => { Sound.select(); go("lessons"); }),
        btn("Codex", () => { Sound.select(); go("codex"); })),
      el("div", { class: "duo" },
        btn("Achievements " + Object.keys(P.ach).length + "/" + A.LIST.length, () => { Sound.select(); go("achievements"); }),
        btn("How to play", () => { Sound.select(); go("how"); })));
  }

  const HOW = [
    "Every number must reach exactly 0. Tap a card, then a number. The tag on a number shows what it will become.",
    "Each kind of card has a color and a shape: ● plus and minus, ◆ divide and root, ▲ digit tricks, ✦ every number, ■ block and draw.",
    "Any card can also be played on your ♥. A two-number card pairs your ♥ with a number (⚔ only takes from you), and −2 hits you only if you tap your ♥. Cards can't take you to zero, and give back at most 6 health a fight.",
    "Some enemies attack with math instead: ÷2, ÷3, ⇄, ✂ or √ on your health. Change your ♥ to make it fail. Block doesn't stop these.",
    "Siege: numbers march down three columns. Each one that reaches the wall hits once, or does its math to your ♥, and is gone. Block soaks the hits. New kinds, ground and bosses arrive as you go: tap a tag above the board for its rule.",
    "Stuck? If your cards get nothing lower for three turns, a free −1 card appears, once a turn, until you get somewhere again. The Odometer and thorns ignore it.",
    "You get 3 plays a turn. Numbers still standing hit you when you end it. The striped red part of your health bar is what you'd lose.",
    "A shorter number hits softer. Blue means protection: ▣ Block soaks up hits for one turn.",
    "Bosses have extra lives, and bodyguards you must clear first. Their ▣ shield takes whatever a card would cut, and the number stays until the shield is gone.",
    "Ride three lines. Fights pay coins and cards. Diamonds are tough fights that pay a relic. Cups let you rest or sharpen a card.",
    "Relics bend the rules. Tap one any time to read it.",
    "Each card in a turn raises your streak. A play scores what you cut, plus 100 per zero, times the streak."];
  function how() {
    return el("div", { class: "stack" }, topBar("home", "How to play"), el("div", { class: "howto" }, el("ul", null, HOW.map(t => el("li", null, t)))),
      el("p", { class: "muted" }, "Leaving a fight is safe. The game saves after every card."));
  }
  function board() {
    return el("div", { class: "stack" }, topBar("settings", "Design board"),
      D.BOARD.map(([head, list]) => [el("h3", null, head), el("div", { class: "paper" }, list.map(t => el("div", { class: "row plain" }, el("span", null, t))))]));
  }

  /* ---------- codex ---------- */
  const RARITY = { common: "Common", uncommon: "Uncommon", rare: "Rare", boss: "Boss" };
  function cardDetail(id) {
    const c = C.card(id), up = C.card(id + "+"), note = D.CARD_NOTES[id];
    const sharper = /^s\d/.test(id) ? up.hint : up.face !== c.face ? "takes " + up.face.slice(1) : up.hint !== c.hint ? up.hint : up.cost === 0 ? "free to play" : "costs 1 play";
    return el("div", { class: "detail", "data-card": id },
      el("b", null, c.face + "  " + c.hint),
      el("p", null, note.text), note.me ? el("p", null, note.me) : null,
      el("small", null, RARITY[c.rarity] + " · " + (c.cost === 0 ? "free" : c.cost + (c.cost === 1 ? " play" : " plays")) + " · upgraded: " + sharper));
  }
  function codex() {
    const tab = ui.tab || "cards", relics = Object.keys(D.RELICS), bosses = Object.keys(D.BOSSES), known = k => P.met.includes(k) || P.bosses.includes(k);
    const pick = id => () => { Sound.select(); ui.info = id; render(); };
    const tabs = el("div", { class: "tabs", role: "tablist" }, [["cards", "Cards " + P.cards.length + "/" + A.CARD_IDS.length], ["relics", "Relics " + P.relics.length + "/" + relics.length], ["bosses", "Bosses " + bosses.filter(known).length + "/" + bosses.length]].map(([t, label]) =>
      btn(label, () => { Sound.select(); ui.tab = t; ui.info = ""; render(); }, t === tab ? "primary" : "", { role: "tab", "aria-selected": t === tab ? "true" : "false" })));
    let body;
    if (tab === "cards") {
      body = [el("div", { class: "grid deck codex" }, A.CARD_IDS.map(id => P.cards.includes(id) ? cardFace(id, { cls: ui.info === id ? "sel" : "", onclick: pick(id) }) : el("span", { class: "card unknown", "aria-label": "A card you haven't seen" }, el("b", null, "?")))),
        ui.info ? cardDetail(ui.info) : el("p", { class: "muted" }, P.cards.length ? "Tap a card to read it." : "Cards show up here once a run puts them in front of you.")];
    } else if (tab === "relics") {
      body = [el("div", { class: "relics big" }, relics.map(k => P.relics.includes(k) ? token(k, pick(k), ui.info === k ? "sel" : "") : el("button", { type: "button", class: "token unknown", "aria-label": "A relic you haven't found", onclick: pick("?" + D.RELICS[k].tier) }, "?"))),
        !ui.info ? el("p", { class: "muted" }, "Tap a relic to read it.") : ui.info[0] === "?" ? el("div", { class: "detail" }, el("b", null, "Not found yet"), el("p", null, ui.info === "?boss" ? "A boss leaves this one behind." : ui.info === "?rare" ? "A rare one." : "A common one.")) : el("div", { class: "detail" }, el("b", null, D.RELICS[ui.info].name), el("p", null, D.RELICS[ui.info].text), el("small", null, RARITY[D.RELICS[ui.info].tier] + " relic"))];
    } else {
      body = [D.BOSSES && bosses.map(k => {
        const b = D.BOSSES[k];
        if (!known(k)) return el("div", { class: "entry unknown" }, el("b", null, "Unknown, " + LINE_NAME[b.act].toLowerCase()));
        return el("div", { class: "entry", "data-boss": k }, el("b", null, b.name, P.bosses.includes(k) ? el("em", null, "✓ beaten") : null),
          el("p", null, b.text), el("small", null, LINE_NAME[b.act] + " · lives " + b.lives.join(", ") + " · shield " + b.shield + " · bodyguards " + b.guards.join(", ")));
      }),
      el("h3", null, "Siege"),
      el("div", { class: "entry" }, el("b", null, "The wall"), el("p", null, "Numbers march down three columns, a row each turn. One that gets through hits once and is gone. " + C.SIEGE.waves + " waves to hold.")),
      el("div", { class: "entry" }, el("b", null, "Spoils"), el("p", null, "After each wave, pick one: a card, a relic, a sharper card, repairs or a thinner deck. A boss ends every third wave and leaves a relic too.")),
      [["Siege bosses", D.SIEGE.bosses], ["Siege numbers", D.SIEGE.kinds], ["Ground", D.SIEGE.twists]].map(([head, set]) => [el("h3", null, head), Object.keys(set).map(k => {
        if (!P.siegeMet.includes(k)) return el("div", { class: "entry unknown" }, el("b", null, "Not seen yet"));
        const n = newsItem(k);
        return el("div", { class: "entry", "data-siege": k }, el("b", null, n.sign + " " + n.name, P.siegeBosses.includes(k) ? el("em", null, "✓ beaten") : null), el("p", null, n.text));
      })]),
      el("h3", null, "Enemy powers"),
      Object.values(D.TRAITS).map(t => el("div", { class: "entry" }, el("b", null, t.label), el("p", null, t.text))),
      Object.values(D.ATTACKS).map(a => el("div", { class: "entry" }, el("b", null, a.face + " attack"), el("p", null, a.text + " " + a.dodge)))];
    }
    return el("div", { class: "stack" }, topBar("home", "Codex"), tabs, body);
  }

  /* ---------- achievements ---------- */
  function achievements() {
    const got = A.LIST.filter(a => P.ach[a.id]).length;
    return el("div", { class: "stack" }, topBar("home", "Achievements"),
      el("h3", null, got + " of " + A.LIST.length),
      A.LIST.map(a => {
        const done = !!P.ach[a.id], at = Math.min(a.goal, a.at(P));
        return el("div", { class: "entry ach" + (done ? " done" : ""), "data-ach": a.id }, el("b", null, a.name, done ? el("em", null, "✓") : null), el("p", null, a.text),
          !done && a.goal > 1 ? el("div", { class: "progress", role: "img", "aria-label": at + " of " + a.goal }, el("i", { style: "width:" + (100 * at / a.goal) + "%" }), el("span", null, at + " / " + a.goal)) : null);
      }),
      el("h3", null, "Records"),
      el("div", { class: "paper" }, [["Runs", P.runs], ["Wins", P.wins], ["Numbers zeroed", P.kills.toLocaleString()], ["Best score", P.best.toLocaleString()], ["Sieges", P.sieges], ["Best siege, waves held", P.siegeBest], ["Best siege score", P.siegeScore.toLocaleString()]].map(([k, v]) => el("div", { class: "row" }, el("span", null, k), el("strong", null, String(v))))));
  }

  /* ---------- settings ---------- */
  function applyMotion() { document.documentElement.classList.toggle("calm", !!P.calm); }
  const setting = (label, value, onclick, note, disabled) => el("button", { type: "button", class: "tile setting", onclick, disabled }, el("b", null, label), el("em", null, value), note ? el("span", null, note) : null);
  function settings() {
    const flip = fn => () => { fn(); Sound.select(); render(); };
    const sys = Fx.system();
    return el("div", { class: "stack" }, el("div", { class: "bar" }, backButton("home"), el("span", { class: "title" }, "Settings")),
      setting("Sound effects", Sound.muted() ? "Off" : "On", () => { Sound.toggle(); render(); }),
      setting("Music", Music.muted() ? "Off" : "On", () => { Music.toggle(); render(); }),
      setting("Game speed", P.speed === 2 ? "Fast" : "Normal", flip(() => { P.speed = P.speed === 2 ? 1 : 2; saveProfile(); })),
      setting("Motion", sys || P.calm ? "Reduced" : "Full", flip(() => { P.calm = !P.calm; saveProfile(); applyMotion(); }), sys ? "Your device asks for less motion." : "Reduced turns off shaking, flying cards and flashes.", sys),
      navigator.vibrate ? setting("Vibration", P.buzz ? "On" : "Off", flip(() => { P.buzz = !P.buzz; saveProfile(); buzz(30); }), "A short buzz when a number goes or you're hit.") : null,
      PWA ? appSettings() : null,
      el("h3", null, "Progress"),
      el("p", { class: "muted" }, "Saved on this device only. No account, and nothing is sent anywhere."),
      PWA ? backupSettings() : null,
      ui.confirm === "reset"
        ? el("div", { class: "confirm" }, el("p", null, "This erases unlocks, records, achievements, the codex and your current run. It can't be undone."),
          btn("Keep my progress", () => { Sound.back(); ui.confirm = null; render(); }, "primary"),
          btn("Erase everything", erase, "danger"))
        : btn("Reset progress", () => { Sound.select(); ui.confirm = "reset"; render(); }),
      btn("Design board", () => { Sound.select(); go("board"); }, "quiet"));
  }
  function erase() {
    const keep = { speed: P.speed, buzz: P.buzz, calm: P.calm };
    P = Object.assign(blank(), keep); saveProfile();
    S.run = null; S.held = null; S.parked = {}; go("home");
    toast("Progress erased");
  }

  /* the installed app: getting it onto the home screen, and new versions */
  function appSettings() {
    const install = PWA.installed() ? el("p", { class: "muted" }, "Installed. It plays with no connection.")
      : PWA.canInstall() ? btn("Install the app", () => { Sound.pick(); PWA.install().then(render); }, "primary")
      : el("p", { class: "muted" }, PWA.ios ? "To install: tap Share, then Add to Home Screen. Do it before you play, because the installed app keeps its own progress." : "To install: open your browser's menu and choose Install app or Add to Home screen.");
    return [el("h3", null, "App"), install,
      PWA.waiting() ? btn("Update now", update_app, "primary") : btn(ui.checked ? "You have the newest version" : "Check for an update", () => { Sound.select(); PWA.check().then(() => { ui.checked = !PWA.waiting(); render(); }); }),
      el("p", { class: "muted small" }, "Version " + PWA.version + ". Updating keeps your progress.")];
  }
  function update_app() { save(); saveProfile(); Sound.pick(); PWA.update(); }

  /* a backup is one small file, for moving to a new phone */
  function backupSettings() {
    const pick = el("input", { type: "file", accept: ".json,application/json", class: "hidden-input", "aria-label": "Backup file" });
    pick.onchange = () => {
      const file = pick.files && pick.files[0];
      if (file) file.text().then(readBackup).catch(() => toast("That file couldn't be read"));
    };
    if (ui.confirm === "restore") return el("div", { class: "confirm" }, el("p", null, "Replace the progress on this device with the backup from " + ui.backup.at + "?"),
      btn("Cancel", () => { Sound.back(); ui.confirm = null; render(); }, "primary"), btn("Replace it", restore, "danger"));
    return [btn("Save a backup", () => {
      const a = el("a", { download: "zerobound-backup-" + today() + ".json", href: URL.createObjectURL(new Blob([JSON.stringify({ app: "zerobound", v: 1, at: today(), run: held("run"), siege: held("siege"), profile: P })], { type: "application/json" })) });
      a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); Sound.select(); toast("Backup saved to your downloads");
    }), btn("Restore a backup", () => { Sound.select(); pick.click(); }), pick];
  }
  function readBackup(text) {
    let data = null;
    try { data = JSON.parse(text); } catch (e) { data = null; }
    if (!data || data.app !== "zerobound" || !data.profile || typeof data.profile !== "object") { toast("That isn't a Zerobound backup"); return; }
    ui.backup = data; ui.confirm = "restore"; render();
  }
  function restore() {
    const data = ui.backup, run = data.run;
    let next;
    try { next = profile(data.profile); } catch (e) { toast("That backup is damaged"); return; }
    P = next; saveProfile(); applyMotion();
    const sound = r => (r && typeof r.phase === "string" && Array.isArray(r.deck) ? r : null);
    S.run = sound(run); S.parked = sound(data.siege) ? { siege: data.siege } : {}; S.held = null;
    go("home");
    toast("Backup restored");
  }

  /* ---------- new run ---------- */
  function newrun() {
    const siege = S.newMode === "siege", pressure = siege ? 0 : Math.min(ui.chosen === null ? P.maxPressure : ui.chosen, P.maxPressure);
    return el("div", { class: "stack" }, topBar("home", siege ? "New siege" : "New run"),
      siege ? el("p", { class: "muted" }, "Your deck gets column cards: −2↓ hits a column and ⇧ pushes one back.") : el("div", { class: "pressure" },
        btn("−", () => { ui.chosen = Math.max(0, pressure - 1); Sound.back(); render(); }, "", { disabled: pressure === 0, "aria-label": "Less pressure" }),
        el("div", null, el("b", null, "Pressure " + pressure), el("span", { class: "muted" }, P.maxPressure === 0 ? "Win a run to raise it." : D.PRESSURE.slice(1, pressure + 1).join(" ") || D.PRESSURE[0])),
        btn("+", () => { ui.chosen = pressure + 1; Sound.select(); render(); }, "", { disabled: pressure >= P.maxPressure, "aria-label": "More pressure" })),
      held(siege ? "siege" : "run") ? el("p", { class: "muted" }, "Starting a new " + (siege ? "siege" : "run") + " ends the one in progress.") : null,
      el("h3", null, "Choose a deck"),
      Object.entries(D.KITS).map(([k, kit]) => {
        const open = unlocked(k);
        return el("button", { type: "button", class: "tile" + (open ? "" : " locked"), disabled: !open, onclick: () => startRun({ kit: k, pressure, seed: Math.floor(Math.random() * 1e9), mode: siege ? "siege" : undefined }) },
          el("b", null, kit.name), el("span", null, open ? kit.blurb : "Locked. " + kit.how + "."),
          open ? el("span", { class: "chips" }, [...new Set(kit.deck)].map(id => el("span", { class: "chip fam-" + famOf(id) }, C.card(id).face))) : null);
      }));
  }
  function startRun(opts) {
    if (PWA) PWA.persist();   /* ask the phone not to clear saved progress when space runs low */
    bring(opts.mode || "run");
    const run = C.newRun(opts);
    Sound.pick();
    set(run);
    if (run.mode === "siege") waveTitle();
    else Fx.title(LINE_NAME[0], "Choose your first stop", LINE[0]);
  }

  /* ---------- lessons ---------- */
  function lessons() {
    return el("div", { class: "stack" }, topBar("home", "Lessons"),
      D.LESSONS.map((l, i) => el("button", { type: "button", class: "tile", onclick: () => { Sound.select(); startLesson(i); } },
        el("b", null, (i + 1) + ". " + l.title), el("span", { class: P.lessons.includes(i) ? "live" : "" }, P.lessons.includes(i) ? "Done" : "About a minute"))));
  }
  /* lessons never replace a run in progress */
  function startLesson(i) {
    const held = live(S.run) ? S.run : S.held || null;
    S.held = held;
    set(C.lesson(i), "fight");
  }
  function leaveFight() {
    if (S.run.tutorial !== null) { S.run = S.held || null; S.held = null; }
    Sound.back(); go("home");
  }
  function lessondone() {
    const i = S.run.tutorial, l = D.LESSONS[i], next = i + 1 < D.LESSONS.length;
    if (!P.lessons.includes(i)) { P.lessons.push(i); saveProfile(); queueMicrotask(award); }
    return el("div", { class: "stack center" }, topBar("home"),
      el("h1", { class: "won" }, "Got it"), el("p", null, "Lesson " + (i + 1) + ": " + l.title),
      next ? btn("Next lesson", () => { Sound.pick(); startLesson(i + 1); }, "primary") : btn("Start your first run", () => { Sound.pick(); S.run = S.held || null; S.held = null; go("newrun", { newMode: "run" }); }, "primary"),
      btn("Title screen", () => { Sound.back(); S.run = S.held || null; S.held = null; go("home"); }, "quiet"));
  }

  /* ---------- the route map ---------- */
  function svg(tag, attrs, ...kids) {
    const n = document.createElementNS(SVG, tag);
    for (const [k, v] of Object.entries(attrs || {})) if (v !== null && v !== undefined) n.setAttribute(k, v);
    n.append(...kids.flat().filter(Boolean));
    return n;
  }
  const STOP = { fight: "Fight", elite: "Tough fight, pays a relic", event: "Something odd", shop: "Kiosk", rest: "Rest stop", boss: "Boss" };
  function map() {
    const run = S.run;
    if (ui.picking === "view") return el("div", { class: "stack" }, topBar("home"), viewDeck());
    const rows = run.map, open = C.reachable(run), H = 56, W = 300;
    const pos = n => [60 + n.lane * 90, (rows.length - 1 - n.y) * H + 30];
    const all = rows.flat(), at = id => all.find(n => n.id === id);
    const edges = [];
    rows.forEach((row, y) => row.forEach(n => {
      const nexts = y === C.ROWS - 1 ? rows[C.ROWS] : y < C.ROWS - 1 ? rows[y + 1].filter(m => n.next.includes(m.lane)) : [];
      nexts.forEach(m => {
        const [x1, y1] = pos(n), [x2, y2] = pos(m), ridden = run.visited.includes(n.id) && run.visited.includes(m.id);
        edges.push(svg("path", { d: "M" + x1 + " " + y1 + " C " + x1 + " " + (y1 - 28) + " " + x2 + " " + (y2 + 28) + " " + x2 + " " + y2, class: "track" + (ridden ? " ridden" : ""), stroke: LINE[run.act] }));
      });
    }));
    const stops = all.map(n => {
      const [x, y] = pos(n), can = open.includes(n.id), been = run.visited.includes(n.id), here = run.at === n.id;
      const ic = icon(n.type, "stop-icon");
      ic.setAttribute("x", x - 11); ic.setAttribute("y", y - 11); ic.setAttribute("width", 22); ic.setAttribute("height", 22);
      const g = svg("g", { class: "stop " + n.type + (can ? " can" : "") + (been ? " been" : "") + (here ? " here" : ""), "data-id": n.id, role: "button", tabindex: can ? 0 : -1, "aria-label": STOP[n.type] + (can ? ", open" : "") },
        can ? svg("circle", { cx: x, cy: y, r: 24, class: "halo", stroke: LINE[run.act] }) : null,
        svg("circle", { cx: x, cy: y, r: n.type === "boss" ? 24 : 19, class: "dot", stroke: LINE[run.act] }), ic);
      if (can) {
        const ride = () => travel(n.id);
        g.addEventListener("click", ride);
        g.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); ride(); } });
      }
      return g;
    });
    const boss = D.BOSSES[run.bosses[run.act]];
    queueMicrotask(() => {
      const target = app.querySelector(".stop.can");
      if (target && target.scrollIntoView) target.scrollIntoView({ block: "nearest" });
    });
    return el("div", { class: "stack" }, topBar("home", LINE_NAME[run.act] + ", " + (run.act + 1) + " of " + C.ACTS), purse(),
      relicStrip(k => { ui.info = k; render(); }),
      ui.info ? relicTile(ui.info, () => { ui.info = ""; render(); }) : null,
      el("div", { class: "ticket" }, el("b", null, "End of the line: " + boss.name), el("span", null, boss.text + " " + boss.lives.length + " lives, " + boss.guards.length + " bodyguards and a shield.")),
      svg("svg", { class: "map", viewBox: "0 0 " + W + " " + (rows.length * H + 4) }, edges, stops),
      el("div", { class: "legend" }, ["fight", "elite", "event", "shop", "rest"].map(t => el("span", null, icon(t), { fight: "fight", elite: "tough", event: "odd", shop: "kiosk", rest: "rest" }[t]))));
  }
  function travel(id) {
    const run = C.travel(S.run, id);
    if (run.phase === "map") return;
    Sound.step();
    set(run);
    if (run.phase === "fight") announce();
  }
  function announce() {
    const run = S.run, f = run.fight;
    if (f.type === "boss") { const b = D.BOSSES[run.bosses[run.act]]; Fx.title("Boss", b.name, "#e0705f"); Sound.boss(); }
    else Fx.title(f.type === "elite" ? "Tough" : "Stop " + run.stats.path, f.type === "elite" ? "It pays a relic" : LINE_NAME[run.act], LINE[run.act]);
  }

  /* ---------- the fight ---------- */
  function fight() {
    const run = S.run, lessonNo = run.tutorial;
    const scoreNum = el("b"), comboEl = el("div", { class: "combo" });
    dom = { life: el("button", { type: "button", class: "life", onclick: tapSelf }, el("span", { class: "n" }), el("span", { class: "prev" })), block: el("span", { class: "block" }), scoreNum, comboEl, meter: el("div", { class: "meter threat", "aria-hidden": "true" }, el("u"), el("i"), el("s")), forecast: el("div", { class: "forecast" }),
      help: el("div"), relics: el("div"), wave: run.mode === "siege" ? el("div", { class: "wave" }) : null, coming: run.mode === "siege" ? el("div", { class: "coming" }) : null, board: el("div", { class: "board " + (run.mode === "siege" ? "siege" : "duel") }), tally: el("div", { class: "tally", "aria-hidden": "true" }),
      msg: el("div", { class: "msg", "aria-live": "polite" }), hand: el("div", { class: "hand" }), controls: el("div", { class: "controls" }), foes: new Map() };
    const title = lessonNo !== null ? "Lesson " + (lessonNo + 1) : run.mode === "siege" ? "Siege · wave " + (run.wave + 1) + " of " + C.SIEGE.waves : run.fight.type === "boss" ? D.BOSSES[run.bosses[run.act]].name : LINE_NAME[run.act] + " · stop " + run.stats.path;
    const bar = el("div", { class: "bar" }, el("button", { type: "button", onclick: leaveFight, "aria-label": "Title screen" }, "←"), el("span", { class: "title" }, title), soundButton(),
      el("button", { type: "button", onclick: () => { if (!hurry()) return; Sound.select(); ui.help = !ui.help; update(); }, "aria-label": "How to play" }, "?"));
    const hud = el("div", { class: "hud" }, el("div", null, dom.life, dom.block), el("div", { class: "score" }, scoreNum, el("span", null, "score")), comboEl);
    queueMicrotask(update);
    return el("div", { class: "playfield" }, bar, hud, dom.meter, dom.forecast, dom.help,
      lessonNo !== null ? el("div", { class: "ticket tip" }, el("b", null, D.LESSONS[lessonNo].title), el("span", null, D.LESSONS[lessonNo].tip)) : null,
      dom.relics, dom.wave, dom.coming, dom.board, el("div", { class: "rail" }, dom.msg, dom.tally), dom.hand, dom.controls);
  }

  function hud() {
    const run = S.run, f = run.fight;
    const life = "♥ " + run.hp;
    const shown = dom.life.querySelector(".n");
    if (shown.textContent && shown.textContent !== life) restart(dom.life, "bump");
    shown.textContent = life;
    dom.block.textContent = f.block ? "▣ " + f.block : "";
    const pc = n => (100 * n / run.maxHp) + "%";
    const ahead = forecast(run), lost = ahead.lost, blocked = Math.min(f.block, f.enemies.length && !(run.mode === "siege" && C.breaching(run).some(e => e.sb === "colossus")) ? C.incoming(run) : 0);
    dom.meter.querySelector("i").setAttribute("style", "width:" + pc(run.hp - lost)); dom.meter.querySelector("u").setAttribute("style", "width:" + pc(run.hp));
    dom.meter.querySelector("s").setAttribute("style", "left:" + pc(run.hp - lost) + ";width:" + pc(lost));
    dom.forecast.replaceChildren(...(f.enemies.length && run.hp > 0 ? [el("span", null, lost ? "End turn: " + run.hp + " → " + ahead.after : "End turn: no damage"), ...ahead.math.map(m => el("strong", { class: m.type }, D.ATTACKS[m.op].face + (m.type === "math" ? " takes " + (m.from - m.to) : " fails"))), ...(blocked ? [el("em", null, "▣ blocks " + blocked)] : [])] : []));
    selfState();
    if (!ui.tallying) count(run.score);
    const combo = f.combo, label = combo > 0 ? "×" + combo : "";
    if (dom.comboEl.dataset.v !== label) {
      dom.comboEl.dataset.v = label;
      dom.comboEl.replaceChildren(...(label ? [el("b", null, label), el("span", null, "streak")] : []));
      dom.comboEl.className = "combo heat" + Math.min(combo, 6);
      restart(dom.comboEl, "bump");
    }
    dom.board.setAttribute("data-heat", String(Math.min(combo, 6)));
  }

  /* The damage ending the turn would really do, asked of the rules so relics that clear numbers first are counted. */
  function forecast(run) {
    if (run.phase !== "fight" || !run.fight || !run.fight.enemies.length) return { lost: 0, after: run.hp, math: [] };
    const sim = C.endTurn(run), after = sim.run.hp;
    return { lost: Math.max(0, run.hp - after), after, math: sim.events.filter(e => e.type === "math" || e.type === "fizzle") };
  }

  /* what the picked card would do if it went on you, or null when it can't */
  function onSelf(run) {
    const i = ui.sel;
    if (typeof i !== "number" || run.fight.hand[i] === undefined) return null;
    const c = C.card(run.fight.hand[i]);
    if (c.kind === "two") {
      if (ui.first === null) return C.selfPairs(run, i).length ? { text: "" } : null;
      if (ui.first === C.ME) return { text: "", picked: true };
      const to = C.selfResult(run, i, ui.first);
      return to === null ? null : { text: "→ " + to };
    }
    const to = C.selfResult(run, i);
    if (to === null) return null;
    const sim = C.play(run, i, C.ME), block = sim.events.find(e => e.type === "block"), drew = sim.events.find(e => e.type === "drew");
    if (c.kind === "self") return { text: block ? "▣ +" + block.amount : "+" + drew.amount + (drew.amount === 1 ? " card" : " cards") };
    return { text: "→ " + to + (block ? " ▣+" + block.amount : "") };
  }
  /* your health as a target: show what the picked card would make of it */
  function selfState() {
    const run = S.run, me = onSelf(run), aimed = run.fight.enemies.some(e => e.ops && !e.down);
    dom.life.className = "life" + (aimed ? " open" : "") + (me ? (me.picked ? " first" : " can") : "");
    dom.life.setAttribute("data-fam", me ? C.card(run.fight.hand[ui.sel]).fam : "");
    dom.life.querySelector(".prev").textContent = me ? me.text : "";
    dom.life.setAttribute("aria-label", "Your health, " + run.hp + (me && me.text ? ", " + me.text.replace("→", "would become") : "") + (me && me.picked ? ", picked" : ""));
  }

  const nopeSelf = why => { Sound.nope(); restart(dom.life, "no"); dom.msg.textContent = why; };
  function whySelf(run, c) {
    if (c.base === "push") return "⇧ moves numbers, so it can't go on your ♥.";
    if (c.base === "collide") return "⚔ on you only works when your ♥ is the bigger number.";
    if ((c.base === "gcd" || c.base === "avg") && run.fight.enemies.every(e => e.boss)) return c.face + " doesn't work on bosses.";
    if (c.base === "echo" && !run.fight.last) return "↻ repeats a card, so play another first.";
    return "That card can't do that to your " + run.hp + ". The math has to fit, it can't zero you, and healing is capped.";
  }
  function tapSelf() {
    if (!hurry()) return;
    endTally();
    const run = S.run;
    if (ui.sel === null) {
      Sound.select();
      ui.info = "Your health. Any card can be played on it: tap a card, then here."; message(); return;
    }
    if (ui.sel === "jab") { nopeSelf("The free −1 is for their numbers."); return; }
    const c = C.card(run.fight.hand[ui.sel]);
    if (c.kind === "two") {
      if (ui.first === C.ME) { Sound.back(); ui.first = null; update(); return; }
      if (ui.first === null) {
        if (C.selfPairs(run, ui.sel).length) { Sound.select(); ui.first = C.ME; update(); return; }
      } else if (C.selfResult(run, ui.sel, ui.first) !== null) { commit(ui.sel, ui.first, C.ME); return; }
    } else if (C.selfResult(run, ui.sel) !== null) { commit(ui.sel, C.ME); return; }
    nopeSelf(whySelf(run, c));
  }

  function count(target) {
    const node = dom.scoreNum;
    if (ui.shown === null || target < ui.shown || Fx.calm()) { ui.shown = target; node.textContent = target.toLocaleString(); return; }
    if (target === ui.shown) { node.textContent = target.toLocaleString(); return; }
    const from = ui.shown, t0 = Date.now(), mine = ui;
    ui.shown = target; restart(node, "bump");
    const step = () => {
      if (ui !== mine || mine.shown !== target) return;
      const k = Math.min(1, (Date.now() - t0) / 420);
      node.textContent = Math.round(from + (target - from) * k).toLocaleString();
      if (k < 1) requestAnimationFrame(step);
    };
    step();
  }

  /* A play is counted in three beats (what it cut, the streak, the total), then carried up to the score. */
  function tally(score) {
    const mine = ui, seq = ++ui.seq, box = dom.tally, mineDom = dom;
    const beat = (ms, fn) => setTimeout(() => { if (ui === mine && mine.seq === seq) fn(); }, Fx.calm() ? 0 : ms * pace());
    ui.tallying = true;
    box.replaceChildren(el("span", { class: "base" }, "+" + score.base), ...(score.bonus ? [el("span", { class: "bonus" }, "zero +" + score.bonus)] : []));
    box.className = "tally show" + (score.points >= 800 ? " big" : "");
    mineDom.msg.classList.add("hidden");
    Sound.tally(0, score.combo);
    beat(110, () => { box.append(el("span", { class: "times" }, "×" + score.combo)); Sound.tally(1, score.combo); });
    beat(230, () => { box.append(el("span", { class: "sum" }, score.points.toLocaleString())); Sound.tally(2, score.combo); });
    beat(520, () => { const sum = box.querySelector(".sum"); if (sum) Fx.send(center(sum), center(mineDom.scoreNum), score.points.toLocaleString()); Sound.total(score.points); });
    beat(780, () => { ui.tallying = false; count(S.run.score); });
    beat(1500, () => { box.className = "tally"; mineDom.msg.classList.remove("hidden"); });
  }
  function endTally() {
    if (!dom) return;
    ui.seq++; ui.tallying = false;
    dom.tally.className = "tally"; dom.msg.classList.remove("hidden");
  }

  function update() {
    if (!dom || S.screen !== "fight") return;
    const run = S.run;
    note(run);
    if (run.phase !== "fight") { go(screenFor(run)); return; }
    hud();
    dom.help.replaceChildren(...(ui.help ? [el("div", { class: "howto" }, el("ul", null, HOW.map(t => el("li", null, t))))] : []));
    dom.relics.replaceChildren(...(run.relics.length ? [relicStrip(k => { if (!hurry()) return; ui.info = D.RELICS[k].name + ": " + D.RELICS[k].text; ui.sel = null; update(); })] : []));
    waveTags(); ground(); coming(); foes(); hand(); message(); controls();
    syncBack();
  }

  /* what's still on its way down, nearest first */
  function coming() {
    if (!dom.coming) return;
    const queue = S.run.fight.queue;
    const chip = q => el("span", { class: "next" + (q.sb || q.ram ? " ram" : q.ops ? " math" : "") }, (q.sb ? "☠ " : q.ram ? "ram " : q.kind ? D.SIEGE.kinds[q.kind].sign + " " : q.ops ? D.ATTACKS[q.ops[0]].face + " " : "") + q.v);
    dom.coming.replaceChildren(...(queue.length ? [el("span", null, "Coming: " + queue.length), ...queue.slice(0, 3).map(chip)] : [el("span", null, "Nothing more is coming. Clear the board.")]));
  }

  function preview(e) {
    const run = S.run, f = run.fight;
    if (ui.sel === null) return { state: "" };
    const spare = ui.sel === "jab", c = spare ? { kind: "one" } : C.card(f.hand[ui.sel]);
    const can = spare ? C.jabTargets(run) : C.targets(run, ui.sel);
    if (c.kind === "self") return { state: "" };
    if (c.kind === "push") return can.includes(e.uid) ? { state: "can", text: C.movable(run, e.lane).some(x => x.uid === e.uid) ? "⇧" : "" } : { state: "cannot" };
    if (c.kind === "two" && ui.first === null) return { state: can.includes(e.uid) || C.selfResult(run, ui.sel, e.uid) !== null ? "can" : "cannot" };
    if (c.kind === "two" && e.uid === ui.first) return { state: "first" };
    const mine = c.kind === "two" && ui.first === C.ME;
    if (!mine && !can.includes(e.uid)) return { state: "cannot" };
    /* ask the rules what would really happen, so relics that change the answer show up */
    const sim = spare ? C.jab(run, e.uid) : c.kind === "two" ? C.play(run, ui.sel, ui.first, e.uid) : C.play(run, ui.sel, c.kind === "all" ? undefined : e.uid);
    if (!sim) return { state: "cannot" };
    const after = x => {
      const now = sim.run.fight.enemies.find(o => o.uid === x.uid);
      return !now || sim.events.some(v => v.type === "revive" && v.uid === x.uid) ? 0 : now.v;
    };
    /* a shell or a shield takes the cut, so say so */
    const stopped = x => {
      if (after(x) !== x.v) return null;
      if (sim.events.some(v => v.type === "shell" && v.uid === x.uid)) return { state: "can", text: "cracks shell" };
      const taken = sim.events.reduce((s, v) => s + (v.type === "shield" && v.uid === x.uid ? v.taken : 0), 0);
      return taken ? { state: "can", text: taken >= x.shield ? "breaks ▣" : "▣ −" + taken, soak: Math.min(x.shield, taken) } : null;
    };
    if (mine) {
      const me = C.selfResult(run, ui.sel, e.uid);
      if (after(e) === me) return { state: "can", text: "both " + me };
      if (after(e) !== e.v) return { state: "can", text: "→ " + after(e) };
      return stopped(e) || { state: "can", text: "♥ → " + me };
    }
    if (c.kind === "two") {
      const a = f.enemies.find(x => x.uid === ui.first), both = after(a) === 0 && after(e) === 0;
      if (both) return { state: "can", text: "both 0", zero: true };
      if (after(e) !== e.v) return { state: "can", text: "→ " + after(e) };
      if (after(a) !== a.v) return { state: "can", text: "first → " + after(a) };
      return stopped(e) || stopped(a) || { state: "can", text: "no change" };
    }
    if (stopped(e)) return stopped(e);
    const to = after(e);
    if (run.mode === "siege" && to === e.v && C.guarded(run, e)) return { state: "can", text: "covered" };
    return { state: "can", text: "→ " + to, zero: to === 0 && !(e.next && e.next.length) };
  }

  /* one thing a siege wave brings: a boss, a kind of number or a change to the ground */
  function newsItem(key) {
    const boss = D.SIEGE.bosses[key], kind = D.SIEGE.kinds[key], twist = D.SIEGE.twists[key];
    if (boss) return { key, type: "boss", sign: "☠", name: boss.name, text: boss.text };
    if (kind) return { key, type: "kind", sign: kind.sign, name: kind.name, text: kind.text };
    return { key, type: "twist", sign: twist.sign, name: twist.name, text: twist.text };
  }
  /* what a wave will bring, before it arrives */
  function planned(run, wave) {
    const p = C.siegePlan(run)[wave];
    return [p.boss, ...p.kinds, p.twist].filter(Boolean).map(newsItem);
  }
  /* what this wave actually has, on the board or on its way */
  function present(run) {
    const all = run.fight.enemies.concat(run.fight.queue);
    return [...new Set([...all.map(e => e.sb), ...all.map(e => e.kind), run.fight.twist])].filter(Boolean).map(newsItem);
  }
  /* the banner as a wave starts: its boss if it has one, else what's in it */
  function waveTitle() {
    const run = S.run, news = planned(run, run.wave), boss = news.find(n => n.type === "boss");
    Fx.title("Wave " + (run.wave + 1), boss ? boss.name : news.length ? news.map(n => n.name).join(" · ") : "Hold the wall", boss ? "#e0705f" : LINE[run.act]);
    if (run.fight.enemies.concat(run.fight.queue).some(q => q.sb)) Sound.boss();
  }
  /* why a number can't be touched */
  const cover = () => (S.run.mode === "siege" ? "Zero the captain in front first." : "Zero the bodyguards first.");

  /* tags for this wave, each one a tap from its rule */
  function waveTags() {
    if (!dom.wave) return;
    const run = S.run, f = run.fight;
    const state = k => (k === "wind" ? (f.turn % 2 === 0 ? "blows now" : "blows next turn") : k === "uneven" && f.turn % 2 === 0 ? "mud holds now" : "");
    dom.wave.replaceChildren(...present(run).map(n => el("button", { type: "button", class: "wtag " + n.type, "data-news": n.key,
      onclick: () => { if (!hurry()) return; Sound.select(); ui.sel = null; ui.first = null; ui.info = n.name + ": " + n.text; update(); } },
      el("b", null, n.sign), " " + n.name, state(n.key) ? el("i", null, state(n.key)) : null)));
  }
  /* marked squares and uneven columns, drawn under the numbers */
  function ground() {
    if (!dom.wave) return;
    const f = S.run.fight, want = JSON.stringify([f.marks, f.slope, f.mud]);
    if (dom.board.dataset.ground === want) return;
    dom.board.dataset.ground = want;
    for (const old of Array.from(dom.board.querySelectorAll(".ground"))) old.remove();
    (f.marks || []).forEach(m => dom.board.append(el("span", { class: "ground mark " + (m.op === "+6" ? "bad" : "good"), style: "--lane:" + m.lane + ";--row:" + m.row, "aria-label": "Marked square " + m.op + ", column " + (m.lane + 1) + ", row " + (m.row + 1) }, m.op)));
    [["slope", f.slope, "▼▼", "downhill"], ["mud", f.mud, "≋", "mud"]].forEach(([cls, lane, sign, word]) => {
      if (lane === undefined) return;
      dom.board.append(el("span", { class: "ground lane " + cls, style: "--lane:" + lane, "aria-label": "Column " + (lane + 1) + " is " + word }, Array.from({ length: C.SIEGE.rows }, () => el("span", null, sign + " " + word))));
    });
  }

  function traitLine(e) {
    const run = S.run, bits = [];
    if (run.mode === "siege") {
      const op = C.intent(run, e), rows = C.SIEGE.rows - e.row;
      if (e.sb) bits.push(D.SIEGE.bosses[e.sb].name + ". " + D.SIEGE.bosses[e.sb].text);
      else if (e.ram) bits.push("A ram: it moves every other turn and hits twice as hard.");
      if (e.kind) bits.push(D.SIEGE.kinds[e.kind].name.slice(0, -1) + ". " + D.SIEGE.kinds[e.kind].text);
      if (C.guarded(run, e)) bits.push("A captain stands in front of it. Zero the captain first.");
      if (e.next && e.next.length) bits.push((e.next.length + 1) + " lives left.");
      if (e.shield) bits.push("Shield " + e.shield + " takes what your cards would cut.");
      if (e.trait) bits.push(D.TRAITS[e.trait].text);
      bits.push(rows === 1 ? "Next to the wall." : rows + " rows from the wall.");
      bits.push(e.sb === "colossus" ? "If it gets through, the siege is lost. Block doesn't help." : op ? "When it gets through it does " + D.ATTACKS[op].face + " to your ♥: " + D.ATTACKS[op].dodge + " Block doesn't stop it." : "When it gets through it hits " + C.bite(run, e) + ", once.");
      return bits.join(" ");
    }
    if (e.boss) bits.push(D.BOSSES[e.boss].name + ". " + D.BOSSES[e.boss].text);
    if (e.boss && C.guarded(run, e)) bits.push("Zero the bodyguards first.");
    if (e.boss && e.next && e.next.length) bits.push((e.next.length + 1) + " lives left.");
    if (e.shield) bits.push("Shield " + e.shield + " takes what your cards would cut.");
    if (e.guard) bits.push("Bodyguard: the boss can't be touched while this stands.");
    if (e.trait) bits.push(D.TRAITS[e.trait].text);
    const op = C.intent(run, e);
    if (e.ops) e.ops.filter(Boolean).forEach(o => bits.push(D.ATTACKS[o].face + " attack: " + D.ATTACKS[o].text + " Block doesn't stop it."));
    bits.push(op ? "This turn it uses " + D.ATTACKS[op].face + " instead of hitting." : "Hits " + C.bite(run, e) + " if left standing.");
    return bits.join(" ");
  }

  function showLives(n, left) {
    if (n.lives.dataset.v === String(left)) return;
    n.lives.dataset.v = String(left);
    n.lives.setAttribute("aria-label", left + (left === 1 ? " life" : " lives"));
    n.lives.replaceChildren(...Array.from({ length: left }, () => el("i")));
  }

  /* shield count over a gauge; the striped end is what the picked card would take */
  function setShield(n, left, soak) {
    if (!(left > 0)) { n.shield.replaceChildren(); return; }
    const max = Math.max(n.max || 0, left), pc = v => "width:" + (100 * v / max) + "%";
    n.shield.replaceChildren(el("b", null, "▣ " + left), el("span", { class: "gauge" }, el("i", { style: pc(left - (soak || 0)) }), ...(soak ? [el("u", { style: pc(soak) })] : [])));
  }

  function foes(rolling) {
    const run = S.run, f = run.fight, seen = new Set();
    let after = null;
    /* attacks land left to right, so whether one fails depends on the ones before it */
    const failing = new Set(forecast(run).math.filter(m => m.type === "fizzle").map(m => m.uid));
    f.enemies.forEach(e => {
      seen.add(e.uid);
      let n = dom.foes.get(e.uid);
      if (!n) {
        const num = el("span", { class: "flaps" }), prev = el("span", { class: "prev" }), tag = el("span", { class: "tag" });
        const lives = el("span", { class: "lives" }), shield = el("span", { class: "shield" });
        const node = el("button", { type: "button", class: "foe spawn", "data-uid": e.uid, onclick: () => tapFoe(e.uid) }, lives, el("span", { class: "body" }, num), shield, prev, tag);
        n = { node, num, prev, tag, lives, shield };
        dom.foes.set(e.uid, n);
        if (after) after.node.after(node); else dom.board.prepend(node);
      }
      after = n;
      if (!rolling || !rolling.has(e.uid)) flaps(e.v, n.num);
      const p = preview(e);
      ["can", "cannot", "first", "lethal"].forEach(c => n.node.classList.remove(c));
      if (p.state) n.node.classList.add(p.state);
      if (p.zero) n.node.classList.add("lethal");
      if (run.mode === "siege") {
        n.node.style.setProperty("--lane", e.lane); n.node.style.setProperty("--row", e.row);
        n.node.classList.toggle("close", e.row === C.SIEGE.rows - 1);
        n.node.classList.toggle("ram", !!e.ram);
        n.node.classList.toggle("sboss", !!e.sb);
        n.node.setAttribute("data-kind", e.sb || e.kind || "");
      }
      n.node.classList.toggle("boss", !!e.boss);
      n.node.classList.toggle("mean", !!(e.trait || e.elite));
      n.node.classList.toggle("shelled", !!e.shell);
      n.node.classList.toggle("guard", !!e.guard);
      n.node.classList.toggle("guarded", C.guarded(run, e));
      n.node.classList.toggle("armored", e.shield > 0);
      n.node.classList.toggle("down", !!e.down);
      n.node.setAttribute("data-fam", p.state === "can" ? (ui.sel === "jab" ? "nudge" : C.card(f.hand[ui.sel]).fam) : "");
      if (e.boss || e.sb) showLives(n, e.next ? e.next.length + 1 : 1);
      n.max = e.shieldMax;
      setShield(n, e.shield, p.soak);
      n.prev.textContent = p.text || "";
      const raising = !!e.boss && C.raises(run);
      const own = e.boss === "collatz" ? (e.v % 2 ? "×3+1 next" : "halves next") : e.boss === "fibonacci" ? (C.fibNext(e) ? "+" + C.fibNext(e) + " next" : "grown") : e.boss ? D.BOSSES[e.boss].label : "";
      const op = C.intent(run, e), fails = !!op && failing.has(e.uid);
      const later = !op && e.ops && !e.down ? e.ops[run.fight.turn % e.ops.length] : null;
      const hits = C.bite(run, e), soon = run.mode === "siege" && C.breaching(run).some(x => x.uid === e.uid);
      const want = [hits, e.trait, e.boss, e.guard, C.guarded(run, e), raising, own, e.down, op, fails, later, soon, e.kind, e.sb].join("|");
      if (n.tag.dataset.v !== want) {
        n.tag.dataset.v = want;
        n.tag.className = "tag" + (run.mode === "siege" ? (soon ? " heavy" : "") : hits >= 5 ? " heavy" : "");
        n.tag.setAttribute("aria-label", op ? "will use " + D.ATTACKS[op].face + " on your health" + (fails ? ", which would fail" : "") : "hits " + hits);
        const special = run.mode !== "siege" ? "" : C.guarded(run, e) ? "covered" : e.sb ? D.SIEGE.bosses[e.sb].mark : e.kind ? D.SIEGE.kinds[e.kind].sign + " " + D.SIEGE.kinds[e.kind].mark : "";
        const label = special ? special : e.ram ? "ram" : e.down ? "down" : e.boss ? (C.guarded(run, e) ? "guards first" : raising ? "▣ rises next" : own) : e.guard ? "guard" : e.trait ? D.TRAITS[e.trait].label : "";
        const atk = op ? el("span", { class: "atk math" + (fails ? " fails" : "") }, el("b", null, D.ATTACKS[op].face + " ♥")) : el("span", { class: "atk" }, icon("sword"), el("b", null, e.sb === "colossus" ? "all" : String(hits)));
        const extra = label || (later ? "next " + D.ATTACKS[later].face : "");
        n.tag.replaceChildren(atk, ...(extra ? [el("span", { class: "trait" }, extra)] : []));
      }
    });
    for (const [uid, n] of dom.foes) if (!seen.has(uid) && !n.dying) { n.node.remove(); dom.foes.delete(uid); }
    dom.board.classList.toggle("crowd", f.enemies.length > 3);
  }

  function hand() {
    const run = S.run, f = run.fight, key = f.turn + ":" + run.at + ":" + run.tutorial, dealing = ui.dealt !== key;
    ui.dealt = key;
    if (dealing) Sound.deal(f.hand.length);
    const extra = C.rescue(run) ? 1 : 0, n = f.hand.length + extra;
    dom.hand.replaceChildren(...f.hand.map((id, i) => {
      const can = usable(run, i), price = C.cost(run, id), c = C.card(id), k = i - (n - 1) / 2;
      const node = cardFace(id, { onclick: () => tapCard(i),
        cls: (ui.sel === i ? "sel" : "") + (can ? "" : " off") + (dealing ? " deal" : "") + (price === 0 && can ? " isfree" : ""),
        style: "--k:" + k + ";--i:" + i + (dealing ? ";animation-delay:" + i * 60 + "ms" : "") });
      node.setAttribute("aria-pressed", ui.sel === i ? "true" : "false");
      const old = node.querySelector(".cost"); if (old) old.remove();
      if (price === 0) node.append(el("i", { class: "cost free" }, "free")); else if (price > 1) node.append(el("i", { class: "cost" }, String(price)));
      if (c.base === "echo" && f.last) node.querySelector(".note-line").textContent = "repeat " + C.card(f.last).face;
      if (c.base === "guard" && run.relics.includes("tray")) node.querySelector(".note-line").textContent = "block " + (c.up ? 12 : 9);
      return node;
    }), ...(extra ? [rescueCard(n)] : []));
    dom.hand.classList.toggle("wide", n > 6);
  }

  const lessonStuck = () => S.run.tutorial !== null && !D.LESSONS[S.run.tutorial].goal && !S.run.fight.hand.some((_, i) => C.targets(S.run, i).length);

  function message() {
    const run = S.run, f = run.fight;
    let kids;
    if (ui.sel === "jab") kids = ["Free −1: tap a number"];
    else if (ui.sel !== null) {
      const c = C.card(f.hand[ui.sel]);
      if (c.kind === "two") {
        const withMe = C.selfPairs(run, ui.sel).length > 0;
        kids = [el("span", { class: "info" }, c.face + " " + c.tip + ". Tap " + (ui.first === null ? "two numbers" + (withMe ? ", your ♥ can be one." : ".") : ui.first === C.ME ? "a number." : "the second" + (C.selfResult(run, ui.sel, ui.first) !== null ? " or your ♥." : ".")))];
      }
      else if (c.kind === "push") kids = ["Tap a number to push its column back"];
      else if (c.kind === "lane") kids = [C.selfResult(run, ui.sel) !== null ? "Tap a number to hit its column, or your ♥" : "Tap a number to hit its column"];
      else if (c.kind === "all" || c.kind === "self") kids = [el("strong", null, c.face + " " + c.hint), btn("Play it", () => commit(ui.sel), "primary"), ...(c.kind === "all" && C.selfResult(run, ui.sel) !== null ? [el("span", { class: "info" }, "or tap ♥ to take it too")] : [])];
      else if (C.selfResult(run, ui.sel) !== null) kids = [c.tip ? el("span", { class: "info" }, c.face + " " + c.tip + ". Tap a number or your ♥.") : "Tap a number, or your ♥"];
      else kids = c.tip ? [el("span", { class: "info" }, c.face + " " + c.tip + ". Tap a number.")] : ["Tap a number"];
    } else if (ui.info) kids = [el("span", { class: "info" }, ui.info)];
    else if (lessonStuck()) kids = ["Not zero yet.", btn("Try again", () => { Sound.back(); startLesson(run.tutorial); }, "primary")];
    else {
      const landing = forecast(run).math.find(m => m.type === "math"), threat = landing && landing.op, onMe = f.hand.some((_, i) => C.canSelf(run, i));
      const fresh = run.mode === "siege" && f.turn === 1 && !f.used.plays ? present(run) : null;
      kids = [fresh && run.wave === 0 ? "Numbers step down when you end the turn. Stop them before the wall."
        : fresh && fresh.length ? el("span", { class: "info" }, fresh[0].sign + " " + fresh[0].name + ": " + fresh[0].text + (fresh.length > 1 ? " Tap a tag above for the rest." : ""))
        : C.jabTargets(run).length ? "Stuck? A free −1 is in your hand." : threat && onMe && run.tutorial === null ? el("span", { class: "info" }, D.ATTACKS[threat].face + " is aimed at you. " + D.ATTACKS[threat].dodge + " Tap a card, then ♥.") : canMove(run) ? "Tap a card, or a number to read it" : onMe ? "Nothing fits their numbers. Your ♥ can still take a card." : "No plays left. End the turn."];
    }
    dom.msg.replaceChildren(...kids);
  }

  function controls() {
    const run = S.run, f = run.fight;
    const most = 3 + (run.relics.includes("spring") ? 1 : 0);
    const pips = el("div", { class: "pips", "aria-label": f.energy + " plays left" }, Array.from({ length: Math.max(most, f.energy) }, (_, i) => el("i", { class: i < f.energy ? "" : "used" })));
    const any = canMove(run);
    const ahead = forecast(run), hit = ahead.lost;
    const piles = el("div", { class: "piles", "aria-label": "cards to draw and discarded" }, icon("deck"), f.draw.length + " · " + f.discard.length);
    dom.controls.replaceChildren(pips, run.tutorial === null ? piles : "", btn("Undo", undo, "quiet", { disabled: !ui.undo.length }),
      el("button", { type: "button", class: "btn end" + (any ? "" : " primary"), onclick: end }, "End turn", el("small", { class: hit ? "" : "safe" }, hit ? "−" + hit + " health" : "no damage")));
  }

  const usable = (run, i) => C.targets(run, i).length > 0 || C.canSelf(run, i);
  /* anything worth doing: a move on their numbers, or a change to yours that a coming math attack calls for */
  const canMove = run => run.fight.hand.some((_, i) => C.targets(run, i).length) || C.jabTargets(run).length > 0 ||
    (forecast(run).math.some(m => m.type === "math") && run.fight.hand.some((_, i) => C.canSelf(run, i)));

  /* the extra card a stuck fight hands you: it sits at the end of the hand but isn't part of the deck */
  function rescueCard(n) {
    const open = C.jabTargets(S.run).length > 0, k = (n - 1) / 2;
    const node = cardFace("s1", { onclick: tapJab, cls: "rescue" + (ui.sel === "jab" ? " sel" : "") + (open ? "" : " off"), style: "--k:" + k + ";--i:" + (n - 1) });
    node.setAttribute("data-id", "rescue");
    node.setAttribute("aria-label", "Free minus 1, a rescue card" + (S.run.fight.used.jab ? ", used this turn" : ""));
    node.setAttribute("aria-pressed", ui.sel === "jab" ? "true" : "false");
    node.querySelector(".note-line").textContent = S.run.fight.used.jab ? "used" : "rescue";
    node.append(el("i", { class: "cost free" }, "free"));
    return node;
  }

  function tapJab() {
    if (!hurry()) return;
    endTally();
    ui.info = ""; ui.first = null;
    if (!C.jabTargets(S.run).length) {
      ui.sel = null; update(); dom.msg.textContent = "The free −1 comes back next turn."; Sound.nope(); restart(dom.hand.querySelector(".rescue"), "no"); return;
    }
    Sound.select();
    ui.sel = ui.sel === "jab" ? null : "jab";
    update();
  }

  function tapCard(i) {
    if (!hurry()) return;
    endTally();
    const run = S.run, f = run.fight;
    ui.info = "";
    if (!usable(run, i)) {
      const id = f.hand[i], c = C.card(id);
      const why = C.audited(run, id) ? "The Auditor won't take the same card twice in a turn." : f.enemies.some(x => C.guarded(run, x)) && f.enemies.length < 2 ? cover() : c.base === "echo" && !f.last ? "↻ repeats a card, so play another first." : C.cost(run, id) > f.energy ? "Not enough plays left this turn." : c.base === "split" && f.enemies.length >= 6 ? "The board is full." : "Nothing can take that card right now.";
      ui.sel = null; ui.first = null; update(); dom.msg.textContent = why; Sound.nope(); restart(dom.hand.children[i], "no"); return;
    }
    const c = C.card(f.hand[i]);
    /* tapping a picked card that needs no target plays it */
    if (ui.sel === i && (c.kind === "all" || c.kind === "self")) { commit(i); return; }
    Sound.select();
    ui.sel = ui.sel === i ? null : i; ui.first = null;
    update();
  }

  function tapFoe(uid) {
    if (!hurry()) return;
    const run = S.run, f = run.fight, n = dom.foes.get(uid), e = f.enemies.find(x => x.uid === uid);
    if (!e) return;
    if (ui.sel === null) { Sound.select(); ui.info = traitLine(e); restart(n && n.node, "hit"); endTally(); message(); return; }
    if (ui.sel === "jab") {
      if (C.jabTargets(run).includes(uid)) commit("jab", uid);
      else { Sound.nope(); restart(n && n.node, "no"); if (C.guarded(run, e)) dom.msg.textContent = cover(); }
      return;
    }
    const c = C.card(f.hand[ui.sel]);
    if (c.kind === "self") { ui.sel = null; ui.info = traitLine(e); update(); return; }
    if (c.kind === "two") {
      if (C.guarded(run, e)) { Sound.nope(); restart(n && n.node, "no"); dom.msg.textContent = cover(); return; }
      if (ui.first === null) { Sound.select(); ui.first = uid; update(); return; }
      if (ui.first === uid) { Sound.back(); ui.first = null; update(); return; }
      if (!C.play(run, ui.sel, ui.first, uid)) { Sound.nope(); restart(n && n.node, "no"); dom.msg.textContent = ui.first === C.ME ? whySelf(run, c) : c.face + " does nothing to that pair."; return; }
      commit(ui.sel, ui.first, uid); return;
    }
    if (C.targets(run, ui.sel).includes(uid)) commit(ui.sel, uid);
    else { Sound.nope(); restart(n && n.node, "no"); if (C.guarded(run, e)) { dom.msg.textContent = cover(); } }
  }

  /* first value and last value per number, so a chain of changes rolls once */
  function moves(events) {
    const by = new Map();
    events.filter(e => e.type === "change").forEach(e => { if (by.has(e.uid)) by.get(e.uid).to = e.to; else by.set(e.uid, { uid: e.uid, from: e.from, to: e.to }); });
    return [...by.values()];
  }

  /* shield numbers drop as soon as the card lands */
  function shields(events) {
    const by = new Map();
    events.filter(e => e.type === "shield").forEach(e => { const was = by.get(e.uid); by.set(e.uid, { left: e.left, taken: (was ? was.taken : 0) + e.taken }); });
    by.forEach((s, uid) => {
      const n = dom.foes.get(uid);
      if (!n) return;
      setShield(n, s.left);
      n.node.classList.toggle("armored", s.left > 0);
      restart(n.node, "hit");
      const [x, y] = center(n.node);
      Fx.note(x, y + 34, s.left > 0 ? "Shield −" + s.taken : "Shield broken", "#7cc4ef");
      Sound.step();
    });
    return by.size > 0;
  }
  /* a boss that still has a life breaks apart, then stands up as a new number */
  function revivals(events, delay) {
    const back = events.filter(e => e.type === "revive");
    if (!back.length) return 0;
    later(delay, () => back.forEach(r => {
      const n = dom.foes.get(r.uid);
      if (!n) return;
      const [x, y] = center(n.node);
      Fx.zero(x, y, 1.6, n.num.offsetWidth); Fx.shake(3); Fx.flash("rgba(214,169,86,.3)"); Sound.zero(3, 1);
      showLives(n, r.left);
    }));
    later(delay + 420, () => back.forEach(r => {
      const n = dom.foes.get(r.uid);
      if (!n) return;
      roll(n.num, 0, r.v); restart(n.node, "hit");
      const [x, y] = center(n.node);
      Fx.note(x, y - 50, r.left === 1 ? "Last life" : "It stands up again", "#e0705f");
      Sound.boss();
    }));
    return 900;
  }

  /* One play, told in beats: the card travels, strikes, the flaps turn, and a zero breaks away. */
  function commit(idx, uid, uid2) {
    if (!hurry()) return;
    const before = S.run, spare = idx === "jab", id = spare ? "s1" : before.fight.hand[idx];
    const res = spare ? C.jab(before, uid) : C.play(before, idx, uid, uid2);
    if (!res) return;
    const c = C.card(id), color = FAM_HEX[c.fam];
    const changes = moves(res.events);
    const mine = uid === C.ME || uid2 === C.ME, quiet = !res.events.some(e => e.type === "score");
    const other = [uid2, uid].find(u => u && u !== C.ME);
    const aimAt = quiet ? null : dom.foes.get(other || (changes[0] && changes[0].uid));
    const cardNode = spare ? dom.hand.querySelector(".rescue") : dom.hand.children[idx];
    const to = center(aimAt ? aimAt.node : mine || c.kind === "self" ? dom.life : dom.board);

    /* no undo past new cards: that would let you peek */
    if (res.events.some(e => e.type === "drew") || res.events.some(e => e.type === "note" && e.text.startsWith("Prime"))) ui.undo = [];
    else ui.undo.push(before);
    ui.sel = null; ui.first = null; ui.info = "";
    res.events.filter(e => e.type === "kill").forEach(e => { const n = dom.foes.get(e.uid); if (n) n.dying = true; });
    A.record(P, before, res);
    S.run = res.run; note(S.run); save();
    lock(true);
    endTally();
    Sound.slide();
    Fx.throwCard(cardNode, to);
    if (res.run.phase === "fight") { hand(); controls(); } else if (cardNode) cardNode.classList.add("gone");
    dom.msg.textContent = "";
    for (const n of dom.foes.values()) { ["can", "cannot", "first", "lethal"].forEach(k => n.node.classList.remove(k)); n.prev.textContent = ""; }
    later(170, () => (quiet ? selfImpact(res, color) : impact(res, color)));
  }

  /* what a card did to you, said beside your health */
  function selfNote(res) {
    const me = res.events.find(e => e.type === "self");
    if (!me) return;
    const [x, y] = center(dom.life), block = res.events.find(e => e.type === "block");
    restart(dom.life, "bump");
    Fx.note(x + 30, y + 26, me.from + " → " + me.to + (block ? "  ▣ +" + block.amount : ""), me.to > me.from ? "#97c4a8" : "#eee8d8");
  }
  /* a card that changed only you: no streak, no score, just the number changing */
  function selfImpact(res, color) {
    const [x, y] = center(dom.life), bitten = res.events.find(e => e.type === "hurt");
    hud();
    Fx.hit(x, y, color, 1); Sound.hit(1);
    selfNote(res);
    if (bitten) { Sound.hurt(); buzz(60); Fx.note(x + 30, y + 52, "Thorns −" + bitten.amount, "#e0705f"); }
    later(220, () => { lock(false); update(); });
  }

  function impact(res, color) {
    const score = res.events.find(e => e.type === "score"), streak = score.combo;
    const changes = moves(res.events), kills = res.events.filter(e => e.type === "kill");
    const [bx, by] = center(dom.board);
    if (res.run.phase === "fight" && res.events.some(e => e.type === "born")) foes(new Set(changes.map(e => e.uid)));
    const soaked = shields(res.events);
    changes.forEach(e => {
      const n = dom.foes.get(e.uid);
      if (!n) return;
      roll(n.num, e.from, e.to);
      restart(n.node, "hit");
      const [x, y] = center(n.node);
      Fx.hit(x, y, color, streak);
      const d = e.to - e.from;
      if (e.to > 0) Fx.toss(x, y - 26, (d < 0 ? "−" + -d : "+" + d), color);
    });
    if (res.events.some(e => e.type === "block")) { Sound.step(); Fx.note(bx, by - 30, "Blocking", "#7cc4ef"); }
    if (!kills.length && !soaked && !res.events.some(e => e.type === "block")) Sound.hit(streak);
    if (!kills.length && score.points >= 400) Fx.shake(1);
    tally(score);
    hud();
    selfNote(res);
    res.events.filter(e => e.type === "note").forEach((n, i) => later(150 + i * 140, () => { Sound.bonus(); Fx.note(bx, by - 62 + i * 26, n.text, "#e0b35c"); }));
    if (res.events.some(e => e.type === "shell")) Fx.note(bx, by + 20, "Shell cracked", "#eee8d8");
    res.events.filter(e => e.type === "down").forEach(d => { const t = dom.foes.get(d.uid); if (t) { const [x, y] = center(t.node); Fx.note(x, y - 40, "Down, for now", "#e0b35c"); } });
    if (res.events.some(e => e.type === "free")) Fx.note(bx, by + 50, "Free", "#97c4a8");
    const bitten = res.events.find(e => e.type === "hurt");
    if (bitten) { Sound.hurt(); buzz(60); Fx.flash("rgba(200,80,63,.4)"); Fx.note(bx, by + 40, "Thorns −" + bitten.amount, "#e0705f"); }
    else if (res.events.some(e => e.type === "blocked")) { Sound.step(); Fx.note(bx, by + 40, "Thorns blocked", "#7cc4ef"); }

    const rolled = changes.length ? (kills.length ? 340 : 250) : 160;
    if (kills.length) later(rolled, () => {
      kills.forEach(e => {
        const n = dom.foes.get(e.uid);
        if (!n) return;
        const [x, y] = center(n.node);
        Fx.zero(x, y, e.boss ? 1.7 : 1, n.num.offsetWidth);
        n.node.classList.add("dead");
      });
      Sound.zero(streak, kills.length); buzz(kills.length > 1 ? [25, 50, 35] : 25);
      Fx.shake(kills.length > 1 || kills.some(k => k.boss) ? 3 : 2);
      if (kills.length > 1 || kills.some(k => k.boss)) Fx.flash("rgba(214,169,86,.3)");
    });

    const revived = revivals(res.events, rolled);
    later(rolled + Math.max(kills.length ? 420 : 0, revived), () => {
      for (const n of dom.foes.values()) n.dying = false;
      if (res.run.phase === "fight") { lock(false); update(); return; }
      hud();
      finish(res);
    });
  }

  /* what happens once the last number is gone, or you are */
  function finish(res) {
    const run = res.run;
    lock(true);
    endTally();
    if (run.phase === "lessondone") { Sound.clear(); later(700, () => go("lessondone")); return; }
    if (run.phase === "over") {
      if (run.won) { Sound.clear(); later(900, () => go("over")); } else later(700, () => go("over"));
      return;
    }
    const stage = res.events.find(e => e.type === "stage");
    const rows = run.mode === "siege"
      ? [["Waves held", run.wave + 1 + " of " + C.SIEGE.waves], ["Health back", "+" + run.reward.healed], ["Score", run.score.toLocaleString()]]
      : [["Coins", "+" + run.reward.coins], ["Stop bonus", "+" + (stage ? stage.points : 0).toLocaleString()], ["Score", run.score.toLocaleString()]];
    Sound.clear();
    later(1500, () => go("reward"));
    Fx.sheet("Cleared", rows, () => hurry(), () => Sound.tick());
  }

  function undo() {
    if (!hurry() || !ui.undo.length) return;
    endTally();
    Sound.back();
    S.run = ui.undo.pop(); ui.sel = null; ui.first = null; ui.info = ""; ui.shown = null;
    save(); update();
  }

  function end() {
    if (!hurry()) return;
    endTally();
    const before = S.run, res = C.endTurn(before);
    A.record(P, before, res);
    S.run = res.run; note(S.run); ui.undo = []; ui.sel = null; ui.first = null; ui.info = ""; save();
    lock(true);
    const hurt = res.events.find(e => e.type === "hurt"), blocked = res.events.find(e => e.type === "blocked");
    const math = res.events.filter(e => e.type === "math" || e.type === "fizzle");
    math.forEach((m, k) => {
      const n = dom.foes.get(m.uid);
      if (n) restart(n.node, "lunge");
      later(160 + k * 260, () => {
        const [x, y] = center(dom.board);
        if (m.type === "math") { Sound.hurt(); buzz(60); Fx.flash("rgba(160,50,110,.45)"); Fx.shake(2); Fx.note(x, y - 36 - k * 24, D.ATTACKS[m.op].face + ": " + m.from + " → " + m.to, "#ff9ad0"); }
        else { Sound.step(); Fx.note(x, y - 36 - k * 24, D.ATTACKS[m.op].face + " fails", "#7cc4ef"); }
      });
    });
    const [bx, by] = center(dom.board);
    for (const n of dom.foes.values()) { ["can", "cannot", "first", "lethal"].forEach(k => n.node.classList.remove(k)); n.prev.textContent = ""; }
    const early = moves(res.events.filter(e => e.why === "relic" || e.why === "domino"));
    /* marks, wind and splits say what happened */
    res.events.filter(e => e.type === "mark").forEach((m, k) => later(260 + k * 140, () => { const n = dom.foes.get(m.uid); if (n) { const [x, y] = center(n.node); Fx.note(x, y - 30, "Mark " + m.op, m.op === "+6" ? "#e0705f" : "#97c4a8"); Sound.step(); } }));
    if (res.events.some(e => e.type === "wind")) later(300, () => { Fx.note(bx, by - 70, "Crosswind ⇢", "#7cc4ef"); Sound.step(); });
    res.events.filter(e => e.type === "note").forEach((m, k) => later(380 + k * 140, () => Fx.note(bx, by + 40 + k * 26, m.text, "#e0b35c")));
    early.forEach(e => { const n = dom.foes.get(e.uid); if (n) { roll(n.num, e.from, e.to); restart(n.node, "hit"); } });
    const through = res.events.filter(e => e.type === "breach");
    if ((hurt || blocked) && before.mode !== "siege") for (const n of dom.foes.values()) restart(n.node, "lunge");
    /* what gets through drops past the wall and is gone */
    through.forEach(e => { const n = dom.foes.get(e.uid); if (n) n.node.classList.add("breach"); });
    shields(res.events);
    const revived = revivals(res.events, early.length ? 360 : 200);
    later(early.length ? 360 : 200, () => {
      if (hurt) { Sound.hurt(); buzz(70); Fx.flash("rgba(200,80,63,.55)"); Fx.shake(3); Fx.note(bx, by, "−" + hurt.amount + " health", "#e0705f"); }
      else if (blocked) { Sound.step(); Fx.note(bx, by, "Blocked", "#7cc4ef"); }
      hud();
      moves(res.events.filter(e => e.why === "boss" || e.why === "mark")).forEach(e => { const n = dom.foes.get(e.uid); if (n) { roll(n.num, e.from, e.to); restart(n.node, "hit"); } });
      res.events.filter(e => e.type === "kill").forEach(e => { const n = dom.foes.get(e.uid); if (n) { n.node.classList.add("dead"); Sound.zero(1, 1); } });
      res.events.filter(e => e.type === "stand").forEach(s => { const n = dom.foes.get(s.uid); if (n) { roll(n.num, 0, s.v); restart(n.node, "hit"); const [x, y] = center(n.node); Fx.note(x, y - 50, "It stands up again", "#e0705f"); Sound.boss(); } });
      res.events.filter(e => e.type === "raise").forEach(r => { const n = dom.foes.get(r.uid), e = res.run.fight.enemies.find(x => x.uid === r.uid); if (n && e) { setShield(n, e.shield); const [x, y] = center(n.node); Fx.note(x, y - 40, "Shield up", "#7cc4ef"); Sound.step(); } });
    });
    const lessonSurvived = before.tutorial !== null && D.LESSONS[before.tutorial].goal === "survive" && res.run.phase === "fight";
    const lesson = before.tutorial !== null ? D.LESSONS[before.tutorial] : null;
    later(Math.max(720, revived + 300, 420 + math.length * 260), () => {
      if (lessonSurvived) { S.run.phase = "lessondone"; go("lessondone"); return; }
      if (lesson && lesson.goal === "spoil" && res.run.phase === "fight") {
        if (math.some(m => m.type === "fizzle") && !math.some(m => m.type === "math")) { S.run.phase = "lessondone"; go("lessondone"); return; }
        lock(false); startLesson(before.tutorial); ui.info = "It landed. Make your ♥ odd before you end the turn."; update(); return;
      }
      if (res.run.phase === "fight") { lock(false); update(); return; }
      finish(res);
    });
  }

  /* ---------- between fights ---------- */
  function siegeReward() {
    const run = S.run, r = run.reward;
    const act = a => { S.run = C.choose(S.run, a); note(S.run); save(); Sound.pick(); ui.picking = null; ui.chosen = null; render(); };
    const next = () => { Sound.select(); set(C.choose(S.run, { done: true })); waveTitle(); };
    const pickThing = what => () => { Sound.select(); ui.picking = what; ui.chosen = null; render(); };
    const back = () => { ui.picking = null; ui.chosen = null; render(); };
    const first = !ui.announced; ui.announced = true;
    if (first) for (let i = 0; i < 3; i++) Sound.flip(i);
    if (ui.picking === "view") return el("div", { class: "stack" }, topBar("home"), viewDeck());
    if (ui.picking === "remove") return el("div", { class: "stack" }, topBar("home"), deckList("Remove a card", "Instead of the other spoils.", (id, i) => C.canRemove(run.deck, i), i => act({ remove: i }), back));
    if (ui.picking === "upgrade") {
      if (ui.chosen !== null) {
        const id = run.deck[ui.chosen];
        return el("div", { class: "stack" }, topBar("home", "Sharpen"), el("div", { class: "swap" }, cardFace(id), el("b", null, "→"), cardFace(id + "+")),
          btn("Sharpen it", () => act({ upgrade: ui.chosen }), "primary"), btn("Back", () => { Sound.back(); ui.chosen = null; render(); }, "quiet"));
      }
      return el("div", { class: "stack" }, topBar("home"), deckList("Sharpen a card", "Instead of the other spoils.", id => C.canUpgrade(id), i => { ui.chosen = i; render(); }, back));
    }
    const relicsLeft = r.relics.length && !r.tookRelic;
    const extra = r.relic && !run.relics.includes(r.relic) ? D.RELICS[r.relic] : null;
    const coming = r.wave + 1 < C.SIEGE.waves ? planned(run, r.wave + 1) : [];
    return el("div", { class: "stack" }, topBar("home", "Wave " + (r.wave + 1) + " held"), purse(),
      relicsLeft ? [el("h3", null, "The boss left a relic. Take one"), r.relics.map((k, i) => relicTile(k, () => act({ relic: i })))] : null,
      r.tookCard ? null : [el("h2", null, "Pick one thing"),
        el("h3", null, "A new card"),
        el("div", { class: "grid prizes" }, r.cards.map((id, i) => cardFace(id, { cls: first ? "flipin" : "", style: first ? "animation-delay:" + i * 100 + "ms" : null, onclick: () => act({ card: i }) }))),
        extra ? [el("h3", null, "Or this relic"), relicTile(r.relic, () => act({ spare: true }))] : null,
        el("h3", null, "Or work on what you have"),
        el("div", { class: "spoils" },
          btn("Sharpen a card", pickThing("upgrade"), "", { "data-spoil": "upgrade", disabled: !run.deck.some(C.canUpgrade) }),
          btn("Patch the wall +" + Math.min(C.REPAIR, run.maxHp - run.hp), () => act({ repair: true }), "", { "data-spoil": "repair", disabled: run.hp >= run.maxHp }),
          btn("Remove a card instead", pickThing("remove"), "", { "data-spoil": "remove" }))],
      coming.length ? el("div", { class: "paper ahead" }, el("b", { class: "head" }, "Next: wave " + (r.wave + 2)), coming.map(n => el("div", { class: "entry " + n.type, "data-news": n.key }, el("b", null, n.sign + " " + n.name), el("p", null, n.text)))) : null,
      btn(r.tookCard && !relicsLeft ? "Next wave" : "Skip to the next wave", next, r.tookCard && !relicsLeft ? "primary" : "quiet"));
  }

  function reward() {
    if (S.run.reward.siege) return siegeReward();
    const run = S.run, r = run.reward;
    const done = () => { set(C.choose(S.run, { done: true })); if (r.boss) Fx.title(LINE_NAME[S.run.act], "Next line", LINE[S.run.act]); };
    /* a tough fight's relic is yours at once */
    if (!r.boss && r.relics.length && !r.tookRelic) { S.run = C.choose(run, { relic: 0 }); note(S.run); save(); return reward(); }
    const first = !ui.announced; ui.announced = true;
    if (first) for (let i = 0; i < 3; i++) Sound.flip(i);
    const take = action => { Sound.pick(); S.run = C.choose(S.run, action); note(S.run); save(); if (!S.run.reward.boss) { done(); return; } render(); };
    return el("div", { class: "stack" }, topBar("home", r.boss ? "Boss down" : "Stop cleared"), purse(),
      !r.boss && r.relics.length ? [el("h3", null, "You found a relic"), relicTile(r.relics[0])] : null,
      r.boss ? [el("h2", null, r.tookRelic ? "Relic taken" : "Take one great relic"),
        r.tookRelic ? null : r.relics.map((k, i) => relicTile(k, () => take({ relic: i })))] : null,
      r.tookCard ? null : [el("h2", null, "Add one card"),
        el("div", { class: "grid prizes" }, r.cards.map((id, i) => cardFace(id, { cls: first ? "flipin" : "", style: first ? "animation-delay:" + i * 100 + "ms" : null, onclick: () => take({ card: i }) })))],
      btn(r.tookCard && (!r.boss || r.tookRelic) ? "Ride on" : "Skip and ride on", () => { Sound.select(); done(); }, r.tookCard ? "primary" : "quiet"));
  }

  function rest() {
    const run = S.run;
    const heal = Math.min(run.maxHp - run.hp, Math.round(run.maxHp * (run.pressure >= 2 ? 0.22 : 0.35)));
    if (ui.picking === "upgrade") {
      if (ui.chosen !== null) {
        const id = run.deck[ui.chosen];
        return el("div", { class: "stack" }, topBar("home", "Sharpen"),
          el("div", { class: "swap" }, cardFace(id), el("b", null, "→"), cardFace(id + "+")),
          btn("Sharpen it", () => { Sound.pick(); set(C.choose(S.run, { upgrade: ui.chosen })); }, "primary"),
          btn("Back", () => { Sound.back(); ui.chosen = null; render(); }, "quiet"));
      }
      return el("div", { class: "stack" }, topBar("home"), deckList("Sharpen a card", "Pick one to see its sharper form.", id => C.canUpgrade(id), i => { ui.chosen = i; render(); }, () => { ui.picking = null; render(); }));
    }
    if (ui.picking === "view") return el("div", { class: "stack" }, topBar("home"), viewDeck());
    return el("div", { class: "stack" }, topBar("home", "Rest stop"), purse(),
      el("button", { type: "button", class: "tile", onclick: () => { Sound.pick(); set(C.choose(S.run, { heal: true })); } }, el("b", null, "Rest"), el("span", null, "Heal " + heal + " health.")),
      el("button", { type: "button", class: "tile", onclick: () => { Sound.select(); ui.picking = "upgrade"; render(); } }, el("b", null, "Sharpen"), el("span", null, "Upgrade one card for the rest of the run.")));
  }

  function shop() {
    const run = S.run, s = run.shop;
    const act = a => { S.run = C.choose(S.run, a); note(S.run); save(); Sound.pick(); ui.chosen = null; ui.picking = null; ui.info = ""; render(); };
    if (ui.picking === "view") return el("div", { class: "stack" }, topBar("home"), viewDeck());
    if (ui.picking === "remove") return el("div", { class: "stack" }, topBar("home"), deckList("Remove a card", "Costs " + s.remove + " coins.", (id, i) => C.canRemove(run.deck, i), i => act({ remove: i }), () => { ui.picking = null; render(); }));
    const sel = ui.info;
    const buy = (price, action) => btn("Buy for ¢ " + price, () => act(action), "primary", { disabled: run.coins < price });
    let detail = el("p", { class: "muted" }, "Tap something to look closer.");
    if (sel && sel.kind === "card") { const it = s.cards[sel.i], c = C.card(it.id); detail = el("div", { class: "stack" }, el("p", null, el("strong", null, c.face + (c.up ? " upgraded" : "")), " " + c.hint + "."), buy(it.price, { card: sel.i })); }
    if (sel && sel.kind === "relic") { const it = s.relics[sel.i]; detail = el("div", { class: "stack" }, relicTile(it.key), buy(it.price, { relic: sel.i })); }
    return el("div", { class: "stack" }, topBar("home", "Kiosk"), purse(),
      el("div", { class: "grid four" }, s.cards.map((it, i) => el("div", { class: "ware" + (it.sold ? " sold" : "") },
        cardFace(it.id, { cls: sel && sel.kind === "card" && sel.i === i ? "sel" : "", onclick: it.sold ? null : () => { Sound.select(); ui.info = { kind: "card", i }; render(); } }),
        el("span", { class: "price" }, it.sold ? "sold" : "¢ " + it.price)))),
      el("div", { class: "relics big" }, s.relics.map((it, i) => el("div", { class: "ware" + (it.sold ? " sold" : "") },
        token(it.key, it.sold ? null : () => { Sound.select(); ui.info = { kind: "relic", i }; render(); }), el("span", { class: "price" }, it.sold ? "sold" : "¢ " + it.price)))),
      detail,
      btn(s.removed ? "Card removed" : "Remove a card, ¢ " + s.remove, () => { Sound.select(); ui.picking = "remove"; render(); }, "", { disabled: s.removed || run.coins < s.remove }),
      btn("Leave the kiosk", () => { Sound.back(); set(C.choose(S.run, { done: true })); }, "quiet"));
  }

  function event() {
    const run = S.run, ev = run.event, info = D.EVENTS[ev.key];
    const act = a => { S.run = C.choose(S.run, a); note(S.run); save(); Sound.pick(); ui.picking = null; render(); };
    if (ui.picking === "view") return el("div", { class: "stack" }, topBar("home"), viewDeck());
    if (ui.picking) {
      const [kind, option] = ui.picking.split(":");
      return el("div", { class: "stack" }, topBar("home"), deckList(kind === "remove" ? "Remove a card" : "Copy a card", "Pick one.", kind === "remove" ? (id, i) => C.canRemove(run.deck, i) : null, i => act({ option: Number(option), index: i }), () => { ui.picking = null; render(); }));
    }
    return el("div", { class: "stack" }, topBar("home", "Along the way"), purse(),
      el("div", { class: "paper event" }, el("b", { class: "head" }, info.name), el("p", null, info.text)),
      ev.riddle ? el("div", { class: "hero riddle" }, flaps(ev.done && ev.done.startsWith("Click") ? 0 : ev.riddle.n)) : null,
      ev.done === null
        ? C.eventChoices(run).map((c, i) => btn(c.label, () => { if (c.pick) { Sound.select(); ui.picking = c.pick + ":" + i; render(); } else act({ option: i }); }, ev.riddle ? "keys" : "", { disabled: !!c.off }))
        : [el("p", { class: "said" }, ev.done), btn("Ride on", () => { Sound.select(); set(C.choose(S.run, { done: true })); }, "primary")]);
  }

  function over() {
    const run = S.run, won = !!run.won;
    const scoreNum = el("b", null, run.score.toLocaleString());
    if (!ui.announced) {
      ui.announced = true;
      queueMicrotask(() => {
        if (won) Sound.win(); else Sound.lose();
        if (!Fx.calm()) {
          const t0 = Date.now(), mine = ui; let ticks = 0;
          const step = () => { if (ui !== mine) return; const k = Math.min(1, (Date.now() - t0) / 1100); scoreNum.textContent = Math.round(run.score * k).toLocaleString(); if (++ticks % 5 === 0 && k < 1) Sound.tick(); if (k < 1) requestAnimationFrame(step); };
          step();
        }
      });
    }
    const boss = run.fight && run.fight.type === "boss" && !won ? D.BOSSES[run.bosses[run.act]].name : null;
    if (run.mode === "siege") return el("div", { class: "stack center" }, topBar("home"),
      el("h1", { class: won ? "won" : "lost" }, won ? "Held" : "Overrun"),
      el("p", null, won ? "All " + C.SIEGE.waves + " waves, with " + D.KITS[run.kit].name + "." : "They got through on wave " + (run.wave + 1) + "."),
      el("div", { class: "final" }, scoreNum, el("span", null, run.record ? "new best siege score" : "score")),
      el("div", { class: "paper" }, [["Waves held", run.stats.fights], ["Numbers zeroed", run.stats.kills], ["Best streak", "×" + (run.stats.best || 1)]].map(([k, v], i) => el("div", { class: "row", style: "animation-delay:" + (400 + i * 140) + "ms" }, el("span", null, k), el("strong", null, String(v))))),
      run.relics.length ? el("div", { class: "relics" }, run.relics.map(k => token(k, null, "small"))) : null,
      btn("New siege", () => { Sound.select(); S.run = null; go("newrun", { newMode: "siege" }); }, "primary"),
      btn("Title screen", () => { Sound.back(); S.run = null; go("home"); }, "quiet"));
    return el("div", { class: "stack center" }, topBar("home"),
      el("h1", { class: won ? "won" : "lost" }, won ? "Terminus" : "Stopped"),
      el("p", null, won ? "You rode all three lines with " + D.KITS[run.kit].name + "." : boss ? boss + " stopped you on the " + LINE_NAME[run.act].toLowerCase() + "." : "Your run ended on the " + LINE_NAME[run.act].toLowerCase() + ", stop " + run.stats.path + "."),
      el("div", { class: "final" }, scoreNum, el("span", null, run.record ? "new best score" : "score")),
      (run.unlocks || []).length ? el("div", { class: "unlocks" }, run.unlocks.map(t => el("div", null, t))) : null,
      el("div", { class: "paper" }, [["Numbers zeroed", run.stats.kills], ["Fights won", run.stats.fights], ["Bosses beaten", run.stats.bosses.length], ["Best streak", "×" + (run.stats.best || 1)], ["Pressure", run.pressure]].map(([k, v], i) => el("div", { class: "row", style: "animation-delay:" + (400 + i * 140) + "ms" }, el("span", null, k), el("strong", null, String(v))))),
      run.relics.length ? el("div", { class: "relics" }, run.relics.map(k => token(k, null, "small"))) : null,
      btn("New run", () => { Sound.select(); S.run = null; go("newrun", { newMode: "run" }); }, "primary"),
      btn("Title screen", () => { Sound.back(); S.run = null; go("home"); }, "quiet"));
  }

  function render() {
    clearInterval(demoTimer);
    dom = null;
    const screens = { home, how, board, codex, achievements, settings, newrun, lessons, lessondone, map, fight, reward, rest, shop, event, over };
    let name = screens[S.screen] ? S.screen : "home";
    const needs = { map: "map", fight: "fight", reward: "reward", rest: "rest", shop: "shop", event: "event", over: "over", lessondone: "lessondone" };
    if (needs[name] && (!S.run || S.run.phase !== needs[name])) name = S.run && screens[screenFor(S.run)] ? screenFor(S.run) : "home";
    const scroll = window.scrollY, same = app.dataset.screen === name;
    app.dataset.screen = name;
    document.body.dataset.line = S.run && needs[name] ? String(S.run.act) : "";
    Music.scene(S.run && needs[name] ? S.run.act + 1 : 1, name === "fight" && (S.run.fight.type === "boss" || S.run.fight.enemies.some(e => e.ram || e.sb)));
    app.replaceChildren(screens[name]());
    if (same && window.scrollY !== scroll) window.scrollTo(0, scroll);
    syncBack();
  }

  /* ---------- the back button, in the installed app ----------
     One history entry per level, so Android's Back goes up one screen and only leaves from the title. */
  const PARENT = { board: "settings" };
  const depth = () => (S.screen === "home" ? 0 : S.screen === "board" || ui.picking || ui.help || ui.confirm ? 2 : 1);
  let rewinding = false;
  function syncBack() {
    if (!PWA || rewinding) return;
    const have = (history.state && history.state.zb) || 0, want = depth();
    if (want > have) for (let d = have + 1; d <= want; d++) history.pushState({ zb: d }, "");
    else if (want < have) { rewinding = true; history.go(want - have); }
  }
  function goUp() {
    if (ui.picking || ui.confirm) { ui.picking = null; ui.confirm = null; Sound.back(); render(); }
    else if (ui.help) { ui.help = false; Sound.back(); update(); }
    else if (S.screen === "fight") leaveFight();
    else if (S.screen === "lessondone") { S.run = S.held || null; S.held = null; Sound.back(); go("home"); }
    else if (S.screen === "over") { S.run = null; Sound.back(); go("home"); }
    else if (S.screen !== "home") { Sound.back(); go(PARENT[S.screen] || "home"); }
    syncBack();
  }
  if (PWA) window.addEventListener("popstate", () => { if (rewinding) { rewinding = false; syncBack(); } else goUp(); });

  function boot(data) {
    const saved = data && data.screen ? data : read(SAVE);
    if (saved && saved.screen) S = saved;
    if (PWA) { history.replaceState(null, ""); PWA.onChange(() => { if (S.screen === "home" || S.screen === "settings") render(); }); }
    applyMotion();
    /* anything already earned is marked without a fuss */
    if (live(S.run)) A.seen(P, S.run);
    A.check(P, today()); saveProfile();
    try { render(); } catch (e) {
      /* a save this version can't read is kept aside, never thrown away */
      try { localStorage.setItem(SAVE + ".old", localStorage.getItem(SAVE)); } catch (x) { /* fine */ }
      S = { screen: "home", run: null }; render();
    }
  }
  for (const type of ["pointerdown", "keydown"]) document.addEventListener(type, () => { Sound.unlock(); Music.unlock(); }, true);
  window.claude?.hot?.snapshot(() => S);
  window.claude?.hot?.ready ? window.claude.hot.ready(boot) : boot(window.claude?.hot?.data ?? null);
})();
