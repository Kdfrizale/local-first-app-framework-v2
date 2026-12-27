// The commit graph: newest at the top, one row per commit, labels on the row
// they point to. A preview marks what would be new, moved or left behind.
import { h, svg } from './dom.js';
import { layout } from '../game/model.js';
import { short, subjectOf, walk } from '../engine/repo.js';

const ROW = 46, GAP = 16, PAD = 12;
const x = (lane) => PAD + lane * GAP;
const y = (row) => row * ROW + ROW / 2;

/** While bisecting: which commits are still suspects, and what has been ruled out. */
export function bisectMarks(repo) {
  const b = repo.state.bisect;
  if (!b?.bad || !b.good.length) return null;
  const cleared = new Set(walk(repo, b.good));
  const suspects = new Set(walk(repo, [b.bad], b.good));
  return {
    left: suspects.size,
    mark: (sha) => (sha === b.bad ? ['suspect', 'bad'] : b.good.includes(sha) ? ['cleared', 'good'] : suspects.has(sha) ? ['suspect', 'suspect']
      : cleared.has(sha) ? ['cleared', 'ruled out'] : ['cleared', 'ruled out']),
  };
}

export function drawGraph(repo, { ghosts, onCommit, onRef, before, preview = false } = {}) {
  const g = layout(repo, { ghosts: ghosts || !!before });
  const old = before && layout(before, { ghosts: true });
  const oldLabels = new Map(old ? [...old.labels].flatMap(([sha, list]) => list.map((l) => [`${l.kind === 'head' ? 'branch' : l.kind}:${l.name}`, sha])) : []);
  const wasLive = new Set(before ? layout(before).nodes.map((n) => n.sha) : []);
  const nowLive = new Set(before ? layout(repo).nodes.map((n) => n.sha) : []);
  let { nodes } = g;
  // In a preview keep only the ghosts that the action itself would strand.
  if (before && !ghosts) nodes = nodes.filter((n) => !n.lost || wasLive.has(n.sha));
  if (!nodes.length) return h('p', { class: 'empty' }, 'No commits yet. Make a file, then "git add" and "git commit".');
  const rowOf = new Map(nodes.map((n, i) => [n.sha, i]));
  const width = x(g.width - 1) + PAD;
  const lines = svg('svg', { class: 'lines', width, height: nodes.length * ROW, 'aria-hidden': 'true' });
  for (const n of nodes) {
    for (const [i, p] of n.parents.entries()) {
      if (!rowOf.has(p)) continue;
      const target = nodes[rowOf.get(p)];
      const x1 = x(n.lane), y1 = y(rowOf.get(n.sha)), x2 = x(target.lane), y2 = y(rowOf.get(p));
      const bend = Math.min(ROW, y2 - y1);
      const d = x1 === x2 ? `M${x1} ${y1}V${y2}`
        : i > 0 ? `M${x1} ${y1}C${x1} ${y1 + bend / 2} ${x2} ${y1 + bend / 2} ${x2} ${y1 + bend}V${y2}`
          : `M${x1} ${y1}V${y2 - bend}C${x1} ${y2 - bend / 2} ${x2} ${y2 - bend / 2} ${x2} ${y2}`;
      lines.append(svg('path', { d, class: `edge lane${(i > 0 ? target.lane : n.lane) % 5}${n.lost ? ' lost' : ''}` }));
    }
  }
  for (const n of nodes) {
    const merge = repo.objects[n.sha].parents.length > 1;
    lines.append(svg('circle', { cx: x(n.lane), cy: y(rowOf.get(n.sha)), r: merge ? 6 : 5, class: `dot lane${n.lane % 5}${n.lost ? ' lost' : ''}${merge ? ' merge' : ''}` }));
  }
  const hunt = bisectMarks(repo);
  const rows = nodes.map((n) => {
    const labels = (g.labels.get(n.sha) ?? []).map((l) => {
      const key = `${l.kind === 'head' ? 'branch' : l.kind}:${l.name}`;
      const moved = before && oldLabels.get(key) !== n.sha;
      return h('button', {
        type: 'button', class: `ref ${l.kind}${moved ? ' moved' : ''}`, title: l.kind === 'head' ? 'HEAD is here' : l.kind,
        onclick: (e) => { e.stopPropagation(); onRef?.(l.name); },
      }, l.kind === 'head' && l.name !== 'HEAD' ? `● ${l.text}` : l.text);
    });
    const fresh = before && !before.objects[n.sha];
    const stranded = before && wasLive.has(n.sha) && !nowLive.has(n.sha);
    const c = repo.objects[n.sha];
    // A row is not a <button>, because the labels inside it are buttons.
    const mark = hunt?.mark(n.sha);
    return h('div', {
      role: 'button', tabindex: '0', class: `commit${n.lost ? ' lost' : ''}${fresh ? ' fresh' : ''}${stranded ? ' stranded' : ''}${mark ? ` ${mark[0]}` : ''}`, 'data-sha': n.sha,
      onclick: () => onCommit?.(n.sha), onkeydown: (e) => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); onCommit?.(n.sha); } },
    },
      h('span', { class: 'what' }, labels, h('span', { class: 'msg' }, subjectOf(repo, n.sha))),
      h('span', { class: 'meta' }, h('code', {}, short(repo, n.sha)), ` ${c.author.name}`,
        fresh ? (preview ? ' · would be new' : ' · new') : stranded ? (preview ? ' · would be left behind' : ' · left behind') : n.lost ? ' · on no branch' : '',
        mark ? ` · ${mark[1]}` : ''));
  });
  const box = h('div', { class: 'graph' }, lines, h('div', { class: 'rows' }, rows));
  box.style.setProperty('--lanes', `${width}px`);
  return box;
}
