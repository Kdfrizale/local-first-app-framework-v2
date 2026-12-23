// The order of the shelf.

export const SORTS = { added: 'Newest first', title: 'Title A to Z', author: 'Author A to Z' };

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
const keys = new WeakMap(); // a changed book is a new object

function keyOf(book) {
  let key = keys.get(book);
  if (!key) {
    const author = (book.author ?? '').split(',')[0].trim().split(/\s+/);
    key = {
      title: (book.title ?? '').replace(/^(the|a|an)\s+/i, ''),
      author: author.length && author[0] ? `${author.at(-1)} ${author.slice(0, -1).join(' ')}` : '',
    };
    keys.set(book, key);
  }
  return key;
}

const newest = (a, b) => (b.added ?? 0) - (a.added ?? 0) || (a.id < b.id ? -1 : 1);

// Books with no title or author yet go last, not first.
const byText = (field) => (a, b) => {
  const x = keyOf(a)[field];
  const y = keyOf(b)[field];
  if (!x || !y) return (x ? -1 : y ? 1 : 0) || newest(a, b);
  return collator.compare(x, y) || collator.compare(keyOf(a).title, keyOf(b).title) || newest(a, b);
};

export const COMPARE = { added: newest, title: byText('title'), author: byText('author') };
