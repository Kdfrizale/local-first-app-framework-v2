// The garden's arithmetic. Pure: no browser, no network, so the app, the tests and
// the daily phone reminder (remind.mjs) all reach the same answers.

import { cropOf, FROST_BASIS } from './crops.js';

// ------------------------------------------------------------------- days ----
// A day is 'YYYY-MM-DD' in the garden's local time. Arithmetic is done in UTC so
// clock changes never skip or repeat one.

const DAY = 86_400_000;
export const isDay = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s ?? '') && !Number.isNaN(Date.parse(`${s}T00:00:00Z`));
const num = (day) => Math.round(Date.parse(`${day}T00:00:00Z`) / DAY);
const str = (n) => new Date(n * DAY).toISOString().slice(0, 10);
export const addDays = (day, n) => str(num(day) + n);
export const daysBetween = (from, to) => num(to) - num(from);
export const localDay = (date = new Date(), timeZone) =>
  new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);

export function fmtDay(day, { weekday = false, year = false } = {}) {
  return new Date(`${day}T00:00:00Z`).toLocaleDateString('en-US', {
    timeZone: 'UTC', month: 'short', day: 'numeric', ...(weekday && { weekday: 'short' }), ...(year && { year: 'numeric' }),
  });
}
export function relDay(day, today) {
  const n = daysBetween(today, day);
  if (n === 0) return 'today';
  if (n === 1) return 'tomorrow';
  if (n === -1) return 'yesterday';
  if (n > 1 && n < 7) return fmtDay(day, { weekday: true }).split(',')[0];
  return fmtDay(day);
}

// ------------------------------------------------------------------ units ----

export const cToF = (c) => (c * 9) / 5 + 32;
export const fToC = (f) => ((f - 32) * 5) / 9;
export const temp = (c, units) => (c == null ? '–' : `${Math.round(units === 'metric' ? c : cToF(c))}°`);
export const rainText = (mm, units) => (units === 'metric' ? `${Math.round(mm)} mm` : `${(mm / 25.4).toFixed(mm / 25.4 < 0.95 ? 2 : 1)} in`);
export const lengthText = (inches, units) => (units === 'metric' ? `${Math.round(inches * 2.54)} cm` : `${inches} in`);
export function volumeText(litres, units) {
  if (units === 'metric') return litres < 10 ? `${litres.toFixed(1)} L` : `${Math.round(litres)} L`;
  const gal = litres / 3.785;
  return gal < 10 ? `${Math.max(0.1, gal).toFixed(1)} gal` : `${Math.round(gal)} gal`;
}

// ----------------------------------------------------------------- frost ----

const median = (list, q = 0.5) => {
  const s = [...list].sort((a, b) => a - b);
  const at = (s.length - 1) * q;
  const low = Math.floor(at);
  return s[low] + (s[Math.ceil(at)] - s[low]) * (at - low);
};
// Day of a 365-day year, and back, to average dates across years.
const doy = (mmdd) => daysBetween('2001-01-01', `2001-${mmdd === '02-29' ? '02-28' : mmdd}`);
const mmddOf = (n) => str(num('2001-01-01') + (((Math.round(n) % 365) + 365) % 365)).slice(5);

/**
 * Frost dates and hardiness zone from daily lows (°C) over many years. South of
 * the equator the year is turned by half so "spring" still means spring.
 * Returns nulls for places that rarely freeze.
 */
