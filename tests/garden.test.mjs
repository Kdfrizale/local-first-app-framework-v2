// The garden's arithmetic: frost dates, planting windows, the water balance, the
// daily list, and the phone reminder run the way its workflow runs it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as m from '../apps/garden/model.js';
import { CROPS, cropById, cropOf } from '../apps/garden/crops.js';
import { workflow, workflowLink, calendarLink, ics } from '../apps/garden/reminders.js';
import { serializeShard } from '../framework/lib/merge.js';

// The reminder runs from the published layout (app files beside lib/).
const dist = mkdtempSync(join(tmpdir(), 'garden-dist-'));
execFileSync(process.execPath, [fileURLToPath(new URL('../scripts/build.mjs', import.meta.url)), dist]);
const { digest, loadData } = await import(pathToFileURL(join(dist, 'garden', 'remind.mjs')));

const frost = { spring: '04-15', fall: '10-25' };
const day = '2027-06-15';
const bed = { id: 'b1', name: 'Back bed', kind: 'raised', width: 4, length: 8, depth: 12, soil: 'mix' };
const tomato = { id: 'p1', crop: 'tomato', bed: 'b1', method: 'transplant', plan: '2027-05-01', planted: '2027-05-01' };
/** 31 dry, warm days behind and 9 ahead; `over` changes single days. */
const weather = (over = {}) => ({
  tz: 'UTC',
  days: Array.from({ length: 41 }, (_, i) => {
    const date = m.addDays(day, i - 31);
    return { date, code: 1, tmax: 28, tmin: 16, rain: 0, prob: 5, et0: 5, soil: 20, ...over[date] };
  }),
});

/** Twenty years of daily lows: freezing until `last` each spring and from `first` each autumn. */
function lows(last = '04-15', first = '10-25', coldest = -15) {
  const dates = [];
  const values = [];
  for (let d = '2006-01-01'; d <= '2025-12-31'; d = m.addDays(d, 1)) {
    const md = d.slice(5);
    dates.push(d);
    values.push(md === '01-15' ? coldest : md <= last || md >= first ? -2 : 8);
  }
  return [dates, values];
}

test('days add up across months, leap years and clock changes', () => {
  assert.equal(m.addDays('2028-02-28', 1), '2028-02-29');
  assert.equal(m.addDays('2027-03-13', 2), '2027-03-15');
  assert.equal(m.daysBetween('2027-12-31', '2028-01-01'), 1);
});

test('frost dates and zone come out of daily lows', () => {
  const c = m.climateFrom(...lows(), 38);
  assert.equal(c.spring, '04-15');
  assert.equal(c.fall, '10-25');
  assert.equal(c.zone, '7b'); // -15 °C is 5 °F
  assert.equal(c.years, 20);
});

test('a place that rarely freezes has no frost dates', () => {
  const [dates] = lows();
  const c = m.climateFrom(dates, dates.map(() => 12), 25);
  assert.equal(c.spring, null);
  assert.equal(c.fall, null);
});

test('south of the equator the seasons turn round', () => {
  const [dates, values] = lows();
  const c = m.climateFrom(dates.map((d) => m.addDays(d, 182)), values, -38);
  assert.ok(c.spring.startsWith('10'), c.spring);
  assert.ok(c.fall.startsWith('04'), c.fall);
  const [w] = m.windowsFor(cropById('tomato'), c, 2027);
  assert.ok(w.from.startsWith('2027-1'), w.from);
});

test('planting windows follow your frost dates', () => {
  const crop = cropById('tomato');
  // The source table's own frost date gives back the table's own dates.
  const [own] = m.windowsFor(crop, { spring: '04-30', fall: '10-10' }, 2027);
  assert.deepEqual([own.from, own.to], ['2027-05-10', '2027-06-10']);
  // Frost two weeks earlier moves it two weeks earlier.
  const [moved] = m.windowsFor(crop, frost, 2027);
  assert.equal(moved.from, '2027-04-25');
});

test('what can be started now, including indoor starts', () => {
  const january = m.plantable(CROPS, frost, '2027-01-05', 30);
  assert.ok(january.some((x) => x.crop.id === 'onion' && x.method === 'indoors'));
  assert.ok(!january.some((x) => x.crop.id === 'tomato'));
  const may = m.plantable(CROPS, frost, '2027-05-01', 0);
  assert.ok(may.some((x) => x.crop.id === 'tomato' && x.open));
  assert.ok(may.every((x) => x.open));
});

