// Every way of cooking, as what it does to the surface of the food. The heat
// transfer coefficients (h, in W per m2 per degree) sit inside the usual
// published ranges: still air 2-25, moving gas 25-250, liquids 50-20,000,
// boiling and condensing 2,500 and up (typical-values table, Michigan Tech).
// Exact values change with your pan, oven and pot.

import { airPressure, boilingPointAt, fToC, PSI } from '../engine/props.js';

const ROOM = 21;
const room = { T: ROOM, h: 8, open: true, radT: ROOM };
const DRY_AIR = 3000; // Pa of water vapour in ordinary oven air
const STEAMY = 60000;
const boilAt = (altitude, psi = 0) => boilingPointAt(airPressure(altitude) + psi * PSI);

// shape is how the food sits: a 'disc' has a flat face down; a 'cylinder' or
// 'sphere' only touches along part of its side.
const all = (face) => ({ top: face, bottom: face, side: face });
const resting = (shape, down, up, contact) => (shape === 'disc'
  ? { top: up, bottom: down, side: up }
  : { top: up, bottom: up, side: { mix: [[down, contact ?? (shape === 'sphere' ? 0.1 : 0.2)], [up, 1 - (contact ?? (shape === 'sphere' ? 0.1 : 0.2))]] } });

/** A hot box whose air takes a few minutes to follow the dial. */
const oven = (f, h, shape, { radF = 0.9, vapor = DRY_AIR } = {}) => ({
  ...all({ chamber: true, h, radF }),
  chamber: { T: fToC(f), vaporPressure: vapor },
});

const flips = (value) => (value === '30' ? 30 : value === '60' ? 60 : 0);

const temp = (label, value, min, max, step = 5) => ({ key: 'temp', label, value, min, max, step, unit: 'F' });

