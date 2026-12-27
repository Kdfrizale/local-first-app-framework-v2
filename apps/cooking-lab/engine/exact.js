// Textbook exact solutions, used only to test the engine. They exist for simple
// shapes with fixed properties, which is what makes them a fair test.
//
// Heating a slab, a ball, a long cylinder or a short (finite) cylinder in a
// well-stirred fluid (Carslaw & Jaeger; the basis of the Heisler charts), and
// the advance of a drying front into a wet solid (Stefan's problem, solved by
// Neumann).

/** Bessel functions of the first kind from their integral forms. */
function bessel(order, x) {
  const steps = 64 + Math.ceil(Math.abs(x));
  let sum = 0;
  for (let i = 0; i <= steps; i++) {
    const t = (Math.PI * i) / steps;
    sum += (i === 0 || i === steps ? 0.5 : 1) * Math.cos(order * t - x * Math.sin(t));
  }
  return sum / steps;
}

/** Roots of f in (0, limit), found by stepping and bisecting. */
function roots(f, count) {
  const out = [];
  let a = 1e-6;
  let fa = f(a);
  for (let b = 0.05; out.length < count && b < 200; b += 0.05) {
    const fb = f(b);
    if (fa < 0 !== fb < 0) {
      let lo = a;
      let hi = b;
      for (let i = 0; i < 50; i++) {
        const mid = (lo + hi) / 2;
        if (f(lo) < 0 !== f(mid) < 0) hi = mid;
        else lo = mid;
      }
      const x = (lo + hi) / 2;
      if (Math.abs(f(x)) < 1) out.push(x); // skip the jumps of tan
    }
    a = b;
    fa = fb;
  }
  return out;
}

const SHAPES = {
  slab: {
    equation: (bi) => (x) => x * Math.sin(x) - bi * Math.cos(x),
    weight: (l) => (4 * Math.sin(l)) / (2 * l + Math.sin(2 * l)),
    along: (l, x) => Math.cos(l * x),
  },
  sphere: {
    equation: (bi) => (x) => (1 - bi) * Math.sin(x) - x * Math.cos(x),
    weight: (l) => (4 * (Math.sin(l) - l * Math.cos(l))) / (2 * l - Math.sin(2 * l)),
    along: (l, x) => (x ? Math.sin(l * x) / (l * x) : 1),
  },
  longCylinder: {
    equation: (bi) => (x) => x * bessel(1, x) - bi * bessel(0, x),
    weight: (l) => (2 * bessel(1, l)) / (l * (bessel(0, l) ** 2 + bessel(1, l) ** 2)),
    along: (l, x) => bessel(0, l * x),
  },
};

const found = new Map(); // roots already worked out

/** Share of the starting temperature difference left, at a share x of the way out. */
function left(shape, size, x, { k, rho, cp, h, seconds }) {
  const bi = (h * size) / k;
  const fo = ((k / (rho * cp)) * seconds) / (size * size);
  const s = SHAPES[shape];
  let theta = 0;
  const key = `${shape} ${bi}`;
  if (!found.has(key)) found.set(key, roots(s.equation(bi), 30).map((l) => [l, s.weight(l)]));
  for (const [l, weight] of found.get(key)) {
    const term = weight * Math.exp(-l * l * fo);
    theta += term * s.along(l, x);
    if (Math.abs(term) < 1e-9) break;
  }
  return theta;
}

/**
 * Temperature after `seconds`. size is the slab half-thickness or the radius.
 * x is how far from the middle, as a share of size.
 */
export function exactAt({ geometry, size, x = 0, start, fluid, ...p }) {
  return fluid + left(geometry, size, x, p) * (start - fluid);
}

export const exactCentre = (input) => exactAt({ ...input, x: 0 });

/** A short cylinder is the product of a slab and a long cylinder. */
export function exactShortCylinder({ radius, halfLength, x = 0, y = 0, start, fluid, ...p }) {
  return fluid + left('longCylinder', radius, x, p) * left('slab', halfLength, y, p) * (start - fluid);
}

const erf = (x) => {
  let sum = x;
  let term = x;
  for (let n = 1; n < 60; n++) {
    term *= (-x * x) / n;
    sum += term / (2 * n + 1);
  }
  return (2 / Math.sqrt(Math.PI)) * sum;
};

/**
 * Depth of a drying front after `seconds`, for a wet solid already at the
 * boiling point whose surface is suddenly held hotter. Solves
 * L e^(L^2) erf(L) = Stefan number / sqrt(pi); depth = 2 L sqrt(a t).
 */
export function stefanFront({ k, heatCapacity, latent, above, seconds }) {
  const stefan = (heatCapacity * above) / latent;
  let lo = 0;
  let hi = 4;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (mid * Math.exp(mid * mid) * erf(mid) < stefan / Math.sqrt(Math.PI)) lo = mid;
    else hi = mid;
  }
  return 2 * lo * Math.sqrt((k / heatCapacity) * seconds);
}
