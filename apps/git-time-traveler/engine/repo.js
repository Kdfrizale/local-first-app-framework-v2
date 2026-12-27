// The object model: blobs, trees, commits, refs, reflogs and revision names.
// A repository is plain data, so it can be copied, saved and compared.
import { sha1, utf8 } from './sha1.js';
import { diffLines, splitLines } from './diff.js';

export class GitError extends Error {
  constructor(message, code = 128) {
    super(message);
    this.code = code;
  }
}
export const die = (message, code = 128) => { throw new GitError(`fatal: ${message}`, code); };
export const fail = (message, code = 1) => { throw new GitError(message, code); };

export function newRepo() {
  return {
    objects: {}, refs: {}, head: { ref: 'refs/heads/main' }, index: {}, unmerged: {}, work: {},
    reflogs: {}, remotes: {}, upstream: {}, config: {}, state: {},
  };
}

// ------------------------------------------------------------------ objects
const cache = new Map();
function hashOf(type, body) {
  const head = utf8(`${type} ${body.length}\0`);
  const all = new Uint8Array(head.length + body.length);
  all.set(head);
  all.set(body, head.length);
  return sha1(all);
}
const byteName = (e) => (e.dir ? `${e.name}/` : e.name);
export function bytewise(a, b) {
  const x = utf8(a), y = utf8(b);
  for (let i = 0; i < x.length && i < y.length; i++) if (x[i] !== y[i]) return x[i] - y[i];
  return x.length - y.length;
}

export function putBlob(repo, data) {
  let sha = cache.get(data);
  if (!sha) {
    sha = hashOf('blob', utf8(data));
    if (cache.size > 2000) cache.clear();
    cache.set(data, sha);
  }
  repo.objects[sha] ??= { type: 'blob', data };
  return sha;
}

function putTreeEntries(repo, entries) {
  entries.sort((a, b) => bytewise(byteName(a), byteName(b)));
  const parts = entries.map((e) => {
    const head = utf8(`${e.dir ? '40000' : '100644'} ${e.name}\0`);
    const out = new Uint8Array(head.length + 20);
    out.set(head);
    for (let i = 0; i < 20; i++) out[head.length + i] = parseInt(e.sha.substr(i * 2, 2), 16);
    return out;
  });
  const body = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { body.set(p, at); at += p.length; }
  const sha = hashOf('tree', body);
  repo.objects[sha] ??= { type: 'tree', entries };
  return sha;
}

/** Write the trees for a flat {path: blobSha} map and return the root's id. */
export function writeTree(repo, files) {
  const here = [], dirs = {};
  for (const [path, sha] of Object.entries(files)) {
    const cut = path.indexOf('/');
    if (cut < 0) here.push({ name: path, sha });
    else (dirs[path.slice(0, cut)] ??= {})[path.slice(cut + 1)] = sha;
  }
  for (const [name, sub] of Object.entries(dirs)) here.push({ name, sha: writeTree(repo, sub), dir: true });
  return putTreeEntries(repo, here);
}

export function readTree(repo, sha, prefix = '', out = {}) {
  if (!sha) return out;
  for (const e of repo.objects[sha].entries) {
    if (e.dir) readTree(repo, e.sha, `${prefix}${e.name}/`, out);
    else out[prefix + e.name] = e.sha;
  }
  return out;
}

export const identity = (who) => `${who.name} <${who.email}> ${who.time} +0000`;

export function putCommit(repo, { tree, parents, author, committer, message }) {
  const text = `tree ${tree}\n${parents.map((p) => `parent ${p}\n`).join('')}author ${identity(author)}\ncommitter ${identity(committer)}\n\n${message}`;
  const sha = hashOf('commit', utf8(text));
  repo.objects[sha] ??= { type: 'commit', tree, parents: [...parents], author: { ...author }, committer: { ...committer }, message };
  return sha;
}

