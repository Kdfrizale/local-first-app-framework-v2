// Check lesson files before giving them to the library:
//   node scripts/validate-lesson.mjs a.lesson.html [more…]
// To check a sequence, give it every lesson of the course at once.
import { readFileSync } from 'node:fs';
import { checkLesson } from '../apps/lessons/lib/lesson-format.js';
import { checkSequences } from '../apps/lessons/lib/sequence.js';
import { brokenLinks } from '../apps/lessons/lib/related.js';

let failed = !process.argv[2];
if (failed) console.log('Usage: node scripts/validate-lesson.mjs <file.lesson.html> …');
// Read them all first: a sequence can only be checked as a whole.
const files = process.argv.slice(2).map((file) => {
  const html = readFileSync(file, 'utf8');
  return { file, html, ...checkLesson(html) };
});
const together = checkSequences(files.map((f) => f.manifest).filter(Boolean));
// Links can only be judged with more than one lesson to look through.
if (files.length > 1) together.warnings.push(...brokenLinks(files.filter((f) => f.manifest)));
for (const { file, manifest, errors, warnings, gaps } of files) {
  const mine = (list) => list.filter((x) => x.id === manifest?.id).map((x) => x.message);
  gaps.push(...mine(together.gaps));
  warnings.push(...mine(together.warnings));
  const bad = errors.length + gaps.length > 0;
  failed ||= bad;
  console.log(`${bad ? 'FAIL' : 'ok  '} ${file}${manifest ? `: ${manifest.widgets?.length ?? 0} widgets, ${manifest.cards?.length ?? 0} cards, ${manifest.questions?.length ?? 0} questions` : ''}`);
  for (const e of errors) console.log(`     error: ${e}`);
  for (const g of gaps) console.log(`     missing: ${g}`);
  for (const w of warnings) console.log(`     warning: ${w}`);
}
process.exit(failed ? 1 : 0);
