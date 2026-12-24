// This app used to live at /library/ and keep its things under that name. Bring
// along what that version stored on this device: the GitHub connection, progress,
// notes and the offline copy of the lessons. The old storage is only read.

import { openDatabase, request, transaction } from './db.js';

const OLD = 'library';

/** Lesson paths in the offline copy move with the folder. */
export const renamed = (files) => ({
  ...files,
  tree: null,
  entries: Object.fromEntries(Object.entries(files.entries ?? {}).map(([path, file]) => [path.replace(/^library\//, 'lessons/'), file])),
});

/** Safe on every start: records merge, and the connection is copied only once. */
export async function carryOver(store) {
  if (store.temporary || !indexedDB.databases) return;
  if (!(await indexedDB.databases()).some((d) => d.name === `lf-${OLD}`)) return;
  const db = await openDatabase(`lf-${OLD}`);
  try {
    const rows = await transaction(db, ['records'], 'readonly', (s) => request(s.records.getAll()));
    if (rows.length) await store.importData({ app: store.config.id, schema: 1, records: rows.map(({ c, id, f }) => ({ c, id, f })) });
    if (await store.getMeta('carried')) return;
    const [settings, files] = await transaction(db, ['meta'], 'readonly', (s) => Promise.all([request(s.meta.get('settings')), request(s.meta.get('files'))]));
    if (settings && !(await store.getMeta('settings'))) await store.setMeta('settings', settings);
    if (files && !(await store.getMeta('files'))) await store.setMeta('files', renamed(files));
    await store.setMeta('carried', true);
  } finally {
    db.close();
  }
}
