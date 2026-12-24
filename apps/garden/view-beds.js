// Beds and what grows in them: water status, a square-foot layout you tap to
// plant, and each planting's life from seed to last harvest.

import { store, data, today, units, frost, sky, uid, openSheet, closeSheet, closeAll, redrawSheet, field, input, select, checkbox, styled, gauge } from './common.js';
import { h, toast } from './lib/ui.js';
import * as m from './model.js';
import { CROPS, cropOf, FAMILY_NAMES } from './crops.js';
import { water, markPlanting, removeWithUndo, harvestForm } from './actions.js';
import { art } from './art.js';
import { calendarLink } from './reminders.js';
import { cropSheet } from './view-when.js';

const KINDS = [['raised', 'Raised bed'], ['bed', 'In-ground bed'], ['pot', 'Pot or planter']];
const SUN = [['full', 'Full sun'], ['part', 'Part shade'], ['shade', 'Shade']];

const liveIn = (bedId) => data().plantings.filter((p) => p.bed === bedId && !p.ended).sort((a, b) => cropOf(a).name.localeCompare(cropOf(b).name));
const sizeText = (b) => (b.kind === 'pot' ? `${b.width} in across` : `${b.width} × ${b.length} ft`);

function waterLine(w) {
  if (!w) return 'Nothing in the ground yet';
  if (w.due) return w.layer === 'top' ? `💧 Top ${w.top.inches} inches drying: water today` : '💧 Water today';
  if (w.rainSoon) return '🌧️ Dry, but rain is coming';
  if (!w.estimate) return `Watered ${w.since} day${w.since === 1 ? '' : 's'} ago or less`;
  return 'No water needed today';
}

/** One labelled bar per reading, so a full root zone never hides a dry seedbed. */
function readings(w) {
  if (w?.moisture == null) return [];
  const bar = (text, share, dry) => h('div', { class: 'reading' },
    h('div', { class: 'spread small' }, h('span', {}, text), h('span', {}, share < 0.05 ? 'Dry' : `${Math.round(share * 100)}% moist`)),
    gauge(share, dry));
  return [
    w.top ? bar(`Top ${w.top.inches} in. (new plants)`, w.top.moisture, w.due && w.layer === 'top') : null,
    bar('Root zone', w.moisture, (w.due || w.rainSoon) && w.layer === 'roots'),
  ].filter(Boolean);
}

export function renderBeds() {
  const d = data();
  const out = d.beds.map((bed) => {
    const planted = d.plantings.filter((p) => p.bed === bed.id && !p.ended);
    const w = m.waterStatus(bed, d.plantings, d.waterings, sky.weather, today());
    return h('button', { type: 'button', class: 'bed', 'data-id': bed.id, onclick: () => bedSheet(bed.id) },
      h('div', { class: 'spread' }, h('h3', {}, bed.name), h('span', { class: 'muted' }, `${sizeText(bed)} · ${SUN.find(([v]) => v === bed.sun)?.[1] ?? ''}`)),
      h('div', { class: 'crop-icons' }, ...(planted.length ? [...new Set(planted.map((p) => cropOf(p).id))].map((id) => art(id)) : [h('span', { class: 'muted small' }, 'Empty')])),
      ...readings(w),
      h('span', { class: w?.due ? 'small' : 'muted small' }, waterLine(w)));
  });
  const loose = d.plantings.filter((p) => !p.ended && !d.beds.some((b) => b.id === p.bed));
  if (loose.length) out.push(h('div', { class: 'section' }, h('h2', {}, 'Not in a bed yet')), plantingList(loose));
  const past = d.plantings.filter((p) => p.ended).sort((a, b) => b.ended.localeCompare(a.ended));
  if (past.length) out.push(h('details', {}, h('summary', {}, `Finished plantings (${past.length})`), plantingList(past.slice(0, 100))));
  if (!d.beds.length) out.unshift(h('p', { class: 'empty' }, 'No beds yet. Add the first place you grow: a raised bed, a plot or a pot.'));
  return out;
}

