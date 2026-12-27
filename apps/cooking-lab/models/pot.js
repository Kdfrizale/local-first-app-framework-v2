// The soup pot: an energy balance for the liquid (burner in, losses and steam
// out), then the engine cooks the pieces of meat and vegetable in it.

import { airPressure, boilingPointAt, latentVapor, satPressure, vaporDensity } from '../engine/props.js';
import { simulate, average } from '../engine/sim.js';
import { axisymmetric } from '../engine/mesh.js';
import { interp, MEAT_LOSS } from '../engine/chem.js';
import { foodById } from '../data/foods.js';

// changes: { at (seconds), key: 'watts' | 'lid' | 'water' (liters added), value }
export const SOUP = { liters: 3, watts: 600, lid: false, width: 24, hours: 2, salt: 15, meat: 1.5, carrot: 1, altitude: 0, changes: [] };

export function cookSoup(input) {
  const p = { ...SOUP, ...input };
  const radius = p.width / 200;
  const surface = Math.PI * radius * radius;
  const boil = boilingPointAt(airPressure(p.altitude));
  let water = p.liters; // kg
  let t = 15;
  let time = 0;
  const end = p.hours * 3600;
  const dt = 2;
  const changes = [...(p.changes ?? [])].sort((a, b) => a.at - b.at);
  let watts = p.watts;
  let lid = p.lid;
  let added = 0;
  let next = 0;
  const track = [{ t: 0, temp: t, liters: water, watts, lid }];
  let boiledAt = null;
  while (time < end) {
    while (next < changes.length && changes[next].at <= time) {
      const c = changes[next++];
      if (c.key === 'watts') watts = c.value;
      if (c.key === 'lid') lid = c.value;
      if (c.key === 'water' && c.value > 0) {
        t = (t * water + 15 * c.value) / (water + c.value);
        water += c.value;
        added += c.value;
      }
    }
    const side = 2 * Math.PI * radius * (water / 1000 / surface) + surface;
    const losses = 10 * side * (t - 21) + (lid ? 4 : 10) * surface * (t - 21);
    // Steam leaving the open surface carries far more heat than the walls do.
    const vapor = Math.max(vaporDensity(satPressure(Math.min(t, boil)), t) - 0.01, 0);
    const evaporation = (lid ? 0.08 : 1) * 0.008 * vapor * surface; // kg/s
    let net = watts - losses - evaporation * latentVapor(t);
    water -= evaporation * dt;
    if (t >= boil - 0.01 && net > 0) {
      water -= ((net * (lid ? 0.85 : 1)) / latentVapor(boil)) * dt;
      net = 0;
      boiledAt ??= time;
    }
    t = Math.min(t + (net * dt) / (Math.max(water, 0.05) * 4186 + 900), boil);
    time += dt;
    if (time % 30 === 0) track.push({ t: time, temp: t, liters: Math.max(water, 0), watts, lid });
    if (water <= 0.05) break;
  }
  water = Math.max(water, 0);
  const rolling = t >= boil - 0.5 && watts > 700;

  // The pieces follow the pot's temperature, a stretch at a time.
  const steps = 16;
  const program = [];
  for (let i = 0; i < steps; i++) {
    const at = Math.min(Math.floor(((i + 0.5) / steps) * (track.length - 1)), track.length - 1);
    const face = { T: track[at].temp, h: track[at].temp >= boil - 0.5 ? 900 : 300 };
    program.push({ seconds: time / steps, top: face, side: face, bottom: face });
  }
  const piece = (food, size, length) => {
    const mesh = axisymmetric({ radius: size / 2, length, first: 0.001, maxZ: length / 8 });
    return { mesh, run: simulate({ mesh, materials: food.materials, startTemp: 8, program, snapshots: 60 }) };
  };
  const out = {
    input: p, track, boiledAt, rolling, finalTemp: t, boil,
    liters: water,
    reduced: 1 - water / (p.liters + added),
    saltPerLiter: water > 0 ? p.salt / water : Infinity,
  };
  if (p.meat > 0) {
    const { mesh, run } = piece(foodById('shoulder'), p.meat * 0.0254, p.meat * 0.0254);
    out.collagen = average(mesh, run.cells.collagen);
    out.juiceLost = average(mesh, Array.from(run.cells.peak, (x) => interp(MEAT_LOSS, x)));
    out.meatCentre = run.cells.peak[mesh.centre];
  }
  if (p.carrot > 0) {
    const { mesh, run } = piece(foodById('carrot'), p.carrot * 0.0254, 0.04);
    out.carrotSoft = 1 - average(mesh, run.cells.firm);
  }
  return out;
}
