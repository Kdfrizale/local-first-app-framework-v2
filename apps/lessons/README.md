# Lessons

Your lessons in one offline app: your courses, widgets you can search and show on
their own, quizzes when you choose to take them, and spaced review of the facts.

- **Lessons** are HTML files in `lessons/lessons/` in your private data repository,
  added by you or an AI agent. See [LESSON-FORMAT.md](LESSON-FORMAT.md).
- **Home** shows only lessons: the courses you are in the middle of, the three
  newest and a tile for every category. A category opens to its courses, a course
  to its lessons, and you can pin either to keep it first. All lessons by date are
  one tap from "Recently added".
- **The header** on home has search, practice (numbered when cards are due; it
  opens review and the mixed quizzes) and more (sync status and when it last
  synced, flags and notes, by date, settings). On a wide screen the last two open at the side.
- **At a glance.** A lesson opens to its main idea, key numbers, a diagram and an
  outline that opens part by part, with the widgets inside. One bottom bar marks
  it done, quizzes you or opens the full lesson.
- **Categories and sequences** come from the lesson files (`subject`, `course`,
  `order`), so there are no folders to manage.
- **Marks.** Hold a word while reading (or drag with a mouse), move the handles
  to any stretch, and pick a tag: Note, Confusing, Go deeper or your own. A tag can
  say what your AI should do with it; ask it to fix the open flags
  ([how](LESSON-FORMAT.md#flags-from-the-reader)) and what it did shows beside each.
- **Done** means you reached the end of the lesson, or tapped Done. Until then it
  reopens where you stopped, on any synced device.
- **Mixed quiz** draws ten questions from the lessons you have read, brings recent
  misses back and rests what you just got right. Answer order changes each time.
- **Review** is opt-in per lesson, with a toggle beside Quiz while reading. Cards are scheduled with FSRS-5 at 90% target
  recall; a forgotten card returns in the same session. Undo the last answer, or
  stop asking a card for good.
- **Archive** a lesson to stop it asking. It stays readable; Reopen resumes its
  schedule.
- **Your data** is plain files: lessons as HTML, progress and notes as JSON.

Not built: push reminders, grading of written answers (you grade yourself),
editing lessons inside the app.

## Changing the app

`app.js` starts it and picks the screen; `screens/` holds one file per screen;
`lib/` holds the logic with no screen of its own.

- `npm test` drives every screen, sync, offline use and updating from old data in
  a simulated page (`tests/lessons-*.test.mjs`). Run it before every change ships.
- `npm run test:lessons:e2e` repeats the main flows in Chromium at phone,
  unfolded-Fold and desktop widths, including hold-and-drag and the service worker.
- Both run on GitHub before anything is published; a failure stops the publish.
- `node tests/lessons-speed.mjs` times start-up and search with 380 lessons.
- `tests/fixtures/lessons-device.json` is data written by an earlier version. If a
  change cannot read it, it cannot read real devices either.
