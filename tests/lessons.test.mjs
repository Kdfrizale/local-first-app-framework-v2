import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { checkLesson, readManifest, replaceManifest } from '../apps/lessons/lib/lesson-format.js';
import { schedule, recall, DAY } from '../apps/lessons/lib/fsrs.js';
import { buildQueue, lessonCards, forecast } from '../apps/lessons/lib/review.js';
import { pullLessons, cached, shownEntries } from '../apps/lessons/lib/files.js';
import { useFiles, fileProblems, lessons, today, grade, undoGrade, skipCard, states } from '../apps/lessons/lib/library.js';
import { memoryStore } from '../apps/lessons/lib/memory-store.js';
import config from '../apps/lessons/app.config.js';
import { mentioned, relatedTo, brokenLinks } from '../apps/lessons/lib/related.js';
import { createIndex } from '../apps/lessons/lib/search.js';
import { frameDoc, widgetFile } from '../apps/lessons/lib/frame.js';
import { lessonDate, readDate, byNewest, byOldest } from '../apps/lessons/lib/dates.js';
import { glanceOf, subjectOf, PICTURES } from '../apps/lessons/lib/glance.js';
import { sequences, placeOf, checkSequences, isDone } from '../apps/lessons/lib/sequence.js';
import { stepsBack, under } from '../apps/lessons/lib/trail.js';
import { categories, pageOf, keepGoing } from '../apps/lessons/lib/hub.js';
import { anchors } from '../apps/lessons/lib/anchor.js';
import { RESOLVED, readResolved, flagState, picked, tagMap, tagOf, menuTags, spot } from '../apps/lessons/lib/marks.js';
import { pickQuestions, answered, rest, optionOrder } from '../apps/lessons/lib/mixed.js';
import { serializeShard } from '../framework/lib/merge.js';
import { writeRegister } from '../framework/lib/crdt.js';

const example = readFileSync(new URL('../apps/lessons/example.lesson.html', import.meta.url), 'utf8');
const manifest = readManifest(example);

test('the example lesson follows its own format', () => {
  const { errors, warnings, gaps } = checkLesson(example);
  assert.deepEqual(errors, []);
  assert.deepEqual(warnings, []);
  assert.deepEqual(gaps, []);
});

test('a broken lesson is refused with reasons', () => {
  const bad = replaceManifest(example, { ...manifest, widgets: [{ id: 'gone', title: 'x', about: 'y' }], questions: [{ id: 'q', type: 'choice', q: '?', options: ['a', 'b'], answer: 5 }] });
  const { errors } = checkLesson(bad);
  assert.ok(errors.some((e) => e.includes('data-widget="gone"')));
  assert.ok(errors.some((e) => e.includes('index of the right option')));
});

test('review gaps grow after success and reset after forgetting', () => {
  const t = Date.UTC(2027, 0, 1);
  const a = schedule(undefined, 3, t);
  assert.equal((a.due - t) / DAY, 3);
  const b = schedule(a, 3, a.due);
  assert.ok(b.due - a.due > 3 * DAY);
  const c = schedule(b, 1, b.due);
  assert.ok(c.s < b.s && c.due - b.due < DAY && c.lapses === 1);
  assert.ok(Math.abs(recall(a.s, a.s) - 0.9) < 1e-9);
});

test('only lessons in review ask for anything, and archiving stops it', () => {
  const now = Date.UTC(2027, 0, 10, 12);
  const lesson = (id, status) => ({ id, status, manifest: { ...manifest, id } });
  const lessons = [lesson('a', 'reviewing'), lesson('b', 'new'), lesson('c', 'archived')];
  const q = buildQueue({ lessons, states: new Map(), now });
  assert.deepEqual([...new Set(q.items.map((i) => i.lessonId))], ['a']);
  assert.equal(buildQueue({ lessons, states: new Map(), now, newPerDay: 2, introducedToday: 1 }).items.length, 1);
});

test('a missed question becomes a card', () => {
  const states = new Map([['how-memory-fades~q:q1', { s: 1, last: 0, due: 0 }]]);
  assert.equal(lessonCards(manifest, states).length, manifest.cards.length + 1);
});

