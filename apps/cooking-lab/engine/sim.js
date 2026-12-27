// The heat and water engine.
//
// A food is cut into cells (see mesh.js). Each cell holds energy, water and fat.
// Every time step:
//   1. heat conducts between neighbouring cells (Fourier's law), up, down and
//      sideways,
//   2. the surfaces trade heat with the pan, water, oil, air or oven walls
//      (convection, contact, radiation), and water evaporates or condenses,
//   3. a cell that would pass the boiling point boils water off instead. The
//      drying front is tracked inside the cell, so a crust grows smoothly
//      rather than one cell at a time,
//   4. water creeps from wetter cells to drier ones; meat wrings out juice and
//      fat renders out as it heats; the food shrinks by what it loses,
//   5. microwaves, if on, put energy into cells that hold liquid water.
// The pan, the fryer oil and the pot of water are bodies of their own: they
// cool when food goes in and recover as the burner feeds them. The oven takes
// minutes to reach a new setting. Freezing and thawing are handled through the
// energy itself, so the latent heat of ice is paid in full.
//
// A cook is a list of segments, each with its own controls. Changing something
// halfway is just a new segment, so everything before it happens exactly as it
// did. Left out: gas moving through pores, frying oil soaking in, uneven
// shrinking and curling, hot and cold spots in ovens and pans.

import {
  COMPONENTS, LATENT_FUSION, SIGMA, iceShare, latentVapor, satPressure,
  boilingPointAt, airPressure, vaporDensity, PSI,
} from './props.js';
import { createTracker, interp, MEAT_LOSS } from './chem.js';
import { createPan } from './pan.js';

const T_LO = -60;
const T_HI = 340;
const T_STEP = 0.5;
const N_T = Math.round((T_HI - T_LO) / T_STEP) + 1;

// How long squeezed-out juice takes to drain, the share of it that wets the
// surface rather than dripping, and how fast fat renders at 100 C (estimates).
const JUICE_DRAIN_SECONDS = 900;
const JUICE_TO_SURFACE = 0.25;
const RENDER_SECONDS = 700;
const RESIDUAL_WATER = 0.02; // kg per kg dry matter that never boils off here
const EMISSIVITY = 0.9;
const FILM_LIMIT = 0.25; // kg of juice per m2 before it runs off
const OVEN_HEATS = 240; // seconds: how fast an oven closes on a higher setting
const OVEN_COOLS = 600;
const VENT_SECONDS = 45; // how fast humid air clears once steam is off

const DRY = ['protein', 'carb', 'fiber', 'ash'];

/** Enthalpy tables per kg of lean dry matter, of fat and of water. */
function tables(material) {
  const comp = material.comp;
  const leanTotal = DRY.reduce((s, k) => s + (comp[k] ?? 0), 0) || 1;
  const tf = material.freezingPoint ?? -1;
  const dry = new Float64Array(N_T);
  const fat = new Float64Array(N_T);
  const water = new Float64Array(N_T);
  let sumDry = 0;
  let sumFat = 0;
  let sensible = 0;
  for (let i = 0; i < N_T; i++) {
    const t = T_LO + i * T_STEP;
    if (material.constant) {
      // Fixed properties, used only to check the engine against exact answers.
      dry[i] = material.constant.cp * (t - T_LO);
      water[i] = (material.constant.waterCp ?? 0) * (t - T_LO);
      continue;
    }
    if (i > 0) {
      const m = t - T_STEP / 2;
      let cp = 0;
      for (const k of DRY) cp += ((comp[k] ?? 0) / leanTotal) * COMPONENTS[k].cp(Math.min(m, 150));
      sumDry += cp * T_STEP;
      sumFat += COMPONENTS.fat.cp(Math.min(m, 150)) * T_STEP;
      const s = iceShare(m, tf);
      sensible += ((1 - s) * COMPONENTS.water.cp(Math.min(Math.max(m, 0), 150)) + s * COMPONENTS.ice.cp(Math.min(m, 0))) * T_STEP;
    }
    dry[i] = sumDry;
    fat[i] = sumFat;
    water[i] = sensible + LATENT_FUSION * (1 - iceShare(t, tf));
  }
  return { dry, fat, water };
}

const lookup = (table, t) => {
  const x = (Math.min(Math.max(t, T_LO), T_HI - 1e-6) - T_LO) / T_STEP;
  const i = Math.floor(x);
  return table[i] + (table[i + 1] - table[i]) * (x - i);
};

/** Water activity of a surface from its moisture (kg water per kg dry matter). */
export const waterActivity = (x) => Math.min(1, 1 - Math.exp(-x / 0.12));

