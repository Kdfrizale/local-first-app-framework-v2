// The walkthrough: how light works, one idea at a time. Each step has one thing
// to move. Everything shown comes from the same ray tracer as the puzzles, so a
// step is finished only when the traced light does what the step is about.
import { PARTS } from './catalog.js';
import { trace, surfacesOf, lensShape, RAD, EYE_PUPIL } from './optics.js';
import { analyze, NEAR_POINT } from './analyze.js';

const part = (key, x, extra = {}) => ({ ...PARTS[key], key, x, y: 0, a: 0, ...extra });
const lens = (x, f, d = 50) => ({ type: 'lens', name: 'Lens', x, y: 0, a: 0, f, d, glass: 'crown', q: 0 });
const eye = (x) => part('eye', x);

/** The path of one ray as points, traced through `surfaces`. */
const path = (surfaces, x, y, angle, far = 4000) => trace(surfaces, x, y, Math.cos(angle), Math.sin(angle), 'green', { far }).pts;

/** Height of a path where it passes x, or null if it stops short. */
export function heightAt(pts, x) {
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i - 1];
    const [x1, y1] = pts[i];
    if ((x0 - x) * (x1 - x) <= 0 && x1 !== x0) return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
  }
  return null;
}

/** Cut a path off at x (where a sheet of paper or the edge of the step is). */
function until(pts, x) {
  const out = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    if (pts[i][0] > x && pts[i - 1][0] <= x) {
      out.push([x, heightAt([pts[i - 1], pts[i]], x)]);
      break;
    }
    out.push(pts[i]);
  }
  return out;
}

/** Where a ray that came in level, at height h, crosses the middle line again. */
export function focusX(glass, h = 1) {
  const pts = path(surfacesOf([glass]), glass.x - 100, h, 0);
  const [x0, y0] = pts.at(-2);
  const [x1, y1] = pts.at(-1);
  return x0 - (y0 * (x1 - x0)) / (y1 - y0);
}

const starlight = (parts, heights, end) => {
  const surfaces = surfacesOf(parts);
  return heights.map((h) => ({ pts: until(path(surfaces, -20, h, 0), end), tint: 'star' }));
};

// ---- step 1: straight lines ----
export const HOLE = { x: 200, half: 8, target: { x: 360, y: -30, half: 9 }, lampX: 40 };
function lampRays(y) {
  const rays = [];
  // A spread in every forward direction, plus the one aimed through the hole.
  const through = [-5, 0, 5].map((h) => Math.atan2(h - y, HOLE.x - HOLE.lampX));
  for (const angle of [...Array.from({ length: 15 }, (_, i) => (i - 7) * 0.13), ...through]) {
    const at = (x) => y + Math.tan(angle) * (x - HOLE.lampX);
    const passes = Math.abs(at(HOLE.x)) <= HOLE.half;
    const end = passes ? HOLE.target.x : HOLE.x;
    rays.push({ pts: [[HOLE.lampX, y], [end, at(end)]], tint: passes ? 'gold' : 'faint' });
  }
  return rays;
}

// ---- step 2: a slanted face ----
export const WEDGE = { in: 180, out: 222, half: 42, target: { x: 380, y: -22, half: 5 } };
export function wedgeSurfaces(degrees) {
  const a = degrees * RAD;
  const face = (vx, A, front) => ({ kind: 'glass', glass: 'crown', front, part: {}, A, P: [-A[1], A[0]], vx, vy: 0, c: 0, k: 0, h: WEDGE.half / Math.cos(Math.asin(A[1])), inner: 0 });
  return [face(WEDGE.in, [1, 0], true), face(WEDGE.out, [Math.cos(a), Math.sin(a)], false)];
}
const wedgeRay = (degrees) => path(wedgeSurfaces(degrees), 0, 0, 0, 600);