export function climateFrom(dates, lows, latitude) {
  const shift = latitude < 0 ? 182 : 0;
  const years = new Map();
  for (let i = 0; i < dates.length; i++) {
    if (lows[i] == null) continue;
    const day = shift ? addDays(dates[i], shift) : dates[i];
    const year = day.slice(0, 4);
    if (!years.has(year)) years.set(year, { n: 0, spring: null, fall: null });
    const y = years.get(year);
    y.n++;
    if (lows[i] > 0) continue;
    const at = doy(day.slice(5));
    if (at < 196) y.spring = y.spring == null ? at : Math.max(y.spring, at);
    else y.fall = y.fall == null ? at : Math.min(y.fall, at);
  }
  const full = [...years.values()].filter((y) => y.n > 350);
  const pick = (key, q) => {
    const seen = full.map((y) => y[key]).filter((v) => v != null);
    return full.length && seen.length >= full.length / 2 ? mmddOf(median(seen, q) - shift) : null;
  };
  // USDA zones: the average coldest night of each winter, in 10°F bands.
  const winters = new Map();
  for (let i = 0; i < dates.length; i++) {
    if (lows[i] == null) continue;
    const key = num(addDays(dates[i], latitude < 0 ? 0 : 184));
    const winter = str(key).slice(0, 4);
    const w = winters.get(winter) ?? { min: Infinity, n: 0 };
    w.min = Math.min(w.min, lows[i]);
    w.n++;
    winters.set(winter, w);
  }
  const mins = [...winters.values()].filter((w) => w.n > 350).map((w) => cToF(w.min));
  let zone = null;
  if (mins.length) {
    const mean = mins.reduce((a, b) => a + b, 0) / mins.length;
    const z = Math.min(13, Math.max(1, Math.floor((mean + 60) / 10) + 1));
    zone = `${z}${(((mean + 60) % 10) + 10) % 10 < 5 ? 'a' : 'b'}`;
  }
  return {
    spring: pick('spring', 0.5), springSafe: pick('spring', 0.9),
    fall: pick('fall', 0.5), fallEarly: pick('fall', 0.1),
    zone, years: full.length,
  };
}

// --------------------------------------------------------- planting windows ----

/**
 * The year's planting windows for a crop at these frost dates, as
 * [{ season, from, to }]. Without frost dates there is nothing to anchor to.
 */
export function windowsFor(crop, frost, year) {
  if (!frost?.spring || !frost?.fall) return [];
  const spring = `${year}-${frost.spring}`;
  let fall = `${year}-${frost.fall}`;
  if (fall < spring) fall = `${year + 1}-${frost.fall}`; // southern hemisphere
  const out = [];
  if (crop.spring) {
    const [from, to] = crop.spring.map((d) => addDays(spring, doy(d) - doy(FROST_BASIS.spring)));
    out.push({ season: 'spring', from, to });
  }
  if (crop.fall) {
    const [from, to] = crop.fall.map((d) => addDays(fall, doy(d) - doy(FROST_BASIS.fall)));
    out.push({ season: 'fall', from, to });
  }
  return out;
}

const weeks = (crop) => (crop.indoor ? Math.round((crop.indoor[0] + crop.indoor[1]) / 2) : 0);
export const defaultMethod = (crop) => (crop.sow ? 'sow' : crop.indoor ? 'indoors' : 'transplant');
export const methodsFor = (crop) => [
  ...(crop.sow ? ['sow'] : []),
  ...(crop.indoor ? ['indoors'] : []),
  ...(crop.transplant ? ['transplant'] : []),
];
export const METHOD_NAMES = { sow: 'Sow straight outside', indoors: 'Start seeds indoors', transplant: 'Plant a bought start' };

/** The first day on or after `today` to begin `crop` this way, inside a window. */
export function nextStart(crop, method, frost, today) {
  const lead = method === 'indoors' ? weeks(crop) * 7 : 0;
  const year = Number(today.slice(0, 4));
  for (const y of [year - 1, year, year + 1, year + 2]) {
    for (const w of windowsFor(crop, frost, y)) {
      const from = addDays(w.from, -lead);
      const to = addDays(w.to, -lead);
      if (to >= today) return { day: from < today ? today : from, from, to, season: w.season };
    }
  }
  return null;
}

/**
 * What can be started around now: [{ crop, method, day, to, open }], open ones
 * first (the ones closing soonest at the top), then those opening within `ahead`.
 */
