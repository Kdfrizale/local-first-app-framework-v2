// What a lesson shows at a glance: the "glance" block of its manifest, and the
// subject it is filed under. Pure functions, used by the app and the checker.
// glanceOf() never throws on odd input: a lesson still opens if the block is
// missing or half written.

export const PICTURES = ['bars', 'flow', 'fan', 'loop', 'stack', 'grid', 'table', 'moves'];

const text = (v) => (typeof v === 'string' && v.trim() ? v.trim() : typeof v === 'number' ? String(v) : '');
const list = (v) => (Array.isArray(v) ? v : []);
const texts = (v) => list(v).map(text).filter(Boolean);
const pairs = (v, a, b) => list(v).map((x) => ({ [a]: text(x?.[a]), [b]: text(x?.[b]) })).filter((x) => x[a]);

/** The shelf a lesson sits on. Courses are the numbered series inside one. */
export const subjectOf = (manifest) => text(manifest.subject) || text(manifest.course);

function pictureOf(p) {
  if (!p || !PICTURES.includes(p.type)) return null;
  const base = { type: p.type, title: text(p.title), note: text(p.note) };
  const full = {
    bars: () => ({ rows: list(p.rows).map((r) => ({ label: text(r?.label), value: Number(r?.value), show: text(r?.show) || text(r?.value) })).filter((r) => r.label && Number.isFinite(r.value) && r.value >= 0) }),
    flow: () => ({ nodes: pairs(p.nodes, 'label', 'note') }),
    fan: () => ({ from: text(p.from), to: texts(p.to) }),
    loop: () => ({ steps: texts(p.steps) }),
    stack: () => ({ layers: pairs(p.layers, 'label', 'note') }),
    grid: () => ({ cells: pairs(p.cells, 'label', 'note') }),
    table: () => ({ head: texts(p.head), rows: list(p.rows).map(texts).filter((r) => r.length) }),
    moves: () => ({ rows: pairs(p.rows, 'label', 'moves').filter((r) => r.moves) }),
  }[p.type]();
  const items = full.rows ?? full.nodes ?? full.to ?? full.steps ?? full.layers ?? full.cells;
  if (!items.length || (p.type === 'loop' && items.length !== 4)) return null;
  return { ...base, ...full };
}

export function glanceOf(manifest) {
  const g = manifest.glance ?? {};
  const widgets = new Set(list(manifest.widgets).map((w) => w.id));
  const parts = list(g.parts).map((p) => ({ title: text(p?.title), gist: text(p?.gist), points: texts(p?.points), widgets: texts(p?.widgets).filter((id) => widgets.has(id)) })).filter((p) => p.title);
  const placed = new Set(parts.flatMap((p) => p.widgets));
  return {
    idea: text(g.idea) || text(manifest.summary),
    topics: texts(g.topics).slice(0, 5),
    stats: pairs(g.stats, 'value', 'label').slice(0, 4),
    footnote: text(g.footnote),
    warning: text(g.warning),
    picture: pictureOf(g.picture),
    parts,
    examples: list(g.examples).map((e) => ({ who: text(e?.who), what: text(e?.what), result: text(e?.result) })).filter((e) => e.who && e.what),
    /** Widgets no part mentions, so the screen can still offer them. */
    loose: [...widgets].filter((id) => !placed.has(id)),
  };
}

/** What an author still has to write, and what is too long to be read at a glance. */
export function checkGlance(manifest) {
  const missing = [];
  const long = [];
  if (!text(manifest.subject)) missing.push('"subject" is missing: the shelf this lesson sits on, like "Geography".');
  const g = manifest.glance;
  if (!g) return { missing: [...missing, '"glance" is missing: the idea, topics, stats and parts the app shows.'], long };
  const seen = glanceOf(manifest);
  const max = (value, size, name) => value.length > size && long.push(`${name} is ${value.length} characters; keep it to ${size}.`);
  if (!text(g.idea)) missing.push('"glance.idea" is missing: the lesson in one sentence.');
  max(text(g.idea), 160, '"glance.idea"');
  if (seen.topics.length < 2) missing.push('"glance.topics" needs 2 to 5 short names.');
  seen.topics.forEach((t) => max(t, 28, `Topic "${t}"`));
  if (!seen.stats.length || seen.stats.some((s) => !s.label)) missing.push('"glance.stats" needs 1 to 4 entries, each with a "value" and a "label".');
  seen.stats.forEach((s) => { max(s.value, 12, `Stat value "${s.value}"`); max(s.label, 70, `The label of stat "${s.value}"`); });
  if (!seen.parts.length) missing.push('"glance.parts" is missing: what is inside, a part at a time.');
  for (const p of seen.parts) {
    if (!p.gist) missing.push(`Part "${p.title}" needs a "gist".`);
    max(p.title, 45, `Part title "${p.title}"`);
    max(p.gist, 120, `The gist of "${p.title}"`);
    if (p.points.length > 5) long.push(`Part "${p.title}" has ${p.points.length} points; keep it to 5.`);
    p.points.forEach((x) => max(x, 220, `A point in "${p.title}"`));
  }
  const known = new Set(list(manifest.widgets).map((w) => w.id));
  for (const p of list(g.parts)) for (const id of texts(p?.widgets)) if (!known.has(id)) missing.push(`Part "${text(p.title)}" points to unknown widget "${id}".`);
  if (seen.parts.length) for (const id of seen.loose) missing.push(`Widget "${id}" is not in any part's "widgets".`);
  if (g.picture && !seen.picture) missing.push(`"glance.picture" cannot be drawn. "type" is one of ${PICTURES.join(', ')}; see the format notes for its fields.`);
  return { missing, long };
}
