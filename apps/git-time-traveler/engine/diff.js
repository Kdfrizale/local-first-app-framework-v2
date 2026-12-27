// Line diffs, ported from Git's xdiff: Myers (with its record clean-up),
// histogram, and the pass that slides change groups into Git's preferred place.

export const splitLines = (text) => text.match(/[^\n]*\n|[^\n]+$/g) ?? [];

// ---------------------------------------------------------------- Myers
const bogosqrt = (n) => { let i = 1; for (; n > 0; n >>= 2) i <<= 1; return i; };

function cleanMultiMatch(dis, i, s, e) {
  let rdis0 = 0, rpdis0 = 1, rdis1 = 0, rpdis1 = 1, r;
  if (i - s > 100) s = i - 100;
  if (e - i > 100) e = i + 100;
  for (r = 1; i - r >= s; r++) {
    if (!dis[i - r]) rdis0++;
    else if (dis[i - r] === 2) rpdis0++;
    else break;
  }
  if (rdis0 === 0) return false;
  for (r = 1; i + r <= e; r++) {
    if (!dis[i + r]) rdis1++;
    else if (dis[i + r] === 2) rpdis1++;
    else break;
  }
  if (rdis1 === 0) return false;
  rdis1 += rdis0;
  rpdis1 += rpdis0;
  return rpdis1 * 4 < rpdis1 + rdis1;
}

/** Myers over a[off1,lim1) and b[off2,lim2), marking changed lines. */
function myersRange(a, b, chgA, chgB, off1, lim1, off2, lim2) {
  // Trim the ends, then throw out lines that cannot match, as xdiff does.
  let s = 0;
  const n1 = lim1 - off1, n2 = lim2 - off2;
  while (s < n1 && s < n2 && a[off1 + s] === b[off2 + s]) s++;
  let e = 0;
  while (e < n1 - s && e < n2 - s && a[lim1 - 1 - e] === b[lim2 - 1 - e]) e++;
  const count = (arr, from, to) => {
    const m = new Map();
    for (let i = from; i < to; i++) m.set(arr[i], (m.get(arr[i]) ?? 0) + 1);
    return m;
  };
  const inA = count(a, off1, lim1), inB = count(b, off2, lim2);
  const reduce = (arr, off, lim, other, chg) => {
    const mlim = Math.min(bogosqrt(lim - off), 1024);
    const dis = [];
    for (let i = off + s; i < lim - e; i++) {
      const nm = other.get(arr[i]) ?? 0;
      dis[i] = nm === 0 ? 0 : nm >= mlim ? 2 : 1;
    }
    const ha = [], idx = [];
    for (let i = off + s; i < lim - e; i++) {
      if (dis[i] === 1 || (dis[i] === 2 && !cleanMultiMatch(dis, i, off + s, lim - e - 1))) {
        ha.push(arr[i]);
        idx.push(i);
      } else chg[i] = 1;
    }
    return { ha, idx };
  };
  const ra = reduce(a, off1, lim1, inB, chgA);
  const rb = reduce(b, off2, lim2, inA, chgB);
  const ha1 = ra.ha, ha2 = rb.ha;
  const size = ha1.length + ha2.length + 4;
  const kf = new Array(2 * size + 2), kb = new Array(2 * size + 2);
  const base = size;

  function split(o1, l1, o2, l2) {
    const dmin = o1 - l2, dmax = l1 - o2, fmid = o1 - o2, bmid = l1 - l2;
    const odd = (fmid - bmid) & 1;
    let fmin = fmid, fmax = fmid, bmin = bmid, bmax = bmid;
    kf[base + fmid] = o1;
    kb[base + bmid] = l1;
    for (;;) {
      if (fmin > dmin) kf[base + --fmin - 1] = -1; else ++fmin;
      if (fmax < dmax) kf[base + ++fmax + 1] = -1; else --fmax;
      for (let d = fmax; d >= fmin; d -= 2) {
        let i1 = kf[base + d - 1] >= kf[base + d + 1] ? kf[base + d - 1] + 1 : kf[base + d + 1];
        let i2 = i1 - d;
        while (i1 < l1 && i2 < l2 && ha1[i1] === ha2[i2]) { i1++; i2++; }
        kf[base + d] = i1;
        if (odd && bmin <= d && d <= bmax && kb[base + d] <= i1) return [i1, i2];
      }
      if (bmin > dmin) kb[base + --bmin - 1] = Infinity; else ++bmin;
      if (bmax < dmax) kb[base + ++bmax + 1] = Infinity; else --bmax;
      for (let d = bmax; d >= bmin; d -= 2) {
        let i1 = kb[base + d - 1] < kb[base + d + 1] ? kb[base + d - 1] : kb[base + d + 1] - 1;
        let i2 = i1 - d;
        while (i1 > o1 && i2 > o2 && ha1[i1 - 1] === ha2[i2 - 1]) { i1--; i2--; }
        kb[base + d] = i1;
        if (!odd && fmin <= d && d <= fmax && i1 <= kf[base + d]) return [i1, i2];
      }
    }
  }

  (function cmp(o1, l1, o2, l2) {
    while (o1 < l1 && o2 < l2 && ha1[o1] === ha2[o2]) { o1++; o2++; }
    while (o1 < l1 && o2 < l2 && ha1[l1 - 1] === ha2[l2 - 1]) { l1--; l2--; }
    if (o1 === l1) for (; o2 < l2; o2++) chgB[rb.idx[o2]] = 1;
    else if (o2 === l2) for (; o1 < l1; o1++) chgA[ra.idx[o1]] = 1;
    else {
      const [i1, i2] = split(o1, l1, o2, l2);
      cmp(o1, i1, o2, i2);
      cmp(i1, l1, i2, l2);
    }
  })(0, ha1.length, 0, ha2.length);
}

