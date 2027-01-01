// Lessons that point at each other: the manifest's "related" list, and the
// lessons a page mentions with <span data-lesson="id">. Pure functions.

const MENTION = /<[a-z][^<>]*\sdata-lesson="([a-z0-9-]+)"/g;

/** Ids this lesson names in its page. */
export const mentioned = (html) => [...new Set([...String(html).matchAll(MENTION)].map((m) => m[1]))];

const listed = (manifest) => (Array.isArray(manifest.related) ? manifest.related.filter((x) => typeof x === 'string') : []);

/** Every id a lesson points at, listed or mentioned. */
export const pointsAt = ({ manifest, html }) => [...new Set([...listed(manifest), ...mentioned(html)])].filter((id) => id !== manifest.id);
// Every lesson page asks for every lesson's links, so each file is read once.
const known = new WeakMap(); // manifest -> { html, ids }
function linksFrom(l) {
  let found = known.get(l.manifest);
  if (found?.html !== l.html) known.set(l.manifest, (found = { html: l.html, ids: pointsAt(l) }));
  return found.ids;
}

/**
 * Related lessons by id: what each one lists first, then what it mentions, then
 * the lessons that point back at it. Ids with no lesson are left out.
 * `all` is [{ id, manifest, html }].
 */
export function relatedTo(all) {
  const out = new Map(all.map((l) => [l.id, [...linksFrom(l)]]));
  for (const l of all) {
    for (const id of linksFrom(l)) {
      const back = out.get(id);
      if (back && !back.includes(l.id)) back.push(l.id);
    }
  }
  for (const [id, list] of out) out.set(id, list.filter((x) => out.has(x)));
  return out;
}

/** Links that go nowhere, when every lesson is checked together. [{ id, message }] */
export function brokenLinks(all) {
  const known = new Set(all.map((l) => l.manifest.id));
  return all.flatMap((l) => pointsAt(l).filter((id) => !known.has(id)).map((id) => ({ id: l.manifest.id, message: `Links to "${id}", but no lesson has that id.` })));
}
