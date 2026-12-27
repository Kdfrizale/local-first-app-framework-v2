// Physical properties. Everything here is a published relation, not a tuned one.

export const R_GAS = 8.314; // J/(mol K)
export const LATENT_FUSION = 333600; // J/kg, ice to water
export const SIGMA = 5.670374e-8; // W/(m2 K4), Stefan-Boltzmann

// Choi & Okos (1986) property equations for food components, t in Celsius.
// k in W/(m K), rho in kg/m3, cp in J/(kg K).
export const COMPONENTS = {
  water: {
    k: (t) => 0.57109 + 1.7625e-3 * t - 6.7036e-6 * t * t,
    rho: (t) => 997.18 + 3.1439e-3 * t - 3.7574e-3 * t * t,
    cp: (t) => 4176.2 - 0.090864 * t + 5.4731e-3 * t * t,
  },
  ice: {
    k: (t) => 2.2196 - 6.2489e-3 * t + 1.0154e-4 * t * t,
    rho: (t) => 916.89 - 0.13071 * t,
    cp: (t) => 2062.3 + 6.0769 * t,
  },
  protein: {
    k: (t) => 0.17881 + 1.1958e-3 * t - 2.7178e-6 * t * t,
    rho: (t) => 1329.9 - 0.5184 * t,
    cp: (t) => 2008.2 + 1.2089 * t - 1.3129e-3 * t * t,
  },
  fat: {
    k: (t) => 0.18071 - 2.7604e-4 * t - 1.7749e-7 * t * t,
    rho: (t) => 925.59 - 0.41757 * t,
    cp: (t) => 1984.2 + 1.4733 * t - 4.8008e-3 * t * t,
  },
  carb: {
    k: (t) => 0.20141 + 1.3874e-3 * t - 4.3312e-6 * t * t,
    rho: (t) => 1599.1 - 0.31046 * t,
    cp: (t) => 1548.8 + 1.9625 * t - 5.9399e-3 * t * t,
  },
  fiber: {
    k: (t) => 0.18331 + 1.2497e-3 * t - 3.1683e-6 * t * t,
    rho: (t) => 1311.5 - 0.36589 * t,
    cp: (t) => 1845.9 + 1.8306 * t - 4.6509e-3 * t * t,
  },
  ash: {
    k: (t) => 0.32962 + 1.4011e-3 * t - 2.9069e-6 * t * t,
    rho: (t) => 2423.8 - 0.28063 * t,
    cp: (t) => 1092.6 + 1.8896 * t - 3.6817e-3 * t * t,
  },
};

const DRY = ['protein', 'fat', 'carb', 'fiber', 'ash'];

/** Normalise a composition given in grams per 100 g into mass fractions. */
export function fractions(per100) {
  const keys = ['water', ...DRY];
  const total = keys.reduce((s, k) => s + (per100[k] ?? 0), 0);
  return Object.fromEntries(keys.map((k) => [k, (per100[k] ?? 0) / total]));
}

/** Share of a food's water that is frozen at temperature t (Raoult's law estimate). */
export function iceShare(t, freezingPoint) {
  if (t >= freezingPoint) return 0;
  return 1 - freezingPoint / t;
}

/** Latent heat of vaporisation of water, J/kg. */
export const latentVapor = (t) => 2.501e6 - 2361 * t;

/** Saturation vapour pressure of water in Pa (Buck 1981). */
export function satPressure(t) {
  return 611.21 * Math.exp((18.678 - t / 234.5) * (t / (257.14 + t)));
}

/** Boiling point of water in C at a given absolute pressure in Pa. */
export function boilingPointAt(pressure) {
  let lo = 0;
  let hi = 200;
  for (let i = 0; i < 50; i++) {
    const mid = (lo + hi) / 2;
    if (satPressure(mid) < pressure) lo = mid;
    else hi = mid;
  }
  return lo;
}

/** Standard-atmosphere pressure in Pa at an altitude in metres. */
export const airPressure = (metres) => 101325 * (1 - 2.25577e-5 * metres) ** 5.25588;

export const PSI = 6894.76;

/** Density of water vapour in kg/m3 at partial pressure p (Pa), temperature t (C). */
export const vaporDensity = (p, t) => (p * 0.018015) / (R_GAS * (t + 273.15));

export const cToF = (c) => (c * 9) / 5 + 32;
export const fToC = (f) => ((f - 32) * 5) / 9;