test('search finds a widget from half-remembered words', () => {
  const find = createIndex([
    { type: 'widget', id: 'cash', title: 'How much cash is in the room?', text: 'sliders for people and average cash' },
    { type: 'widget', id: 'herd', title: 'Thundering herd', text: 'retries and jitter' },
  ]);
  assert.equal(find('something about estimating the cash in a room')[0].id, 'cash');
  assert.equal(find('retry storm')[0].id, 'herd');
});

test('a shared widget file leaves out cards and questions', () => {
  const file = widgetFile(example, 'forgetting-curve');
  assert.ok(!file.includes('Why does trying to recall'));
  assert.ok(file.includes('From the lesson'));
  assert.ok(frameDoc(example, { widget: 'forgetting-curve' }).includes('isolate'));
});

test('lesson files in the data repository are copied down, changed and removed', async () => {
  const store = memoryStore(config);
  await store.setMeta('settings', { repo: 'me/data' });
  const second = replaceManifest(example, { ...manifest, id: 'second' });
  const repo = { 'lessons/lessons/a.lesson.html': example, 'lessons/lessons/sub/b.html': second, 'lessons/data/review/00.json': '{}', 'other/c.html': example };
  let reads = 0;
  const gh = () => ({
    listTree: async () => Object.entries(repo).map(([path, text]) => ({ path, sha: `${path}:${text.length}` })),
    getBlob: async (sha) => (reads++, repo[sha.split(':')[0]]),
  });
  assert.equal(await pullLessons(store, gh), null); // nothing synced yet
  await store.setMeta('sync', { repo: 'me/data', tree: 't1' });
  assert.deepEqual(await pullLessons(store, gh), { added: 2, updated: 0, removed: 0 });
  assert.equal(await pullLessons(store, gh), null); // same tree, no requests
  repo['lessons/lessons/a.lesson.html'] = `${example}\n`;
  delete repo['lessons/lessons/sub/b.html'];
  await store.setMeta('sync', { repo: 'me/data', tree: 't2' });
  assert.deepEqual(await pullLessons(store, gh), { added: 0, updated: 1, removed: 1 });
  assert.equal(reads, 3);
  useFiles(shownEntries(await cached(store)));
  assert.deepEqual(lessons(store).map((l) => l.id), ['how-memory-fades']);
});

test('a broken or doubled lesson file is reported and the rest still load', () => {
  useFiles({ 'a.html': { html: example }, 'b.html': { html: example }, 'c.html': { html: '<p>no manifest</p>' } });
  assert.deepEqual(fileProblems().map((p) => p.path), ['b.html', 'c.html']);
});

test('undo puts a card back, and a skipped card is never queued', async () => {
  const store = memoryStore(config);
  const key = 'how-memory-fades~c';
  const first = await grade(store, { key, rating: 3 });
  const second = await grade(store, { key, rating: 1 });
  await undoGrade(store, second);
  assert.equal(states(store).get(key).reps, 1);
  assert.equal(store.all('log').length, 1);
  await undoGrade(store, first);
  assert.equal(states(store).get(key).s, 0); // as if never seen
  await grade(store, { key, rating: 3 }); // graded again after an undo
  assert.equal(states(store).get(key).reps, 1);

  const lesson = { id: 'how-memory-fades', status: 'reviewing', manifest };
  const card = `${lesson.id}~${manifest.cards[0].id}`;
  await skipCard(store, card, true);
  const q = buildQueue({ lessons: [lesson], states: states(store), now: Date.now() });
  assert.ok(!q.items.some((i) => i.key === card));
  assert.equal(q.items.length, manifest.cards.length - 1);
  assert.equal(today(store).introduced, 2); // the answered card and the skipped one
  assert.equal(forecast([lesson], states(store), Date.now()).length, 7);
});