function plantingList(list) {
  return h('ul', { class: 'todo plantings' }, ...list.map((p) => {
    const crop = cropOf(p);
    const s = m.stage(p);
    const when = s === 'planned' ? `${p.method === 'sow' ? 'Sow' : p.method === 'indoors' ? 'Start indoors' : 'Plant'} ${m.relDay(p.plan, today())}`
      : s === 'seedling' ? `Move out about ${m.fmtDay(m.groundDay(p))}`
      : s === 'growing' ? `Harvest from ${m.fmtDay(m.harvestWindow(p).from)}` : `${p.outcome === 'failed' ? 'Did not make it' : 'Finished'} ${m.fmtDay(p.ended, { year: true })}`;
    return h('li', { 'data-id': p.id },
      h('span', { class: 'emoji', 'aria-hidden': 'true' }, art(crop.id)),
      h('button', { type: 'button', class: 'body', onclick: () => plantingSheet(p.id) },
        h('span', { class: 'title' }, `${crop.name}${p.variety ? ` · ${p.variety}` : ''}`),
        h('span', { class: 'note' }, when)),
      h('span', { class: `tag ${s}` }, m.STAGE_NAMES[s]));
  }));
}

export function bedForm(bedId) {
  const bed = bedId ? store.get('beds', bedId) : null;
  openSheet(bed ? 'Edit bed' : 'New bed', () => {
    const kind = select('kind', KINDS, bed?.kind ?? 'raised');
    const long = field('Length (ft)', input('length', bed?.length ?? 8, { type: 'number', min: '1', max: '40', inputmode: 'numeric' }));
    const wide = input('width', bed?.width ?? 4, { type: 'number', min: '1', max: '48', inputmode: 'numeric' });
    const wideLabel = h('span', {});
    const deep = field('Soil depth (in)', input('depth', bed?.depth ?? 12, { type: 'number', min: '3', max: '48', inputmode: 'numeric' }));
    const soil = select('soil', Object.entries(m.SOILS).map(([v, s]) => [v, s.name]), bed?.soil ?? 'mix');
    const adapt = (changed) => {
      const pot = kind.value === 'pot';
      long.hidden = pot;
      deep.hidden = kind.value === 'bed';
      wideLabel.textContent = pot ? 'Across (in)' : 'Width (ft)';
      if (changed) {
        soil.value = pot ? 'potting' : kind.value === 'raised' ? 'mix' : 'loam';
        wide.value = pot ? 14 : 4;
      }
    };
    kind.addEventListener('change', () => adapt(true));
    adapt(false);
    return [
      h('form', { novalidate: true, onsubmit: async (e) => {
        e.preventDefault();
        const f = e.target.elements;
        const clamp = (v, max, or) => Math.min(max, Math.max(1, Math.round(Number(v)) || or));
        const pot = f.kind.value === 'pot';
        const id = bedId ?? uid();
        await store.insert('beds', {
          id, name: f.name.value.trim() || (pot ? 'Pot' : `Bed ${data().beds.length + (bed ? 0 : 1)}`), kind: f.kind.value,
          width: clamp(f.width.value, pot ? 48 : 20, pot ? 14 : 4), length: pot ? null : clamp(f.length.value, 40, 8),
          depth: f.kind.value === 'bed' ? null : clamp(f.depth.value, 48, 12), soil: f.soil.value, sun: f.sun.value,
          mulch: f.mulch.checked, cover: f.cover.checked, ...(bed ? {} : { made: Date.now() }),
        });
        closeSheet();
      } },
        field('Name', input('name', bed?.name, { placeholder: 'Back bed, Patio tomatoes' })),
        field('Kind', kind),
        h('div', { class: 'pair' }, h('label', {}, wideLabel, wide), long),
        h('div', { class: 'pair' }, field('Soil', soil), deep),
        field('Sun', select('sun', SUN, bed?.sun ?? 'full')),
        checkbox('mulch', 'Mulched', bed?.mulch),
        checkbox('cover', 'Under cover (rain does not reach it)', bed?.cover),
        h('button', { type: 'submit', class: 'primary' }, bed ? 'Save' : 'Add bed')),
      bed ? h('button', { type: 'button', class: 'danger', onclick: () => { closeAll(); removeWithUndo('beds', bedId, 'Bed deleted. Its plants are kept.'); } }, 'Delete bed') : null,
    ];
  });
}

