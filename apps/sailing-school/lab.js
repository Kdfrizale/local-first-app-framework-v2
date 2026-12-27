// The sail bench: one sail, held still, so you can see where the push comes from.
// Uses the same lift and drag as the boat.

import { h } from './lib/ui.js';
import { RAD, BOAT, sailCoefficients, sheetFor, sheetLimit } from './physics.js';
import { ANGLES, bestSpeed } from './polar.js';
import { fit, arrow, PALETTE } from './render.js';

export function mountBench(root, palette = () => PALETTE.light) {
  const canvas = h('canvas', { class: 'bench', 'aria-label': 'A boat and sail with arrows showing the forces on it' });
  const polar = h('canvas', { class: 'polar', 'aria-label': 'Best boat speed at every angle to the wind' });
  const range = (id, label, min, max, value) => {
    const input = h('input', { id, type: 'range', min, max, value });
    const out = h('output', { for: id });
    return { input, out, row: h('label', { for: id, class: 'range' }, h('span', {}, label), input, out) };
  };
  const angle = range('bench-angle', 'Wind you feel', 0, 180, 60);
  const sheet = range('bench-sheet', 'Sail let out', 6, 85, 35);
  const wind = range('bench-wind', 'Wind for the chart', 6, 18, 12);
  const words = h('p', { class: 'bench-words', role: 'status' });
  const best = h('button', { type: 'button' }, 'Find the best trim');
  root.replaceChildren(
    canvas,
    h('p', { class: 'legend' }, h('b', { class: 'k-total' }, 'Sail force'), h('b', { class: 'k-drive' }, 'Drives you on'), h('b', { class: 'k-side' }, 'Pushes you sideways (the centreboard resists it)')),
    angle.row, sheet.row, words, best,
    h('h3', {}, 'How fast this boat can go'),
    h('p', { class: 'muted' }, 'Distance from the centre is speed. The wind on the water comes from the top, and the gap there is the no-go zone. The dot is where you sail when the wind you feel is at the angle above.'),
    polar, wind.row,
  );

  const push = (wa, out) => {
    const attack = wa - out;
    const { cl, cd } = sailCoefficients(attack);
    const lift = cl * Math.sign(attack);
    const drag = cd + (cl * cl) / 11;
    const s = Math.sin(wa * RAD);
    const c = Math.cos(wa * RAD);
    return { attack, drive: lift * s - drag * c, side: lift * c + drag * s };
  };

  function draw() {
    const wa = Number(angle.input.value);
    // a sail can never be further out than the wind it streams in
    const out = Math.min(Number(sheet.input.value), wa);
    angle.out.textContent = `${wa}°`;
    sheet.out.textContent = `${out}°`;
    wind.out.textContent = `${wind.input.value} kn`;
    const colors = palette();
    const { drive, side, attack } = push(wa, out);

    let { g, w, h: height } = fit(canvas);
    if (w) {
      g.clearRect(0, 0, w, height);
      g.fillStyle = colors.sea;
      g.fillRect(0, 0, w, height);
      const cx = w * 0.45;
      const cy = height * 0.55;
      // hull, bow up
      g.beginPath();
      g.moveTo(cx, cy - 78);
      g.quadraticCurveTo(cx + 34, cy - 20, cx + 22, cy + 66);
      g.lineTo(cx - 22, cy + 66);
      g.quadraticCurveTo(cx - 34, cy - 20, cx, cy - 78);
      g.fillStyle = '#f7f4ec';
      g.fill();
      // wind arrows from starboard
      const wx = Math.sin(wa * RAD);
      const wy = -Math.cos(wa * RAD);
      for (const shift of [-44, 0, 44]) {
        const px = cx + wx * 118 - wy * shift;
        const py = cy + wy * 118 + wx * shift;
        arrow(g, px + wx * 30, py + wy * 30, px, py, colors.ink, 2);
      }
      // sail from the mast, streaming out to port (left)
      const mx = cx;
      const my = cy - 14;
      const ex = mx - Math.sin(out * RAD) * 66;
      const ey = my + Math.cos(out * RAD) * 66;
      g.strokeStyle = '#fff';
      g.lineWidth = 6;
      g.lineCap = 'round';
      const belly = Math.abs(attack) < 7 ? 0 : 14 * Math.sign(attack);
      g.beginPath();
      g.moveTo(mx, my);
      g.quadraticCurveTo((mx + ex) / 2 - Math.cos(out * RAD) * belly * 2, (my + ey) / 2 - Math.sin(out * RAD) * belly * 2, ex, ey);
      g.strokeStyle = 'rgba(20,40,52,0.6)';
      g.lineWidth = 8;
      g.stroke();
      g.strokeStyle = '#fff';
      g.lineWidth = 5;
      g.stroke();
      const ox = (mx + ex) / 2;
      const oy = (my + ey) / 2;
      const k = 68;
      arrow(g, ox, oy, ox, oy - drive * k, '#2fbf6b', 5);
      arrow(g, ox, oy, ox - side * k, oy, '#e5484d', 5);
      arrow(g, ox, oy, ox - side * k, oy - drive * k, '#f5b301', 5);
    }

    const state = Math.abs(attack) < 7 ? 'The sail is flapping and makes almost no push.' : Math.abs(attack) > 30 && wa < 130 ? 'The sail is stalled: the air has broken away from it, so there is more drag and less lift.' : wa >= 130 ? 'Downwind the sail simply catches the wind. Drag is doing the work.' : 'Air flows round both sides and the sail lifts like a wing.';
    let canDrive = false;
    for (let o = 6; o <= Math.min(85, wa); o++) canDrive ||= push(wa, o).drive > 0.05;
    const net = !canDrive ? 'No trim drives you forward this close to the wind.' : drive > 0.05 ? `It drives you forward, even though the wind is ${wa < 90 ? 'ahead of you' : wa > 90 ? 'behind you' : 'from the side'}.` : drive < -0.05 ? 'It pushes you backwards.' : 'It does not drive you anywhere.';
    words.textContent = `${state} ${net}`;

    ({ g, w, h: height } = fit(polar));
    if (!w) return;
    g.clearRect(0, 0, w, height);
    const tws = Number(wind.input.value);
    const cx = w / 2;
    const cy = height / 2;
    const max = Math.ceil(Math.max(...ANGLES.map((a) => bestSpeed(tws, a))));
    const r = Math.min(w / 2, height / 2) - 14;
    g.strokeStyle = colors.soft;
    g.fillStyle = colors.ink;
    g.font = '11px system-ui, sans-serif';
    g.textAlign = 'center';
    for (let v = 2; v <= max; v += 2) {
      g.lineWidth = 0.5;
      g.beginPath();
      g.arc(cx, cy, (v / max) * r, 0, Math.PI * 2);
      g.stroke();
      g.fillText(`${v} kn`, cx, cy + (v / max) * r - 3);
    }
    g.lineWidth = 2.5;
    g.strokeStyle = '#ff6a2b';
    for (const flip of [-1, 1]) {
      g.beginPath();
      for (let a = 35; a <= 180; a += 3) {
        const d = (bestSpeed(tws, a) / max) * r;
        const x = cx + flip * Math.sin(a * RAD) * d;
        const y = cy - Math.cos(a * RAD) * d;
        if (a === 35) g.moveTo(x, y); else g.lineTo(x, y);
      }
      g.stroke();
    }
    // moving, you feel the wind further forward than it blows on the water
    let twa = 180;
    let gap = Infinity;
    for (let a = 36; a <= 180; a++) {
      const felt = Math.atan2(tws * Math.sin(a * RAD), tws * Math.cos(a * RAD) + bestSpeed(tws, a)) / RAD;
      if (Math.abs(felt - wa) < gap) [gap, twa] = [Math.abs(felt - wa), a];
    }
    const d = (bestSpeed(tws, twa) / max) * r;
    g.beginPath();
    g.arc(cx + Math.sin(twa * RAD) * d, cy - Math.cos(twa * RAD) * d, 6, 0, Math.PI * 2);
    g.fillStyle = '#f5b301';
    g.fill();
  }

  for (const r of [angle, sheet, wind]) r.input.addEventListener('input', draw);
  best.addEventListener('click', () => {
    const wa = Number(angle.input.value);
    let top = { out: 6, drive: -Infinity };
    for (let out = Math.round(sheetLimit(BOAT.main, 0) / RAD); out <= Math.min(85, wa); out++) {
      const p = push(wa, out);
      if (p.drive > top.drive) top = { out, drive: p.drive };
    }
    sheet.input.value = String(Math.round(6 + sheetFor(BOAT.main, top.out * RAD) * 79));
    draw();
  });
  return { draw };
}
