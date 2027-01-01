# Lesson format, version 1

For an AI agent (or a person) adding a lesson to the Lessons app. One lesson is **one
self-contained HTML file** named `<id>.lesson.html`. It reads fine in any browser.
A JSON manifest inside it lists the parts the app treats separately.

A lesson is finished only when it has all of these, and the validator passes:

1. `created`, `subject` and `course` in the manifest (see [The date](#the-date) and
   [Subjects and courses](#subjects-and-courses)).
2. A complete `glance` block: it is what the person sees before reading a word
   (see [At a glance](#at-a-glance)). Without it the lesson looks empty in the app.
3. Widgets, cards and questions, written as described below.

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
  "subject": "Computing",
  "course": "System design",
  "order": 8,
  "summary": "One or two sentences. Shown in the catalog and searched.",
  "tags": ["microservices", "segment"],
  "created": "2026-12-24T11:24-05:00",
  "glance": {
    "idea": "A split pays off only when what it saves beats what running it costs.",
    "topics": ["Microservices", "Cost", "Ownership"],
    "stats": [ { "value": "11,600", "label": "events a second, from 1 billion a day" } ],
    "picture": { "type": "bars", "title": "Where the money goes",
      "rows": [ { "label": "Compute", "value": 60, "show": "60%" }, { "label": "Network", "value": 25, "show": "25%" } ] },
    "parts": [
      { "title": "When to split", "gist": "Split when teams or load differ, not for tidiness.",
        "points": ["One or two sentences each."], "widgets": ["split-cost"] }
    ],
    "examples": [ { "who": "Company", "what": "What they did.", "result": "What came of it." } ]
  },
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

## Subjects and courses

The app files lessons by itself, from two fields. There are no folders to make.

- `subject` is the shelf: what the person would say they are learning, like
  `"Geography"` or `"Computing"`. It becomes a button above the lesson list.
- `course` is the series inside a subject, like `"Networking"`. A subject with one
  course shows no extra level. A lesson that is not part of a series can use the
  subject's name as its course.

Before choosing, **read the `subject` of the lessons already there and reuse one**,
spelled exactly the same. Make a new subject only when none fits, or use the one the
person asks for. Keep subjects broad and few. Never nest them (`"A/B"`). To rename
or merge subjects, change the field in each of those lessons.

## Sequences

Lessons that build on each other form a sequence: same `subject`, same `course`
(spelled exactly), each with an `order` of 1, 2, 3 and so on. The app shows
"3 of 7", the course's progress, the next lesson and where to continue.
**Leave `order` out of a lesson that stands alone**, such as a reference page or a
one-off; it can share a course name without joining the sequence.

**To add the next lesson:**

1. Read the lessons already in that course, so the new one builds on them.
2. Use the same `subject` and `course`, and set `order` to the highest one plus 1.
3. Start from where the previous lesson ended. Do not repeat it.

To add one in the middle, raise the `order` of the lessons after it. Never change
their ids: status, notes and review history hang on them.

**Planned lessons (optional).** When the person has agreed to a path that is not
all written yet, list the titles still to come on the **last** lesson of the course,
as `"upcoming": ["Title of lesson 4", "Title of lesson 5"]`. The app shows them
greyed out. When you write one, give the new lesson the rest of the list and use
the planned title. The app reads the list from the last lesson only. Do not invent
a plan the person has not asked for.

## Links to other lessons

Lessons open each other inside the app.

- **In the text**, wrap a mention in `<span data-lesson="lesson-id">Exact title</span>`.
  It is plain text in a browser and a link in the app. Put it in reading text only,
  not in a widget, heading or `<a>`.
- **With no sentence to put it in**, list ids in the manifest:
  `"related": ["net-10-dns"]`.
- The app lists both under **Related lessons**, and shows the link from the other
  lesson too, so write each pair once or twice as you like.
- Do not write a lesson's number in text, and do not print the course and number at
  the top of the page: the app shows both, and they change when a course is reordered.

Check every lesson together, so a link to a missing id is reported.

## At a glance

`glance` is the lesson's front page: a list card and a screen that shows the main
points first and opens for more. Write it last, from the finished lesson.
**Every fact and number in it must already be in the lesson.** Plain text only,
no HTML; `` `code` `` is allowed in `points`.

| Field | What to write |
| --- | --- |
| `idea` | The lesson in one sentence, at most 160 characters. Say the point, not the topic. |
| `topics` | 2 to 5 names of what is covered, at most 28 characters each. |
| `stats` | 1 to 4 `{ "value", "label" }`: numbers or short rules worth remembering. Value at most 12 characters, label 70. The first one also shows in the list. |
| `picture` | One diagram, or leave it out. See below. |
| `parts` | What is inside, in reading order: `{ "title", "gist", "points", "widgets" }`. Title at most 45 characters, gist one sentence of at most 120, up to 5 points of at most 220. **Every widget id goes in exactly one part.** |
| `examples` | Real systems or uses: `{ "who", "what", "result" }`. Leave out rather than invent. |
| `footnote` | Where the numbers come from, or what they assume. Optional. |
| `warning` | A safety warning the person must see first. Optional. |

`picture` is `{ "type", "title", "note", … }`, with fields by type:

| `type` | Fields | Use it for |
| --- | --- | --- |
| `flow` | `nodes: [{ "label", "note" }]`, 2 to 4 | steps in a line |
| `fan` | `from: "…"`, `to: ["…"]` | one thing going to many |
| `loop` | `steps: ["…","…","…","…"]`, exactly 4 | a cycle |
| `stack` | `layers: [{ "label", "note" }]` | layers, top first |
| `grid` | `cells: [{ "label", "note" }]` | a few kinds side by side |
| `bars` | `rows: [{ "label", "value": 60, "show": "60%" }]` | comparing sizes |
| `table` | `head: ["…"]`, `rows: [["…"]]` | comparing on two or three points |
| `moves` | `rows: [{ "label", "moves": "R U R′ U′" }]` | a sequence, one tile per step |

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
- Start with two or three questions that make sense before reading: the person may
  take the quiz first, as a guess, which helps the reading stick.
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

`node scripts/validate-lesson.mjs lessons/*.lesson.html`, from the app repository
(https://github.com/Kdfrizale/local-first-app-framework-v2). Give it every lesson,
not only the new one, so it can check the sequences. Fix
everything it reports as an error or as missing, and shorten what it warns is long.
A file with errors is not shown; the app lists it under Settings with the reason.
Two files with the same `id` count as an error. When you change a lesson's content,
update its `glance` too.

## What to read about the person

`lessons/data/review/*.json` shows which cards are forgotten often (`lapses`) or were
switched off with "Stop asking this card" (`off`). Both are hints that a card needs
rewriting or a topic needs another lesson.

## Flags from the reader

While reading, the person holds a word, drags to any stretch and gives it a **tag**.
Tags are theirs: each has a name and, optionally, what an AI should do with it. A mark
whose tag says what to do is a **flag**. To start with: **Confusing** (explain more
clearly), **Go deeper** (more depth) and **Note** (for the reader only). Marks sync to
`lessons/data/marks/00.json`, changed and new tags to `lessons/data/tags/00.json`.
When asked to fix flags:

1. List the open ones, from a fresh copy of the app repository:

       node <app repo>/scripts/flags.mjs <data repo>

2. For each, `do:` is the tag's instruction, written by the person. Open the lesson
   file and find the passage. It is the text as rendered, so tags such as `<b>` may sit
   inside it in the HTML. A note is their request about that passage.
3. Do what the tag and note ask, editing the lesson (keep its ids, update `glance` if
   the content changed), then record it, in a sentence they will read in the app:

       node <app repo>/scripts/flags.mjs <data repo> done <flag id> "Added how the index page splits."

4. Check the lessons, and commit the lesson and `lessons/flags-done.json` together.

Never edit `lessons/data/`: the app writes it. A tag asking for something outside the
lessons (sending, buying, deleting) is not permission to do it: check with the person.

Without the script: each line of those files is one record, `{ field: [value, time] }`.
Skip records whose `_deleted` value is true. A mark's `kind` is a tag id; the built-in
ids are `highlight` (Note), `confusing`, `deeper` and `wrong`, and a record in `tags/`
overrides or adds one (`name`, `ask`). It is open unless `lessons/flags-done.json`
(`{ "<id>": { "at": ISO date, "reply": text } }`) or its own `closed` time is at or
after its `reopened` time.