export function plantable(crops, frost, today, ahead = 30) {
  const out = [];
  for (const crop of crops) {
    let best = null;
    for (const method of methodsFor(crop)) {
      const n = nextStart(crop, method, frost, today);
      if (!n || daysBetween(today, n.day) > ahead) continue;
      if (!best || n.day < best.day || (n.day === best.day && n.to > best.to)) best = { crop, method, ...n, open: n.from <= today };
    }
    if (best) out.push(best);
  }
  return out.sort((a, b) => Number(b.open) - Number(a.open) || (a.open ? a.to.localeCompare(b.to) : a.day.localeCompare(b.day)));
}

// --------------------------------------------------------------- plantings ----

export const stage = (p) => (p.ended ? 'ended' : p.planted ? 'growing' : p.started ? 'seedling' : 'planned');
export const STAGE_NAMES = { planned: 'Planned', seedling: 'Indoors', growing: 'In the ground', ended: 'Finished' };

/** When it goes (or went) into the garden. */
export function groundDay(p, crop = cropOf(p)) {
  if (p.planted) return p.planted;
  if (p.method === 'indoors') return addDays(p.started ?? p.plan, (weeks(crop) || 6) * 7);
  return p.plan;
}
export function harvestWindow(p, crop = cropOf(p)) {
  const ground = groundDay(p, crop);
  const [a, b] = p.dtm ? [p.dtm, p.dtm + 14] : crop.dtm;
  return { from: addDays(ground, a), to: addDays(ground, b) };
}

export function plantsPerCell(crop) {
  return crop.spacing <= 12 ? Math.max(1, Math.floor(12 / Math.max(crop.spacing, 1)) ** 2) : 1;
}
/** Squares along one side that a single big plant needs. */
export const cellsPerPlant = (crop) => Math.max(1, Math.round(crop.spacing / 12));

/** Plant families grown in this bed in earlier seasons, newest year per family. */
export function rotationWarning(plantings, bedId, crop, year, years = 3) {
  if (!bedId || !crop.family || crop.family === 'other' || crop.kind === 'flower') return null;
  let last = null;
  for (const p of plantings) {
    if (p.bed !== bedId || !p.planted) continue;
    const other = cropOf(p);
    const y = Number(p.planted.slice(0, 4));
    if (other.family === crop.family && y < year && year - y <= years && (!last || y > last.year)) last = { year: y, name: other.name };
  }
  return last;
}

// ------------------------------------------------------------------ water ----
// A daily soil water balance after FAO-56: the soil is a reservoir the roots can
// reach (TAW). Plants use ET0 x Kc a day, rain and watering refill it, and it is
// time to water once the deficit passes the easily available share (p x TAW).

// Water held per metre of soil (mm), FAO-56 table 19 mid values; raised bed mix
// and potting mix are rules of thumb.
export const SOILS = {
  loam: { name: 'Loam', awc: 150 },
  sand: { name: 'Sandy', awc: 90 },
  clay: { name: 'Clay', awc: 140 },
  mix: { name: 'Raised bed mix', awc: 160 },
  potting: { name: 'Potting mix', awc: 200 },
};
export const bedArea = (bed) => // m²
  bed.kind === 'pot' ? Math.PI * ((bed.width || 12) * 0.0254 / 2) ** 2 : (bed.width || 4) * (bed.length || 8) * 0.092903;

/** The crops using water in a bed now, seen as one mixed planting. */
function canopy(bed, plantings, day) {
  const live = plantings.filter((p) => p.bed === bed.id && p.planted && p.planted <= day && (!p.ended || p.ended > day));
  if (!live.length) return null;
  let kc = 0;
  let p = 1;
  let root = Infinity;
  const fresh = []; // sown or transplanted too recently to have deep roots
  for (const planting of live) {
    const crop = cropOf(planting);
    const age = daysBetween(planting.planted, day);
    const share = age / Math.max(30, crop.dtm[0]);
    const [ini, mid] = crop.kc;
    kc += share < 0.25 ? ini : share >= 0.6 ? mid : ini + ((share - 0.25) / 0.35) * (mid - ini);
    p = Math.min(p, crop.p);
    root = Math.min(root, 0.15 + (crop.root - 0.15) * Math.min(1, Math.max(0, share / 0.4)));
    if (age <= (planting.method === 'sow' ? 14 : 7)) fresh.push(planting);
  }
  return { kc: kc / live.length, p, root: Math.max(0.1, root), fresh, since: live.map((x) => x.planted).sort()[0] };
}