test('lessons sort by when they were made, and say so when the date is missing', () => {
  const at = (created, seen) => ({ manifest: { title: created ?? 'none', order: 1 }, when: lessonDate(created, seen) });
  const morning = at('2026-12-24T09:00-05:00');
  const noon = at('2026-12-24T12:30-05:00');
  const before = at('2026-12-21');
  const none = at(undefined);
  assert.deepEqual([before, none, morning, noon].sort(byNewest), [noon, morning, before, none]);
  assert.deepEqual([noon, none, before, morning].sort(byOldest), [before, morning, noon, none]);
  const arrived = Date.parse('2027-01-02T10:00-05:00');
  assert.equal(lessonDate(undefined, arrived).at, arrived);
  assert.equal(readDate('2026-02-30'), null);
  assert.equal(readDate('last Tuesday'), null);
  assert.match(checkLesson(replaceManifest(example, { ...manifest, created: undefined })).gaps.join(), /"created" is missing/);
});

test('a lesson added later is stamped with when it arrived', async () => {
  const store = memoryStore(config);
  await store.setMeta('settings', { repo: 'me/data' });
  const second = replaceManifest(example, { ...manifest, id: 'second' });
  const repo = { 'lessons/lessons/a.lesson.html': example };
  const gh = () => ({
    listTree: async () => Object.entries(repo).map(([path, text]) => ({ path, sha: `${path}:${text.length}` })),
    getBlob: async (sha) => repo[sha.split(':')[0]],
  });
  await store.setMeta('sync', { repo: 'me/data', tree: 't1' });
  await pullLessons(store, gh);
  repo['lessons/lessons/b.lesson.html'] = second;
  await store.setMeta('sync', { repo: 'me/data', tree: 't2' });
  await pullLessons(store, gh);
  const { entries } = await cached(store);
  assert.equal(entries['lessons/lessons/a.lesson.html'].seen, undefined);
  assert.ok(entries['lessons/lessons/b.lesson.html'].seen > 0);
});

test('a lesson without its subject or front page is shown, but not finished', () => {
  const bare = replaceManifest(example, { ...manifest, subject: undefined, glance: undefined });
  const { errors, gaps } = checkLesson(bare);
  assert.deepEqual(errors, []);
  assert.match(gaps.join(), /"subject" is missing/);
  assert.match(gaps.join(), /"glance" is missing/);
  const seen = glanceOf(readManifest(bare));
  assert.equal(seen.idea, manifest.summary);
  assert.deepEqual(seen.loose, ['forgetting-curve']);
  assert.equal(subjectOf(readManifest(bare)), manifest.course);
});

test('every widget needs a part, and a picture must be drawable', () => {
  const glance = { ...manifest.glance, parts: [{ title: 'One', gist: 'g', widgets: ['nope'] }], picture: { type: 'loop', steps: ['a'] } };
  const gaps = checkLesson(replaceManifest(example, { ...manifest, glance })).gaps.join(' ');
  assert.match(gaps, /unknown widget "nope"/);
  assert.match(gaps, /"forgetting-curve" is not in any part/);
  assert.match(gaps, /cannot be drawn/);
});

test('odd input in the front page never breaks a lesson', () => {
  for (const type of [...PICTURES, 'other']) {
    const seen = glanceOf({ glance: { topics: 'x', stats: [null, 3], parts: [null, { title: 1 }], examples: {}, picture: { type, rows: [null], nodes: 'no', steps: 7, head: null } }, widgets: null });
    assert.equal(seen.picture, null, type);
    assert.equal(seen.parts.length, 1);
  }
});

test('the format notes name every picture type the app can draw', () => {
  const notes = readFileSync(new URL('../apps/lessons/LESSON-FORMAT.md', import.meta.url), 'utf8');
  for (const type of PICTURES) assert.ok(notes.includes(`| \`${type}\` |`), type);
});

const step = (id, order, extra = {}, course = 'Maps') => ({ id, manifest: { id, title: id, subject: 'Geography', course, order, ...extra } });