test('every crop has sane numbers', () => {
  const ids = new Set();
  for (const c of CROPS) {
    assert.ok(!ids.has(c.id), c.id);
    ids.add(c.id);
    assert.ok(c.spring || c.fall, `${c.id} has no window`);
    assert.ok(c.dtm[0] > 0 && c.dtm[1] >= c.dtm[0], c.id);
    assert.ok(m.methodsFor(c).length, c.id);
    assert.ok(!m.methodsFor(c).includes('indoors') || c.indoor, c.id);
    for (const d of [...(c.spring ?? []), ...(c.fall ?? [])]) assert.match(d, /^\d\d-\d\d$/);
  }
});

test('a dry spell asks for water, a soaking answers it', () => {
  const dry = m.waterStatus(bed, [tomato], [], weather(), day);
  assert.equal(dry.due, true);
  assert.ok(dry.litres > 20, `${dry.litres}`);
  const watered = m.waterStatus(bed, [tomato], [{ bed: 'b1', date: day, mm: dry.mm }], weather(), day);
  assert.equal(watered.due, false);
  const yesterday = m.waterStatus(bed, [tomato], [{ bed: 'b1', date: m.addDays(day, -1), mm: 80 }], weather(), day);
  assert.equal(yesterday.due, false);
  assert.ok(yesterday.moisture > 0.8);
});

test('rain counts, a covered bed gets none, forecast rain says wait', () => {
  const soaked = weather({ [m.addDays(day, -1)]: { rain: 60 } });
  assert.equal(m.waterStatus(bed, [tomato], [], soaked, day).due, false);
  assert.equal(m.waterStatus({ ...bed, cover: true }, [tomato], [], soaked, day).due, true);
  const coming = weather({ [m.addDays(day, 1)]: { rain: 60, prob: 90 } });
  const w = m.waterStatus(bed, [tomato], [], coming, day);
  assert.equal(w.due, false);
  assert.equal(w.rainSoon, true);
});

test('pots dry out faster than beds, and an empty bed needs nothing', () => {
  const soaked = [{ bed: 'b1', date: m.addDays(day, -2), mm: 100 }];
  const small = { id: 'b1', name: 'Pot', kind: 'pot', width: 14, depth: 6, soil: 'potting' };
  assert.ok(m.waterStatus(small, [tomato], soaked, weather(), day).moisture < m.waterStatus(bed, [tomato], soaked, weather(), day).moisture);
  assert.equal(m.waterStatus(bed, [], [], weather(), day), null);
});

test('without weather it falls back to days since watering', () => {
  const w = m.waterStatus(bed, [tomato], [{ bed: 'b1', date: m.addDays(day, -4), mm: 10 }], null, day);
  assert.equal(w.estimate, false);
  assert.equal(w.due, true);
  assert.equal(m.waterStatus(bed, [tomato], [{ bed: 'b1', date: m.addDays(day, -1), mm: 10 }], null, day).due, false);
});

test('the list: sowings, transplants, frost, tasks and what is coming', () => {
  const data = {
    settings: {}, beds: [bed], waterings: [{ bed: 'b1', date: day, mm: 100 }], harvests: [],
    plantings: [
      tomato,
      { id: 'p2', crop: 'bean-bush', bed: 'b1', method: 'sow', plan: m.addDays(day, -2) },
      { id: 'p3', crop: 'pepper', bed: 'b1', method: 'indoors', plan: m.addDays(day, -60), started: m.addDays(day, -60) },
      { id: 'p4', crop: 'zucchini', bed: 'b1', method: 'sow', plan: m.addDays(day, 5) },
    ],
    tasks: [{ id: 't1', title: 'Feed', next: day, every: 14 }, { id: 't2', title: 'Later', next: m.addDays(day, 60) }],
  };
  const { items, soon } = m.agenda(data, weather({ [m.addDays(day, 2)]: { tmin: 0 } }), day);
  const keys = items.map((i) => i.key);
  assert.equal(items[0].type, 'frost');
  assert.match(items[0].detail, /tomato/);
  for (const k of ['plant.p2', 'harden.p3', 'task.t1']) assert.ok(keys.includes(k), `${k} in ${keys}`);
  assert.equal(items.find((i) => i.key === 'plant.p2').late, 2);
  assert.ok(soon.some((i) => i.key === 'plant.p3')); // transplant a few days out
  assert.ok(soon.some((i) => i.key === 'plant.p4'));
  assert.ok(!keys.includes('task.t2'));
});

test('rotation and harvest totals', () => {
  const past = [{ bed: 'b1', crop: 'potato', planted: '2026-04-01', method: 'sow' }];
  assert.equal(m.rotationWarning(past, 'b1', cropById('tomato'), 2027).name, 'Potatoes');
  assert.equal(m.rotationWarning(past, 'b1', cropById('carrot'), 2027), null);
  const totals = m.harvestTotals([
    { crop: 'tomato', date: '2027-07-01', qty: 1.2, unit: 'lb' },
    { crop: 'tomato', date: '2027-07-08', qty: 0.3, unit: 'lb' },
    { crop: 'custom', name: 'Figs', date: '2027-08-01', qty: 4, unit: 'count' },
  ], 2027);
  assert.deepEqual(totals[0].totals, { lb: 1.5 });
  assert.equal(totals[1].name, 'Figs');
  assert.equal(cropOf({ crop: 'custom', name: 'Figs' }).name, 'Figs');
});

