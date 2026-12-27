// Drawing: the water and weather from above, the boat's own view with sails,
// telltales and forces, and the wind dial. Canvas only; no state of its own
// beyond the camera and the drifting wind streaks.

import { BOAT, RAD, KNOT, clamp, wrap } from './physics.js';
import { telltale } from './coach.js';
import { target, bearingTo } from './game.js';

export const PALETTE = {
  light: { sea: '#9fd0d9', gust: '8, 60, 80', lull: '255, 255, 255', ink: '#0d2b36', soft: 'rgba(13,43,54,0.55)', panel: 'rgba(255,255,255,0.86)', foam: '255,255,255', sand: '#e6d3a3', land: '#5f8f62' },
  dark: { sea: '#123b4a', gust: '0, 8, 16', lull: '120, 190, 205', ink: '#e8f4f6', soft: 'rgba(232,244,246,0.6)', panel: 'rgba(8,24,32,0.84)', foam: '210,240,245', sand: '#8d7c52', land: '#33573a' },
};
const BUOY = '#ff6a2b';
const HULL = '#f7f4ec';
const HULL_EDGE = '#22343c';
const SAIL = '#ffffff';
const DRIVE = '#2fbf6b';
const SIDE = '#e5484d';
const TOTAL = '#f5b301';
const BOARD = '#5b8cff';

export function fit(canvas) {
  const ratio = Math.min(2, globalThis.devicePixelRatio || 1);
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(h * ratio)) {
    canvas.width = Math.round(w * ratio);
    canvas.height = Math.round(h * ratio);
  }
  const g = canvas.getContext('2d');
  g.setTransform(ratio, 0, 0, ratio, 0, 0);
  return { g, w, h };
}

const circle = (g, x, y, r) => { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); };

export function arrow(g, x0, y0, x1, y1, color, width = 3) {
  const len = Math.hypot(x1 - x0, y1 - y0);
  if (len < 3) return;
  const ux = (x1 - x0) / len;
  const uy = (y1 - y0) / len;
  const head = Math.min(9, len * 0.5);
  g.strokeStyle = g.fillStyle = color;
  g.lineWidth = width;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(x0, y0);
  g.lineTo(x1 - ux * head * 0.7, y1 - uy * head * 0.7);
  g.stroke();
  g.beginPath();
  g.moveTo(x1, y1);
  g.lineTo(x1 - ux * head - uy * head * 0.55, y1 - uy * head + ux * head * 0.55);
  g.lineTo(x1 - ux * head + uy * head * 0.55, y1 - uy * head - ux * head * 0.55);
  g.fill();
}

/**
 * Draw the boat with its bow along +x of the current transform and port toward
 * -y (screen up), at `k` pixels per metre.
 */
