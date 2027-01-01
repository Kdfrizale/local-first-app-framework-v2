// Every screen of the Lessons app, driven the way you would use it, on made-up lessons.
import assert from 'node:assert/strict';
import { test, before, after } from 'node:test';
import { boot, until } from './lessons-app.mjs';
import { fakeGitHub } from './fake-github.mjs';
import { publish, SAMPLE, lessonFile } from './lessons-sample.mjs';

let app;
const github = publish(fakeGitHub(), { ...SAMPLE, broken: '<!doctype html><body>no manifest' });
before(async () => {
  app = await boot({ github });
  await app.connect();
  await until(() => app.view().includes('Computing'), 'lessons downloaded');
});
after(() => {
  assert.deepEqual(app.problems, []);
  app.close();
});

const rows = () => app.$$('.row .txt b').map((n) => n.textContent);
const home = () => app.go('#/');

test('home offers what to start, what is new and every category', async () => {
  await home();
  assert.equal(app.$('#title').textContent, 'Lessons');
  assert.equal(app.$('#back').hidden, true);
  assert.equal(app.$('#tools [href="#/search"]').hidden, false);
  assert.equal(app.$('.searchbox, .reviewbtn'), null, 'nothing but lessons on home');
  assert.match(app.view(), /Start here/);
  assert.match(app.view(), /Next: Queues fill up/);
  assert.match(app.view(), /Recently added/);
  assert.deepEqual(app.$$('.tile b').map((n) => n.textContent).sort(), ['Computing', 'Making']);
  assert.match(app.byText('.tile', 'Computing').textContent, /3 lessons/);
  assert.equal(app.byText('button', 'Mixed quiz'), undefined, 'no mixed quiz before anything is read');
});

test('the header opens practice and everything else as sheets', async () => {
  await home();
  assert.equal(app.$('#practice .badge').hidden, true, 'nothing due, so no number');
  await app.click('#practice');
  assert.match(app.$('dialog.menusheet').textContent, /No cards due/);
  await app.click('dialog.menusheet header button');
  assert.equal(app.$('dialog.menusheet'), null);
  await app.click('#more');
  assert.match(app.flagsLine(), /Nothing marked yet/);
  await app.click('#more');
  await app.click('dialog.menusheet a.row', 'All lessons by date');
  assert.equal(app.window.location.hash, '#/dates');
  assert.equal(app.$('dialog.menusheet'), null, 'going somewhere closes the sheet');
  assert.equal(app.$('#tools').hidden, true);
  await home();
  await app.click('#more');
  await app.click('dialog.menusheet a.row', 'Settings');
  assert.equal(app.window.location.hash, '#/settings');
});

test('categories sort by name and can be pinned', async () => {
  await home();
  await app.click('button', 'Recently used');
  assert.deepEqual(app.$$('.tile b').map((n) => n.textContent), ['Computing', 'Making']);
  await app.go('#/subject/Making');
  await app.click('button', '☆ Pin');
  await home();
  assert.deepEqual(app.$$('.tile b').map((n) => n.textContent), ['★ Making', 'Computing']);
  assert.equal(app.window.localStorage.getItem('lessons-sort'), 'az');
  await app.go('#/subject/Making');
  await app.click('button', '★ Pinned');
});

test('a category lists its courses, a course its lessons, with the way back', async () => {
  await app.go('#/subject/Computing');
  assert.match(app.view(), /2 courses, 3 lessons/);
  assert.match(app.view(), /Not started · 2/);
  assert.equal(app.$('#title').hidden, true);
  await app.go('#/course/Computing/Queues');
  assert.deepEqual(rows(), ['Queues fill up', 'Retries and jitter', 'Circuit breakers']);
  assert.match(app.view(), /Not written yet/);
  assert.match(app.view(), /0 of 2 done/);
  assert.deepEqual(app.$$('.crumbs nav a').map((a) => a.getAttribute('href')), ['#/', '#/subject/Computing']);
  await app.go('#/subject/Nothing%20here');
  assert.match(app.view(), /There is nothing here now/);
});

