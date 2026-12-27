// Real constants. mu is G × mass in km³/s² and radius is the mean radius in km
// (NASA planetary fact sheets, rounded). `a` is the mean distance from the body
// it circles; the orbits here are perfect circles in one flat plane, which the
// real ones are only nearly.
export const AU = 149_597_870.7;
export const DAY = 86_400;

export const BODIES = {
  sun: { name: 'Sun', mu: 1.32712440018e11, radius: 695_700, air: 0, color: '#ffc43d' },
  mercury: { name: 'Mercury', mu: 22_032, radius: 2439.7, air: 0, color: '#a9a29a', parent: 'sun', a: 57.91e6 },
  venus: { name: 'Venus', mu: 324_859, radius: 6051.8, air: 200, color: '#e8b96b', parent: 'sun', a: 108.21e6 },
  earth: { name: 'Earth', mu: 398_600.4418, radius: 6371, air: 100, color: '#4a9cff', parent: 'sun', a: 149.6e6 },
  moon: { name: 'Moon', mu: 4902.8, radius: 1737.4, air: 0, color: '#c9cbd1', parent: 'earth', a: 384_400 },
  mars: { name: 'Mars', mu: 42_828, radius: 3389.5, air: 80, color: '#e5674a', parent: 'sun', a: 227.94e6 },
  jupiter: { name: 'Jupiter', mu: 126_686_534, radius: 69_911, air: 1000, color: '#d9a077', parent: 'sun', a: 778.57e6 },
  io: { name: 'Io', mu: 5959.9, radius: 1821.6, air: 0, color: '#e8d36a', parent: 'jupiter', a: 421_800 },
  europa: { name: 'Europa', mu: 3202.7, radius: 1560.8, air: 0, color: '#d8cdb8', parent: 'jupiter', a: 671_100 },
  ganymede: { name: 'Ganymede', mu: 9887.8, radius: 2631.2, air: 0, color: '#a99a86', parent: 'jupiter', a: 1_070_400 },
  callisto: { name: 'Callisto', mu: 7179.3, radius: 2410.3, air: 0, color: '#7d7468', parent: 'jupiter', a: 1_882_700 },
  saturn: { name: 'Saturn', mu: 37_931_187, radius: 58_232, air: 1000, color: '#e6cf8f', parent: 'sun', a: 1433.5e6 },
  uranus: { name: 'Uranus', mu: 5_793_939, radius: 25_362, air: 500, color: '#8fdcd6', parent: 'sun', a: 2872.5e6 },
  neptune: { name: 'Neptune', mu: 6_836_529, radius: 24_622, air: 500, color: '#6f86ff', parent: 'sun', a: 4495.1e6 },
};
