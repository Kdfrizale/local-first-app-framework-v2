# Lessons

Your lessons in one offline app: a catalog, widgets you can search and show on
their own, quizzes when you choose to take them, and spaced review of the facts.

- **Lessons** are HTML files in `lessons/lessons/` in your private data repository,
  added by you or an AI agent. See [LESSON-FORMAT.md](LESSON-FORMAT.md).
- **At a glance.** The list shows each lesson's main idea, topics and one number.
  A lesson opens to its key numbers, a diagram and an outline that opens part by
  part, with the widgets inside.
- **Sequences.** Lessons of one course with an `order` form a path: lesson 3 of 7,
  previous and next, what is done, and where to continue.
- **Subjects** come from the lesson files, so there are no folders to manage. A
  subject with more than one course also shows its courses.
- **Timeline** of lessons by the date they were made, newest or oldest first, or in
  course order. The newest one is marked and also shows on Today.
- **Review** is opt-in per lesson. Cards are scheduled with FSRS-5 at 90% target
  recall; a forgotten card returns in the same session. Undo the last answer, or
  stop asking a card for good.
- **Archive** a lesson to stop it asking. It stays readable; Reopen resumes its
  schedule.
- **Your data** is plain files: lessons as HTML, progress and notes as JSON.

Not built: push reminders, grading of written answers (you grade yourself),
editing lessons inside the app.
