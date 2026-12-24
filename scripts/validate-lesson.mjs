// Check lesson files before giving them to the library:
//   node scripts/validate-lesson.mjs a.lesson.html [more…]
import { readFileSync } from 'node:fs';
import { checkLesson } from '../apps/library/lib/lesson-format.js';

let failed = !process.argv[2];
if (failed) console.log('Usage: node scripts/validate-lesson.mjs <file.lesson.html> …');
for (const file of process.argv.slice(2)) {
  const { manifest, errors, warnings } = checkLesson(readFileSync(file, 'utf8'));
  failed ||= errors.length > 0;
  console.log(`${errors.length ? 'FAIL' : 'ok  '} ${file}${manifest ? `: ${manifest.widgets?.length ?? 0} widgets, ${manifest.cards?.length ?? 0} cards, ${manifest.questions?.length ?? 0} questions` : ''}`);
  for (const e of errors) console.log(`     error: ${e}`);
  for (const w of warnings) console.log(`     warning: ${w}`);
}
process.exit(failed ? 1 : 0);
