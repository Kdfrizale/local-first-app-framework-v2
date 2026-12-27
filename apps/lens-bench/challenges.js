// The challenges. Each one gives a box of parts and states what the finished
// instrument must do; the bench measures it. There is no required layout.
import { PARTS } from './catalog.js';

const part = (key, x, y = 0, a = 0, extra = {}) => ({ ...PARTS[key], key, x, y, a, ...extra });

const fixed = (p) => ({ ...p, fixed: true });
const eyeOf = (m) => m.eye;
const times = (v) => `${v < 10 ? v.toFixed(1) : Math.round(v)}×`;
const arc = (v) => (v < 10 ? `${v.toFixed(1)}′` : `${Math.round(v)}′`);
const mm = (v) => (v < 10 ? `${v.toFixed(2)} mm` : `${Math.round(v)} mm`);

// ---- goals read the measurements made by analyze() ----
const seen = {
  id: 'seen', label: 'Light reaches your eye',
  test: (m) => !!eyeOf(m), read: (m) => (eyeOf(m) ? 'yes' : 'not yet'),
};
const power = (n, words = `Magnifies at least ${n}×`) => ({
  id: 'power', label: words, need: n, short: 'Magnifies', want: `${n}×`,
  test: (m) => Math.abs(eyeOf(m)?.mag ?? 0) >= n,
  read: (m) => (eyeOf(m)?.mag == null ? '–' : times(Math.abs(eyeOf(m).mag))),
});
const upright = {
  id: 'upright', label: 'The view is the right way up', short: 'View', want: 'upright',
  test: (m) => (eyeOf(m)?.mag ?? 0) > 0,
  read: (m) => (eyeOf(m)?.mag == null ? '–' : eyeOf(m).mag > 0 ? 'upright' : 'upside down'),
};
const sharp = (limit, words = 'Sharp to your eye') => ({
  id: `sharp${limit}`, label: `${words} (blur ${limit}′ or less)`, short: 'Blur', want: `${limit}′`,
  test: (m) => !!eyeOf(m) && eyeOf(m).mag != null && eyeOf(m).blur <= limit,
  read: (m) => (eyeOf(m) ? arc(eyeOf(m).blur) : '–'),
});
const clean = (limit) => ({
  id: `clean${limit}`, label: `Little color fringing (${limit}′ or less)`, short: 'Color', want: `${limit}′`,
  test: (m) => !!eyeOf(m) && eyeOf(m).mag != null && eyeOf(m).fringe <= limit,
  read: (m) => (eyeOf(m) ? arc(eyeOf(m).fringe) : '–'),
});
const gathers = (n) => ({
  id: `gain${n}`, label: `${n}× more light than your bare eye`, need: n, short: 'Light', want: `${n}×`,
  test: (m) => (eyeOf(m)?.gain ?? 0) >= n,
  read: (m) => (eyeOf(m)?.gain ? times(eyeOf(m).gain) : '–'),
});
const short = (limit) => ({
  id: `short${limit}`, label: `Optics fit in ${limit} mm, end to end`, need: limit, short: 'Length', want: `${limit} mm`,
  test: (m) => m.size.length > 0 && m.size.length <= limit,
  read: (m) => (m.size.length ? mm(m.size.length) : '–'),
});
const wide = (deg) => ({
  id: `field${deg}`, label: `Sees at least ${deg}° of sky`, need: deg, short: 'Sky', want: `${deg}°`,
  test: (m) => (eyeOf(m)?.field ?? 0) * 2 >= deg,
  read: (m) => (eyeOf(m)?.field != null ? `${(eyeOf(m).field * 2).toFixed(1)}°` : '–'),
});