export const commitOf = (repo, sha) => repo.objects[sha];
export const filesAt = (repo, sha) => (sha ? readTree(repo, repo.objects[sha].tree) : {});
export const blobText = (repo, sha) => (sha ? repo.objects[sha].data : '');
export const subject = (message) => message.split('\n\n')[0].replace(/\n/g, ' ').trim();
export const subjectOf = (repo, sha) => subject(repo.objects[sha].message);

/** Git's message tidy-up: trim trailing space, squeeze blank lines, end with one newline. */
export function cleanMessage(text) {
  const lines = text.split('\n').map((l) => l.replace(/\s+$/, ''));
  const out = [];
  for (const l of lines) if (l || (out.length && out[out.length - 1])) out.push(l);
  while (out.length && !out[out.length - 1]) out.pop();
  return out.length ? `${out.join('\n')}\n` : '';
}

// ------------------------------------------------------------------ refs
export const headSha = (repo) => (repo.head.ref ? repo.refs[repo.head.ref] ?? null : repo.head.sha);
export const currentBranch = (repo) => (repo.head.ref ? repo.head.ref.slice('refs/heads/'.length) : null);

export function log(repo, name, from, to, msg, who) {
  (repo.reflogs[name] ??= []).push({ old: from, new: to, msg, who: { ...who } });
}

/** Move a ref, recording it in the ref's reflog and in HEAD's if HEAD is on it. */
export function setRef(repo, name, sha, msg, who) {
  const before = repo.refs[name] ?? null;
  repo.refs[name] = sha;
  if (name.startsWith('refs/tags/')) return;
  // A ref that does not move gets no entry of its own; HEAD still notes it.
  if (before !== sha) log(repo, name, before, sha, msg, who);
  if (repo.head.ref === name) log(repo, 'HEAD', before, sha, msg, who);
}

/** Advance HEAD (the branch it is on, or HEAD itself when detached). */
export function moveHead(repo, sha, msg, who) {
  if (repo.head.ref) setRef(repo, repo.head.ref, sha, msg, who);
  else if (!(repo.head.sha === sha && (msg.startsWith('reset:') || msg.endsWith(': updating HEAD')))) {
    log(repo, 'HEAD', repo.head.sha, sha, msg, who);
    repo.head = { sha };
  }
}

export function pointHead(repo, head, msg, who) {
  // Git writes nothing when a detached HEAD is "moved" to where it already is.
  if (!repo.head.ref && !head.ref && repo.head.sha === head.sha) return;
  const before = headSha(repo);
  repo.head = head;
  log(repo, 'HEAD', before, headSha(repo), msg, who);
}

export function deleteRef(repo, name) {
  delete repo.refs[name];
  delete repo.reflogs[name];
}

export const fullRefName = (repo, name) => {
  for (const full of [name, `refs/${name}`, `refs/tags/${name}`, `refs/heads/${name}`, `refs/remotes/${name}`, `refs/remotes/${name}/HEAD`]) {
    if (full.startsWith('refs/') && repo.refs[full]) return full;
  }
  return null;
};

function reflogEntry(repo, name, n) {
  const entries = repo.reflogs[name] ?? [];
  if (n >= entries.length) die(`log for '${name.replace(/^refs\/heads\//, '')}' only has ${entries.length} entries`);
  return entries[entries.length - 1 - n].new;
}

function lookupBase(repo, name) {
  if (name === 'HEAD' || name === '@') return headSha(repo);
  if (name === 'stash') return repo.refs['refs/stash'] ?? null;
  for (const special of ['ORIG_HEAD', 'MERGE_HEAD', 'CHERRY_PICK_HEAD', 'REVERT_HEAD', 'FETCH_HEAD', 'REBASE_HEAD']) {
    if (name === special) return repo.state[special] ?? null;
  }
  const full = fullRefName(repo, name);
  if (full) return repo.refs[full];
  if (/^[0-9a-f]{4,40}$/.test(name)) {
    const hits = Object.keys(repo.objects).filter((s) => s.startsWith(name));
    if (hits.length === 1) return hits[0];
  }
  return null;
}