export function drawBoat(g, boat, apparent, k, time, { forces = null, ribbons = false, ghost = false } = {}) {
  const P = (x, y) => [x * k, -y * k];
  const line = (a, b) => { g.beginPath(); g.moveTo(...P(...a)); g.lineTo(...P(...b)); g.stroke(); };
  g.save();
  g.lineJoin = 'round';

  // hull
  g.beginPath();
  g.moveTo(...P(2.2, 0));
  g.bezierCurveTo(...P(1.4, 0.55), ...P(0.4, 0.82), ...P(-0.6, 0.8));
  g.lineTo(...P(-2.0, 0.6));
  g.lineTo(...P(-2.0, -0.6));
  g.lineTo(...P(-0.6, -0.8));
  g.bezierCurveTo(...P(0.4, -0.82), ...P(1.4, -0.55), ...P(2.2, 0));
  g.closePath();
  if (ghost) {
    g.strokeStyle = 'rgba(255,255,255,0.7)';
    g.setLineDash([4, 4]);
    g.lineWidth = 1.5;
    g.stroke();
    g.restore();
    return;
  }
  g.fillStyle = HULL;
  g.fill();
  g.strokeStyle = HULL_EDGE;
  g.lineWidth = 1.5;
  g.stroke();
  // cockpit
  g.strokeStyle = 'rgba(34,52,60,0.3)';
  g.strokeRect(-1.5 * k, -0.42 * k, 2.1 * k, 0.84 * k);
  // rudder and tiller
  g.strokeStyle = HULL_EDGE;
  g.lineWidth = Math.max(2, 0.09 * k);
  const d = boat.rudder ?? 0;
  if (!boat.locked) {
    line([-2.0, 0], [-2.0 - 0.45 * Math.cos(d), 0.45 * Math.sin(d)]);
    line([-2.0, 0], [-2.0 + 0.85 * Math.cos(d), -0.85 * Math.sin(d)]);
  }
  // the two sailors
  const y = (boat.lean ?? 0) * BOAT.crewReach;
  for (const x of [-0.95, -0.1]) {
    circle(g, ...P(x, y), 0.24 * k);
    g.fillStyle = x < -0.5 ? '#c2362f' : '#1f6feb';
    g.fill();
    g.stroke();
  }

  // sails, seen from above; heel throws their tops to leeward
  const tip = Math.sin(boat.heel);
  const sails = [
    { spec: BOAT.jib, angle: boat.jib, tack: [2.0, 0], length: 1.6 },
    { spec: BOAT.main, angle: boat.main, tack: [0.4, 0], length: 2.3 },
  ];
  for (const { spec, angle, tack, length } of sails) {
    const clew = [tack[0] - length * Math.cos(angle), tack[1] + length * Math.sin(angle)];
    const state = apparent ? telltale(angle, apparent) : 'streaming';
    const attack = apparent ? wrap(apparent.angle - angle) : 0.3;
    const belly = state === 'flap' ? 0 : clamp(Math.abs(attack) * 1.4, 0, 0.36) * Math.sign(attack);
    // across the sail, to the side the wind pushes it
    const nx = Math.sin(angle);
    const ny = Math.cos(angle);
    const lean = [0, tip * spec.height * 0.35];
    g.strokeStyle = HULL_EDGE;
    if (spec === BOAT.main) {
      g.lineWidth = Math.max(2, 0.08 * k);
      line(tack, clew);
    }
    const points = [];
    for (let i = 0; i <= 14; i++) {
      const s = i / 14;
      const bulge = 4 * s * (1 - s) * belly + (state === 'flap' ? 0.16 * s * Math.sin(s * 14 - time * 18) : 0);
      points.push([
        tack[0] + (clew[0] - tack[0]) * s + nx * bulge + lean[0] * (1 - s),
        tack[1] + (clew[1] - tack[1]) * s + ny * bulge + lean[1] * (1 - s),
      ]);
    }
    g.beginPath();
    points.forEach((p, i) => (i ? g.lineTo(...P(...p)) : g.moveTo(...P(...p))));
    g.strokeStyle = 'rgba(20,40,52,0.55)';
    g.lineWidth = Math.max(4, 0.17 * k) + 2;
    g.stroke();
    g.strokeStyle = state === 'flap' ? '#dfe7ea' : SAIL;
    g.lineWidth = Math.max(4, 0.17 * k);
    g.stroke();

    if (ribbons && state !== 'flap' && state !== 'idle') {
      // two ribbons a third of the way back: windward (red) and leeward (green)
      const at = points[5];
      const aft = [-Math.cos(angle), Math.sin(angle)];
      const lee = Math.sign(attack) || 1;
      for (const [face, color] of [[-lee, '#d92d3a'], [lee, '#0f9d58']]) {
        const troubled = (state === 'lifting' && face === -lee) || (state === 'stalled' && face === lee);
        const off = 0.2 * face;
        g.beginPath();
        for (let i = 0; i <= 8; i++) {
          const s = i / 8;
          const wig = troubled ? Math.sin(s * 9 - time * 13 + face) * 0.2 * s + 0.3 * s * s * face : Math.sin(s * 5 - time * 8) * 0.025 * s;
          const p = P(at[0] + aft[0] * s * 0.75 + nx * (off + wig), at[1] + aft[1] * s * 0.75 + ny * (off + wig));
          i ? g.lineTo(...p) : g.moveTo(...p);
        }
        g.strokeStyle = color;
        g.lineWidth = Math.max(2, 0.07 * k);
        g.stroke();
      }
    }
  }
  circle(g, ...P(0.4, tip * BOAT.main.height * 0.35), Math.max(2.5, 0.09 * k));
  g.fillStyle = HULL_EDGE;
  g.fill();

  if (forces) {
    const scale = 1 / 210; // metres of arrow per newton
    const fx = forces.main.fx + forces.jib.fx;
    const fy = forces.main.fy + forces.jib.fy;
    const o = [0.1, 0];
    const clip = (v) => clamp(v * scale, -3.6, 3.6);
    arrow(g, ...P(...o), ...P(o[0] + clip(fx), 0), DRIVE, 3.5);
    arrow(g, ...P(...o), ...P(o[0], clip(fy)), SIDE, 3.5);
    arrow(g, ...P(...o), ...P(o[0] + clip(fx), clip(fy)), TOTAL, 3.5);
    arrow(g, ...P(o[0], 0), ...P(o[0] + clip(forces.board.fx), clip(forces.board.fy)), BOARD, 3);
  }
  g.restore();
}