// ---------------------------------------------------------------- histogram
function histogramRange(a, b, chgA, chgB, off1, lim1, off2, lim2) {
  for (;;) {
    const n1 = lim1 - off1, n2 = lim2 - off2;
    if (n1 <= 0 && n2 <= 0) return;
    if (n1 <= 0) { for (let i = off2; i < lim2; i++) chgB[i] = 1; return; }
    if (n2 <= 0) { for (let i = off1; i < lim1; i++) chgA[i] = 1; return; }
    const table = new Map(), next = new Map(), recOf = new Map();
    for (let p = lim1 - 1; p >= off1; p--) {
      let rec = table.get(a[p]);
      if (rec) { next.set(p, rec.ptr); rec.ptr = p; rec.cnt++; }
      else { rec = { ptr: p, cnt: 1 }; table.set(a[p], rec); }
      recOf.set(p, rec);
    }
    const cntOf = (p) => recOf.get(p).cnt;
    let best = 65, common = false, lcs = null;
    for (let bp = off2; bp < lim2;) {
      let bNext = bp + 1;
      const rec = table.get(b[bp]);
      if (rec) {
        if (rec.cnt > best) common = true;
        else {
          common = true;
          let as = rec.ptr;
          for (;;) {
            let np = next.get(as);
            let bs = bp, ae = as, be = bs, rc = rec.cnt;
            while (off1 < as && off2 < bs && a[as - 1] === b[bs - 1]) {
              as--; bs--;
              if (1 < rc) rc = Math.min(rc, cntOf(as));
            }
            while (ae < lim1 - 1 && be < lim2 - 1 && a[ae + 1] === b[be + 1]) {
              ae++; be++;
              if (1 < rc) rc = Math.min(rc, cntOf(ae));
            }
            if (bNext <= be) bNext = be + 1;
            if (!lcs || lcs.e1 - lcs.b1 < ae - as || rc < best) {
              lcs = { b1: as, b2: bs, e1: ae, e2: be };
              best = rc;
            }
            while (np !== undefined && np <= ae) np = next.get(np);
            if (np === undefined) break;
            as = np;
          }
        }
      }
      bp = bNext;
    }
    if (common && best > 64) return myersRange(a, b, chgA, chgB, off1, lim1, off2, lim2);
    if (!lcs) {
      for (let i = off1; i < lim1; i++) chgA[i] = 1;
      for (let i = off2; i < lim2; i++) chgB[i] = 1;
      return;
    }
    histogramRange(a, b, chgA, chgB, off1, lcs.b1, off2, lcs.b2);
    off1 = lcs.e1 + 1;
    off2 = lcs.e2 + 1;
  }
}

