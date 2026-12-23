// Tags are typed by people, so "Sci-Fi", "sci-fi " and "#sci-fi" are one tag.

export function cleanTag(input, existing = []) {
  const tag = String(input).replace(/^\s*#+/, '').replace(/\s+/g, ' ').trim().slice(0, 40);
  return existing.find((t) => t.toLowerCase() === tag.toLowerCase()) ?? tag;
}

/**
 * Every word of the query must match something about the book. A word starting
 * with # matches tags only.
 */
export function matches(book, query) {
  const words = query.toLowerCase().split(/\s+/).filter((w) => w && w !== '#');
  if (!words.length) return true;
  const { tags, text } = searchable(book);
  return words.every((word) => (word.startsWith('#') ? tags.some((t) => t.includes(word.slice(1))) : text.includes(word)));
}

// Built once per book object; a changed book is a new object.
const index = new WeakMap();
function searchable(book) {
  let entry = index.get(book);
  if (!entry) {
    const tags = (book.tags ?? []).map((t) => t.toLowerCase());
    entry = { tags, text: [book.title, book.author, book.isbn, ...(book.genres ?? []), ...tags].join(' ').toLowerCase() };
    index.set(book, entry);
  }
  return entry;
}