/** A data repository's garden folder, written the way sync writes it. */
function gardenFolder(records) {
  const dir = mkdtempSync(join(tmpdir(), 'garden-'));
  const cell = (v) => [v, '2027-01-01T00:00:00.000Z.0000.dev'];
  for (const [c, id, values] of records) {
    mkdirSync(join(dir, 'data', c), { recursive: true });
    writeFileSync(join(dir, 'data', c, '00.json'), serializeShard({ [id]: Object.fromEntries(Object.entries(values).map(([k, v]) => [k, cell(v)])) }, 1));
  }
  return dir;
}

test('the phone reminder reads the synced files and writes the list', () => {
  const data = loadData(gardenFolder([
    ['garden', 'settings', { lat: 38, lon: -77, units: 'us' }],
    ['beds', 'b1', bed],
    ['plantings', 'p1', tomato],
    ['tasks', 't1', { title: 'Feed', next: day, every: 0, _deleted: false }],
  ]));
  assert.equal(data.plantings[0].crop, 'tomato');
  const note = digest(data, weather(), day);
  assert.match(note.title, /2 things/);
  assert.match(note.body, /Water Back bed.*gal/);
  assert.match(note.body, /Feed/);
  assert.equal(digest({ settings: {}, beds: [], plantings: [], waterings: [], tasks: [], harvests: [] }, weather(), day), null);
});

test('the workflow and calendar entries are well formed', () => {
  const yaml = workflow({ appUrl: 'https://me.github.io/apps/garden/', hour: 7, timeZone: 'America/New_York' });
  assert.match(yaml, /cron: '7 7 \* \* \*'/);
  assert.match(yaml, /timezone: 'America\/New_York'/);
  assert.match(yaml, /\$\{\{ github\.token \}\}/);
  assert.match(yaml, /issues: write/);
  const link = workflowLink('me/data', 'main', yaml);
  assert.ok(link.length < 6000, `${link.length}`);
  assert.equal(new URL(link).searchParams.get('value'), yaml);
  assert.match(calendarLink({ title: 'Sow peas', day: '2027-03-10' }), /dates=20270310%2F20270311/);
  const file = ics([{ key: 'a', due: '2027-03-10', title: 'Sow peas, beans', every: 7 }]);
  assert.match(file, /SUMMARY:Sow peas\\, beans/);
  assert.match(file, /RRULE:FREQ=DAILY;INTERVAL=7/);
});

test('the workflow, run as written: downloads the script and opens one issue', () => {
  const yaml = workflow({ appUrl: 'https://me.github.io/apps/garden/', hour: 7, timeZone: 'America/New_York' });
  // Exactly the files the workflow fetches, laid out as it lays them out.
  const app = mkdtempSync(join(tmpdir(), 'garden-run-'));
  for (const file of yaml.match(/for f in (.*); do/)[1].split(' ')) {
    mkdirSync(dirname(join(app, file)), { recursive: true });
    copyFileSync(join(dist, 'garden', file), join(app, file));
  }
  writeFileSync(join(app, 'package.json'), '{"type":"module"}');
  // Stand-ins for GitHub and Open-Meteo.
  writeFileSync(join(app, 'mock.mjs'), `
    globalThis.fetch = async (url, options = {}) => {
      if (url.startsWith('https://api.open-meteo.com/')) throw new Error('down');
      console.log('CALL', options.method ?? 'GET', url.replace('https://api.github.com', ''), options.body ?? '');
      return new Response(JSON.stringify(url.includes('?labels=') ? [{ number: 4 }] : {}));
    };`);
  const data = gardenFolder([
    ['garden', 'settings', { lat: 38, lon: -77, tz: 'UTC' }],
    ['tasks', 't1', { title: 'Turn the compost', next: '2020-01-01', every: 7 }],
  ]);
  const out = execFileSync(process.execPath, ['--import', pathToFileURL(join(app, 'mock.mjs')).href, join(app, 'remind.mjs'), data], {
    env: { ...process.env, GITHUB_REPOSITORY: 'me/data', GITHUB_REPOSITORY_OWNER: 'me', GH_TOKEN: 't' },
  }).toString();
  assert.match(out, /No weather/);
  assert.match(out, /CALL PATCH \/repos\/me\/data\/issues\/4 {"state":"closed"}/);
  assert.match(out, /CALL POST \/repos\/me\/data\/issues .*Turn the compost.*"assignees":\["me"\]/);
});