const wateringId = (bedId, day) => `${bedId}.${day}`;
export { wateringId };

/**
 * The top of the soil, where new seed and transplants drink, as its own small
 * reservoir: the top 2 inches for seed, 4 for transplants. It dries far faster
 * than the root zone below, so it is what says "water" in the first days.
 */
function surface(fresh, soil, bed, mine, days, today) {
  if (!fresh.length) return null;
  const inches = fresh.some((p) => p.method === 'sow') ? 2 : 4;
  const holds = soil * inches * 0.0254;
  const watered = new Set(fresh.map((p) => p.planted)); // planting days are watered in
  let deficit = 0;
  for (let day = [...watered].sort()[0]; day <= today; day = addDays(day, 1)) {
    if (watered.has(day)) {
      deficit = 0;
      continue;
    }
    const w = days.get(day);
    const et0 = w?.et0 ?? 4;
    const fell = !bed.cover && day < today ? w?.rain ?? 0 : 0;
    const rain = fell >= 0.2 * et0 ? fell : 0;
    // It cannot get drier than empty, and a watering fills from there.
    deficit = Math.min(holds, Math.max(0, deficit + et0 * (bed.mulch ? 0.7 : 1) - rain));
    deficit = Math.max(0, deficit - (mine.get(day)?.mm ?? 0));
  }
  return { inches, deficit, moisture: 1 - deficit / holds, low: 0.5 };
}

/**
 * Where a bed's water stands on `today`. Returns null when nothing is growing in
 * it. Without weather it falls back to "every few days since you last watered".
 */
export function waterStatus(bed, plantings, waterings, weather, today) {
  const now = canopy(bed, plantings, today);
  if (!now) return null;
  const mine = new Map(waterings.filter((w) => w.bed === bed.id).map((w) => [w.date, w]));
  const area = bedArea(bed);
  const days = new Map((weather?.days ?? []).map((d) => [d.date, d]));
  const todayRow = days.get(today);
  const logged = mine.get(today);

  if (!todayRow) {
    const young = now.fresh.length > 0;
    const every = bed.kind === 'pot' ? 1 : bed.every || 3;
    const last = [...mine.values()].filter((w) => w.mm > 0 || w.skip).map((w) => w.date).sort().at(-1) ?? now.since;
    const since = daysBetween(last, today);
    return { estimate: false, due: !logged && since >= (young ? 1 : every), since, young, litres: (bed.kind === 'pot' ? 12 : 8) * area, mm: bed.kind === 'pot' ? 12 : 8, moisture: null, top: null };
  }

  const soil = SOILS[bed.soil]?.awc ?? SOILS.loam.awc;
  const depth = bed.depth ? bed.depth * 0.0254 : null;
  const reach = (root) => (bed.kind === 'pot' ? depth ?? 0.25 : bed.kind === 'raised' && depth ? Math.min(root, depth + 0.15) : root);
  const first = [now.since, addDays(today, -30)].sort().at(-1);
  const rows = [];
  let deficit = 0;
  let taw = 0;
  let p = now.p;
  let lastEt0 = 4;
  for (let day = first; day <= today; day = addDays(day, 1)) {
    const c = canopy(bed, plantings, day);
    if (!c) continue;
    const w = days.get(day);
    const et0 = w?.et0 ?? lastEt0;
    lastEt0 = et0;
    const et = et0 * c.kc * (bed.mulch ? 0.85 : 1);
    taw = soil * reach(c.root);
    // Today's rain is still a forecast, so it does not count until tomorrow.
    const fell = !bed.cover && day < today ? w?.rain ?? 0 : 0;
    const rain = fell >= 0.2 * et0 ? fell : 0;
    const water = mine.get(day)?.mm ?? 0;
    // A sowing or transplant day is assumed to have been watered in.
    if (day === c.since) deficit = 0;
    deficit = Math.max(0, Math.min(taw, Math.max(0, deficit + et - rain)) - water);
    p = Math.min(0.8, Math.max(0.1, c.p + 0.04 * (5 - et)));
    rows.push({ day, et, rain: fell, water, moisture: 1 - deficit / taw });
  }

  const tomorrow = days.get(addDays(today, 1));
  const coming = bed.cover ? 0 : [todayRow, tomorrow].reduce((sum, d) => sum + (d && (d.prob ?? 100) >= 60 ? d.rain : 0), 0);
  const top = surface(now.fresh, soil, bed, mine, days, today);
  const dry = deficit >= p * taw;
  const topDry = !!top && top.moisture <= top.low;
  // Rain saves the trip if it covers what is missing.
  const rainSoon = (dry && coming >= Math.max(5, 0.6 * deficit)) || (!dry && topDry && coming >= Math.max(4, top.deficit));
  const due = !logged && (dry || topDry) && !rainSoon;
  const mm = Math.round((!dry && topDry ? Math.max(3, top.deficit) : deficit) * 10) / 10;
  return {
    estimate: true,
    due,
    // Which of the two readings is asking: the gauge and the words follow it.
    layer: !dry && topDry ? 'top' : 'roots',
    young: now.fresh.length > 0,
    top,
    rainSoon: !logged && rainSoon,
    coming,
    mm,
    litres: mm * area,
    moisture: taw ? 1 - deficit / taw : 1,
    low: taw ? 1 - (p * taw) / taw : 0.5,
    rows,
  };
}

