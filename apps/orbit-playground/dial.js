// One control for one number: slide along the ruler; slide further down while
// you do for finer steps. The buttons either side give the finest step.
import { h } from './lib/ui.js';

const NOTCH = 9; // pixels of travel per step

/** A button that does its step once on a tap, and again and again while held. */
export function holdButton(text, label, step) {
  let timer, repeated = false;
  const stop = () => clearTimeout(timer);
  const again = (wait) => (timer = setTimeout(() => {
    if (!node.isConnected) return;
    repeated = true;
    step();
    again(110);
  }, wait));
  const node = h('button', { type: 'button', class: 'nudge', 'aria-label': label, onclick: (e) => {
    // a long hold has already done its work; keyboard clicks have detail 0
    if (!(repeated && e.detail)) step();
    repeated = false;
  } }, text);
  node.addEventListener('pointerdown', () => {
    stop();
    repeated = false;
    again(450);
  });
  for (const type of ['pointerup', 'pointercancel', 'pointerleave']) node.addEventListener(type, stop);
  node.addEventListener('contextmenu', (e) => e.preventDefault());
  return node;
}

export function dial({ name, onSlide, onNudge }) {
  const value = h('strong', {});
  const note = h('span', { class: 'muted inline' }, 'slide; lower is finer');
  const ruler = h('div', { class: 'ruler', role: 'slider', tabindex: '0', 'aria-label': name });
  let from = null, rest = 0, shift = 0;
  const move = (dx, fine) => {
    shift += dx;
    ruler.style.backgroundPositionX = `${shift}px`;
    rest += dx;
    const steps = Math.trunc(rest / NOTCH);
    if (!steps) return;
    rest -= steps * NOTCH;
    onSlide(steps, fine);
  };
  ruler.addEventListener('pointerdown', (e) => {
    ruler.setPointerCapture(e.pointerId);
    from = { x: e.clientX, y: e.clientY };
    rest = 0;
  });
  ruler.addEventListener('pointermove', (e) => {
    if (!from) return;
    const fine = e.clientY - from.y > 44;
    note.textContent = fine ? 'fine steps' : 'slide; lower is finer';
    move(e.clientX - from.x, fine);
    from.x = e.clientX;
  });
  const lift = () => {
    from = null;
    note.textContent = 'slide; lower is finer';
  };
  ruler.addEventListener('pointerup', lift);
  ruler.addEventListener('pointercancel', lift);
  ruler.addEventListener('keydown', (e) => {
    const sign = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -1 : 0;
    if (!sign) return;
    e.preventDefault();
    onSlide(sign, e.shiftKey);
  });

  const button = (sign, label) => holdButton(sign > 0 ? '+' : '−', label, () => onNudge(sign));

  const node = h('div', { class: 'axis' },
    h('p', {}, `${name} `, value, note),
    h('div', { class: 'dial' }, button(-1, `${name}: a little less`), ruler, button(1, `${name}: a little more`)));
  return { node, value, ruler };
}
