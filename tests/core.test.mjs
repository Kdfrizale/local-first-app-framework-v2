import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tick, decode, maxTs } from '../framework/lib/clock.js';
import { mergeRecord, latestTs, serializeShard, parseShard, shardOf, gitBlobSha, stableStringify, CorruptShardError } from '../framework/lib/merge.js';
import { writeRegister, alternatives, valueOf, asText, mergeText, docFrom, docText, encodeDoc, spliceDoc, keyBetween } from '../framework/lib/crdt.js';
import { pushDue, backoff, DEFAULT_TIMING } from '../framework/lib/scheduler.js';
import { createGitHub, cleanToken, parseRepo } from '../framework/lib/github.js';
import { STATES, holdingOf, holdingValues } from '../framework/lib/holding.js';
import { toIsbn13, isIsbn13, fromScanner } from '../apps/bookshelf/isbn.js';
import * as ean from '../apps/bookshelf/vendor/ean13.js';
import { dayKey, lastDays, streak } from '../apps/habits/dates.js';
import { readGoodreads } from '../apps/bookshelf/goodreads.js';
import { indexWorks } from '../apps/bookshelf/works.js';
import { genresFrom } from '../apps/bookshelf/genres.js';
import { cleanTag, matches } from '../apps/bookshelf/tags.js';
import { picture } from './barcode.mjs';

// Seeded random, so a failure can be replayed.
let seed = 42;
const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const pick = (list) => list[Math.floor(random() * list.length)];

test('clock never goes backwards, even if the wall clock does', () => {
  const a = tick('', 'aaaa', 1_000_000);
  const b = tick(a, 'aaaa', 500); // device clock jumped back
  const c = tick(b, 'bbbb', 500); // another device, lagging, after seeing b
  assert.ok(a < b && b < c);
  assert.equal(decode(c).ms, 1_000_000);
});

// Three replicas making real writes and syncing in random pairs: the only kind of
// history the app can produce.
function history(steps = 25) {
  const replicas = [{}, {}, {}];
  const clocks = ['', '', ''];
  const everything = { text: [], tags: new Set(), count: 0 };
  let now = 1000;
  for (let step = 0; step < steps; step++) {
    const i = Math.floor(random() * 3);
    const record = replicas[i];
    const ts = (clocks[i] = tick(maxTs(clocks[i], latestTs(record)), `dev${i}`, (now += Math.floor(random() * 3))));
    const op = pick(['title', 'delete', 'text', 'count', 'tag', 'untag', 'sync', 'sync']);
    if (op === 'sync') replicas[i] = mergeRecord(record, replicas[Math.floor(random() * 3)]).record;
    if (op === 'title') record.title = writeRegister(record.title, pick(['a', 'b', 'c']), ts);
    if (op === 'delete') record._deleted = writeRegister(record._deleted, pick([true, false]), ts);
    if (op === 'text') {
      const doc = docFrom(record.note?.[0]);
      const token = `<${step}>`;
      spliceDoc(doc, docText(doc) + token);
      record.note = [encodeDoc(doc), ts, 'text'];
      everything.text.push(token);
    }
    if (op === 'count') {
      const value = { ...record.n?.[0] };
      const [up, down] = value[`dev${i}`] ?? [0, 0];
      value[`dev${i}`] = [up + 1, down];
      record.n = [value, ts, 'count'];
      everything.count++;
    }
    if (op === 'tag') {
      const tag = `t${step}`;
      record.tags = [{ ...record.tags?.[0], [ts]: tag }, ts, 'set'];
      everything.tags.add(tag);
    }
    if (op === 'untag' && record.tags) {
      const value = { ...record.tags[0] };
      const id = Object.keys(value).find((k) => value[k] !== null);
      if (id) {
        everything.tags.delete(value[id]);
        value[id] = null;
        record.tags = [value, ts, 'set'];
      }
    }
  }
  return { replicas, everything };
}
const all = (records) => records.reduce((acc, r) => mergeRecord(acc, r).record, {});
// What a user would see; text bytes may differ between equal replicas.
const view = (record) =>
  stableStringify(Object.fromEntries(Object.entries(record).map(([k, c]) => [k, [valueOf(c), k === 'note' ? '' : alternatives(c)]])));

