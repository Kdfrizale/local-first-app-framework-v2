// Is this the same book, whatever edition or ISBN it came with?

const tidy = (s) =>
  String(s ?? '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '') // accents
    .replace(/\([^)]*\)/g, ' ') // "(Dune, #2)"
    .replace(/[^\p{L}\p{N}:]+/gu, ' ')
    .trim();

function parts(title, author) {
  const full = tidy(title);
  const first = tidy(String(author ?? '').split(',')[0]).split(' ').filter((w) => !/^(jr|sr|ii|iii|iv|phd|md)$/.test(w));
  const surname = first.at(-1) ?? '';
  const main = full.split(':')[0].trim();
  return { key: surname && main ? `${surname}|${main}` : '', full: full.replace(/[: ]+/g, ' '), subtitle: full.includes(':') };
}

/**
 * Look books up by what they are. Titles match exactly, or one has a subtitle the
 * other leaves off. Two different subtitles are two different books.
 */
export function indexWorks(books) {
  const map = new Map();
  for (const book of books) {
    const p = parts(book.title, book.author);
    if (!p.key) continue;
    if (!map.has(p.key)) map.set(p.key, []);
    map.get(p.key).push({ ...p, book });
  }
  return {
    find(title, author, except) {
      const p = parts(title, author);
      return map.get(p.key)?.find((e) => e.book.id !== except && (e.full === p.full || !e.subtitle || !p.subtitle))?.book;
    },
  };
}
