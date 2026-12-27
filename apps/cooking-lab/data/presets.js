// Classic plans to load on the bench, each made to show one idea.

import { step } from './methods.js';

const inch = 0.0254;
const FRIDGE = 4;
const ROOM = 21;
const FROZEN = -18;

export const PRESETS = [
  { id: 'sear', name: 'Pan-seared steak', plan: { food: 'steak', size: 1 * inch, start: FRIDGE, steps: [step('pan', 9, { temp: 450, flip: 'once' }), step('rest', 5)] } },
  { id: 'reverse', name: 'Reverse sear (thick steak)', plan: { food: 'steak', size: 1.5 * inch, start: FRIDGE, steps: [step('oven', 55, { temp: 250 }), step('pan', 2.5, { temp: 500, flip: 'once' }), step('rest', 3)] } },
  { id: 'sousvide', name: 'Sous vide, then sear', plan: { food: 'steak', size: 1.5 * inch, start: FRIDGE, steps: [step('sousvide', 120, { temp: 131 }), step('pan', 1.5, { temp: 500, flip: 'once' })] } },
  { id: 'frozen-steak', name: 'Frozen steak straight to the pan', plan: { food: 'steak', size: 1.25 * inch, start: FROZEN, steps: [step('pan', 3, { temp: 500, flip: 'once' }), step('oven', 65, { temp: 275 }), step('rest', 5)] } },
  { id: 'bacon', name: 'Pan-fried bacon', plan: { food: 'bacon', size: 0.125 * inch, start: FRIDGE, steps: [step('pan', 8, { temp: 350, burner: 'hold', flip: '30' })] } },
  { id: 'chicken', name: 'Roast chicken breast', plan: { food: 'chicken', size: 1.25 * inch, start: FRIDGE, steps: [step('oven', 35, { temp: 425 }), step('rest', 6)] } },
  { id: 'brisket', name: 'Low and slow pork shoulder', plan: { food: 'shoulder', size: 5 * inch, start: FRIDGE, steps: [step('smoke', 720, { temp: 250, pan: 'yes' }), step('rest', 45)] } },
  { id: 'braise', name: 'Braised pork shoulder', plan: { food: 'shoulder', size: 3 * inch, start: FRIDGE, steps: [step('simmer', 180, { temp: 200 })] } },
  { id: 'pressure', name: 'Pressure-cooked pork', plan: { food: 'shoulder', size: 3 * inch, start: FRIDGE, steps: [step('pressure', 60, { psi: '12' })] } },
  { id: 'jammy', name: 'Jammy egg', plan: { food: 'egg', size: 1.8 * inch, start: FRIDGE, steps: [step('boil', 7), step('fridge', 10)] } },
  { id: 'slow-egg', name: '63° egg (sous vide)', plan: { food: 'egg', size: 1.8 * inch, start: FRIDGE, steps: [step('sousvide', 60, { temp: 146 })] } },
  { id: 'baked-potato', name: 'Baked potato', plan: { food: 'potato', size: 2.6 * inch, start: ROOM, steps: [step('oven', 60, { temp: 400 }), step('rest', 5)] } },
  { id: 'microwave-potato', name: 'Microwaved potato', plan: { food: 'potato', size: 2.6 * inch, start: ROOM, steps: [step('microwave', 5, { watts: '1100', level: '1' }), step('rest', 3)] } },
  { id: 'fries', name: 'Twice-cooked fries', plan: { food: 'fry', size: 0.375 * inch, start: ROOM, steps: [step('simmer', 8, { temp: 170 }), step('rest', 5), step('fry', 1, { temp: 375 }), step('freeze', 40, { temp: 0 }), step('fry', 3, { temp: 350 })] } },
  { id: 'broccoli', name: 'Steamed broccoli', plan: { food: 'broccoli', size: 0.8 * inch, start: FRIDGE, steps: [step('steam', 5)] } },
  { id: 'carrot', name: 'Roasted carrot', plan: { food: 'carrot', size: 1 * inch, start: ROOM, steps: [step('convection', 30, { temp: 425 })] } },
  { id: 'thaw', name: 'Thawing in the microwave', plan: { food: 'steak', size: 1.5 * inch, start: FROZEN, steps: [step('microwave', 4, { watts: '1100', level: '0.3' })] } },
  { id: 'salmon', name: 'Gentle oven salmon', plan: { food: 'salmon', size: 1 * inch, start: FRIDGE, steps: [step('oven', 35, { temp: 275 }), step('rest', 3)] } },
];
