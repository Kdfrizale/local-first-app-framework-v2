// The sugar pot: water boils away, the syrup gets more concentrated, and its
// boiling point climbs. An energy balance over the measured boiling points.

import { airPressure, boilingPointAt, fToC, latentVapor } from '../engine/props.js';
import { interp } from '../engine/chem.js';

// Sugar share against boiling point at sea level, in F. From 80% up these are
// the Exploratorium's candy stages; the dilute end is standard solution data.
const CURVE = [[0, 212], [0.4, 214.5], [0.6, 217.5], [0.7, 223], [0.8, 232.5], [0.85, 237.5], [0.87, 247.5], [0.92, 257.5], [0.95, 280], [0.99, 305], [0.999, 320]];

export const STAGES = [
  { name: 'Thread', from: 230, to: 235, use: 'Syrups and glazes' },
  { name: 'Soft ball', from: 235, to: 245, use: 'Fudge, fondant, pralines' },
  { name: 'Firm ball', from: 245, to: 250, use: 'Caramel candies' },
  { name: 'Hard ball', from: 250, to: 270, use: 'Nougat, marshmallows' },
  { name: 'Soft crack', from: 270, to: 300, use: 'Saltwater taffy, butterscotch' },
  { name: 'Hard crack', from: 300, to: 320, use: 'Lollipops, brittle' },
  { name: 'Light caramel', from: 320, to: 338, use: 'Pale caramel' },
  { name: 'Brown caramel', from: 338, to: 350, use: 'Caramel sauce' },
  { name: 'Burnt', from: 350, to: 999, use: 'Bitter; start again' },
];

export const stageAt = (f) => STAGES.filter((s) => f >= s.from).at(-1) ?? null;

// changes: { at (seconds), key: 'watts' | 'water' (grams added) | 'off', value }
export const POT = { sugar: 400, water: 150, watts: 1000, pull: 238, altitude: 0, changes: [] };

/** Sea-level boiling point in F for a sugar share, shifted for altitude. */
export function syrupBoils(share, altitude = 0) {
  const shift = (boilingPointAt(airPressure(altitude)) - 100) * 1.8;
  return interp(CURVE, share) + shift;
}

export function cookSugar(input) {
  const p = { ...POT, ...input };
  const sugar = p.sugar / 1000;
  let water = p.water / 1000;
  const potHeat = 300; // J/K for the pan that moves with the syrup
  const target = fToC(p.pull);
  let t = 21;
  let time = 0;
  const dt = 1;
  const track = [];
  const reached = [];
  const boilsC = () => fToC(syrupBoils(sugar / (sugar + water), p.altitude));
  const heatCapacity = () => water * 4180 + sugar * (t > 160 ? 2400 : 1500) + potHeat;
  // Up a mountain every stage arrives at a lower reading.
  const altitudeDrop = 212 - syrupBoils(0, p.altitude);
  const changes = [...(p.changes ?? [])].sort((a, b) => a.at - b.at);
  let watts = p.watts;
  let next = 0;
  let off = false;
  const record = () => track.push({ t: time, temp: t, water: water * 1000, share: sugar / (sugar + water), watts });
  record();
  while (t < target && time < 3 * 3600) {
    while (next < changes.length && changes[next].at <= time) {
      const c = changes[next++];
      if (c.key === 'watts') watts = c.value;
      if (c.key === 'water') {
        // Cold water in cools the syrup and thins it.
        const added = c.value / 1000;
        const cap = heatCapacity();
        t = (t * cap + 20 * added * 4180) / (cap + added * 4180);
        water += added;
      }
      if (c.key === 'off') off = true;
    }
    if (off) break;
    const losses = 9 * 0.05 * (t - 21);
    const power = watts - losses;
    const boil = boilsC();
    if (power > 0 && water > 0.0005 && t >= boil - 0.05) {
      water = Math.max(water - (power * dt) / latentVapor(t), 0);
      t = Math.max(t, boilsC());
    } else {
      t += (power * dt) / heatCapacity();
      if (water > 0.0005) t = Math.min(t, boil);
    }
    time += dt;
    const stage = stageAt((t * 9) / 5 + 32 + altitudeDrop);
    if (stage && reached.at(-1)?.name !== stage.name) reached.push({ name: stage.name, t: time });
    if (time % 5 === 0) record();
  }
  record();
  const pulled = t;
  // Off the heat, the hotter pan base keeps feeding the syrup (an estimate).
  const baseExtra = watts / 80;
  const carry = (250 * baseExtra) / (heatCapacity() + 250);
  const peak = pulled + carry;
  const peakF = (peak * 9) / 5 + 32;
  return {
    input: p, track, reached, seconds: time,
    pulledF: (pulled * 9) / 5 + 32,
    peakF,
    stage: stageAt(peakF + altitudeDrop),
    carryF: carry * 1.8,
    waterLeft: water * 1000,
  };
}