/** Resolve a revision such as HEAD~2, main^2, stash@{1} or abc1234. Null if unknown. */
export function revParse(repo, rev) {
  let m = /^(.*?)((?:[~^]\d*|\^\{commit\})*)$/.exec(rev);
  if (!m) return null;
  let [, base, ops] = m;
  let sha;
  const at = /^(.*)@\{(-?\d+)\}$/.exec(base);
  if (at) {
    const n = Number(at[2]);
    if (n < 0) {
      const moves = (repo.reflogs.HEAD ?? []).filter((e) => e.msg.startsWith('checkout: moving from ')).reverse();
      const name = moves[-n - 1]?.msg.split(' ')[3];
      sha = name ? lookupBase(repo, name) : null;
    } else {
      const ref = at[1] === 'HEAD' ? 'HEAD' : at[1] === 'stash' ? 'refs/stash'
        : at[1] === '' ? repo.head.ref ?? 'HEAD' : fullRefName(repo, at[1]);
      if (!ref) return null;
      sha = reflogEntry(repo, ref, n);
    }
  } else sha = lookupBase(repo, base);
  if (!sha) return null;
  for (const op of ops.match(/\^\{commit\}|[~^]\d*/g) ?? []) {
    if (op === '^{commit}') continue;
    const n = op.length > 1 ? Number(op.slice(1)) : 1;
    const c = repo.objects[sha];
    if (!c || c.type !== 'commit') return null;
    if (op[0] === '^') {
      if (n === 0) continue;
      sha = c.parents[n - 1];
    } else {
      for (let i = 0; i < n && sha; i++) sha = repo.objects[sha].parents[0];
    }
    if (!sha) return null;
  }
  return sha;
}

export function commitish(repo, rev) {
  const sha = revParse(repo, rev);
  if (!sha || repo.objects[sha]?.type !== 'commit') {
    die(`ambiguous argument '${rev}': unknown revision or path not in the working tree.\nUse '--' to separate paths from revisions, like this:\n'git <command> [<revision>...] -- [<file>...]'`);
  }
  return sha;
}

/** A short id, lengthened only if another object shares the first seven digits. */
export function short(repo, sha) {
  let n = 7;
  const all = Object.keys(repo.objects);
  while (n < 40 && all.some((s) => s !== sha && s.startsWith(sha.slice(0, n)))) n++;
  return sha.slice(0, n);
}

// ------------------------------------------------------------------ history
export function ancestors(repo, ...tips) {
  const seen = new Set();
  const stack = tips.filter(Boolean);
  while (stack.length) {
    const sha = stack.pop();
    if (seen.has(sha)) continue;
    seen.add(sha);
    stack.push(...repo.objects[sha].parents);
  }
  return seen;
}
export const isAncestor = (repo, a, b) => !!a && !!b && ancestors(repo, b).has(a);

/** Commits reachable from `include` but not from `exclude`, newest first, as git log lists them. */
export function walk(repo, include, exclude = []) {
  const hidden = ancestors(repo, ...exclude);
  const queue = [], seen = new Set();
  let order = 0;
  const push = (sha) => {
    if (!sha || seen.has(sha) || hidden.has(sha)) return;
    seen.add(sha);
    const item = { sha, date: repo.objects[sha].committer.time, order: order++ };
    let i = queue.length;
    while (i > 0 && (queue[i - 1].date < item.date || (queue[i - 1].date === item.date && queue[i - 1].order > item.order))) i--;
    queue.splice(i, 0, item);
  };
  include.forEach(push);
  const out = [];
  while (queue.length) {
    const { sha } = queue.shift();
    out.push(sha);
    repo.objects[sha].parents.forEach(push);
  }
  return out;
}

