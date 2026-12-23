// Assembles each app into dist/<name>/ (framework plus the app's own files) and
// stamps its service worker with a hash of the content, so every change ships as
// a new version with nothing to remember.
import { createHash } from 'node:crypto';
import { cpSync, existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const dist = process.argv[2] ?? join(root, 'dist');

const filesIn = (dir) =>
  readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile() && !e.name.startsWith('.'))
    .map((e) => relative(dir, join(e.parentPath, e.name)).replaceAll('\\', '/'))
    .sort();

// An app's id names its folder in the data repository, its database on the device
// and its offline cache. Two apps with one id would overwrite each other, so check
// them all before touching dist/.
const apps = [];
for (const name of readdirSync(join(root, 'apps'))) {
  const source = join(root, 'apps', name);
  if (!existsSync(join(source, 'app.config.js'))) continue;
  const appId = (await import(pathToFileURL(join(source, 'app.config.js')))).default.id;
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(appId ?? '')) {
    throw new Error(`apps/${name}: the id "${appId}" must be lowercase letters, numbers and dashes.`);
  }
  const twin = apps.find((app) => app.appId === appId);
  if (twin) throw new Error(`apps/${twin.name} and apps/${name} both use the id "${appId}". Every app needs its own.`);
  apps.push({ name, source, appId });
}

rmSync(dist, { recursive: true, force: true });
cpSync(join(root, 'site'), dist, { recursive: true });

for (const { name, source, appId } of apps) {
  const out = join(dist, name);
  cpSync(join(root, 'framework'), out, { recursive: true });
  cpSync(source, out, { recursive: true });

  const files = filesIn(out).filter((f) => f !== 'sw.js' && !f.endsWith('LICENSE'));
  const hash = createHash('sha256');
  for (const file of [...files, 'sw.js']) hash.update(file).update(readFileSync(join(out, file)));
  const build = hash.digest('hex').slice(0, 12);

  const sw = readFileSync(join(out, 'sw.js'), 'utf8')
    .replace("'__APP__'", JSON.stringify(appId))
    .replace("'__BUILD__'", JSON.stringify(build))
    .replace('__FILES__', JSON.stringify(['./', ...files.map((f) => `./${f}`)]));
  writeFileSync(join(out, 'sw.js'), sw);
  console.log(`Built ${name}: ${files.length} files, version ${build}`);
}