test('replicas converge whatever the order, grouping or repetition (400 random histories)', () => {
  for (let round = 0; round < 400; round++) {
    const { replicas: [a, b, c], everything } = history();
    const expected = view(all([a, b, c]));
    assert.equal(view(all([c, b, a])), expected, 'commutative');
    assert.equal(view(all([a, b, c, b, a, c])), expected, 'idempotent');
    assert.equal(view(all([all([c, b]), a])), expected, 'associative');
    assert.equal(view(all([a, all([b, c])])), expected, 'associative');
    // Nothing typed, counted or tagged is ever lost.
    const merged = all([a, b, c]);
    for (const token of everything.text) assert.ok(valueOf(merged.note).includes(token), `lost text ${token}`);
    assert.equal(merged.n ? valueOf(merged.n) : 0, everything.count, 'lost a count');
    assert.deepEqual(merged.tags ? valueOf(merged.tags) : [], [...everything.tags].sort(), 'tags');
  }
});

test('renaming on two devices keeps both names until someone picks', () => {
  const t1 = tick('', 'seed', 1);
  const base = { title: writeRegister(undefined, 'Milk', t1) };
  const phone = { title: writeRegister(base.title, 'Oat milk', tick(t1, 'phone', 2)) };
  const laptop = { title: writeRegister(base.title, 'Soy milk', tick(t1, 'lapt', 3)) };
  const merged = mergeRecord(phone, laptop).record;
  assert.equal(valueOf(merged.title), 'Soy milk');
  assert.deepEqual(alternatives(merged.title), ['Oat milk']);
  // Picking one settles it on every device, including ones merged later.
  const settled = { title: writeRegister(merged.title, 'Oat milk', tick(merged.title[1], 'phone', 4)) };
  for (const stale of [base, phone, laptop, merged]) {
    const after = mergeRecord(stale, settled).record.title;
    assert.equal(valueOf(after), 'Oat milk');
    assert.deepEqual(alternatives(after), []);
  }
});

test('an edit made after seeing the other one is not a conflict', () => {
  const t1 = tick('', 'phone', 1);
  const first = { title: writeRegister(undefined, 'Milk', t1) };
  const second = { title: writeRegister(first.title, 'Oat milk', tick(t1, 'lapt', 2)) };
  assert.deepEqual(alternatives(mergeRecord(first, second).record.title), []);
});

test('equal text never ping-pongs between devices', () => {
  const doc = docFrom();
  spliceDoc(doc, 'hello');
  const start = encodeDoc(doc);
  const one = docFrom(start);
  spliceDoc(one, 'hello world', 11);
  const two = docFrom(start);
  spliceDoc(two, 'Oh hello', 3);
  const ab = mergeText(encodeDoc(one), encodeDoc(two));
  const ba = mergeText(encodeDoc(two), encodeDoc(one));
  assert.equal(docText(docFrom(ab)), 'Oh hello world');
  assert.equal(docText(docFrom(ba)), 'Oh hello world');
  // Whatever the remote holds is adopted byte for byte, so nothing is re-pushed.
  assert.equal(mergeText(ab, ba), ba);
  assert.equal(mergeText(ba, ab), ab);
});

test('a plain string that becomes text is not duplicated by two devices', () => {
  const plain = { note: ['buy two', tick('', 'seed', 1)] };
  const edit = (text, node) => {
    const doc = docFrom(asText(plain.note)[0]);
    spliceDoc(doc, text);
    return { note: [encodeDoc(doc), tick(plain.note[1], node, 2), 'text'] };
  };
  assert.equal(valueOf(mergeRecord(edit('buy two now', 'aaaa'), plain).record.note), 'buy two now');
  const both = mergeRecord(edit('buy two now', 'aaaa'), edit('please buy two', 'bbbb')).record;
  assert.equal(valueOf(both.note), 'please buy two now');
});