export function createMapView(canvas) {
  const camera = { x: 0, y: 0, scale: 6, zoom: 1, ready: false };
  const offset = { x: 0, y: 0 }; // metres looked away from the boat, while laying a course
  const streaks = Array.from({ length: 80 }, () => ({ x: Math.random(), y: Math.random(), age: Math.random() * 2 }));
  let lastTime = 0;

  return {
    camera,
    zoom(by) { camera.zoom = clamp(camera.zoom * by, 0.45, 3); },
    reset() { camera.ready = false; offset.x = offset.y = 0; },
    /** Slide the view by a drag in screen pixels; `home` goes back to the boat. */
    pan(dx, dy, home = false) {
      if (home) { offset.x = offset.y = 0; return; }
      const x = -dx / camera.scale;
      const y = dy / camera.scale;
      offset.x += x; offset.y += y;
      camera.x += x; camera.y += y;
    },
    /** Screen position to metres, for tapping the water. */
    toWorld(px, py) {
      return { x: camera.x + (px - canvas.clientWidth / 2) / camera.scale, y: camera.y - (py - canvas.clientHeight / 2) / camera.scale };
    },
    draw(game, { palette, ghost, showForces, reveal = false, ahead = null, still = false }) {
      const { g, w, h } = fit(canvas);
      if (!w || !h) return;
      const { boat, weather, course } = game;
      const t = game.t;
      const dt = clamp(t - lastTime, 0, 0.1);
      lastTime = t;

      // follow the boat, looking a little toward the next mark
      const mark = target(game);
      let cx = boat.x;
      let cy = boat.y;
      let want = 6.5;
      if (mark) {
        const d = Math.hypot(mark.x - boat.x, mark.y - boat.y);
        want = clamp((Math.min(w, h) * 0.8) / Math.max(d, 1), 3.4, 7.5);
        const look = Math.min(0.45, (Math.min(w, h) * 0.28) / Math.max(d * want, 1));
        cx += (mark.x - boat.x) * look;
        cy += (mark.y - boat.y) * look;
      }
      want *= camera.zoom;
      // never let the boat slide under the close-up or the buttons
      const bx = clamp(w / 2 + (boat.x - cx) * want, w * 0.3, w * 0.62);
      const by = clamp(h / 2 - (boat.y - cy) * want, h * 0.24, h * 0.55);
      cx = boat.x - (bx - w / 2) / want;
      cy = boat.y + (by - h / 2) / want;
      cx += offset.x;
      cy += offset.y;
      if (!camera.ready) Object.assign(camera, { x: cx, y: cy, scale: want, ready: true });
      const ease = still ? 1 : 0.06;
      camera.x += (cx - camera.x) * ease;
      camera.y += (cy - camera.y) * ease;
      camera.scale += (want - camera.scale) * ease * 0.5;
      const s = camera.scale;
      const X = (x) => w / 2 + (x - camera.x) * s;
      const Y = (y) => h / 2 - (y - camera.y) * s;

      g.fillStyle = palette.sea;
      g.fillRect(0, 0, w, h);

      const x0 = camera.x - w / 2 / s;
      const x1 = camera.x + w / 2 / s;
      const y0 = camera.y - h / 2 / s;
      const y1 = camera.y + h / 2 / s;
      const wash = (x, y, r, color, strength) => {
        const fill = g.createRadialGradient(X(x), Y(y), 0, X(x), Y(y), r * s);
        fill.addColorStop(0, `rgba(${color}, ${strength})`);
        fill.addColorStop(1, `rgba(${color}, 0)`);
        g.fillStyle = fill;
        circle(g, X(x), Y(y), r * s);
        g.fill();
      };
      // gusts darken the water, lulls leave it glassy
      for (const p of weather.patchesIn(t, x0, y0, x1, y1)) {
        if (p.power > 0) wash(p.x, p.y, p.r, palette.gust, Math.min(0.55, p.power * 0.95));
        else wash(p.x, p.y, p.r, palette.lull, Math.min(0.3, -p.power * 0.6));
      }

      // a faint grid, 20 m apart, so speed is visible
      g.strokeStyle = `rgba(${palette.foam}, 0.13)`;
      g.lineWidth = 1;
      g.beginPath();
      for (let x = Math.ceil(x0 / 20) * 20; x <= x1; x += 20) { g.moveTo(X(x), 0); g.lineTo(X(x), h); }
      for (let y = Math.ceil(y0 / 20) * 20; y <= y1; y += 20) { g.moveTo(0, Y(y)); g.lineTo(w, Y(y)); }
      g.stroke();

      // tidal stream: chevrons drifting with the water
      const c = weather.spec.current;
      if (c?.speed) {
        g.strokeStyle = `rgba(${palette.foam}, 0.55)`;
        g.lineWidth = 1.5;
        const gap = 14;
        const run = (t * c.speed * KNOT) % gap;
        const ux = Math.sin(c.toward * RAD);
        const uy = Math.cos(c.toward * RAD);
        for (let gx = Math.floor(x0 / gap) * gap - gap; gx <= x1 + gap; gx += gap) {
          for (let gy = Math.floor(y0 / gap) * gap - gap; gy <= y1 + gap; gy += gap) {
            const px = gx + ux * run;
            const py = gy + uy * run;
            const v = weather.current(px, py);
            const k = Math.hypot(v.x, v.y) / (c.speed * KNOT);
            if (k < 0.15) continue;
            const a = 1.5 * k;
            g.beginPath();
            g.moveTo(X(px - ux * a - uy * a), Y(py - uy * a + ux * a));
            g.lineTo(X(px), Y(py));
            g.lineTo(X(px - ux * a + uy * a), Y(py - uy * a - ux * a));
            g.stroke();
          }
        }
      }

      // the still water behind each island
      const downwind = weather.direction(t) + 180;
      for (const isle of weather.spec.islands) {
        const ux = Math.sin(downwind * RAD);
        const uy = Math.cos(downwind * RAD);
        const length = isle.r * 9;
        const fill = g.createLinearGradient(X(isle.x), Y(isle.y), X(isle.x + ux * length), Y(isle.y + uy * length));
        fill.addColorStop(0, `rgba(${palette.lull}, 0.42)`);
        fill.addColorStop(1, `rgba(${palette.lull}, 0)`);
        g.fillStyle = fill;
        g.beginPath();
        g.moveTo(X(isle.x - uy * isle.r), Y(isle.y + ux * isle.r));
        g.lineTo(X(isle.x + ux * length - uy * isle.r * 2), Y(isle.y + uy * length + ux * isle.r * 2));
        g.lineTo(X(isle.x + ux * length + uy * isle.r * 2), Y(isle.y + uy * length - ux * isle.r * 2));
        g.lineTo(X(isle.x + uy * isle.r), Y(isle.y - ux * isle.r));
        g.fill();
      }

      // wind streaks
      g.strokeStyle = `rgba(${palette.foam}, 0.5)`;
      g.lineWidth = 1.2;
      g.beginPath();
      for (const p of streaks) {
        const wx = x0 + p.x * (x1 - x0);
        const wy = y0 + p.y * (y1 - y0);
        const wind = weather.at(t, wx, wy);
        const dx = -Math.sin(wind.from * RAD);
        const dy = -Math.cos(wind.from * RAD);
        const len = wind.speed * 0.75;
        if (!still) {
          p.x += (dx * wind.speed * dt * 1.6 * s) / w;
          p.y += (dy * wind.speed * dt * 1.6 * s) / h;
          p.age += dt;
          if (p.age > 2.4 || p.x < 0 || p.x > 1 || p.y < 0 || p.y > 1) {
            p.x = Math.random(); p.y = Math.random(); p.age = 0;
          }
        }
        g.moveTo(X(wx), Y(wy));
        g.lineTo(X(wx - dx * len), Y(wy - dy * len));
      }
      g.stroke();

      for (const isle of weather.spec.islands) {
        circle(g, X(isle.x), Y(isle.y), (isle.r + 2) * s);
        g.fillStyle = palette.sand;
        g.fill();
        circle(g, X(isle.x), Y(isle.y), isle.r * 0.75 * s);
        g.fillStyle = palette.land;
        g.fill();
      }

      // wake
      const trail = game.trail;
      for (let i = Math.max(1, trail.length - 90); i < trail.length; i++) {
        const age = (trail.length - i) / 90;
        g.strokeStyle = `rgba(${palette.foam}, ${0.75 * (1 - age)})`;
        g.lineWidth = 1 + age * 5;
        g.beginPath();
        g.moveTo(X(trail[i - 1][0]), Y(trail[i - 1][1]));
        g.lineTo(X(trail[i][0]), Y(trail[i][1]));
        g.stroke();
      }

      // once it has been felt, show the zone no sail can work in
      if (reveal) {
        const upwind = (game.wind.from - 90) * RAD; // canvas angle pointing into the wind
        const r = 26 * s;
        g.beginPath();
        g.moveTo(X(boat.x), Y(boat.y));
        g.arc(X(boat.x), Y(boat.y), r, upwind - 36 * RAD, upwind + 36 * RAD);
        g.closePath();
        g.fillStyle = 'rgba(229,72,77,0.17)';
        g.fill();
        g.fillStyle = palette.ink;
        g.font = '700 12px system-ui, sans-serif';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText('no-go zone', X(boat.x) + Math.cos(upwind) * r * 0.82, Y(boat.y) + Math.sin(upwind) * r * 0.82);
      }

      // where each tack was made, and how far upwind the leg before it got
      if (reveal) {
        for (const leg of game.legs.slice(-4)) {
          circle(g, X(leg.x), Y(leg.y), 4);
          g.fillStyle = palette.ink;
          g.fill();
          g.font = '700 12px system-ui, sans-serif';
          g.textAlign = 'left';
          g.textBaseline = 'middle';
          g.fillText(`${leg.gain < 0 ? '−' : '+'}${Math.abs(Math.round(leg.gain))} m upwind`, X(leg.x) + 8, Y(leg.y));
        }
      }

      // laylines: from these lines you can fetch the mark without another tack
      if ((showForces || reveal) && mark) {
        const d = Math.abs(wrap((bearingTo(game, mark).compass - game.wind.from) * RAD)) / RAD;
        if (d < 75) {
          g.setLineDash([6, 8]);
          g.strokeStyle = palette.soft;
          g.lineWidth = 1.2;
          for (const side of [-1, 1]) {
            const a = (game.wind.from + 180 + side * 43) * RAD;
            g.beginPath();
            g.moveTo(X(mark.x), Y(mark.y));
            g.lineTo(X(mark.x + Math.sin(a) * 300), Y(mark.y + Math.cos(a) * 300));
            g.stroke();
            const far = Math.min(Math.hypot(mark.x - boat.x, mark.y - boat.y) * 0.6, (Math.min(w, h) * 0.3) / s);
            g.fillStyle = palette.ink;
            g.font = '600 11px system-ui, sans-serif';
            g.textAlign = 'center';
            g.textBaseline = 'middle';
            if (far * s > 40) g.fillText('tack on this line', X(mark.x + Math.sin(a) * far), Y(mark.y + Math.cos(a) * far));
          }
          g.setLineDash([]);
        }
      }

      (course.marks ?? []).forEach((m, i) => {
        const done = i < game.next;
        const next = i === game.next;
        const later = (course.marks ?? []).findIndex((o, j) => j >= game.next && o.x === m.x && o.y === m.y);
        if (later >= 0 && later !== i) return; // a buoy rounded twice is drawn once, with its next number
        const r = (m.r ?? 9) * s;
        circle(g, X(m.x), Y(m.y), r * (next ? 1 + 0.06 * Math.sin(t * 4) : 1));
        g.setLineDash([5, 5]);
        g.strokeStyle = next ? BUOY : palette.soft;
        g.lineWidth = next ? 2 : 1;
        g.stroke();
        g.setLineDash([]);
        circle(g, X(m.x), Y(m.y), 9);
        g.fillStyle = done ? 'rgba(120,130,140,0.8)' : BUOY;
        g.fill();
        g.fillStyle = '#fff';
        g.font = '700 11px system-ui, sans-serif';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText(m.stop ? 'P' : String(i + 1), X(m.x), Y(m.y) + 0.5);
      });

      const size = Math.max(s, 16);

      // where you are heading if you touch nothing
      if (ahead) {
        for (let i = 2; i < ahead.length; i++) {
          circle(g, X(ahead[i][0]), Y(ahead[i][1]), Math.max(1.6, 3.4 - i * 0.07));
          g.fillStyle = `rgba(${palette.foam}, ${Math.max(0.25, 1 - i / ahead.length)})`;
          g.fill();
        }
      }

      // the goal, on the water: a boat going the speed you want to reach
      const goal = course.goal;
      if (goal?.type === 'speed') {
        const fx = Math.cos(boat.psi);
        const fy = Math.sin(boat.psi);
        // off to starboard, well clear of your own sails
        const px = boat.x + fx * game.pace + fy * 11;
        const py = boat.y + fy * game.pace - fx * 11;
        g.save();
        g.translate(X(px), Y(py));
        g.rotate(-boat.psi);
        g.scale(size / 11, size / 11);
        g.fillStyle = BUOY;
        g.beginPath();
        g.moveTo(26, 0);
        g.quadraticCurveTo(4, -11, -23, -8);
        g.lineTo(-23, 8);
        g.quadraticCurveTo(4, 11, 26, 0);
        g.fill();
        // its sail, so it reads as a boat
        g.strokeStyle = '#fff';
        g.lineWidth = 4;
        g.lineCap = 'round';
        g.beginPath();
        g.moveTo(5, 0);
        g.quadraticCurveTo(-4, 14, -19, 13);
        g.stroke();
        g.restore();
        g.font = '700 12px system-ui, sans-serif';
        g.textAlign = 'center';
        g.textBaseline = 'top';
        g.fillStyle = palette.ink;
        // kept left of the close-up in the corner
        g.fillText(game.pace > 1 ? `${Math.round(game.pace)} m ahead of you` : 'match this boat', Math.min(X(px), w * 0.42), Y(py) + size * 1.7);
        // the ring fills while you hold the speed
        g.lineWidth = 5;
        g.strokeStyle = `rgba(${palette.foam}, 0.55)`;
        circle(g, X(boat.x), Y(boat.y), size * 3);
        g.stroke();
        g.strokeStyle = '#1d8a55';
        g.beginPath();
        g.arc(X(boat.x), Y(boat.y), size * 3, -Math.PI / 2, -Math.PI / 2 + (Math.PI * 2 * game.held) / goal.seconds);
        g.stroke();
      }

      if (ghost) {
        const i = Math.floor(t / 0.5);
        const p = ghost[i];
        if (p) {
          g.save();
          g.translate(X(p[0]), Y(p[1]));
          g.rotate(-p[2]);
          drawBoat(g, boat, null, size, t, { ghost: true });
          g.restore();
        }
      }
      g.save();
      g.translate(X(boat.x), Y(boat.y));
      g.rotate(-boat.psi);
      drawBoat(g, { ...boat, locked: game.controls.locked }, game.apparent, size, t);
      g.restore();

      // the next buoy, when it is off the screen
      if (mark) {
        const mx = X(mark.x);
        const my = Y(mark.y);
        if (mx < 0 || mx > w || my < 0 || my > h) {
          const a = Math.atan2(my - h / 2, mx - w / 2);
          const rx = w / 2 - 26;
          const ry = h / 2 - 64; // clear of the goal line and the dial
          const k = Math.min(Math.abs(rx / Math.cos(a)), Math.abs(ry / Math.sin(a)));
          const px = w / 2 + Math.cos(a) * k;
          const py = h / 2 + Math.sin(a) * k;
          arrow(g, px - Math.cos(a) * 18, py - Math.sin(a) * 18, px + Math.cos(a) * 6, py + Math.sin(a) * 6, BUOY, 4);
        }
      }
    },
  };
}

