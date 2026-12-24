// Bookshelf: scan or type an ISBN, track what you have read. Shows the framework's
// text CRDT (notes), set CRDTs (tags, genres), conflicts (title), batch writes
// (bulk edits, imports), a wish list (lib/holding.js) and offline catch-up.

import config from './app.config.js';
import { openStore } from './lib/store.js';
import { createSyncEngine } from './lib/sync.js';
import { createScheduler } from './lib/scheduler.js';
import { mountSyncUI } from './lib/sync-ui.js';
import { h, toast, onChange, bindText, conflictPicker, pagedList } from './lib/ui.js';
import { registerServiceWorker, keepStorage } from './lib/pwa.js';
import { listenForScanner } from './lib/wedge.js';
import { createHolding } from './lib/holding.js';
import { createEnricher, coverUrl, lookupIsbns } from './lookup.js';
import { createScanner } from './scanner.js';
import { cleanTag, matches } from './tags.js';
import { indexWorks } from './works.js';
import { readGoodreads, planImport } from './goodreads.js';
import { SORTS, COMPARE } from './sort.js';

const $ = (sel) => document.querySelector(sel);
const STATUS = { want: 'Want to read', reading: 'Reading', read: 'Read' };

const store = await openStore(config);
const holding = createHolding(store, 'books', { own: 'Owned', want: 'Wish list', none: 'Not owned' });
const engine = createSyncEngine(store);
const scheduler = createScheduler(store, engine);
mountSyncUI({ store, engine, scheduler, pill: $('#sync') });
let lookup = { state: 'idle' }; // what the book lookup is doing
const enrich = createEnricher(store, {
  onStatus: (now) => {
    lookup = now;
    render();
    syncEditor();
    scanner.refresh();
  },
});

let filter = 'all'; // all | read | unread | want | reading | notowned
let view = 'shelf'; // shelf | wish: books you want are kept out of the shelf and its counts
const picked = { tags: new Set(), genres: new Set() }; // every one must match
let query = '';
let editing = null;
let shown = []; // the books matching the search and filters, in order
let selecting = false;
const selected = new Set();
let sortBy = 'added';
try {
  if (COMPARE[localStorage.getItem('lf-bookshelf-sort')]) sortBy = localStorage.getItem('lf-bookshelf-sort');
} catch { /* storage blocked: the choice lasts until reload */ }

function lookupNote() {
  if (!navigator.onLine) return 'Details when you are online';
  if (lookup.state === 'waiting') return 'Open Library did not answer. Trying again shortly.';
  return lookup.slow ? 'Still looking. Open Library is slow right now.' : 'Looking up details…';
}

const nameOf = (book) => book.title || (book.isbn ? `ISBN ${book.isbn}` : 'Untitled');

// The id comes from the ISBN, so the same book scanned on two offline devices
// becomes one record when they sync. `wish` puts it on the wish list instead.
async function addByIsbn(isbn, { wish = false } = {}) {
  const id = `isbn-${isbn}`;
  const state = wish ? 'want' : 'own';
  const have = store.get('books', id);
  if (have) {
    const was = holding.of(have);
    if (wish) {
      if (was === 'own') return { id, added: false, note: 'You already own this' };
      if (was === 'want') return { id, added: false, note: 'Already on your wish list' };
      await holding.set(id, 'want');
      return { id, added: false, moved: 'Moved to your wish list' };
    }
    if (was === 'own') return { id, added: false, note: 'Already on your shelf' };
    // Scanning a book you did not have says you have it now.
    await holding.set(id, 'own');
    return { id, added: false, claimed: true, moved: was === 'want' ? 'Moved from your wish list' : 'Marked as yours' };
  }
  if (store.has('books', id)) await store.writeMany('books', [{ id, values: { _deleted: false, ...holding.values(state) } }]);
  else await store.insert('books', { id, isbn, status: 'want', added: Date.now(), pending: true, ...(wish ? holding.values('want') : {}) });
  keepStorage();
  enrich(); // not awaited: the next scan never waits for the network
  return { id, added: true };
}