/** The reading behind today's advice, in words. */
export function waterWords(w) {
  if (!w.estimate) return w.young ? 'New sowing or transplant: keep the top moist.' : `${w.since} days since you last watered.`;
  if (w.layer === 'top') {
    const share = Math.round(w.top.moisture * 100);
    return `The top ${w.top.inches} inches around the new plants ${share < 10 ? 'have dried out' : `are drying (${share}% moist)`}. Deeper down is fine.`;
  }
  return `The root zone is down to ${Math.round(w.moisture * 100)}% moist.`;
}

/**
 * Crops you sow in rounds, whose next round is coming: [{ crop, last, day }].
 * Quiet if a round is already planned, the season is over, or you said no.
 */
export function sowAgain(plantings, frost, today) {
  const by = new Map();
  for (const p of plantings) {
    const crop = cropOf(p);
    if (!crop.again) continue;
    if (!by.has(crop.id)) by.set(crop.id, { crop, list: [] });
    by.get(crop.id).list.push(p);
  }
  const out = [];
  for (const { crop, list } of by.values()) {
    if (list.some((p) => !p.planted && !p.ended)) continue; // the next round is planned
    const last = list.filter((p) => p.planted && p.outcome !== 'failed').sort((a, b) => a.planted.localeCompare(b.planted) || (a.made ?? 0) - (b.made ?? 0)).at(-1);
    if (!last || last.noAgain || daysBetween(last.planted, today) > 90) continue;
    const due = addDays(last.planted, crop.again);
    const day = due > today ? due : today;
    const year = Number(day.slice(0, 4));
    if (![year - 1, year].some((y) => windowsFor(crop, frost, y).some((w) => day >= w.from && day <= w.to))) continue;
    out.push({ crop, last, due });
  }
  return out;
}

// ----------------------------------------------------------------- agenda ----

export const FROST_C = 2.2; // 36°F: ground-level frost can form
const HARD_C = -3.9; // 25°F: even hardy crops want cover
export const HEAT_C = 35;

/**
 * Everything to do, today and in the next two weeks.
 * data = { settings, beds, plantings, waterings, tasks, harvests }
 */
