/* Game sounds, synthesized with the Web Audio API: card stock, flap clacks, soft mallets and a low thud, in one small room.
   Nothing here may ever break the game, so every call is wrapped. */
(function () {
  "use strict";
  const KEY = "numbergame.muted";
  let ctx = null, out = null, room = null, hiss = null, muted = false, touched = false;
  try { muted = localStorage.getItem(KEY) === "1"; } catch (e) { /* no storage: sound on */ }

  /* The browser only lets audio start from a touch, so nothing is made before the first one. */
  function wake() {
    if (muted || !touched) return null;
    try {
      if (!ctx) {
        const A = window.AudioContext || window.webkitAudioContext;
        if (!A) return null;
        ctx = new A();
        const comp = ctx.createDynamicsCompressor();
        out = ctx.createGain(); out.gain.value = 0.6;
        out.connect(comp); comp.connect(ctx.destination);
        hiss = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
        const d = hiss.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
        /* a short dark room, so hits have a tail instead of stopping dead */
        const len = Math.floor(ctx.sampleRate * 1.3), ir = ctx.createBuffer(2, len, ctx.sampleRate);
        for (let ch = 0; ch < 2; ch++) {
          const data = ir.getChannelData(ch); let low = 0;
          for (let i = 0; i < len; i++) { low += 0.25 * (Math.random() * 2 - 1 - low); data[i] = low * Math.pow(1 - i / len, 3); }
        }
        const verb = ctx.createConvolver(); verb.buffer = ir;
        room = ctx.createGain(); room.gain.value = 0.5;
        room.connect(verb); verb.connect(out);
      }
      if (ctx.state === "suspended") ctx.resume().catch(() => {});
      return ctx;
    } catch (e) { return null; }
  }

  function env(g, at, peak, len, attack) {
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(peak, at + (attack || 0.004));
    g.gain.exponentialRampToValueAtTime(0.0001, at + len);
  }
  function tone(f, opt) {
    const c = wake(); if (!c) return;
    const { t = 0, len = 0.12, type = "sine", gain = 0.2, to = 0, send = 0, attack = 0 } = opt || {};
    try {
      const at = c.currentTime + t, o = c.createOscillator(), g = c.createGain();
      o.type = type; o.frequency.setValueAtTime(f, at);
      if (to) o.frequency.exponentialRampToValueAtTime(to, at + len);
      env(g, at, gain, len, attack); o.connect(g); g.connect(out);
      if (send) { const s = c.createGain(); s.gain.value = send; g.connect(s); s.connect(room); }
      o.start(at); o.stop(at + len + 0.02);
    } catch (e) { /* silent */ }
  }
  function noise(opt) {
    const c = wake(); if (!c) return;
    const { t = 0, len = 0.05, gain = 0.2, f = 2000, q = 1, kind = "bandpass", to = 0, send = 0, attack = 0 } = opt || {};
    try {
      const at = c.currentTime + t, s = c.createBufferSource(), flt = c.createBiquadFilter(), g = c.createGain();
      s.buffer = hiss; flt.type = kind; flt.frequency.setValueAtTime(f, at); flt.Q.value = q;
      if (to) flt.frequency.exponentialRampToValueAtTime(to, at + len);
      env(g, at, gain, len, attack); s.connect(flt); flt.connect(g); g.connect(out);
      if (send) { const w = c.createGain(); w.gain.value = send; g.connect(w); w.connect(room); }
      s.start(at, Math.random() * 0.4); s.stop(at + len + 0.02);
    } catch (e) { /* silent */ }
  }

  /* A low minor pentatonic ladder: a longer streak climbs, and it never turns into a jingle. */
  const STEPS = [0, 3, 5, 7, 10, 12, 15, 17, 19, 22, 24, 27, 29];
  const note = i => 220 * Math.pow(2, STEPS[Math.max(0, Math.min(STEPS.length - 1, i))] / 12);
  /* wooden mallet: a round fundamental with a very short knock on top */
  function mallet(f, t, gain, len) {
    tone(f, { t, len: len || 0.34, gain, send: 0.5 });
    tone(f * 3.93, { t, len: 0.05, gain: gain * 0.35 });
  }
  function thud(gain, t, len) {
    tone(105, { t, len: len || 0.24, gain, to: 42, send: 0.25 });
    noise({ t, len: 0.07, f: 320, kind: "lowpass", gain: gain * 0.9 });
  }
  const snap = (t, gain, f) => noise({ t, len: 0.035, f: f || 2300, q: 0.8, gain });

  const Sound = {
    unlock() { touched = true; wake(); },
    muted: () => muted,
    toggle() {
      muted = !muted;
      try { localStorage.setItem(KEY, muted ? "1" : "0"); } catch (e) { /* fine */ }
      if (muted) { try { ctx && ctx.suspend(); } catch (e) { /* fine */ } } else { touched = true; Sound.select(); }
      return muted;
    },
    select() { snap(0, 0.12, 3200); tone(520, { len: 0.035, gain: 0.04 }); },
    back() { snap(0, 0.09, 1500); },
    slide() { noise({ len: 0.13, f: 1100, to: 2600, q: 0.7, gain: 0.1, attack: 0.05 }); },
    clack(t) { noise({ t, len: 0.018, f: 1300 + Math.random() * 500, q: 4, gain: 0.26 }); },
    hit(streak) { snap(0, 0.4, 1700); thud(0.26, 0, 0.13); mallet(note(streak - 1), 0.01, 0.16, 0.22); },
    zero(streak, count) {
      thud(0.75, 0, 0.45);
      noise({ len: 0.5, f: 2400, to: 180, kind: "lowpass", gain: 0.2, send: 0.6 });
      const base = Math.min(streak - 1, 7);
      mallet(note(base), 0.02, 0.2, 0.7); mallet(note(base + 2), 0.02, 0.13, 0.7); mallet(note(base + 5), 0.09, 0.11, 0.8);
      for (let i = 1; i < Math.min(count, 4); i++) { thud(0.4, i * 0.11); mallet(note(base + 5 + i), 0.11 * i + 0.05, 0.12, 0.6); }
    },
    /* the score being counted: cut, then streak, then the total */
    tally(beat, streak) { mallet(note(Math.min(streak, 8) + beat * 2 - 1), 0, 0.09, 0.16); noise({ len: 0.012, f: 4200, q: 2, gain: 0.12 }); },
    total(points) {
      const big = points >= 800;
      for (let i = 0; i < (big ? 7 : 3); i++) noise({ t: i * 0.028, len: 0.012, f: 3000 + i * 220, q: 5, gain: 0.14 });
      if (big) thud(0.3, 0.16);
    },
    tick() { noise({ len: 0.014, f: 2600, q: 6, gain: 0.14 }); },
    bonus() { mallet(note(7), 0, 0.12, 0.25); mallet(note(10), 0.09, 0.12, 0.45); },
    nope() { thud(0.2, 0, 0.09); thud(0.16, 0.09, 0.09); },
    hurt() { thud(0.8, 0, 0.5); tone(82, { len: 0.55, type: "sawtooth", gain: 0.1, to: 55, send: 0.4 }); noise({ len: 0.2, f: 500, kind: "lowpass", gain: 0.3 }); },
    step() { thud(0.42, 0, 0.16); snap(0.02, 0.1, 700); },
    deal(n) { for (let i = 0; i < n; i++) snap(i * 0.06, 0.13 + Math.random() * 0.05, 1800 + Math.random() * 900); },
    boss() { [0, 0.45].forEach(t => thud(0.7, t, 0.5)); tone(55, { len: 1.4, type: "sawtooth", gain: 0.09, send: 0.7, attack: 0.3 }); },
    clear() { thud(0.4, 0); [0, 3, 5].forEach(s => mallet(note(s), 0.03, 0.12, 1.1)); mallet(note(7), 0.2, 0.1, 1.2); },
    pick() { snap(0, 0.3, 2000); thud(0.18, 0.02, 0.1); mallet(note(5), 0.03, 0.08, 0.3); },
    flip(i) { snap(i * 0.1, 0.24, 1600); },
    win() { thud(0.6, 0); [0, 3, 5, 7, 10].forEach((s, i) => mallet(note(s), 0.04 + i * 0.13, 0.13, 1.4)); [55, 110].forEach(f => tone(f, { t: 0.1, len: 1.8, gain: 0.14, send: 0.5, attack: 0.25 })); },
    lose() { thud(0.6, 0, 0.5); [5, 3, 0].forEach((s, i) => mallet(note(s) / 2, 0.15 + i * 0.28, 0.16, 0.8)); }
  };
  window.Sound = Sound;
})();