/** The answer to "do I own this?" for a book that is in the records. */
function verdict(book, isbn) {
  const state = holding.of(book);
  const other = book.id !== `isbn-${isbn}`;
  const heading = {
    own: other ? 'You own another edition' : 'You own this',
    want: other ? 'Another edition is on your wish list' : 'On your wish list',
    none: other ? 'Another edition is on your list' : 'On your list, not marked as owned',
  }[state];
  // Holding a different edition: add that one, and the list entry moves onto it.
  const bought = { label: state === 'want' ? 'I bought this' : 'I own it', done: 'Done. It is on your shelf',
    run: () => (other ? addByIsbn(isbn) : holding.set(book.id, 'own')) };
  const wish = { label: 'Add to wish list', done: 'Done. It is on your wish list', run: () => holding.set(book.id, 'want') };
  return {
    kind: state === 'own' ? 'yes' : 'listed',
    heading,
    title: nameOf(book),
    detail: [book.author, STATUS[book.status], book.rating ? '★'.repeat(book.rating) : ''].filter(Boolean).join(' · '),
    thumb: cover(book),
    actions: state === 'own' ? [] : state === 'want' ? [bought] : [bought, wish],
  };
}

/** "Do I own this?" Answers from the device at once, then looks for other editions. */
function checkIsbn(isbn) {
  const exact = store.get('books', `isbn-${isbn}`);
  if (exact) return verdict(exact, isbn);
  const no = {
    kind: 'no',
    heading: 'Not on your shelf',
    title: `ISBN ${isbn}`,
    detail: navigator.onLine ? 'Checking for other editions…' : 'You are offline, so only this exact edition was checked.',
    actions: [
      { label: 'Add to my shelf', done: 'Done. It is on your shelf', run: () => addByIsbn(isbn) },
      { label: 'Add to wish list', done: 'Done. It is on your wish list', run: () => addByIsbn(isbn, { wish: true }) },
    ],
  };
  if (navigator.onLine) {
    no.later = lookupIsbns([isbn]).then((found) => {
      const info = found[isbn];
      if (!info) return { ...no, detail: 'Open Library does not know this edition.' };
      // An edition you own answers the question better than one you only want.
      const books = [...store.all('books')].sort((a, b) => (holding.of(a) === 'own' ? 0 : 1) - (holding.of(b) === 'own' ? 0 : 1));
      const other = indexWorks(books).find(info.title, info.author);
      if (other) return verdict(store.get('books', other.id), isbn);
      return { ...no, title: info.title, detail: info.author, thumb: cover({ id: `isbn-${isbn}`, isbn, ...info }) };
    }).catch(() => ({ ...no, detail: 'Other editions could not be checked just now.' }));
  }
  return no;
}

const scanner = createScanner({
  add: addByIsbn,
  check: checkIsbn,
  describe(id) {
    const book = store.get('books', id);
    if (!book) return { title: 'Removed', detail: '' };
    const detail = book.author || (book.pending ? lookupNote() : '');
    return { title: nameOf(book), detail: [detail, ...(book.genres ?? [])].filter(Boolean).join(' · '), thumb: cover(book) };
  },
});
// A Bluetooth or USB scanner works from any screen, with nothing tapped first.
const scanMode = () => (view === 'wish' ? 'wish' : 'add');
listenForScanner((code) => scanner.hardware(code, scanMode()));

// ---- shelf ----
const noCover = new Set(); // asked once this session, nothing there

