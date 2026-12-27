// Flight under gravity, in two dimensions.
//
// Planets and moons move on fixed circles ("on rails"): their positions are exact
// functions of time. The probe has no mass of its own and feels the pull of every
// body at once, integrated numerically. Flybys, slingshots and capture all come
// out of that; nothing is scripted.
//
// Coordinates are centred on the system's central body. That body is itself
// tugged about by its planets, so each pull has a matching "the centre moved too"
// term (the indirect term below).

export const DAY = 86_400;

// A flight that starts "beside" a planet has already paid to escape it, so that
// planet's pull is left out nearby and eased back in between these two distances
// (in spheres of influence). Once beyond the outer one it counts for good, which
// is what lets a later flyby of home work.
const EASE_FROM = 4, EASE_TO = 12;
const ease = (d, soi) => {
  const u = Math.min(1, Math.max(0, (d / soi - EASE_FROM) / (EASE_TO - EASE_FROM)));
  return u * u * (3 - 2 * u);
};

/**
 * spec = { center: {id,mu,radius,air}, bodies: [{id,mu,radius,air,a,phase,dir,parent}] }
 * `phase` is the starting angle in degrees, `dir` 1 (anticlockwise) or -1.
 * A body whose parent is the centre (or has none) circles the centre; parents
 * must be listed before their moons.
 */
export function makeSystem(spec) {
  const center = { air: 0, ...spec.center };
  const bodies = [];
  for (const b of spec.bodies) {
    const parent = b.parent && b.parent !== center.id ? bodies.findIndex((p) => p.id === b.parent) : -1;
    if (b.parent && b.parent !== center.id && parent < 0) throw new Error(`${b.id}: list its parent "${b.parent}" first`);
    const host = parent < 0 ? center : bodies[parent];
    bodies.push({
      air: 0,
      ...b,
      parent,
      dir: b.dir ?? 1,
      angle0: ((b.phase ?? 0) * Math.PI) / 180,
      omega: (b.dir ?? 1) * Math.sqrt((host.mu + b.mu) / b.a ** 3),
      // Sphere of influence: inside it the body, not its parent, shapes the path.
      soi: b.a * (b.mu / host.mu) ** 0.4,
    });
  }
  return { center, bodies };
}

/** Position and velocity of body `i` (-1 is the centre) at time t, in seconds. */
export function bodyState(sys, i, t) {
  let x = 0, y = 0, vx = 0, vy = 0;
  while (i >= 0) {
    const b = sys.bodies[i];
    const th = b.angle0 + b.omega * t;
    const c = Math.cos(th), s = Math.sin(th);
    x += b.a * c;
    y += b.a * s;
    vx -= b.a * b.omega * s;
    vy += b.a * b.omega * c;
    i = b.parent;
  }
  return { x, y, vx, vy };
}

/** Every body's position at time t, written into `out` as x0,y0,x1,y1,… */
function positions(sys, t, out) {
  const { bodies } = sys;
  for (let i = 0; i < bodies.length; i++) {
    const b = bodies[i];
    const th = b.angle0 + b.omega * t;
    out[2 * i] = b.a * Math.cos(th) + (b.parent < 0 ? 0 : out[2 * b.parent]);
    out[2 * i + 1] = b.a * Math.sin(th) + (b.parent < 0 ? 0 : out[2 * b.parent + 1]);
  }
  return out;
}

function accel(sys, pos, x, y, home, out) {
  const r2 = x * x + y * y;
  let k = -sys.center.mu / (r2 * Math.sqrt(r2));
  let ax = k * x, ay = k * y;
  const { bodies } = sys;
  for (let i = 0; i < bodies.length; i++) {
    const bx = pos[2 * i], by = pos[2 * i + 1];
    const mu = bodies[i].mu;
    const dx = bx - x, dy = by - y;
    const d2 = dx * dx + dy * dy;
    const weight = i === home ? ease(Math.sqrt(d2), bodies[i].soi) : 1;
    if (weight > 0) {
      k = (weight * mu) / (d2 * Math.sqrt(d2));
      ax += k * dx;
      ay += k * dy;
    }
    const b2 = bx * bx + by * by;
    k = mu / (b2 * Math.sqrt(b2));
    ax -= k * bx;
    ay -= k * by;
  }
  out[0] = ax;
  out[1] = ay;
}

