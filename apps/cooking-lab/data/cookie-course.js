// The cookie course as a game. Each level is an order: a target cookie, and a
// recipe to change until yours matches it. Every tray is a commitment: the
// player calls what will happen, then bakes. Targets are baked by the same model
// from a recipe, so every one can be reached.

const inch = 0.0254;
/**
 * Three stars for a match in one or two trays with most calls right, two for a
 * good effort, one for getting there at all.
 */
export function starsFor(trays, calls) {
  const share = calls.total ? calls.right / calls.total : 0;
  if (trays <= 2 && share >= 0.75) return 3;
  if (trays <= 4 && share >= 0.5) return 2;
  return 1;
}

/** How close counts as a match, and what to say when it isn't. */
export const MEASURES = {
  width: { of: (c) => c.diameter, within: 0.045 * inch, high: 'too wide', low: 'too narrow', unit: 'length' },
  thick: { of: (c) => c.height, within: 0.03 * inch, high: 'too tall', low: 'too flat', unit: 'length' },
  color: { of: (c) => c.color, within: 0.035, high: 'too dark', low: 'too pale' },
  water: { of: (c) => c.water, within: 0.008, high: 'too wet', low: 'too dry', unit: 'percent' },
};

/** Each measure a level asks for, with whether it is met and by how much it misses. */
export function judge(level, cookie, target) {
  return level.match.map((key) => {
    const m = MEASURES[key];
    const off = m.of(cookie) - m.of(target);
    return { key, ok: Math.abs(off) <= m.within, off, word: off > 0 ? m.high : m.low, unit: m.unit };
  });
}

/** True when the cookie matches and the level's extra rule, if any, is kept. */
export const solved = (level, recipe, cookie, target) => judge(level, cookie, target).every((x) => x.ok) && (!level.rule || level.rule.keeps(recipe));

export const LEVELS = [
  {
    id: 'time', title: 'The café', estimate: false,
    start: { minutes: 9 }, target: { minutes: 13 }, match: ['color'], controls: ['minutes'],
    hint: 'Color keeps building the longer it stays in.',
    why: 'Water boils off first. Only a surface that has dried can climb past 212 °F and brown, so extra minutes buy color and cost moisture.',
  },
  {
    id: 'oven', title: 'The lunchbox', estimate: true,
    start: {}, target: { oven: 325 }, match: ['width'], controls: ['oven', 'minutes'],
    hint: 'A slower oven lets the dough run longer before it sets.',
    why: 'The dough runs outward until a skin dries and the egg and starch set. A cool oven takes longer to do both.',
  },
  {
    id: 'both', title: 'The bake sale', estimate: true,
    start: {}, target: { oven: 325, minutes: 19 }, match: ['width', 'color'], controls: ['oven', 'minutes'],
    hint: 'Set the width with the oven first, then the color with time.',
    why: 'Each control pays for the other: a cool oven widens but pales, and more time wins the color back.',
  },
  {
    id: 'cold', title: 'The tasting tray', estimate: true,
    start: {}, target: { start: -18, minutes: 14 }, match: ['width', 'thick'], controls: ['start', 'oven', 'minutes'],
    hint: 'Change where the dough starts, not the recipe.',
    why: 'Butter must melt before dough can flow, but the top skins over on the oven’s clock either way. Frozen dough is still stiff when that happens, so it only creeps and ends smaller and thicker.',
  },
  {
    id: 'butter', title: 'The ice cream stand', estimate: true,
    start: {}, target: { butter: 270 }, match: ['width', 'thick'], controls: ['butter', 'minutes', 'egg'],
    hint: 'What melts and lets the dough slide?',
    why: 'Extra melted fat thins the dough, so it runs further before it sets. A published cookie study measured the same direction.',
  },
  {
    id: 'flour', title: 'The gift box', estimate: true,
    start: {}, target: { flour: 340 }, match: ['width', 'thick'], controls: ['flour', 'butter', 'oven'],
    hint: 'Something here soaks up butter and water.',
    why: 'Flour soaks up water and fat. A stiffer dough resists its own weight and stops sooner.',
  },
  {
    id: 'melted', title: 'The picnic', estimate: true,
    start: {}, target: { butterState: 'melted' }, match: ['width', 'thick'], controls: ['butterState', 'minutes', 'egg'],
    hint: 'Change how the butter goes in, not how much.',
    why: 'Melted butter flows from the first minute and holds no trapped air, so the cookie runs further and puffs less.',
  },
  {
    id: 'sugar', title: 'The night market', estimate: true,
    start: { brown: 0, white: 300 }, target: { brown: 240, white: 60 }, match: ['width', 'color'], controls: ['sugar', 'flour', 'minutes'],
    hint: 'One sugar carries molasses and browns faster.',
    why: 'White sugar lets dough run further and stay pale. Brown sugar stays thicker and browns more.',
  },
  {
    id: 'tall', title: 'Short on flour', estimate: true,
    start: {}, target: { flour: 340 }, match: ['width', 'thick'], controls: ['butter', 'start', 'oven', 'flour'],
    rule: { text: 'No more than 280 g flour', keeps: (r) => r.flour <= 280 },
    hint: 'Stiffen the dough another way. What thins it?',
    why: 'Flour and butter pull against each other. Less butter stiffens the dough just as more flour does.',
  },
  {
    id: 'egg', title: 'The school fair', estimate: true,
    start: {}, target: { egg: 150 }, match: ['water', 'color'], controls: ['egg', 'minutes', 'oven'],
    hint: 'What brings water into the dough?',
    why: 'An egg is mostly water, and it cannot all boil off in the same time. Width barely moves: less flour per bite and more water pull opposite ways.',
  },
  {
    id: 'soda', title: 'The birthday', estimate: true,
    start: {}, target: { soda: 9 }, match: ['thick', 'width'], controls: ['soda', 'flour', 'start'],
    hint: 'Something here gives off gas as it warms.',
    why: 'Warm baking soda gives off carbon dioxide, which is trapped as the dough sets. Real dough usually spreads a bit more too, which is not modelled.',
  },
  {
    id: 'fix', title: 'A friend in trouble', estimate: true,
    start: { butter: 285 }, target: {}, match: ['width', 'thick'], controls: ['oven', 'butter', 'flour', 'butterState', 'soda'],
    story: 'A friend’s cookies came out flat and wide. Say what you think did it, then fix it.',
    hint: 'Read their recipe against the classic: 375 °F, 280 g flour, 225 g softened butter.',
    why: 'Butter, flour and heat are the usual suspects for a flat batch: more fat or less flour and the dough runs, a cool oven and it sets late.',
    // A different thing is wrong each time the order is started afresh.
    faults: [
      { id: 'butter', name: 'Too much butter', start: { butter: 285 } },
      { id: 'flour', name: 'Too little flour', start: { flour: 225 } },
      { id: 'oven', name: 'Oven too cool', start: { oven: 300 } },
      { id: 'melted', name: 'Butter went in melted', start: { butterState: 'melted' } },
    ],
  },
  {
    id: 'ball', title: 'The bakery window', estimate: true,
    start: {}, target: { ball: 80, minutes: 13.5 }, match: ['width', 'color'], controls: ['ball', 'minutes'],
    hint: 'A bigger lump needs longer to color.',
    why: 'Heat has to travel further into a big ball, so it keeps water and colors less. It needs more minutes.',
  },
  {
    id: 'rush', title: 'Rush order', estimate: true,
    start: {}, target: {}, match: ['width', 'color'], controls: ['convection', 'oven', 'minutes'],
    rule: { text: 'In 9 minutes or less', keeps: (r) => r.minutes <= 9 },
    hint: 'Go hotter. Then watch what the fan does to the width.',
    why: 'A hotter oven colors the cookie sooner. The fan does too, but it dries a skin early, so the cookie comes out narrower.',
  },
];