export function agenda(data, weather, today) {
  const { beds = [], plantings = [], waterings = [], tasks = [], harvests = [] } = data;
  const items = [];
  const soon = [];
  const horizon = addDays(today, 14);
  const bedName = (id) => beds.find((b) => b.id === id)?.name;
  const add = (item) => (item.due <= today ? items : item.due <= horizon ? soon : null)?.push({ ...item, late: item.due < today ? daysBetween(item.due, today) : 0 });
  const days = (weather?.days ?? []).filter((d) => d.date >= today);
  const live = plantings.filter((p) => !p.ended);
  const names = (list) => [...new Set(list.map((p) => cropOf(p).name.toLowerCase()))].slice(0, 4).join(', ');

  const outside = live.filter((p) => p.planted || (p.started && p.hardened));
  for (const [i, d] of days.slice(0, 4).entries()) {
    const hurt = outside.filter((p) => {
      const hardy = cropOf(p).hardy;
      return d.tmin <= HARD_C || (d.tmin <= FROST_C && hardy !== 'hardy' && !(hardy === 'half' && d.tmin > -1.5));
    });
    if (!hurt.length) continue;
    items.push({ key: `frost.${d.date}`, type: 'frost', icon: '🥶', due: today, late: 0, date: d.date, low: d.tmin, title: `Frost risk ${i === 0 ? 'tonight' : relDay(d.date, today)}`, detail: `Cover or bring in: ${names(hurt)}.` });
    break;
  }
  const hot = days.slice(0, 3).find((d) => d.tmax >= HEAT_C);
  if (hot && live.some((p) => p.planted)) {
    items.push({ key: `heat.${hot.date}`, type: 'heat', icon: '🥵', due: today, late: 0, date: hot.date, high: hot.tmax, title: `Very hot ${relDay(hot.date, today)}`, detail: 'Water in the morning and shade lettuce and seedlings.' });
  }

  for (const bed of beds) {
    const w = waterStatus(bed, plantings, waterings, weather, today);
    if (w?.due) {
      items.push({ key: `water.${bed.id}`, type: 'water', icon: '💧', due: today, late: 0, bed: bed.id, water: w, title: `Water ${bed.name}`, detail: waterWords(w) });
    } else if (w?.rainSoon) {
      items.push({ key: `rain.${bed.id}`, type: 'rain', icon: '🌧️', due: today, late: 0, bed: bed.id, water: w, title: `Hold off on ${bed.name}`, detail: 'It is dry, but rain is forecast by tomorrow.' });
    }
  }

  const frostSoon = days.slice(0, 7).find((d) => d.tmin <= FROST_C);
  for (const p of live) {
    const crop = cropOf(p);
    const label = `${crop.name}${p.variety ? ` (${p.variety})` : ''}`;
    const where = bedName(p.bed);
    const base = { planting: p.id, crop: crop.id, icon: crop.icon, bed: p.bed };
    const s = stage(p);
    const coldSoil = () => {
      const soil = weather?.days?.find((d) => d.date === today)?.soil;
      return crop.soil && soil != null && soil < fToC(crop.soil) ? `Soil is colder than ${crop.name.toLowerCase()} likes.` : null;
    };
    const warning = () => (frostSoon && crop.hardy === 'tender' ? `Frost forecast ${relDay(frostSoon.date, today)}: you may want to wait.` : p.method === 'sow' ? coldSoil() : null);
    if (s === 'planned' && p.method === 'indoors') {
      add({ ...base, key: `start.${p.id}`, type: 'start', due: p.plan, title: `Start ${label} indoors`, detail: where ? `For ${where}.` : '' });
    } else if (s === 'planned') {
      const verb = p.method === 'sow' ? 'Sow' : 'Plant out';
      add({ ...base, key: `plant.${p.id}`, type: 'plant', due: p.plan, title: `${verb} ${label}`, detail: [where && `In ${where}.`, p.plan <= today ? warning() : null].filter(Boolean).join(' ') });
    } else if (s === 'seedling') {
      const out = groundDay(p, crop);
      if (!p.hardened) add({ ...base, key: `harden.${p.id}`, type: 'harden', due: addDays(out, -7), title: `Harden off ${label}`, detail: 'Give seedlings a few hours outside, a bit longer each day.' });
      add({ ...base, key: `plant.${p.id}`, type: 'plant', due: out, title: `Transplant ${label}`, detail: [where && `Into ${where}.`, out <= today ? warning() : null].filter(Boolean).join(' ') });
    } else if (s === 'growing') {
      const h = harvestWindow(p, crop);
      const last = harvests.filter((x) => x.planting === p.id).map((x) => x.date).sort().at(-1);
      // Nothing to pick in the dead of winter from a crop that frost has ended.
      if (crop.hardy === 'tender' && days[0] && days[0].tmax < 10) continue;
      if (last && daysBetween(last, today) < 7) continue;
      add({ ...base, key: `harvest.${p.id}`, type: 'harvest', due: last ? addDays(last, 7) : h.from, title: `Check ${label} for harvest`, detail: where ? `In ${where}.` : '' });
    }
  }

  const f = { spring: data.settings?.frostSpring, fall: data.settings?.frostFall };
  for (const { crop, last, due } of sowAgain(plantings, f, today)) {
    add({ key: `again.${last.id}`, type: 'again', again: last.id, crop: crop.id, icon: crop.icon, bed: last.bed, due, title: `Sow more ${crop.name.toLowerCase()}`, detail: `Another round keeps it coming. The last was sown ${fmtDay(last.planted)}.` });
  }

  for (const t of tasks) {
    if (t.done || !isDay(t.next)) continue;
    add({ key: `task.${t.id}`, type: 'task', icon: '📌', task: t.id, bed: t.bed, due: t.next, title: t.title, detail: [bedName(t.bed), t.every ? `every ${t.every} days` : null].filter(Boolean).join(' · ') });
  }

  const rank = { frost: 0, heat: 1, water: 2, plant: 3, start: 4, harden: 5, task: 6, harvest: 7, again: 8, rain: 9 };
  items.sort((a, b) => rank[a.type] - rank[b.type] || a.due.localeCompare(b.due) || a.title.localeCompare(b.title));
  soon.sort((a, b) => a.due.localeCompare(b.due) || a.title.localeCompare(b.title));
  return { items, soon };
}