/** The body whose sphere of influence holds (x,y): the smallest one wins. -1 is the centre. */
export function dominantBody(sys, t, x, y, ignore = -1) {
  let best = -1, size = Infinity;
  sys.bodies.forEach((b, i) => {
    if (i === ignore) return;
    const p = bodyState(sys, i, t);
    if ((p.x - x) ** 2 + (p.y - y) ** 2 < b.soi ** 2 && b.soi < size) {
      best = i;
      size = b.soi;
    }
  });
  return best;
}

/**
 * The two directions a burn is measured in, relative to body `i`:
 * forward (along the motion) and outward (square to it, away from the body).
 */
export function burnAxes(sys, i, t, s) {
  const b = bodyState(sys, i, t);
  const rx = s.x - b.x, ry = s.y - b.y, vx = s.vx - b.vx, vy = s.vy - b.vy;
  const v = Math.hypot(vx, vy) || 1;
  const turn = rx * vy - ry * vx < 0 ? -1 : 1;
  const fx = vx / v, fy = vy / v;
  return { fx, fy, ox: turn * fy, oy: -turn * fx };
}

/** Where a flight begins. */
export function startState(sys, start) {
  const i = start.body === sys.center.id ? -1 : sys.bodies.findIndex((b) => b.id === start.body);
  if (i < 0 && start.body !== sys.center.id) throw new Error(`No body called ${start.body}`);
  const body = i < 0 ? sys.center : sys.bodies[i];
  const p = bodyState(sys, i, 0);
  if (start.type === 'with') {
    // Already free of the planet and drifting beside it: its pull is left out
    // until the probe has gone beyond its sphere of influence once.
    return { x: p.x, y: p.y, vx: p.vx, vy: p.vy, ignore: i };
  }
  const r = body.radius + start.altitude;
  const th = ((start.angle ?? 0) * Math.PI) / 180;
  const dir = start.dir ?? 1;
  const v = Math.sqrt(body.mu / r) * dir;
  return { x: p.x + r * Math.cos(th), y: p.y + r * Math.sin(th), vx: p.vx - v * Math.sin(th), vy: p.vy + v * Math.cos(th), ignore: -1 };
}

/** Time to close a step on: small near anything heavy or fast-approaching. */
function stepSize(sys, pos, t, x, y, vx, vy, ignore, eta, bodyVel) {
  const r = Math.hypot(x, y);
  let h = Math.min(Math.sqrt(r ** 3 / sys.center.mu), r / Math.hypot(vx, vy));
  for (let i = 0; i < sys.bodies.length; i++) {
    if (i === ignore) continue;
    const d = Math.hypot(pos[2 * i] - x, pos[2 * i + 1] - y);
    const rel = Math.hypot(vx - bodyVel[2 * i], vy - bodyVel[2 * i + 1]);
    h = Math.min(h, Math.sqrt(d ** 3 / sys.bodies[i].mu), d / rel);
  }
  return h * eta;
}

function velocities(sys, pos, out) {
  for (let i = 0; i < sys.bodies.length; i++) {
    const b = sys.bodies[i];
    const px = b.parent < 0 ? 0 : pos[2 * b.parent], py = b.parent < 0 ? 0 : pos[2 * b.parent + 1];
    out[2 * i] = -(pos[2 * i + 1] - py) * b.omega + (b.parent < 0 ? 0 : out[2 * b.parent]);
    out[2 * i + 1] = (pos[2 * i] - px) * b.omega + (b.parent < 0 ? 0 : out[2 * b.parent + 1]);
  }
}