/** Thermal conductivity, W/(m K). moisture and fat are per kg of lean dry matter. */
export function conductivity(material, t, moisture, fat) {
  if (material.constant) return moisture > 0.01 ? material.constant.kWet ?? material.constant.k : material.constant.k;
  const comp = material.comp;
  const tf = material.freezingPoint ?? -1;
  const leanTotal = DRY.reduce((s, k) => s + (comp[k] ?? 0), 0) || 1;
  const tc = Math.min(Math.max(t, -40), 150);
  const s = iceShare(tc, tf);
  let vol = 0;
  let k = 0;
  const add = (c, mass) => {
    if (mass <= 0) return;
    const v = mass / COMPONENTS[c].rho(tc);
    vol += v;
    k += v * COMPONENTS[c].k(tc);
  };
  for (const c of DRY) add(c, (comp[c] ?? 0) / leanTotal);
  add('fat', fat ?? (comp.fat ?? 0) / leanTotal);
  add('water', moisture * (1 - s));
  add('ice', moisture * s);
  k = vol > 0 ? k / vol : 0.2;
  // Food that has dried out is full of air, a poor conductor. Published values
  // for dried foods and crusts are about 0.05 to 0.15.
  const porosity = material.porosity ?? 0;
  if (moisture < 0.15) k = Math.min(k, porosity ? 0.1 : 0.15);
  if (porosity > 0) {
    k = (k * 2 * (1 - porosity)) / (2 + porosity) + 0.026 * porosity;
    // A dried-out crust is a much poorer conductor still: published values for
    // bread crust are around 0.055.
    if (moisture < 0.1) k = Math.min(k, 0.07);
    // Steam evaporating on the hot side of a bubble and condensing on the cold
    // side carries heat: the main way a porous crumb heats up.
    if (t > 40 && moisture > 0.1) {
      const tt = Math.min(t, 99);
      const slope = vaporDensity(satPressure(tt + 1), tt + 1) - vaporDensity(satPressure(tt - 1), tt - 1);
      k += porosity * 2.6e-5 * latentVapor(tt) * (slope / 2);
    }
  }
  return k;
}

const massFraction = (p, pressure) => {
  const y = Math.min(p / pressure, 0.985);
  return (18 * y) / (18 * y + 29 * (1 - y));
};

/** Heat (W/m2) into a surface at ts, and the water (kg/m2 s) leaving it. */
function surfaceFlux(face, ts, supply, activity, pressure, tBoil) {
  let q = 0;
  let vapor = 0;
  if (face.h) q += face.h * (face.T - ts);
  if (face.radT != null) q += EMISSIVITY * SIGMA * (face.radF ?? 1) * ((face.radT + 273.15) ** 4 - (ts + 273.15) ** 4);
  if (face.open) {
    const ys = massFraction(activity * satPressure(Math.min(ts, tBoil)), pressure);
    const yi = massFraction(face.vaporPressure ?? 1200, pressure);
    let b = (ys - yi) / (1 - ys);
    if (b < 0) {
      // Water only condenses on a surface colder than the air's dew point,
      // however dry that surface is.
      const wet = massFraction(satPressure(Math.min(ts, tBoil)), pressure);
      b = Math.min((wet - yi) / (1 - wet), 0);
    }
    const coefficient = (face.hMass ?? face.h) / 905; // Lewis relation
    vapor = coefficient * Math.log(Math.max(1 + b, 0.05));
    // No more can evaporate than water arrives at the surface.
    if (vapor > supply) vapor = supply;
    q -= vapor * latentVapor(ts);
  }
  return { q, vapor };
}

/**
 * The surface temperature that balances heat arriving and conducting inward.
 * Also leaves in `give` how fast the surroundings' heat falls as it warms.
 */
let give = 0;
function solveSurface(face, guess, tCell, g, supply, activity, pressure, tBoil) {
  let ts = guess;
  give = 0;
  for (let i = 0; i < 7; i++) {
    const f = surfaceFlux(face, ts, supply, activity, pressure, tBoil).q + g * (tCell - ts);
    const f2 = surfaceFlux(face, ts + 0.05, supply, activity, pressure, tBoil).q + g * (tCell - ts - 0.05);
    const slope = (f2 - f) / 0.05;
    if (!slope) break;
    give = Math.max(-slope - g, 0);
    const step = Math.min(Math.max(-f / slope, -40), 40);
    ts += step;
    if (Math.abs(step) < 0.01) break;
  }
  return Math.min(Math.max(ts, -50), 330);
}

/**
 * Cook something.
 *
 * spec.mesh        from mesh.js
 * spec.materials   list of { comp, freezingPoint, porosity, penetration, ... }
 * spec.materialAt  (cell) -> index into materials
 * spec.startTemp   C
 * spec.program     [{ seconds, label, top, bottom, side, pan, bath, chamber,
 *                     microwave, pressurePsi, flipEvery, flipAt }]
 * spec.shape       optional (state) -> { sr, sz }: stretch of the mesh
 * spec.pieceVolume m3, used to share out microwave power
 * spec.altitude    metres
 * spec.until       optional (temps) -> true to stop early, asked at each snapshot
 */