function cover(book) {
  const box = h('span', { class: 'cover' }, h('span', { class: 'spine' }, nameOf(book)));
  box.style.setProperty('--hue', String(([...book.id].reduce((t, c) => (t * 31 + c.charCodeAt(0)) % 997, 0) * 137) % 360));
  const url = coverUrl(book);
  if (url && !noCover.has(url)) {
    const img = h('img', { src: url, alt: '', loading: 'lazy' });
    img.addEventListener('error', () => {
      noCover.add(url);
      img.remove();
    });
    box.append(img);
  }
  return box;
}

const cards = new Map(); // id -> { node, key }

function card(book) {
  const clash = !!store.conflicts('books', book.id).title;
  const key = JSON.stringify([book.title, book.author, book.status, book.rating, book.owned, book.wished, book.coverId, book.pending, book.tags, clash]);
  const old = cards.get(book.id);
  if (old?.key === key) return mark(old.node, book.id);
  const meta = clash ? 'Two titles. Tap to choose.' : book.author || (book.pending ? 'Waiting for details' : '');
  const press = () => (selecting ? toggle(book.id) : open(book.id));
  // A long press starts selecting.
  const hold = (event) => {
    event.preventDefault();
    if (!selecting) select(true);
    toggle(book.id);
  };
  const node = h('li', {}, h('button', { type: 'button', class: 'book', onclick: press, oncontextmenu: hold },
    cover(book),
    h('span', { class: 'title' }, nameOf(book)),
    h('span', { class: clash ? 'note clash' : 'note' }, meta),
    h('span', { class: 'badge' }, badge(book)),
    book.tags?.length ? h('span', { class: 'badge tags' }, book.tags.map((t) => `#${t}`).join(' ')) : null));
  if (holding.of(book) === 'want') {
    node.append(h('button', { type: 'button', class: 'got', 'aria-label': `I got ${nameOf(book)}`, onclick: () => moveOne(book.id, 'own') }, 'I got it'));
  }
  old?.node.replaceWith(node);
  cards.set(book.id, { node, key });
  return mark(node, book.id);
}

// On the wish list "Want to read" goes without saying.
function badge(book) {
  const state = holding.of(book);
  return [
    book.rating ? '★'.repeat(book.rating) : '',
    state === 'want' && book.status === 'want' ? '' : STATUS[book.status],
    state === 'none' ? holding.labels.none : '',
  ].filter(Boolean).join(' · ');
}

async function moveOne(id, state) {
  const { undo } = await holding.move([store.get('books', id)], state);
  toast(state === 'own' ? 'Moved to your shelf' : `Now: ${holding.labels[state]}`, 'Undo', undo);
}

/** Show whether a card is picked, without rebuilding it. */
function mark(node, id) {
  const button = node.firstElementChild;
  if (selecting) button.setAttribute('aria-pressed', String(selected.has(id)));
  else button.removeAttribute('aria-pressed');
  return node;
}

const showBooks = pagedList($('#books'), card);

function chip(label, on, onclick) {
  return h('button', { type: 'button', class: 'chip', 'aria-pressed': String(on), onclick }, label);
}

const setFilter = (next) => {
  filter = filter === next ? 'all' : next;
  render();
};

const inFilter = (book) => {
  if (filter === 'all') return true;
  if (filter === 'unread') return book.status !== 'read';
  if (filter === 'notowned') return holding.of(book) === 'none';
  return book.status === filter;
};

/** A row of chips to filter by tags or genres. Picking two narrows to both. */
function filterRow(field, all, label) {
  const values = [...new Set(all.flatMap((b) => b[field] ?? []))].sort((a, b) => a.localeCompare(b));
  for (const value of picked[field]) if (!values.includes(value)) picked[field].delete(value);
  $(`#by-${field}`).replaceChildren(...values.map((value) =>
    chip(label(value), picked[field].has(value), () => {
      if (!picked[field].delete(value)) picked[field].add(value);
      render();
    })));
}