/**
 * Fly the plan.
 *   start  { type: 'orbit'|'with', body, altitude, angle, dir }
 *   burns  [{ day, pro, out }]  km/s forward and outward, relative to whatever
 *          body holds the probe at that moment
 *   days   how long to fly
 * Returns the track as typed arrays plus what happened along the way.
 */
export function simulate(sys, { start, burns = [], days, eta = 0.03, maxSteps = 250_000 }) {
  const n = sys.bodies.length;
  const p0 = new Float64Array(2 * n), pm = new Float64Array(2 * n), p1 = new Float64Array(2 * n);
  const bv = new Float64Array(2 * n);
  const k1 = [0, 0], k2 = [0, 0], k3 = [0, 0], k4 = [0, 0];
  let end = days * DAY;
  let settled = false;
  const queue = burns.map((b, index) => ({ ...b, index, at: b.day * DAY })).filter((b) => b.at >= 0 && b.at <= end).sort((a, b) => a.at - b.at || a.index - b.index);

  let { x, y, vx, vy, ignore } = startState(sys, start);
  const home = ignore;
  let t = 0;
  let cap = 4096;
  let T = new Float64Array(cap), X = new Float64Array(cap), Y = new Float64Array(cap), VX = new Float64Array(cap), VY = new Float64Array(cap);
  let count = 0;
  const push = () => {
    if (count === cap) {
      cap *= 2;
      [T, X, Y, VX, VY] = [T, X, Y, VX, VY].map((a) => {
        const bigger = new Float64Array(cap);
        bigger.set(a);
        return bigger;
      });
    }
    T[count] = t; X[count] = x; Y[count] = y; VX[count] = vx; VY[count] = vy;
    count++;
  };

  // One open "visit" per body, from entering its sphere of influence to leaving.
  const visits = [];
  const open = new Array(n).fill(null);
  // Closest distance ever to each body and to the centre.
  const nearest = sys.bodies.map(() => ({ d: Infinity, t: 0 }));
  let rMax = { d: 0, t: 0 }, rMin = { d: Infinity, t: 0 };
  const done = [];
  let crash = null;
  let stopped = null;
  let next = 0;
  positions(sys, 0, p0);

  const fire = () => {
    while (next < queue.length && queue[next].at <= t + 1e-6) {
      const b = queue[next++];
      const frame = dominantBody(sys, t, x, y, ignore);
      const ax = burnAxes(sys, frame, t, { x, y, vx, vy });
      const pro = b.pro || 0, out = b.out || 0;
      const dvx = pro * ax.fx + out * ax.ox, dvy = pro * ax.fy + out * ax.oy;
      done.push({ index: b.index, t, x, y, vx, vy, dvx, dvy, frame: frame < 0 ? sys.center.id : sys.bodies[frame].id, axes: ax });
      vx += dvx;
      vy += dvy;
    }
  };

  fire();
  push();
  for (let step = 0; t < end - 1e-6; step++) {
    if (step >= maxSteps) {
      stopped = 'too-many-steps';
      break;
    }
    velocities(sys, p0, bv);
    let h = stepSize(sys, p0, t, x, y, vx, vy, ignore, eta, bv);
    h = Math.max(h, 0.5);
    const limit = next < queue.length ? Math.min(end, queue[next].at) : end;
    if (t + h >= limit) h = limit - t;

    positions(sys, t + h / 2, pm);
    positions(sys, t + h, p1);
    accel(sys, p0, x, y, ignore, k1);
    accel(sys, pm, x + (h / 2) * vx, y + (h / 2) * vy, ignore, k2);
    const x2 = x + (h / 2) * vx + (h * h / 4) * k1[0], y2 = y + (h / 2) * vy + (h * h / 4) * k1[1];
    accel(sys, pm, x2, y2, ignore, k3);
    const x3 = x + h * vx + (h * h / 2) * k2[0], y3 = y + h * vy + (h * h / 2) * k2[1];
    accel(sys, p1, x3, y3, ignore, k4);
    const ox = x, oy = y;
    x += h * vx + ((h * h) / 6) * (k1[0] + k2[0] + k3[0]);
    y += h * vy + ((h * h) / 6) * (k1[1] + k2[1] + k3[1]);
    vx += (h / 6) * (k1[0] + 2 * k2[0] + 2 * k3[0] + k4[0]);
    vy += (h / 6) * (k1[1] + 2 * k2[1] + 2 * k3[1] + k4[1]);
    t += h;

    // Watch each body: closest approach (found along the step, not just at its ends).
    for (let i = 0; i < n; i++) {
      const b = sys.bodies[i];
      const ax = ox - p0[2 * i], ay = oy - p0[2 * i + 1];
      const bx = x - p1[2 * i], by = y - p1[2 * i + 1];
      const sx = bx - ax, sy = by - ay;
      const s2 = sx * sx + sy * sy;
      const f = s2 > 0 ? Math.min(1, Math.max(0, -(ax * sx + ay * sy) / s2)) : 1;
      const d = Math.hypot(ax + f * sx, ay + f * sy);
      const when = t - h + f * h;
      if (i !== ignore && d < nearest[i].d) nearest[i] = { d, t: when };
      const inside = Math.hypot(bx, by) < b.soi;
      if (i === ignore) {
        if (Math.hypot(bx, by) > EASE_TO * b.soi) ignore = -1;
        continue;
      }
      let visit = open[i];
      if (!visit && (inside || d < b.soi)) {
        velocities(sys, p1, bv);
        const rel = { t, x: bx, y: by, vx: vx - bv[2 * i], vy: vy - bv[2 * i + 1] };
        visit = open[i] = { body: b.id, enter: rel, exit: null, d: Infinity, t: when, bornInside: step === 0 && Math.hypot(ax, ay) < b.soi };
        visits.push(visit);
      }
      if (visit) {
        if (d < visit.d) {
          visit.d = d;
          visit.t = when;
        }
        if (!inside) {
          velocities(sys, p1, bv);
          visit.exit = { t, x: bx, y: by, vx: vx - bv[2 * i], vy: vy - bv[2 * i + 1] };
          open[i] = null;
        }
      }
      if (!crash && i !== ignore && d < b.radius + b.air) crash = { body: b.id, t: when, d };
    }
    const r = Math.hypot(x, y);
    if (r > rMax.d) rMax = { d: r, t };
    if (r < rMin.d) rMin = { d: r, t };
    if (r < sys.center.radius + sys.center.air && !crash) crash = { body: sys.center.id, t, d: r };

    push();
    if (crash) break;
    p0.set(p1);
    if (next < queue.length && queue[next].at <= t + 1e-6) {
      fire();
      push(); // the same instant again, with the new velocity
    }

    // A probe parked in a tight orbit with nothing left to do would be flown lap
    // after lap for no news. Show thirty more laps and stop.
    if (!settled && next === queue.length && step % 64 === 0) {
      const lap = tightOrbit(sys, t, x, y, vx, vy, ignore);
      if (lap) {
        settled = true;
        end = Math.min(end, t + 30 * lap);
      }
    }
  }

  return {
    n: count,
    t: T.subarray(0, count),
    x: X.subarray(0, count),
    y: Y.subarray(0, count),
    vx: VX.subarray(0, count),
    vy: VY.subarray(0, count),
    burns: done,
    visits,
    nearest: Object.fromEntries(sys.bodies.map((b, i) => [b.id, nearest[i]])),
    far: rMax,
    near: rMin,
    crash,
    stopped,
    settled: settled && end < days * DAY,
    home,
  };
}