export const METHODS = [
  {
    id: 'pan', name: 'Pan sear', group: 'Dry heat',
    controls: [
      temp('Pan preheated to', 450, 250, 550),
      { key: 'burner', label: 'Burner while cooking', value: '700', options: [['0', 'Off'], ['300', 'Low'], ['700', 'Medium'], ['1500', 'High'], ['hold', 'Holds the pan at that temperature']] },
      { key: 'metal', label: 'Pan', value: 'cast-iron', options: [['cast-iron', 'Cast iron'], ['steel', 'Carbon steel'], ['stainless', 'Stainless'], ['aluminium', 'Thin aluminium']] },
      { key: 'lid', label: 'Lid', value: 'off', options: [['off', 'No lid'], ['on', 'Lid on']] },
      { key: 'flip', label: 'Flip', value: 'once', options: [['once', 'Once, halfway'], ['30', 'Every 30 seconds'], ['never', 'Never']] },
    ],
    env: ({ temp: t, burner, metal, lid, flip }, { shape }) => ({
      // The air right over a hot pan is warm (an estimate).
      ...resting(shape, { pan: true, h: 500 }, lid === 'on' ? { T: 90, h: 12, open: true, vaporPressure: STEAMY } : { T: 60, h: 8, open: true, radT: 40 }),
      pan: { key: metal, metal, preheat: fToC(t), burner: burner === 'hold' ? 1800 : Number(burner), hold: burner === 'hold' },
      flipEvery: flips(flip),
    }),
    how: 'Metal touches one face and pushes heat straight in (conduction). Cold food drains heat out of the pan faster than a burner puts it back, so the pan cools when food lands and recovers slowly.',
    ceiling: 'The pan can be far above 212 °F. The face touching it stays near 212 °F while wet, then dries and shoots up, and that is when it browns.',
    good: 'A deep brown crust fast on flat, thin food.',
    h: 'Contact with a hot pan: about 500 here (it varies a lot with how flat the food sits). Burner settings are heat reaching the pan: 300, 700 and 1500 watts.',
    minutes: 8,
  },
  {
    id: 'oven', name: 'Bake or roast', group: 'Dry heat',
    controls: [temp('Oven', 400, 200, 550), { key: 'steam', label: 'Steam', value: 'no', options: [['no', 'Dry oven'], ['yes', 'Steam']] }],
    env: ({ temp: t, steam }, { shape }) => oven(t, steam === 'yes' ? 16 : 10, shape, { vapor: steam === 'yes' ? STEAMY : DRY_AIR }),
    how: 'Still hot air (weak) plus infrared from the glowing walls (strong at high temperature) heat every face. The food is taken to sit on a rack.',
    ceiling: 'Surfaces dry out and climb toward the oven temperature. Anything still wet stays at or below 212 °F, and well below it while water is evaporating.',
    good: 'Large or thick food that needs time, and even browning.',
    h: 'Still air: 10, plus radiation from the walls. The oven takes a few minutes to reach a new setting.',
    minutes: 40,
  },
  {
    id: 'convection', name: 'Convection oven', group: 'Dry heat', controls: [temp('Oven', 400, 200, 550), { key: 'steam', label: 'Steam', value: 'no', options: [['no', 'Dry oven'], ['yes', 'Steam']] }],
    env: ({ temp: t, steam }, { shape }) => oven(t, steam === 'yes' ? 30 : 25, shape, { vapor: steam === 'yes' ? STEAMY : DRY_AIR }),
    how: 'A fan sweeps away the cool, damp air clinging to the food, so heat gets in faster and water leaves faster.',
    ceiling: 'As in a still oven, but it dries and browns sooner.',
    good: 'Crisper skins and faster roasting.',
    h: 'Fan-forced air: 25, plus radiation.',
    minutes: 35,
  },
  {
    id: 'airfryer', name: 'Air fryer', group: 'Dry heat', controls: [temp('Setting', 390, 250, 450)],
    env: ({ temp: t }, { shape }) => oven(t, 50, shape, { radF: 0.6 }),
    how: 'A small convection oven with a fierce fan close to the food. No oil bath is involved.',
    ceiling: 'As in an oven, with the fastest drying of the hot-air methods.',
    good: 'Crisping small things. It cannot match oil, which carries far more heat.',
    h: 'Fast air: 50.',
    minutes: 18,
  },
  {
    id: 'broil', name: 'Broil', group: 'Dry heat', controls: [
      temp('Element glow', 1000, 700, 1200, 25),
      { key: 'rack', label: 'Distance from the element', value: '0.5', options: [['0.7', 'Close'], ['0.5', 'Middle'], ['0.3', 'Far']] },
      { key: 'flip', label: 'Flip', value: 'never', options: [['once', 'Once, halfway'], ['never', 'Never']] },
    ],
    env: ({ temp: t, rack }, { shape }) => resting(shape, { T: 60, h: 8, open: true }, { T: 200, h: 15, radT: fToC(t), radF: Number(rack), open: true, vaporPressure: DRY_AIR }, 0.5),
    how: 'A glowing element above throws infrared at the top face. Radiation rises with the fourth power of temperature, so a little hotter is a lot more heat.',
    ceiling: 'The top can scorch in minutes while the middle is still cold.',
    good: 'Browning a top, or cooking thin food close to the element.',
    h: 'Mostly radiation.',
    minutes: 8,
  },
  {
    id: 'grill', name: 'Grill', group: 'Dry heat', controls: [
      temp('Coal or burner glow', 1000, 600, 1300, 25),
      { key: 'lid', label: 'Lid', value: 'off', options: [['off', 'Open'], ['on', 'Closed']] },
      { key: 'flip', label: 'Flip', value: 'once', options: [['once', 'Once, halfway'], ['60', 'Every minute'], ['never', 'Never']] },
    ],
    env: ({ temp: t, lid, flip }, { shape }) => {
      const down = { T: 220, h: 25, radT: fToC(t), radF: 0.45, open: true, vaporPressure: DRY_AIR };
      const up = lid === 'on' ? { T: 190, h: 18, radT: 190, radF: 0.8, open: true, vaporPressure: DRY_AIR } : { T: 80, h: 10, open: true, vaporPressure: DRY_AIR };
      return { ...resting(shape, down, up, 0.5), flipEvery: flips(flip) };
    },
    how: 'Infrared from coals or burners hits the underside, with hot gas rising past it.',
    ceiling: 'Very high at the surface: char arrives quickly once it is dry.',
    good: 'Thin cuts and vegetables over direct heat.',
    h: 'Radiation plus moving gas: 25.',
    minutes: 10,
  },
  {
    id: 'smoke', name: 'Barbecue or smoker', group: 'Dry heat', controls: [temp('Smoker', 250, 180, 325), { key: 'pan', label: 'Water pan', value: 'yes', options: [['yes', 'Water pan in'], ['no', 'No water pan']] }],
    env: ({ temp: t, pan }, { shape }) => oven(t, 12, shape, { radF: 0.6, vapor: pan === 'yes' ? 12000 : 4000 }),
    how: 'Low hot air with smoke. Water evaporating from the meat cools its surface like sweat.',
    ceiling: 'While the surface is wet it sits far below the smoker temperature. That plateau is the famous stall.',
    good: 'Tough, big cuts that need many hours to melt their collagen.',
    h: 'Gently moving air: 12.',
    minutes: 600,
  },
  {
    id: 'fry', name: 'Deep fry', group: 'Fat', controls: [
      temp('Oil', 350, 275, 400),
      { key: 'load', label: 'Food going in', value: '250', options: [['1', 'One piece'], ['250', '250 g'], ['500', '500 g'], ['1000', '1 kg']] },
      { key: 'liters', label: 'Oil in the pot', value: '2', options: [['1', '1 liter'], ['2', '2 liters'], ['4', '4 liters']] },
      { key: 'burner', label: 'Burner', value: '1800', options: [['0', 'Off'], ['1000', 'Medium'], ['1800', 'High']] },
    ],
    env: ({ temp: t, load, liters, burner }, { pieceGrams }) => ({
      ...all({ bath: true, h: 450 }),
      bath: { kind: 'oil', set: fToC(t), mass: Number(liters) * 0.91, cp: 2000, power: Number(burner), count: Math.max(1, Number(load) / (pieceGrams || 100)) },
    }),
    how: 'Hot oil surrounds the food. Water boiling out throws bubbles that stir the oil and keep it from soaking in while they last.',
    ceiling: 'A crust dries and browns outside while the wet inside cannot pass 212 °F.',
    good: 'Crisp shell, moist middle, in minutes.',
    h: 'Bubbling oil: 450 (published measurements span roughly 250 to 1000).',
    minutes: 6,
  },
  {
    id: 'boil', name: 'Boil', group: 'Water and steam', controls: [
      { key: 'load', label: 'Food going in', value: '250', options: [['1', 'One piece'], ['250', '250 g'], ['500', '500 g'], ['1000', '1 kg']] },
      { key: 'liters', label: 'Water in the pot', value: '3', options: [['1', '1 liter'], ['3', '3 liters'], ['6', '6 liters']] },
      { key: 'burner', label: 'Burner', value: '1800', options: [['0', 'Off'], ['600', 'Low'], ['1800', 'High']] },
    ],
    env: ({ load, liters, burner }, { altitude, pieceGrams }) => ({
      ...all({ bath: true, h: 500, hBoil: 1000 }),
      bath: { kind: 'water', set: boilAt(altitude) + 1, mass: Number(liters), cp: 4186, power: Number(burner), count: Math.max(1, Number(load) / (pieceGrams || 100)) },
    }),
    how: 'Bubbling water carries heat to every face much faster than air can.',
    ceiling: 'Water boils at 212 °F at sea level and lower up high. Turning up the burner only boils it away faster.',
    good: 'Pasta, potatoes, eggs. It never browns.',
    h: 'Boiling water: about 1000 at the food.',
    minutes: 12,
  },
  {
    id: 'simmer', name: 'Simmer or poach', group: 'Water and steam', controls: [temp('Water', 180, 140, 211)],
    env: ({ temp: t }) => ({ ...all({ bath: true, h: 300 }), bath: { kind: 'water', set: fToC(t), mass: 3, cp: 4186, power: 1800, count: 1 } }),
    how: 'Hot water that is not boiling, moved gently by convection.',
    ceiling: 'Nothing can get hotter than the water.',
    good: 'Delicate proteins, stocks and braises.',
    h: 'Gently moving water: 300.',
    minutes: 20,
  },
  {
    id: 'steam', name: 'Steam', group: 'Water and steam', controls: [],
    env: (_, { altitude }) => ({ ...all({ T: boilAt(altitude), h: 1500 }), ambient: boilAt(altitude) }),
    how: 'Steam condenses on anything cooler and hands over the large amount of heat it took to make it.',
    ceiling: 'The boiling point, as with water.',
    good: 'Vegetables, fish and dumplings without leaching flavor into water.',
    h: 'Condensing steam: 1500 (less if air is mixed in).',
    minutes: 12,
  },
  {
    id: 'pressure', name: 'Pressure cooker', group: 'Water and steam', controls: [{ key: 'psi', label: 'Pressure', value: '12', options: [['6', 'Low (6 psi)'], ['12', 'High, electric (12 psi)'], ['15', 'Stovetop (15 psi)']] }],
    env: ({ psi }, { altitude }) => ({ ...all({ T: boilAt(altitude, Number(psi)), h: 2000 }), pressurePsi: Number(psi), ambient: boilAt(altitude, Number(psi)) }),
    how: 'Sealing the pot raises the pressure, which raises the boiling point to about 250 °F at 15 psi.',
    ceiling: 'Higher than any open pot, so collagen and fibers soften far faster.',
    good: 'Stews, beans and stock in a fraction of the time.',
    h: 'Condensing steam under pressure: 2000.',
    minutes: 45,
  },
  {
    id: 'sousvide', name: 'Sous vide', group: 'Water and steam', controls: [temp('Bath', 133, 110, 195, 1)],
    env: ({ temp: t }) => ({ ...all({ bath: true, h: 150 }), bath: { kind: 'held', set: fToC(t) } }),
    how: 'Food sealed in a bag sits in water held at the exact temperature you want in the middle.',
    ceiling: 'The bath. It cannot overcook past that temperature, though texture still changes with hours.',
    good: 'Edge-to-edge doneness. Brown it afterwards, since the bag stays wet.',
    h: 'Water through a bag: 150.',
    minutes: 90,
    real: 'Cuisine Solutions makes sous vide egg bites for Starbucks, using water baths to hit the same texture in every batch.',
  },
  {
    id: 'microwave', name: 'Microwave', group: 'Radiation inside', controls: [{ key: 'watts', label: 'Oven rating', value: '1100', options: [['700', '700 W'], ['900', '900 W'], ['1100', '1100 W'], ['1250', '1250 W']] }, { key: 'level', label: 'Power level', value: '1', options: [['1', '100%'], ['0.7', '70%'], ['0.5', '50%'], ['0.3', '30% (defrost)']] }],
    // About 70% of the rated power can end up in a large portion (an estimate).
    env: ({ watts, level }) => ({ ...all(room), ambient: ROOM, microwave: Number(watts) * Number(level) * 0.7 }),
    how: 'Microwaves jostle liquid water inside the food, down to about a centimeter. Deeper than that, heat still has to conduct. Ice barely absorbs them, so thawed spots race ahead.',
    ceiling: 'Wet parts stop near 212 °F by boiling, so nothing browns.',
    good: 'Reheating and steaming small, wet food.',
    h: 'No surface transfer: energy appears inside. This model misses the hot and cold spots of a real oven cavity.',
    minutes: 3,
  },
  {
    id: 'rest', name: 'Rest on the counter', group: 'No added heat', controls: [],
    env: () => ({ ...all(room), ambient: ROOM }),
    how: 'The hot outside keeps feeding the cooler middle, while the surface gives heat to the room.',
    ceiling: 'The center keeps rising for a while: carryover cooking.',
    good: 'Stopping early and letting the food finish itself.',
    h: 'Still room air: 8.',
    minutes: 8,
  },
  {
    id: 'fridge', name: 'Refrigerate', group: 'No added heat', controls: [],
    env: () => ({ ...all({ T: 3, h: 8, open: true, radT: 3, vaporPressure: 500 }), ambient: 3 }),
    how: 'Cold air draws heat out, slowly.',
    ceiling: 'About 37 °F.',
    good: 'Chilling dough, drying skin overnight.',
    h: 'Still air: 8.',
    minutes: 120,
  },
  {
    id: 'freeze', name: 'Freeze', group: 'No added heat', controls: [temp('Freezer', 0, -40, 25)],
    env: ({ temp: t }) => ({ ...all({ T: fToC(t), h: 10, open: true, radT: fToC(t), vaporPressure: 100 }), ambient: fToC(t) }),
    how: 'Water gives up a large amount of heat as it turns to ice, so the temperature lingers just below 32 °F.',
    ceiling: 'Slow freezing grows big ice crystals that damage cells; fast freezing grows small ones.',
    good: 'Holding food, or firming it before a hot fry.',
    h: 'Still freezer air: 10.',
    minutes: 120,
    real: 'Clarence Birdseye saw fish freeze almost instantly in Labrador’s -40° air and built a quick-freezing industry on it in the 1920s.',
  },
];

export const methodById = (id) => METHODS.find((m) => m.id === id) ?? METHODS[0];

export const defaults = (method) => Object.fromEntries(method.controls.map((c) => [c.key, c.value]));

/**
 * Turn a method and its settings into an engine segment.
 * context: { altitude, shape: 'disc' | 'cylinder' | 'sphere', pieceGrams }
 */
export function segmentFor(method, settings, context, seconds) {
  const m = methodById(method);
  const env = m.env({ ...defaults(m), ...settings }, { shape: 'disc', altitude: 0, ...context }, seconds);
  return { seconds, ...env, label: m.name, method: m.id };
}

export const step = (method, minutes, settings = {}) => ({ method, minutes, settings });
