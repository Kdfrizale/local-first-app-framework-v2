// How long Lessons takes to start, open a lesson and search, with a large library.
// Run: node tests/lessons-speed.mjs [folder of .lesson.html files]
// Without a folder it makes up 380 lessons of about the usual size. Times are
// Node with a simulated page (no drawing): compare runs, not with a phone.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { boot, storage, until } from './lessons-app.mjs';
import { fakeGitHub } from './fake-github.mjs';
import { lessonFile } from './lessons-sample.mjs';

const dir = process.argv[2];
const words = 'queue retry cache index lock shard token stream batch replica leader quorum latency budget'.split(' ');
const filler = (n) => Array.from({ length: 300 }, (_, i) => `<p>${Array.from({ length: 18 }, (_, k) => words[(n * 7 + i * 3 + k * 5) % words.length]).join(' ')}.</p>`).join('\n');
const files = dir
  ? Object.fromEntries(readdirSync(dir).filter((f) => f.endsWith('.html')).map((f) => [`lessons/lessons/${f}`, readFileSync(join(dir, f), 'utf8')]))
  : Object.fromEntries(Array.from({ length: 380 }, (_, n) => [`lessons/lessons/s-${n}.lesson.html`, lessonFile({ id: `s-${n}`, title: `Lesson ${n}`, subject: `Subject ${n % 10}`, course: `Course ${n % 40}`, order: Math.floor(n / 40) + 1, created: '2026-12-01T09:00-05:00', body: filler(n) })]));

const github = fakeGitHub();
for (const [path, text] of Object.entries(files)) github.handEdit(path, text);
const device = storage();
let app = await boot({ github, device });
await app.connect();
await until(() => app.$('.tile'), 'download', 60_000);
app.close();

const times = {};
const timed = async (name, fn) => {
  const start = performance.now();
  await fn();
  (times[name] ??= []).push(performance.now() - start);
};
/** From asking for a screen to it being there: the render runs in the hashchange event. */
const show = (hash) => new Promise((resolve) => {
  app.window.addEventListener('hashchange', () => resolve(), { once: true });
  app.window.location.hash = hash;
});
const typed = (value) => {
  const box = app.$('#q');
  box.value = value;
  box.dispatchEvent(new app.window.Event('input'));
};

const ids = Object.keys(files).map((p) => /"id":\s*"([a-z0-9-]+)"/.exec(files[p].slice(files[p].indexOf('lesson-manifest')))?.[1]).filter(Boolean);
for (let run = 0; run < 3; run++) {
  await timed('start to home', async () => {
    app = await boot({ device }); // boot() returns once the first screen is drawn
    await until(() => app.$('.tile'), 'home', 60_000);
  });
  await timed('home again', async () => { await show('#/dates'); await show('#/'); });
  for (const id of ids.slice(run * 5, run * 5 + 5)) await timed('open a lesson', () => show(`#/lesson/${id}`));
  await show('#/search');
  await timed('first search', () => typed('retry budget'));
  await app.tick(100);
  await timed('next keystroke', () => typed('retry budgets'));
  await show('#/');
  await timed('back to search', () => show('#/search'));
  await show(`#/lesson/${ids[0]}`);
  await app.click('.dock3 button[aria-pressed]');
  await app.tick(300);
  await timed('search after a change', () => show('#/search'));
  app.close();
}
console.log(`${ids.length} lessons, ${(Object.values(files).join('').length / 1e6).toFixed(1)} MB (middle of ${3} runs)`);
for (const [name, list] of Object.entries(times)) console.log(`${name.padEnd(24)}${list.sort((a, b) => a - b)[Math.floor(list.length / 2)].toFixed(0).padStart(7)} ms`);
process.exit(0);
