# Lesson format, version 1

For an AI agent (or a person) adding a lesson to the Lessons app. One lesson is **one
self-contained HTML file** named `<id>.lesson.html`. It reads fine in any browser.
A JSON manifest inside it lists the parts the app treats separately.

## Skeleton

```html
<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Retry budgets</title>
<script type="application/json" id="lesson-manifest">
{
  "format": 1,
  "id": "sd-08-case-studies",
  "title": "Architecture case studies",
  "course": "System design",
  "order": 8,
  "summary": "One or two sentences. Shown in the catalog and searched.",
  "tags": ["microservices", "segment"],
  "created": "2026-12-24T11:24-05:00",
  "widgets": [
    { "id": "split-cost", "title": "When does a split pay off?",
      "about": "What the widget lets you try, in the words someone would search for.",
      "tags": ["cost", "services"] }
  ],
  "cards": [
    { "id": "why-split", "kind": "why", "front": "…?", "back": "…", "widget": "split-cost" },
    { "id": "n-peak", "kind": "number", "front": "1 billion a day is how many a second?",
      "back": "About 11,600.", "answer": 11574, "unit": "events/s", "tolerance": 1.5 }
  ],
  "questions": [
    { "id": "q1", "type": "choice", "q": "…?", "options": ["…", "…", "…"], "answer": 1, "why": "…" },
    { "id": "q2", "type": "written", "q": "…?", "model": "…" }
  ],
  "drill": ["A follow-up question worth asking later."]
}
</script>
<style>/* the lesson's own look, light and dark */</style>
</head>
<body>
  <main>
    <h1>…</h1>
    <section id="idea"> … reading … </section>
    <div data-widget="split-cost"> … one interactive thing … </div>
  </main>
  <script> /* inline code for the widgets */ </script>
</body>
</html>
```

Inside the manifest, write `<` as `\u003c`.

## The date

**Always set `created`**: the date and time you made the lesson, with the offset,
like `"2026-12-24T11:24-05:00"`. The app's timeline and "Latest lesson" sort by it,
so read the clock rather than guessing. When you edit a lesson later, leave
`created` as it is. A bare `"2026-12-24"` also works, but lessons from the same
day may then be out of order.

## Rules for the page

- **No network.** No CDN scripts, web fonts or remote images. The app blocks them
  and lessons must work offline. Inline SVG and `data:` images are fine.
- **No quiz in the page.** Questions and cards live in the manifest, so the person
  chooses when to be tested.
- **Widgets stand alone.** Put `data-widget="id"` on the one element that holds the
  whole widget: heading, controls, result and a line saying what the model assumes.
  It is shown on its own when someone searches for it or explains it to a friend,
  so it must make sense without the text around it.
- Plain inline `<script>`. Do not depend on `localStorage` (it is unavailable in
  the app's frame). Phone first: 360 px wide with no sideways scrolling.
- Give each widget a question to answer (“predict what happens when…”). Guided
  play teaches more than free play.
- The first three questions in the manifest double as the “Guess first” set shown
  before reading, so make them understandable without the lesson.
- Real examples from real companies, with links in a Sources section.

## Writing cards (reviewed for weeks, so write them with care)

- 5 to 10 per lesson. One idea each, one clear answer, answerable in seconds.
- Ask for **recall**, never yes/no. Make it take effort without being a riddle.
- Mix kinds: `fact` (what), `why` (mechanism or trade-off), `number` (estimate,
  checked within `tolerance`, a factor), `apply` (a situation: what would you do?).
- For a concept, ask from several sides: what it is, how it differs from its
  neighbor, what causes it, when it matters.
- Point `widget` or `section` at where to relearn it.

## Writing questions (the quiz)

- Test use, not wording: new situations, diagnoses, "what breaks if…".
- `choice`: three or four options a half-informed person could believe, and a
  `why` that teaches. `written`: a `model` answer to compare against.
- Include what came up in follow-up discussion, with `"tag": "From your follow-up"`.

## Where lessons live

In the person's **private data repository**, never in the public app repository:

```
lessons/
  lessons/        one .html file per lesson (subfolders are fine)   <- you write here
  data/           review history, notes and status, as JSON         <- the app writes here
  meta.json       written by the app
```

The app reads `lessons/lessons/` at each sync and keeps a copy for offline use. It
never changes those files. Do not edit `data/` or `meta.json`.

- **Add**: commit a new file to `lessons/lessons/`.
- **Change**: edit the file. Keep the lesson `id`, `created` and the card ids, so status, notes
  and review history stay with them. A card with a new meaning gets a new id.
- **Remove**: delete the file. The history is kept, and returns if the lesson does.

## Check before you commit

`node scripts/validate-lesson.mjs my.lesson.html`, from the app repository. A file
with errors is not shown; the app lists it under Settings with the reason. Two files
with the same `id` count as an error.

## What to read about the person

`lessons/data/review/*.json` shows which cards are forgotten often (`lapses`) or were
switched off with "Stop asking this card" (`off`). Both are hints that a card needs
rewriting or a topic needs another lesson.