test('splicing never splits an emoji', () => {
  const doc = docFrom();
  spliceDoc(doc, 'a 😀 b');
  spliceDoc(doc, 'a 😃 b');
  assert.equal(docText(doc), 'a 😃 b');
});

test('there is always a position between two list items', () => {
  const keys = [keyBetween('', null, random)];
  for (let n = 0; n < 2000; n++) {
    const at = Math.floor(random() * (keys.length + 1));
    const key = keyBetween(keys[at - 1] ?? '', keys[at] ?? null, random);
    assert.ok((keys[at - 1] ?? '') < key && (keys[at] === undefined || key < keys[at]), `${keys[at - 1]} < ${key} < ${keys[at]}`);
    keys.splice(at, 0, key);
  }
  let front = keyBetween('', null, random);
  for (let n = 0; n < 200; n++) {
    const next = keyBetween('', front, random);
    assert.ok(next < front);
    front = next;
  }
});

test('shard files are byte-identical for equal data and round-trip', () => {
  const one = serializeShard({ b: { t: [1, '2'] }, a: { z: [1, '1'], y: [{ q: 1, p: 2 }, '1'] } }, 1);
  const two = serializeShard({ a: { y: [{ p: 2, q: 1 }, '1'], z: [1, '1'] }, b: { t: [1, '2'] } }, 1);
  assert.equal(one, two);
  assert.equal(serializeShard(parseShard(one, 'f').records, 1), one);
});

test('text is stored with its readable words beside the CRDT state', () => {
  const doc = docFrom();
  spliceDoc(doc, 'eggs, the brown ones');
  const file = serializeShard({ a: { note: [encodeDoc(doc), '1', 'text'] } }, 1);
  assert.match(file, /"eggs, the brown ones"\]/);
  assert.equal(serializeShard(parseShard(file, 'f').records, 1), file);
});

test('damaged files are rejected instead of being overwritten', () => {
  for (const bad of ['', '<<<<<<< HEAD', '{"records":{}}', '{"format":1,"records":{"a":{"t":"x"}}}']) {
    assert.throws(() => parseShard(bad, 'f'), CorruptShardError);
  }
});

test('blob SHA matches what git computes', async () => {
  const text = 'héllo ✓\n';
  const expected = execFileSync('git', ['hash-object', '--stdin'], { input: text }).toString().trim();
  assert.equal(await gitBlobSha(text), expected);
});

test('records spread across all shards', () => {
  const used = new Set(Array.from({ length: 1000 }, () => shardOf(crypto.randomUUID(), 16)));
  assert.equal(used.size, 16);
});

test('edits are batched: quiet period, maximum wait and minimum gap', () => {
  const t = DEFAULT_TIMING;
  const base = { now: 100_000, firstChange: 100_000, lastChange: 100_000, lastPush: 0 };
  assert.equal(pushDue(base), 100_000 + t.idle);
  // Still typing two minutes later: push anyway.
  assert.equal(pushDue({ ...base, now: 219_000, lastChange: 219_000 }), 100_000 + t.maxWait);
  // Just committed: wait out the gap.
  assert.equal(pushDue({ ...base, lastPush: 99_000 }), 99_000 + t.minGap);
});

test('retry delay grows and is capped', () => {
  assert.equal(backoff(1, 1), 5_000);
  assert.equal(backoff(3, 1), 20_000);
  assert.equal(backoff(30, 1), 300_000);
});

test('ISBNs are checked and ISBN-10 is converted', () => {
  assert.equal(toIsbn13('0-13-235088-2'), '9780132350884');
  assert.equal(toIsbn13('978 0 13 235088 4'), '9780132350884');
  assert.equal(toIsbn13('080442957X'), '9780804429573');
  assert.equal(toIsbn13('9780132350885'), null, 'bad check digit');
  assert.ok(!isIsbn13('4006381333931'), 'a product barcode that is not a book');
});