// ---------------------------------------------------------------- compaction
function indentOf(line) {
  let ret = 0;
  for (const c of line) {
    if (c === ' ') ret += 1;
    else if (c === '\t') ret += 8 - (ret % 8);
    else if (c === '\n' || c === '\r' || c === '\f' || c === '\v') continue;
    else return ret;
    if (ret >= 200) return 200;
  }
  return -1;
}

function measure(lines, split) {
  const m = { eof: split >= lines.length, indent: -1, preBlank: 0, preIndent: -1, postBlank: 0, postIndent: -1 };
  if (!m.eof) m.indent = indentOf(lines[split]);
  for (let i = split - 1; i >= 0; i--) {
    m.preIndent = indentOf(lines[i]);
    if (m.preIndent !== -1) break;
    if (++m.preBlank === 20) { m.preIndent = 0; break; }
  }
  for (let i = split + 1; i < lines.length; i++) {
    m.postIndent = indentOf(lines[i]);
    if (m.postIndent !== -1) break;
    if (++m.postBlank === 20) { m.postIndent = 0; break; }
  }
  return m;
}

function addScore(m, s) {
  if (m.preIndent === -1 && m.preBlank === 0) s.penalty += 1;
  if (m.eof) s.penalty += 21;
  const post = m.indent === -1 ? 1 + m.postBlank : 0;
  const total = m.preBlank + post;
  s.penalty += -30 * total + 6 * post;
  const indent = m.indent !== -1 ? m.indent : m.postIndent;
  const blanks = total !== 0;
  s.indent += indent;
  if (indent === -1 || m.preIndent === -1) return;
  if (indent > m.preIndent) s.penalty += blanks ? 10 : -4;
  else if (indent < m.preIndent) {
    if (m.postIndent !== -1 && m.postIndent > indent) s.penalty += blanks ? 17 : 24;
    else s.penalty += blanks ? 17 : 23;
  }
}

function compact(lines, chg, other, indentHeuristic) {
  const n = lines.length, on = other.lines.length, oc = other.chg;
  const g = { start: 0, end: 0 }, go = { start: 0, end: 0 };
  while (chg[g.end] === 1) g.end++;
  while (oc[go.end] === 1) go.end++;
  const next = (grp, c, len) => {
    if (grp.end === len) return false;
    grp.start = grp.end + 1;
    for (grp.end = grp.start; c[grp.end] === 1; grp.end++);
    return true;
  };
  const prev = (grp, c) => {
    if (grp.start === 0) return false;
    grp.end = grp.start - 1;
    for (grp.start = grp.end; c[grp.start - 1] === 1; grp.start--);
    return true;
  };
  const down = () => {
    if (g.end < n && lines[g.start] === lines[g.end]) {
      chg[g.start++] = 0;
      chg[g.end++] = 1;
      while (chg[g.end] === 1) g.end++;
      return true;
    }
    return false;
  };
  const up = () => {
    if (g.start > 0 && lines[g.start - 1] === lines[g.end - 1]) {
      chg[--g.start] = 1;
      chg[--g.end] = 0;
      while (chg[g.start - 1] === 1) g.start--;
      return true;
    }
    return false;
  };
  for (;;) {
    if (g.end !== g.start) {
      let size, earliest, matching;
      do {
        size = g.end - g.start;
        matching = -1;
        while (up()) prev(go, oc);
        earliest = g.end;
        if (go.end > go.start) matching = g.end;
        while (down()) {
          next(go, oc, on);
          if (go.end > go.start) matching = g.end;
        }
      } while (size !== g.end - g.start);
      if (g.end === earliest) { /* cannot move */ }
      else if (matching !== -1) {
        while (go.end === go.start) { up(); prev(go, oc); }
      } else if (indentHeuristic) {
        let shift = Math.max(earliest, g.end - size - 1, g.end - 100);
        let bestShift = -1, best;
        for (; shift <= g.end; shift++) {
          const s = { indent: 0, penalty: 0 };
          addScore(measure(lines, shift), s);
          addScore(measure(lines, shift - size), s);
          if (bestShift === -1 || 60 * Math.sign(s.indent - best.indent) + (s.penalty - best.penalty) <= 0) {
            best = s;
            bestShift = shift;
          }
        }
        while (g.end > bestShift) { up(); prev(go, oc); }
      }
    }
    if (!next(g, chg, n)) break;
    next(go, oc, on);
  }
}