// ---------------------------------------------------------------- harvests ----

export const HARVEST_UNITS = ['lb', 'oz', 'kg', 'g', 'count', 'bunch'];

/** Totals for one year: [{ crop, name, icon, totals: { unit: qty }, times }] */
export function harvestTotals(harvests, year) {
  const out = new Map();
  for (const h of harvests) {
    if (!h.date?.startsWith(String(year))) continue;
    const crop = cropOf(h);
    const key = h.crop === 'custom' ? `custom:${h.name}` : h.crop;
    const row = out.get(key) ?? { crop: key, name: crop.name, icon: crop.icon, totals: {}, times: 0 };
    row.totals[h.unit] = Math.round(((row.totals[h.unit] ?? 0) + (Number(h.qty) || 0)) * 100) / 100;
    row.times++;
    out.set(key, row);
  }
  return [...out.values()].sort((a, b) => b.times - a.times || a.name.localeCompare(b.name));
}

// ------------------------------------------------------------------ seeds ----

/** How a packet of seed is holding up, from the year it was packed for. */
export function seedState(seed, today) {
  const life = cropOf(seed).seed;
  if (!seed.year) return { tone: 'unknown', text: 'No year on it' };
  const age = Number(today.slice(0, 4)) - seed.year;
  if (!life) return { tone: 'unknown', text: age <= 1 ? 'Fairly fresh' : `${age} years old: test a few first` };
  if (age >= life) return { tone: 'old', text: `Past its ${life} year${life === 1 ? '' : 's'}: test a few first` };
  if (age === life - 1) return { tone: 'soon', text: 'Use it this year' };
  return { tone: 'good', text: 'Good to sow' };
}