test('the bundled barcode reader reads what it is shown', () => {
  const reader = new ean.EAN13Reader();
  const hints = new Map([[ean.DecodeHintType.TRY_HARDER, true]]);
  for (const code of ['9780132350884', '9780804429573', '9791090636071']) {
    const { gray, width, height } = picture(code);
    const source = new ean.RGBLuminanceSource(new Uint8ClampedArray(gray), width, height);
    assert.equal(reader.decode(new ean.BinaryBitmap(new ean.HybridBinarizer(source)), hints).getText(), code);
  }
});

test('streaks count consecutive days that met the goal', () => {
  const today = new Date(2027, 0, 2);
  const [a, b, c] = lastDays(3, today).map(dayKey);
  assert.equal(c, 'd-2027-01-02');
  assert.equal(streak({ [a]: 2, [b]: 2, [c]: 2, goal: 2 }, today), 3);
  assert.equal(streak({ [a]: 2, [b]: 2, [c]: 1, goal: 2 }, today), 2, 'today is still open');
  assert.equal(streak({ [a]: 2, goal: 2 }, today), 0);
});

test('a scanner that appends the price code still gives the ISBN', () => {
  assert.equal(fromScanner('978013235088451999'), '9780132350884');
  assert.equal(fromScanner('9780132350884'), '9780132350884');
  assert.equal(fromScanner('0132350882'), '9780132350884');
  assert.equal(fromScanner('036000291452'), null);
});

test('messy subjects become a few genres', () => {
  assert.deepEqual(genresFrom(['Fiction', 'Fiction, fantasy, general', 'Wizards', 'nyt:best_sellers=2019', 'Juvenile fiction']), ['Fantasy', 'Children’s', 'Fiction']);
  assert.deepEqual(genresFrom(['Science fiction', 'Dystopias', 'Accessible book']), ['Science fiction', 'Fiction']);
  assert.deepEqual(genresFrom(['Non-fiction', 'Computer software']), ['Computers']);
  assert.deepEqual(genresFrom([]), []);
});

test('tags are tidied, and search needs every word', () => {
  assert.equal(cleanTag('  #Sci-Fi '), 'Sci-Fi');
  assert.equal(cleanTag('sci-fi', ['Sci-Fi']), 'Sci-Fi');
  const book = { title: 'Dune', author: 'Frank Herbert', tags: ['desert', 'lent out'], genres: ['Science fiction'] };
  assert.ok(matches(book, 'dune #lent'));
  assert.ok(matches(book, 'science herbert'));
  assert.ok(!matches(book, '#science'));
  assert.ok(!matches(book, 'dune #work'));
});

test('ids built from ISBNs use every shard file, evenly', () => {
  const counts = new Map();
  for (let i = 0; i < 4000; i++) {
    const body = `978${String((i * 7919 + 13) % 1e9).padStart(9, '0')}`;
    const sum = [...body].reduce((t, c, k) => t + Number(c) * (k % 2 ? 3 : 1), 0);
    const shard = shardOf(`isbn-${body}${(10 - (sum % 10)) % 10}`, 16);
    counts.set(shard, (counts.get(shard) ?? 0) + 1);
  }
  assert.equal(counts.size, 16);
  assert.ok(Math.min(...counts.values()) > 150 && Math.max(...counts.values()) < 350);
});

test('a Goodreads export is read, quotes, line breaks and formula ISBNs included', () => {
  const text = '\ufeffBook Id,Title,Author,ISBN,ISBN13,My Rating,Date Read,Bookshelves,Exclusive Shelf,My Review\r\n'
    + '7,"Dune (Dune, #1)",Frank Herbert,="0441013597",="",5,2024/5/2,"sci-fi, read",read,"Line one<br/>says ""hi"",\nline two"\r\n'
    + '8,No ISBN,A. Person,="",="",0,,,to-read,\r\n';
  const [dune, other] = readGoodreads(text);
  assert.equal(dune.isbn, '9780441013593');
  assert.equal(dune.title, 'Dune (Dune, #1)');
  assert.equal(dune.finished, '2024-05-02');
  assert.deepEqual(dune.tags, ['sci-fi']);
  assert.equal(dune.notes, 'Line one\nsays "hi",\nline two');
  assert.deepEqual([other.isbn, other.status, other.rating], [null, 'want', 0]);
  assert.throws(() => readGoodreads('name,age\nx,1\n'), /Goodreads/);
});

