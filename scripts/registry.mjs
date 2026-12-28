// apps.json is the one list of apps. This reads it, compares it with the folders
// on disk and says what is wrong. The build and the tests both stop on any problem.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const folders = (root, dir) => (existsSync(join(root, dir))
  ? readdirSync(join(root, dir)).filter((n) => !n.startsWith('.') && statSync(join(root, dir, n)).isDirectory()).map((n) => `${dir}/${n}`)
  : []);

// Framework files the build hands to apps, so no app folder needs a copy.
export const SHARED = ['base.css', 'lib/ui.js'];

export function readRegistry(root) {
  const registry = JSON.parse(readFileSync(join(root, 'apps.json'), 'utf8'));
  const problems = [];
  const notApps = new Set(registry.notApps ?? []);
  // Everything in apps/ is an app. In site/, so is any folder with a page of its own.
  const onDisk = [
    ...folders(root, 'apps'),
    ...folders(root, 'site').filter((f) => existsSync(join(root, f, 'index.html'))),
  ].filter((f) => !notApps.has(f));

  const sections = new Set(registry.sections.map((s) => s.id));
  const apps = [];
  for (const entry of registry.apps) {
    const { id } = entry;
    const bad = (why) => problems.push(`apps.json "${id}": ${why}`);
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(id ?? '')) { bad('the id must be lowercase letters, numbers and dashes'); continue; }
    if (id === 'home') { bad('"home" is the library itself'); continue; }
    if (apps.some((a) => a.id === id)) { bad('is listed twice'); continue; }
    if (!sections.has(entry.section)) bad(`section must be one of ${[...sections].join(', ')}`);
    for (const field of ['hook', 'about']) if (!entry[field]?.trim()) bad(`needs "${field}"`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(entry.added ?? '')) bad('needs "added" as YYYY-MM-DD');
    if (!/^#[0-9a-f]{6}$/i.test(entry.color ?? '')) bad('needs "color" as #rrggbb');

    const dirs = [`apps/${id}`, `site/${id}`].filter((d) => onDisk.includes(d));
    if (dirs.length !== 1) { bad(dirs.length ? 'exists in both apps/ and site/' : `there is no apps/${id} or site/${id} folder`); continue; }
    const dir = dirs[0];
    const path = join(root, dir);
    for (const file of ['index.html', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png']) {
      if (!existsSync(join(path, file))) bad(`${dir}/${file} is missing`);
    }
    // An exact copy would quietly stop following the shared file. A changed one is the app's own.
    for (const file of SHARED) {
      const shared = join(root, 'framework', file);
      if (existsSync(join(path, file)) && existsSync(shared) && readFileSync(join(path, file)).equals(readFileSync(shared))) {
        bad(`${dir}/${file} is a copy of framework/${file}: delete it, the build adds it`);
      }
    }
    let manifest = {};
    try { manifest = JSON.parse(readFileSync(join(path, 'manifest.webmanifest'), 'utf8')); } catch { bad(`${dir}/manifest.webmanifest does not parse`); }
    // An "id" is resolved against the site's root, so "./" gives every app the same
    // identity. Without one, the browser uses start_url, which is different per app.
    if ('id' in manifest) bad(`${dir}/manifest.webmanifest must not set "id"`);
    // Each app stays inside its own folder, or installing one would swallow another.
    if (manifest.scope !== './' || manifest.start_url !== './') bad(`${dir}/manifest.webmanifest needs "scope" and "start_url" of "./"`);
    // Every app offers sync: its own, or the shared one through sync.config.js.
    const ownSync = readdirSync(path).filter((f) => f.endsWith('.js'))
      .some((f) => readFileSync(join(path, f), 'utf8').includes('mountSyncUI('));
    if (!ownSync && !existsSync(join(path, 'sync.config.js'))) bad(`${dir} has no sync setting: add a sync.config.js (see CLAUDE.md)`);
    apps.push({ ...entry, dir, framework: existsSync(join(path, 'app.config.js')), name: manifest.short_name ?? manifest.name ?? id });
  }
  for (const dir of onDisk) {
    if (!registry.apps.some((a) => dir.endsWith(`/${a.id}`))) {
      problems.push(`${dir} is not in apps.json. Add it so the library can show it (see CLAUDE.md).`);
    }
  }
  return { registry, apps, problems };
}
