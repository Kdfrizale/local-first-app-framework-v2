# Local-first app template

Small personal apps that work fully offline, install as a PWA from GitHub Pages,
and sync between your devices through your own private GitHub repository. Data is
held in CRDTs, so edits made apart combine instead of overwriting each other.
No server, no database, nothing to `npm install` (the two libraries are vendored).

How sync works: [DESIGN.md](DESIGN.md).

| Example app | What it shows |
| --- | --- |
| `apps/bookshelf` | ISBN barcode scanning, covers and genres, tags and search, bulk edits, CSV import, offline catch-up, text notes, title conflicts |
| `apps/habits` | counters that add up across devices, reordering by position |
| `apps/lists` | the smallest app: a checklist |

Layout: `framework/` is shared; each folder in `apps/` is one installable app;
`site/` is the front page. `npm run build` assembles `dist/<app>/`.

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

1. Open an app on the site and install it (Android Chrome: menu → Install app.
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

Add a link in `site/index.html`.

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