// ---- step 3: why a lens is curved (v is the lens power, 1000 / f) ----
export const BULGE = { x: 130, dot: 330, heights: [-18, -9, 9, 18] };
const bulgeLens = (v) => lens(BULGE.x, 1000 / v, 46);
const meets = (v) => focusX(bulgeLens(v), 9);

// ---- steps 4 and 5: find the focus ----
const FOCUS_X = 120;
const spotOf = (glass, paper) => {
  const surfaces = surfacesOf([glass]);
  return Math.max(...[-18, -12, -6, 6, 12, 18].map((h) => Math.abs(heightAt(path(surfaces, -20, h, 0), paper) ?? 99))) * 2;
};
const focusStep = (f) => {
  const glass = lens(FOCUS_X, f, 46);
  const best = focusX(glass, 9);
  const found = (v) => Math.abs(v - best) <= 4;
  return {
    hand: 'x', range: [150, 400], start: 370,
    view: { x0: 20, x1: 420, y: 46 },
    parts: (v) => [glass, part('screen', v, { d: 72 })],
    rays: (v) => starlight([glass], [-18, -12, -6, 0, 6, 12, 18], v),
    paper: (v) => ({ spot: spotOf(glass, v) }),
    solved: found,
    settle: { at: best, within: 14 },
    status: (v) => {
      if (found(v)) return 'A tiny bright dot.';
      const way = v > best ? 'toward the lens' : 'away from the lens';
      return Math.abs(v - best) <= 16 ? `Almost. A little ${way}.` : `Smeared. Slide the paper ${way}.`;
    },
    marks: (v) => (found(v) ? [[FOCUS_X, v, `${f} mm`]] : []),
    best,
  };
};

// ---- step 6: a picture ----
export const F = { type: 'object', name: 'Glowing F', x: 40, y: 0, h: 26 };
const PICTURE_LENS = lens(240, 100, 30);
const pictureRays = (paper) => {
  const surfaces = surfacesOf([PICTURE_LENS]);
  return [[F.h / 2, 'gold'], [-F.h / 2, 'cyan']].flatMap(([y, tint]) => [-11, 0, 11].map((aim) => (
    { pts: until(path(surfaces, F.x, y, Math.atan2(aim - y, PICTURE_LENS.x - F.x)), paper), tint })));
};
const pictureAt = (paper) => analyze({ sky: 'object', parts: [F, PICTURE_LENS, part('screen', paper, { d: 90 })] }, { samples: 601 }).screen;

// ---- step 7: a magnifier ----
export const STAMP = { type: 'object', name: 'Tiny F', x: 40, y: 0, h: 6 };
const GLASS_50 = (x) => part('L50', x);
const EYE_AT = 170;
/** Where the stamp's light is parallel after a +50 lens: its front focus on the stamp. */
export const MAGNIFY = (() => {
  const shape = lensShape(PARTS.L50);
  return STAMP.x + shape.front + shape.t / 2;
})();
const stampRays = (x) => {
  const surfaces = surfacesOf([GLASS_50(x)]);
  return [[STAMP.h / 2, 'gold'], [-STAMP.h / 2, 'cyan']].flatMap(([y, tint]) => [-9, 0, 9].map((aim) => (
    { pts: until(path(surfaces, STAMP.x, y, Math.atan2(aim - y, x - STAMP.x)), EYE_AT), tint })));
};

/**
 * The same F with no lens, from the same eye. It is nearer than the eye can
 * focus, so each point spreads over a disc: pupil width times the missing focus.
 */
const AWAY = EYE_AT - STAMP.x;
export const UNAIDED = { mag: NEAR_POINT / AWAY, blur: ((EYE_PUPIL * (1 / AWAY - 1 / NEAR_POINT)) / RAD) * 60, fringe: 0 };