/** The period of the probe's orbit if it is too small for anything else to disturb, or 0. */
function tightOrbit(sys, t, x, y, vx, vy, ignore) {
  const i = dominantBody(sys, t, x, y, ignore);
  // Still drifting where it left home: that planet's pull is not on yet.
  if (ignore >= 0) return 0;
  const host = i < 0 ? sys.center : sys.bodies[i];
  const p = bodyState(sys, i, t);
  const o = orbitOf(host.mu, x - p.x, y - p.y, vx - p.vx, vy - p.vy);
  if (!o.bound) return 0;
  const moons = sys.bodies.filter((b) => b.parent === i);
  const room = Math.min(i < 0 ? Infinity : sys.bodies[i].soi / 2, ...moons.map((b) => b.a / 4));
  return o.apo < room && o.peri > host.radius + host.air ? o.period : 0;
}

/** The probe at time t, interpolated from the track. */
export function stateAt(track, t) {
  const { n } = track;
  if (t <= track.t[0]) return { t: track.t[0], x: track.x[0], y: track.y[0], vx: track.vx[0], vy: track.vy[0] };
  if (t >= track.t[n - 1]) return { t: track.t[n - 1], x: track.x[n - 1], y: track.y[n - 1], vx: track.vx[n - 1], vy: track.vy[n - 1] };
  const k = indexAt(track, t);
  const h = track.t[k + 1] - track.t[k];
  const u = (t - track.t[k]) / h;
  // Cubic Hermite: matches position and velocity at both ends of the step.
  const u2 = u * u, u3 = u2 * u;
  const da = (6 * u2 - 6 * u) / h, db = 3 * u2 - 4 * u + 1, dc = -da, dd = 3 * u2 - 2 * u;
  const a = 2 * u3 - 3 * u2 + 1, b = (u3 - 2 * u2 + u) * h, c = -2 * u3 + 3 * u2, d = (u3 - u2) * h;
  return {
    t,
    x: a * track.x[k] + b * track.vx[k] + c * track.x[k + 1] + d * track.vx[k + 1],
    y: a * track.y[k] + b * track.vy[k] + c * track.y[k + 1] + d * track.vy[k + 1],
    // the slope of the same curve, so speed and position agree
    vx: da * track.x[k] + db * track.vx[k] + dc * track.x[k + 1] + dd * track.vx[k + 1],
    vy: da * track.y[k] + db * track.vy[k] + dc * track.y[k + 1] + dd * track.vy[k + 1],
  };
}

