// The hand controls: upright sheet sliders and a helm that springs back.

import { h } from './lib/ui.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/**
 * A slider you drag. Upright: 0 at the bottom. Flat (the helm): -1..1 and it
 * returns to the middle when let go.
 */
export function slider(node, { flat = false, onChange }) {
  const thumb = h('span', { class: 'thumb' });
  const fill = h('span', { class: 'fill' });
  const track = node.querySelector('.track');
  track.append(fill, thumb);
  let value = 0;
  let held = false;
  const min = flat ? -1 : 0;

  function show(next) {
    value = clamp(next, min, 1);
    const at = ((value - min) / (1 - min)) * 100;
    if (flat) {
      thumb.style.left = `${at}%`;
      fill.style.left = `${Math.min(at, 50)}%`;
      fill.style.width = `${Math.abs(at - 50)}%`;
    } else {
      thumb.style.bottom = `${at}%`;
      fill.style.height = `${at}%`;
    }
    track.setAttribute('aria-valuenow', String(Math.round(value * 100)));
  }
  function move(event) {
    const box = track.getBoundingClientRect();
    const part = flat ? (event.clientX - box.left) / box.width : 1 - (event.clientY - box.top) / box.height;
    show(min + clamp(part, 0, 1) * (1 - min));
    onChange(value);
  }
  const release = () => {
    if (!held) return;
    held = false;
    node.classList.remove('held');
    if (flat) {
      show(0);
      onChange(0);
    }
  };
  track.addEventListener('pointerdown', (event) => {
    held = true;
    node.classList.add('held');
    track.setPointerCapture(event.pointerId);
    move(event);
    event.preventDefault();
  });
  track.addEventListener('pointermove', (event) => held && move(event));
  track.addEventListener('pointerup', release);
  track.addEventListener('pointercancel', release);
  track.setAttribute('role', 'slider');
  track.setAttribute('tabindex', '0');
  track.setAttribute('aria-valuemin', String(min * 100));
  track.setAttribute('aria-valuemax', '100');
  show(flat ? 0 : 0.5);

  return {
    /** Move the knob to match the boat, unless a finger is on it. */
    set(next) { if (!held && Math.abs(next - value) > 0.002) show(next); },
    nudge(by) { show(value + by); onChange(value); },
    center() { show(0); onChange(0); },
    get held() { return held; },
  };
}