/** The last two weeks of water in and soil moisture, as one small chart. */
function waterChart(w) {
  const NS = 'http://www.w3.org/2000/svg';
  const svg = (tag, attrs, text) => {
    const node = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
    if (text) node.textContent = text;
    return node;
  };
  const rows = w.rows.slice(-14);
  const top = Math.max(10, ...rows.map((r) => r.rain + r.water));
  const root = svg('svg', { viewBox: '0 0 320 110', class: 'water', role: 'img', 'aria-label': 'Rain, watering and soil moisture over the last days' });
  const x = (i) => 8 + i * (304 / Math.max(1, rows.length));
  const wide = Math.max(4, 304 / Math.max(1, rows.length) - 6);
  rows.forEach((r, i) => {
    const rain = (r.rain / top) * 70;
    const given = (r.water / top) * 70;
    root.append(svg('rect', { x: x(i), y: 90 - rain, width: wide, height: rain, rx: 2, fill: 'var(--water)', opacity: 0.45 }));
    root.append(svg('rect', { x: x(i), y: 90 - rain - given, width: wide, height: given, rx: 2, fill: 'var(--water)' }));
    if (i % 3 === (rows.length - 1) % 3) root.append(svg('text', { x: x(i) + wide / 2, y: 103, 'text-anchor': 'middle' }, m.fmtDay(r.day).replace(/^\w+ /, '')));
  });
  const points = rows.map((r, i) => `${x(i) + wide / 2},${(90 - r.moisture * 80).toFixed(1)}`).join(' ');
  root.append(svg('line', { x1: 8, x2: 312, y1: 90 - w.low * 80, y2: 90 - w.low * 80, stroke: 'var(--fall)', 'stroke-dasharray': '4 4' }));
  root.append(svg('polyline', { points, fill: 'none', stroke: 'var(--accent)', 'stroke-width': 2.5, 'stroke-linejoin': 'round' }));
  return root;
}

const brush = new Map(); // bed id -> planting being placed (this device only)

