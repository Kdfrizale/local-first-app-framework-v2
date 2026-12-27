// The player's own bench, read back to them: the sum behind what they just built.
// Distances are between the middles of the parts, so sums with thick glass are "about".
import { labelOf } from './catalog.js';
import { arrivalOf } from './analyze.js';

const r = (v) => Math.round(v);
const x1 = (v) => (Math.abs(v) < 10 ? Number(v.toFixed(1)) : r(v));

/** Lenses along the axis, in the order light meets them. */
const train = (parts) => parts.filter((p) => p.type === 'lens' && (p.a ?? 0) % 180 === 0 && Math.abs(p.y) < 5).sort((a, b) => a.x - b.x);

export function yours(challenge, parts, m) {
  const lenses = train(parts);
  const stop = parts.find((p) => p.type === 'stop');
  const stopped = stop && stop.open < 45 ? ` Your stop, open ${r(stop.open)} mm, cut off the outer rays, which are the worst focused.` : '';
  const [first] = lenses;
  const last = lenses.at(-1);
  if (challenge.id === 'star-spot') {
    const screen = parts.find((p) => p.type === 'screen');
    if (lenses.length !== 1) return null;
    return `Your ${labelOf(first)} lens sits ${r(screen.x - first.x)} mm in front of the screen. Its focal length is ${r(first.f)} mm: the same, give or take the thickness of the glass.`;
  }
  if (challenge.id === 'projector') {
    const object = parts.find((p) => p.type === 'object');
    const screen = parts.find((p) => p.type === 'screen');
    if (lenses.length === 2) return `Two lenses made two pictures in a row. Each one turns the picture over, so it arrived the right way up.${stopped}`;
    if (lenses.length !== 1) return null;
    const near = first.x - object.x;
    const far = screen.x - first.x;
    return `Your lens: ${r(near)} mm from the slide, ${r(far)} mm from the screen. 1/${r(near)} + 1/${r(far)} = 1/${r(1 / (1 / near + 1 / far))}, about its focal length of ${r(first.f)}. Size: ${r(far)} ÷ ${r(near)} = ${(far / near).toFixed(1)}×.${stopped}`;
  }
  if (challenge.id === 'magnifier') {
    if (!m.eye || !first) return null;
    return `250 mm (a comfortable reading distance) ÷ your lens’s ${r(first.f)} mm = ${x1(250 / first.f)}×. You measured ${x1(Math.abs(m.eye.mag))}×: that sum is a rule of thumb for a relaxed eye, and holding closer adds some.`;
  }
  const eye = parts.find((p) => p.type === 'eye');
  if (!m.eye || !eye || lenses.length < 2) return null;
  if (['kepler', 'exam-six', 'galileo', 'exam-five'].includes(challenge.id) && lenses.length === 2) {
    const hollow = last.f < 0;
    const sum = first.f + last.f; // a hollow eyepiece has a negative length
    return `Front ${r(first.f)} ÷ eyepiece ${r(Math.abs(last.f))} = ${x1(first.f / Math.abs(last.f))}× (you measured ${x1(Math.abs(m.eye.mag))}×). `
      + `Spacing: ${r(first.f)} ${hollow ? '−' : '+'} ${r(Math.abs(last.f))} = ${r(sum)} mm; yours is ${r(last.x - first.x)} mm.`;
  }
  if (challenge.id === 'erector' && lenses.length >= 3) {
    return `Front ${r(first.f)} ÷ eyepiece ${r(Math.abs(last.f))} = ${x1(first.f / Math.abs(last.f))}× (you measured ${x1(Math.abs(m.eye.mag))}×). The lens between them only turns the picture back over.`;
  }
  return null;
}

const name = (p) => (p.type === 'lens' ? `${labelOf(p)} lens` : p.type === 'eye' ? 'eye' : p.name.toLowerCase());

/**
 * The first fault in the light's path, worded from what the traced rays do.
 * Checked in order: a part off the line, the eye in the way, a lens that cannot
 * work at all, then where the light comes together. Null when none of these.
 */
export function diagnose(challenge, scene, m) {
  const { parts } = scene;
  const glass = parts.filter((p) => p.type === 'lens' || p.type === 'curved');
  const eye = parts.find((p) => p.type === 'eye');
  const screen = parts.find((p) => p.type === 'screen');
  const object = scene.sky === 'object' ? parts.find((p) => p.type === 'object') : null;
  const straight = !['periscope', 'newton', 'pocket'].includes(challenge.id);
  if (straight) {
    const off = parts.find((p) => !p.fixed && (p.type === 'lens' || p.type === 'eye') && Math.abs(p.y) > 3);
    if (off) return `Your ${name(off)} sits ${r(Math.abs(off.y))} mm ${off.y > 0 ? 'above' : 'below'} the dashed line. Bring it back onto the line.`;
    if (eye && !eye.fixed && glass.some((p) => p.x > eye.x)) return 'Your eye is in front of a lens. Look from behind the last one.';
  }
  if (screen && object && glass.length === 1) {
    const room = r(screen.x - object.x);
    const needs = r(4 * glass[0].f);
    if (needs > room) return `This lens needs at least 4 × ${r(glass[0].f)} = ${needs} mm from slide to screen to focus. There are ${room}.`;
    const s = m.screen;
    const near = s && Math.abs(arrivalOf(scene)?.beyond ?? Infinity) < 25;
    if (near && Math.abs(s.mag) < 2) return `Sharp, or nearly, but only ${Math.abs(s.mag).toFixed(1)}×. This lens has a second sharp spot. Where would the picture have further to grow?`;
  }
  if (screen) {
    if (!m.screen) return glass.some((p) => p.x > screen.x) ? 'The lens is behind the screen. Light has to pass through it first.' : 'No light through the lens lands on the screen.';
    const light = arrivalOf(scene);
    if (!light) return 'Most of the light misses the screen.';
    const off = r(Math.abs(light.beyond));
    if (light.beyond < 0 && screen.x + light.beyond < Math.max(...glass.map((p) => p.x))) return 'After the lens the light is still spreading, so it never comes together. Which way would make it close up?';
    if (off < (object ? 25 : 3)) return 'The rays meet at the screen, but not all at one point: the outer ones cross early.';
    return light.beyond < 0 ? `The light comes together ${off} mm in front of the screen. What would move that point?` : `The light would come together ${off} mm past the screen. What would move that point?`;
  }
  if (!eye) return null;
  if (!m.eye) return challenge.id === 'periscope' ? 'No light reaches your eye. Use the mirrors to bring it over the wall.' : 'No light reaches your eye. Is it behind the last piece, facing it?';
  const light = arrivalOf(scene);
  if (!light) return null;
  if (light.bend < -0.6) return `Light is still closing in at your eye: it would cross ${r(-1000 / light.bend)} mm behind it. An eye can only focus light that is parallel or gently spreading.`;
  if (light.bend > (object ? 4.3 : 1.3)) return `Light reaches your eye spreading from a point only ${r(1000 / light.bend)} mm in front of it, too close to focus.`;
  if (m.eye.blur > 60) return 'The light reaching your eye does not make one picture. Which part is in the wrong place?';
  return null;
}
