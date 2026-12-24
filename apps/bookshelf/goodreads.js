// Reading a Goodreads library export (My Books → Import and export → Export Library).

import { toIsbn13 } from './isbn.js';
import { cleanTag } from './tags.js';

/** CSV with quoted fields, doubled quotes and line breaks inside quotes. */
export function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  const s = text.replace(/^\ufeff/, '');
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c !== '"') field += c;
      else if (s[i + 1] === '"') field += s[++i];
      else quoted = false;
    } else if (c === '"' && field === '') quoted = true;
    else if (c === '"') field += c; // ="0132350882"
    else if (c === ',') {
      row.push(field);
      field = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else field += c;
  }
  if (field || row.length) rows.push([...row, field]);
  return rows.filter((r) => r.length > 1);
}

const SHELVES = { read: 'read', 'currently-reading': 'reading', 'to-read': 'want' };

const day = (value) => {
  const m = /^(\d{4})[/-](\d{1,2})[/-](\d{1,2})$/.exec(value);
  return m ? `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}` : '';
};

const plainText = (html) =>
  html.replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]*>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').trim();

/** One entry per book in the file. Throws if it is not a Goodreads export. */
export function readGoodreads(text) {
  const [head, ...rows] = parseCsv(text);
  if (!head?.includes('Title') || !head.includes('Exclusive Shelf')) {
    throw new Error('That does not look like a Goodreads export file.');
  }
  const col = Object.fromEntries(head.map((name, i) => [name.trim(), i]));
  return rows.flatMap((row) => {
    const at = (name) => (row[col[name]] ?? '').trim();
    const title = at('Title');
    if (!title) return [];
    const isbn = toIsbn13(at('ISBN13').replace(/[="]/g, '')) ?? toIsbn13(at('ISBN').replace(/[="]/g, ''));
    const shelf = at('Exclusive Shelf');
    const custom = [...at('Bookshelves').split(','), SHELVES[shelf] ? '' : shelf]
      .map((t) => cleanTag(t))
      .filter((t) => t && !SHELVES[t]);
    const added = day(at('Date Added'));
    return [{
      bookId: at('Book Id'),
      isbn,
      title,
      author: [at('Author'), at('Additional Authors')].filter(Boolean).join(', ').replace(/\s+/g, ' '),
      year: at('Original Publication Year') || at('Year Published'),
      pages: Number(at('Number of Pages')) || 0,
      rating: Math.min(5, Math.max(0, Number(at('My Rating')) || 0)),
      status: SHELVES[shelf] ?? 'want',
      toRead: shelf === 'to-read', // not "did-not-finish" and the like
      tags: [...new Set(custom)],
      added: added ? Date.parse(`${added}T12:00:00Z`) : 0,
      finished: day(at('Date Read')),
      notes: [at('My Review'), at('Private Notes')].map(plainText).filter(Boolean).join('\n\n'),
      copies: Number(at('Owned Copies')) || 0,
    }];
  });
}

/**
 * What to write to bring `entries` into the shelf. Books already there keep what
 * they say: only blanks are filled and tags added. Books you removed stay removed.
 * `find(id)` gives a book, `removed(id)` says whether one was deleted.
 */
export function planImport(entries, { books, works, find, removed, ownAll, wishUnowned, knownTags = [], now = Date.now() }) {
  const changes = new Map();
  const tags = [...knownTags];
  const result = { added: 0, updated: 0, skipped: 0 };
  const byId = new Map(books.map((b) => [b.id, b]));
  for (const entry of entries) {
    let id = entry.isbn ? `isbn-${entry.isbn}` : `goodreads-${entry.bookId}`;
    let book = find(id);
    if (!book) {
      // The same book under another edition or ISBN may already be on the shelf.
      const other = works.find(entry.title, entry.author);
      if (other) (book = byId.get(other.id)), (id = other.id);
      else if (removed(id)) {
        result.skipped++;
        continue;
      }
    }
    if (changes.has(id)) continue; // listed twice in the file
    const spelled = entry.tags.map((t) => {
      const tag = cleanTag(t, tags);
      if (!tags.includes(tag)) tags.push(tag);
      return tag;
    });
    const owned = ownAll || entry.copies > 0;
    // Want to read, and not yours yet: that is a wish.
    const wish = !owned && wishUnowned && entry.toRead;
    const values = {};
    const blank = (field, value) => value && !book?.[field] && (values[field] = value);
    for (const field of ['title', 'author', 'year', 'pages', 'rating', 'finished', 'notes']) blank(field, entry[field]);
    if (!book) {
      Object.assign(values, {
        isbn: entry.isbn ?? '', status: entry.status, added: entry.added || now, owned, source: 'goodreads',
        pending: !!entry.isbn, // covers and genres are looked up afterwards
        ...(wish ? { wished: true } : {}),
      });
    } else {
      // "Want to read" is what a book says before you have said anything.
      if (book.status === 'want' && entry.status !== 'want') values.status = entry.status;
      if (owned && book.owned === false) values.owned = true;
      // Only where nothing was ever said about wanting it.
      if (wish && book.owned === false && book.wished === undefined && book.status === 'want') values.wished = true;
    }
    const fresh = spelled.filter((t) => !book?.tags?.includes(t));
    if (book && !Object.keys(values).length && !fresh.length) continue;
    changes.set(id, { id, values, add: { tags: fresh } });
    result[book ? 'updated' : 'added']++;
  }
  return { changes: [...changes.values()], ...result };
}