/** Where the boat sits in its close-up view, and how many pixels make a metre. */
export function closeUpGeometry(w, h, showForces) {
  return { cx: w / 2, cy: h / 2, k: Math.min(w, h) / (showForces ? 7.6 : 6.2) };
}

/** The helm's view: bow up, with ribbons on the sails and, if asked, the forces. */
export function drawCloseUp(canvas, game, { palette, showForces }) {
  const { g, w, h } = fit(canvas);
  if (!w || !h) return;
  g.clearRect(0, 0, w, h);
  g.fillStyle = palette.panel;
  g.fillRect(0, 0, w, h);
  const { k } = closeUpGeometry(w, h, showForces);
  const apparent = game.apparent;
  g.save();
  g.translate(w / 2, h / 2);
  g.rotate(-Math.PI / 2); // bow up, port left
  drawBoat(g, { ...game.boat, locked: game.controls.locked }, apparent, k, game.t, { ribbons: true, forces: showForces ? game.forces : null });
  g.restore();
  if (apparent) {
    // the wind you feel, blowing in from the rim
    const a = apparent.angle;
    const r = Math.min(w, h) / 2 - 3;
    const x = w / 2 + Math.sin(a) * r;
    const y = h / 2 - Math.cos(a) * r;
    arrow(g, x, y, w / 2 + Math.sin(a) * (r - 22), h / 2 - Math.cos(a) * (r - 22), palette.ink, 2.5);
  }
  if (showForces && game.forces) labelForces(g, game.forces, w / 2, h / 2, k, w, h, palette);
  g.fillStyle = palette.soft;
  g.font = '600 11px system-ui, sans-serif';
  g.textAlign = 'left';
  g.textBaseline = 'bottom';
  g.fillText('Drag a sail to trim', 8, h - 6);
}

