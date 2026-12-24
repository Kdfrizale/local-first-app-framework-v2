// The daily phone reminder. GitHub Actions runs this in your private data
// repository each morning (see reminders.js for the workflow it goes with): it
// reads your garden, asks Open-Meteo for the day's weather, and opens an issue
// assigned to you when something needs doing. GitHub then notifies your phone.
//
//   node remind.mjs <path to the garden folder>   (needs Node 22+)

import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseShard } from './lib/merge.js';
import { valueOf } from './lib/crdt.js';
import { agenda, localDay, volumeText, temp, fmtDay } from './model.js';
import { fetchWeather } from './weather.js';

export const LABEL = 'garden-reminder';

export function loadData(dir) {
  const read = (collection) => {
    const folder = join(dir, 'data', collection);
    if (!existsSync(folder)) return [];
    const out = [];
    for (const file of readdirSync(folder).filter((f) => f.endsWith('.json'))) {
      const { records } = parseShard(readFileSync(join(folder, file), 'utf8'), file);
      for (const [id, f] of Object.entries(records)) {
        if (f._deleted?.[0]) continue;
        out.push({ id, ...Object.fromEntries(Object.entries(f).map(([k, cell]) => [k, valueOf(cell)])) });
      }
    }
    return out;
  };
  return {
    settings: read('garden').find((r) => r.id === 'settings') ?? {},
    beds: read('beds'), plantings: read('plantings'), waterings: read('waterings'), tasks: read('tasks'), harvests: read('harvests'),
  };
}

export function digest(data, weather, today) {
  const { items } = agenda(data, weather, today);
  // Harvest checks and sow-again nudges are said once, not every morning.
  const todo = items.filter((i) => i.type !== 'rain' && !((i.type === 'harvest' || i.type === 'again') && i.late > 0));
  if (!todo.length) return null;
  const units = data.settings.units;
  const day = weather?.days.find((d) => d.date === today);
  const lines = todo.map((i) => {
    const extra = i.type === 'water' ? ` About ${volumeText(i.water.litres, units)}.` : i.type === 'frost' ? ` Low ${temp(i.low, units)}.` : '';
    return `- ${i.icon} **${i.title}**. ${i.detail}${extra}${i.late && i.type !== 'again' ? ` _(${i.late} day${i.late === 1 ? '' : 's'} late)_` : ''}`;
  });
  const sky = day ? `\n\nToday: high ${temp(day.tmax, units)}, low ${temp(day.tmin, units)}, ${day.prob ?? 0}% chance of rain.` : '';
  const head = todo.some((i) => i.type === 'frost') ? '🥶 Frost tonight or soon' : `🌱 ${todo.length} thing${todo.length === 1 ? '' : 's'} to do`;
  return { title: `${head} · ${fmtDay(today, { weekday: true })}`, body: `${lines.join('\n')}${sky}\n\nTick things off in the Garden app and this list stays right.` };
}

async function github(path, options = {}) {
  const res = await fetch(`https://api.github.com/repos/${process.env.GITHUB_REPOSITORY}${path}`, {
    ...options,
    headers: { authorization: `Bearer ${process.env.GH_TOKEN}`, accept: 'application/vnd.github+json', 'x-github-api-version': '2022-11-28' },
  });
  if (!res.ok) throw new Error(`GitHub ${options.method ?? 'GET'} ${path}: ${res.status} ${await res.text()}`);
  return res.json();
}

async function main(dir) {
  const data = loadData(dir);
  const { settings } = data;
  if (settings.lat == null) return console.log('No garden location yet. Set it in the app and let it sync.');
  const weather = await fetchWeather(settings).catch((e) => console.log(`No weather: ${e.message}`));
  const today = localDay(new Date(), weather?.tz ?? settings.tz);
  const note = digest(data, weather, today);
  // Yesterday's list is stale either way.
  for (const old of await github(`/issues?labels=${LABEL}&state=open&per_page=20`)) {
    await github(`/issues/${old.number}`, { method: 'PATCH', body: JSON.stringify({ state: 'closed' }) });
  }
  if (!note) return console.log('Nothing to do today.');
  const owner = process.env.GITHUB_REPOSITORY_OWNER;
  await github('/issues', { method: 'POST', body: JSON.stringify({ title: note.title, body: `@${owner}\n\n${note.body}`, labels: [LABEL], assignees: [owner] }) });
  console.log(note.title);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main(process.argv[2] ?? 'garden');