function render() {
  const everything = store.all('books');
  const wanted = everything.filter((b) => holding.of(b) === 'want');
  const shelved = everything.length - wanted.length;
  const wishing = view === 'wish';
  const all = wishing ? wanted : everything.filter((b) => holding.of(b) !== 'want');
  for (const [key, count] of [['shelf', shelved], ['wish', wanted.length]]) {
    const tab = $(`#view-${key}`);
    tab.querySelector('b').textContent = String(count);
    tab.setAttribute('aria-pressed', String(view === key));
  }
  $('.stats').hidden = wishing;
  $('#scan').textContent = wishing ? 'Scan a wish' : 'Scan a book';
  const read = all.filter((b) => b.status === 'read').length;
  for (const [key, value] of Object.entries({ all: all.length, read, unread: all.length - read })) {
    const tile = $(`#stat-${key}`);
    tile.querySelector('b').textContent = String(value);
    tile.setAttribute('aria-pressed', String(filter === key));
  }
  const unowned = !wishing && all.some((b) => holding.of(b) === 'none');
  if (!unowned && filter === 'notowned') filter = 'all';
  $('#filters').replaceChildren(...(wishing ? [] : [
    chip(STATUS.want, filter === 'want', () => setFilter('want')),
    chip(STATUS.reading, filter === 'reading', () => setFilter('reading')),
    unowned && chip(holding.labels.none, filter === 'notowned', () => setFilter('notowned')),
  ].filter(Boolean)));
  filterRow('tags', all, (t) => `#${t}`);
  filterRow('genres', all, (g) => g);

  const books = all
    .filter(inFilter)
    .filter((b) => Object.entries(picked).every(([field, values]) => [...values].every((v) => b[field]?.includes(v))))
    .filter((b) => matches(b, query))
    .sort(COMPARE[sortBy]);
  shown = books;
  if (selecting) {
    // Only what is listed gets changed: a new search or filter drops the rest.
    const visible = new Set(books.map((b) => b.id));
    for (const id of selected) if (!visible.has(id)) selected.delete(id);
    $('#bulk-count').textContent = `${selected.size} selected`;
    $('#bulk-all').textContent = `Select all ${books.length}`;
  }

  showBooks(books, JSON.stringify([view, filter, query, sortBy, [...picked.tags], [...picked.genres]]));
  $('#empty').hidden = books.length > 0;
  $('#empty').textContent = all.length ? 'No books match.'
    : wishing ? 'Nothing on your wish list. Scan a book you want, or use “Do I own it?” in a shop.'
    : 'No books yet. Scan the barcode on one, or import your Goodreads list.';
  const waiting = navigator.onLine ? everything.filter((b) => b.pending && b.isbn).length : 0;
  let progress = waiting > 5 ? `Looking up ${waiting} books` : '';
  if (waiting && (lookup.slow || lookup.state === 'waiting')) progress = lookupNote();
  $('#count').textContent = [
    books.length === all.length ? '' : `Showing ${books.length} of ${all.length}`,
    progress,
  ].filter(Boolean).join(' · ');
}

for (const key of ['shelf', 'wish']) {
  $(`#view-${key}`).addEventListener('click', () => {
    view = key;
    filter = 'all';
    render();
  });
}

// ---- selecting many ----
function select(on) {
  selecting = on;
  if (!on) selected.clear();
  document.body.classList.toggle('selecting', on);
  $('#bulk').hidden = !on;
  $('#composer').hidden = on;
  $('#select').textContent = on ? 'Cancel' : 'Select';
  render();
}

function toggle(id) {
  if (!selected.delete(id)) selected.add(id);
  render();
}

const chosen = () => shown.filter((b) => selected.has(b.id));
const countOf = (n) => `${n} book${n === 1 ? '' : 's'}`;

/** One write for all of them. `change` and `back` map a book to its edit, or null. */
async function bulk(label, change, back) {
  const list = chosen();
  if (!list.length) return toast('Tap some books first');
  const undo = list.map(back).filter(Boolean); // worked out before anything changes
  const count = await store.writeMany('books', list.map(change).filter(Boolean));
  if (!count) return toast('Nothing to change');
  toast(`${label}: ${countOf(count)}`, 'Undo', () => store.writeMany('books', undo));
}

