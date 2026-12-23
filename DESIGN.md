# How sync works

## Shape

```mermaid
flowchart TD
  code["Public repo: app code"] -->|GitHub Pages, HTTPS| phone & laptop
  subgraph phone["Phone"]
    p["IndexedDB + outbox"]
  end
  subgraph laptop["Laptop"]
    l["IndexedDB + outbox"]
  end
  p <-->|token| data[("Private data repo")]
  l <-->|token| data
```

## Storage

- The device copy is the real one. The UI reads from memory and writes to IndexedDB.
- A write and its "needs syncing" mark go in one transaction (transactional outbox).
- Remote layout: `<appId>/data/<collection>/<00-0f>.json`, records split by id hash,
  one record per line. Only changed files are downloaded or uploaded.

## One sync cycle

```mermaid
sequenceDiagram
  participant A as App
  participant G as GitHub
  A->>G: GET branch head (If-None-Match)
  G-->>A: 304 nothing new, or new commit
  A->>G: GET only the files whose SHA changed
  A->>A: merge field by field
  A->>G: POST tree, POST commit (only differing files)
  A->>G: PATCH branch, force=false
  G-->>A: ok, or 422 another device won: pull again and retry
```

## CRDT types (`framework/lib/crdt.js`)

A record is `{ field: cell }`, a cell is `[value, timestamp, extra?]`, and records
merge cell by cell. This is state-based CRDT replication: every merge is
commutative, associative and idempotent, so order and retries do not matter, and
the git repository is just one more replica.

| Type | Stored | Concurrent edits |
| --- | --- | --- |
| Register (default) | value, plus `seen`/`alt` once replaced | newer shows, the other is kept until someone picks |
| Text | Yjs update (base64), then the plain words | both kept, merged by character |
| Counter | `{ device: [added, removed] }` | all counted |
| Set | `{ tag: item or null }` | add beats a removal that had not seen it |
| Position | a register holding a fractional index | items move independently |
| Delete | `_deleted` register, never purged | an old copy cannot undo it |

Timestamps are hybrid logical clocks (wall time, counter, device id).

**Why Yjs only for text.** In a test with Yjs maps, a concurrent set of one key was
settled by client id rather than time, and deleting a nested map discarded a
concurrent edit to it. Automerge keeps conflicting values but its WebAssembly is
about 1.45 MB gzipped, against 24 KB for the bundled Yjs.

**One trap handled.** Equal Yjs documents can encode to different bytes (about 70%
of randomized merges here). Comparing bytes would make two devices commit back and
forth forever, so when a device adds nothing to the remote's text it adopts the
remote's bytes.

**Cost.** A 200-character note typed once is stored as 288 characters; a
1,257-character note after 200 editing sessions took 9,772.

## When it commits (`framework/lib/scheduler.js`)

| Rule | Default |
| --- | --- |
| Push after a quiet period | 15 s |
| Never hold an edit longer than | 2 min |
| Minimum gap between commits | 30 s |
| Leaving the app | push at once (best effort) |
| Check for other devices' changes | on open and focus, and every 5 min |

## Failures

| What | Behaviour |
| --- | --- |
| Offline, 5xx | keep the outbox, back off 5 s to 5 min, retry on reconnect |
| Rate limit | wait until GitHub's reset time |
| 401, 403, 404 | pause and ask the user; local saves continue |
| Unreadable data file | pause sync, never overwrite it |
| Data file deleted by hand | restore it from the device |
| Data from a newer app version | stop syncing until the app is updated |
| Empty data repository | create the first commit |

## GitHub limits (docs checked December 2026)

5,000 requests an hour; secondary limits of 900 points a minute and generally 80
content-creating requests a minute and 500 an hour. A push is three writes, so one
device at the 30 s minimum gap makes at most 360 an hour. A 304 on an authorized
request does not count against the hourly limit.

- https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api
- https://docs.github.com/en/rest/using-the-rest-api/best-practices-for-using-the-rest-api

## Not built (on purpose)

End-to-end encryption, background sync with the app closed, history squashing
(the data repo's history grows with each commit), and live collaboration between
people.

## Example apps

- **Bookshelf.** A book's record id comes from its ISBN, so the same book scanned on
  two offline devices merges into one. Lookup is a queue: a book is saved first and
  filled in when Open Library answers, one request a second.
- **Habits.** Each day is a counter field (`d-YYYY-MM-DD`), so taps on two devices
  add up. Order is a fractional position, compared by character code.
- **Lists.** The smallest useful app.