/** Name each force arrow at its tip. The boat is drawn bow up about (cx, cy), so x is to port and y aft. */
export function labelForces(g, forces, cx, cy, k, w, h, palette) {
  const { main: m, jib: j, board } = forces;
  const fx = m.fx + j.fx;
  const fy = m.fy + j.fy;
  const clip = (v) => clamp(v / 210, -3.6, 3.6);
  g.font = '700 12px system-ui, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const placed = []; // so no two names sit on each other
  for (const [text, x, y, color] of [
    ['drives you on', 0.1 + clip(fx), 0, DRIVE],
    ['pushes sideways', 0.1, clip(fy), SIDE],
    ['sail force', 0.1 + clip(fx), clip(fy), TOTAL],
    [forces.boardName ?? 'centreboard', 0.1 + clip(board.fx), clip(board.fy), BOARD],
  ]) {
    if (Math.hypot(x - 0.1, y) * k < 14) continue;
    const half = g.measureText(text).width / 2 + 5;
    const px = clamp(cx - y * k, half, w - half);
    // names of the sideways arrows sit under them, so the drive arrow stays in sight
    const under = color === SIDE || color === BOARD;
    let py = clamp(cy - x * k + (under ? 12 : -9), 10, h - 20);
    const step = under ? 17 : -17;
    while (placed.some((q) => Math.abs(q.y - py) < 16 && Math.abs(q.x - px) < q.half + half) && py + step > 8 && py + step < h - 8) py += step;
    placed.push({ x: px, y: py, half });
    g.fillStyle = palette.panel;
    g.fillRect(px - half, py - 8, half * 2, 16);
    g.fillStyle = color === TOTAL ? palette.ink : color;
    g.fillText(text, px, py);
  }
}

