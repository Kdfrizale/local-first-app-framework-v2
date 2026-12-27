// What heat does to the food. Each rule says where its numbers come from and
// how far to trust them: 'measured' (published values), 'fitted' (published
// kinetics carried to another food) or 'estimate' (tuned to ordinary cooking).

import { R_GAS } from './props.js';

const HALF = Math.log(2);

/** Arrhenius rate from a rate known at one temperature. */
export const rateAt = (t, ref, kRef, ea) => kRef * Math.exp((-ea / R_GAS) * (1 / (t + 273.15) - 1 / (ref + 273.15)));

/** Straight-line interpolation through [[x, y], ...]. */
export function interp(points, x) {
  if (x <= points[0][0]) return points[0][1];
  for (let i = 1; i < points.length; i++) {
    const [x1, y1] = points[i];
    if (x <= x1) {
      const [x0, y0] = points[i - 1];
      return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
    }
  }
  return points.at(-1)[1];
}

// Browning: Purlis & Salvadori (2009), measured on bread crust. Lightness L*
// falls at a first-order rate set by temperature and water activity (per minute).
export function browningRate(t, activity) {
  const aw = Math.min(Math.max(activity, 0.05), 1);
  return (7.9233e6 + 2.7397e6 / aw) * Math.exp(-(8701.5 + 49.474 / aw) / (t + 273.15));
}

// Egg yolk: gelling takes about an hour at 64 C, with an activation energy of
// 469 kJ/mol (Vega & Mercade-Prieto, 2011). Returns 1/seconds.
export const yolkRate = (t) => rateAt(t, 64, 1 / 3600, 469000);

// Collagen to gelatin: no measured rate constant was found that could be
// checked, so this is an estimate tuned to common practice (about half gone in
// 1.5 hours at 90 C, or a day and a half at 60 C). Returns 1/seconds.
export const collagenRate = (t) => (t < 55 ? 0 : rateAt(t, 90, HALF / 5400, 106000));

// Softening of vegetables, first order: rate at 100 C (per minute) and Ea
// (J/mol), from Mansfield (1974) as tabulated by Lee (2017).
export const SOFTENING = {
  potato: { k100: 0.298, ea: 115100 },
  carrot: { k100: 0.126, ea: 159000 },
  broccoli: { k100: 0.217, ea: 54400 },
};

// Green fading: chlorophyll in broccoli breaks down with Ea = 69 kJ/mol
// (measured 80-120 C). The speed at 100 C is an estimate.
export const chlorophyllRate = (t) => (t < 50 ? 0 : rateAt(t, 100, 0.06 / 60, 69000));

// Juice squeezed out of beef muscle heated for 30 minutes (Christensen et al.
// and others, as measured in Foods 2020, 9, 1289). Fraction of weight.
export const MEAT_LOSS = [[20, 0], [40, 0.02], [50, 0.09], [60, 0.19], [70, 0.305], [80, 0.37], [95, 0.41]];

/** Starch gelatinisation by the hottest a spot has been: wheat, with water to hand. */
export const starchSet = (peak) => Math.min(Math.max((peak - 55) / (72 - 55), 0), 1);

export function createTracker(mesh, materials, mat, browningSpeed) {
  const n = mesh.cells.length;
  const nb = mesh.bounds.length;
  const peak = new Float32Array(n).fill(-300);
  const lightness = new Float32Array(n);
  const start = new Float32Array(n);
  const collagen = new Float32Array(n);
  const yolk = new Float32Array(n);
  const firm = new Float32Array(n).fill(1);
  const green = new Float32Array(n).fill(1);
  const skin = new Float32Array(nb); // lightness of each open face
  let started = false;
  for (let i = 0; i < n; i++) start[i] = lightness[i] = materials[mat[i]].lightness ?? 70;
  mesh.bounds.forEach((b, j) => (skin[j] = start[b.cell]));

  const brownStep = (L, dt, t, aw) => {
    if (t < 105 || aw > 0.75) return L;
    return Math.max(L * Math.exp((-browningRate(t, aw) * browningSpeed * dt) / 60), 8);
  };

  return {
    update(dt, temp, mw, solids, surface, activity) {
      for (let i = 0; i < n; i++) {
        const t = temp[i];
        const m = materials[mat[i]];
        if (!started || t > peak[i]) peak[i] = t;
        const x = mw[i] / solids(i);
        if (t >= 105) lightness[i] = brownStep(lightness[i], dt, t, 1 - Math.exp(-x / 0.12));
        if (t > 55) collagen[i] += (1 - collagen[i]) * (1 - Math.exp(-collagenRate(t) * dt));
        if (m.kind === 'yolk' && t > 55) yolk[i] = Math.min(yolk[i] + yolkRate(t) * dt, 4);
        const soft = SOFTENING[m.kind];
        if (soft && t > 50) firm[i] *= Math.exp((-rateAt(t, 100, soft.k100, soft.ea) * dt) / 60);
        if (m.kind === 'broccoli') green[i] *= Math.exp(-chlorophyllRate(t) * dt);
      }
      // The very skin of the food runs hotter and drier than the outer cell.
      for (let b = 0; b < nb; b++) skin[b] = brownStep(skin[b], dt, surface[b], activity[b]);
      started = true;
    },
    browning() {
      // The average and the darkest of each side.
      const side = (name) => {
        let sum = 0;
        let area = 0;
        mesh.bounds.forEach((b, j) => {
          if (b.side !== name) return;
          sum += skin[j] * b.area;
          area += b.area;
        });
        return area ? sum / area : null;
      };
      const flat = side('top') ?? side('side');
      return { cells: Float32Array.from(lightness), faces: Float32Array.from(skin), top: flat, bottom: side('bottom') ?? flat, side: side('side') ?? flat };
    },
    state: () => ({ yolk: Float32Array.from(yolk), green: Float32Array.from(green) }),
    result() {
      const b = this.browning();
      return { peak, lightness, start, collagen, yolk, firm, green, faces: skin, surfaceL: { top: b.top, bottom: b.bottom, side: b.side } };
    },
  };
}