test('lessons of a course with an order form a sequence, with previous and next', () => {
  const all = [step('c', 3), step('a', 1, { upcoming: ['old plan'] }), step('b', 2), step('alone', undefined), step('solo', 1, {}, 'Rivers')];
  const found = sequences(all);
  assert.equal(found.size, 1);
  const place = placeOf(found, all[2]);
  assert.deepEqual([place.at, place.previous.id, place.next.id, place.sequence.steps.length], [2, 'a', 'c', 3]);
  assert.deepEqual(place.sequence.upcoming, [], 'only the last lesson holds the plan');
  assert.equal(placeOf(found, all[3]), null, 'no order, so it stands alone');
  assert.equal(placeOf(found, all[4]), null, 'a course of one is not a sequence');
});

test('a single lesson with more planned after it starts a sequence', () => {
  const only = step('a', 1, { upcoming: ['Second', 'a', 7] });
  const place = placeOf(sequences([only]), only);
  assert.deepEqual(place.sequence.upcoming, ['Second']);
});

test('the checker catches two lessons in one place, gaps and a plan in the wrong lesson', () => {
  const manifests = [step('a', 1, { upcoming: ['x'] }), step('b', 1), step('d', 4), step('loose', undefined)].map((l) => l.manifest);
  const { gaps, warnings } = checkSequences(manifests);
  assert.deepEqual(gaps.map((g) => g.id), ['b']);
  assert.match(warnings.map((w) => w.message).join(' '), /jumps from 1 to 4/);
  assert.match(warnings.map((w) => w.message).join(' '), /stands alone/);
  assert.match(warnings.map((w) => w.message).join(' '), /"upcoming" is read from the last lesson/);
  assert.match(checkLesson(replaceManifest(example, { ...manifest, order: 0 })).errors.join(), /"order"/);
});

test('your own done mark outranks what reading, review and quizzes suggest', () => {
  assert.equal(isDone({ id: 'a', status: 'new' }), false);
  assert.equal(isDone({ id: 'a', status: 'new', read: 1 }), true);
  assert.equal(isDone({ id: 'a', status: 'new', done: null }, new Set(['a'])), true);
  assert.equal(isDone({ id: 'a', status: 'reviewing', read: 1, done: false }, new Set(['a'])), false);
  assert.equal(isDone({ id: 'a', status: 'new', done: true }), true);
});

test('back controls return to what is already in the history', () => {
  const lesson = '#/lesson/a';
  assert.equal(stepsBack(['#/', lesson], '#/'), -2);
  assert.equal(stepsBack(['#/', lesson], lesson), -1);
  assert.equal(stepsBack(['#/', '#/search'], '#/'), -2);
  // Another lesson's page is under us: go there, then swap it.
  assert.equal(stepsBack(['#/', lesson], '#/lesson/b'), -1);
  // Never past the last visit home: that was another journey.
  assert.equal(stepsBack(['#/', '#/subject/a', '#/', lesson], '#/subject/a'), 0);
  assert.equal(under(Array(60).fill('#/'), lesson).length, 40);
  // Opened straight from a link: nothing to return to.
  assert.equal(stepsBack([], '#/'), 0);
});

test('categories and courses come from the lessons, and each lesson has one page', () => {
  const l = (id, subject, course, order, extra = {}) => ({ id, when: { at: extra.at ?? 1 }, read: extra.read, manifest: { id, title: id, subject, course, order, upcoming: extra.upcoming } });
  const all = [
    l('a2', 'Computing', 'System design', 2), l('a1', 'Computing', 'System design', 1, { read: 9 }), l('ref', 'Computing', 'System design'),
    l('net', 'Computing', 'Networking', undefined, { at: 5 }), l('k1', 'Knots', 'Knots', 1, { upcoming: ['Hitches'] }),
  ];
  const found = categories(all, (x) => !!x.read);
  assert.deepEqual([...found.keys()].sort(), ['Computing', 'Knots']);
  const computing = found.get('Computing');
  assert.deepEqual([computing.total, computing.done, computing.courses.size], [4, 1, 2]);
  assert.deepEqual(computing.courses.get('System design').lessons.map((x) => x.id), ['a1', 'a2', 'ref']);
  assert.equal(pageOf(found, all[0]), '#/course/Computing/System%20design');
  assert.equal(pageOf(found, all[3]), '#/subject/Computing', 'a lone lesson needs no page of its own');
  assert.equal(pageOf(found, all[4]), '#/subject/Knots', 'one course, so no course level');
  assert.equal(pageOf(found, l('gone', 'Computing', 'System design', 3)), '#/', 'an archived lesson is listed nowhere');
  const { begun } = keepGoing(found, (x) => !!x.read);
  assert.deepEqual(begun.map((x) => [x.course.name, x.next.id]), [['System design', 'a2']]);
  assert.equal(keepGoing(found, () => false).start.course.name, 'System design', 'with nothing begun, one to start');
});

