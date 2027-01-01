// The words on each lesson page, for search. Parsing hundreds of pages takes
// seconds on a phone, so each file is read once and its words are kept on the
// device under the file's SHA. Change KEY if pageText() changes what it returns.

import { pageText } from './text.js';

const KEY = 'page-text-1';

export function pageTextCache(store, read = pageText) {
  let saved = {}; // sha -> words
  const unsaved = new Map(); // html -> words, for files without a SHA
  let changed = false;

  return {
    /** The words of one lesson, { html, sha? }. */
    of({ html, sha }) {
      let text = sha ? saved[sha] : unsaved.get(html);
      if (text !== undefined) return text;
      text = read(html);
      if (sha) {
        saved[sha] = text;
        changed = true;
      } else unsaved.set(html, text);
      return text;
    },
    async load() {
      saved = { ...(await store.getMeta(KEY)), ...saved };
    },
    /** Save what was read, dropping files that are no longer there. */
    async keep(lessons) {
      if (!changed) return;
      changed = false;
      await store.setMeta(KEY, Object.fromEntries(lessons.filter((l) => saved[l.sha] !== undefined).map((l) => [l.sha, saved[l.sha]])));
    },
  };
}
