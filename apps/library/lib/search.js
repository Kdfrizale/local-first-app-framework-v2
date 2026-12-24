// Offline search over widgets, lessons, sections and cards. Pure functions.

const STOP = new Set('a an and are as at be by for from how in is it me my of on or that the this to was what when where which with some something lesson widget about there had'.split(' '));

export const stem = (w) => (w.length > 4 && w.endsWith('ies') ? `${w.slice(0, -3)}y` : w.length > 4 ? w.replace(/(ing|ers|er|ed|es|s|e|ion)$/, '') : w.length > 3 ? w.replace(/s$/, '') : w);
export const words = (text) => String(text ?? '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').match(/[a-z0-9]+/g) ?? [];
const terms = (text) => words(text).map(stem);

/** docs: [{ type, lessonId, id, title, tags, text }] */
export function createIndex(docs) {
  const rows = docs.map((doc) => ({ doc, title: terms(doc.title), tags: terms((doc.tags ?? []).join(' ')), body: terms(doc.text) }));
  return (query) => {
    let wanted = words(query).filter((w) => !STOP.has(w));
    if (!wanted.length) wanted = words(query);
    wanted = wanted.map(stem);
    if (!wanted.length) return [];
    const hit = (list, term) => list.some((w) => w.startsWith(term));
    const scored = [];
    for (const row of rows) {
      let score = 0;
      let matched = 0;
      for (const term of wanted) {
        const s = (hit(row.title, term) ? 8 : 0) + (hit(row.tags, term) ? 4 : 0) + Math.min(3, row.body.filter((w) => w.startsWith(term)).length);
        if (s) matched++;
        score += s;
      }
      // People half remember: half the words matching is enough, more rank higher.
      if (matched >= Math.ceil(wanted.length / 2)) scored.push({ ...row.doc, score: score + matched * 10 });
    }
    return scored.sort((a, b) => b.score - a.score);
  };
}

export function snippet(text, query, size = 110) {
  const flat = String(text ?? '').replace(/\s+/g, ' ').trim();
  const lower = flat.toLowerCase();
  const term = words(query).filter((w) => !STOP.has(w)).map(stem).find((t) => lower.includes(t));
  const at = term ? Math.max(0, lower.indexOf(term) - 30) : 0;
  return `${at ? '…' : ''}${flat.slice(at, at + size)}${flat.length > at + size ? '…' : ''}`;
}
