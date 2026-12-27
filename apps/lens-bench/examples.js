// Ready-made benches to explore in free play.
import { PARTS } from './catalog.js';

const at = (key, x, y = 0, a = 0, extra = {}) => ({ ...PARTS[key], key, x, y, a, ...extra });

export const EXAMPLES = [
  { name: 'Kepler telescope', sky: 'stars', layout: [at('L400', 100, 0, 0), at('L50', 549.8, 0, 0), at('eye', 589.8, 0, 0)] },
  { name: 'Newton mirror', sky: 'stars', layout: [at('dishP', 800, 0, 0), at('flatS', 450, 0, 225), at('L25', 450, 125.6, 90), at('eye', 450, 145.6, 90)] },
  { name: 'Cassegrain', sky: 'stars', layout: [at('holed', 300, 0, 0), at('bulge', 160, 0, 180), at('L25', 365.8, 0, 0), at('eye', 390.8, 0, 0)] },
  { name: 'Colour-free doublet', sky: 'stars', layout: [at('C173', 100, 0, 0), at('F305', 108, 0, 0), at('L50', 526, 0, 0), at('eye', 566, 0, 0)] },
  { name: 'Microscope', sky: 'object', layout: [{ type: 'object', name: 'Speck', x: 200, y: 0, h: 1 }, at('L16', 218, 0, 0), at('L25', 405, 0, 0), at('eye', 435, 0, 0), at('stop', 225, 0, 0, { open: 3 })] },
];
