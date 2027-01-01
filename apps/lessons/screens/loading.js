// Bringing lesson files into the app: from the device's offline copy at start,
// and from the data repository after each sync.

import { cached, lastChecked, pullLessons, shownEntries } from '../lib/files.js';
import { createGitHub } from '../lib/github.js';
import { useFiles } from '../lib/library.js';
import { readResolved } from '../lib/marks.js';
import { forgetIndex, warmSearch } from './search.js';
import { connection, go, provide, redraw, render, store } from './shared.js';

let loadedAt = null;

export async function loadLessons() {
  const cache = await cached(store);
  useFiles(shownEntries(cache));
  provide({ resolved: readResolved(cache.resolved?.text) });
  loadedAt = cache.checked;
  forgetIndex();
  warmSearch();
}

let pulling = null;
/** Look for new lesson files in what the last sync saw. */
export function pull(force = false) {
  pulling ??= (async () => {
    const changes = await pullLessons(store, createGitHub, { force });
    const settings = await store.getMeta('settings');
    const moved = settings?.repo !== connection?.repo;
    provide({ connection: settings ? { repo: settings.repo } : null });
    const checked = await lastChecked(store);
    if (checked && checked !== loadedAt) {
      await loadLessons();
      redraw();
    } else if (moved) redraw();
    return changes;
  })().finally(() => (pulling = null));
  return pulling;
}

/** From the "new lesson" message: the list by date, newest at the top. */
export function showNewest() {
  if (location.hash === '#/dates') render();
  else go('#/dates');
}