/** Parents-before-children order with a branch's commits kept together. */
export function topoOrder(repo, shas) {
  const inSet = new Set(shas);
  const children = new Map(shas.map((s) => [s, 0]));
  for (const s of shas) for (const p of repo.objects[s].parents) if (inSet.has(p)) children.set(p, children.get(p) + 1);
  const stack = shas.filter((s) => !children.get(s)).reverse();
  const out = [];
  while (stack.length) {
    const s = stack.pop();
    out.push(s);
    for (const p of repo.objects[s].parents) {
      if (!inSet.has(p)) continue;
      children.set(p, children.get(p) - 1);
      if (!children.get(p)) stack.push(p);
    }
  }
  return out;
}

export function mergeBases(repo, a, b) {
  const fromA = ancestors(repo, a), common = [];
  for (const s of walk(repo, [b])) if (fromA.has(s)) common.push(s);
  const redundant = new Set();
  for (const s of common) {
    if (redundant.has(s)) continue;
    for (const p of repo.objects[s].parents) for (const q of ancestors(repo, p)) redundant.add(q);
  }
  return common.filter((s) => !redundant.has(s));
}

/** Everything reachable from refs, HEAD, the index and (optionally) reflogs. */
export function reachable(repo, { reflogs = true } = {}) {
  const seen = new Set();
  const visit = (sha) => {
    const stack = [sha];
    while (stack.length) {
      const s = stack.pop();
      if (!s || seen.has(s) || !repo.objects[s]) continue;
      seen.add(s);
      const o = repo.objects[s];
      if (o.type === 'commit') stack.push(o.tree, ...o.parents);
      else if (o.type === 'tree') stack.push(...o.entries.map((e) => e.sha));
    }
  };
  Object.values(repo.refs).forEach(visit);
  visit(headSha(repo));
  if (reflogs) for (const list of Object.values(repo.reflogs)) for (const e of list) { visit(e.new); visit(e.old); }
  for (const s of ['MERGE_HEAD', 'CHERRY_PICK_HEAD', 'REVERT_HEAD']) visit(repo.state[s]);
  Object.values(repo.index).forEach(visit);
  return seen;
}

/** Copy the objects needed for `tip` from one repository to another. */
export function copyObjects(from, to, tip) {
  const stack = [tip];
  while (stack.length) {
    const s = stack.pop();
    if (!s || to.objects[s]) continue;
    const o = from.objects[s];
    to.objects[s] = o;
    if (o.type === 'commit') stack.push(o.tree, ...o.parents);
    else if (o.type === 'tree') stack.push(...o.entries.map((e) => e.sha));
  }
}

// ------------------------------------------------------------------ changes
function similarity(a, b) {
  const have = new Map();
  for (const l of splitLines(a)) have.set(l, (have.get(l) ?? 0) + 1);
  let copied = 0;
  for (const l of splitLines(b)) {
    const n = have.get(l);
    if (n) { have.set(l, n - 1); copied += l.length; }
  }
  return copied / Math.max(a.length, b.length, 1);
}

/**
 * Differences between two {path: sha} snapshots, pairing a deletion with an
 * addition as a rename when at least half the content survived.
 */
export function changes(repo, from, to, { renames = true } = {}) {
  const added = [], deleted = [], out = [];
  for (const path of new Set([...Object.keys(from), ...Object.keys(to)])) {
    if (from[path] === to[path]) continue;
    if (!from[path]) added.push(path);
    else if (!to[path]) deleted.push(path);
    else out.push({ kind: 'modified', path, from: from[path], to: to[path] });
  }
  if (renames) {
    const pairs = [];
    for (const d of deleted) for (const a of added) {
      const score = from[d] === to[a] ? 2 : similarity(blobText(repo, from[d]), blobText(repo, to[a]));
      if (score >= 0.5) pairs.push({ d, a, score });
    }
    pairs.sort((x, y) => y.score - x.score);
    const used = new Set();
    for (const { d, a, score } of pairs) {
      if (used.has(d) || used.has(a)) continue;
      used.add(d);
      used.add(a);
      out.push({ kind: 'renamed', path: a, oldPath: d, from: from[d], to: to[a], score });
    }
    for (const list of [added, deleted]) for (let i = list.length - 1; i >= 0; i--) if (used.has(list[i])) list.splice(i, 1);
  }
  for (const path of added) out.push({ kind: 'new file', path, to: to[path] });
  for (const path of deleted) out.push({ kind: 'deleted', path, from: from[path] });
  return out.sort((a, b) => bytewise(a.path, b.path));
}