const linking = (id, related, body = '') => ({ id, manifest: { id, related }, html: body });

test('lessons point at each other through the list, mentions and back links', () => {
  const all = [
    linking('a', ['b'], '<p>See <span data-lesson="c">C</span> and <b data-lesson="a">this one</b></p>'),
    linking('b'), linking('c'), linking('d', ['a', 'gone']),
  ];
  assert.deepEqual(mentioned(all[0].html), ['c', 'a']);
  const related = relatedTo(all);
  assert.deepEqual(related.get('a'), ['b', 'c', 'd']);
  assert.deepEqual(related.get('c'), ['a']);
  assert.deepEqual(related.get('d'), ['a']);
  assert.deepEqual(brokenLinks(all), [{ id: 'd', message: 'Links to "gone", but no lesson has that id.' }]);
});

test('text that only talks about data-lesson is not a link', () => {
  assert.deepEqual(mentioned('<p>Write data-lesson="x" on a span</p>'), []);
});

test('the framed page carries the link bridge', () => {
  const page = frameDoc('<body><script>1</script></body>', { y: 40 });
  assert.match(page, /openLesson/);
  assert.match(page, /"y":40/);
});

// ---- marks and mixed quizzes ----
const find = anchors();

test('a marked passage is found again after the lesson changes around it', () => {
  const before = 'Intro.\n  A queue holds work.\n  A queue holds work until a worker is free. End.';
  const start = before.lastIndexOf('A queue');
  const mark = find.describe(before, start, start + 'A queue holds work'.length);
  assert.equal(mark.quote, 'A queue holds work');
  const after = `New opening paragraph.\n${before.replace('Intro.', 'A longer intro.')}`;
  const [a, b] = find.locate(after, mark);
  assert.equal(after.slice(a, b), 'A queue holds work');
  assert.equal(a, after.lastIndexOf('A queue'), 'the neighbours pick the right copy');
  assert.equal(find.locate('Nothing like it here.', mark), null);
  assert.equal(find.describe('a    b', 1, 4), null, 'only space is not a passage');
  const long = Array.from({ length: 200 }, (_, i) => `word${i}`).join(' ');
  const whole = find.describe(long, 0, long.length);
  assert.equal(whole.quote, long, 'a very long passage is kept whole');
  const edited = long.replace('word100 ', 'a changed middle ');
  assert.deepEqual(find.locate(edited, whole), [0, edited.length], 'and found by its ends after an edit inside');
  const across = find.describe('one\n\n  two', 0, 10);
  assert.equal(across.quote, 'one two');
  assert.deepEqual(find.locate('one two', across), [0, 7]);
});

test('a flag stays open until it is fixed, and can be reopened', () => {
  const flag = { id: 'f', kind: 'wrong', made: 1 };
  const done = readResolved('{"f":{"at":"2027-01-02T10:00:00Z","reply":"Corrected."}}');
  assert.equal(flagState(flag).open, true);
  assert.deepEqual(flagState(flag, done), { open: false, reply: 'Corrected.' });
  assert.equal(flagState({ ...flag, reopened: Date.parse('2027-01-03') }, done).open, true);
  assert.equal(flagState({ ...flag, closed: 5 }).open, false);
  assert.equal(flagState({ ...flag, kind: 'highlight' }).open, false, 'a highlight asks for nothing');
  assert.deepEqual(readResolved('not json'), {});
  assert.deepEqual(readResolved('[1]'), {});
  assert.equal(picked({ quote: '  ' }), null);
  assert.equal(picked({ quote: 'x'.repeat(50000) }).quote.length, 20000);
  assert.equal(spot({ first: { top: 1 } }), null);
});

