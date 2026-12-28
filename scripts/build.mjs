// Assembles each app into dist/<name>/ and the library into dist/home/. Every
// service worker is stamped with a hash of its content, so every change ships as
// a new version with nothing to remember.
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { readRegistry, SHARED } from './registry.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const dist = process.argv[2] ?? join(root, 'dist');

const filesIn = (dir) =>
  readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile() && !e.name.startsWith('.'))
    .map((e) => relative(dir, join(e.parentPath, e.name)).replaceAll('\\', '/'))
    .sort();

const { registry, apps, problems } = readRegistry(root);
if (problems.length) throw new Error(`The app list is out of step:\n  ${problems.join('\n  ')}`);

// An app's id names its folder in the data repository, its database on the device
// and its offline cache. Two apps with one id would overwrite each other, so check
// them all before touching dist/.
const used = new Map([['cabinet', 'the library']]); // the library's own cache
for (const app of apps) {
  app.appId = app.id;
  if (app.framework) app.appId = (await import(pathToFileURL(join(root, app.dir, 'app.config.js')))).default.id;
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(app.appId ?? '')) {
    throw new Error(`${app.dir}: the id "${app.appId}" must be lowercase letters, numbers and dashes.`);
  }
  if (used.has(app.appId)) throw new Error(`${used.get(app.appId)} and ${app.dir} both use the id "${app.appId}". Every app needs its own.`);
  used.set(app.appId, app.dir);
}

/** Fills in framework/sw.js (or an app's own copy of it) for the files in `out`. */
function stamp(out, id, extra = []) {
  const files = filesIn(out).filter((f) => f !== 'sw.js' && !f.endsWith('LICENSE'));
  const hash = createHash('sha256');
  for (const file of [...files, 'sw.js']) hash.update(file).update(readFileSync(join(out, file)));
  for (const file of extra) hash.update(file).update(readFileSync(join(out, file)));
  const build = hash.digest('hex').slice(0, 12);
  const sw = readFileSync(join(out, 'sw.js'), 'utf8')
    .replace("'__APP__'", JSON.stringify(id))
    .replace("'__BUILD__'", JSON.stringify(build))
    .replace('__FILES__', JSON.stringify(['./', ...[...files, ...extra].map((f) => `./${f}`)]));
  writeFileSync(join(out, 'sw.js'), sw);
  return { files: files.length, build };
}

/** Gives a built app the small script behind the library's Install button. */
function addCabinet(out, app) {
  cpSync(join(root, 'home', 'cabinet.js'), join(out, 'cabinet.js'));
  const page = join(out, 'index.html');
  const html = readFileSync(page, 'utf8');
  if (!html.includes('</head>')) throw new Error(`${app.dir}/index.html has no </head>.`);
  const name = app.name.replaceAll('&', '&amp;').replaceAll('"', '&quot;');
  writeFileSync(page, html.replace('</head>', `  <script src="./cabinet.js" data-app="${app.id}" data-name="${name}" defer></script>\n</head>`));
}

/**
 * An app with a sync.config.js gets the sync button: the shared sync code goes in
 * devicesync/, and two script tags go on the page. Returns the files added.
 */
function addSync(out, app) {
  if (!existsSync(join(root, app.dir, 'sync.config.js'))) return [];
  const to = join(out, 'devicesync');
  cpSync(join(root, 'framework', 'lib'), join(to, 'lib'), { recursive: true });
  cpSync(join(root, 'framework', 'device'), to, { recursive: true });
  writeFileSync(join(to, 'app.js'), `export default ${JSON.stringify({ id: app.appId, name: app.name })};\n`);
  const page = join(out, 'index.html');
  const tags = '  <script src="./devicesync/capture.js"></script>\n  <script type="module" src="./devicesync/start.js"></script>\n';
  writeFileSync(page, readFileSync(page, 'utf8').replace('</head>', () => `${tags}</head>`));
  return ['sync.config.js', ...filesIn(to).filter((f) => !f.endsWith('LICENSE')).map((f) => `devicesync/${f}`)];
}

// A site/ app brings a finished service worker with its own file list: add to it.
function patchWorker(out, added) {
  const path = join(out, 'sw.js');
  if (!existsSync(path)) return;
  let sw = readFileSync(path, 'utf8');
  const list = sw.match(/const FILES = (\[.*?\]);/);
  const version = sw.match(/const BUILD = "([0-9a-f]{12})";/);
  if (!list || !version) throw new Error(`${path}: expected const FILES = [...] and const BUILD = "…".`);
  const files = ['cabinet.js', ...added];
  const hash = createHash('sha256').update(version[1]);
  for (const file of ['index.html', ...files]) hash.update(file).update(readFileSync(join(out, file)));
  const build = hash.digest('hex').slice(0, 12);
  sw = sw.replace(list[0], `const FILES = ${JSON.stringify([...JSON.parse(list[1]), ...files.map((f) => `./${f}`)])};`)
    .replace(version[0], `const BUILD = "${build}";`);
  writeFileSync(path, sw);
}

rmSync(dist, { recursive: true, force: true });
cpSync(join(root, 'site'), dist, { recursive: true });

for (const app of apps) {
  const out = join(dist, app.id);
  if (app.dir.startsWith('site/')) {
    addCabinet(out, app);
    patchWorker(out, addSync(out, app));
    app.cachePrefix = `${app.id}-`;
    continue;
  }
  // Framework apps get the shared code. A plain page in apps/ only needs the offline worker.
  if (app.framework) {
    cpSync(join(root, 'framework'), out, { recursive: true });
    rmSync(join(out, 'device'), { recursive: true }); // added by addSync where wanted
  }
  mkdirSync(out, { recursive: true });
  // A plain app that links ./base.css gets the shared look and screen helpers, without
  // the store or sync code. A file of the same name in the app's folder wins.
  if (!app.framework && readFileSync(join(root, app.dir, 'index.html'), 'utf8').includes('href="./base.css"')) {
    for (const file of SHARED) cpSync(join(root, 'framework', file), join(out, file), { recursive: true });
  }
  cpSync(join(root, app.dir), out, { recursive: true });
  if (!existsSync(join(out, 'sw.js'))) cpSync(join(root, 'framework', 'sw.js'), join(out, 'sw.js'));
  addCabinet(out, app);
  addSync(out, app);
  const { files, build } = stamp(out, app.appId);
  app.cachePrefix = `lf-${app.appId}-`;
  console.log(`Built ${app.id}: ${files} files, version ${build}`);
}

// The library. It caches its own files and every app's icon, never the apps.
const home = join(dist, 'home');
cpSync(join(root, 'home'), home, { recursive: true });
rmSync(join(home, 'cabinet.js'));
cpSync(join(root, 'framework', 'sw.js'), join(home, 'sw.js'));
cpSync(join(root, 'framework', 'lib', 'pwa.js'), join(home, 'pwa.js'));
const catalog = {
  sections: registry.sections,
  apps: apps.map(({ id, section, name, hook, about, tags = [], color, added, cachePrefix }) => ({
    id, section, name, hook, about, tags, color, added, cachePrefix,
    url: `../${id}/`,
    icon: `../${id}/icons/icon-192.png`,
    cover: existsSync(join(root, 'home', 'covers', `${id}.svg`)) ? `./covers/${id}.svg` : null,
  })),
};
writeFileSync(join(home, 'catalog.js'), `export default ${JSON.stringify(catalog)};\n`);
const { files, build } = stamp(home, 'cabinet', apps.map((a) => `../${a.id}/icons/icon-192.png`));
console.log(`Built home: ${files} files, ${apps.length} apps, version ${build}`);