export function countLines(before, after) {
  let added = 0, removed = 0;
  for (const c of diffLines(splitLines(before), splitLines(after))) { added += c.n2; removed += c.n1; }
  return { added, removed };
}

export function workSnapshot(repo, paths) {
  const out = {};
  for (const p of paths) if (p in repo.work) out[p] = putBlob({ objects: repo.objects }, repo.work[p]);
  return out;
}

export function isIgnored(repo, path) {
  const rules = (repo.work['.gitignore'] ?? '').split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
  const parts = path.split('/');
  const glob = (pattern) => new RegExp(`^${pattern.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '[^/]*').replace(/\?/g, '[^/]')}$`);
  let ignored = false;
  for (let rule of rules) {
    const negate = rule.startsWith('!');
    if (negate) rule = rule.slice(1);
    const dirOnly = rule.endsWith('/');
    rule = rule.replace(/\/$/, '');
    const anchored = rule.includes('/');
    rule = rule.replace(/^\//, '');
    const re = glob(rule);
    let hit = false;
    for (let i = 1; i <= parts.length; i++) {
      if (dirOnly && i === parts.length) break;
      if (re.test(anchored ? parts.slice(0, i).join('/') : parts[i - 1])) hit = true;
    }
    if (hit) ignored = !negate;
  }
  return ignored;
}

export const untracked = (repo) => Object.keys(repo.work)
  .filter((p) => !(p in repo.index) && !(p in repo.unmerged) && !isIgnored(repo, p))
  .sort(bytewise);

/** Untracked paths as git status shows them: a wholly new folder is one line. */
export function untrackedShown(repo) {
  const tracked = [...Object.keys(repo.index), ...Object.keys(repo.unmerged)];
  const out = [];
  for (const path of untracked(repo)) {
    const parts = path.split('/');
    let shown = path;
    for (let i = 1; i < parts.length; i++) {
      const dir = `${parts.slice(0, i).join('/')}/`;
      if (!tracked.some((t) => t.startsWith(dir))) { shown = dir; break; }
    }
    if (!out.includes(shown)) out.push(shown);
  }
  return out;
}

/** What is staged, what is changed but not staged, and what is in conflict. */
export function status(repo) {
  const head = filesAt(repo, headSha(repo));
  const index = { ...repo.index };
  for (const p of Object.keys(repo.unmerged)) delete head[p];
  const staged = changes(repo, head, index);
  const unstaged = [];
  for (const path of Object.keys(index).sort(bytewise)) {
    if (!(path in repo.work)) unstaged.push({ kind: 'deleted', path });
    else if (putBlob({ objects: repo.objects }, repo.work[path]) !== index[path]) unstaged.push({ kind: 'modified', path });
  }
  const unmerged = Object.keys(repo.unmerged).sort(bytewise).map((path) => {
    const [, b, o, t] = repo.unmerged[path];
    const kind = o && t ? (b ? 'both modified' : 'both added') : o ? (b ? 'deleted by them' : 'added by us')
      : t ? (b ? 'deleted by us' : 'added by them') : 'both deleted';
    return { kind, path };
  });
  return { staged, unstaged, unmerged, untracked: untrackedShown(repo) };
}