function layout(bed, plantings) {
  const cols = bed.width;
  const rows = bed.length;
  const placed = new Map();
  for (const p of plantings) for (const cell of p.cells ?? []) placed.set(cell, p);
  const active = plantings.find((p) => p.id === brush.get(bed.id)) ?? plantings[0];
  const tap = async (key) => {
    const owner = placed.get(key);
    if (owner) await store.removeFrom('plantings', owner.id, 'cells', key);
    if (active && owner?.id !== active.id) await store.addTo('plantings', active.id, 'cells', key);
  };
  const grid = styled(h('div', { class: 'plot', role: 'grid', 'aria-label': 'Bed layout, one square a foot' }), { gridTemplateColumns: `repeat(${cols}, 46px)` });
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const key = `${c},${r}`;
      const p = placed.get(key);
      const crop = p && cropOf(p);
      const per = crop && m.plantsPerCell(crop);
      grid.append(h('button', { type: 'button', 'data-cell': key, 'aria-label': `Square ${c + 1}, ${r + 1}: ${crop ? crop.name : 'empty'}`, onclick: () => tap(key) },
        crop ? art(crop.id) : '', crop && per > 1 ? h('small', {}, `×${per}`) : null));
    }
  }
  let hint = 'Add a planting, then tap squares to place it.';
  if (active) {
    const crop = cropOf(active);
    // Squares left outside a bed that was made smaller do not count.
    const n = (active.cells ?? []).filter((key) => { const [x, y] = key.split(',').map(Number); return x < cols && y < rows; }).length;
    const side = m.cellsPerPlant(crop);
    hint = side > 1
      ? `${crop.name}: one plant needs about ${side} × ${side} squares. ${n} marked, room for ${Math.floor(n / (side * side))}.`
      : `${crop.name}: ${m.plantsPerCell(crop)} per square. ${n} marked, room for ${n * m.plantsPerCell(crop)} plants.`;
  }
  return h('section', { class: 'card' },
    h('h3', {}, 'Layout'),
    plantings.length ? h('div', { class: 'palette' }, ...plantings.map((p) => h('button', { type: 'button', 'aria-pressed': String(p === active), onclick: () => { brush.set(bed.id, p.id); redrawSheet(); } }, art(cropOf(p).id), p.variety || cropOf(p).name))) : null,
    h('p', { class: 'muted' }, hint),
    h('div', { class: 'plot-wrap' }, grid));
}
export function bedSheet(bedId) {
  openSheet(() => store.get('beds', bedId)?.name ?? '', () => {
    const d = data();
    const bed = store.get('beds', bedId);
    if (!bed) return null;
    const planted = liveIn(bedId);
    const w = m.waterStatus(bed, d.plantings, d.waterings, sky.weather, today());
    const given = store.get('waterings', m.wateringId(bedId, today()));
    const normal = w?.mm && w.mm >= 3 ? w.mm : 12;
    const u = units();
    return [
      h('section', { class: 'card' },
        h('div', { class: 'spread' }, h('h3', {}, 'Water'), h('span', { class: 'muted small' }, waterLine(w))),
        ...readings(w),
        w?.due ? h('p', { class: 'small' }, m.waterWords(w)) : null,
        w?.rows?.length > 3 ? waterChart(w) : null,
        w?.rows?.length > 3 ? h('p', { class: 'muted small' }, 'Line: root zone moisture (estimate). Dashed: time to water. Bars: rain, and your watering on top.') : null,
        given ? h('p', { class: 'small' }, given.skip ? 'Skipped today.' : `Watered today: ${m.volumeText(given.mm * m.bedArea(bed), u)}.`) : w?.due ? h('p', {}, `Give it about ${m.volumeText(w.litres, u)} (${m.rainText(w.mm, u)} deep).`) : null,
        h('div', { class: 'seg' },
          h('button', { type: 'button', class: 'primary', onclick: () => water(bedId, normal) }, 'Watered well'),
          h('button', { type: 'button', onclick: () => water(bedId, Math.round(normal * 5) / 10) }, 'A light one'),
          h('button', { type: 'button', onclick: () => water(bedId, 0, { skip: true }) }, 'Skip today'))),
      bed.kind === 'pot' ? null : layout(bed, planted),
      h('div', { class: 'section' }, h('h2', {}, 'Growing here'), h('button', { type: 'button', class: 'quiet', onclick: () => plantingForm({ bed: bedId }) }, '+ Plant')),
      planted.length ? plantingList(planted) : h('p', { class: 'muted' }, 'Nothing yet.'),
      h('button', { type: 'button', onclick: () => bedForm(bedId) }, 'Edit bed'),
    ];
  }, { live: true });
}

