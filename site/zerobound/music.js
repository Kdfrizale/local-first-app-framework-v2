/* The background loop, synthesized: slow pads and soft mallets in the same key as the game's sounds, kept well under them.
   Each line of the route adds a layer. Its own on/off, apart from the sound effects. Nothing here may break the game. */
(function () {
  "use strict";
  const KEY = "zerobound.music";
  const EIGHTH = 60 / 66 / 2, LEVEL = 0.34;
  let ctx = null, out = null, hiss = null, timer = null, muted = false, touched = false, next = 0, step = 0, line = 1, boss = false;
  try { muted = localStorage.getItem(KEY) === "0"; } catch (e) { /* no storage: music on */ }

  const hz = (semi, base) => (base || 220) * Math.pow(2, semi / 12);
  /* four slow bars: Am7, Fmaj7, Cmaj7, G6, as semitones from A */
  const CHORDS = [[0, 3, 7, 10], [-4, 0, 3, 7], [3, 7, 10, 14], [-2, 2, 5, 7]];
  const _ = null;
  const TUNE = [
    12, _, _, _, 15, _, _, _, 10, _, _, 12, _, _, _, _,
    _, _, 8, _, 12, _, 15, _, _, _, _, _, 7, _, _, _,
    15, _, _, _, 14, _, 10, _, _, _, 7, _, _, _, _, _,
    _, _, 10, _, 14, _, _, _, 12, _, _, _, _, _, _, _];

  function start() {
    if (muted || !touched) return;
    try {
      if (!ctx) {
        const A = window.AudioContext || window.webkitAudioContext;
        if (!A) return;
        ctx = new A();
        const comp = ctx.createDynamicsCompressor();
        out = ctx.createGain();
        out.gain.setValueAtTime(0.0001, ctx.currentTime);
        out.gain.exponentialRampToValueAtTime(LEVEL, ctx.currentTime + 2.5);
        out.connect(comp); comp.connect(ctx.destination);
        hiss = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
        const d = hiss.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      }
      if (ctx.state === "suspended") ctx.resume().catch(() => {});
      if (!timer) timer = setInterval(tick, 120);
    } catch (e) { /* silent */ }
  }
  function stop() {
    if (timer) { clearInterval(timer); timer = null; }
    try { if (ctx) ctx.suspend(); } catch (e) { /* fine */ }
  }

  function voice(f, at, len, gain, attack, type, cutoff) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type || "sine"; o.frequency.setValueAtTime(f, at);
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(gain, at + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, at + len);
    if (cutoff) { const flt = ctx.createBiquadFilter(); flt.type = "lowpass"; flt.frequency.setValueAtTime(cutoff, at); o.connect(flt); flt.connect(g); }
    else o.connect(g);
    g.connect(out);
    o.start(at); o.stop(at + len + 0.05);
  }
  function brush(at, gain) {
    const s = ctx.createBufferSource(), flt = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = hiss; flt.type = "bandpass"; flt.frequency.setValueAtTime(5200, at); flt.Q.value = 1.4;
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(gain, at + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, at + 0.09);
    s.connect(flt); flt.connect(g); g.connect(out);
    s.start(at, 0.1); s.stop(at + 0.12);
  }

  /* one eighth note's worth of every layer that's on */
  function beat(i, at) {
    const chord = CHORDS[Math.floor(i / 16) % 4], in8 = i % 8, tune = TUNE[i % TUNE.length];
    /* always: a pad that breathes once per chord, and a few mallet notes, each with a soft echo */
    if (i % 16 === 0) chord.forEach((s, k) => voice(hz(s), at + k * 0.05, EIGHTH * 16.5, 0.045, 1.8, "triangle", 900));
    if (tune !== _) {
      voice(hz(tune), at, 1.1, 0.075, 0.008);
      voice(hz(tune, 220 * 3.93), at, 0.06, 0.014, 0.003);
      voice(hz(tune), at + EIGHTH * 3, 0.8, 0.022, 0.008);
    }
    /* second line: a round bass on the beat */
    if (line >= 2 && in8 % 4 === 0) voice(hz(chord[0], 110), at, 0.7, in8 ? 0.09 : 0.13, 0.015);
    /* third line: brushes between the beats and a slow rising figure */
    if (line >= 3) {
      if (i % 2 === 1) brush(at, in8 === 3 || in8 === 7 ? 0.05 : 0.025);
      if (i % 2 === 0) voice(hz(chord[(i / 2) % chord.length], 440), at, 0.35, 0.022, 0.006, "triangle", 2400);
    }
    /* a boss: a low double knock under everything */
    if (boss && (in8 === 0 || in8 === 3)) voice(hz(chord[0], 55), at, 0.4, in8 ? 0.11 : 0.17, 0.02);
  }

  function tick() {
    try {
      if (!ctx || ctx.state === "suspended" || ctx.state === "closed") return;
      if (next < ctx.currentTime) next = ctx.currentTime + 0.05;
      for (let n = 0; n < 8 && next < ctx.currentTime + 0.35; n++) { beat(step, next); next += EIGHTH; step = (step + 1) % 64; }
    } catch (e) { /* silent */ }
  }

  document.addEventListener("visibilitychange", () => { if (document.hidden) stop(); else start(); });

  window.Music = {
    unlock() { touched = true; start(); },
    muted: () => muted,
    toggle() {
      muted = !muted;
      try { localStorage.setItem(KEY, muted ? "0" : "1"); } catch (e) { /* fine */ }
      if (muted) stop(); else { touched = true; start(); }
      return muted;
    },
    /* which line we're on, and whether a boss is in front of you */
    scene(l, b) { line = l; boss = !!b; }
  };
})();