const setValue = (label, field, value, before) =>
  bulk(label,
    (b) => (before(b) === value ? null : { id: b.id, values: { [field]: value } }),
    (b) => (before(b) === value ? null : { id: b.id, values: { [field]: before(b) } }));

const tagBooks = (tag, adding) => {
  const applies = (b) => !!b.tags?.includes(tag) !== adding;
  const edit = (add) => (b) => (applies(b) ? { id: b.id, [add ? 'add' : 'remove']: { tags: [tag] } } : null);
  return bulk(adding ? `Tagged #${tag}` : `Removed #${tag}`, edit(adding), edit(!adding));
};

function openTagger() {
  const list = chosen();
  if (!list.length) return toast('Tap some books first');
  $('#tagger-title').textContent = `Tags for ${countOf(list.length)}`;
  const tagger = $('#tagger');
  const pick = (tag, adding) => () => {
    tagger.close();
    tagBooks(tag, adding);
  };
  $('#bulk-ideas').replaceChildren(...knownTags().slice(0, 20).map((t) =>
    h('button', { type: 'button', class: 'chip idea', onclick: pick(t, true) }, `+ ${t}`)));
  const used = [...new Set(list.flatMap((b) => b.tags ?? []))].sort((a, b) => a.localeCompare(b));
  $('#bulk-remove-label').hidden = !used.length;
  $('#bulk-untag').replaceChildren(...used.map((t) =>
    h('button', { type: 'button', class: 'chip', onclick: pick(t, false) }, `#${t} ✕`)));
  tagger.showModal();
}

$('#select').addEventListener('click', () => select(!selecting));
$('#bulk-done').addEventListener('click', () => select(false));
$('#bulk-all').addEventListener('click', () => {
  for (const book of shown) selected.add(book.id);
  render();
});
for (const button of document.querySelectorAll('[data-status]')) {
  button.addEventListener('click', () => {
    const status = button.dataset.status;
    setValue(`Marked “${STATUS[status]}”`, 'status', status, (b) => b.status);
  });
}
for (const button of document.querySelectorAll('[data-holding]')) {
  button.addEventListener('click', async () => {
    const state = button.dataset.holding;
    const list = chosen();
    if (!list.length) return toast('Tap some books first');
    const { count, undo } = await holding.move(list, state);
    if (!count) return toast('Nothing to change');
    const label = { own: 'Marked as yours', want: 'Moved to your wish list', none: 'Marked as not owned' }[state];
    toast(`${label}: ${countOf(count)}`, 'Undo', undo);
  });
}
$('#bulk-tags').addEventListener('click', openTagger);
$('#tagger-close').addEventListener('click', () => $('#tagger').close());
$('#bulk-add').addEventListener('submit', (event) => {
  event.preventDefault();
  const input = event.target.elements.tag;
  const tag = cleanTag(input.value, knownTags());
  input.value = '';
  if (!tag) return;
  $('#tagger').close();
  tagBooks(tag, true);
});
$('#bulk-remove').addEventListener('click', () => {
  if (!chosen().length) return toast('Tap some books first');
  $('#confirm-title').textContent = `Remove ${countOf(chosen().length)}?`;
  $('#confirm').showModal();
});
$('#confirm-no').addEventListener('click', () => $('#confirm').close());
$('#confirm-yes').addEventListener('click', () => {
  $('#confirm').close();
  bulk('Removed', (b) => ({ id: b.id, values: { _deleted: true } }), (b) => ({ id: b.id, values: { _deleted: false } }));
});

