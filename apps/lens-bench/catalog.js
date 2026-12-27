// Parts: what can go on the bench, their names, and how free play adjusts them.
const lens = (name, f, d, extra = {}) => ({ type: 'lens', name, f, d, glass: 'crown', q: 0, ...extra });

export const PARTS = {
  L400: lens('Lens +400', 400, 60),
  L300: lens('Lens +300', 300, 50),
  L250: lens('Lens +250', 250, 50),
  L200: lens('Lens +200', 200, 50),
  L200p: lens('Flat-backed +200', 200, 50, { q: 1 }),
  L150: lens('Lens +150', 150, 50),
  L100: lens('Lens +100', 100, 40),
  L75: lens('Lens +75', 75, 40),
  L50: lens('Lens +50', 50, 30),
  L25: lens('Lens +25', 25, 22),
  L16: lens('Tiny +16', 16, 5),
  N50: lens('Lens −50', -50, 25),
  N80: lens('Lens −80', -80, 25),
  N100: lens('Lens −100', -100, 40),
  C173: lens('Crown +173', 173, 60),
  F305: lens('Flint −305', -305, 60, { glass: 'flint', q: 1 }),
  flat: { type: 'mirror', name: 'Flat mirror', d: 60 },
  flatS: { type: 'mirror', name: 'Small flat', d: 36 },
  dishP: { type: 'curved', name: 'Dish A', f: 450, d: 100, k: -1, hole: 0 },
  dishS: { type: 'curved', name: 'Dish B', f: 450, d: 100, k: 0, hole: 0 },
  holed: { type: 'curved', name: 'Holed dish +200', f: 200, d: 120, k: -1, hole: 34 },
  bulge: { type: 'curved', name: 'Bulging mirror −90', f: -90, d: 40, k: -4, hole: 0 },
  stop: { type: 'stop', name: 'Iris stop', d: 90, open: 30 },
  screen: { type: 'screen', name: 'Screen', d: 160 },
  eye: { type: 'eye', name: 'Your eye' },
};

/** Free play: one of each kind, with every setting open. */
export const FREE = [
  { key: 'lens', make: () => ({ type: 'lens', name: 'Lens', f: 200, d: 50, glass: 'crown', q: 0 }) },
  { key: 'mirror', make: () => ({ type: 'mirror', name: 'Flat mirror', d: 60 }) },
  { key: 'curved', make: () => ({ type: 'curved', name: 'Curved mirror', f: 300, d: 100, k: -1, hole: 0 }) },
  { key: 'stop', make: () => ({ type: 'stop', name: 'Iris stop', d: 90, open: 30 }) },
  { key: 'wall', make: () => ({ type: 'wall', name: 'Wall', d: 120 }) },
  { key: 'screen', make: () => ({ type: 'screen', name: 'Screen', d: 160 }) },
  { key: 'eye', make: () => ({ type: 'eye', name: 'Your eye' }) },
];

export function labelOf(part) {
  if (part.type === 'lens') return `${part.f > 0 ? '+' : '−'}${Math.abs(Math.round(part.f))}`;
  if (part.type === 'curved') return part.name;
  return part.name;
}
