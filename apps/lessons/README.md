# Lessons

Your lessons in one offline app: your courses, widgets you can search and show on
their own, quizzes when you choose to take them, and spaced review of the facts.

- **Lessons** are HTML files in `lessons/lessons/` in your private data repository,
  added by you or an AI agent. See [LESSON-FORMAT.md](LESSON-FORMAT.md).
- **One screen.** Review when cards are due, the lesson to continue, then every
  course with its progress. Switch to "By date" to see what was added last.
- **At a glance.** A lesson opens to its main idea, key numbers, a diagram and an
  outline that opens part by part, with the widgets inside. One bottom bar marks
  it done, quizzes you or opens the full lesson.
- **Subjects and sequences** come from the lesson files, so there are no folders
  to manage.
- **Review** is opt-in per lesson. Cards are scheduled with FSRS-5 at 90% target
  recall; a forgotten card returns in the same session. Undo the last answer, or
  stop asking a card for good.
- **Archive** a lesson to stop it asking. It stays readable; Reopen resumes its
  schedule.
- **Your data** is plain files: lessons as HTML, progress and notes as JSON.

Not built: push reminders, grading of written answers (you grade yourself),
editing lessons inside the app.
