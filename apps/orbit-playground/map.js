// The star map: draws the system and the flight on a canvas, and turns touches
// into panning, zooming, picking a moment and dragging a burn.
import { bodyState, stateAt, indexAt } from './physics.js';

const HANDLE_GAP = 36; // the drag knob sits this far ahead of its burn, in pixels
const fixed = (n) => ((n * 9301 + 49297) % 233280) / 233280; // the same stars every time

const TARGET = '255,143,208'; // pink means "aim for this", and only that

export function createMap(canvas, { onTime, onSelect, onBurn, onGrab, onPick, onSlideStart, onSlide, onSlideEnd }) {
  const g = canvas.getContext('2d');
  const view = { x: 0, y: 0, scale: 1e-6 }; // km at the middle, pixels per km
  let scene = null;
  let W = 300, H = 300;
  let frameId = null; // whose point of view: null = the centre
  let path = null; // the track seen from that body
  let pathFor = null;
  let waiting = 0;
  let autoReach = null; // set while the view is still the fitted one
  let taken = []; // boxes already covered by text or a knob, this frame

  const frameIndex = () => (frameId ? scene.sys.bodies.findIndex((b) => b.id === frameId) : -1);
  const toScreen = (x, y) => [W / 2 + (x - view.x) * view.scale, H / 2 - (y - view.y) * view.scale];

  /** A track's points as seen from the frame body. */
  function seen(track) {
    const i = frameIndex();
    const out = new Float64Array(2 * track.n);
    for (let k = 0; k < track.n; k++) {
      const p = i < 0 ? { x: 0, y: 0 } : bodyState(scene.sys, i, track.t[k]);
      out[2 * k] = track.x[k] - p.x;
      out[2 * k + 1] = track.y[k] - p.y;
    }
    return out;
  }

  const at = (t) => {
    const s = stateAt(scene.track, t);
    const i = frameIndex();
    const p = i < 0 ? { x: 0, y: 0, vx: 0, vy: 0 } : bodyState(scene.sys, i, t);
    return { x: s.x - p.x, y: s.y - p.y, vx: s.vx - p.vx, vy: s.vy - p.vy };
  };

  /** Where body i (-1 = the centre) is at time t, as seen now from the frame. */
  const placeOf = (i, t) => {
    const p = bodyState(scene.sys, i, t);
    const f = bodyState(scene.sys, frameIndex(), t);
    return [p.x - f.x, p.y - f.y];
  };

  function stroke(points, from, to, color, width, dash = []) {
    if (to <= from) return;
    g.strokeStyle = color;
    g.lineWidth = width;
    g.setLineDash(dash);
    g.beginPath();
    let [px, py] = toScreen(points[2 * from], points[2 * from + 1]);
    g.moveTo(px, py);
    for (let k = from + 1; k <= to; k++) {
      const [x, y] = toScreen(points[2 * k], points[2 * k + 1]);
      // skip points that would not move the line
      if (k < to && Math.abs(x - px) + Math.abs(y - py) < 1.5) continue;
      g.lineTo(x, y);
      px = x;
      py = y;
    }
    g.stroke();
    g.setLineDash([]);
  }

  function disc(x, y, r, color) {
    g.fillStyle = color;
    g.beginPath();
    g.arc(x, y, r, 0, 2 * Math.PI);
    g.fill();
  }

  const drawnRadius = (b, i) => Math.max(b.radius * view.scale, b.id === 'sun' ? 7 : i < 0 ? 6 : 4);

  function ring(x, y, r, color, dash = [], width = 1) {
    if (r > 30 * Math.max(W, H)) return; // far bigger than the screen: nothing to see
    g.strokeStyle = color;
    g.lineWidth = width;
    g.setLineDash(dash);
    g.beginPath();
    g.arc(x, y, r, 0, 2 * Math.PI);
    g.stroke();
    g.setLineDash([]);
  }

  const clashes = (a) => taken.some((b) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1]);

  /**
   * Write on the map without covering other words. A label tries a line lower or
   * higher first; an optional one is left out if there is still no room.
   */
  function label(text, x, y, color = '#c7cede', optional = false, fixed = false) {
    g.font = '12px system-ui, sans-serif';
    if (x < -40 || x > W + 10 || y < -10 || y > H + 20) return; // off the map
    const width = g.measureText(text).width;
    // stay clear of the zoom buttons down the right-hand side
    const right = !fixed && y > H - 210 ? 56 : 4;
    x = Math.max(4, Math.min(x, W - width - right));
    const box = (dy) => [x, y + dy - 11, x + width, y + dy + 3];
    const dy = fixed ? 0 : [0, 16, -16, 32].find((d) => !clashes(box(d)));
    if (dy === undefined && optional) return;
    y += dy ?? 0;
    taken.push(box(0).map((v) => v));
    g.lineWidth = 3;
    g.strokeStyle = 'rgba(7,10,20,0.85)';
    g.strokeText(text, x, y);
    g.fillStyle = color;
    g.fillText(text, x, y);
  }

  function draw() {
    waiting = 0;
    if (!scene) return;
    const ratio = window.devicePixelRatio || 1;
    W = canvas.clientWidth;
    H = canvas.clientHeight;
    if (!W || !H) return;
    if (canvas.width !== Math.round(W * ratio) || canvas.height !== Math.round(H * ratio)) {
      canvas.width = Math.round(W * ratio);
      canvas.height = Math.round(H * ratio);
    }
    g.setTransform(ratio, 0, 0, ratio, 0, 0);
    g.fillStyle = '#070a14';
    g.fillRect(0, 0, W, H);
    for (let i = 0; i < 90; i++) disc(fixed(i * 7 + 1) * W, fixed(i * 13 + 5) * H, fixed(i + 3) < 0.9 ? 0.7 : 1.3, 'rgba(220,230,255,0.35)');

    const { sys, track, time } = scene;
    const fi = frameIndex();
    const k = indexAt(track, time);
    const last = knownIndex(); // the path past here has not been flown yet
    taken = [[0, 0, W, 44]]; // the view buttons
    // keep words clear of the burn knob
    const chosen = track.burns.find((b) => b.index === scene.selected);
    if (chosen) {
      const [kx, ky] = knob(chosen);
      taken.push([kx - 17, ky - 17, kx + 50, ky + 17]);
    }

    // keep words off the probe
    const [px, py] = toScreen(at(time).x, at(time).y);
    taken.push([px - 10, py - 10, px + 10, py + 10]);

    // orbit rails, around wherever each body's host is now
    sys.bodies.forEach((b, i) => {
      const [hx, hy] = placeOf(b.parent, time);
      const [x, y] = toScreen(hx, hy);
      if (i === scene.pick) ring(x, y, b.a * view.scale, `rgba(${TARGET},0.9)`, [8, 6], 2.5);
      else ring(x, y, b.a * view.scale, i === fi ? 'rgba(255,255,255,0.05)' : 'rgba(160,180,220,0.22)');
    });

    // what to aim for: a dashed pink ring, solid with a tick once reached
    for (const goal of scene.rings ?? []) {
      const host = goal.body < 0 ? sys.center : sys.bodies[goal.body];
      // never drawn so small that the planet hides it
      const r = Math.max(goal.r * view.scale, drawnRadius(host, goal.body) + 7);
      const color = `rgba(${TARGET},${goal.state === 'later' ? 0.35 : 0.85})`;
      const [cx, cy] = toScreen(...placeOf(goal.body, time));
      ring(cx, cy, r, color, goal.state === 'done' ? [] : [3, 6], 1.6);
      // once the planet's ghost is showing, one label at that spot is enough
      if (goal.state !== 'later' && r < W && !scene.ghost) label(goal.state === 'done' ? `✓ ${goal.label}` : goal.label, cx - 24, cy - r - 5, `rgb(${TARGET})`, true);
    }

    // other ways the flight could go if the aim were slightly off
    for (const ghost of scene.spread ?? []) stroke((ghost.seen ??= new Map()).get(frameId) ?? keep(ghost), 0, ghost.track.n - 1, 'rgba(95,178,255,0.22)', 1);

    if (pathFor?.track !== track || pathFor.frame !== frameId) {
      path = seen(track);
      pathFor = { track, frame: frameId };
    }
    // the path a burn can be slid along
    if (scene.guide) {
      const along = seen(scene.guide.track);
      const to = scene.guide.until < Infinity ? indexAt(scene.guide.track, scene.guide.until) : scene.guide.track.n - 1;
      stroke(along, 0, to, 'rgba(255,255,255,0.35)', 1, [2, 4]);
    }
    stroke(path, k, last, 'rgba(255,181,71,0.75)', 1.6, [6, 5]);
    stroke(path, 0, Math.min(k, last), '#ffb547', 2.4);
    stroke(path, Math.max(0, Math.min(k, last) - 40), Math.min(k, last), '#ffe2b0', 3.2); // a brighter tail

    // bodies, drawn no smaller than a few pixels
    const names = [];
    const bodies = [{ ...sys.center, i: -1 }, ...sys.bodies.map((b, i) => ({ ...b, i }))];
    for (const b of bodies) {
      const [x, y] = toScreen(...placeOf(b.i, time));
      const r = drawnRadius(b, b.i);
      if (b.soi && b.soi * view.scale > r + 6) ring(x, y, b.soi * view.scale, 'rgba(160,180,220,0.2)', [2, 5]);
      if (b.id === 'sun') disc(x, y, r * 2.2, 'rgba(255,196,61,0.16)');
      paint(b, x, y, r);
      const host = b.i < 0 ? null : toScreen(...placeOf(b.parent, time));
      // a moon sitting on its planet at this zoom needs no name of its own
      if (!host || Math.hypot(x - host[0], y - host[1]) > 28) names.push([b.name, x + r + 3, y - r - 2]);
    }

    // closest approaches worth knowing about: where the planet will be then
    for (const mark of scene.marks ?? []) {
      const i = sys.bodies.findIndex((b) => b.id === mark.body);
      if (i < 0 || i === fi) continue;
      const b = sys.bodies[i];
      const probe = at(mark.t);
      const [ax, ay] = toScreen(probe.x, probe.y);
      const [bx, by] = toScreen(...placeOfThen(i, mark.t, time));
      if (Math.hypot(ax - bx, ay - by) < 3 && Math.abs(mark.t - time) < 3600) continue;
      ring(bx, by, Math.max(b.radius * view.scale, 4), b.color, [2, 2], 1.4);
      g.strokeStyle = 'rgba(255,255,255,0.45)';
      g.lineWidth = 1;
      g.setLineDash([2, 3]);
      g.beginPath();
      g.moveTo(ax, ay);
      g.lineTo(bx, by);
      g.stroke();
      g.setLineDash([]);
      disc(ax, ay, 2.5, '#fff');
      label(`${b.name} ${mark.label}`, bx + 8, by + 14, '#e9ecf5');
    }

    for (const [text, x, y] of names) label(text, x, y, '#c7cede', true);

    // after a miss: where the planet was when you crossed its path
    if (scene.ghost && scene.ghost.body >= 0 && scene.ghost.body !== fi && scene.ghost.t <= track.t[track.n - 1]) {
      const b = sys.bodies[scene.ghost.body];
      const f = bodyState(scene.sys, fi, scene.ghost.t);
      const ship = scene.ghost.ship;
      const probe = { x: ship.x - (fi < 0 ? 0 : f.x), y: ship.y - (fi < 0 ? 0 : f.y) };
      const [ax, ay] = toScreen(probe.x, probe.y);
      const [bx, by] = toScreen(...placeOfThen(scene.ghost.body, scene.ghost.t, time));
      const r = drawnRadius(b, scene.ghost.body) + 3;
      ring(bx, by, r, `rgb(${TARGET})`, [], 2);
      g.strokeStyle = `rgba(${TARGET},0.8)`;
      g.lineWidth = 1.2;
      g.setLineDash([4, 4]);
      g.beginPath();
      g.moveTo(ax, ay);
      g.lineTo(bx, by);
      g.stroke();
      g.setLineDash([]);
      disc(ax, ay, 3.5, `rgb(${TARGET})`);
      label(`${b.name} then`, bx + r + 2, by + 4, `rgb(${TARGET})`);
    }

    // the player's guess
    if (scene.spot) {
      const [x, y] = toScreen(...spotPlace(scene.spot));
      g.fillStyle = `rgb(${TARGET})`;
      g.beginPath();
      g.moveTo(x, y - 8);
      g.lineTo(x + 8, y);
      g.lineTo(x, y + 8);
      g.lineTo(x - 8, y);
      g.fill();
      label('your guess', x + 10, y + 4, `rgb(${TARGET})`);
    }

    // burns
    scene.track.burns.forEach((burn) => {
      if (burn.t > scene.known) return;
      const p = at(burn.t);
      const [x, y] = toScreen(p.x, p.y);
      const chosen = burn.index === scene.selected;
      const plan = scene.plan[burn.index];
      const { fx, fy, ox, oy } = burn.axes;
      const vx = plan.pro * fx + plan.out * ox, vy = plan.pro * fy + plan.out * oy;
      const size = Math.hypot(vx, vy);
      const reach = size * scene.pxPerKms;
      if (size > 0) arrowTo(x, y, x + (vx / size) * reach, y - (vy / size) * reach, chosen ? '#7ee0a8' : 'rgba(126,224,168,0.6)');
      disc(x, y, chosen ? 7 : 5, '#7ee0a8');
      g.fillStyle = '#062014';
      g.font = 'bold 9px system-ui, sans-serif';
      g.textAlign = 'center';
      g.fillText(burn.index + 1, x, y + 3);
      g.textAlign = 'start';
      if (chosen) {
        const [kx, ky] = knob(burn);
        ring(kx, ky, 15, '#7ee0a8', [], 2);
        disc(kx, ky, 6, '#7ee0a8');
        label('drag', kx + 17, ky + 4, '#7ee0a8', false, true);
      }
    });

    // the probe, nose along its motion
    const s = at(time);
    const [x, y] = toScreen(s.x, s.y);
    const a = Math.atan2(-s.vy, s.vx);
    // the engine's flame, opposite to the push, just after each burn
    for (const burn of track.burns) {
      const age = time - burn.t;
      const size = Math.hypot(burn.dvx, burn.dvy);
      if (!scene.flare || age < 0 || age > scene.flare || !size) continue;
      const fx = -burn.dvx / size, fy = burn.dvy / size;
      const long = 30 * (1 - age / scene.flare) + 8;
      g.fillStyle = 'rgba(255,150,60,0.9)';
      g.beginPath();
      g.moveTo(x + fx * long, y + fy * long);
      g.lineTo(x - fy * 5, y + fx * 5);
      g.lineTo(x + fy * 5, y - fx * 5);
      g.fill();
    }
    g.save();
    g.translate(x, y);
    g.rotate(a);
    g.fillStyle = '#fff';
    g.beginPath();
    g.moveTo(9, 0);
    g.lineTo(-6, 5);
    g.lineTo(-3, 0);
    g.lineTo(-6, -5);
    g.fill();
    g.restore();

    // a ring that says the probe can be dragged; on the very first flight, words too
    if (scene.grab) {
      ring(x, y, 17, scene.invite ? '#7ee0a8' : 'rgba(126,224,168,0.45)', [4, 4], scene.invite ? 2 : 1.2);
      if (scene.invite) {
        arrowTo(x + 20 * Math.cos(a), y + 20 * Math.sin(a), x + 56 * Math.cos(a), y + 56 * Math.sin(a), '#7ee0a8');
        label('drag me', x + 24, y + 22, '#7ee0a8', false, true);
      }
    }

    if (track.crash) {
      const end = at(track.t[track.n - 1]);
      const [cx, cy] = toScreen(end.x, end.y);
      label('✕ impact', cx + 6, cy + 4, '#ff7d74');
    }
    scaleBar();
  }

  const knownIndex = () => (scene.known < scene.track.t[scene.track.n - 1] ? indexAt(scene.track, scene.known) : scene.track.n - 1);

  /** A guessed direction, as a point on that body's circle now. */
  function spotPlace({ body, angle }) {
    const b = scene.sys.bodies[body];
    const [x, y] = placeOf(b.parent, scene.time);
    return [x + b.a * Math.cos(angle), y + b.a * Math.sin(angle)];
  }

  /** Planets with a face, once they are big enough to have one. */
  function paint(b, x, y, r) {
    disc(x, y, r, b.color ?? '#b9c2d8');
    if (b.id === 'station') {
      g.fillStyle = '#8fb4ff';
      g.fillRect(x - 10, y - 2, 6, 4);
      g.fillRect(x + 4, y - 2, 6, 4);
      return;
    }
    if (r < 5) return;
    g.save();
    g.beginPath();
    g.arc(x, y, r, 0, 2 * Math.PI);
    g.clip();
    const blob = (dx, dy, rx, ry, color) => {
      g.fillStyle = color;
      g.beginPath();
      g.ellipse(x + dx * r, y + dy * r, rx * r, ry * r, 0.4, 0, 2 * Math.PI);
      g.fill();
    };
    if (b.id === 'earth') {
      blob(-0.3, -0.25, 0.45, 0.3, '#5fbf72');
      blob(0.35, 0.35, 0.3, 0.45, '#5fbf72');
      blob(0.1, -0.65, 0.5, 0.14, 'rgba(255,255,255,0.75)');
    } else if (b.id === 'moon' || b.id === 'mercury') {
      for (const [dx, dy, s] of [[-0.35, -0.2, 0.25], [0.3, 0.3, 0.3], [0.25, -0.45, 0.16]]) blob(dx, dy, s, s, 'rgba(90,95,110,0.55)');
    } else if (b.id === 'jupiter' || b.id === 'saturn' || b.id === 'venus') {
      for (const dy of [-0.55, -0.1, 0.4]) blob(0, dy, 1.6, 0.13, 'rgba(130,75,40,0.4)');
      if (b.id === 'jupiter') blob(0.3, 0.2, 0.24, 0.16, '#b8503a');
    } else if (b.id === 'mars') {
      blob(-0.2, 0.15, 0.45, 0.28, 'rgba(120,45,30,0.6)');
      blob(0, -0.85, 0.4, 0.2, '#f2f2f2');
    }
    // the side away from the light
    blob(0.75, 0.45, 0.95, 1.2, 'rgba(0,0,20,0.25)');
    g.restore();
    if (b.id === 'saturn') {
      g.strokeStyle = 'rgba(230,207,143,0.9)';
      g.lineWidth = Math.max(1, r * 0.16);
      g.beginPath();
      g.ellipse(x, y, r * 1.8, r * 0.55, -0.35, 0, 2 * Math.PI);
      g.stroke();
    }
  }

  /** Body i at time `then`, placed relative to the frame body now (or then, if the frame is the centre). */
  function placeOfThen(i, then, now) {
    const p = bodyState(scene.sys, i, then);
    const f = bodyState(scene.sys, frameIndex(), then);
    return [p.x - f.x, p.y - f.y];
  }

  function keep(ghost) {
    const points = seen(ghost.track);
    ghost.seen.set(frameId, points);
    return points;
  }

  function arrowTo(ax, ay, bx, by, color) {
    const a = Math.atan2(by - ay, bx - ax);
    g.strokeStyle = g.fillStyle = color;
    g.lineWidth = 2.5;
    g.beginPath();
    g.moveTo(ax, ay);
    g.lineTo(bx, by);
    g.stroke();
    g.beginPath();
    g.moveTo(bx + 6 * Math.cos(a), by + 6 * Math.sin(a));
    g.lineTo(bx - 5 * Math.cos(a - 0.5), by - 5 * Math.sin(a - 0.5));
    g.lineTo(bx - 5 * Math.cos(a + 0.5), by - 5 * Math.sin(a + 0.5));
    g.fill();
  }

  // The knob sits just beyond the tip of the burn's arrow (ahead, while it is nothing).
  function knob(burn) {
    const p = at(burn.t);
    const [x, y] = toScreen(p.x, p.y);
    const plan = scene.plan[burn.index];
    const { fx, fy, ox, oy } = burn.axes;
    const vx = plan.pro * fx + plan.out * ox, vy = plan.pro * fy + plan.out * oy;
    const size = Math.hypot(vx, vy);
    const reach = size * scene.pxPerKms + HANDLE_GAP;
    return [x + (size ? vx / size : fx) * reach, y - (size ? vy / size : fy) * reach];
  }

  function scaleBar() {
    const want = 90 / view.scale;
    const unit = 10 ** Math.floor(Math.log10(want));
    const size = [5, 2, 1].map((m) => m * unit).find((v) => v <= want) ?? unit;
    const px = size * view.scale;
    g.strokeStyle = '#8f9bb3';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(10, H - 8);
    g.lineTo(10 + px, H - 8);
    g.stroke();
    label(size >= 1e6 ? `${(size / 1e6).toLocaleString('en-US')} million km` : `${size.toLocaleString('en-US')} km`, 10, H - 13, '#8f9bb3');
  }

  const redraw = () => (waiting ||= requestAnimationFrame(draw));

  // ---- touch and mouse ----
  const fingers = new Map();
  let drag = null; // { kind: 'pan'|'knob', burn, axes, origin, moved }

  const point = (e) => {
    const box = canvas.getBoundingClientRect();
    return [e.clientX - box.left, e.clientY - box.top];
  };

  function zoom(factor, sx = W / 2, sy = H / 2) {
    autoReach = null;
    const x = view.x + (sx - W / 2) / view.scale, y = view.y - (sy - H / 2) / view.scale;
    view.scale = Math.min(0.05, Math.max(2e-8, view.scale * factor));
    view.x = x - (sx - W / 2) / view.scale;
    view.y = y + (sy - H / 2) / view.scale;
    redraw();
  }

  canvas.addEventListener('pointerdown', (e) => {
    if (!scene) return;
    canvas.setPointerCapture(e.pointerId);
    const p = point(e);
    fingers.set(e.pointerId, p);
    if (fingers.size > 1) {
      drag = null;
      return;
    }
    const near = (q, r) => Math.hypot(q[0] - p[0], q[1] - p[1]) < r;
    const chosen = scene.track.burns.find((b) => b.index === scene.selected && b.t <= scene.known);
    if (chosen && near(knob(chosen), 26)) {
      const c = at(chosen.t);
      const [x, y] = toScreen(c.x, c.y);
      const k = knob(chosen);
      // keep the offset between finger and knob, so nothing jumps on touch
      drag = { kind: 'knob', burn: chosen.index, axes: chosen.axes, origin: [x, y], grab: [k[0] - p[0], k[1] - p[1]] };
      return;
    }
    // a burn's own dot can be slid along the path to change when it happens
    const dot = scene.track.burns.find((b) => {
      const q = at(b.t);
      return b.t <= scene.known && near(toScreen(q.x, q.y), 18);
    });
    if (dot) {
      drag = { kind: 'slide', index: dot.index, start: p, last: p, moved: 0, guide: null };
      return;
    }
    const s = at(scene.time);
    if (scene.grab && near(toScreen(s.x, s.y), 34)) {
      // not a burn until the finger moves: a plain tap still picks the moment
      drag = { kind: 'probe', start: p, last: p, moved: 0, burn: null };
      return;
    }
    drag = { kind: 'pan', start: p, last: p, moved: 0 };
  });

  canvas.addEventListener('pointermove', (e) => {
    if (!fingers.has(e.pointerId)) return;
    const p = point(e);
    if (fingers.size === 2) {
      const [a, b] = [...fingers.values()];
      fingers.set(e.pointerId, p);
      const [c, d] = [...fingers.values()];
      const before = Math.hypot(a[0] - b[0], a[1] - b[1]), after = Math.hypot(c[0] - d[0], c[1] - d[1]);
      view.x -= (c[0] + d[0] - a[0] - b[0]) / 2 / view.scale;
      view.y += (c[1] + d[1] - a[1] - b[1]) / 2 / view.scale;
      autoReach = null;
      if (before > 10) zoom(after / before, (c[0] + d[0]) / 2, (c[1] + d[1]) / 2);
      return;
    }
    fingers.set(e.pointerId, p);
    if (drag?.kind === 'slide') {
      drag.moved = Math.max(drag.moved, Math.hypot(p[0] - drag.start[0], p[1] - drag.start[1]));
      if (drag.moved < 8) return;
      drag.guide ??= onSlideStart(drag.index);
      const t = timeAt(drag.guide.track, seen(drag.guide.track), p, 60, drag.guide.until);
      if (t !== null) onSlide(drag.index, t);
    } else if (drag?.kind === 'probe') {
      drag.moved = Math.hypot(p[0] - drag.start[0], p[1] - drag.start[1]);
      if (!drag.burn) {
        if (drag.moved < 8) return;
        drag.burn = onGrab();
        if (!drag.burn) {
          drag = { kind: 'pan', start: drag.start, last: p, moved: 8 };
          return;
        }
      }
      const { index, axes: { fx, fy, ox, oy }, pro, out } = drag.burn;
      const dx = (p[0] - drag.start[0]) / scene.pxPerKms, dy = -(p[1] - drag.start[1]) / scene.pxPerKms;
      onBurn(index, { pro: pro + dx * fx + dy * fy, out: out + dx * ox + dy * oy });
    } else if (drag?.kind === 'knob') {
      const { fx, fy, ox, oy } = drag.axes;
      let dx = p[0] + drag.grab[0] - drag.origin[0], dy = -(p[1] + drag.grab[1] - drag.origin[1]);
      const reach = Math.hypot(dx, dy);
      const size = Math.max(0, reach - HANDLE_GAP) / scene.pxPerKms;
      dx *= size / (reach || 1);
      dy *= size / (reach || 1);
      onBurn(drag.burn, { pro: dx * fx + dy * fy, out: dx * ox + dy * oy });
    } else if (drag?.kind === 'pan') {
      drag.moved += Math.hypot(p[0] - drag.last[0], p[1] - drag.last[1]);
      if (drag.moved >= 8) autoReach = null;
      view.x -= (p[0] - drag.last[0]) / view.scale;
      view.y += (p[1] - drag.last[1]) / view.scale;
      drag.last = p;
      redraw();
    }
  });

  const lift = (e) => {
    if (!fingers.delete(e.pointerId)) return;
    if (drag?.kind === 'slide' && drag.guide) onSlideEnd();
    else if (e.type === 'pointerup' && (drag?.kind === 'pan' || drag?.kind === 'slide' || (drag?.kind === 'probe' && !drag.burn)) && drag.moved < 8) tap(drag.start);
    drag = null;
  };
  canvas.addEventListener('pointerup', lift);
  canvas.addEventListener('pointercancel', lift);

  /**
   * The moment on a path nearest a point of the screen, within `reach` pixels.
   * A path that goes round many times passes a spot again and again: take the
   * first time it does.
   */
  function timeAt(track, points, [sx, sy], reach, until = Infinity) {
    const found = [];
    let best = reach;
    for (let k = 0; k + 1 < track.n && track.t[k] < until; k++) {
      const [ax, ay] = toScreen(points[2 * k], points[2 * k + 1]);
      const [bx, by] = toScreen(points[2 * k + 2], points[2 * k + 3]);
      const dx = bx - ax, dy = by - ay;
      const u = Math.min(1, Math.max(0, ((sx - ax) * dx + (sy - ay) * dy) / (dx * dx + dy * dy || 1)));
      const d = Math.hypot(ax + u * dx - sx, ay + u * dy - sy);
      if (d < best + 4) {
        found.push([d, track.t[k] + u * (track.t[k + 1] - track.t[k]), k]);
        best = Math.min(best, d);
      }
    }
    const good = found.filter(([d]) => d < best + 4);
    if (!good.length) return null;
    // the closest point of that first pass, not merely where it came into reach
    let pick = good[0];
    for (let i = 1; i < good.length && good[i][2] === good[i - 1][2] + 1; i++) if (good[i][0] < pick[0]) pick = good[i];
    return pick[1];
  }

  /** A tap picks a burn, a guess, or the moment on the path under the finger. */
  function tap([sx, sy]) {
    for (const burn of scene.track.burns) {
      const p = at(burn.t);
      const [x, y] = toScreen(p.x, p.y);
      if (burn.t <= scene.known && Math.hypot(x - sx, y - sy) < 18) return onSelect(burn.index);
    }
    if (scene.pick >= 0) {
      const b = scene.sys.bodies[scene.pick];
      const [hx, hy] = toScreen(...placeOf(b.parent, scene.time));
      if (Math.abs(Math.hypot(sx - hx, sy - hy) - b.a * view.scale) < 28) return onPick(Math.atan2(hy - sy, sx - hx));
    }
    const when = timeAt(scene.track, path, [sx, sy], 22, scene.known);
    if (when !== null) onTime(when);
  }

  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    zoom(Math.exp(-e.deltaY * 0.0015), ...point(e));
  }, { passive: false });

  // unfolding a phone or turning it: fit again unless you had chosen a view
  new ResizeObserver(() => {
    if (scene && autoReach !== null) api.fit(autoReach);
    else redraw();
  }).observe(canvas);

  const api = {
    set(next) {
      scene = next;
      redraw();
    },
    zoom,
    /** Show `reach` km either side of the frame body. */
    focus(reach) {
      autoReach = null;
      view.x = view.y = 0;
      view.scale = Math.min(canvas.clientWidth, canvas.clientHeight) / (2 * reach);
      redraw();
    },
    /** Look from body `id` (null = the centre of the system). */
    frame(id) {
      frameId = id;
      autoReach = null;
      view.x = view.y = 0;
      redraw();
    },
    get frameId() {
      return frameId;
    },
    /** Frame the whole flight, plus anything within `reach` km of the middle. */
    fit(reach = 0) {
      autoReach = reach;
      W = canvas.clientWidth || W;
      H = canvas.clientHeight || H;
      const points = seen(scene.track);
      let x0 = -reach, x1 = reach, y0 = -reach, y1 = reach;
      // only what may be seen: the zoom must not give the rest away
      for (let k = 0; k <= 2 * knownIndex(); k += 2) {
        x0 = Math.min(x0, points[k]);
        x1 = Math.max(x1, points[k]);
        y0 = Math.min(y0, points[k + 1]);
        y1 = Math.max(y1, points[k + 1]);
      }
      // leave room for the view buttons (top), zoom buttons (right) and readout (bottom)
      const top = 46, right = 50, bottom = 46, left = 8;
      view.scale = 0.94 * Math.min((W - left - right) / (x1 - x0 || 1), (H - top - bottom) / (y1 - y0 || 1));
      const centre = () => {
        view.x = (x0 + x1) / 2 - (left - right) / 2 / view.scale;
        view.y = (y0 + y1) / 2 + (top - bottom) / 2 / view.scale;
      };
      centre();
      // the burn knob sticks out past its arrow: draw back until it can be reached
      const chosen = scene.track.burns.find((b) => b.index === scene.selected);
      for (let i = 0; chosen && i < 1; i++) {
        const [kx, ky] = knob(chosen);
        if (kx > 18 && kx < W - right - 12 && ky > top + 14 && ky < H - 18) break;
        view.scale *= 0.85;
        centre();
      }
      redraw();
    },
    /** Zoom to a patch of `reach` km around a moment on the path. */
    look(t, reach) {
      autoReach = null;
      const p = at(t);
      view.x = p.x;
      view.y = p.y;
      view.scale = Math.min(canvas.clientWidth, canvas.clientHeight) / (2 * reach);
      redraw();
    },
    redraw,
  };
  return api;
}