test('the same book is recognised across editions, different books are not', () => {
  const works = indexWorks([
    { id: 'a', title: 'Clean Code: A Handbook', author: 'Robert C. Martin' },
    { id: 'b', title: 'Star Wars: Heir to the Empire', author: 'Timothy Zahn' },
    { id: 'c', title: 'Cien años de soledad', author: 'Gabriel García Márquez, Someone Else' },
  ]);
  assert.equal(works.find('Clean Code', 'Robert Martin')?.id, 'a');
  assert.equal(works.find('Star Wars: Dark Force Rising', 'Timothy Zahn'), undefined);
  assert.equal(works.find('Clean Code', 'Someone Different'), undefined);
  assert.equal(works.find('Cien Anos de Soledad (Spanish Edition)', 'Gabriel Garcia Marquez')?.id, 'c');
});

test('the build refuses two apps with one id', () => {
  const root = fileURLToPath(new URL('..', import.meta.url));
  const copy = mkdtempSync(join(tmpdir(), 'lf-ids-'));
  for (const part of ['framework', 'apps', 'site', 'home', 'scripts', 'apps.json', 'package.json']) cpSync(join(root, part), join(copy, part), { recursive: true });
  const build = () => execFileSync(process.execPath, [join(copy, 'scripts/build.mjs'), join(copy, 'dist')], { stdio: 'pipe' });
  build();
  cpSync(join(copy, 'apps/lists'), join(copy, 'apps/groceries'), { recursive: true });
  const list = JSON.parse(readFileSync(join(copy, 'apps.json'), 'utf8'));
  list.apps.push({ ...list.apps.find((a) => a.id === 'lists'), id: 'groceries' });
  writeFileSync(join(copy, 'apps.json'), JSON.stringify(list));
  assert.throws(build, /both use the id "lists"/);
  assert.ok(existsSync(join(copy, 'dist/lists/index.html')), 'the last good build is left alone');
});

test('a pasted repository address or token is tidied, or refused with a reason', () => {
  for (const input of [
    'Octo-Cat/app-data', ' Octo-Cat/app-data/ ', 'https://github.com/Octo-Cat/app-data', 'https://github.com/Octo-Cat/app-data.git',
    'github.com/Octo-Cat/app-data/tree/main?tab=readme', 'git@github.com:Octo-Cat/app-data.git', '\u200bOcto-Cat/app-data\n',
  ]) assert.equal(parseRepo(input), 'Octo-Cat/app-data', input);
  for (const input of ['app-data', 'a/b/c', 'https://example.com/a/b', 'owner/..', '']) assert.throws(() => parseRepo(input), /owner\/name/, input);
  assert.equal(cleanToken(' \u201cgithub_pat_AB\u200bC_12\u00a0\n\u201d'), 'github_pat_ABC_12');
  assert.throws(() => cleanToken('github_pat_abc\u2026'), /no GitHub token contains/);
  assert.throws(() => cleanToken('  '), /Paste your token/);
});

test('when GitHub cannot be reached the reason is kept and the token is not', async () => {
  const token = 'github_pat_SECRET123';
  const gh = createGitHub({ token, repo: 'a/b', fetch: async () => { throw new TypeError(`Bearer ${token} is an invalid header value`); } });
  await assert.rejects(gh.getRepo(), (error) => error.kind === 'offline' && /invalid header value/.test(error.message) && !error.message.includes('SECRET'));
});

test('having a thing is three states in two fields, and old records still read right', () => {
  assert.equal(holdingOf({}), 'own'); // records from before wish lists
  assert.equal(holdingOf({ owned: false }), 'none');
  assert.equal(holdingOf({ owned: false, wished: true }), 'want');
  assert.equal(holdingOf({ owned: true, wished: true }), 'own'); // having it wins
  for (const state of STATES) assert.equal(holdingOf(holdingValues(state)), state);
});
