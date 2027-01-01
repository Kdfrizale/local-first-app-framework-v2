// Flags made while reading in the Lessons app, for an AI agent to act on.
//   node scripts/flags.mjs <data repository>                      list open flags
//   node scripts/flags.mjs <data repository> done <id> "<what you changed>"
// It reads lessons/data/marks/ (never writes there) and records what was done
// in lessons/flags-done.json, which the app reads at its next sync.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { RESOLVED, KINDS, openFlags, readResolved } from '../apps/lessons/lib/marks.js';
import { readManifest } from '../apps/lessons/lib/lesson-format.js';

const [root, command, id, reply] = process.argv.slice(2);
const usage = () => {
  console.log('Usage: node scripts/flags.mjs <data repository> [done <flag id> "<what you changed>"]');
  process.exit(1);
};
if (!root || !existsSync(join(root, 'lessons'))) usage();

const marks = [];
const folder = join(root, 'lessons', 'data', 'marks');
for (const name of existsSync(folder) ? readdirSync(folder).filter((n) => n.endsWith('.json')) : []) {
  const { records } = JSON.parse(readFileSync(join(folder, name), 'utf8'));
  for (const [key, cells] of Object.entries(records)) {
    const mark = { id: key };
    for (const [field, cell] of Object.entries(cells)) mark[field] = cell[0];
    if (!mark._deleted) marks.push(mark);
  }
}

const resolvedPath = join(root, RESOLVED);
const text = existsSync(resolvedPath) ? readFileSync(resolvedPath, 'utf8') : '{}';
const resolved = readResolved(text);
// Writing over a file that does not parse would lose every earlier reply.
try {
  JSON.parse(text);
} catch {
  console.error(`${RESOLVED} is not readable JSON. Fix it first.`);
  process.exit(1);
}

if (command === 'done') {
  if (!id || !reply?.trim()) usage();
  if (!marks.some((m) => m.id === id)) {
    console.error(`No mark has the id ${id}.`);
    process.exit(1);
  }
  resolved[id] = { at: new Date().toISOString(), reply: reply.trim() };
  writeFileSync(resolvedPath, `${JSON.stringify(resolved, null, 2)}\n`);
  console.log(`Marked ${id} done in ${RESOLVED}. Commit it with your lesson change.`);
} else if (command) usage();
else {
  const files = new Map();
  const lessons = join(root, 'lessons', 'lessons');
  for (const name of readdirSync(lessons, { recursive: true }).filter((n) => /\.html?$/i.test(n))) {
    try {
      files.set(readManifest(readFileSync(join(lessons, name), 'utf8')).id, `lessons/lessons/${name}`);
    } catch { /* not a lesson */ }
  }
  const open = openFlags(marks, resolved);
  console.log(`${open.length} open flag${open.length === 1 ? '' : 's'}`);
  for (const m of open) {
    console.log(`\nid: ${m.id}\nasks: ${KINDS[m.kind].label}. ${KINDS[m.kind].ask}\nfile: ${files.get(m.lesson) ?? `(no lesson with id ${m.lesson})`}`);
    if (m.heading) console.log(`under: ${m.heading}${m.section ? ` (#${m.section})` : ''}`);
    if (m.widget) console.log(`in widget: ${m.widget}`);
    console.log(`passage: ${JSON.stringify(m.quote)}\nbefore: ${JSON.stringify(m.prefix ?? '')}  after: ${JSON.stringify(m.suffix ?? '')}`);
    if (m.note) console.log(`note from the reader: ${JSON.stringify(m.note)}`);
  }
}
