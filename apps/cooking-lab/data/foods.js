// Foods for the bench. Compositions are grams per 100 g, rounded from USDA
// FoodData Central; freezing points and microwave depths are typical published
// values. Sizes are in metres.

import { fractions } from '../engine/props.js';

const make = (per100, rest) => ({ comp: fractions(per100), ...rest });

const beef = make({ water: 72.7, protein: 23.6, fat: 3.3, ash: 1.1 }, { freezingPoint: -1.7, kind: 'meat', juicy: 1, evaporation: 0.5, diffusivity: 4e-11, lightness: 45, penetration: 0.0099, render: 0.25, shrink: 1, across: 0.4 });
const groundBeef = make({ water: 62, protein: 17.4, fat: 20, ash: 0.9 }, { freezingPoint: -1.7, kind: 'meat', juicy: 0.9, drainSeconds: 300, evaporation: 0.5, diffusivity: 4e-11, lightness: 45, penetration: 0.0099, render: 0.7, renderSeconds: 150, shrink: 1, across: 0.4 });
const bacon = make({ water: 46.7, protein: 13.7, fat: 37.1, ash: 2.6 }, { freezingPoint: -5, kind: 'meat', juicy: 0.15, evaporation: 0.5, diffusivity: 4e-11, lightness: 60, penetration: 0.012, render: 0.65, renderSeconds: 120, drainSeconds: 300, shrink: 1, across: 0.4 });
const chicken = make({ water: 74, protein: 22.5, fat: 2.6, ash: 1.1 }, { freezingPoint: -1.5, kind: 'poultry', juicy: 0.85, evaporation: 0.5, diffusivity: 4e-11, lightness: 68, penetration: 0.01, render: 0.15, shrink: 1, across: 0.4 });
const pork = make({ water: 63, protein: 17.5, fat: 18, ash: 0.9 }, { freezingPoint: -1.7, kind: 'meat', juicy: 1, evaporation: 0.5, diffusivity: 4e-11, lightness: 55, penetration: 0.01, render: 0.35, shrink: 1, across: 0.4 });
const salmon = make({ water: 64.9, protein: 20.4, fat: 13.4, ash: 1.1 }, { freezingPoint: -2, kind: 'fish', juicy: 0.55, evaporation: 0.5, lightness: 62, penetration: 0.0089, render: 0.25, shrink: 1, across: 0.4 });
const eggWhite = make({ water: 87.6, protein: 10.9, fat: 0.2, carb: 0.7, ash: 0.6 }, { freezingPoint: -0.5, kind: 'white', lightness: 90, penetration: 0.01 });
const eggYolk = make({ water: 52.3, protein: 15.9, fat: 26.5, carb: 3.6, ash: 1.7 }, { freezingPoint: -0.6, kind: 'yolk', lightness: 75, penetration: 0.012 });
const potato = make({ water: 81.6, protein: 2.6, fat: 0.1, carb: 14.7, fiber: 2.1, ash: 1.1 }, { freezingPoint: -1.1, kind: 'potato', shrink: 0.7, lightness: 80, penetration: 0.009 });
const carrot = make({ water: 88.3, protein: 0.9, fat: 0.2, carb: 6.8, fiber: 2.8, ash: 1 }, { freezingPoint: -1.4, kind: 'carrot', shrink: 0.7, lightness: 65, penetration: 0.01 });
const broccoli = make({ water: 89.3, protein: 2.8, fat: 0.4, carb: 4, fiber: 2.6, ash: 0.9 }, { freezingPoint: -1, kind: 'broccoli', shrink: 0.7, lightness: 55, penetration: 0.0103, porosity: 0.15 });

const inch = 0.0254;

export const FOODS = [
  { id: 'steak', name: 'Beef steak', geometry: 'slab', materials: [beef], size: 1 * inch, min: 0.25 * inch, max: 3 * inch, sizeName: 'thickness', area: 0.015, browning: 2, safe: { f: 145, rest: 3, what: 'whole cuts of beef' } },
  { id: 'burger', name: 'Burger patty', geometry: 'slab', materials: [groundBeef], size: 0.75 * inch, min: 0.25 * inch, max: 1.5 * inch, sizeName: 'thickness', area: 0.0095, browning: 2, safe: { f: 160, what: 'ground beef' } },
  { id: 'bacon', name: 'Bacon slice', geometry: 'slab', materials: [bacon], size: 0.125 * inch, min: 0.0625 * inch, max: 0.25 * inch, sizeName: 'thickness', area: 0.008, browning: 1 },
  { id: 'chicken', name: 'Chicken breast', geometry: 'slab', materials: [chicken], size: 1.25 * inch, min: 0.5 * inch, max: 2.5 * inch, sizeName: 'thickness', area: 0.012, browning: 2, safe: { f: 165, what: 'all poultry' } },
  { id: 'salmon', name: 'Salmon fillet', geometry: 'slab', materials: [salmon], size: 1 * inch, min: 0.4 * inch, max: 2 * inch, sizeName: 'thickness', area: 0.012, browning: 1.5, safe: { f: 145, what: 'fish' } },
  { id: 'shoulder', name: 'Pork shoulder', geometry: 'cylinder', materials: [pork], size: 5 * inch, min: 2.5 * inch, max: 8 * inch, sizeName: 'width', length: 0.2, browning: 1.5, safe: { f: 145, rest: 3, what: 'whole cuts of pork' } },
  {
    id: 'egg', name: 'Egg in its shell', geometry: 'sphere', materials: [eggYolk, eggWhite], size: 1.8 * inch, min: 1.4 * inch, max: 2.3 * inch, sizeName: 'width',
    // The yolk is about a third of the egg by volume.
    materialAt: (f) => (f < 0.69 ? 0 : 1), browning: 0, firstCell: 0.0006, safe: { note: 'USDA: cook eggs until the yolk and white are firm' },
  },
  { id: 'potato', name: 'Potato', geometry: 'sphere', materials: [potato], size: 2.6 * inch, min: 0.75 * inch, max: 4 * inch, sizeName: 'width', browning: 1.5 },
  { id: 'fry', name: 'French fry', geometry: 'cylinder', materials: [potato], size: 0.375 * inch, min: 0.25 * inch, max: 0.75 * inch, sizeName: 'width', length: 0.09, browning: 2.5 },
  { id: 'carrot', name: 'Carrot', geometry: 'cylinder', materials: [carrot], size: 1 * inch, min: 0.25 * inch, max: 2 * inch, sizeName: 'width', length: 0.15, browning: 1.5 },
  { id: 'broccoli', name: 'Broccoli stem', geometry: 'cylinder', materials: [broccoli], size: 0.8 * inch, min: 0.3 * inch, max: 1.5 * inch, sizeName: 'width', length: 0.08, browning: 1.5 },
];

export const foodById = (id) => FOODS.find((f) => f.id === id) ?? FOODS[0];

/** Volume of one piece in m3, used to share out microwave power. */
export function pieceVolume(food, size) {
  if (food.geometry === 'slab') return food.area * size;
  if (food.geometry === 'sphere') return (Math.PI / 6) * size ** 3;
  return (Math.PI / 4) * size ** 2 * food.length;
}
