// The slingshot lab: drag your aim past Jupiter and watch what the pass does to
// your speed round the Sun. Guess first, then three challenges.
import { h } from './lib/ui.js';
import { pass, meets, JUPITER, PLANET_SPEED } from './lab.js';

const AIM_MAX = 8e6; // km either side of the planet the finger can reach
const speed = (v) => `${v.toFixed(1)} km/s`;

export function createLab({ record, save, go, keepStorage }) {
  let mission = null, next = null, aim = 2.5e6, touched = false, guess = null, t = 0, frame = 0;
  let trial = null, fired = false; // the challenge being tried, and whether its shot is in
  let missed = 0; // shots missed at this challenge: the answer comes after the second
  const vInf = () => (trial === null ? mission.vInf : mission.challenges[trial].vInf);
  const hidden = () => trial !== null && !fired;
  const canvas = h('canvas', { class: 'labmap', 'aria-label': 'Jupiter and your path. Drag up or down to move your aim.' });
  const readout = h('p', { class: 'readout', role: 'status' });
  const stage = h('div', { class: 'stage' }, canvas);
  const ask = h('div', { class: 'card' });
  const goals = h('div', { class: 'card' });
  const why = h('div', { class: 'card', hidden: true });
  const node = h('section', { id: 'lab', hidden: true }, h('div', { class: 'pinned' }, stage, readout), h('div', { class: 'panel' }, ask, goals, why));

  const done = () => record(mission.id)?.done ?? [];
  const unlocked = () => guess !== null || done().length > 0;

  const slide = (e) => {
    if (!unlocked()) return;
    const box = canvas.getBoundingClientRect();
    const y = e.clientY - box.top;
    aim = Math.max(-1, Math.min(1, (box.height / 2 - y) / (box.height / 2 - 14))) * AIM_MAX;
    touched = true;
    fired = false;
    refresh();
  };
  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId);
    slide(e);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (canvas.hasPointerCapture(e.pointerId)) slide(e);
  });

  /** A challenge counts only for a shot you call: the speed shows after you fire. */
  async function fire() {
    fired = true;
    if (!meets(mission.challenges[trial], pass(aim, vInf()))) missed++;
    if (meets(mission.challenges[trial], pass(aim, vInf()))) {
      const now = new Set(done()).add(trial);
      await save(mission.id, { done: [...now].sort(), won: now.has(0), met: mission.challenges.slice(1).map((_, i) => now.has(i + 1)) });
      keepStorage();
    }
    refresh();
  }

  /** Why that shot did what it did. */
  function shot(p) {
    const c = mission.challenges[trial];
    const hit = meets(c, p);
    const turned = `${(p.turn * 180 / Math.PI).toFixed(0)}° ${aim > 0 ? 'against' : 'toward'} Jupiter’s motion`;
    const why = p.crash ? 'Too close: you hit Jupiter.'
      : hit ? `You turned ${turned}.`
      : `You turned ${turned}: ${speed(p.speedOut)} out, a change of ${p.speedOut >= p.speedIn ? '+' : '−'}${speed(Math.abs(p.speedOut - p.speedIn))}. ${
        missed < 2 ? (c.gain ? 'Would more or less turning help? Look at the gold arrow.' : `Which way should your exit point to be ${c.min != null ? 'fastest' : 'slowest'}? Look at Jupiter’s arrow.`)
        : c.min != null ? 'Fastest is leaving the way Jupiter moves: a quarter turn, passing behind.'
        : c.max != null ? 'Slowest is leaving against Jupiter’s motion: a quarter turn, passing in front.'
        : p.speedOut - p.speedIn > c.gain[1] ? 'Too much gain: turn less or much more.' : 'Not enough gain: your exit needs to lean more toward Jupiter’s motion.'}`;
    return h('p', { class: hit && !p.crash ? 'good' : 'bad' }, `${hit && !p.crash ? '✓ Hit. ' : '✗ Missed. '}${why}`);
  }

  function refresh() {
    const p = pass(aim, vInf());
    const gain = p.speedOut - p.speedIn;
    readout.replaceChildren(!unlocked() ? 'Guess first, then drag on the picture.'
      : hidden() ? h('span', { class: 'fire' }, h('span', {}, `${mission.challenges[trial].label}. In at ${speed(p.speedIn)}.`), h('button', { type: 'button', class: 'primary', onclick: fire }, 'Fire'))
      : p.crash ? h('strong', { class: 'bad' }, 'Too close: you hit Jupiter.')
      : h('span', {}, `Round the Sun: ${speed(p.speedIn)} in, `, h('strong', {}, `${speed(p.speedOut)} out`), h('strong', { class: gain >= 0 ? 'good' : 'bad' }, ` (${gain >= 0 ? '+' : '−'}${speed(Math.abs(gain))})`)));

    if (guess === null && !done().length) {
      ask.replaceChildren(h('h2', {}, 'Guess first'), h('p', {}, 'To come out faster round the Sun, which side of Jupiter should you pass?'),
        h('div', { class: 'snaps' }, ...['In front of it', 'Behind it'].map((o, i) => h('button', { type: 'button', class: 'small', onclick: () => {
          guess = i;
          refresh();
        } }, o))));
    } else {
      const said = guess === null ? '' : !touched ? `You said ${guess ? 'behind' : 'in front'}. ` : guess ? '✓ Your guess was right: behind. ' : '✗ Your guess was wrong: it is behind. ';
      ask.replaceChildren(...[h('h2', {}, trial === null ? 'Try it' : 'Your shot'),
        hidden() ? h('p', {}, 'Drag to set your aim, then press Fire. Your speed shows after.')
          : trial !== null ? shot(p)
          : h('p', {}, touched
            ? `${said}${p.crash ? 'Move further out.' : aim > 0 ? 'Passing in front: the path bends back, against Jupiter’s motion.' : 'Passing behind: the path bends forward, along Jupiter’s motion.'}`
            : `${said}Now drag up and down on the picture and watch the gold arrow.`),
        hidden() || p.crash ? '' : h('p', { class: 'muted' }, `Seen from Jupiter: ${speed(vInf())} in, ${speed(vInf())} out, turned ${(p.turn * 180 / Math.PI).toFixed(0)}°.`)].filter(Boolean));
    }
    const have = done();
    goals.replaceChildren(h('h2', {}, 'Call your shot'),
      h('div', { class: 'choices' }, ...mission.challenges.map((c, i) => h('button', { type: 'button', class: `small${trial === i ? ' picked' : ''}`, disabled: !unlocked(), onclick: () => {
        trial = i;
        fired = false;
        missed = 0;
        touched = true;
        aim = 6e6 * (i === 1 ? -1 : 1); // start on the wrong side: the choice is yours
        refresh();
        scrollTo(0, 0);
      } }, `${have.includes(i) ? '★' : '☆'} ${c.label}`))),
      next && have.length ? h('button', { type: 'button', class: have.length === mission.challenges.length ? 'primary' : 'quiet small', onclick: () => go(next.id) }, `Next: ${next.title}`) : '');
    why.hidden = have.length < 2;
    why.replaceChildren(h('h2', {}, 'Why it works'), h('p', {}, mission.learned));
    draw(p);
  }

  function draw(p) {
    const ratio = window.devicePixelRatio || 1;
    const W = canvas.clientWidth, H = canvas.clientHeight;
    if (!W || !H) return;
    if (canvas.width !== Math.round(W * ratio) || canvas.height !== Math.round(H * ratio)) {
      canvas.width = Math.round(W * ratio);
      canvas.height = Math.round(H * ratio);
    }
    const g = canvas.getContext('2d');
    g.setTransform(ratio, 0, 0, ratio, 0, 0);
    g.fillStyle = '#070a14';
    g.fillRect(0, 0, W, H);
    const cx = W * 0.56, cy = H / 2, R = 15;
    const scale = (H / 2 - 14) / AIM_MAX;
    // distances are drawn from the planet's drawn edge, so it never hides the path
    const place = (x, y) => {
      const r = Math.hypot(x, y) || 1;
      const shown = R + Math.max(0, r - JUPITER.radius) * scale;
      return [cx + (x / r) * shown, cy - (y / r) * shown];
    };
    const text = (s, x, y, color = '#c7cede') => {
      g.fillStyle = color;
      g.font = '12px system-ui, sans-serif';
      g.fillText(s, x, y);
    };
    const arrow = (x, y, dx, dy, color, width = 2.5) => {
      const a = Math.atan2(dy, dx);
      g.strokeStyle = g.fillStyle = color;
      g.lineWidth = width;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + dx, y + dy);
      g.stroke();
      g.beginPath();
      g.moveTo(x + dx + 6 * Math.cos(a), y + dy + 6 * Math.sin(a));
      g.lineTo(x + dx - 5 * Math.cos(a - 0.55), y + dy - 5 * Math.sin(a - 0.55));
      g.lineTo(x + dx - 5 * Math.cos(a + 0.55), y + dy - 5 * Math.sin(a + 0.55));
      g.fill();
    };
    // Jupiter, its bands, and the way it is going
    g.fillStyle = JUPITER.color;
    g.beginPath();
    g.arc(cx, cy, R, 0, 7);
    g.fill();
    g.fillStyle = 'rgba(120,60,30,0.45)';
    for (const dy of [-6, 2, 8]) g.fillRect(cx - Math.sqrt(R * R - dy * dy), cy + dy, 2 * Math.sqrt(R * R - dy * dy), 2.5);
    arrow(cx, cy - R - 4, 0, -38, '#d9a077');
    text('Jupiter moves', cx + 9, cy - R - 30, '#d9a077');
    text('pass in front', W - 86, 18, '#8f9bb3');
    text('pass behind', W - 80, H - 10, '#8f9bb3');

    if (!unlocked()) return;
    // the path past the planet, a true hyperbola: in from the left, bent, out
    const v = vInf(), mu = JUPITER.mu;
    const rp = Math.max(p.periapsis, 1);
    const e = 1 + (rp * v * v) / mu, semi = rp * (1 + e);
    const half = Math.acos(-1 / e);
    const side = aim > 0 ? 1 : -1;
    // the closest point sits square to the middle of the bend
    const apse = side * (Math.PI / 2 - p.turn / 2);
    const points = [];
    for (let i = -100; i <= 100; i++) {
      const f = (i / 100) * half * 0.995;
      const r = semi / (1 + e * Math.cos(f));
      const a = apse - side * f;
      points.push(place(r * Math.cos(a), r * Math.sin(a)));
      if (r > 3 * AIM_MAX && i > 0) break;
    }
    g.strokeStyle = p.crash ? '#ff7d74' : '#ffb547';
    g.lineWidth = 2.4;
    g.beginPath();
    const shown = hidden() ? points.slice(0, Math.ceil(points.length * 0.36)) : points;
    shown.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.stroke();
    const at = shown[Math.floor(t * (shown.length - 1))];
    g.fillStyle = '#fff';
    g.beginPath();
    g.arc(at[0], at[1], 4, 0, 7);
    g.fill();
    if (p.crash || hidden()) return;

    // speeds round the Sun, as arrows from one spot: before, after, Jupiter's
    const ox = 34, oy = H - 34, k = Math.min(4.2, (H * 0.42) / 24);
    g.fillStyle = 'rgba(20,27,48,0.88)';
    g.fillRect(8, oy - 23 * k, 96, 23 * k + 20);
    arrow(ox, oy, 0, -PLANET_SPEED * k, 'rgba(217,160,119,0.75)', 5);
    arrow(ox, oy, p.in.x * k, -p.in.y * k, '#8f9bb3');
    arrow(ox, oy, p.out.x * k, -p.out.y * k, '#ffc65c', 3);
    text('in', ox + p.in.x * k + 6, oy - p.in.y * k + 4, '#8f9bb3');
    text('out', ox + p.out.x * k + 6, oy - p.out.y * k - 4, '#ffc65c');
  }

  function animate() {
    cancelAnimationFrame(frame);
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let last = performance.now();
    const step = (ms) => {
      if (node.hidden) return;
      t = still ? 0.5 : (t + (ms - last) / 3500) % 1;
      last = ms;
      draw(pass(aim, vInf()));
      if (!still) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
  }

  return {
    node,
    open(m, after) {
      mission = m;
      next = after;
      aim = 2.5e6;
      touched = false;
      guess = null;
      trial = null;
      fired = false;
      node.hidden = false;
      refresh();
      animate();
    },
    close() {
      node.hidden = true;
      cancelAnimationFrame(frame);
    },
  };
}