test('tags can be renamed, removed and added, and say which marks are flags', () => {
  const start = tagMap();
  assert.deepEqual(menuTags(start).map((t) => t.name), ['Note', 'Confusing', 'Go deeper']);
  const wrong = { id: 'w', kind: 'wrong' };
  assert.equal(flagState(wrong, {}, start).open, true, 'an old Wrong flag is still open');
  assert.equal(tagOf(start, 'wrong').name, 'Wrong');
  const mine = tagMap([
    { id: 'confusing', name: 'Lost me' },
    { id: 'deeper', off: true },
    { id: 't-1', name: 'Quiz me', color: 'red;}', ask: 'Write a question on this.', made: 5 },
    { id: 'highlight', ask: 'Do what the note says.' },
  ]);
  assert.deepEqual(menuTags(mine).map((t) => t.name), ['Note', 'Lost me', 'Quiz me']);
  assert.equal(tagOf(mine, 'confusing').ask, 'Explain this more clearly.', 'a rename keeps the rest');
  assert.equal(tagOf(mine, 'deeper').name, 'Go deeper', 'marks keep a removed tag’s name');
  assert.match(tagOf(mine, 't-1').color, /^#[0-9a-f]{6}$/, 'a color that is not one is ignored');
  assert.equal(flagState({ id: 'h', kind: 'highlight' }, {}, mine).open, true);
  assert.equal(flagState({ id: 'u', kind: 'gone' }, {}, mine).open, false);
});

test('the file of finished flags comes down with the lessons', async () => {
  const store = memoryStore(config);
  await store.setMeta('settings', { repo: 'me/data' });
  const repo = { 'lessons/lessons/a.lesson.html': example };
  const gh = () => ({
    listTree: async () => Object.entries(repo).map(([path, text]) => ({ path, sha: `${path}:${text.length}` })),
    getBlob: async (sha) => repo[sha.split(':')[0]],
  });
  await store.setMeta('sync', { repo: 'me/data', tree: 't1' });
  await pullLessons(store, gh);
  assert.equal((await cached(store)).resolved, null);
  repo[RESOLVED] = '{"f":{"at":"2027-01-02T10:00:00Z","reply":"Done."}}';
  await store.setMeta('sync', { repo: 'me/data', tree: 't2' });
  assert.deepEqual(await pullLessons(store, gh), { added: 0, updated: 0, removed: 0 });
  assert.equal(readResolved((await cached(store)).resolved.text).f.reply, 'Done.');
});

test('the flags script lists what the app saved and records what was done', () => {
  const dir = mkdtempSync(join(tmpdir(), 'flags-'));
  mkdirSync(join(dir, 'lessons/data/marks'), { recursive: true });
  mkdirSync(join(dir, 'lessons/lessons'), { recursive: true });
  writeFileSync(join(dir, 'lessons/lessons/a.lesson.html'), example);
  const record = (kind, extra = {}) => Object.fromEntries(Object.entries({ lesson: 'how-memory-fades', kind, quote: `the ${kind} words`, note: 'why?', made: 1, ...extra }).map(([k, v]) => [k, writeRegister(undefined, v, '000000001.0000.dev')]));
  writeFileSync(join(dir, 'lessons/data/marks/00.json'), serializeShard({ one: record('deeper'), two: record('highlight'), three: record('wrong', { _deleted: true }), four: record('t-1') }, 1));
  mkdirSync(join(dir, 'lessons/data/tags'), { recursive: true });
  const tag = Object.fromEntries(Object.entries({ name: 'Quiz me', ask: 'Write a question on this.' }).map(([k, v]) => [k, writeRegister(undefined, v, '000000001.0000.dev')]));
  writeFileSync(join(dir, 'lessons/data/tags/00.json'), serializeShard({ 't-1': tag }, 1));
  const script = fileURLToPath(new URL('../scripts/flags.mjs', import.meta.url));
  const run = (...args) => execFileSync(process.execPath, [script, dir, ...args], { encoding: 'utf8', stdio: 'pipe' });
  const listed = run();
  assert.match(listed, /^2 open flags\n/);
  assert.match(listed, /tag: Quiz me\ndo: Write a question on this\./);
  assert.match(listed, /file: lessons\/lessons\/a\.lesson\.html/);
  assert.match(listed, /the deeper words/);
  run('done', 'one', 'Added a worked case.');
  assert.match(run(), /^1 open flag\n/);
  assert.equal(JSON.parse(readFileSync(join(dir, RESOLVED), 'utf8')).one.reply, 'Added a worked case.');
  assert.throws(() => run('done', 'nope', 'x'));
  writeFileSync(join(dir, RESOLVED), '{ broken');
  assert.throws(() => run('done', 'one', 'x'), 'a file it cannot read is not overwritten');
});

test('a mixed quiz brings back misses, then new questions, and rests what you know', () => {
  const now = Date.UTC(2027, 0, 20);
  const day = 86_400_000;
  const lesson = (id) => ({ id, manifest: { questions: ['q1', 'q2', 'q3'].map((q) => ({ id: q })) } });
  const lessons = ['a', 'b', 'c', 'd'].map(lesson);
  const key = (x) => `${x.lessonId}~${x.q.id}`;
  const fresh = pickQuestions({ lessons, asked: new Map(), now, count: 4 });
  assert.equal(new Set(fresh.map((x) => x.lessonId)).size, 4, 'one a lesson while that fills it');
  assert.equal(pickQuestions({ lessons, asked: new Map(), now, count: 10 }).length, 10);
  const asked = new Map([
    ['a~q1', { last: now - 2 * day, score: 0, streak: 0 }],
    ['b~q1', { last: now - 2 * day, score: 1, streak: 1 }],
    ['c~q1', { last: now - 30 * day, score: 1, streak: 1 }],
  ]);
  const picked = pickQuestions({ lessons, asked, now, count: 10 }).map(key);
  assert.ok(picked.includes('a~q1'), 'a miss comes back');
  assert.ok(!picked.includes('b~q1'), 'just answered right: resting');
  const all = pickQuestions({ lessons, asked, now, count: 12 }).map(key);
  assert.equal(new Set(all).size, 12, 'resting ones still fill a short pool, each once');
  assert.equal(answered({ streak: 2 }, 1, now).streak, 3);
  assert.equal(answered({ streak: 2 }, 0.5, now).streak, 0);
  assert.equal(rest(1), 7 * day);
  assert.equal(rest(20), 180 * day);
});

test('answer order changes, unless an option depends on its place', () => {
  const q = { options: ['a', 'b', 'c', 'd'], why: 'Because.' };
  let i = 0;
  const random = () => [0, 0, 0][i++ % 3];
  assert.notDeepEqual(optionOrder(q, random), [0, 1, 2, 3]);
  assert.deepEqual([...optionOrder(q)].sort(), [0, 1, 2, 3]);
  assert.deepEqual(optionOrder({ options: ['x', 'y', 'All of the above'] }), [0, 1, 2]);
  assert.deepEqual(optionOrder({ options: ['x', 'y', 'Both of these'] }), [0, 1, 2]);
  assert.deepEqual(optionOrder({ options: ['x', 'y'], why: 'The second option leaks.' }), [0, 1]);
});

test('only the reader gets the marking script', () => {
  assert.ok(frameDoc(example, { marks: true }).includes('lm-handle'));
  assert.ok(!frameDoc(example).includes('lm-handle'));
  assert.ok(!widgetFile(example, 'forgetting-curve').includes('lm-handle'));
});

test('an opened lesson counts as begun and recently used, but not as done', () => {
  const lesson = (id, order, more) => ({ id, status: 'new', manifest: { id, title: id, course: 'C', order }, ...more });
  const list = [lesson('a', 1, { opened: 5 }), lesson('b', 2)];
  const done = (l) => isDone(l);
  const found = categories(list, done);
  const category = found.get('C');
  assert.deepEqual([category.done, category.begun, category.used], [0, true, 5]);
  assert.equal(keepGoing(found, done).begun[0].next.id, 'a');
});
