// Lesson files. They live in lessons/lessons/ in your private data repository
// (put there by you or an AI agent). The app keeps a copy on the device so it
// works offline, and only ever reads them: your progress is stored separately.

import { RESOLVED } from './marks.js';

export const FOLDER = 'lessons/lessons/';
const KEY = 'files';
// A few bytes saying what the offline copy holds, so that asking "anything new?"
// after each sync does not read megabytes of lessons.
const STAMP = 'files-stamp';
const LESSON = /\.html?$/i;

export async function cached(store) {
  return { repo: null, tree: null, entries: {}, resolved: null, sample: null, checked: 0, ...(await store.getMeta(KEY)) };
}

/** When the offline copy last changed, if it came from a sync. */
export const lastChecked = async (store) => (await store.getMeta(STAMP))?.checked;
const stamp = (store, { repo, tree, checked }) => store.setMeta(STAMP, { repo, tree, checked });

/** What to show: the synced files, or the sample lesson while there are none. */
export const shownEntries = (cache) =>
  Object.keys(cache.entries).length ? cache.entries : cache.sample ? { sample: { html: cache.sample } } : {};

/** Keep files that did not come from GitHub: the sample, or a preview's lessons. */
export async function keepLocal(store, changes) {
  await store.setMeta(KEY, { ...(await cached(store)), ...changes });
}

/**
 * After a sync: copy new and changed lesson files down, drop removed ones.
 * Returns { added, updated, removed }, or null when there was nothing to look at.
 */
export async function pullLessons(store, makeClient, { force = false } = {}) {
  const settings = await store.getMeta('settings');
  const sync = await store.getMeta('sync');
  if (!settings || !sync?.tree || sync.repo !== settings.repo) return null;
  const held = await store.getMeta(STAMP);
  if (!force && held?.repo === settings.repo && held.tree === sync.tree) return null;
  const have = await cached(store);
  const same = have.repo === settings.repo;
  if (same && have.tree === sync.tree && !force) {
    await stamp(store, have); // a copy saved before there were stamps
    return null;
  }

  const gh = makeClient(settings);
  const tree = await gh.listTree(sync.tree);
  const listed = tree.filter((f) => f.path.startsWith(FOLDER) && LESSON.test(f.path));
  // What an AI agent says it did about your flags (see lib/marks.js).
  const done = tree.find((f) => f.path === RESOLVED);
  let resolved = null;
  if (done) resolved = same && have.resolved?.sha === done.sha ? have.resolved : { sha: done.sha, text: await gh.getBlob(done.sha) };
  const old = same ? have.entries : {};
  // Note when a file first turns up, for a lesson that does not say its date.
  // Not on the first download, when everything arrives at once.
  const arrived = (path) => old[path]?.seen ?? (same && have.checked && !old[path] ? Date.now() : undefined);
  const entries = {};
  const wanted = [];
  for (const file of listed) {
    if (old[file.path]?.sha === file.sha) entries[file.path] = old[file.path];
    else wanted.push(file);
  }
  for (let at = 0; at < wanted.length; at += 4) {
    const group = wanted.slice(at, at + 4);
    const texts = await Promise.all(group.map((f) => gh.getBlob(f.sha)));
    group.forEach((f, i) => {
      const seen = arrived(f.path);
      entries[f.path] = { sha: f.sha, html: texts[i], ...(seen && { seen }) };
    });
  }
  const next = { ...have, repo: settings.repo, tree: sync.tree, entries, resolved, checked: Date.now() };
  await store.setMeta(KEY, next);
  await stamp(store, next);
  return {
    added: wanted.filter((f) => !old[f.path]).length,
    updated: wanted.filter((f) => old[f.path]).length,
    removed: Object.keys(old).filter((path) => !entries[path]).length,
  };
}
