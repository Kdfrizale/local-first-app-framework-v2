// The app library: every app folder must be listed, and no app's install
// identity or scope may collide with another's or with the library's.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { readRegistry } from '../scripts/registry.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const temp = mkdtempSync(join(tmpdir(), 'lf-library-'));
const dist = join(temp, 'dist');
const { apps, problems } = readRegistry(root);
const read = (...parts) => readFileSync(join(dist, ...parts), 'utf8');

before(() => execFileSync(process.execPath, [join(root, 'scripts/build.mjs'), dist]));
after(() => rmSync(temp, { recursive: true, force: true }));

test('apps.json matches the folders', () => assert.deepEqual(problems, []));

test('a folder that is not listed is caught', () => {
  const copy = join(temp, 'copy');
  for (const part of ['apps.json', 'apps', 'site']) cpSync(join(root, part), join(copy, part), { recursive: true });
  mkdirSync(join(copy, 'apps', 'forgotten'));
  mkdirSync(join(copy, 'site', 'also-forgotten'));
  writeFileSync(join(copy, 'site', 'also-forgotten', 'index.html'), '<!doctype html>');
  const found = readRegistry(copy).problems.join('\n');
  assert.match(found, /apps\/forgotten is not in apps\.json/);
  assert.match(found, /site\/also-forgotten is not in apps\.json/);
});

test('a manifest "id" is refused, since "./" gives every app the same identity', () => {
  const copy = join(temp, 'copy-id');
  for (const part of ['apps.json', 'apps', 'site']) cpSync(join(root, part), join(copy, part), { recursive: true });
  const path = join(copy, 'apps', 'lists', 'manifest.webmanifest');
  writeFileSync(path, JSON.stringify({ ...JSON.parse(readFileSync(path, 'utf8')), id: './' }));
  assert.match(readRegistry(copy).problems.join('\n'), /apps\/lists\/manifest\.webmanifest must not set "id"/);
  // What the browser does with it: ids resolve against the site's root, not the folder.
  assert.equal(new URL('./', new URL('https://a.example/apps/lists/').origin).href, 'https://a.example/');
});

test('the library shows every app and contains none of them in its scope', () => {
  const catalog = JSON.parse(read('home', 'catalog.js').replace(/^export default |;\s*$/g, ''));
  assert.deepEqual(catalog.apps.map((a) => a.id), apps.map((a) => a.id));
  const site = 'https://a.example/repo/';
  const scopeOf = (folder) => new URL(JSON.parse(read(folder, 'manifest.webmanifest')).scope, `${site}${folder}/manifest.webmanifest`).href;
  const scopes = ['home', ...apps.map((a) => a.id)].map(scopeOf);
  for (const scope of scopes) {
    assert.deepEqual(scopes.filter((other) => other.startsWith(scope)), [scope], `${scope} contains another app`);
  }
  for (const app of catalog.apps) {
    assert.ok(existsSync(join(dist, 'home', app.icon)), `${app.id} has no icon`);
    if (app.cover) assert.ok(existsSync(join(dist, 'home', app.cover)), `${app.id} has no cover`);
  }
});

test('every built app carries the install helper, offline too', () => {
  for (const app of apps) {
    assert.equal(read(app.id, 'index.html').split('src="./cabinet.js"').length, 2, app.id);
    assert.match(read(app.id, 'sw.js'), /\.\/cabinet\.js/, app.id);
  }
  assert.match(read('index.html'), /url=\.\/home\//);
});