// ---- steps 8 to 11: the telescope ----
export const FRONT = { x: 40, f: 300 };
const front = (d = 50, f = FRONT.f) => lens(FRONT.x, f, d);
/** Where the big lens draws its little picture. */
export const pictureX = (f = FRONT.f) => focusX(front(50, f), 3);
export const PICTURE_X = pictureX();
/** Where a magnifier sends the floating picture's light out side by side. */
export const eyepieceAt = (key, f = FRONT.f) => {
  const shape = lensShape(PARTS[key]);
  return pictureX(f) + shape.front + shape.t / 2;
};
const scope = (key, x, f = FRONT.f, d = 50) => [front(d, f), part(key, x), eye(x + (key === 'L100' ? 60 : 40))];
const scopeRays = (parts, heights) => starlight(parts, heights, parts.at(-1).x);
const seen = (parts) => analyze({ sky: 'stars', parts }, { samples: 601 }).eye;
/** The magnifier position that gives the sharpest view, found by looking. */
const sharpestAt = new Map();
export function sharpest(key, f = FRONT.f) {
  const name = `${key} ${f}`;
  if (!sharpestAt.has(name)) {
    const middle = eyepieceAt(key, f);
    let best = { x: middle, blur: Infinity };
    for (let x = middle - 5; x <= middle + 3; x += 0.5) {
      const view = seen(scope(key, x, f));
      if (view && view.blur < best.blur) best = { x, blur: view.blur };
    }
    sharpestAt.set(name, best.x);
  }
  return sharpestAt.get(name);
}
const eyepieceStep = (key, start, range, f = FRONT.f) => {
  const found = (v) => Math.abs(v - sharpest(key, f)) <= 2.5;
  return {
    hand: 'x', range, start,
    focal: { big: f, small: PARTS[key].f },
    view: { x0: 0, x1: 605, y: 40 },
    parts: (v) => scope(key, v, f),
    rays: (v) => scopeRays(scope(key, v, f), [-22, -15, -8, 8, 15, 22]),
    picture: pictureX(f),
    sky: (v) => scope(key, v, f),
    solved: found,
    settle: { at: () => sharpest(key, f), within: 15 },
    status: (v) => {
      if (found(v)) return 'Side by side: sharp.';
      return v > sharpest(key, f) ? 'Closing in. Slide the magnifier toward the tiny picture.' : 'Still spreading. Slide it away from the tiny picture.';
    },
    marks: (v) => (found(v) ? [[FRONT.x, pictureX(f), `${f} mm`], [pictureX(f), v, `${PARTS[key].f} mm`]] : []),
  };
};

/** The last step: choose both lenses, then focus. */
export const BUILD = {
  goal: 6,
  fronts: [{ text: 'Flatter +300', f: 300 }, { text: 'Curvier +100', f: 100 }],
  magnifiers: [{ text: 'Flatter +100', key: 'L100' }, { text: 'Curvier +50', key: 'L50' }],
};
/** What a chosen pair shows: how many times bigger. */
export const builtPower = (f, key) => f / PARTS[key].f;
export function built(f, key) {
  const [start, range] = f === 300 ? (key === 'L100' ? [500, [405, 515]] : [465, [360, 490]]) : (key === 'L100' ? [300, [205, 315]] : [265, [160, 290]]);
  const step = eyepieceStep(key, start, range, f);
  const power = builtPower(f, key);
  return {
    ...step,
    mission: 'Now focus it: slide the magnifier until the rays leave side by side.',
    power,
    status: (v) => {
      if (!step.solved(v)) return step.status(v);
      const sum = `${f} ÷ ${PARTS[key].f} = ${power}×`;
      return power < BUILD.goal ? `Sharp, but ${sum}. You need ${BUILD.goal}×.` : `Sharp: ${sum}.`;
    },
  };
}
/** Before the magnifier goes in, the big lens alone. */
export const bigOnly = (f) => ({
  parts: () => [front(50, f)],
  rays: () => scopeRays([front(50, f), eye(pictureX(f) + 110)], [-22, -15, -8, 8, 15, 22]),
  picture: pictureX(f),
  focal: { big: f },
});

