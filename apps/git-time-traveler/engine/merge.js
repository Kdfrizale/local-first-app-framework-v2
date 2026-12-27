// Three-way merge of one file, ported from Git's xdiff/xmerge.c at the settings
// "git merge" uses: histogram diffs, conflict style "merge", level ZEALOUS.
import { diffLines, splitLines } from './diff.js';

const OPTS = { algorithm: 'histogram' };

export function mergeText(base, ours, theirs, ourLabel, theirLabel) {
  if (ours === theirs) return { text: ours, conflicts: 0 };
  const o = splitLines(base), a = splitLines(ours), b = splitLines(theirs);
  const s1 = diffLines(o, a, OPTS), s2 = diffLines(o, b, OPTS);
  if (!s1.length) return { text: theirs, conflicts: 0 };
  if (!s2.length) return { text: ours, conflicts: 0 };

  const regions = [];
  const append = (mode, i1, n1, i2, n2) => {
    const m = regions[regions.length - 1];
    if (m && (i1 <= m.i1 + m.n1 || i2 <= m.i2 + m.n2)) {
      if (mode !== m.mode) m.mode = 0;
      m.n1 = i1 + n1 - m.i1;
      m.n2 = i2 + n2 - m.i2;
    } else regions.push({ mode, i1, n1, i2, n2 });
  };
  // In these change lists i1/n1 are lines of the base, i2/n2 lines of one side.
  let x = 0, y = 0;
  while (x < s1.length && y < s2.length) {
    const c1 = s1[x], c2 = s2[y];
    if (c1.i1 + c1.n1 < c2.i1) {
      append(1, c1.i2, c1.n2, c2.i2 - c2.i1 + c1.i1, c1.n1);
      x++;
      continue;
    }
    if (c2.i1 + c2.n1 < c1.i1) {
      append(2, c1.i2 - c1.i1 + c2.i1, c2.n1, c2.i2, c2.n2);
      y++;
      continue;
    }
    const same = c1.i1 === c2.i1 && c1.n1 === c2.n1 && c1.n2 === c2.n2
      && a.slice(c1.i2, c1.i2 + c1.n2).join('') === b.slice(c2.i2, c2.i2 + c2.n2).join('');
    if (!same) {
      const off = c1.i1 - c2.i1;
      const ffo = off + c1.n1 - c2.n1;
      let i1 = c1.i2, i2 = c2.i2;
      if (off > 0) i1 -= off; else i2 += off;
      let n1 = c1.i2 + c1.n2 - i1, n2 = c2.i2 + c2.n2 - i2;
      if (ffo < 0) n1 -= ffo; else n2 += ffo;
      append(0, i1, n1, i2, n2);
    }
    const end1 = c1.i1 + c1.n1, end2 = c2.i1 + c2.n1;
    if (end1 >= end2) y++;
    if (end2 >= end1) x++;
  }
  for (; x < s1.length; x++) {
    const c = s1[x];
    append(1, c.i2, c.n2, c.i1 + b.length - o.length, c.n1);
  }
  for (; y < s2.length; y++) {
    const c = s2[y];
    append(2, c.i1 + a.length - o.length, c.n1, c.i2, c.n2);
  }

  // Narrow each conflict to the lines where the two sides actually differ.
  for (let k = 0; k < regions.length; k++) {
    const m = regions[k];
    if (m.mode !== 0 || !m.n1 || !m.n2) continue;
    const { i1, i2 } = m;
    const inner = diffLines(a.slice(i1, i1 + m.n1), b.slice(i2, i2 + m.n2), OPTS);
    if (!inner.length) { m.mode = 4; continue; }
    const parts = inner.map((c) => ({ mode: 0, i1: i1 + c.i1, n1: c.n1, i2: i2 + c.i2, n2: c.n2 }));
    regions.splice(k, 1, ...parts);
    k += parts.length - 1;
  }
  // Join conflicts that are three lines apart or closer.
  for (let k = 0; k + 1 < regions.length;) {
    const m = regions[k], n = regions[k + 1];
    if (m.mode !== 0 || n.mode !== 0 || n.i1 - (m.i1 + m.n1) > 3) k++;
    else {
      m.n1 = n.i1 + n.n1 - m.i1;
      m.n2 = n.i2 + n.n2 - m.i2;
      regions.splice(k + 1, 1);
    }
  }

  let text = '', at = 0, conflicts = 0;
  const closed = (s) => (s && !s.endsWith('\n') ? `${s}\n` : s);
  const take = (lines, from, to) => lines.slice(from, to).join('');
  for (const m of regions) {
    if (m.mode === 0) {
      conflicts++;
      text += take(a, at, m.i1);
      text += `<<<<<<< ${ourLabel}\n${closed(take(a, m.i1, m.i1 + m.n1))}=======\n${closed(take(b, m.i2, m.i2 + m.n2))}>>>>>>> ${theirLabel}\n`;
    } else if (m.mode & 3) {
      text += take(a, at, m.i1);
      if (m.mode & 1) text += take(a, m.i1, m.i1 + m.n1);
      if (m.mode & 2) text += take(b, m.i2, m.i2 + m.n2);
    } else continue;
    at = m.i1 + m.n1;
  }
  return { text: text + take(a, at, a.length), conflicts };
}
