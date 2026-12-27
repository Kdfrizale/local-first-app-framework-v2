# Local-first app template

Small personal apps that work fully offline, install as a PWA from GitHub Pages,
and sync between your devices through your own private GitHub repository. Data is
held in CRDTs, so edits made apart combine instead of overwriting each other.
No server, no database, nothing to `npm install` (the two libraries are vendored).

How sync works: [DESIGN.md](DESIGN.md).

| Example app | What it shows |
| --- | --- |
| `apps/bookshelf` | ISBN barcode scanning, covers and genres, tags and search, bulk edits, CSV import, offline catch-up, text notes, title conflicts |
| `apps/flip7` | score keeper for the card game Flip 7: tap the cards or type a total, round history, saved players |
| `apps/garden` | weather and frost dates from Open-Meteo, planting calendar, soil water estimate, bed layout, photos, a daily phone reminder through GitHub Actions |
| `apps/goals` | lead and lag measures, hand-drawn SVG charts with pace lines and a shared cursor, tallies that add up across devices |
| `apps/habits` | counters that add up across devices, reordering by position |
| `apps/lists` | the smallest app: a checklist |
| `apps/serverways` | a system design simulator game: first steps, incidents and challenges, stars and the current design synced, a top-to-bottom diagram on phones (its [model and limits](apps/serverways/MODEL.md)) |

The other folders in `apps/` are games and learning benches that run on their
own and save on the device. Each can also sync that save to your private
repository, set up from its sync button (`sync.config.js`). `apps.json` lists everything.

Layout: `framework/` is shared; each folder in `apps/` is one installable app;
`home/` is **Cabinet**, the installable library that lists them all from
`apps.json`; `site/` holds what is published as is (the root page forwards to the
library). `npm run build` assembles `dist/<app>/` and `dist/home/`.

## Run it locally

    npm run dev        # builds into dist/ and serves http://localhost:8080
    npm test           # merge, clock and batching tests (needs Node 22+ and git)

End-to-end tests (devices in a real browser against a stand-in GitHub and Open
Library; scanning uses a fake camera):

    npm install --no-save playwright && npx playwright install chromium
    npm run test:e2e

## Publish

1. Put this folder in a **public** GitHub repository (code only, never data).
2. In that repository: Settings → Pages → Source: **GitHub Actions**.
3. Push to `main`. The workflow runs the tests, builds and publishes over HTTPS.

## Connect a device

1. Open the library on the site, pick an app, tap **Install** (Android Chrome: menu → Install app.
   iPhone/iPad: Share → Add to Home Screen, and do this *before* connecting,
   because the installed app has its own storage).
2. Tap the status pill, then follow the two links to create a **private** data
   repository and a fine-grained token limited to it (Contents: read and write).
3. Paste both. Repeat on your other devices, and once in each app: the same
   repository and token work for all of them.

### One data repository for all your apps

Each app writes only inside a folder named after its `id`, so as many apps as you
like can share the repository:

    your-data-repo/
      README.md
      lists/      meta.json, data/items/00.json …
      bookshelf/  meta.json, data/books/00.json …
      habits/     meta.json, data/habits/00.json …

Apps committing at the same moment retry, so none overwrites another. Give every
app its own `id` (the build stops on a repeat), including apps you publish from
other repositories under the same `github.io` address, because they share the
device's storage too. Do not rename an `id` once you have data: the app would
start an empty folder.

## Scanning books

**Hardware scanner (Bluetooth or USB).** Pair it in keyboard (HID) mode. Then just
scan, from any screen in the app: the scan sheet opens by itself and lists each
book. Enter, Tab or no suffix all work, and an appended price code is dropped.
While it is paired your phone may hide the on-screen keyboard; most scanners have
a button or setup barcode to bring it back.

**Camera.** It stays open, so hold one book after another in front of it. Chrome
on Android uses the phone's built-in `BarcodeDetector`; where there is none
(iPhone), a 14 KB EAN-13 reader is used. A number must be read twice.

Two rising notes mean added, a repeated note means you already have it, a low buzz
means it was not an ISBN (Android also vibrates). "Sound off" silences it. The
screen stays awake while the sheet is open. You can also type an ISBN or use a
photo.

