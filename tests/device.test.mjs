// The localStorage sync bridge: two "devices" sharing one synced copy.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyPull, readLocal, reconcile } from '../framework/device/bridge.js';

const saves = [
  { name: 'save', key: 'game', kind: 'tables' },
  { name: 'profile', key: 'me', kind: 'fields' },
  { name: 'run', key: 'run', kind: 'whole' },
  { name: 'subject', prefix: 'sub:', kind: 'each' },
];

// The synced copy, reduced to what the bridge needs: the newest value of each cell.
function device(remote, initial = {}) {
  const data = { ...initial };
  const storage = { get: (k) => data[k] ?? null, keys: () => Object.keys(data) };
  let base = new Map();
  return {
    data,
    json: (key) => JSON.parse(data[key]),
    write: (key, value) => { data[key] = JSON.stringify(value); },
    sync() {
      const local = readLocal(saves, storage);
      const { push, pull, next } = reconcile(saves, { local, remote, base });
      for (const [a, v] of push) remote.set(a, v);
      Object.assign(data, applyPull(saves, storage, pull));
      for (const [a, v] of pull) next.set(a, v);
      base = next;
      return { push, pull };
    },
  };
}
const json = JSON.stringify;

test('a new device receives everything, including empty containers and each-key saves', () => {
  const remote = new Map();
  const a = device(remote, {
    game: json({ solved: { x: { stars: 2 } } }),
    me: json({ cases: {}, wins: 3, relics: ['one'], at: null }),
    run: json({ floor: 4, list: [1, 2] }),
    'sub:v1:tides': json({ beat: 2 }),
  });
  a.sync();
  const b = device(remote);
  b.sync();
  for (const key of Object.keys(a.data)) assert.deepEqual(b.json(key), a.json(key), key);
  assert.equal(b.sync().push.size + b.sync().pull.size, 0, 'and then there is nothing left to do');
});

test('two devices that change different things both keep their change', () => {
  const remote = new Map();
  const a = device(remote, { game: json({ solved: { x: { stars: 1, steps: 9 } } }), me: json({ found: { vega: 1 } }) });
  a.sync();
  const b = device(remote);
  b.sync();
  a.write('game', { solved: { x: { stars: 3, steps: 9 } } });
  a.write('me', { found: { vega: 1, deneb: 1 } });
  b.write('game', { solved: { x: { stars: 1, steps: 5 } } });
  b.write('me', { found: { vega: 1, altair: 1 } });
  a.sync();
  b.sync();
  a.sync();
  for (const d of [a, b]) {
    assert.deepEqual(d.json('game'), { solved: { x: { stars: 3, steps: 5 } } });
    assert.deepEqual(d.json('me').found, { vega: 1, altair: 1, deneb: 1 });
  }
});

test('a removed field is removed on the other device too', () => {
  const remote = new Map();
  const a = device(remote, { game: json({ made: { m: { name: 'x', _deleted: true } } }) });
  a.sync();
  const b = device(remote);
  b.sync();
  a.write('game', { made: { m: { name: 'x' } } }); // restored
  a.sync();
  b.sync();
  assert.deepEqual(b.json('game'), { made: { m: { name: 'x' } } });
});

test('a wiped or unreadable save is never sent as a deletion', () => {
  const remote = new Map();
  const a = device(remote, { me: json({ wins: 3 }), run: json({ floor: 2 }) });
  a.sync();
  delete a.data.me;
  a.data.run = 'not json';
  const { push } = a.sync();
  assert.equal(push.size, 0);
  assert.deepEqual(a.json('me'), { wins: 3 }, 'the missing save is refilled');
  assert.equal(a.data.run, 'not json', 'the unreadable one is left alone');
});

test('on first sync the repository wins where both have a value, and nothing else is lost', () => {
  const remote = new Map();
  device(remote, { me: json({ wins: 7 }) }).sync();
  const b = device(remote, { me: json({ wins: 1, best: 2 }) });
  b.sync();
  assert.deepEqual(b.json('me'), { wins: 7, best: 2 });
});

test('skipped and ignored entries stay on their own device', () => {
  const only = [
    { name: 'save', key: 'box', kind: 'tables', ignore: ['meta'], skip: (t, id) => id === 'me' },
    { name: 'meta', key: 'box', kind: 'fields', at: 'meta', ignore: ['pb-me'] },
  ];
  const storage = { get: () => json({ people: { me: { name: 'Me' }, sam: { name: 'Sam' } }, meta: { 'pb-me': 'sam', p1: 1 } }), keys: () => ['box'] };
  const cells = [...readLocal(only, storage).cells.keys()].join(' ');
  assert.match(cells, /people\/sam/);
  assert.doesNotMatch(cells, /people\/me|pb-me/);
});

test('a record deleted outright disappears on the other device', () => {
  const remote = new Map();
  const a = device(remote, { game: json({ made: { m: { name: 'x' }, n: { name: 'y' } } }) });
  a.sync();
  const b = device(remote);
  b.sync();
  a.write('game', { made: { n: { name: 'y' } } });
  a.sync();
  b.sync();
  assert.deepEqual(b.json('game'), { made: { n: { name: 'y' } } });
});
