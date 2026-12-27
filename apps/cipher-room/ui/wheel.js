// The Caesar wheel: the outer ring is what was sent, the inner ring is what it
// means. Turn the inner ring with a finger, the buttons or the arrow keys.
import { h, s, button } from './dom.js';
import { ALPHA, chr, num, mod } from '../core/letters.js';

const STEP = 360 / 26;

/** `dir` -1 reads a message (sent to plain), +1 makes one (plain to sent). */
export function wheel(shift, onChange, { letter = 'A', dir = -1 } = {}) {
  let turn = 0; // how far the inner ring is turned, in whole steps, never wrapped
  turn = mod(-dir * shift);
  const value = () => mod(-dir * turn);
  const ring = (radius) => [...ALPHA].map((l, i) => {
    const a = (i * STEP - 90) * (Math.PI / 180);
    return s('text', { x: (150 + radius * Math.cos(a)).toFixed(1), y: (150 + radius * Math.sin(a) + 4.5).toFixed(1), 'text-anchor': 'middle' }, l);
  });
  const inner = s('g', { class: 'wheel-inner' }, s('circle', { class: 'disc inner', cx: 150, cy: 150, r: 114 }), ...ring(98));
  const hub = s('text', { class: 'hub', x: 150, y: 147, 'text-anchor': 'middle' });
  const sub = s('text', { class: 'hub-sub', x: 150, y: 170, 'text-anchor': 'middle' });
  const tip = s('text', { class: 'wheel-tip', x: 150, y: 196, 'text-anchor': 'middle' }, '↻ turn me');
  const face = s('svg', { viewBox: '0 0 300 300', class: 'wheel turnable', role: 'slider', tabindex: 0, 'aria-label': 'Shift', 'aria-valuemin': 0, 'aria-valuemax': 25 },
    s('circle', { class: 'disc outer', cx: 150, cy: 150, r: 148 }),
    ...ring(131),
    inner, hub, sub, tip,
    s('path', { class: 'pointer', d: 'M150 0 L144 -9 L156 -9 Z' }));

  function show() {
    const now = value();
    inner.style.setProperty('--turn', `${turn * STEP}deg`);
    hub.textContent = `${letter} → ${chr(num(letter) + dir * now)}`;
    sub.textContent = `shift ${now}`;
    face.setAttribute('aria-valuenow', now);
    face.setAttribute('aria-valuetext', `shift ${now}`);
  }
  function move(to) {
    if (to === turn) return;
    turn = to;
    tip.remove();
    show();
    onChange(value());
  }

  // Follow the finger round the middle of the wheel.
  let held = null;
  const angle = (e) => {
    const box = face.getBoundingClientRect();
    return (Math.atan2(e.clientY - (box.top + box.height / 2), e.clientX - (box.left + box.width / 2)) * 180) / Math.PI;
  };
  face.addEventListener('pointerdown', (e) => {
    held = { last: angle(e), total: turn * STEP };
    face.setPointerCapture(e.pointerId);
    face.classList.add('held');
    tip.remove();
  });
  face.addEventListener('pointermove', (e) => {
    if (!held) return;
    const now = angle(e);
    held.total += ((now - held.last + 540) % 360) - 180;
    held.last = now;
    move(Math.round(held.total / STEP));
  });
  const drop = () => {
    held = null;
    face.classList.remove('held');
  };
  face.addEventListener('pointerup', drop);
  face.addEventListener('pointercancel', drop);
  // One notch of the value up or down, whichever way that turns the ring.
  const nudge = (d) => move(turn - dir * d);
  face.addEventListener('keydown', (e) => {
    const d = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
    if (!d) return;
    e.preventDefault();
    nudge(d);
  });
  show();
  return h('div', { class: 'wheel-box' }, button('−', () => nudge(-1), { 'aria-label': 'Shift down' }), face, button('+', () => nudge(1), { 'aria-label': 'Shift up' }));
}
