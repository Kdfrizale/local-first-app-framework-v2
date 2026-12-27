// Why a cookie came out as it did, read from its own bake: when the dough was
// moving, when it set, and when its surface started to brown.

/** Seconds into the bake when spreading started and stopped, and browning began. */
export function story(c) {
  const path = c.path;
  const first = path[0].radius;
  const gain = path.at(-1).radius - first;
  const at = (share) => path.find((p) => p.radius >= first + gain * share)?.t ?? 0;
  const snaps = c.result.snaps;
  const brown = snaps.find((x) => x.brown.side < c.material.lightness - 4)?.t ?? null;
  const oven = c.recipe.minutes * 60;
  return { flow: at(0.05), stop: Math.min(at(0.97), oven), brown: brown != null && brown < oven ? brown : null, end: oven };
}

export const clock = (s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;

const span = (s) => (s >= 90 ? `${(s / 60).toFixed(1)} min` : `${Math.round(s)} s`);
const browned = (s) => (s.brown == null ? 0 : s.end - s.brown);

/** One sentence of cause for each missed measure, comparing with the order's bake. */
export function reasons(misses, yours, order, before) {
  const a = story(yours);
  const b = story(order);
  const out = [];
  const keys = new Set(misses.map((m) => m.key));
  const shape = keys.has('width') || keys.has('thick');
  if (before && misses.length && misses.every((m) => moved(m.key, before, yours) === 0)) out.push('That change barely moved what you are missing. Try a different lever.');
  if (shape) {
    const narrower = yours.diameter < order.diameter - 0.0006;
    const wider = yours.diameter > order.diameter + 0.0006;
    const stopGap = a.stop - b.stop;
    const lateStart = a.flow - b.flow;
    if (narrower && lateStart > 30) out.push(`Your dough did not start moving until ${clock(a.flow)}: its butter was still hard. The top skins over on the clock whatever is underneath, so yours mostly crept. The order’s was flowing at ${clock(b.flow)}.`);
    else if (wider && lateStart < -30) out.push(`Yours was flowing from ${clock(a.flow)}. The order’s butter was still hard until ${clock(b.flow)}, so it mostly crept: by then its top was already skinning over.`);
    else if (narrower && stopGap < -8) out.push(`Yours stopped spreading at ${clock(a.stop)}, ${span(-stopGap)} before the order’s. Heat decides how soon the dough sets.`);
    else if (wider && stopGap > 8) out.push(`Yours kept spreading until ${clock(a.stop)}, ${span(stopGap)} longer than the order’s.`);
    else if (narrower) out.push('Both had about the same time to spread, but your dough flowed more slowly: it is stiffer than the order’s.');
    else if (wider) out.push('Both had about the same time to spread, but your dough flowed faster: it is runnier than the order’s.');
    else if (yours.height < order.height && yours.recipe.minutes < order.recipe.minutes - 0.6) out.push('The width is right, but it came out while the dough was still puffing: the gas and steam had not finished.');
    else out.push('The width is right, so the height difference is puff: gas and steam caught as the dough sets.');
  }
  if (keys.has('color')) {
    const darker = yours.color > order.color;
    const longer = browned(a) - browned(b);
    // Time alone does not explain it when the darker cookie browned for no longer: then it was heat.
    const byHeat = darker ? longer <= 15 : longer >= -15;
    out.push(a.brown == null
      ? `Your surface never dried enough to brown. The order’s began at ${clock(b.brown ?? b.end)}.`
      : byHeat
        ? `Yours browned for ${span(browned(a))} and the order’s for ${span(browned(b))}, so time is not the difference: your surface ran ${darker ? 'hotter' : 'cooler'} (or its sugar browns ${darker ? 'faster' : 'slower'}). Browning speeds up steeply with heat.`
        : `A surface browns only after it dries. Yours browned for ${span(browned(a))}${a.brown - (b.brown ?? b.end) > 20 ? ', starting later' : ''}; the order’s for ${span(browned(b))}.`);
  }
  if (keys.has('water')) out.push(`Yours kept ${(yours.water * 100).toFixed(1)}% water and the order ${(order.water * 100).toFixed(1)}%. Time and heat drive water out; egg brings it in.`);
  return out;
}

const VALUE = { width: (c) => c.diameter, thick: (c) => c.height, color: (c) => c.color, water: (c) => c.water };
const SAME = { width: 0.0007, thick: 0.0005, color: 0.025, water: 0.005 };
// More than this is "a lot": a quarter inch of width, a tenth of height, two shades.
const LOT = { width: 0.0064, thick: 0.0025, color: 0.15, water: 0.015 };

/** How far a measure moved between two trays: -2 (a lot less) to 2 (a lot more). */
export function movedBy(key, before, after) {
  const d = VALUE[key](after) - VALUE[key](before);
  return Math.abs(d) <= SAME[key] ? 0 : Math.sign(d) * (Math.abs(d) > LOT[key] ? 2 : 1);
}

/** Which way a measure moved between two trays: -1, 0 or 1. */
export function moved(key, before, after) {
  return Math.sign(movedBy(key, before, after));
}
