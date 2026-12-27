// What a pass by a planet or moon did to the probe, and the picture that shows
// why: the speed past the planet only turns, but added to the planet's own
// speed it comes out longer or shorter.
import { bodyState } from './physics.js';

const len = (v) => Math.hypot(v.x, v.y);
const add = (a, b) => ({ x: a.x + b.x, y: a.y + b.y });

/** One report per pass, in order. Speeds are km/s, the turn is in degrees. */
export function flybys(sys, track) {
  return track.visits
    .filter((v) => !v.bornInside)
    .map((v) => {
      const i = sys.bodies.findIndex((b) => b.id === v.body);
      const body = sys.bodies[i];
      const host = body.parent < 0 ? sys.center : sys.bodies[body.parent];
      // the planet's speed around its host, not around the centre
      const hostVel = (t) => (body.parent < 0 ? { x: 0, y: 0 } : ((s) => ({ x: s.vx, y: s.vy }))(bodyState(sys, body.parent, t)));
      const planet = (t) => {
        const s = bodyState(sys, i, t), o = hostVel(t);
        return { x: s.vx - o.x, y: s.vy - o.y };
      };
      const inRel = { x: v.enter.vx, y: v.enter.vy };
      const report = {
        body, host, t: v.t,
        altitude: v.d - body.radius,
        hit: track.crash?.body === v.body,
        inRel,
        planet: planet(v.t),
        speedIn: len(inRel),
        hostIn: len(add(planet(v.enter.t), inRel)),
        done: !!v.exit,
      };
      if (v.exit) {
        const outRel = { x: v.exit.vx, y: v.exit.vy };
        const turn = Math.atan2(inRel.x * outRel.y - inRel.y * outRel.x, inRel.x * outRel.x + inRel.y * outRel.y);
        Object.assign(report, {
          outRel,
          speedOut: len(outRel),
          hostOut: len(add(planet(v.exit.t), outRel)),
          turn: (Math.abs(turn) * 180) / Math.PI,
        });
      }
      return report;
    });
}

/** Draw the arrows for one pass onto a canvas. */
export function drawTriangle(canvas, report) {
  const ratio = window.devicePixelRatio || 1;
  const W = canvas.clientWidth || 300, H = canvas.clientHeight || 170;
  canvas.width = W * ratio;
  canvas.height = H * ratio;
  const g = canvas.getContext('2d');
  g.scale(ratio, ratio);

  const { planet, inRel, outRel } = report;
  const tip = planet;
  const ends = [{ x: 0, y: 0 }, tip, add(tip, inRel), ...(outRel ? [add(tip, outRel)] : [])];
  const radius = len(inRel);
  const xs = [...ends.map((p) => p.x), tip.x - radius, tip.x + radius];
  const ys = [...ends.map((p) => p.y), tip.y - radius, tip.y + radius];
  const box = { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
  const scale = Math.min((W - 24) / (box.x1 - box.x0 || 1), (H - 24) / (box.y1 - box.y0 || 1));
  const at = (p) => [W / 2 + (p.x - (box.x0 + box.x1) / 2) * scale, H / 2 - (p.y - (box.y0 + box.y1) / 2) * scale];

  const arrow = (from, to, color, width = 2.5, dash = []) => {
    const [ax, ay] = at(from), [bx, by] = at(to);
    const a = Math.atan2(by - ay, bx - ax);
    g.strokeStyle = g.fillStyle = color;
    g.lineWidth = width;
    g.setLineDash(dash);
    g.beginPath();
    g.moveTo(ax, ay);
    g.lineTo(bx - 5 * Math.cos(a), by - 5 * Math.sin(a));
    g.stroke();
    g.setLineDash([]);
    g.beginPath();
    g.moveTo(bx, by);
    g.lineTo(bx - 9 * Math.cos(a - 0.42), by - 9 * Math.sin(a - 0.42));
    g.lineTo(bx - 9 * Math.cos(a + 0.42), by - 9 * Math.sin(a + 0.42));
    g.fill();
  };

  // every speed the pass could leave you with lies on this circle
  g.strokeStyle = 'rgba(255,255,255,0.16)';
  g.lineWidth = 1;
  g.beginPath();
  g.arc(...at(tip), radius * scale, 0, 2 * Math.PI);
  g.stroke();

  const origin = { x: 0, y: 0 };
  arrow(origin, tip, report.body.color);
  arrow(tip, add(tip, inRel), '#8f9bb3', 2);
  arrow(origin, add(tip, inRel), '#5fb2ff', 2, [5, 4]);
  if (outRel) {
    arrow(tip, add(tip, outRel), '#f2f5ff', 2);
    arrow(origin, add(tip, outRel), '#ffb547', 3);
  }
}