const baked = (c) => c.peakCentre >= 93;
const short = (x) => Math.max(x, 0.01).toFixed(2);
const paleBy = (c) => (c.color < 0.06 ? 'not browned yet' : c.color < 0.13 ? 'still pale' : 'nearly golden');

/** Free play with goals, once every control is open. */
export const GOALS = [
  {
    id: 'thick', title: 'Thick bakery',
    checks: [
      ['At least 0.55 in thick', (c) => c.height >= 0.55 * inch, (c) => `${short(0.55 - c.height / inch)} in short`],
      ['Golden or darker', (c) => c.color >= 0.2, paleBy],
      ['Baked, not raw', (c) => c.peakCentre >= 78, () => 'middle still raw'],
    ],
  },
  {
    id: 'crisp', title: 'Thin and crisp',
    checks: [
      ['At least 3.3 in wide', (c) => c.diameter >= 3.3 * inch, (c) => `${short(3.3 - c.diameter / inch)} in short`],
      ['5% water or less', (c) => c.water <= 0.05, (c) => `${(c.water * 100).toFixed(1)}% water`],
      ['Not burnt', (c) => c.color < 0.8, () => 'burnt'],
    ],
  },
  {
    id: 'soft', title: 'Soft and pale',
    checks: [
      ['8% water or more', (c) => c.water >= 0.08, (c) => `only ${(c.water * 100).toFixed(1)}%`],
      ['Still pale', (c) => c.color < 0.2, () => 'too brown'],
      ['Baked through', baked, () => 'middle not set'],
    ],
  },
  {
    id: 'frozen', title: 'Wide from frozen',
    checks: [
      ['Dough stays frozen', (c) => c.recipe.start < 0, () => 'dough is not frozen'],
      ['At least 2.75 in wide', (c) => c.diameter >= 2.75 * inch, (c) => `${short(2.75 - c.diameter / inch)} in short`],
      ['Golden or darker', (c) => c.color >= 0.2, paleBy],
    ],
  },
];

/** Things a baker might expect that the model leaves out. */
export const NOT_MODELLED = 'Not in this lab: chocolate chips (only drawn), salt, vanilla, bread or cake flour, baking powder, resting dough overnight, dark or insulated pans, parchment, altitude, and how cookies change as they sit for a day.';