const exactly = (n) => ({
  id: 'power', label: `Magnifies ${n}× (${(n * 0.93).toFixed(1)} to ${(n * 1.07).toFixed(1)})`, need: n, short: 'Magnifies', want: `${n}×`,
  test: (m) => Math.abs(Math.abs(eyeOf(m)?.mag ?? 0) - n) <= n * 0.07,
  read: (m) => (eyeOf(m)?.mag == null ? '–' : times(Math.abs(eyeOf(m).mag))),
});
// `looks` counts how often the shutter has been opened on this level.
const firstLook = {
  id: 'first', label: 'Right on your first look',
  test: (m) => m.looks === 1, read: (m) => (m.looks ? `look ${m.looks}` : '–'),
};

export const CHALLENGES = [
  {
    id: 'star-spot',
    rule: 'Parallel light comes together one focal length behind a lens.',
    name: 'Catch a star',
    brief: 'Starlight arrives as parallel rays. Squeeze it into a dot on the screen.',
    sky: 'stars',
    fixed: [fixed(part('screen', 640, 0, 0))],
    tray: { L200: 1 },
    // Already on the bench, in the wrong place: the first thing to do is drag it.
    start: [part('L200', 300)],
    // Handed over once the first star is caught.
    extra: { L200p: 1, L100: 1, N100: 1, stop: 1 },
    goalLine: 'Goal: a dot inside the ring on the screen',
    aim: { spot: 1 },
    goals: [
      {
        id: 'spot', label: 'Spot on the screen 1 mm wide or less', short: 'Spot', want: '1 mm',
        test: (m) => !!m.screen && m.screen.width <= 1, read: (m) => (m.screen ? mm(m.screen.width) : '–'),
      },
      {
        id: 'beam', label: 'Catches a beam at least 40 mm wide', short: 'Beam', want: '40 mm',
        test: (m) => (m.screen?.beam ?? 0) >= 40, read: (m) => (m.screen?.beam ? mm(m.screen.beam) : '–'),
      },
    ],
    bonus: [{
      id: 'tight', label: 'Spot 0.2 mm or less, still 40 mm of light',
      test: (m) => !!m.screen && m.screen.width <= 0.2 && m.screen.beam >= 40, read: (m) => (m.screen ? mm(m.screen.width) : '–'),
    }],
    hints: [
      'Watch the point where the rays cross. Where does it need to be?',
      'A lens marked +200 brings parallel light together about 200 mm behind it. The screen does not move, so move the lens.',
      'Watch where the rays cross. Slide the lens until they cross right on the screen.',
      'For the extra star, try the flat-backed +200 both ways round. An iris stop helps too: the outer rays miss the focus most.',
    ],
    found: 'You found the focal length: a lens brings parallel light together one focal length behind itself. Every telescope starts with this.',
    // Told only once the extra star shows they have met it.
    foundExtra: 'You also met spherical aberration: the outer parts of a round lens focus short. A flat-backed lens with its curved face to the distant light shares the bending between both faces and shrinks that error.',
    solution: [part('L200p', 440)],
    focus: [0],
  },
  {
    id: 'projector',
    rule: 'The nearer the lens is to the slide, the further away the picture forms, and the bigger it is.',
    name: 'Throw a picture',
    goalLine: 'Goal: a sharp F that fills the dashed frame',
    aim: { screen: 2.8 },
    brief: 'Put a big, sharp picture of the little F on the screen. Neither of them moves.',
    bet: {
      ask: 'Predict: one lens focuses in two places. Which gives the bigger picture?', options: ['Near the slide', 'Near the screen'], answer: 0,
      why: 'Near the slide, the picture has further to grow: size is far distance ÷ near distance.',
      when: (m) => !!m.screen?.size && m.screen.width <= 0.1 * m.screen.size,
    },
    sky: 'object',
    fixed: [fixed({ type: 'object', name: 'F slide', x: 80, y: 0, h: 20 }), fixed(part('screen', 880))],
    tray: { L75: 2, L150: 1, L300: 1, stop: 1 },
    goals: [
      {
        id: 'size', label: 'Picture at least 2.8× the size of the F', short: 'Picture', want: '2.8×',
        // An unreadable smear doesn't count as a big picture.
        test: (m) => Math.abs(m.screen?.mag ?? 0) >= 2.8 && m.screen.width <= 0.15 * m.screen.size, read: (m) => (m.screen?.mag != null ? times(Math.abs(m.screen.mag)) : '–'),
      },
      {
        id: 'crisp', label: 'Sharp: each point smears under 6% of the picture', short: 'Smear', want: '6%',
        test: (m) => !!m.screen?.size && m.screen.width <= 0.06 * m.screen.size && m.screen.size > 5,
        read: (m) => (m.screen?.size ? `${((100 * m.screen.width) / m.screen.size).toFixed(1)}%` : '–'),
      },
    ],
    bonus: [{
      id: 'fine', label: 'Crisp: smear under 2% of the picture',
      test: (m) => !!m.screen?.size && m.screen.width <= 0.02 * m.screen.size,
      read: (m) => (m.screen?.size ? `${((100 * m.screen.width) / m.screen.size).toFixed(1)}%` : '–'),
    }, {
      id: 'up', label: 'And the picture is the right way up',
      test: (m) => (m.screen?.mag ?? 0) >= 2.8 && m.screen.width <= 0.06 * m.screen.size, read: (m) => (m.screen?.mag == null ? '–' : m.screen.mag > 0 ? 'upright' : 'upside down'),
    }],
    hints: [
      'Try the lens near the slide, then near the screen. What changes?',
      'One lens makes a bigger picture the closer it sits to the slide, as long as it can still focus on the screen.',
      'A projected picture through one lens is upside down. Real projectors load the slide upside down.',
      'For the right way up: let one lens make a picture in mid-air, then let a second lens project that picture. Then tighten the iris stop.',
      'For the crisp star: the outer rays cross early. What on the bench could block them?',
    ],
    found: 'This is the lens equation, 1/f = 1/near + 1/far, the rule inside every projector and camera. In a cinema the film or chip is shown upside down so the screen is right way up.',
    solution: [part('L150', 280), part('stop', 270, 0, 0, { open: 30 })],
    focus: [0],
  },
  {
    id: 'magnifier',
    rule: 'A magnifier holds the object about one focal length away.',
    name: 'Jeweler’s glass',
    goalLine: 'Goal: at least as big as the box, sharp',
    // The stretch of bench worth looking at.
    room: [260, 420],
    aim: { mag: 4, upright: true },
    brief: 'A 4 mm stamp detail is too small to read. Make it look at least 4× bigger.',
    bet: {
      ask: 'Predict: which lens will make the stamp look biggest?', options: ['+100', '+50', '+25'], answer: 2,
      why: 'The shorter the focal length, the closer you can hold the stamp: about 250 ÷ f.',
      when: (m) => m.eye?.mag != null && m.eye.blur <= 8,
    },
    sky: 'object',
    fixed: [fixed({ type: 'object', name: 'Stamp', x: 300, y: 0, h: 4 })],
    tray: { L100: 1, L50: 1, L25: 1, N50: 1, eye: 1 },
    goals: [seen, power(4, 'Looks at least 4× bigger than at reading distance'), upright, sharp(8)],
    bonus: [power(8, 'Looks at least 8× bigger')],
    hints: [
      'Start with the lens close to the stamp and move it slowly away.',
      'Put the lens about one focal length from the stamp, and your eye just behind the lens.',
      'The shorter the focal length, the bigger it looks: roughly 250 ÷ f.',
    ],
    found: 'A magnifier lets your eye sit much closer than it can focus by itself. Its power is about 250 mm divided by the focal length, which is why a jeweler’s 10× loupe has a focal length near 25 mm.',
    solution: [part('L50', 350), part('eye', 375)],
    focus: [0],
  },
  {
    id: 'kepler',
    rule: 'The eyepiece sits one of its focal lengths behind the front lens’s picture.',
    name: 'Your first telescope',
    goalLine: 'Goal: planet at least as big as the ring',
    aim: { mag: 7 },
    brief: 'Two or more lenses, a distant star and your eye. Make the far thing big and bright.',
    bet: {
      after: true,
      ask: 'Now predict: swap the +50 eyepiece for the +100. The view will be…', options: ['Half as big', 'The same', 'Twice as big'], answer: 0,
      why: 'Power is front focal length ÷ eyepiece: 400 ÷ 100 is half of 400 ÷ 50.',
      when: (m, parts) => m.eye?.mag != null && m.eye.blur <= 8 && parts.some((p) => p.key === 'L400') && parts.some((p) => p.key === 'L100') && !parts.some((p) => p.key === 'L50'),
    },
    sky: 'stars',
    fixed: [],
    tray: { L400: 1, L300: 1, L100: 1, L50: 1, L25: 1, stop: 1, eye: 1 },
    goals: [seen, power(7), sharp(5), gathers(30)],
    bonus: [short(360), sharp(2.5, 'Crisp')],
    hints: [
      'Put only the long lens on the bench first. Where does its light come together?',
      'Use a long lens at the front and a short one at your eye, spaced about the sum of their focal lengths.',
      'Magnification is the front focal length divided by the eyepiece focal length.',
      'Watch the blur number and nudge the eyepiece by a millimeter at a time. That is focusing.',
      'For crisp, give up a little light: put the iris stop just in front of the big lens.',
    ],
    found: 'This is the design Johannes Kepler described in 1611. The big lens makes a small picture in mid-air and the eyepiece is a magnifier looking at it, so magnification is long focal length ÷ short. The picture is upside down, which astronomers do not mind.',
    solution: [part('L400', 100), part('L50', 550), part('eye', 590)],
    focus: [1, 2],
  },
  {
    id: 'exam-six',
    name: 'No coach: exactly 6×',
    brief: 'Plan first. The views are covered until you press Look. Build a telescope that magnifies 6×.',
    goalLine: 'Plan it, then press Look: exactly 6×',
    // Covered views and no distances: the player has to work the numbers out.
    blind: true,
    sky: 'stars',
    fixed: [],
    tray: { L400: 1, L300: 1, L150: 1, L100: 1, L50: 1, eye: 1 },
    goals: [seen, exactly(6), sharp(5)],
    bonus: [firstLook],
    hints: [
      'Which two lenses have focal lengths in the ratio you need?',
      'Magnification is the front focal length divided by the eyepiece focal length.',
      'Space them by the sum of the two focal lengths.',
    ],
    rule: 'Power is front focal length ÷ eyepiece focal length; spacing is their sum.',
    found: 'You planned a telescope from its numbers and it worked, which is how real instruments are designed: choose the focal lengths for the power, then the spacing follows.',
    solution: [part('L300', 100), part('L50', 450), part('eye', 490)],
    focus: [1, 2],
  },
  {
    id: 'galileo',
    rule: 'A hollow eyepiece sits one of its focal lengths before the front lens’s picture.',
    name: 'Right way up, and short',
    goalLine: 'Goal: dashed ring, moon dot upper right',
    aim: { mag: 3, upright: true },
    brief: 'A spyglass for watching ships: upright, at least 3×, no longer than 300 mm.',
    bet: {
      ask: 'Predict: with a hollow eyepiece, will the view be upright?', options: ['Upright', 'Upside down'], answer: 0,
      why: 'The hollow lens catches the light before it crosses, so nothing flips.',
      when: (m) => m.eye?.mag != null && m.eye.blur <= 8 && Math.abs(m.eye.mag) > 1.5,
    },
    sky: 'stars',
    fixed: [],
    tray: { L400: 1, L250: 1, L50: 1, N80: 1, N50: 1, eye: 1 },
    goals: [seen, power(3), upright, sharp(5), short(300)],
    bonus: [gathers(8), wide(5)],
    hints: [
      'Where would the front lens alone bring the light together?',
      'A diverging lens as the eyepiece sits before the focus, not after it, so the tube is shorter and nothing flips.',
      'Spacing is about the front focal length minus the eyepiece’s.',
      'For a wider view, keep your eye pressed close to the eyepiece.',
    ],
    found: 'Galileo used this arrangement in 1609 to find Jupiter’s moons, and opera glasses still do. It is short and upright, but the view through it is narrow, and that is why most telescopes moved on to Kepler’s design.',
    solution: [part('L250', 100), part('N80', 272), part('eye', 279)],
    focus: [1, 2],
  },
  {
    id: 'exam-five',
    name: 'No coach: upright 5×',
    brief: 'A new spyglass, planned before you look: upright, 5×, and no longer than 230 mm.',
    goalLine: 'Plan it, then press Look: upright 5×',
    blind: true,
    sky: 'stars',
    fixed: [],
    tray: { L250: 1, L200: 1, L100: 1, N80: 1, N50: 1, eye: 1 },
    goals: [seen, exactly(5), upright, sharp(5), short(230)],
    bonus: [firstLook],
    hints: [
      'Which kind of eyepiece keeps the view upright?',
      'For this design the spacing is the front focal length minus the eyepiece’s.',
    ],
    rule: 'With a hollow eyepiece, power is still the ratio of focal lengths; spacing is their difference.',
    found: 'Two numbers gave you both the power and the length of the tube. You can now design a telescope or a spyglass on paper.',
    solution: [part('L250', 100), part('N50', 300), part('eye', 310)],
    focus: [1, 2],
  },
  {
    id: 'erector',
    rule: 'The middle lens copies the first picture the right way up, and the eyepiece looks at the copy.',
    name: 'No hollow lenses allowed',
    goalLine: 'Goal: dashed ring, moon dot upper right',
    aim: { mag: 4, upright: true },
    brief: 'Make an upright telescope of at least 4× from converging lenses only.',
    bet: {
      ask: 'Predict: what is the main job of a third lens in the middle?', options: ['Magnify more', 'Flip the picture'], answer: 1,
      why: 'It copies the upside-down picture the right way up. The power still comes from the two ends.',
      when: (m) => m.eye?.mag > 1.5 && m.eye.blur <= 12,
    },
    sky: 'stars',
    fixed: [],
    tray: { L300: 1, L75: 1, L50: 2, L25: 1, L100: 1, eye: 1 },
    goals: [seen, power(4), upright, sharp(9)],
    bonus: [gathers(20), wide(3.5)],
    hints: [
      'Build the upside-down telescope first. Then add a lens in the middle to flip the picture back.',
      'A lens placed two focal lengths from a picture remakes it two focal lengths further on, flipped, same size.',
      'A lens placed right at a picture does not change its size or focus, but it steers stray light into the eyepiece and widens the view.',
    ],
    found: 'This is the old long spyglass, and today’s rifle scopes use the same trick: an erecting lens group in the middle flips the picture. The price is length, and a narrow view until you add a “field lens”.',
    solution: [part('L300', 100), part('L50', 500), part('L50', 650, 0, 0, { key: 'L50' }), part('eye', 690)],
    focus: [2, 3],
  },
  {
    id: 'periscope',
    rule: 'A mirror at 45° turns light through a right angle.',
    name: 'Look over the wall',
    goalLine: 'Goal: the planet in the ring, moon upper right',
    aim: { mag: 1, upright: true },
    brief: 'Your eye is stuck behind a wall. See the star on the other side, the right way up.',
    bet: {
      ask: 'Predict: after two mirrors, will the moon be on the right side up?', options: ['Right way up', 'Upside down'], answer: 0,
      why: 'The second mirror undoes the flip of the first.',
      when: (m) => m.eye?.mag != null,
    },
    sky: 'stars',
    fixed: [fixed({ type: 'wall', name: 'Wall', x: 380, y: -70, a: 0, d: 260 }), fixed(part('eye', 680, -90))],
    tray: { flat: 2, L200: 1, N50: 1 },
    goals: [seen, upright],
    bonus: [power(3, 'And magnify at least 3×'), sharp(5)],
    hints: [
      'One mirror high up, past the wall, to turn the light down. One at eye height to turn it towards you.',
      'Each mirror sits at 45°. The hatched side is the back and reflects nothing.',
      'For magnification, add a long converging lens and a short hollow one in the light path.',
    ],
    found: 'Two parallel mirrors make a periscope, and the second reflection undoes the first flip. Submarine periscopes added lenses for magnification, and many phone cameras now fold their long zoom lens with a prism to fit it inside a thin body.',
    solution: [part('flat', 560, 110, 45), part('flat', 560, -90, 225)],
    focus: null,
  },
  {
    id: 'rainbow',
    rule: 'A strong crown lens with a weaker hollow flint cancels the color spread.',
    name: 'Chase away the rainbows',
    goalLine: 'Goal: fill the dashed ring, without rainbows',
    aim: { mag: 7 },
    brief: 'A simple lens paints colored edges around everything. Build a 7× telescope that does not.',
    bet: {
      ask: 'Predict: which color does a glass lens focus closer?', options: ['Red', 'Blue'], answer: 1,
      why: 'Glass bends blue light more than red, so blue crosses first. Watch the colored rays.',
      when: (m) => !!m.eye,
    },
    sky: 'stars',
    fixed: [],
    tray: { L400: 1, C173: 1, F305: 1, L50: 1, stop: 1, eye: 1 },
    goals: [seen, power(7), sharp(5), clean(8)],
    bonus: [sharp(2, 'Crisp'), gathers(50)],
    hints: [
      'Try the plain +400 first and watch the color number.',
      'Flint glass spreads color much more than crown. A strong crown lens and a weak hollow flint one can cancel the spread while still focusing.',
      'Put the crown in front and the flint just behind it. Then try turning each one around.',
    ],
    found: 'Glass bends blue light more than red. Pairing a converging crown lens with a weaker diverging flint lens cancels most of that while keeping the focusing: the achromatic doublet. John Dollond patented one in 1758, and most binocular and small telescope objectives are still built this way or better.',
    solution: [part('C173', 100), part('F305', 108), part('L50', 525), part('eye', 565)],
    focus: [2, 3],
  },
  {
    id: 'newton',
    rule: 'The eyepiece sits one focal length past the point where the dish’s light meets.',
    name: 'Mirrors instead of glass',
    goalLine: 'Goal: planet at least as big as the ring',
    aim: { mag: 12 },
    brief: 'Mirrors make no rainbows. Build a 12× reflecting telescope without your head blocking the sky.',
    bet: {
      ask: 'Predict: the small mirror sits in the incoming light. What will you see?', options: ['A black spot', 'Only a little dimming'], answer: 1,
      why: 'Light from every star still reaches the rest of the dish, so the mirror dims the view and leaves no spot.',
      when: (m) => m.eye?.mag != null && m.eye.blur <= 6,
    },
    sky: 'stars',
    fixed: [],
    tray: { dishP: 1, dishS: 1, flatS: 1, L25: 1, eye: 1 },
    goals: [seen, power(12), gathers(150), sharp(4), clean(8)],
    bonus: [sharp(2.6, 'Crisp')],
    hints: [
      'The dish goes at the far right, facing the light. Before the light reaches its focus, a small tilted flat mirror sends it out sideways to your eyepiece.',
      'Dish A and dish B look the same and have the same focal length. Try both and watch the blur.',
      'Turn the eyepiece and your eye by 90° so they face the small mirror.',
    ],
    found: 'This is Isaac Newton’s reflector of 1668. Dish B is part of a sphere, so its rim focuses short; dish A is a parabola, which brings all on-axis light to one point. When the Hubble telescope launched in 1990 its main mirror had the wrong curve by a tiny amount, and astronauts fitted corrective optics in 1993.',
    solution: [part('dishP', 800), part('flatS', 450, 0, 225), part('L25', 450, 126, 90), part('eye', 450, 146, 90)],
    focus: [2, 3],
    axis: 'y',
  },
  {
    id: 'pocket',
    rule: 'Mirrors fold the path, but the lenses keep their usual spacing along it.',
    name: 'Long light, short box',
    goalLine: 'Goal: dashed ring, from a short box',
    aim: { mag: 7 },
    brief: 'At least 7×, sharp and bright, with all the optics inside 240 mm. There is more than one way.',
    bet: {
      ask: 'Predict: folding the path with flat mirrors changes the magnification how?', options: ['Not at all', 'It halves it'], answer: 0,
      why: 'A flat mirror only turns the light. The focal lengths, and so the power, stay the same.',
      when: (m) => m.eye?.mag != null && m.eye.blur <= 8 && Math.abs(m.eye.mag) > 3,
    },
    sky: 'stars',
    fixed: [],
    tray: { L400: 1, L300: 1, L50: 1, L25: 1, flat: 3, holed: 1, bulge: 1, stop: 1, eye: 1 },
    goals: [seen, power(7), sharp(5), gathers(30), short(240)],
    bonus: [short(215), gathers(200), power(20)],
    hints: [
      'A long light path can be folded back and forth with flat mirrors.',
      'Two flat mirrors at 45° turn the light back on itself. The eyepiece can face either way.',
      'Or use the holed dish with the bulging mirror facing it, and put the eyepiece behind the hole.',
    ],
    found: 'You packed a long focal length into a short body, by folding the path or with two curved mirrors (a Cassegrain). Celestron and Meade sell compact telescopes folded this way, and prism binoculars fold their light path for the same reason.',
    solution: [part('holed', 700), part('bulge', 560, 0, 180), part('L25', 765), part('eye', 790)],
    focus: [2, 3],
  },
  {
    id: 'microscope',
    rule: 'The tiny lens sits just beyond its own focal length from the speck.',
    name: 'The other direction',
    goalLine: 'Goal: at least as big as the box, sharp',
    room: [190, 480],
    aim: { mag: 40 },
    brief: 'A 1 mm speck. Make it look at least 40× bigger with two lenses or more.',
    bet: {
      ask: 'Predict: move the tiny lens a hair closer to the speck. Its picture moves…', options: ['Further away', 'Closer'], answer: 0,
      why: 'Close to the focal length, a tiny step toward the speck throws the picture much further on.',
      when: (m) => m.eye?.mag != null && m.eye.blur <= 12,
    },
    sky: 'object',
    fixed: [fixed({ type: 'object', name: 'Speck', x: 200, y: 0, h: 1 })],
    tray: { L16: 1, L25: 1, L50: 1, stop: 1, eye: 1 },
    goals: [seen, power(40, 'Looks at least 40× bigger than at reading distance'), sharp(10)],
    bonus: [power(80, 'Looks at least 80× bigger'), upright],
    hints: [
      'Use the tiny lens alone first and find where its picture forms.',
      'The front lens sits just beyond its own focal length from the speck, and throws a big picture far behind it.',
      'Then use a second lens as a magnifier to look at that picture.',
      'The further back the picture forms, the bigger it is.',
    ],
    found: 'A compound microscope is a projector followed by a magnifier, and the two powers multiply. For most of the last century lab microscopes used a standard 160 mm tube so that any maker’s 10× eyepiece and 40× objective worked together.',
    solution: [part('L16', 218), part('L25', 380), part('eye', 410)],
    focus: [1, 2],
  },
];

export const challengeById = (id) => CHALLENGES.find((c) => c.id === id);

/** The parts that start on the bench for a challenge, including your own. */
export const sceneOf = (challenge, mine) => ({ sky: challenge.sky, parts: [...challenge.fixed, ...mine] });

/** Which goals pass. One star for meeting every goal, one more per bonus met too. */
export function judge(challenge, measured) {
  const goals = challenge.goals.map((g) => ({ ...g, ok: g.test(measured), value: g.read(measured) }));
  const solved = goals.every((g) => g.ok);
  const bonus = challenge.bonus.map((g) => ({ ...g, ok: solved && g.test(measured), value: g.read(measured) }));
  return { goals, bonus, solved, stars: solved ? 1 + bonus.filter((g) => g.ok).length : 0 };
}

export const needsField = (challenge) =>
  [...challenge.goals, ...challenge.bonus].some((g) => g.id.startsWith('field'));