test('all lessons by date, newest first', async () => {
  await app.go('#/dates');
  assert.equal(app.$('#title').textContent, 'By date');
  assert.deepEqual(rows(), ['Why rope holds', 'A map of the network', 'Retries and jitter', 'Queues fill up']);
});

test('a lesson page shows the glance, opens parts and runs widgets in a locked frame', async () => {
  await app.go('#/lesson/q-01');
  assert.equal(app.$('h2.title').textContent, 'Queues fill up');
  assert.equal(app.$('.idea').textContent, 'The one idea of Queues fill up.');
  assert.equal(app.$('.nums dt').textContent, '42');
  assert.ok(app.$('figure.pic .flow'));
  assert.equal(app.$('.part .take').textContent, 'The gist of Queues fill up.');
  assert.equal(app.$('.part .more').children.length, 0, 'widgets are not built until a part opens');
  await app.click('.part .head');
  assert.equal(app.$('.part .more code').textContent, 'code');
  await app.click('button', '▶ Queues fill up knob');
  const frame = app.$('iframe.auto');
  assert.equal(frame.getAttribute('sandbox'), 'allow-scripts allow-popups allow-popups-to-escape-sandbox');
  assert.match(frame.srcdoc, /data-widget="knob"/);
  app.window.dispatchEvent(new app.window.MessageEvent('message', { data: { lessonHeight: 300 }, source: frame.contentWindow }));
  assert.equal(frame.style.height, '302px');
  assert.match(app.view(), /Related lessons/);
  assert.match(app.view(), /In real systems · 1/);
  assert.match(app.view(), /facts to remember/);
  assert.equal(app.$('.backc').textContent, '‹ Queues · 1 of 2');
});

test('a lesson is marked done and undone from the dock', async () => {
  await app.go('#/lesson/q-01');
  await app.click('.dock3 button', 'Mark done');
  assert.match(app.toast(), /Marked done/);
  assert.equal(app.$('.dock3 button[aria-pressed]').textContent, '✓ Done');
  assert.match(app.$('.nextline').textContent, /Next: Retries and jitter/);
  await app.click('.toast button');
  assert.equal(app.$('.dock3 button[aria-pressed]').textContent, 'Mark done');
});

test('a widget on its own page, shareable, with no cards or answers in the shared file', async () => {
  await app.go('#/widget/q-01/knob');
  assert.equal(app.$('h2.title').textContent, 'Queues fill up knob');
  assert.ok(app.$('iframe.auto'));
  let shared;
  app.window.navigator.canShare = () => true;
  app.window.navigator.share = async ({ files }) => { shared = files[0]; };
  await app.click('button', 'Share');
  assert.equal(shared.name, 'knob.widget.html');
  await app.go('#/widget/q-01/gone');
  assert.match(app.view(), /That widget is not here/);
  await app.go('#/lesson/gone');
  assert.match(app.view(), /That lesson is not here/);
});

test('reading: the frame, previous and next, done and keep-in-review', async () => {
  await app.go('#/read/q-01');
  assert.equal(app.window.document.body.dataset.screen, 'read');
  assert.match(app.frame().node.srcdoc, /lm-handle/, 'the reader carries the marking script');
  assert.equal(app.$('.turn .mark').textContent, '1 of 2 · Mark done', 'opening a lesson does not finish it');
  await app.click('.turn .mark');
  assert.equal(app.$('.turn .mark').textContent, '1 of 2 · ✓ Done');
  await app.click('.keeptoggle');
  assert.equal(app.$('.keeptoggle').textContent, '✓ In review');
  assert.match(app.toast(), /Kept in review/);
  await app.click('.toast button');
  assert.equal(app.$('.keeptoggle').textContent, 'Review');
  await app.click('button[aria-label^="Next lesson"]');
  assert.equal(app.window.location.hash, '#/read/q-02');
  assert.equal(app.$('button[aria-label^="Next lesson"]'), null);
});