/** Choose a plant: what can start soonest comes first. */
export function cropPicker(chosen) {
  const list = h('ul', { class: 'pick' });
  const open = new Map(m.plantable(CROPS, frost(), today(), 30).map((x) => [x.crop.id, x]));
  const search = input('q', '', { type: 'search', placeholder: 'Search plants', 'aria-label': 'Search plants' });
  const custom = h('button', { type: 'button' }, h('span', { class: 'emoji' }, art('custom')), 'Something else');
  const boxed = new Set(data().seeds.map((x) => x.crop));
  const show = () => {
    const q = search.value.trim().toLowerCase();
    const found = CROPS.filter((c) => c.name.toLowerCase().includes(q))
      .sort((a, b) => Number(!!open.get(b.id)?.open) - Number(!!open.get(a.id)?.open) || a.name.localeCompare(b.name));
    list.replaceChildren(...found.map((c) => h('li', {}, h('button', { type: 'button', onclick: () => chosen(c.id) },
      h('span', { class: 'emoji' }, art(c.id)), h('span', { class: 'grow' }, c.name), boxed.has(c.id) ? h('span', { class: 'tag planned' }, 'Have seed') : null, open.get(c.id)?.open ? h('span', { class: 'tag' }, 'Plant now') : null))),
    h('li', {}, custom));
  };
  custom.addEventListener('click', () => chosen('custom', search.value.trim()));
  search.addEventListener('input', show);
  show();
  return [search, list];
}

export function plantingForm({ crop: preset, bed: presetBed, name: presetName, variety: presetVariety, seed: presetSeed } = {}) {
  let cropId = preset;
  let name = presetName ?? '';
  openSheet(() => (cropId ? `Plant ${cropOf({ crop: cropId, name }).name.toLowerCase()}` : 'What are you planting?'), function body() {
    if (!cropId) return cropPicker((id, typed) => { cropId = id; name = typed ?? ''; redrawSheet(true); });
    const d = data();
    const crop = cropOf({ crop: cropId, name });
    const day = today();
    const methods = cropId === 'custom' ? ['sow', 'indoors', 'transplant'] : m.methodsFor(crop);
    const best = methods.map((x) => [x, m.nextStart(crop, x, frost(), day)]).filter(([, n]) => n).sort((a, b) => a[1].day.localeCompare(b[1].day))[0];
    let method = best?.[0] ?? m.defaultMethod(crop);
    const plan = input('plan', best?.[1].day ?? day, { type: 'date' });
    const hint = h('p', { class: 'muted' });
    const rotation = h('p', { class: 'warn-text small' });
    const bed = select('bed', [...d.beds.map((b) => [b.id, b.name]), ['', 'Decide later']], presetBed ?? d.beds[0]?.id ?? '');
    const advise = () => {
      const n = m.nextStart(crop, method, frost(), day);
      const chosenDay = plan.value;
      const inside = n && chosenDay >= n.from && chosenDay <= n.to;
      hint.textContent = n
        ? `${inside ? '✓ In season. ' : ''}${n.season === 'fall' ? 'Autumn' : 'Spring'} window: ${m.fmtDay(n.from)} to ${m.fmtDay(n.to)}.${crop.rough ? ' (Rule of thumb.)' : ''}`
        : cropId === 'custom' ? 'Your own plant: pick the date.' : 'The planting window shows once your frost dates are looked up.';
      const last = m.rotationWarning(d.plantings, bed.value, crop, Number((chosenDay || day).slice(0, 4)));
      rotation.textContent = last ? `${last.name} (${FAMILY_NAMES[crop.family]}) grew here in ${last.year}. Another bed would lower disease risk.` : '';
    };
    const seg = h('div', { class: 'seg', role: 'group', 'aria-label': 'How' }, ...methods.map((x) => h('button', { type: 'button', 'data-method': x, 'aria-pressed': String(x === method), onclick: (e) => {
      method = x;
      for (const b of seg.children) b.setAttribute('aria-pressed', String(b === e.target));
      plan.value = m.nextStart(crop, x, frost(), day)?.day ?? day;
      advise();
    } }, m.METHOD_NAMES[x])));
    const packets = d.seeds.filter((x) => x.crop === cropId && (cropId !== 'custom' || x.name === name));
    const chosenPacket = packets.find((x) => x.id === presetSeed);
    const variety = input('variety', chosenPacket?.variety ?? presetVariety ?? '', { placeholder: 'Optional' });
    const packet = packets.length
      ? select('packet', [['', 'Not from the box'], ...packets.map((x) => [x.id, [x.variety || 'Unnamed', x.year, m.seedState(x, day).text].filter(Boolean).join(' · ')])], chosenPacket?.id ?? '', { onchange: (e) => (variety.value = packets.find((x) => x.id === e.target.value)?.variety ?? '') })
      : null;
    plan.addEventListener('change', advise);
    bed.addEventListener('change', advise);
    advise();
    return [
      preset ? null : h('button', { type: 'button', class: 'quiet', onclick: () => { cropId = null; redrawSheet(true); } }, '‹ A different plant'),
      h('form', { novalidate: true, onsubmit: async (e) => {
        e.preventDefault();
        const f = e.target.elements;
        if (!m.isDay(f.plan.value)) return toast('Pick a date.');
        await store.insert('plantings', {
          id: uid(), crop: cropId, name: cropId === 'custom' ? f.customName.value.trim() || 'My plant' : '', variety: f.variety.value.trim(),
          bed: f.bed.value, method, plan: f.plan.value, count: Math.round(Number(f.count.value)) || null, made: Date.now(),
        });
        closeSheet();
        toast(`Planned. ${f.plan.value <= day ? 'It is on today’s list.' : `It will show up ${m.relDay(f.plan.value, day)}.`}`);
      } },
        cropId === 'custom' ? field('Name', input('customName', name)) : null,
        methods.length > 1 ? seg : null,
        field('When', plan),
        hint,
        field('Bed', bed),
        rotation,
        packet ? field('From your seed box', packet) : null,
        h('div', { class: 'pair' }, field('Variety', variety), field('How many', input('count', '', { type: 'number', min: '1', inputmode: 'numeric', placeholder: 'Optional' }))),
        h('button', { type: 'submit', class: 'primary' }, 'Add to my garden')),
      cropId === 'custom' ? null : h('button', { type: 'button', class: 'quiet', onclick: () => cropSheet(cropId, { plain: true }) }, 'Growing notes'),
    ];
  });
}