/** North-up dial: where the wind comes from now, and how it has been swinging. */
export function drawDial(canvas, game, history, { palette }) {
  const { g, w, h } = fit(canvas);
  if (!w || !h) return;
  g.clearRect(0, 0, w, h);
  const r = Math.min(w, h) / 2 - 2;
  const cx = w / 2;
  const cy = h / 2;
  circle(g, cx, cy, r);
  g.fillStyle = palette.panel;
  g.fill();
  g.strokeStyle = palette.soft;
  g.lineWidth = 1;
  g.stroke();
  g.fillStyle = palette.soft;
  g.font = '600 9px system-ui, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('N', cx, cy - r + 8);
  g.fillText('wind', cx, cy + r - 9);
  const at = (deg, radius) => [cx + Math.sin(deg * RAD) * radius, cy - Math.cos(deg * RAD) * radius];
  // the range the wind has covered lately
  if (history.length > 2) {
    const base = game.weather.spec.from;
    const rel = history.map((d) => wrap((d - base) * RAD) / RAD);
    const lo = Math.min(...rel);
    const hi = Math.max(...rel);
    g.strokeStyle = 'rgba(245,179,1,0.55)';
    g.lineWidth = 5;
    g.beginPath();
    g.arc(cx, cy, r - 3, (base + lo - 90) * RAD, (base + hi + 0.5 - 90) * RAD);
    g.stroke();
  }
  const from = game.wind.from;
  arrow(g, ...at(from, r - 4), ...at(from + 180, r * 0.35), palette.ink, 3);
  // heading of the boat
  const hdg = 90 - game.boat.psi / RAD;
  arrow(g, cx, cy, ...at(hdg, r * 0.55), BUOY, 2);
}