// ---- sorting ----
const sorter = $('#sort');
sorter.replaceChildren(...Object.entries(SORTS).map(([value, label]) => h('option', { value }, label)));
sorter.value = sortBy;
sorter.addEventListener('change', () => {
  sortBy = sorter.value;
  try {
    localStorage.setItem('lf-bookshelf-sort', sortBy);
  } catch { /* storage blocked */ }
  render();
});

// ---- import from Goodreads ----
const importFile = $('#import-file');
let entries = [];
$('#import').addEventListener('click', () => importFile.click());
importFile.addEventListener('change', async () => {
  const file = importFile.files[0];
  importFile.value = '';
  if (!file) return;
  try {
    entries = readGoodreads(await file.text());
  } catch (error) {
    return toast(error.message);
  }
  if (!entries.length) return toast('There are no books in that file.');
  const by = (status) => entries.filter((e) => e.status === status).length;
  $('#import-wish').checked = true;
  $('#import-wish').disabled = false;
  $('#import-summary').textContent = `${countOf(entries.length)} in the file: ${by('read')} read, ${by('reading')} reading, ${by('want')} want to read.`;
  $('#import-own').checked = false;
  $('#import-go').disabled = false;
  $('#importer').showModal();
});
// Owning them all leaves nothing to wish for.
$('#import-own').addEventListener('change', () => ($('#import-wish').disabled = $('#import-own').checked));
$('#import-close').addEventListener('click', () => $('#importer').close());
$('#import-go').addEventListener('click', async () => {
  $('#import-go').disabled = true;
  const books = store.all('books');
  const plan = planImport(entries, {
    books,
    works: indexWorks(books),
    find: (id) => store.get('books', id),
    removed: (id) => store.has('books', id) && !store.get('books', id),
    ownAll: $('#import-own').checked,
    wishUnowned: $('#import-wish').checked,
    knownTags: knownTags(),
  });
  try {
    await store.writeMany('books', plan.changes, { create: true });
  } catch {
    $('#import-go').disabled = false;
    return toast('The import could not be saved. Check the space on your device and try again.');
  }
  $('#importer').close();
  keepStorage();
  const skipped = plan.skipped ? `, ${plan.skipped} you had removed left out` : '';
  toast(`Imported: ${plan.added} added, ${plan.updated} updated${skipped}`);
  enrich();
});

// ---- one book ----
const editor = $('#editor');
const fields = { title: $('#edit-title'), author: $('#edit-author') };
const changed = new Set();
let notes;
let saveTimer;

function open(id) {
  editing = id;
  notes = bindText(store, $('#edit-notes'), 'books', id, 'notes');
  syncEditor(true);
  editor.showModal();
}

function syncEditor(force = false) {
  if (!editing) return;
  const book = store.get('books', editing);
  if (!book) return editor.open && editor.close();
  for (const [name, input] of Object.entries(fields)) {
    if (force || document.activeElement !== input) input.value = book[name] ?? '';
  }
  notes.refresh();
  conflictPicker(store, $('#conflict'), 'books', book, 'title', 'Two titles for this book. Which one?', (title) => {
    changed.delete('title');
    fields.title.value = title;
  });
  $('#edit-cover').replaceChildren(cover(book));
  const finished = book.finished && book.status === 'read' ? `Read ${new Date(`${book.finished}T12:00`).toLocaleDateString(undefined, { dateStyle: 'medium' })}` : '';
  $('#edit-meta').textContent = [book.year, book.pages ? `${book.pages} pages` : '', book.isbn ? `ISBN ${book.isbn}` : '', finished].filter(Boolean).join(' · ');
  holding.picker($('#edit-owned'), book, (state, was) => {
    if (was === 'want' && state === 'own') toast('Moved to your shelf', 'Undo', () => holding.set(book.id, was));
  });
  $('#edit-status').replaceChildren(...Object.entries(STATUS).map(([key, label]) =>
    chip(label, book.status === key, () => store.update('books', book.id, { status: key }))));
  $('#edit-rating').replaceChildren(...[1, 2, 3, 4, 5].map((n) =>
    h('button', { type: 'button', class: 'star', 'aria-label': `${n} star${n === 1 ? '' : 's'}`, 'aria-pressed': String((book.rating ?? 0) >= n),
      onclick: () => store.update('books', book.id, { rating: book.rating === n ? 0 : n }) }, '★')));
  $('#edit-genres').replaceChildren(...removable(book, 'genres', (g) => g));
  $('#edit-tags').replaceChildren(...removable(book, 'tags', (t) => `#${t}`));
  // Tags used on other books, one tap to reuse.
  const others = knownTags().filter((t) => !book.tags?.includes(t));
  $('#tag-ideas').replaceChildren(...others.slice(0, 12).map((t) =>
    h('button', { type: 'button', class: 'chip idea', onclick: () => store.addTo('books', book.id, 'tags', t) }, `+ ${t}`)));
  $('#refresh').hidden = !book.isbn;
  $('#refresh').textContent = !book.pending ? 'Look up details again' : lookup.state === 'waiting' ? 'Try looking up now' : 'Looking up…';
  $('#genres-label').hidden = !book.genres?.length;
}