export function plantingSheet(id) {
  openSheet(() => {
    const p = store.get('plantings', id);
    return p ? cropOf(p).name : '';
  }, () => {
    const p = store.get('plantings', id);
    if (!p) return null;
    const crop = cropOf(p);
    const d = data();
    const day = today();
    const s = m.stage(p);
    const harvest = m.harvestWindow(p, crop);
    const picked = d.harvests.filter((x) => x.planting === id).sort((a, b) => b.date.localeCompare(a.date));
    const order = ['planned', 'seedling', 'growing', 'ended'];
    const names = { planned: 'Planned', seedling: 'Indoors', growing: 'Growing', ended: 'Done' };
    const save = (key) => (e) => store.update('plantings', id, { [key]: e.target.value || (key === 'plan' ? p.plan : null) });
    const dateRow = (text, key) => field(text, input(key, p[key] ?? '', { type: 'date', onchange: save(key) }));
    const button = (text, run, cls = 'primary') => h('button', { type: 'button', class: cls, onclick: run }, text);
    const next = s === 'planned' && p.method === 'indoors' ? button('I started the seeds', () => markPlanting(p, { started: day }, 'Marked as started'))
      : s === 'planned' ? button(p.method === 'sow' ? 'I sowed it' : 'I planted it', () => markPlanting(p, { planted: day }, 'In the ground'))
      : s === 'seedling' ? button('It is in the garden now', () => markPlanting(p, { planted: day }, 'In the ground'))
      : s === 'growing' ? button('Log a harvest', () => harvestForm({ planting: id })) : null;
    const event = s === 'planned' ? { title: `${p.method === 'sow' ? 'Sow' : p.method === 'indoors' ? 'Start' : 'Plant'} ${crop.name.toLowerCase()}`, day: p.plan }
      : s === 'seedling' ? { title: `Transplant ${crop.name.toLowerCase()}`, day: m.groundDay(p, crop) }
      : s === 'growing' && harvest.from >= day ? { title: `Check ${crop.name.toLowerCase()} for harvest`, day: harvest.from } : null;
    return [
      h('div', { class: 'steps-line' }, ...order.filter((x) => x !== 'seedling' || p.method === 'indoors').map((x) => h('div', { class: order.indexOf(x) <= order.indexOf(s) ? 'on' : null }, names[x]))),
      s === 'ended' ? h('p', {}, `${p.outcome === 'failed' ? 'Did not make it' : 'Finished'} on ${m.fmtDay(p.ended, { year: true })}.`)
        : h('p', {}, s === 'growing' ? `Expect a harvest from ${m.fmtDay(harvest.from)}${crop.keeps ? ', then keep picking' : ` to ${m.fmtDay(harvest.to)}`}.` : `Harvest expected from about ${m.fmtDay(harvest.from, { year: harvest.from.slice(0, 4) !== day.slice(0, 4) })}.`),
      next,
      event ? h('a', { class: 'button', href: calendarLink({ ...event, details: 'From my Garden app' }), target: '_blank', rel: 'noreferrer' }, `📅 Remind me in Google Calendar (${m.fmtDay(event.day)})`) : null,
      h('section', { class: 'card' },
        h('div', { class: 'pair' },
          field('Variety', input('variety', p.variety, { onchange: (e) => store.update('plantings', id, { variety: e.target.value.trim() }) })),
          field('How many', input('count', p.count, { type: 'number', min: '1', inputmode: 'numeric', onchange: (e) => store.update('plantings', id, { count: Math.round(Number(e.target.value)) || null }) }))),
        field('Bed', select('bed', [...d.beds.map((b) => [b.id, b.name]), ['', 'No bed']], p.bed ?? '', { onchange: (e) => store.writeMany('plantings', [{ id, values: { bed: e.target.value }, remove: { cells: p.cells ?? [] } }]) })),
        h('div', { class: 'pair' }, dateRow('Planned for', 'plan'), p.method === 'indoors' ? dateRow('Seeds started', 'started') : null),
        h('div', { class: 'pair' }, dateRow(p.method === 'sow' ? 'Sown outside' : 'Planted outside', 'planted'),
          field('Days to harvest', input('dtm', p.dtm, { type: 'number', min: '1', inputmode: 'numeric', placeholder: String(crop.dtm[0]), onchange: (e) => store.update('plantings', id, { dtm: Math.round(Number(e.target.value)) || null }) }))),
        crop.again ? checkbox('again', `Remind me to sow another round (every ${crop.again} days)`, !p.noAgain, { onchange: (e) => store.update('plantings', id, { noAgain: !e.target.checked }) }) : null),
      picked.length ? h('section', { class: 'card' }, h('h3', {}, 'Picked so far'), ...picked.slice(0, 10).map((x) => h('button', { type: 'button', class: 'quiet', onclick: () => harvestForm({ id: x.id }) }, `${m.fmtDay(x.date)} · ${x.qty} ${x.unit}`))) : null,
      crop.id === 'custom' ? null : button('Growing notes', () => cropSheet(crop.id, { plain: true }), ''),
      s === 'ended'
        ? button('Bring it back', () => store.update('plantings', id, { ended: null, outcome: null }), '')
        : h('div', { class: 'seg' },
            button('Season over', () => markPlanting(p, { ended: day, outcome: 'done' }, 'Finished'), ''),
            button('It died', () => markPlanting(p, { ended: day, outcome: 'failed' }, 'Noted'), '')),
      button('Delete planting', () => { closeSheet(); removeWithUndo('plantings', id, 'Planting deleted'); }, 'danger'),
    ];
  }, { live: true });
}
