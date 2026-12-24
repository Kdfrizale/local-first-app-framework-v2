// Lesson format v1: one self-contained HTML file.
// The page is the lesson (read it in any browser). A JSON manifest inside it lists
// the parts the app treats separately: widgets, recall cards and quiz questions.
// Pure functions: used by the app and by scripts/validate-lesson.mjs.

import { readDate } from './dates.js';
import { checkGlance } from './glance.js';

export const FORMAT = 1;
const MANIFEST = /<script type="application\/json" id="lesson-manifest">([\s\S]*?)<\/script>/i;
const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const KINDS = ['fact', 'why', 'number', 'apply'];

export function readManifest(html) {
  const found = String(html).match(MANIFEST);
  if (!found) throw new Error('No lesson manifest. Add <script type="application/json" id="lesson-manifest">.');
  try {
    return JSON.parse(found[1]);
  } catch (error) {
    throw new Error(`The lesson manifest is not valid JSON: ${error.message}`);
  }
}

/** JSON that is safe to place inside a <script> element. */
export const manifestTag = (manifest) =>
  `<script type="application/json" id="lesson-manifest">${JSON.stringify(manifest, null, 1).replaceAll('<', '\\u003c')}</script>`;

export const replaceManifest = (html, manifest) => String(html).replace(MANIFEST, () => manifestTag(manifest));

/** The widget ids marked in the page with data-widget="id". */
export const markedWidgets = (html) =>
  [...String(html).replace(/<script[\s\S]*?<\/script>/gi, '').matchAll(/\sdata-widget="([^"]+)"/g)].map((m) => m[1]);

/**
 * Returns { manifest, errors, warnings, gaps }. A lesson with errors is not shown.
 * Gaps are things an author still has to write: the app copes without them, but
 * the checker does not let a new lesson through with any.
 */
export function checkLesson(html) {
  const errors = [];
  const warnings = [];
  let m;
  try {
    m = readManifest(html);
  } catch (error) {
    return { manifest: null, errors: [error.message], warnings, gaps: [] };
  }
  const text = (v) => typeof v === 'string' && v.trim().length > 0;
  if (m.format !== FORMAT) errors.push(`"format" must be ${FORMAT}.`);
  if (!SLUG.test(m.id ?? '')) errors.push('"id" must be lowercase letters, numbers and dashes.');
  if (!text(m.title)) errors.push('"title" is missing.');
  if (!text(m.course)) errors.push('"course" is missing.');
  if (m.order !== undefined && !(Number.isInteger(m.order) && m.order > 0)) errors.push('"order" is the lesson’s place in its sequence: 1, 2, 3. Leave it out for a lesson that stands alone.');
  if (m.upcoming !== undefined && !(Array.isArray(m.upcoming) && m.upcoming.every(text))) errors.push('"upcoming" must be a list of titles.');
  if (!text(m.summary)) warnings.push('"summary" is missing; the catalog and search use it.');
  const gaps = [];
  if (m.created === undefined) gaps.push('"created" is missing. Set it to when you made the lesson, like "2026-12-24T11:24-05:00"; the timeline sorts by it.');
  else if (!readDate(m.created)) gaps.push('"created" cannot be read as a date. Write it like "2026-12-24T11:24-05:00".');

  const ids = (list, name) => {
    const seen = new Set();
    for (const item of list) {
      if (!text(item?.id) || /[~\s"]/.test(item.id)) errors.push(`Every ${name} needs an "id" without spaces or "~".`);
      else if (seen.has(item.id)) errors.push(`Two ${name}s use the id "${item.id}".`);
      seen.add(item?.id);
    }
    return seen;
  };
  for (const key of ['widgets', 'cards', 'questions']) {
    if (m[key] !== undefined && !Array.isArray(m[key])) return { manifest: m, errors: [...errors, `"${key}" must be a list.`], warnings, gaps };
  }
  const widgets = ids(m.widgets ?? [], 'widget');
  ids(m.cards ?? [], 'card');
  ids(m.questions ?? [], 'question');

  const marked = markedWidgets(html);
  for (const id of widgets) {
    if (!marked.includes(id)) errors.push(`Widget "${id}" is listed but no element has data-widget="${id}".`);
  }
  for (const id of marked) if (!widgets.has(id)) warnings.push(`data-widget="${id}" is not listed in "widgets", so search cannot find it.`);
  for (const w of m.widgets ?? []) {
    if (!text(w.title) || !text(w.about)) errors.push(`Widget "${w.id}" needs a "title" and an "about" line.`);
  }
  for (const c of m.cards ?? []) {
    if (!text(c.front) || !text(c.back)) errors.push(`Card "${c.id}" needs "front" and "back".`);
    if (c.kind && !KINDS.includes(c.kind)) errors.push(`Card "${c.id}": "kind" is one of ${KINDS.join(', ')}.`);
    if (c.kind === 'number' && !(Number.isFinite(c.answer) && c.answer > 0)) errors.push(`Number card "${c.id}" needs a positive "answer".`);
    if (c.widget && !widgets.has(c.widget)) errors.push(`Card "${c.id}" points to unknown widget "${c.widget}".`);
    if (text(c.back) && c.back.length > 400) warnings.push(`Card "${c.id}": a long answer is hard to recall. Split it.`);
  }
  for (const q of m.questions ?? []) {
    if (!text(q.q)) errors.push(`Question "${q.id}" needs "q".`);
    if (q.type === 'choice') {
      if (!Array.isArray(q.options) || q.options.length < 2) errors.push(`Question "${q.id}" needs at least two "options".`);
      else if (!Number.isInteger(q.answer) || q.answer < 0 || q.answer >= q.options.length) errors.push(`Question "${q.id}": "answer" must be the index of the right option.`);
      if (!text(q.why)) warnings.push(`Question "${q.id}" has no "why"; feedback is what makes a miss useful.`);
    } else if (q.type === 'written') {
      if (!text(q.model)) errors.push(`Written question "${q.id}" needs a "model" answer.`);
    } else errors.push(`Question "${q.id}": "type" is "choice" or "written".`);
  }
  if (/<script[^>]+\ssrc=/i.test(html) || /<link[^>]+href=["']https?:/i.test(html) || /@import\s+url\(\s*["']?https?:/i.test(html)) {
    warnings.push('The page loads files from the network. The app blocks them, so it must work without them.');
  }
  const glance = checkGlance(m);
  return { manifest: m, errors, warnings: [...warnings, ...glance.long], gaps: [...gaps, ...glance.missing] };
}