export const BRIGHT = { need: 30 };
// A tube with an opening d wide in front of the lens: the same as a lens d wide,
// without stray light slipping round the outside of a small one.
const bright = (d) => [part('stop', FRONT.x - 4, { open: d }), front(60), part('L50', sharpest('L50')), eye(sharpest('L50') + 40)];

export const STEPS = [
  {
    id: 'straight',
    title: 'Light goes straight',
    why: 'First, what light does on its own. Each line is a ray: one path of light.',
    mission: 'Drag the lamp until its light hits the target.',
    hand: 'y', range: [-52, 52], start: -30, gain: 1,
    view: { x0: 10, x1: 400, y: 66 },
    lamp: true,
    rays: lampRays,
    solved: (v) => Math.abs(v - 30) <= 8,
    settle: { at: 30, within: 13 },
    status: (v) => (Math.abs(v - 30) <= 8 ? 'The target is lit.' : v < 30 ? 'Light gets through, but passes above the target. Move the lamp up.' : 'Light passes below the target. Move the lamp down.'),
    learned: 'A lamp sends light out every way, and each ray travels in a straight line. Only the rays lined up with the hole get through.',
  },
  {
    id: 'bend',
    title: 'Glass bends it',
    why: 'Glass can steer light, because light travels slower inside it.',
    mission: 'Drag up or down to slant the right side of the glass until the beam hits the target.',
    hand: 'y', range: [-30, 30], start: 0, gain: -0.25,
    view: { x0: 40, x1: 400, y: 60 }, square: true,
    wedge: true,
    settle: { at: 14.6, within: 4.5 },
    rays: (v) => [{ pts: until(wedgeRay(v), WEDGE.target.x), tint: 'gold' }],
    solved: (v) => Math.abs((heightAt(wedgeRay(v), WEDGE.target.x) ?? 99) - WEDGE.target.y) <= WEDGE.target.half,
    status: (v) => {
      if (Math.abs(v) < 1) return 'Straight on: no bend at all.';
      if (v < 0) return 'That bends it upward. Drag the other way.';
      const miss = (heightAt(wedgeRay(v), WEDGE.target.x) ?? -99) - WEDGE.target.y;
      if (Math.abs(miss) <= WEDGE.target.half) return 'It bends as it leaves, toward the thicker end.';
      return miss > 0 ? 'It bends toward the thicker end. Slant it more.' : 'Too much. Slant it less.';
    },
    learned: 'Light bends when it crosses a slanted face of glass. Meeting the face straight on, it does not bend. The steeper the slant, the bigger the bend.',
  },
  {
    id: 'lens',
    title: 'Why a lens is curved',
    why: 'Here are rays side by side. Make them all meet, and you get one bright spot.',
    mission: 'Drag up to curve the glass until the rays meet on the dot.',
    hand: 'y', range: [1.1, 12], start: 1.1, gain: -0.025,
    view: { x0: 20, x1: 370, y: 44 },
    dot: BULGE.dot,
    settle: { at: 5, within: 0.55 },
    swell: 3, // drawn thicker than it is, so the curve can be seen
    parts: (v) => [bulgeLens(v)],
    rays: (v) => starlight([bulgeLens(v)], [...BULGE.heights, 0], 366),
    solved: (v) => Math.abs(meets(v) - BULGE.dot) <= 10,
    status: (v) => (Math.abs(meets(v) - BULGE.dot) <= 10 ? 'They meet on the dot.' : meets(v) > BULGE.dot ? 'Not curved enough. Drag up.' : 'Too curved: they meet too soon. Drag down.'),
    learned: 'A lens is slanted glass: steep at the edges, flat in the middle. So edge rays bend the most, the middle ray not at all, and they meet at one point: the focus.',
  },
  {
    id: 'focus',
    title: 'Catch the focus',
    why: 'A star is so far away that its rays arrive side by side.',
    mission: 'Slide the paper to where the dot on it is smallest.',
    ...focusStep(150),
    learned: 'This lens brings starlight to a point 150 mm behind it. That distance is its focal length, so it is called a +150 lens. The + means it brings light together.',
  },
  {
    id: 'fat',
    title: 'A more curved lens',
    why: 'Not every lens is the same. This one is more curved.',
    mission: 'Slide the paper to the new dot.',
    ...focusStep(80),
    bet: { ask: 'A more curved lens goes in. Where will the dot be?', options: ['Closer to the lens', 'Farther away'], answer: 0 },
    learned: 'A more curved lens bends light more, so the rays meet sooner: 80 mm. A short focal length means a strong bend.',
  },
  {
    id: 'picture',
    title: 'A lens draws pictures',
    why: 'Now something close by: it focuses farther back. Orange light is from its top, blue from its bottom.',
    mission: 'Slide the paper until the picture is sharp.',
    hand: 'x', range: [290, 520], start: 340,
    settle: { at: 434, within: 16 },
    view: { x0: 20, x1: 540, y: 52 },
    object: F,
    parts: (v) => [PICTURE_LENS, part('screen', v, { d: 90 })],
    rays: pictureRays,
    screen: (v) => ({ object: F, screen: part('screen', v, { d: 90 }), measured: pictureAt(v) }),
    solved: (v) => {
      const s = pictureAt(v);
      return !!s?.size && s.width <= 0.05 * s.size;
    },
    status: (v) => {
      const s = pictureAt(v);
      if (s?.size && s.width <= 0.05 * s.size) return 'A sharp picture, turned upside down.';
      return v < 434 ? 'Blurry. Slide the paper away from the lens.' : 'Blurry. Slide the paper toward the lens.';
    },
    bet: { ask: 'A glowing F shines through a lens onto paper. Which way up is the picture?', options: ['Upright', 'Upside down'], answer: 1 },
    learned: 'Light from one point of the F spreads out, and the lens gathers it back to one point. Top lands at the bottom and left lands at the right, so the picture is turned around.',
  },
  {
    id: 'magnify',
    title: 'Why a magnifier works',
    why: 'A tiny thing held close is a blur. A relaxed eye wants light side by side, as from far away.',
    mission: 'Slide the lens until each color’s rays run side by side to your eye.',
    hand: 'x', range: [62, 140], start: 125,
    settle: { at: MAGNIFY, within: 9 },
    view: { x0: 20, x1: 200, y: 22 },
    object: STAMP,
    parts: (x) => [GLASS_50(x), eye(EYE_AT)],
    rays: stampRays,
    look: (x) => ({ object: STAMP, eye: analyze({ sky: 'object', parts: [STAMP, GLASS_50(x), eye(EYE_AT)] }, { samples: 601 }).eye }),
    unaided: () => ({ object: STAMP, eye: UNAIDED }),
    solved: (x) => Math.abs(x - MAGNIFY) <= 2.5,
    status: (x) => (Math.abs(x - MAGNIFY) <= 2.5 ? 'Side by side. Your eye sees it sharp, with no effort.' : x > MAGNIFY ? 'Closing in: no good for your eye. Slide the lens toward the F.' : 'Still spreading. Slide the lens away from the F.'),
    marks: (x) => (Math.abs(x - MAGNIFY) <= 2.5 ? [[STAMP.x, x, '50 mm']] : []),
    learned: 'One focal length from the F (50 mm), the lens sends each point’s light out side by side. Your eye takes it in as if from far away, sharp and large. That is a magnifier.',
  },
  {
    id: 'catch',
    title: 'A picture of Saturn',
    why: 'Saturn looks like a speck. Can a big lens help? (Saturn is drawn far bigger than life.)',
    mission: 'Slide the paper to catch the big lens’s picture of Saturn.',
    hand: 'x', range: [240, 500], start: 455,
    view: { x0: 0, x1: 520, y: 40 },
    parts: (v) => [front(), part('screen', v, { d: 62 })],
    rays: (v) => scopeRays([front(), eye(v)], [-22, -15, -8, 8, 15, 22]),
    catch: (v) => Math.abs(v - PICTURE_X),
    solved: (v) => Math.abs(v - PICTURE_X) <= 7,
    settle: { at: PICTURE_X, within: 20 },
    status: (v) => (Math.abs(v - PICTURE_X) <= 7 ? 'A tiny Saturn, upside down, on the paper.' : v > PICTURE_X ? 'Blurry. Slide the paper toward the lens.' : 'Blurry. Slide the paper away from the lens.'),
    marks: (v) => (Math.abs(v - PICTURE_X) <= 7 ? [[FRONT.x, v, '300 mm']] : []),
    learned: 'A big +300 lens draws a tiny picture of Saturn 300 mm behind it. Take the paper away, and the light still meets there: the picture floats in mid-air.',
  },
  {
    id: 'telescope',
    title: 'Two lenses: a telescope',
    why: 'The paper is gone, but the tiny picture still floats there. It is tiny, so use a magnifier.',
    mission: 'Slide the magnifier until the rays leave it side by side.',
    ...eyepieceStep('L100', 500, [405, 515]),
    learned: 'Big lens, tiny picture, magnifier: that is a telescope. It shows Saturn 3× bigger, and upside down. The magnifier you look into is called the eyepiece.',
  },
  {
    id: 'power',
    title: 'How much bigger?',
    why: 'Can we make Saturn bigger? Change only the magnifier.',
    mission: 'Slide the new magnifier until the rays leave side by side.',
    ...eyepieceStep('L50', 465, [360, 490]),
    compare: -3, // a dashed outline keeps the last size in view
    bet: { ask: 'Which magnifier will make Saturn look bigger than your +100 did?', options: ['A flatter +200', 'A curvier +50'], answer: 1, then: 'Now try the curvier +50.' },
    learned: '3× (the dashed ring) became 6×. A curvier magnifier lets you get closer to the tiny picture, so it looks bigger: 300 ÷ 50 = 6. Before, 300 ÷ 100 = 3.',
  },
  {
    id: 'bright',
    title: 'Why telescopes are wide',
    why: 'Most stars are too faint for the small hole in your eye. (This view is zoomed out to show more sky.)',
    mission: 'Drag up to widen the big lens until it catches 30 times more light than your eye.',
    hand: 'y', range: [9, 52], start: 10, gain: -0.25,
    view: { x0: -20, x1: 470, y: 34 },
    parts: (d) => [front(d), ...bright(d).slice(2)],
    // The same starlight arrives whatever the width: a wider lens catches more of it.
    rays: (d) => scopeRays(bright(d), [-25, -20, -15, -10, -6, -2, 2, 6, 10, 15, 20, 25]).map((ray) => (ray.pts.at(-1)[0] < 100 ? { ...ray, tint: 'faint' } : ray)),
    sky: bright,
    solved: (d) => (seen(bright(d))?.gain ?? 0) >= BRIGHT.need,
    status: (d) => {
      const gain = Math.round(seen(bright(d))?.gain ?? 0);
      return `${gain}× more light than your bare eye.${gain >= BRIGHT.need ? '' : ' Keep widening.'}`;
    },
    learned: 'A wider lens catches more starlight, so faint stars appear. Width gives brightness, focal lengths give size. Much wider, and the extra light would miss your eye.',
  },
  {
    id: 'build',
    title: 'Build your own',
    why: `Your turn. Make Saturn look ${BUILD.goal} times bigger.`,
    mission: 'Pick the big lens.',
    build: true,
    hand: 'x', range: [0, 1], start: 0, gain: 0,
    view: { x0: 0, x1: 605, y: 40 },
    rays: () => starlight([], [-22, -15, -8, 8, 15, 22], 590),
    solved: () => false,
    status: () => '',
    learned: '6×, because 300 ÷ 50 = 6. You chose both lenses and set the space between them: 300 + 50 = 350 mm, one focal length each side of the picture.',
  },
];