export function simulate(spec) {
  const { mesh, materials } = spec;
  const program = spec.program.filter((s) => s.seconds > 0);
  const total = program.reduce((s, x) => s + x.seconds, 0);
  const n = mesh.cells.length;
  const { nf, nb, faces, bounds } = mesh;
  const altitude = spec.altitude ?? 0;
  const start = spec.startTemp ?? 20;
  const tabs = materials.map(tables);

  const mat = new Int8Array(n);
  const md = new Float64Array(n); // lean dry matter, kg
  const mf = new Float64Array(n); // fat, kg
  const mw = new Float64Array(n); // water, kg
  const mf0 = new Float64Array(n);
  const mw0 = new Float64Array(n);
  const mass0 = new Float64Array(n);
  const energy = new Float64Array(n);
  const temp = new Float64Array(n).fill(start);
  const k = new Float64Array(n);
  const kDry = new Float64Array(n);
  const boiled = new Float64Array(n); // water boiled off here, kg
  const front = new Float64Array(n).fill(-1); // dried share of a boiling cell
  const released = new Float64Array(n);
  const rendered = new Float64Array(n);
  const index = new Int32Array(n);

  const enthalpy = (i, t) => {
    const tab = tabs[mat[i]];
    return md[i] * lookup(tab.dry, t) + mf[i] * lookup(tab.fat, t) + mw[i] * lookup(tab.water, t);
  };
  const temperatureOf = (i) => {
    const tab = tabs[mat[i]];
    const a = md[i];
    const b = mf[i];
    const c = mw[i];
    const e = energy[i];
    let j = index[i];
    while (j < N_T - 2 && a * tab.dry[j + 1] + b * tab.fat[j + 1] + c * tab.water[j + 1] < e) j++;
    while (j > 0 && a * tab.dry[j] + b * tab.fat[j] + c * tab.water[j] > e) j--;
    index[i] = j;
    const lo = a * tab.dry[j] + b * tab.fat[j] + c * tab.water[j];
    const hi = a * tab.dry[j + 1] + b * tab.fat[j + 1] + c * tab.water[j + 1];
    return T_LO + T_STEP * (j + (hi > lo ? (e - lo) / (hi - lo) : 0));
  };

  for (let i = 0; i < n; i++) {
    mat[i] = spec.materialAt ? spec.materialAt(mesh.cells[i]) : 0;
    const m = materials[mat[i]];
    const water = m.comp.water ?? 0;
    const fatShare = m.comp.fat ?? 0;
    let v = 0;
    for (const c of ['water', 'fat', ...DRY]) v += (m.comp[c] ?? 0) / COMPONENTS[c].rho(20);
    const density = m.constant ? m.constant.rho : (1 - (m.porosity ?? 0)) / v;
    const mass = density * mesh.volume[i];
    if (m.constant) {
      md[i] = mass;
      mw[i] = mass * (m.constant.water ?? 0);
    } else {
      md[i] = mass * (1 - water - fatShare);
      mf[i] = mass * fatShare;
      mw[i] = mass * water;
    }
    mf0[i] = mf[i];
    mw0[i] = mw[i];
    mass0[i] = md[i] + mf[i] + mw[i];
    index[i] = Math.floor((start - T_LO) / T_STEP);
    energy[i] = enthalpy(i, start);
  }
  const lean = materials.map((m) => DRY.reduce((s, c) => s + (m.comp[c] ?? 0), 0) || 1);
  const residual = (i) => (materials[mat[i]].constant ? 0 : RESIDUAL_WATER * (md[i] + mf[i]));
  const solids = (i) => md[i] + mf[i];
  const massStart = mass0.reduce((a, b) => a + b, 0);

  // Geometry, stretched as the food shrinks, swells or spreads.
  const volume0 = mesh.volume.reduce((a, b) => a + b, 0);
  const area = new Float64Array(nf);
  const da = new Float64Array(nf);
  const db = new Float64Array(nf);
  const bArea = new Float64Array(nb);
  const bd = new Float64Array(nb);
  let sr = 1;
  let sz = 1;
  const stretch = (r, z) => {
    sr = r;
    sz = z;
    const round = mesh.kind === 'sphere';
    for (let f = 0; f < nf; f++) {
      const face = faces[f];
      const radial = face.dir === 'r';
      area[f] = face.area * (round ? r * r : radial ? r * z : r * r);
      da[f] = face.da * (radial ? r : z);
      db[f] = face.db * (radial ? r : z);
    }
    for (let b = 0; b < nb; b++) {
      const bound = bounds[b];
      const radial = bound.dir === 'r';
      bArea[b] = bound.area * (round ? r * r : radial ? r * z : r * r);
      bd[b] = bound.d * (radial ? r : z);
    }
  };
  stretch(1, 1);

  // The nearest open face to each cell, for juice working its way out.
  const nearest = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    const c = mesh.cells[i];
    let best = 0;
    let far = Infinity;
    for (let b = 0; b < nb; b++) {
      const bound = bounds[b];
      const d = bound.side === 'side' ? (mesh.radius ?? 0) - (c.r ?? 0) : bound.side === 'top' ? (mesh.length ?? 0) - (c.z ?? 0) : c.z ?? 0;
      const off = bound.dir === 'z' ? Math.abs((bound.r ?? 0) - (c.r ?? 0)) : Math.abs((bound.z ?? 0) - (c.z ?? 0));
      const away = Math.abs(d) + off * 2;
      if (away < far) {
        far = away;
        best = b;
      }
    }
    nearest[i] = best;
  }

  const film = new Float64Array(nb); // free juice on each surface cell, kg
  const ts = new Float64Array(nb).fill(start);
  const tsSum = new Float64Array(nb);
  let tsTime = 0;
  const bDry = new Float64Array(nb).fill(1); // water activity used for browning
  const tracker = createTracker(mesh, materials, mat, spec.browning ?? 1);

  // What the surroundings are doing now.
  let flipped = false;
  let pan = null;
  let bath = null;
  let chamber = null;
  let seg = program[0];
  let pressure = airPressure(altitude);
  let tBoil = boilingPointAt(pressure);

  // Ledger: every joule and gram is accounted for, so tests can check it.
  const energy0 = energy.reduce((a, b) => a + b, 0);
  const ledger = { heatIn: 0, microwave: 0, boiled: 0, carried: 0 };
  let vaporLost = 0;
  let drip = 0;
  let fatOut = 0;

  const snaps = [];
  const snapEvery = total / (spec.snapshots ?? 160);
  let time = 0;
  let nextSnap = 0;
  let step = 0;
  let dt = 0.05;
  let sinceTrack = 0;
  let sinceShape = 0;
  let segStart = 0;
  let flips = []; // times still to come in this segment
  let nextEvery = Infinity;
  const trackEvery = Math.min(Math.max(total / 4000, 0.5), 2);
  const flux = new Float64Array(n);
  const conductance = new Float64Array(n);
  const vaporFlux = new Float64Array(nb);
  const surfaceHeat = new Float64Array(nb);

  const enter = (next) => {
    seg = next;
    pressure = airPressure(altitude) + (next.pressurePsi ?? 0) * PSI;
    tBoil = boilingPointAt(pressure);
    // A pan, pot or oven left behind starts fresh (preheated) next time.
    if (!next.pan) pan = null;
    else if (!pan || pan.key !== next.pan.key) pan = createPan(next.pan);
    else pan.set(next.pan);
    if (!next.bath) bath = null;
    else {
      const b = next.bath;
      if (!bath || bath.kind !== b.kind) bath = { kind: b.kind, T: Math.min(b.set, tBoil) };
      Object.assign(bath, b);
    }
    if (!next.chamber) chamber = null;
    else {
      const target = next.chamber;
      if (!chamber) chamber = { T: target.T, vapor: target.vaporPressure };
      chamber.target = target;
    }
    flips = (next.flipAt ?? []).map((s) => time + s).sort((a, b) => a - b);
    nextEvery = next.flipEvery ? time + next.flipEvery : Infinity;
    if (flips[0] <= time + 1e-9) {
      flipped = !flipped;
      flips.shift();
    }
  };

  /** The setting of the surroundings that a boundary sees right now. */
  const faceFor = (bound) => {
    let side = bound.side;
    if (flipped && side !== 'side') side = side === 'top' ? 'bottom' : 'top';
    return side in seg ? seg[side] : seg.top;
  };

  /** Fill in the live temperature of an oven, pan or bath. */
  const live = (face, bound) => {
    if (face.chamber) {
      // 'sealed' is a tray in the oven: it follows the oven but lets no water out.
      return { T: chamber.T, h: face.h, radT: face.radF === 0 ? null : chamber.T, radF: face.radF, open: !face.sealed, vaporPressure: chamber.vapor };
    }
    if (face.bath) return { T: bath.T, h: bath.T >= tBoil - 0.5 && bath.kind === 'water' ? face.hBoil ?? face.h : face.h };
    if (face.pan) return { T: pan.at((bound.r ?? 0) * sr), h: face.h };
    return face;
  };

  function mass() {
    let s = 0;
    for (let i = 0; i < n; i++) s += md[i] + mf[i] + mw[i];
    for (let b = 0; b < nb; b++) s += film[b];
    return s;
  }

  const snapshot = (segment) => {
    const surface = (name) => {
      let sum = 0;
      let a = 0;
      for (let b = 0; b < nb; b++) {
        if (bounds[b].side !== name) continue;
        sum += (tsTime ? tsSum[b] / tsTime : ts[b]) * bArea[b];
        a += bArea[b];
      }
      return a ? sum / a : null;
    };
    const top = surface('top');
    const side = surface('side');
    snaps.push({
      t: time,
      stage: segment,
      temps: Float32Array.from(temp),
      water: Float32Array.from(mw, (w, i) => w / solids(i)),
      brown: tracker.browning(),
      ...tracker.state(),
      surfaceTop: top ?? side,
      surfaceBottom: surface('bottom'),
      surfaceSide: side,
      surfaces: Float32Array.from(ts, (v, b) => (tsTime ? tsSum[b] / tsTime : v)),
      pan: pan ? { centre: pan.at(0), edge: pan.at(pan.radius) } : null,
      bath: bath ? bath.T : null,
      chamber: chamber ? chamber.T : null,
      ambient: pan ? pan.at(0) : bath ? bath.T : chamber ? chamber.T : seg.ambient ?? null,
      flipped,
      sr,
      sz,
      lost: (massStart - mass()) / massStart,
      drip,
      fatOut,
      vapor: vaporLost,
    });
    tsSum.fill(0);
    tsTime = 0;
  };

  const properties = () => {
    for (let i = 0; i < n; i++) {
      const m = materials[mat[i]];
      const leanMass = md[i] || 1;
      // Water and fat per kg of lean dry matter.
      k[i] = conductivity(m, temp[i], mw[i] / leanMass, mf[i] / leanMass);
      kDry[i] = m.constant ? m.constant.k : conductivity(m, Math.max(temp[i], tBoil), (RESIDUAL_WATER * solids(i)) / leanMass, mf[i] / leanMass);
    }
  };

  // Resistance on one side of a cell: from its node to a face. A boiling cell
  // has a dry part toward the heat and a wet part away from it.
  const reach = (i, d, hot) => {
    if (front[i] < 0) return d / k[i];
    return hot ? (Math.max(front[i], 0.02) * 2 * d) / kDry[i] : (Math.max(1 - front[i], 0.02) * 2 * d) / k[i];
  };

  enter(program[0]);
  properties();
  snapshot(0);
  nextSnap = snapEvery;
  let stopped = false;

  for (let si = 0; si < program.length; si++) {
    if (si) enter(program[si]);
    const end = segStart + program[si].seconds;
    step = 0;

    while (time < end - 1e-9) {
      if (step % 25 === 0) properties();

      // Conduction between cells.
      flux.fill(0);
      conductance.fill(0);
      for (let f = 0; f < nf; f++) {
        const a = faces[f].a;
        const b = faces[f].b;
        const ta = temp[a];
        const tb = temp[b];
        const g = area[f] / (reach(a, da[f], tb > ta) + reach(b, db[f], ta > tb));
        const q = g * (ta - tb);
        flux[a] -= q;
        flux[b] += q;
        conductance[a] += g;
        conductance[b] += g;
      }

      // Surfaces.
      let panLoad = null;
      let bathHeat = 0;
      vaporFlux.fill(0);
      surfaceHeat.fill(0);
      for (let b = 0; b < nb; b++) {
        const bound = bounds[b];
        const i = bound.cell;
        const setting = faceFor(bound);
        if (!setting) continue;
        const parts = setting.mix;
        const count = parts ? parts.length : 1;
        const m = materials[mat[i]];
        const spare = Math.max(mw[i] - residual(i), 0);
        const juice = Math.min((film[b] * dt) / 60, film[b]);
        const dried = front[i] > 0.05;
        const supply = ((dried ? 0 : spare) + juice) / (bArea[b] * dt);
        const x = mw[i] / solids(i);
        const activity = film[b] > 0.01 * bArea[b] ? 1 : dried ? 0.15 : waterActivity(x);
        let heat = 0;
        let vapor = 0;
        let skin = 0;
        let cond = 0;
        for (let p = 0; p < count; p++) {
          const part = parts ? parts[p][0] : setting;
          const weight = parts ? parts[p][1] : 1;
          const face = live(part, bound);
          const hot = (face.radT ?? face.T) > temp[i];
          const g = 1 / reach(i, bd[b], hot);
          // Some surfaces give up water less readily than an open dish would.
          const eased = face.open && m.evaporation ? { ...face, hMass: (face.hMass ?? face.h) * m.evaporation } : face;
          const t = solveSurface(eased, ts[b], temp[i], g, supply, activity, pressure, tBoil);
          const into = g * (t - temp[i]) * bArea[b] * weight;
          heat += into;
          skin += t * weight;
          // How strongly this cell is tied to its surroundings (for the step size).
          cond += ((g * give) / (g + give || 1)) * bArea[b] * weight;
          if (face.open) vapor += surfaceFlux(eased, t, supply, activity, pressure, tBoil).vapor * weight;
          if (part.pan) {
            panLoad ??= [];
            panLoad.push([bound.r ?? 0, into, sr]);
            // Juice hitting a hot pan boils away, holding the surface back.
            if (film[b] > 0 && t > tBoil && into > 0) {
              const gone = Math.min(juice * weight, (0.7 * into * dt) / latentVapor(tBoil));
              film[b] -= gone;
              vaporLost += gone;
              heat -= (gone * latentVapor(tBoil)) / dt;
            }
          }
          if (part.bath) {
            bathHeat += into;
            drip += film[b]; // washed off into the water or oil
            film[b] = 0;
          }
        }
        ts[b] = skin;
        flux[i] += heat;
        conductance[i] += cond;
        surfaceHeat[b] = heat;
        vaporFlux[b] = vapor;
        tsSum[b] += ts[b] * dt;
        bDry[b] = dried || (ts[b] > tBoil + 1 && x < 0.15) ? 0.15 : activity;
      }
      tsTime += dt;

      // Apply conduction and surface heat.
      for (let i = 0; i < n; i++) energy[i] += flux[i] * dt;
      for (let b = 0; b < nb; b++) ledger.heatIn += surfaceHeat[b] * dt;

      // Evaporation and condensation at the open surfaces move water.
      for (let b = 0; b < nb; b++) {
        let dm = vaporFlux[b] * bArea[b] * dt;
        if (!dm) continue;
        const i = bounds[b].cell;
        if (dm > 0) {
          const fromFilm = Math.min(dm, film[b]);
          film[b] -= fromFilm;
          dm = Math.min(dm - fromFilm, Math.max(mw[i] - residual(i), 0));
          vaporLost += fromFilm + dm;
        } else {
          dm = Math.max(dm, -Math.max(mw0[i] * 1.15 - mw[i], 0));
          vaporLost += dm;
        }
        const carried = dm * lookup(tabs[mat[i]].water, temp[i]);
        mw[i] -= dm;
        energy[i] -= carried;
        ledger.carried += carried;
      }

      // Microwaves: absorbed where there is liquid water, fading with depth.
      if (seg.microwave) microwave(seg.microwave, dt);

      // The pan, the bath and the oven respond.
      if (pan) pan.step(dt, panLoad);
      if (bath) stepBath(dt, bathHeat);
      if (chamber) {
        const target = chamber.target;
        const tau = target.T > chamber.T ? OVEN_HEATS : OVEN_COOLS;
        chamber.T += (target.T - chamber.T) * (1 - Math.exp(-dt / tau));
        chamber.vapor += (target.vaporPressure - chamber.vapor) * (1 - Math.exp(-dt / VENT_SECONDS));
      }

      // New temperatures, with boiling capping anything that still holds water.
      for (let i = 0; i < n; i++) {
        let t = temperatureOf(i);
        if (t > tBoil) {
          const spare = mw[i] - residual(i);
          if (spare > 0) {
            const excess = energy[i] - enthalpy(i, tBoil);
            const each = latentVapor(tBoil) + lookup(tabs[mat[i]].water, tBoil);
            const dm = Math.min(excess / latentVapor(tBoil), spare);
            mw[i] -= dm;
            boiled[i] += dm;
            vaporLost += dm;
            energy[i] -= dm * each;
            ledger.boiled += dm * each;
            const left = spare - dm;
            front[i] = left > 1e-15 ? boiled[i] / (boiled[i] + left) : -1;
            t = temperatureOf(i);
          } else {
            front[i] = -1;
          }
        } else if (t < tBoil - 0.3) {
          front[i] = -1; // no longer boiling
        }
        temp[i] = t;
      }

      // Water creeps from wet cells to dry ones, faster when hot.
      for (let f = 0; f < nf; f++) {
        const a = faces[f].a;
        const b = faces[f].b;
        const diff = mw[a] / solids(a) - mw[b] / solids(b);
        if (diff < 1e-4 && diff > -1e-4) continue;
        const tk = (temp[a] + temp[b]) / 2 + 273.15;
        if (tk < 272) continue;
        const d = (materials[mat[a]].diffusivity ?? 2e-10) * Math.exp(-2500 * (1 / tk - 1 / 293.15));
        const rho = (solids(a) + solids(b)) / (mesh.volume[a] + mesh.volume[b]);
        let dm = ((d * rho * diff * area[f]) / (da[f] + db[f])) * dt;
        dm = dm > 0 ? Math.min(dm, mw[a] / 8) : Math.max(dm, -mw[b] / 8);
        const from = dm > 0 ? a : b;
        const carried = lookup(tabs[mat[from]].water, temp[from]) * dm;
        mw[a] -= dm;
        mw[b] += dm;
        energy[a] -= carried;
        energy[b] += carried;
      }

      time += dt;
      step++;
      sinceTrack += dt;
      sinceShape += dt;
      const last = time >= end - 1e-9;

      if (sinceShape >= Math.min(5, total / 800) || last) {
        wring(sinceShape);
        reshape(sinceShape);
        sinceShape = 0;
      }
      if (sinceTrack >= trackEvery || last) {
        tracker.update(sinceTrack, temp, mw, solids, ts, bDry);
        sinceTrack = 0;
      }
      if (time >= nextSnap - 1e-9 || last) {
        snapshot(si);
        while (nextSnap <= time + 1e-9) nextSnap += snapEvery;
        if (spec.until?.(temp)) {
          stopped = true;
          break;
        }
      }
      while (flips.length && time >= flips[0] - 1e-9) {
        flipped = !flipped;
        flips.shift();
      }
      if (time >= nextEvery - 1e-9 && !last) {
        flipped = !flipped;
        nextEvery += seg.flipEvery;
      }

      // The next step: no cell may change faster than its neighbours can follow.
      if (step % 10 === 1) {
        let stable = 5;
        for (let i = 0; i < n; i++) {
          if (!conductance[i] || front[i] >= 0) continue;
          const cp = md[i] * (materials[mat[i]].constant?.cp ?? 1500) + mf[i] * 2000 + mw[i] * 4200;
          const limit = (0.45 * cp) / conductance[i];
          if (limit < stable) stable = limit;
        }
        dt = Math.max(Math.min(stable, dt * 1.6, snapEvery / 2), 0.002);
      }
      let ahead = end - time;
      if (flips.length) ahead = Math.min(ahead, flips[0] - time);
      ahead = Math.min(ahead, nextEvery - time);
      if (ahead > 1e-9 && ahead < dt) dt = ahead;
    }
    if (stopped) break;
    time = end;
    segStart = end;
    dt = Math.min(dt, 0.05);
  }

  function stepBath(h, drawn) {
    if (bath.kind === 'held') {
      bath.T = bath.set;
      return;
    }
    const water = bath.kind === 'water';
    const losses = (bath.lid ? 4 : water ? 12 : 6) * Math.max(bath.T - 21, 0) * (bath.mass / 3) ** 0.67;
    const out = losses + drawn * (bath.count ?? 1);
    // A thermostat (or a cook watching the flame) stops at the setting.
    const need = (bath.mass * bath.cp * (bath.set - bath.T)) / 20 + out;
    const power = water && bath.set >= tBoil - 0.5 ? bath.power : Math.min(Math.max(need, 0), bath.power);
    bath.T += ((power - out) * h) / (bath.mass * bath.cp);
    if (water) bath.T = Math.min(bath.T, tBoil);
  }

  /** Muscle shrinks as it heats and wrings out juice; fat melts and runs. */
  function wring(elapsed) {
    for (let i = 0; i < n; i++) {
      const m = materials[mat[i]];
      const b = nearest[i];
      if (m.juicy) {
        const portion = 1 - Math.exp(-elapsed / (m.drainSeconds ?? JUICE_DRAIN_SECONDS));
        const target = interp(MEAT_LOSS, temp[i]) * m.juicy;
        if (target > released[i]) {
          const share = released[i] + (target - released[i]) * portion;
          const amount = Math.min((share - released[i]) * mass0[i], Math.max(mw[i] - 0.3 * solids(i), 0));
          released[i] = share;
          if (amount > 0) {
            const carried = amount * lookup(tabs[mat[i]].water, temp[i]);
            mw[i] -= amount;
            energy[i] -= carried;
            ledger.carried += carried;
            film[b] += amount * JUICE_TO_SURFACE;
            drip += amount * (1 - JUICE_TO_SURFACE);
            const over = film[b] - FILM_LIMIT * bArea[b];
            if (over > 0) {
              film[b] -= over;
              drip += over;
            }
          }
        }
      }
      if (m.render && temp[i] > 45 && mf[i] > 0) {
        const speed = Math.min((temp[i] - 45) / 55, 1.8) / (m.renderSeconds ?? RENDER_SECONDS);
        const target = m.render * mf0[i];
        const amount = Math.max(target - rendered[i], 0) * (1 - Math.exp(-speed * elapsed));
        if (amount > 0) {
          const carried = amount * lookup(tabs[mat[i]].fat, temp[i]);
          rendered[i] += amount;
          mf[i] -= amount;
          energy[i] -= carried;
          ledger.carried += carried;
          fatOut += amount;
        }
      }
    }
  }

  /** The food shrinks by the volume of what it loses (or swells or spreads). */
  function reshape(elapsed) {
    if (spec.shape) {
      const next = spec.shape({ time, elapsed, temp, mw, solids, mesh, seg, segment: program.indexOf(seg) });
      if (next) stretch(next.sr, next.sz);
      return;
    }
    let lost = 0;
    for (let i = 0; i < n; i++) {
      const shrink = materials[mat[i]].shrink ?? 0;
      if (!shrink) continue;
      lost += shrink * (Math.max(mw0[i] - mw[i], 0) / 1000 + Math.max(mf0[i] - mf[i], 0) / 915);
    }
    if (!lost) return;
    const ratio = Math.max(1 - lost / volume0, 0.35);
    // Meat draws in more across than through (its fibres shorten and thin).
    const across = materials[0].across ?? 1 / 3;
    if (mesh.kind === 'sphere') stretch(Math.cbrt(ratio), Math.cbrt(ratio));
    else stretch(ratio ** across, ratio ** (1 - 2 * across));
  }

  /** power: watts a large wet portion would absorb. */
  function microwave(power, h) {
    const alpha = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const m = materials[mat[i]];
      const liquid = (mw[i] / solids(i)) * (1 - iceShare(temp[i], m.freezingPoint ?? -1));
      const wet = Math.min(liquid / Math.max(mw0[i] / (md[i] + mf0[i]), 0.2), 1);
      alpha[i] = wet / (m.penetration ?? 0.012) + 1 / 11.6; // ice barely absorbs
    }
    const weight = new Float64Array(n);
    // Waves arrive from every side; follow each row and column of cells.
    const sweep = (line, width, from = 0) => {
      let depth = from;
      for (const i of line) {
        weight[i] += Math.exp(-(depth + (alpha[i] * width(i)) / 2));
        depth += alpha[i] * width(i);
      }
      return depth;
    };
    if (mesh.kind === 'axisym') {
      const wz = (i) => (mesh.cells[i].z1 - mesh.cells[i].z0) * sz;
      const wr = (i) => (mesh.cells[i].r1 - mesh.cells[i].r0) * sr;
      for (let c = 0; c < mesh.nr; c++) {
        const column = Array.from({ length: mesh.nz }, (_, j) => j * mesh.nr + c);
        sweep(column, wz);
        sweep(column.reverse(), wz);
      }
      for (let j = 0; j < mesh.nz; j++) {
        sweep(Array.from({ length: mesh.nr }, (_, c) => j * mesh.nr + mesh.nr - 1 - c), wr);
      }
    } else {
      const inward = Array.from({ length: n }, (_, i) => n - 1 - i);
      const wr = (i) => (mesh.cells[i].r1 - mesh.cells[i].r0) * sr;
      const depth = sweep(inward, wr);
      sweep([...inward].reverse(), wr, depth);
    }
    let sum = 0;
    let soak = 0;
    for (let i = 0; i < n; i++) {
      sum += weight[i] * alpha[i] * mesh.volume[i];
      soak += Math.min(alpha[i] * (materials[mat[i]].penetration ?? 0.012), 1) * mesh.volume[i];
    }
    // Dry or frozen food takes up less of the oven's power, and so does a
    // small piece (about half at 100 mL).
    const piece = spec.pieceVolume ?? volume0;
    const load = piece / (piece + 1e-4);
    const scale = (power * load * Math.min(0.08 + soak / volume0, 1)) / (sum || 1);
    for (let i = 0; i < n; i++) {
      const add = weight[i] * alpha[i] * mesh.volume[i] * scale * h;
      energy[i] += add;
      ledger.microwave += add;
    }
  }

  const final = tracker.result();
  const massEnd = mass();
  const fatStart = mf0.reduce((a, b) => a + b, 0);
  return {
    mesh,
    materialIndex: mat,
    materials,
    snaps,
    program,
    total: time,
    boiling: boilingPointAt(airPressure(altitude)),
    cells: final,
    finalTemps: Float32Array.from(temp),
    finalMoisture: Float32Array.from(mw, (w, i) => w / solids(i)),
    startMoisture: Float32Array.from(mw0, (w, i) => w / (md[i] + mf0[i])),
    dried: Float32Array.from(boiled, (b, i) => (mw0[i] ? Math.min(Math.max(1 - (mw[i] - residual(i)) / Math.max(mw0[i] - residual(i), 1e-12), 0), 1) : 0)),
    front: Float64Array.from(front),
    mass: Float64Array.from(mass0),
    weightLost: (massStart - massEnd) / massStart,
    fatLost: fatStart ? fatOut / fatStart : 0,
    fatOut,
    drip,
    vaporLost,
    shape: { sr, sz },
    ledger: { ...ledger, start: energy0, end: energy.reduce((a, b) => a + b, 0), massStart, massEnd },
  };
}

/** Volume-weighted average of one value per cell. */
export function average(mesh, values) {
  let s = 0;
  let v = 0;
  for (let i = 0; i < mesh.cells.length; i++) {
    s += values[i] * mesh.volume[i];
    v += mesh.volume[i];
  }
  return s / v;
}
