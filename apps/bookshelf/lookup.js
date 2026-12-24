// Book details from Open Library. Anything that fails is simply tried again later:
// the book is already on the shelf.

import { genresFrom } from './genres.js';
import { indexWorks } from './works.js';

const API = 'https://openlibrary.org/api/books';

function details(book) {
  if (!book?.title) return null;
  const coverId = /\/b\/id\/(\d+)-/.exec(book.cover?.medium ?? '')?.[1];
  return {
    title: book.subtitle ? `${book.title}: ${book.subtitle}` : book.title,
    author: (book.authors ?? []).map((a) => a.name).join(', '),
    year: /\d{4}/.exec(book.publish_date ?? '')?.[0] ?? '',
    pages: book.number_of_pages ?? 0,
    coverId: coverId ? Number(coverId) : 0,
    genres: genresFrom((book.subjects ?? []).map((s) => s.name)),
  };
}

/**
 * Several ISBNs in one request. Returns { isbn: details or null }.
 * Throws if Open Library cannot be reached.
 */
export async function lookupIsbns(isbns, fetcher = fetch) {
  const keys = isbns.map((isbn) => `ISBN:${isbn}`).join(',');
  const res = await fetcher(`${API}?bibkeys=${keys}&format=json&jscmd=data`, { signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`Open Library answered ${res.status}`);
  const found = await res.json();
  return Object.fromEntries(isbns.map((isbn) => [isbn, details(found[`ISBN:${isbn}`])]));
}

/**
 * A book's thumbnail. Without a cover id, try by ISBN: Open Library sometimes has
 * a picture the record does not mention (`default=false` gives a 404 if not).
 */
export function coverUrl({ coverId, isbn, pending }) {
  if (coverId) return `https://covers.openlibrary.org/b/id/${coverId}-M.jpg`;
  return isbn && !pending ? `https://covers.openlibrary.org/b/isbn/${isbn}-M.jpg?default=false` : '';
}

/**
 * A book you have just scanned may already be on your list, from an import or your
 * wish list, under another edition. If so, what you knew moves onto your copy.
 */
async function adopt(store, ids) {
  const listed = store.all('books').filter((b) => b.owned === false && (b.source === 'goodreads' || b.wished));
  if (!listed.length) return;
  const works = indexWorks(listed);
  const changes = [];
  const used = new Set();
  for (const id of ids) {
    const book = store.get('books', id);
    // Only a copy you have not said anything about yet.
    if (!book || book.owned === false || book.source || book.status !== 'want' || book.rating || book.tags?.length || book.notes) continue;
    const old = works.find(book.title, book.author, id);
    if (!old || used.has(old.id)) continue;
    used.add(old.id);
    const values = { status: old.status };
    for (const field of ['rating', 'finished', 'notes']) if (old[field]) values[field] = old[field];
    changes.push({ id, values, add: { tags: old.tags ?? [] } }, { id: old.id, values: { _deleted: true } });
  }
  await store.writeMany('books', changes);
}

/**
 * Fill in books added without details (offline, just scanned, or imported). It
 * runs beside scanning and never holds it up. Waiting books share a request, and
 * requests are spaced out, as Open Library asks of unidentified apps.
 *
 * `onStatus({ state, slow })` says what is happening: 'asking', 'waiting' (no
 * answer, will try again) or 'idle'.
 */
export function createEnricher(store, { gap = 1100, batch = 20, lookup = lookupIsbns, onStatus = () => {}, delays = [3000, 10_000, 30_000, 60_000] } = {}) {
  let running = false;
  let retry;
  let failures = 0;
  const tell = (state, slow = false) => onStatus({ state, slow });

  async function run() {
    if (running || !navigator.onLine) return;
    running = true;
    clearTimeout(retry);
    let slow;
    try {
      let waiting;
      while ((waiting = store.all('books').filter((b) => b.pending && b.isbn).slice(0, batch)).length) {
        tell('asking');
        slow = setTimeout(tell, 4000, 'asking', true);
        const found = await lookup(waiting.map((b) => b.isbn));
        clearTimeout(slow);
        failures = 0;
        const changes = waiting.flatMap((book) => {
          const now = store.get('books', book.id);
          if (!now) return [];
          // Only fill blanks: anything you typed yourself stays.
          const { genres = [], ...details } = found[book.isbn] ?? {};
          const values = { pending: false };
          for (const [key, value] of Object.entries(details)) if (value && !now[key]) values[key] = value;
          return [{ id: book.id, values, add: { genres: now.genres?.length ? [] : genres } }];
        });
        await store.writeMany('books', changes);
        await adopt(store, waiting.map((b) => b.id));
        await new Promise((r) => setTimeout(r, gap));
      }
      tell('idle');
    } catch {
      clearTimeout(slow);
      retry = setTimeout(run, delays[Math.min(failures++, delays.length - 1)]);
      tell('waiting');
    } finally {
      running = false;
    }
  }

  window.addEventListener('online', run);
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && run());
  return run;
}