Titles, authors, thumbnails and genres come from
[Open Library](https://openlibrary.org), which receives the ISBN. Genres are its
subjects boiled down to a few, and you can remove any. Scanning never waits for it: books are saved at once and filled
in behind, several per request, without overwriting anything you typed.

Add tags to any book, search them with `#tag`, and combine tag and genre filters.
The tiles at the top count total, read and unread books.

**If the camera looks blurry:** hold the phone a hand's length away and tap the
picture to refocus. **Switch camera** tries the next lens (remembered on that
phone), and **Use a photo** goes through your normal camera app. If Open Library
is slow or does not answer, the book stays on the shelf, the app says so and
tries again.

## Wish list

The bookshelf keeps books you want apart from the ones you have: **Shelf** and
**Wish list**. Add to it by scanning from the wish list view, by hand, or from
**Do I own it?** in a shop. When you get one, tap **I got it** or just scan it from
the shelf view; its tags and notes come along.

It is one small framework piece, `lib/holding.js`, so any app can have it. It
stores two plain fields (`owned`, `wished`) and each app names the three states:

    const holding = createHolding(store, 'gear', { own: 'Have', want: 'Shopping list', none: 'Gave away' });
    holding.of(item)                  // 'own' | 'want' | 'none'
    holding.values('want')            // fields for insert or update
    await holding.move(items, 'own')  // one write; returns { count, undo }
    holding.picker(box, item)         // three chips for an editor

## Sorting, many at once, Goodreads, and "do I own it?"

* **Sort** by newest, title or author.
* **Select** (or long-press a book) to mark read, tag, mark owned or remove many
  books at once, each with undo.
* **Import** a Goodreads export (on goodreads.com: My Books, Import and export,
  Export library). Books come in as not owned unless you tick the box, because
  Goodreads does not say what you own. Importing again only fills blanks. Import
  on one device and let it sync.
* **Do I own it?** scans without adding. It answers from the device, and online
  also looks for another edition by title and author.

## Goals: lead and lag measures

A goal has **lag measures** (the result: from X to Y by the deadline, up or down)
and **lead measures** (what you do to get there: at least or at most N a day,
week or month, tapped or typed). Every measure is logged by day and charted.

* The dotted line is the straight path to the deadline; the chip says how far
  ahead or behind it you are.
* Lead charts draw one bar a period. When there are more days than the screen has
  room for, a daily measure shows each week's average against the same target.
* Touch or hover any chart and all of them read out that date. Ranges: 1 month,
  3 months, 1 year, all (to the deadline) or your own.
* Two devices: tallies add up; if both typed a different number for one day, both
  are kept until you pick.

## Garden

Set the place once (device location or a town), add beds and pots, then plan
plants. **Today** lists what to do: sow, harden off, transplant, water, cover
from frost, pick, and your own repeating jobs. **Calendar** shows about 60
crops against your own frost dates.

* Frost dates are looked up for you from 20 years of daily lows near the garden.
  Nothing to type; **Change** is there if your yard differs, and can be undone.
* Watering is an estimate (FAO-56 soil water balance) from evaporation, rain, the
  soil, the plants and what you logged.
* New sowings and transplants get their own reading for the top of the soil,
  beside the root zone, so the advice matches what you see.
* Crops sown in rounds (lettuce, beans, radishes) get a nudge for the next one.
* **Seeds** is your seed box: which packets to sow now and which are getting old.
* Every plant has its own drawing (`art.js`).
* Without a connection everything works, using the last weather seen.
* Planting windows are from Virginia Cooperative Extension, moved to your frost
  dates. Herbs and a few crops are rules of thumb and the app says so.

### Reminders on a closed phone

A web app cannot reliably wake itself, so the app offers two things in
**⚙️ → Reminders**:

1. **A daily list through GitHub.** It fills in a workflow file for your private
   data repository; you press "Commit changes". Each morning it reads the synced
   garden and the forecast and, if something needs doing, opens an issue assigned
   to you. Install the GitHub app and allow notifications. It uses your free
   Actions minutes (about one a day).
2. **Google Calendar** buttons on each planting, or a calendar file of every date.

## Speed with a big library

`node tests/perf.mjs 1000 5000` fills the bookshelf and times it with the
processor slowed four times, as a stand-in for a phone. Measured on 2026-12-22:

| books | app opens | search, per key | new device, first sync (fast network) |
|------:|----------:|----------------:|--------------------------------------:|
| 1,000 | 0.6 s | 0.1 s | 3 s |
| 5,000 | 1.1 s | 0.2 s | 5 s |
| 10,000 | 1.5 s | 0.1 s | 8 s |

Long lists draw only what is near the screen (`pagedList` in `lib/ui.js`).
Covers are kept for offline use once they have been on screen.

## Make a new app from it

Copy `apps/lists` to `apps/<name>`, then edit:

| File | What |
| --- | --- |
| `app.config.js` | a new `id`, name, collections, schema version |
| `app.js`, `index.html`, optional `styles.css` | your UI |
| `manifest.webmanifest`, `icons/` | install name and icons |

Add it to `apps.json` so the library shows it ([how](CLAUDE.md)). The build stops
if you forget.

Leave `framework/` alone. The API your UI uses:

    store.all('items')                        // [{ id, ...fields }]
    store.insert('items', { title })          // resolves once saved on the device
    store.update('items', id, patch)          // only changed fields are written
    store.remove('items', id)                 // and store.restore(...)
    store.increment('items', id, 'times', 1)  // counter
    store.addTo('items', id, 'tags', 'home')  // set; store.removeFrom(...)
    store.openText('items', id, 'note')       // live text editing session
    store.conflicts('items', id)              // { title: ['other value'] }
    store.between(before, after)              // position for user-ordered lists
    store.subscribe(({ source }) => render())

Declare text, counter and set fields in `app.config.js` (`types`). Everything else
is a register. Field values must be JSON.

For any box people type in, use `openText` (see `apps/bookshelf/app.js`), not `update`: the
session merges other devices' typing into what is on screen. `lib/ui.js` has
`bindText` for this, plus `conflictPicker` and `toast`. `lib/wedge.js` picks up
hardware scanners. `update` on a text
field means "make it say exactly this", so a stale value would remove newer words.

Adding a field needs nothing else. For a breaking change, raise `schemaVersion`
and add a migration in `app.config.js`; it must be deterministic, because every
device runs it on its own copy.

## Before you rely on it

- All project sites under one `<account>.github.io` share browser storage, so any
  of them could read the token. Publish only your own code under that account,
  or use a separate free organization or a custom domain for your apps.
- Data in the private repository is not end-to-end encrypted.
- Text merging keeps both edits, so two rewrites of one sentence can read oddly.
- Sync runs while the app is open.
- Tested with Chromium and a stand-in for GitHub's API. Not yet run against real
  GitHub, a real camera, a real barcode scanner or iOS Safari.