test('new seed: a full root zone never hides a drying seedbed', () => {
  const sown = { id: 'p9', crop: 'carrot', bed: 'b1', method: 'sow', plan: m.addDays(day, -2), planted: m.addDays(day, -2) };
  const onDay = m.waterStatus(bed, [{ ...sown, planted: day, plan: day }], [], weather(), day);
  assert.equal(onDay.due, false); // sowing day is watered in
  assert.equal(onDay.top.moisture, 1);
  const w = m.waterStatus(bed, [sown], [], weather(), day);
  assert.equal(w.due, true);
  assert.equal(w.layer, 'top');
  assert.ok(w.moisture > w.top.moisture, `roots ${w.moisture}`);
  assert.ok(w.top.moisture <= 0.5, `top ${w.top.moisture}`); // the reading that asks is low
  assert.match(m.waterWords(w), /top 2 inches.*Deeper down is fine/);
  const watered = m.waterStatus(bed, [sown], [{ bed: 'b1', date: day, mm: w.mm }], weather(), day);
  assert.equal(watered.due, false);
  assert.ok(watered.top.moisture > 0.95);
  const transplant = m.waterStatus(bed, [{ ...tomato, planted: m.addDays(day, -2) }], [], weather(), day);
  assert.equal(transplant.top.inches, 4);
});

test('advice and reading agree on every day after a sowing', () => {
  const planted = m.addDays(day, -20);
  for (let i = 0; i <= 20; i++) {
    const today = m.addDays(planted, i);
    const w = m.waterStatus(bed, [{ crop: 'bean-bush', bed: 'b1', method: 'sow', planted }], [], weather(), today);
    const reading = w.layer === 'top' ? w.top : w;
    assert.equal(w.due, reading.moisture <= reading.low + 1e-9, `day ${i}: ${JSON.stringify({ due: w.due, layer: w.layer, m: reading.moisture, low: reading.low })}`);
  }
});

test('sow-again nudges: in season, once, and not after you say no', () => {
  const f = { spring: '04-15', fall: '10-25' };
  const lettuce = { id: 'l1', crop: 'lettuce', bed: 'b1', method: 'sow', planted: '2027-04-01' };
  assert.deepEqual(m.sowAgain([lettuce], f, '2027-04-12').map((x) => [x.crop.id, x.due]), [['lettuce', '2027-04-15']]);
  assert.equal(m.sowAgain([{ ...lettuce, noAgain: true }], f, '2027-04-20').length, 0);
  assert.equal(m.sowAgain([lettuce, { id: 'l2', crop: 'lettuce', method: 'sow', plan: '2027-04-18' }], f, '2027-04-20').length, 0);
  assert.equal(m.sowAgain([{ ...lettuce, planted: '2027-05-20' }], f, '2027-06-20').length, 0); // too hot: window closed
  assert.equal(m.sowAgain([{ ...tomato, method: 'sow' }], f, '2027-06-01').length, 0); // not sown in rounds
  const list = m.agenda({ settings: { frostSpring: f.spring, frostFall: f.fall }, plantings: [lettuce] }, null, '2027-04-20');
  assert.ok(list.items.some((i) => i.key === 'again.l1' && i.late === 5));
  assert.equal(digest({ settings: { frostSpring: f.spring, frostFall: f.fall }, beds: [], plantings: [lettuce], waterings: [], tasks: [], harvests: [] }, null, '2027-04-20'), null);
  assert.match(digest({ settings: { frostSpring: f.spring, frostFall: f.fall }, beds: [], plantings: [lettuce], waterings: [], tasks: [], harvests: [] }, null, '2027-04-15').body, /Sow more leaf lettuce/);
});

test('seed packets age by crop', () => {
  assert.equal(m.seedState({ crop: 'onion', year: 2027 }, day).tone, 'soon'); // keeps one year
  assert.equal(m.seedState({ crop: 'tomato', year: 2027 }, day).tone, 'good');
  assert.equal(m.seedState({ crop: 'onion', year: 2026 }, day).tone, 'old');
  assert.equal(m.seedState({ crop: 'tomato', year: 2024 }, day).tone, 'soon');
  assert.equal(m.seedState({ crop: 'basil', year: 2022 }, day).tone, 'unknown');
  assert.equal(m.seedState({ crop: 'tomato' }, day).text, 'No year on it');
});

test('every plant has its own drawing', async () => {
  const source = readFileSync(new URL('../apps/garden/art.js', import.meta.url), 'utf8');
  const { ART_IDS } = await import(`data:text/javascript,${encodeURIComponent(source)}`);
  assert.deepEqual(CROPS.filter((c) => !ART_IDS.includes(c.id)).map((c) => c.id), []);
});