const knownTags = () => [...new Set(store.all('books').flatMap((b) => b.tags ?? []))].sort((a, b) => a.localeCompare(b));

const removable = (book, field, label) =>
  (book[field] ?? []).map((value) =>
    h('button', { type: 'button', class: 'chip', 'aria-label': `Remove ${value}`, onclick: () => store.removeFrom('books', book.id, field, value) }, `${label(value)} ✕`));

function flush() {
  clearTimeout(saveTimer);
  if (editing && changed.size) store.update('books', editing, Object.fromEntries([...changed].map((n) => [n, fields[n].value.trim()])));
  changed.clear();
}

for (const [name, input] of Object.entries(fields)) {
  input.addEventListener('input', () => {
    changed.add(name);
    clearTimeout(saveTimer);
    saveTimer = setTimeout(flush, 300);
  });
}
$('#add-tag').addEventListener('submit', (event) => {
  event.preventDefault();
  const input = event.target.elements.tag;
  const tag = cleanTag(input.value, knownTags());
  if (tag && editing) store.addTo('books', editing, 'tags', tag);
  input.value = '';
});
$('#refresh').addEventListener('click', async () => {
  noCover.clear();
  cards.delete(editing);
  await store.update('books', editing, { pending: true });
  enrich();
});
for (const [id, key] of [['stat-all', 'all'], ['stat-read', 'read'], ['stat-unread', 'unread']]) {
  $(`#${id}`).addEventListener('click', () => {
    filter = key;
    render();
  });
}
editor.addEventListener('close', () => {
  flush();
  notes?.close();
  editing = notes = null;
});
document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && flush());
$('#edit-close').addEventListener('click', () => editor.close());
$('#edit-delete').addEventListener('click', async () => {
  const id = editing;
  flush();
  editor.close();
  await store.remove('books', id);
  toast('Removed from your shelf', 'Undo', () => store.restore('books', id));
});

$('#scan').addEventListener('click', () => scanner.openWithCamera(scanMode()));
$('#check').addEventListener('click', () => scanner.openWithCamera('check'));
$('#search').addEventListener('input', (event) => {
  query = event.target.value.trim();
  render();
});
$('#manual').addEventListener('click', async () => {
  const id = crypto.randomUUID();
  await store.insert('books', { id, title: '', status: 'want', added: Date.now(), ...(view === 'wish' ? holding.values('want') : {}) });
  open(id);
  fields.title.focus();
});

onChange(store, ({ source }) => {
  syncEditor();
  render();
  scanner.refresh(); // titles appear in the scan list as lookups land
  if (source === 'remote') enrich();
});

render();
registerServiceWorker((apply) => toast('A new version is ready', 'Update', apply, true));
scheduler.start();
enrich();
