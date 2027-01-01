// Flags made while reading in the Lessons app, for an AI agent to act on.
//   node scripts/flags.mjs <data repository>                      list open flags
//   node scripts/flags.mjs <data repository> done <id> "<what you did>"
// A flag is a mark whose tag says what to do. It reads lessons/data/marks/ and
// tags/ (never writes there) and records what was done in lessons/flags-done.json,
// which the app reads at its next sync.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { RESOLVED, tagMap, tagOf, openFlags, readResolved, bothNotes } from '../apps/lessons/lib/marks.js';
import { alternatives } from '../framework/lib/crdt.js';
import { readManifest } from '../apps/lessons/lib/lesson-format.js';

const [root, command, id, reply] = process.argv.slice(2);
const usage = () => {
  console.log('Usage: node scripts/flags.mjs <data repository> [done <flag id> "<what you did>"]');
  process.exit(1);
};
if (!root || !existsSync(join(root, 'lessons'))) usage();

/** The records of one synced collection that have not been removed. */
function records(collection) {
  const folder = join(root, 'lessons', 'data', collection);
  const out = [];
  for (const name of existsSync(folder) ? readdirSync(folder).filter((n) => n.endsWith('.json')) : []) {
    for (const [key, cells] of Object.entries(JSON.parse(readFileSync(join(folder, name), 'utf8')).records)) {
      const row = { id: key };
      for (const [field, cell] of Object.entries(cells)) row[field] = cell[0];
      if (cells.note) row.note = bothNotes(cells.note[0], alternatives(cells.note));
      if (!row._deleted) out.push(row);
    }
  }
  return out;
}
const marks = records('marks');
const tags = tagMap(records('tags'));

const resolvedPath = join(root, RESOLVED);
const text = existsSync(resolvedPath) ? readFileSync(resolvedPath, 'utf8') : '{}';
// Writing over a file that does not parse would lose every earlier reply.
try {
  JSON.parse(text);
} catch {
  console.error(`${RESOLVED} is not readable JSON. Fix it first.`);
  process.exit(1);
}
const resolved = readResolved(text);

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
  const open = openFlags(marks, resolved, tags);
  console.log(`${open.length} open flag${open.length === 1 ? '' : 's'}`);
  for (const m of open) {
    const tag = tagOf(tags, m.kind);
    console.log(`\nid: ${m.id}\ntag: ${tag.name}\ndo: ${tag.ask}\nfile: ${files.get(m.lesson) ?? `(no lesson with id ${m.lesson})`}`);
    if (m.heading) console.log(`under: ${m.heading}${m.section ? ` (#${m.section})` : ''}`);
    if (m.widget) console.log(`in widget: ${m.widget}`);
    console.log(`passage: ${JSON.stringify(m.quote)}\nbefore: ${JSON.stringify(m.prefix ?? '')}  after: ${JSON.stringify(m.suffix ?? '')}`);
    if (m.note) console.log(`note from the reader: ${JSON.stringify(m.note)}`);
  }
}