/**
 * The moment between t0 and t1 when the probe stops closing on body i (-1 = the
 * centre) or stops drawing away from it: a closest or farthest point. The track
 * is sampled minutes apart or more, so the sample nearest is not good enough to
 * time a burn by.
 */
export function turningPoint(sys, track, i, t0, t1) {
  const closing = (t) => {
    const s = stateAt(track, t), p = bodyState(sys, i, t);
    return (s.x - p.x) * (s.vx - p.vx) + (s.y - p.y) * (s.vy - p.vy) < 0;
  };
  const first = closing(t0);
  if (closing(t1) === first) return (t0 + t1) / 2;
  for (let n = 0; n < 40 && t1 - t0 > 0.5; n++) {
    const mid = (t0 + t1) / 2;
    if (closing(mid) === first) t0 = mid;
    else t1 = mid;
  }
  return (t0 + t1) / 2;
}

/** The last sample at or before t. */
export function indexAt(track, t) {
  let lo = 0, hi = track.n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (track.t[mid] <= t) lo = mid;
    else hi = mid;
  }
  return lo;
}

/**
 * The orbit the probe would follow around one body if nothing else pulled on it
 * ("osculating" orbit). rel = position and velocity relative to that body.
 */
export function orbitOf(mu, x, y, vx, vy) {
  const r = Math.hypot(x, y);
  const v2 = vx * vx + vy * vy;
  const energy = v2 / 2 - mu / r;
  const h = x * vy - y * vx;
  const ex = (v2 - mu / r) * x / mu - ((x * vx + y * vy) / mu) * vx;
  const ey = (v2 - mu / r) * y / mu - ((x * vx + y * vy) / mu) * vy;
  const e = Math.hypot(ex, ey);
  const a = -mu / (2 * energy);
  const bound = energy < 0;
  return {
    energy, e, a, bound,
    peri: (h * h) / mu / (1 + e),
    apo: bound ? a * (1 + e) : Infinity,
    period: bound ? 2 * Math.PI * Math.sqrt(a ** 3 / mu) : Infinity,
  };
}