/** The changes from a to b: [{i1, n1, i2, n2}] in line numbers from 0. */
export function diffLines(a, b, { algorithm = 'myers', indentHeuristic = false } = {}) {
  const chgA = new Array(a.length).fill(0), chgB = new Array(b.length).fill(0);
  (algorithm === 'histogram' ? histogramRange : myersRange)(a, b, chgA, chgB, 0, a.length, 0, b.length);
  compact(a, chgA, { lines: b, chg: chgB }, indentHeuristic);
  compact(b, chgB, { lines: a, chg: chgA }, indentHeuristic);
  const out = [];
  for (let i = 0, j = 0; i < a.length || j < b.length;) {
    if (chgA[i] === 1 || chgB[j] === 1) {
      const i1 = i, i2 = j;
      while (chgA[i] === 1) i++;
      while (chgB[j] === 1) j++;
      out.push({ i1, n1: i - i1, i2, n2: j - i2 });
    } else { i++; j++; }
  }
  return out;
}

const funcLine = (lines, before) => {
  for (let i = before; i >= 0; i--) {
    if (/^[A-Za-z_$]/.test(lines[i])) return lines[i].slice(0, 80).replace(/\s+$/, '');
  }
  return '';
};

/** The "@@" hunks Git prints between two versions of a file. */
export function hunks(before, after, context = 3) {
  const a = splitLines(before), b = splitLines(after);
  const changes = diffLines(a, b, { indentHeuristic: true });
  const out = [];
  const line = (mark, text) => mark + (text.endsWith('\n') ? text : `${text}\n\\ No newline at end of file\n`);
  for (let k = 0; k < changes.length;) {
    let last = k;
    while (last + 1 < changes.length && changes[last + 1].i1 - (changes[last].i1 + changes[last].n1) <= 2 * context) last++;
    const first = changes[k], end = changes[last];
    const s1 = Math.max(first.i1 - context, 0), s2 = Math.max(first.i2 - context, 0);
    const trail = Math.min(context, a.length - (end.i1 + end.n1), b.length - (end.i2 + end.n2));
    const e1 = end.i1 + end.n1 + trail, e2 = end.i2 + end.n2 + trail;
    const range = (s, len) => `${len ? s + 1 : s}${len === 1 ? '' : `,${len}`}`;
    const func = funcLine(a, s1 - 1);
    let text = `@@ -${range(s1, e1 - s1)} +${range(s2, e2 - s2)} @@${func ? ` ${func}` : ''}\n`;
    let i = s1;
    for (let c = k; c <= last; c++) {
      const ch = changes[c];
      for (; i < ch.i1; i++) text += line(' ', a[i]);
      for (let x = ch.i1; x < ch.i1 + ch.n1; x++) text += line('-', a[x]);
      for (let x = ch.i2; x < ch.i2 + ch.n2; x++) text += line('+', b[x]);
      i = ch.i1 + ch.n1;
    }
    for (; i < e1; i++) text += line(' ', a[i]);
    out.push(text);
    k = last + 1;
  }
  return out.join('');
}