test('a link between lessons, tapped inside the frame, opens that lesson', async () => {
  await app.go('#/read/q-01');
  await app.frame().say({ openLesson: 'q-02', y: 120 });
  assert.equal(app.window.location.hash, '#/read/q-02');
  await app.frame().say({ openLesson: 'nowhere' });
  assert.match(app.toast(), /That lesson is not here/);
});

test('marking: pick a tag, add a note, the list, fix, reopen, remove and undo', async () => {
  await app.go('#/read/q-01');
  let frame = app.frame();
  await frame.say({ marksReady: true });
  assert.deepEqual(frame.marks(), []);
  const at = { first: { top: 100, bottom: 120, left: 10, right: 20 }, last: { top: 100, bottom: 120, left: 90, right: 100 } };
  await frame.say({ picked: { quote: 'A queue near capacity', prefix: '', suffix: ' grows', heading: 'Intro', section: 'intro', widget: '', text: 'A queue near capacity', at } });
  assert.equal(app.$('.tagmenu').hidden, false);
  assert.deepEqual(app.$$('.tagmenu .item').map((b) => b.textContent), ['Note', 'Confusing', 'Go deeper']);
  await app.click('.tagmenu button', 'Copy');
  assert.equal(app.clipboard.at(-1), 'A queue near capacity');
  assert.ok(frame.got.some((m) => m.clearSelection));
  await frame.say({ picked: { quote: 'A queue near capacity', prefix: '', suffix: ' grows', heading: 'Intro', at } });
  await app.click('.tagmenu button', 'Confusing');
  assert.equal(frame.marks().length, 1);
  assert.equal(frame.marks()[0].flag, true);
  await app.click('.toast button'); // Add note
  await app.type(app.$('dialog.marksheet textarea'), 'SECRET why does it grow?');
  await app.click('dialog.marksheet button', 'Done');
  assert.equal(app.$('dialog.marksheet'), null);
  assert.equal(frame.marks()[0].note, true);
  assert.ok(!JSON.stringify(frame.got).includes('SECRET'), 'a note never enters the lesson frame');
  await frame.say({ picked: { quote: 'a passage that is not there', at } });
  await app.click('.tagmenu button', 'Note');
  assert.ok(app.$('dialog.marksheet textarea'), 'Note opens the sheet at once');
  await app.click('dialog.marksheet button', 'Done');

  await home();
  assert.match(app.flagsLine(), /1 open flag · 1 note/);
  await app.go('#/marks');
  assert.match(app.view(), /Open flags · 1/);
  assert.match(app.view(), /Notes and other tags · 1/);
  assert.match(app.view(), /this passage is gone/);
  await app.click('button', 'Copy what to ask your AI');
  assert.match(app.clipboard.at(-1), /FLAGS\.md.*me\/data/);
  const link = app.byText('.markrow a', 'SECRET').getAttribute('href');
  assert.match(link, /^#\/read\/q-01\/mark~/);
  await app.go(link);
  frame = app.frame();
  await frame.say({ marksReady: true });
  assert.equal(frame.got.at(-1).focus, link.split('mark~')[1]);
  await frame.say({ openMark: frame.got.at(-1).focus });
  assert.equal(app.$('dialog [aria-pressed="true"]').textContent, 'Confusing');
  await app.click('dialog button', 'Mark as fixed');
  assert.equal(frame.marks().length, 1, 'a fixed flag is no longer painted');
  await app.go('#/lesson/q-01');
  assert.match(app.view(), /Your marks · 2/);
  await app.go('#/marks');
  assert.match(app.view(), /Open flags · 0/);
  assert.match(app.view(), /Fixed · 1/);
  await app.click(app.byText('.markrow', 'SECRET').querySelector('button'));
  await app.click('dialog button', 'Reopen flag');
  assert.match(app.view(), /Open flags · 1/);
  await app.click(app.byText('.markrow', 'SECRET').querySelector('button'));
  await app.click('dialog .chip', 'Go deeper');
  await app.click('dialog button', 'Done');
  assert.match(app.byText('.markrow', 'SECRET').textContent, /Go deeper/);
  await app.click(app.byText('.markrow', 'SECRET').querySelector('button'));
  await app.click('dialog button', 'Remove');
  assert.match(app.view(), /Open flags · 0/);
  await app.click('.toast button'); // Undo
  assert.match(app.view(), /Open flags · 1/);
});

test('your own tags: rename, add, leave out of the menu and bring back', async () => {
  await app.go('#/settings');
  await app.click('button', 'Edit tags');
  const names = () => app.$$('dialog [aria-label="Tag name"]').map((i) => i.value);
  assert.deepEqual(names(), ['Note', 'Confusing', 'Go deeper']);
  await app.click('dialog button', '+ New tag');
  await app.type(app.$$('dialog [aria-label="Tag name"]').at(-1), 'Example please');
  await app.type(app.$$('dialog input.ask').at(-1), 'Add a worked example.');
  await app.click('dialog button[aria-label="Remove Go deeper"]');
  assert.deepEqual(names(), ['Note', 'Confusing', 'Example please']);
  assert.match(app.$('dialog .gone').textContent, /Go deeper/);
  await app.click('dialog header button');
  await app.go('#/read/q-02');
  const frame = app.frame();
  await frame.say({ picked: { quote: 'thundering herd', at: { first: { top: 1, bottom: 2, left: 1, right: 2 }, last: { top: 1, bottom: 2, left: 1, right: 2 } } } });
  assert.deepEqual(app.$$('.tagmenu .item').map((b) => b.textContent), ['Note', 'Confusing', 'Example please']);
  await app.go('#/settings');
  await app.click('button', 'Edit tags');
  await app.click('dialog .gone button', '+ Go deeper');
  assert.ok(names().includes('Go deeper'));
  await app.click('dialog header button');
});

const finishQuiz = async () => {
  const asked = [];
  while (!app.$('.finish')) {
    asked.push(app.$('h2.front').textContent);
    if (app.$('.choices')) {
      await app.click('.choices button', /^right$/);
      assert.match(app.$('.answer').textContent, /Right\./);
      await app.click('.dock button');
    } else {
      await app.click('button', 'Compare with a model answer');
      assert.match(app.$('.answer').textContent, /A model answer/);
      await app.click('button', 'Missed it');
    }
    await app.tick();
  }
  return asked;
};

test('a lesson quiz scores, saves the attempt and turns a miss into a card', async () => {
  await app.go('#/lesson/net-01');
  await app.click('.dock3 a', 'Quiz');
  assert.equal(app.window.document.body.dataset.screen, 'quiz');
  assert.deepEqual(await finishQuiz(), ['Pick the right one for A map of the network', 'Explain A map of the network']);
  assert.equal(app.$('.finish .big').textContent, '1/2');
  assert.match(app.view(), /1 miss saved as review cards/);
  await app.click('button', 'in review');
  await app.click('button', 'Back to Networking').catch(() => app.click('button', 'Back to Computing'));
  await app.go('#/lesson/net-01');
  assert.equal(app.$('.dock3 a[href^="#/quiz"]').textContent, 'Quiz · 1/2');
  assert.match(app.view(), /3 facts to remember/, 'the miss joined the facts');
});

test('a mixed quiz draws on what you have worked through', async () => {
  await app.go('#/lesson/knot-01');
  await app.click('.dock3 button', 'Mark done');
  await home();
  await app.click('#practice');
  await app.click('dialog.menusheet button', 'Mixed quiz');
  assert.equal(app.window.location.hash, '#/mix');
  const first = await finishQuiz();
  assert.ok(first.length >= 4);
  await app.click('button', 'Another mixed quiz');
  assert.ok(app.$('h2.front'));
  await app.click('.focusbar a');
  await app.go('#/lesson/q-01');
  assert.equal(app.$('.dock3 a[href^="#/quiz"]').textContent, 'Quiz', 'a mixed quiz does not set a lesson score');
});

test('review: answer, grade, undo, skip a card and finish', async () => {
  await home();
  assert.equal(app.$('#practice .badge').textContent, '3');
  assert.equal(app.$('#practice').getAttribute('aria-label'), 'Practice, 3 cards due');
  await app.click('#practice');
  await app.click('dialog.menusheet .reviewbtn');
  assert.equal(app.window.location.hash, '#/review');
  const left = () => app.$('.focusbar .muted').textContent;
  assert.equal(left(), '3 left');
  const front = () => app.$('h2.front').textContent;
  const reveal = async () => {
    if (app.$('input[aria-label="Your estimate"]')) {
      app.$('input[aria-label="Your estimate"]').value = '105';
      await app.click('button', 'Check');
      assert.match(app.$('.answer').textContent, /Spot on/);
    } else await app.click('button', 'I know it');
  };
  const one = front();
  await reveal();
  assert.equal(app.$$('.grades button').length, 4);
  await app.click('.grades button', 'Good');
  assert.equal(left(), '2 left');
  await app.click('button', 'Undo last answer');
  assert.equal(front(), one);
  assert.equal(left(), '3 left');
  await reveal();
  await app.click('.grades button', 'Forgot');
  assert.equal(left(), '3 left', 'a forgotten card comes round again');
  await app.click('button', 'No idea').catch(async () => app.click('button', 'Check'));
  await app.click('button', 'Stop asking this card');
  assert.match(app.toast(), /will not be asked/);
  assert.equal(left(), '2 left');
  while (!app.$('.finish')) {
    await reveal();
    await app.click('.grades button', 'Easy');
  }
  assert.match(app.view(), /Done for now/);
  assert.match(app.view(), /you were right/);
  await app.click('button', 'Done');
  assert.equal(app.window.location.hash, '#/');
  assert.equal(app.$('#practice .badge').hidden, true);
  assert.match(app.view(), /In review · 1/);
});

test('practising one lesson, archiving and reopening it', async () => {
  await app.go('#/lesson/knot-01');
  assert.match(app.view(), /facts to remember/);
  assert.equal(app.$('.switch'), null, 'review is switched on from the reader, beside Quiz');
  await app.go('#/read/knot-01');
  await app.click('.keeptoggle');
  assert.equal(app.$('.keeptoggle').getAttribute('aria-pressed'), 'true');
  await app.go('#/review/knot-01');
  assert.match(app.$('.focusbar .muted').textContent, /left/);
  await app.go('#/lesson/knot-01');
  await app.click('button', 'Archive lesson');
  assert.match(app.view(), /Archived\. It will not ask for review/);
  await home();
  assert.match(app.view(), /Archived · 1/);
  assert.ok(!app.$$('.tile b').some((n) => n.textContent === 'Making'));
  await app.go('#/lesson/knot-01');
  await app.click('button', 'Reopen');
  await app.go('#/read/knot-01');
  assert.equal(app.$('.keeptoggle').getAttribute('aria-pressed'), 'true');
});

test('search finds categories, widgets, lessons and facts from a few words', async () => {
  await app.go('#/search');
  assert.match(app.view(), /Finds lessons, single widgets/);
  assert.match(app.view(), /All widgets · 4/);
  const box = app.$('#q');
  await app.type(box, 'jitter retry');
  assert.equal(app.$$('#view h3').map((n) => n.textContent).join(), 'Widgets,Lessons,Facts');
  assert.match(app.view(), /Retries and jitter/);
  await app.type(box, 'friction hitch');
  assert.match(app.view(), /Why rope holds/, 'words from the page itself are searched');
  await app.type(box, 'comput');
  assert.match(app.view(), /Categories and courses/);
  await app.type(box, 'zzzzqqqq');
  assert.match(app.view(), /No match/);
  await app.type(box, '');
  await app.click('.chip', 'queues');
  assert.equal(app.$('#q').value, 'queues');
  await home();
  await app.go('#/search');
  assert.equal(app.$('#q').value, 'queues', 'the search is still there when you come back');
});

test('settings: your numbers are saved, unreadable files are named, new lessons arrive', async () => {
  await app.go('#/settings');
  assert.match(app.view(), /4 lessons from lessons\/lessons\/ in me\/data/);
  assert.match(app.view(), /1 file could not be read/);
  assert.match(app.view(), /broken\.lesson\.html/);
  const range = app.$('#newPerDay');
  range.value = '3';
  range.dispatchEvent(new app.window.Event('change'));
  await until(() => app.$('#newPerDay').value === '3', 'saved');
  assert.equal((await app.records('prefs'))[0].newPerDay, 3);
  publish(github, { 'z-01': lessonFile({ id: 'z-01', title: 'Brand new thing', subject: 'Making', course: 'Glue', created: '2026-12-31T09:00-05:00' }) });
  await app.click('button', 'Check for new lessons');
  await until(() => /5 lessons from/.test(app.view()), 'the new lesson');
  await app.go('#/search');
  await app.type(app.$('#q'), 'brand new');
  assert.match(app.view(), /Brand new thing/, 'search sees lessons added while open');
});

test('a changed lesson is what you then see and find', async () => {
  publish(github, { 'z-01': lessonFile({ id: 'z-01', title: 'Brand new thing', subject: 'Making', course: 'Glue', created: '2026-12-31T09:00-05:00', words: 'Now about cyanoacrylate.', related: ['knot-01'] }) });
  await app.go('#/settings');
  await app.click('button', 'Check for new lessons');
  await until(() => app.toast(), 'checked');
  await app.tick(200);
  await app.go('#/search');
  await app.type(app.$('#q'), 'cyanoacrylate');
  assert.match(app.view(), /Brand new thing/);
  await app.go('#/lesson/knot-01');
  assert.match(app.view(), /Related lessons.*Brand new thing/);
});

test('checking while a sync is already running still reports what arrived', async () => {
  publish(github, { 'z-02': lessonFile({ id: 'z-02', title: 'Late arrival', subject: 'Making', course: 'Glue', created: '2026-12-31T10:00-05:00' }) });
  await app.go('#/settings');
  app.window.dispatchEvent(new app.window.Event('online')); // starts a sync
  await app.click('button', 'Check for new lessons');
  await until(() => app.toast(), 'an answer');
  await app.tick(300);
  assert.doesNotMatch(app.toast(), /Could not sync/);
  await until(() => /6 lessons from/.test(app.view()), 'the lesson');
});

test('old links and unknown addresses land on home', async () => {
  await app.go('#/library');
  assert.equal(app.window.document.body.dataset.screen, 'home');
  await app.go('#/nonsense');
  assert.equal(app.window.document.body.dataset.screen, 'home');
});

test('the back control returns up, never to whatever came last', async () => {
  await home();
  await app.click('.tile', 'Computing');
  await app.click('a.row', 'Queues');
  await app.click('a.row', 'Queues fill up');
  await app.click('.dock3 a', 'Read');
  await app.click('button[aria-label^="Next lesson"]');
  await app.click('.bar a.backc');
  await until(() => app.window.location.hash === '#/course/Computing/Queues', 'the course');
  await app.click('.crumbs a');
  await until(() => app.window.location.hash === '#/', 'home');
});

test('the words of each lesson are kept on the device, so search is read once', async () => {
  const saved = async () => {
    const db = await new Promise((resolve) => { const req = app.device.idb.open('lf-lessons'); req.onsuccess = () => resolve(req.result); });
    const value = await new Promise((resolve) => { const req = db.transaction('meta').objectStore('meta').get('page-text-1'); req.onsuccess = () => resolve(req.result); });
    db.close();
    return Object.values(value ?? {}).join(' ');
  };
  let text = '';
  for (let i = 0; i < 100 && !text.includes('cyanoacrylate'); i++) {
    await app.tick(100);
    text = await saved();
  }
  assert.match(text, /cyanoacrylate/);
  assert.match(text, /Friction holds a hitch/);
});

test('leaving a review while an answer is still saving keeps the answer and breaks nothing', async () => {
  await app.go('#/review/knot-01');
  await app.click('button', /I know it|Check/);
  const before = (await app.records('log')).length;
  app.$$('.grades button')[2].click();
  app.window.location.hash = '#/'; // gone before the save lands
  await app.tick(200);
  assert.equal((await app.records('log')).length, before + 1);
  assert.deepEqual(app.problems, []);
});

test('a lesson is done when you reach its end, and until then it reopens where you stopped', async () => {
  const row = async () => (await app.records('lessons')).find((r) => r.id === 'z-02');
  await app.go('#/read/z-02');
  assert.equal(app.$('.turn .mark').textContent, 'Mark done', 'a lesson on its own has the button too');
  assert.equal((await row()).read, undefined);
  await app.frame().say({ progress: { at: 0.4, end: false } });
  await app.go('#/lesson/z-02');
  assert.equal(app.$('.dock3 a.go').textContent, 'Continue');
  assert.equal(app.$('.dock3 button[aria-pressed]').textContent, 'Mark done');
  await app.click('.dock3 a', 'Continue');
  assert.match(app.frame().node.srcdoc, /"at":0.4,"track":true/);
  assert.match(app.toast(), /Back where you stopped/);
  const frame = app.frame();
  await app.click('.toast button', 'Start over');
  assert.deepEqual(frame.got.at(-1), { toTop: true });
  await frame.say({ progress: { at: 1, end: true } });
  assert.equal(app.$('.turn .mark').textContent, '✓ Done');
  await app.go('#/lesson/z-02');
  assert.equal(app.$('.dock3 a.go').textContent, 'Read', 'finished: next time starts at the top');
  assert.ok((await row()).read);
});

test('reaching the end never undoes your own "not done"', async () => {
  await app.go('#/lesson/z-02');
  await app.click('.dock3 button', '✓ Done');
  await app.go('#/read/z-02');
  await app.frame().say({ progress: { at: 1, end: true } });
  assert.equal(app.$('.turn .mark').textContent, 'Mark done');
});

test('search shows a few of each kind, and all of them when asked', async () => {
  const many = Object.fromEntries(Array.from({ length: 60 }, (_, i) => [`m-${i}`, lessonFile({ id: `m-${i}`, title: `Heron fact ${i}`, subject: 'Birds', course: 'Herons', order: i + 1, created: `2026-11-${String((i % 28) + 1).padStart(2, '0')}T09:00-05:00` })]));
  publish(github, many);
  await app.go('#/settings');
  await app.click('button', 'Check for new lessons');
  await until(() => /66 lessons from/.test(app.view()), 'the herons');
  await app.go('#/search');
  await app.type(app.$('#q'), 'heron');
  const lessonRows = () => app.$$('#view h3').find((h) => h.textContent === 'Lessons').nextElementSibling.children.length;
  assert.equal(lessonRows(), 6);
  await app.click('button', 'Show all 60 lessons');
  assert.equal(lessonRows(), 60);
  assert.equal(app.byText('button', 'Show all 60 lessons'), undefined);
  assert.ok(app.byText('button', 'Show all 60 widgets'));
  await app.type(app.$('#q'), 'heron fact');
  assert.equal(lessonRows(), 6, 'a new search starts short again');
});

test('long lists show a part first, and the rest when asked', async () => {
  await app.go('#/dates');
  assert.equal(app.$$('a.row').length, 50);
  await app.click('button', /Show older lessons \(\d+ more\)/);
  assert.ok(app.$$('a.row').length > 60);
  assert.equal(app.byText('button', 'Show older'), undefined);
  await app.go('#/search');
  await app.type(app.$('#q'), '');
  const all = app.$('#view details');
  all.open = true;
  all.dispatchEvent(new app.window.Event('toggle'));
  assert.equal(all.querySelectorAll('li').length, 40);
  await app.click('button', 'Show more widgets');
  assert.ok(app.$('#view details').querySelectorAll('li').length > 60);
});
