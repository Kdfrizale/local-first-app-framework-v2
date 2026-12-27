// Wind, water and canvas, made on the spot. No files.

export function createSound() {
  let ctx = null;
  let on = true;
  let layers = null;

  function start() {
    if (ctx || !on) return;
    const Audio = globalThis.AudioContext ?? globalThis.webkitAudioContext;
    if (!Audio) return;
    try { ctx = new Audio(); } catch { return; }
    const buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < data.length; i++) {
      last = 0.96 * last + 0.04 * (Math.random() * 2 - 1);
      data[i] = last * 3.5;
    }
    const layer = (type, frequency, q) => {
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = type;
      filter.frequency.value = frequency;
      filter.Q.value = q;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      source.connect(filter).connect(gain).connect(ctx.destination);
      source.start(0, Math.random() * 2);
      return { filter, gain };
    };
    layers = { wind: layer('bandpass', 420, 0.6), water: layer('highpass', 1400, 0.4), flog: layer('lowpass', 900, 1.2) };
  }

  const set = (param, value, ease = 0.12) => param.setTargetAtTime(value, ctx.currentTime, ease);

  function note(frequency, at, length, level = 0.12) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.value = frequency;
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(level, at + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, at + length);
    osc.connect(gain).connect(ctx.destination);
    osc.start(at);
    osc.stop(at + length + 0.05);
  }

  return {
    start() { start(); ctx?.resume?.(); },
    get on() { return on; },
    toggle() {
      on = !on;
      if (!on && ctx) {
        for (const l of Object.values(layers)) set(l.gain.gain, 0, 0.02);
      }
      if (on) this.start();
      return on;
    },
    /** wind: apparent m/s, speed: knots, flap: 0..1 */
    update({ wind, speed, flap, time }) {
      if (!ctx || !on) return;
      set(layers.wind.gain.gain, Math.min(0.22, (wind / 14) ** 2 * 0.22));
      set(layers.wind.filter.frequency, 260 + wind * 40);
      set(layers.water.gain.gain, Math.min(0.09, (speed / 10) ** 2 * 0.09));
      // cracking cloth: a fast, uneven beat
      const beat = flap * Math.max(0, Math.sin(time * 47) * Math.sin(time * 29)) * Math.min(1, wind / 7);
      set(layers.flog.gain.gain, beat * 0.3, 0.015);
    },
    quiet() {
      if (ctx) for (const l of Object.values(layers)) set(l.gain.gain, 0, 0.05);
    },
    chime(final = false) {
      if (!ctx || !on) return;
      const t = ctx.currentTime;
      const notes = final ? [523, 659, 784, 1047] : [659, 988];
      notes.forEach((f, i) => note(f, t + i * 0.11, 0.5));
    },
    thud() {
      if (!ctx || !on) return;
      note(90, ctx.currentTime, 0.45, 0.35);
      note(58, ctx.currentTime + 0.03, 0.6, 0.3);
    },
  };
}
