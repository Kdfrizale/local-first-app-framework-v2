// Every note and noise is synthesised here with Web Audio: no sound files, nothing borrowed.
// The music follows the scenario (theme), the moment (mood) and the room on screen.
// It must never follow the round counter, or it would give away how long is left.
(function () {
  const S = (globalThis.Sound = {});
  const hz = m => 440 * Math.pow(2, (m - 69) / 12);
  const between = (a, b) => a + Math.random() * (b - a);

  // A scenario picks a theme with `sound: 'sea'`, or passes an object to override any field.
  const THEMES = S.THEMES = {
    title:   { root: 50, scale: [0, 2, 3, 5, 7, 8, 11], weather: ['rain'], voice: 'box', bell: 'church' },
    gaslamp: { root: 50, scale: [0, 2, 3, 5, 7, 8, 10], weather: ['rain', 'wind'], voice: 'box', bell: 'church' },
    sea:     { root: 46, scale: [0, 2, 3, 5, 7, 8, 11], weather: ['sea', 'hull'], voice: 'horn', bell: 'ship' },
    deep:    { root: 44, scale: [0, 1, 3, 5, 6, 8, 10], weather: ['sea', 'moan'], voice: 'glass', bell: 'ship' },
    rail:    { root: 48, scale: [0, 2, 3, 5, 7, 9, 10], weather: ['rails', 'wind'], voice: 'horn', bell: 'whistle' },
    hush:    { root: 45, scale: [0, 2, 3, 5, 7, 8, 11], weather: ['ticks'], voice: 'box', bell: 'church' },
    jungle:  { root: 43, scale: [0, 3, 5, 6, 7, 10], weather: ['insects', 'birds'], voice: 'glass', bell: 'drum' },
    dream:   { root: 49, scale: [0, 2, 4, 6, 7, 9, 11], weather: ['wind', 'ticks'], voice: 'box', bell: 'church' },
    ward:    { root: 47, scale: [0, 1, 4, 5, 7, 8, 11], weather: ['hum', 'water'], voice: 'glass', bell: 'church' }
  };
  S.ROOMS = ['engine', 'water', 'fire', 'piano', 'wireless'];

  // How loud each part plays in each mood. `private` is the same for everyone, whatever their secret.
  const MOODS = S.MOODS = {
    title:   { drone: .7, weather: .8, melody: 1 },
    explore: { drone: .6, weather: 1, melody: .7 },
    talk:    { drone: .45, weather: .4, melody: .35 },
    combat:  { drone: .9, weather: .4, choir: .6, drums: 1 },
    mythos:  { drone: 1, weather: .6, choir: 1, pulse: 1, bell: 1 },
    private: { drone: .35, weather: .25 },
    win:     { drone: .4, weather: .5, melody: 1 },
    lose:    { drone: .9, weather: .7, choir: .6 }
  };

  // ---------- one engine per AudioContext (an OfflineAudioContext works too, for checks) ----------
  S.engine = function (ctx) {
    const gain = (v, to) => { const g = ctx.createGain(); g.gain.value = v; if (to) g.connect(to); return g; };
    const filter = (type, f, q, to) => { const n = ctx.createBiquadFilter(); n.type = type; n.frequency.value = f; if (q) n.Q.value = q; if (to) n.connect(to); return n; };
    const out = ctx.createDynamicsCompressor();
    out.threshold.value = -16; out.ratio.value = 8; out.attack.value = .004; out.release.value = .25;
    out.connect(ctx.destination);

    const noise = brown => {
      const n = ctx.sampleRate * 4, b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0);
      let last = 0;
      for (let i = 0; i < n; i++) { const w = Math.random() * 2 - 1; if (brown) { last = (last + .02 * w) / 1.02; d[i] = last * 3.5; } else d[i] = w; }
      return b;
    };
    const WHITE = noise(false), BROWN = noise(true);
    const impulse = (() => {
      const n = Math.round(ctx.sampleRate * 2.6), b = ctx.createBuffer(2, n, ctx.sampleRate);
      for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 3.2); }
      return b;
    })();
    // A bus has its own volume and its own room echo.
    const bus = echo => {
      const vol = gain(1, out), input = gain(1, vol), verb = ctx.createConvolver(), wet = gain(echo, vol);
      verb.buffer = impulse; input.connect(verb); verb.connect(wet);
      return { vol, input };
    };
    const music = bus(.45), effects = bus(.25);

    // ---------- building blocks ----------
    // One note: quick rise, long fall. Returns nothing; it cleans itself up.
    function tone(to, { f, end, dur = .3, vol = .1, type = 'sine', at, attack = .008, low, vibrato }) {
      const t = at ?? ctx.currentTime, o = ctx.createOscillator(), g = gain(0);
      o.type = type; o.frequency.setValueAtTime(f, t);
      if (end) o.frequency.exponentialRampToValueAtTime(end, t + dur);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(.0005, t + dur);
      if (low) { const l = filter('lowpass', low, 0, g); o.connect(l); } else o.connect(g);
      if (vibrato) { const v = ctx.createOscillator(), d = gain(f * .012); v.frequency.value = vibrato; v.connect(d); d.connect(o.frequency); v.start(t); v.stop(t + dur); }
      g.connect(to); o.start(t); o.stop(t + dur + .05);
    }
    // One burst of filtered noise: knocks, rustles, hisses.
    function burst(to, { f = 1000, end, q = 1, type = 'bandpass', dur = .1, vol = .1, at, attack = .002, brown }) {
      const t = at ?? ctx.currentTime, s = ctx.createBufferSource(), flt = filter(type, f, q), g = gain(0, to);
      s.buffer = brown ? BROWN : WHITE; s.loop = true;
      if (end) { flt.frequency.setValueAtTime(f, t); flt.frequency.exponentialRampToValueAtTime(end, t + dur); }
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(.0005, t + dur);
      s.connect(flt); flt.connect(g); s.start(t, Math.random() * 3); s.stop(t + dur + .05);
    }

    // ---------- continuous layers ----------
    // A layer owns the sources it keeps running, and may schedule events through tick(from, to).
    function layer(kind, theme) {
      const g = gain(0, music.input), running = [];
      const run = n => { n.start(); running.push(n); return n; };
      const loop = (brown, to) => { const s = ctx.createBufferSource(); s.buffer = brown ? BROWN : WHITE; s.loop = true; s.connect(to); return run(s); };
      const osc = (type, f, to) => { const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; o.connect(to); return run(o); };
      // Slow wobble on any setting.
      const lfo = (param, rate, depth) => { const d = gain(depth); d.connect(param); osc('sine', rate, d); };
      // Events at uneven gaps.
      const every = (min, max, fn, first = min * .5) => { let next = null; return (from, to) => { if (next === null || next < from) next = from + (next === null ? first : .05); while (next < to) { fn(next); next += between(min, max); } }; };
      const root = theme.root, note = (degree, octave = 0) => hz(root + 12 * (octave + Math.floor(degree / theme.scale.length)) + theme.scale[((degree % theme.scale.length) + theme.scale.length) % theme.scale.length]);
      let tick = null;

      if (kind === 'drone') {
        const low = filter('lowpass', 260, 2, g); lfo(low.frequency, .05, 120);
        for (const [f, v] of [[hz(root - 12), .07], [hz(root - 12) * 1.004, .06], [hz(root - 5), .035]]) osc('sawtooth', f, gain(v, low));
      } else if (kind === 'choir') {
        const sway = gain(.7, g); lfo(sway.gain, .11, .3);
        for (const semi of [12, 13, 18]) { const o = osc('sine', hz(root + semi), gain(.022, sway)); lfo(o.frequency, between(3.8, 5), 2.2); }
      } else if (kind === 'rain') {
        const lp = filter('lowpass', 5200, 0, gain(.035, g)); loop(false, filter('highpass', 1100, 0, lp));
        tick = every(.15, .7, t => tone(g, { f: between(1400, 2600), dur: .05, vol: between(.004, .018), at: t }), 0);
      } else if (kind === 'wind') {
        const swell = gain(.09, g), band = filter('bandpass', 420, 2.5, swell); lfo(band.frequency, .07, 210); lfo(swell.gain, .045, .05); loop(false, band);
      } else if (kind === 'sea') {
        const swell = gain(.16, g), low = filter('lowpass', 520, 0, swell); lfo(swell.gain, .11, .11); lfo(low.frequency, .11, 260); loop(true, low);
        const hiss = gain(.012, g); lfo(hiss.gain, .11, .01); loop(false, filter('highpass', 2600, 0, hiss));
      } else if (kind === 'rails') {
        loop(true, filter('lowpass', 240, 0, gain(.13, g)));
        tick = every(.78, .78, t => { for (const [at, v] of [[0, .09], [.11, .06], [.36, .07], [.47, .045]]) { burst(g, { f: 1100, q: 5, dur: .05, vol: v, at: t + at }); tone(g, { f: 120, end: 80, dur: .07, vol: v * .8, at: t + at }); } }, 0);
      } else if (kind === 'ticks') {
        let n = 0;
        tick = every(1, 1, t => burst(g, { f: n++ % 2 ? 2100 : 2600, q: 12, dur: .03, vol: .09, at: t }), 0);
      } else if (kind === 'insects') {
        const shimmer = gain(.012, g); lfo(shimmer.gain, 7, .01); loop(false, filter('bandpass', 5400, 9, shimmer));
        tick = every(.9, 2.6, t => { const f = between(3200, 4600); for (let i = 0; i < 5; i++) tone(g, { f, dur: .04, vol: .012, at: t + i * .07 }); }, .2);
      } else if (kind === 'birds') {
        tick = every(4, 11, t => { const f = between(900, 1900); for (let i = 0; i < Math.floor(between(2, 5)); i++) tone(g, { f, end: f * between(.6, 1.5), dur: .22, vol: .04, at: t + i * .3 }); }, 2);
      } else if (kind === 'hum') {
        const flick = gain(.03, g); lfo(flick.gain, .7, .012); for (const f of [120, 240.6, 361]) osc('sine', f, flick);
        tick = every(5, 12, t => burst(g, { f: 3800, q: 2, dur: .09, vol: .045, at: t }), 3);
      } else if (kind === 'hull') {
        tick = every(5, 13, t => { const f = between(65, 110); tone(g, { f, end: f * between(1.2, 1.6), type: 'sawtooth', low: 600, dur: between(.8, 1.6), vol: .05, attack: .3, at: t }); }, 3);
      } else if (kind === 'moan') {
        tick = every(9, 18, t => { const f = between(150, 220); tone(g, { f, end: f * .66, dur: between(3, 4.5), vol: .06, attack: 1.2, vibrato: 4, at: t }); }, 4);
      } else if (kind === 'engine') {
        const thrum = gain(.09, g); lfo(thrum.gain, 5.4, .05); osc('square', 41, filter('lowpass', 150, 0, thrum)); loop(true, filter('lowpass', 210, 0, gain(.12, g)));
        tick = every(2.4, 5, t => burst(g, { f: 2400, q: 6, dur: .35, vol: .03, at: t }));
      } else if (kind === 'water') {
        tick = every(.5, 1.8, t => { const f = between(500, 1100); tone(g, { f, end: f * 1.9, dur: .11, vol: .07, at: t }); }, .2);
      } else if (kind === 'fire') {
        loop(true, filter('lowpass', 380, 0, gain(.08, g)));
        tick = every(.04, .3, t => burst(g, { f: between(1500, 5000), type: 'highpass', dur: .012, vol: between(.01, .07), at: t }), 0);
      } else if (kind === 'piano') {
        // The same six notes, again and again.
        tick = every(6.5, 7.5, t => [0, 2, 4, 6, 5, 2].forEach((d, i) => { const f = note(d, 1), at = t + i * .55; tone(g, { f, type: 'triangle', dur: 1.6, vol: .07, at }); tone(g, { f: f * 2.003, dur: .7, vol: .02, at }); }), .4);
      } else if (kind === 'wireless') {
        tick = every(1.6, 4, t => { burst(g, { f: between(900, 2600), q: 3, dur: between(.3, .9), vol: .035, attack: .08, at: t }); let at = t + .3; for (let i = 0; i < 4; i++) { const d = Math.random() < .5 ? .06 : .18; tone(g, { f: 720, dur: d, vol: .025, at }); at += d + .07; } }, .3);
      } else if (kind === 'pulse') {
        tick = every(1.25, 1.25, t => { tone(g, { f: 70, end: 38, dur: .2, vol: .32, at: t }); tone(g, { f: 60, end: 34, dur: .24, vol: .22, at: t + .24 }); }, .2);
      } else if (kind === 'drums') {
        let step = 0;
        tick = every(.3, .3, t => { const s = step++ % 8; if (s === 0 || s === 3 || s === 6) tone(g, { f: s ? 92 : 110, end: 45, dur: .26, vol: s ? .2 : .3, at: t }); else if (s === 2 || s === 5 || s === 7) burst(g, { f: 1700, q: 5, dur: .045, vol: .07, at: t }); }, 0);
      } else if (kind === 'melody') {
        // A short tune of its own, played now and then with small changes.
        const tune = [0, 4, 3, 2, 4, 1, 0];
        tick = every(7, 12, t => {
          const from = Math.floor(between(0, 3)), len = Math.floor(between(3, 6));
          let at = t;
          tune.slice(from, from + len).forEach(d => {
            const v = theme.voice;
            if (v === 'box') { const f = note(d, 2); tone(g, { f, dur: 1.8, vol: .05, at }); tone(g, { f: f * 3.99, dur: .35, vol: .012, at }); at += between(.45, .6); }
            else if (v === 'horn') { tone(g, { f: note(d, 0), type: 'sawtooth', low: 620, dur: 2.2, vol: .05, attack: .35, vibrato: 5, at }); at += between(1, 1.4); }
            else { const f = note(d, 1); tone(g, { f, dur: 3, vol: .035, attack: .12, at }); tone(g, { f: f * 1.006, dur: 3, vol: .03, attack: .12, at }); at += between(.9, 1.3); }
          });
        }, 2.5);
      } else if (kind === 'bell') {
        tick = every(13, 21, t => bell(g, theme.bell, hz(root), t, .8), 6);
      }
      return { g, tick, stop: at => running.forEach(n => { try { n.stop(at); } catch {} }) };
    }

    function bell(to, kind, f, t, v = 1) {
      if (kind === 'whistle') { for (const [s, a] of [[24, .06], [28, .045], [31, .04]]) tone(to, { f: f * 2 ** (s / 12), dur: 2.4, vol: a * v, attack: .3, vibrato: 5, at: t }); return; }
      if (kind === 'drum') { for (const at of [0, .45, .9]) tone(to, { f: 85, end: 40, dur: .5, vol: .22 * v, at: t + at }); return; }
      if (kind === 'ship') for (const at of [t, t + .55]) for (const [m, a] of [[4, .09], [11.04, .045], [21.6, .02]]) tone(to, { f: f * m, dur: 2.2, vol: a * v, at });
      else for (const [m, a] of [[2, .12], [4, .07], [4.8, .05], [6, .035], [8.1, .02]]) tone(to, { f: f * m, dur: 4.5 / Math.sqrt(m / 2), vol: a * v, at: t });
    }

    // ---------- what is playing ----------
    const live = new Map();
    let theme = THEMES.title;
    function scene(spec) {
      const t = ctx.currentTime;
      const over = typeof spec.theme === 'object' ? spec.theme : null;
      const name = over ? over.base || 'gaslamp' : spec.theme;
      theme = { ...(THEMES[name] || THEMES.gaslamp), ...over };
      const mood = MOODS[spec.mood] || MOODS.explore, want = new Map();
      const add = (kind, level) => { if (level) want.set(`${kind}|${['rain', 'wind', 'sea', 'hull', 'moan', 'engine', 'water', 'fire', 'wireless', 'pulse', 'drums', 'rails', 'ticks', 'insects', 'birds', 'hum'].includes(kind) ? '' : theme.root + theme.voice}`, [kind, level]); };
      add('drone', mood.drone);
      theme.weather.forEach(w => add(w, mood.weather));
      add('melody', mood.melody);
      add('choir', mood.choir || (spec.menace && spec.mood === 'explore' ? .25 : 0));
      add('pulse', mood.pulse || (spec.menace && spec.mood === 'explore' ? .3 : 0));
      add('drums', mood.drums);
      add('bell', mood.bell);
      if (spec.room && spec.mood !== 'private') add(spec.room, 1);
      for (const [key, l] of live) if (!want.has(key)) { l.g.gain.cancelScheduledValues(t); l.g.gain.setTargetAtTime(0, t, .6); l.stop(t + 3); live.delete(key); }
      for (const [key, [kind, level]] of want) {
        let l = live.get(key);
        if (!l) live.set(key, (l = layer(kind, theme)));
        l.g.gain.cancelScheduledValues(t); l.g.gain.setTargetAtTime(level, t, .8);
      }
    }
    const tick = until => { const t = ctx.currentTime; for (const l of live.values()) if (l.tick) l.tick(t, until); };
    function volume({ music: m, fx: f }) {
      music.vol.gain.setTargetAtTime(m, ctx.currentTime, .08);
      effects.vol.gain.setTargetAtTime(f, ctx.currentTime, .08);
    }

    // ---------- effects ----------
    const e = effects.input;
    const knock = (t, f, v) => { burst(e, { f, q: 7, dur: .05, vol: v * 1.6, at: t }); tone(e, { f: f * .28, end: f * .2, dur: .08, vol: v, at: t }); };
    const thud = (t, v = .5) => { tone(e, { f: 120, end: 38, dur: .35, vol: v, at: t }); burst(e, { f: 300, type: 'lowpass', dur: .18, vol: v * .6, at: t }); };
    const root = () => theme.root;
    const FX = {
      tap: t => knock(t, 900, .09),
      page: t => { burst(e, { f: 2600, end: 4800, q: .8, dur: .28, vol: .1, attack: .05, at: t }); },
      door: t => { tone(e, { f: 95, end: 210, type: 'sawtooth', low: 700, dur: .8, vol: .1, attack: .25, at: t }); thud(t + .75, .35); },
      place: t => { thud(t, .4); knock(t + .03, 620, .18); tone(e, { f: 95, end: 190, type: 'sawtooth', low: 600, dur: .6, vol: .06, attack: .2, at: t + .12 }); },
      dice: t => { let at = t; for (let i = 0; i < 9; i++) { knock(at, between(700, 1800), .16 - i * .012); at += .035 + i * .008; } },
      success: t => { for (const [i, s] of [[0, 12], [1, 19]]) tone(e, { f: hz(root() + s), type: 'triangle', dur: 1.1, vol: .12, at: t + i * .11 }); },
      blank: t => thud(t, .22),
      hit: t => { thud(t, .7); burst(e, { f: 1400, q: 1.2, dur: .12, vol: .25, at: t }); },
      horror: t => { for (const s of [12, 13, 18, 25]) tone(e, { f: hz(root() + s), type: 'sawtooth', low: 1100, dur: 1.9, vol: .045, attack: 1.1, vibrato: 7, at: t }); thud(t + 1.15, .35); },
      spawn: t => { for (const d of [0, 1.3]) tone(e, { f: 74 + d, end: 40, type: 'sawtooth', low: 420, dur: 1.6, vol: .22, attack: .15, vibrato: 9, at: t }); for (const s of [6, 7]) tone(e, { f: hz(root() + 12 + s), dur: 2.2, vol: .05, attack: .5, at: t }); },
      fall: t => { tone(e, { f: 130, end: 30, type: 'sawtooth', low: 500, dur: 1.5, vol: .2, vibrato: 6, at: t }); thud(t + .9, .45); },
      clue: t => { FX.page(t); tone(e, { f: hz(root() + 31), dur: 1.4, vol: .07, at: t + .16 }); },
      item: t => { for (const [i, s] of [[0, 24], [1, 28], [2, 31]]) tone(e, { f: hz(root() + s), dur: 1.2, vol: .07, at: t + i * .09 }); },
      mythos: t => { bell(e, 'church', hz(root() - 12), t, 1.4); tone(e, { f: hz(root() - 24), dur: 3, vol: .2, attack: .4, at: t }); },
      toll: t => bell(e, theme.bell, hz(root()), t, 1.3),
      event: t => { tone(e, { f: hz(root() - 12), type: 'sawtooth', low: 380, dur: 1.8, vol: .13, attack: .8, at: t }); burst(e, { f: 200, end: 1400, q: 1.5, dur: 1.4, vol: .06, attack: 1, at: t }); },
      ratchet: t => { for (let i = 0; i < 6; i++) knock(t + i * .09, 1200, .1); thud(t + .6, .25); },
      clank: t => { for (const m of [1, 2.76, 5.4]) tone(e, { f: 190 * m, type: 'square', low: 2400, dur: .9 / m + .2, vol: .09, at: t }); thud(t + .02, .4); },
      win: t => { [0, 7, 12, 16, 19, 24].forEach((s, i) => tone(e, { f: hz(root() + s), type: 'triangle', dur: 4 - i * .3, vol: .1, at: t + i * .22 })); },
      lose: t => { [12, 8, 7, 3, 0, -11].forEach((s, i) => tone(e, { f: hz(root() + s), type: 'sawtooth', low: 800, dur: 2.4, vol: .09, attack: .1, at: t + i * .4 })); }
    };
    return { scene, tick, volume, fx: name => FX[name] && FX[name](ctx.currentTime + .01), names: Object.keys(FX), layers: () => [...live.keys()].map(k => k.split('|')[0]) };
  };

  // ---------- the live player ----------
  let ctx, player, timer, wanted = { theme: 'title', mood: 'title' }, levels = { on: true, music: .6, fx: .8 }, last = '';
  // Sliders run 0 to 1; squaring makes the low end easier to set.
  let ducked = false;
  const apply = () => player && player.volume({ music: levels.on ? levels.music ** 2 * 1.6 * (ducked ? .22 : 1) : 0, fx: levels.on ? levels.fx ** 2 * 1.4 : 0 });
  const pump = () => { if (ctx && ctx.state === 'running' && levels.on) player.tick(ctx.currentTime + 1.2); };
  // Browsers only allow sound after the player has touched the screen.
  S.unlock = function () {
    try {
      if (!ctx) {
        const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
        if (!AC) return;
        ctx = new AC(); player = S.engine(ctx); apply(); player.scene(wanted); last = JSON.stringify(wanted);
        timer = setInterval(pump, 250); pump();
      }
      if (ctx.state !== 'running' && !document.hidden) ctx.resume();
    } catch {}
  };
  S.scene = function (spec) {
    wanted = spec;
    const key = JSON.stringify(spec);
    if (!player || key === last) return;
    last = key;
    try { player.scene(spec); pump(); } catch {}
  };
  // Hold the music down while the narrator speaks.
  S.duck = function (on) { if (ducked === !!on) return; ducked = !!on; try { apply(); } catch {} };
  S.volume = function (v) { Object.assign(levels, v); try { apply(); pump(); } catch {} };
  S.fx = function (name) { if (player && levels.on && ctx.state === 'running') try { player.fx(name); } catch {} };
  S.state = () => ({ context: ctx ? ctx.state : 'none', scene: wanted, layers: player ? player.layers() : [] });
  if (globalThis.document) document.addEventListener('visibilitychange', () => { if (ctx) document.hidden ? ctx.suspend() : ctx.resume(); });
})();
