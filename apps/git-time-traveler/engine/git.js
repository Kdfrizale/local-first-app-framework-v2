// The git commands. Each takes (ctx, args), changes the repository and returns
// the text Git would print, or throws GitError.
import {
  GitError, die, fail, putBlob, putCommit, commitOf, filesAt, blobText, writeTree, subject, subjectOf, cleanMessage,
  headSha, currentBranch, log, setRef, moveHead, pointHead, deleteRef, fullRefName, revParse, commitish, short,
  ancestors, isAncestor, walk, topoOrder, mergeBases, reachable, copyObjects, status, untracked, isIgnored, bytewise, changes,
} from './repo.js';
import { mergeTrees, baseSnapshot, switchFiles, forceFiles, applyMerge } from './apply.js';
import {
  statusLong, statusShort, decorations, commitHeader, oneline, patch, commitPatch, shortStat, filePatch, detachedName } from './show.js';
import { diffLines, splitLines } from './diff.js';

// ------------------------------------------------------------------ helpers
/** Split arguments into flags, plain words and whatever follows "--". */
function parse(args, { values = [] } = {}) {
  const flags = {}, words = [];
  let paths = null;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (paths) { paths.push(a); continue; }
    if (a === '--') { paths = []; continue; }
    if (a.length < 2 || a[0] !== '-') { words.push(a); continue; }
    if (a.startsWith('--')) {
      const eq = a.indexOf('=');
      const name = eq < 0 ? a.slice(2) : a.slice(2, eq);
      const value = eq >= 0 ? a.slice(eq + 1) : values.includes(name) ? args[++i] : true;
      if (values.includes(name)) (flags[name] ??= []).push(value); else flags[name] = value;
      continue;
    }
    if (/^-\d+$/.test(a)) { flags.n = [a.slice(1)]; continue; }
    for (let k = 1; k < a.length; k++) {
      const f = a[k];
      if (values.includes(f)) {
        const value = a.slice(k + 1) || args[++i];
        if (value === undefined) fail(`error: switch \`${f}' requires a value`, 129);
        (flags[f] ??= []).push(value);
        break;
      }
      flags[f] = true;
    }
  }
  return { flags, words, paths };
}

function known(flags, allowed, command) {
  for (const f of Object.keys(flags)) {
    if (!allowed.includes(f)) fail(`This simulator doesn't support "git ${command} ${f.length > 1 ? '--' : '-'}${f}" yet.`, 129);
  }
}

const last = (v) => (Array.isArray(v) ? v[v.length - 1] : v);
const who = (ctx) => ({ ...ctx.identity, time: ctx.time });
const note = (ctx, key, value = true) => { ctx.events[key] = value; };
const label = (repo, sha) => `${short(repo, sha)} (${subjectOf(repo, sha)})`;

const matches = (path, spec) => {
  if (spec === '.' || spec === ':/') return true;
  if (spec.includes('*')) return new RegExp(`^${spec.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')}$`).test(path);
  const s = spec.replace(/^\.\//, '').replace(/\/$/, '');
  return path === s || path.startsWith(`${s}/`);
};

function select(paths, specs) {
  const out = [];
  for (const spec of specs) {
    const hit = paths.filter((p) => matches(p, spec));
    if (!hit.length && spec !== '.') die(`pathspec '${spec}' did not match any files`);
    out.push(...hit);
  }
  return [...new Set(out)].sort(bytewise);
}

const requireClean = (repo, what) => {
  const s = status(repo);
  if (s.unmerged.length) die(`cannot ${what}: you have unmerged files.`);
  if (s.unstaged.length) fail(`error: cannot ${what}: You have unstaged changes.\nerror: Please commit or stash them.`, 1);
  if (s.staged.length) fail(`error: cannot ${what}: Your index contains uncommitted changes.\nerror: Please commit or stash them.`, 1);
};

const unmergedBlock = (repo, what) => {
  if (Object.keys(repo.unmerged).length) {
    fail(`error: ${what} is not possible because you have unmerged files.\nhint: Fix them up in the work tree, and then use 'git add/rm <file>'\nhint: as appropriate to mark resolution and make a commit.\nfatal: Exiting because of an unresolved conflict.`, 128);
  }
};

function summaryLine(repo, sha) {
  const branch = currentBranch(repo) ?? 'detached HEAD';
  const root = !commitOf(repo, sha).parents.length ? ' (root-commit)' : '';
  return `[${branch}${root} ${short(repo, sha)}] ${subjectOf(repo, sha)}\n`;
}

const commitStat = (repo, sha) => {
  const c = commitOf(repo, sha);
  return c.parents.length > 1 ? '' : shortStat(repo, filesAt(repo, c.parents[0]), filesAt(repo, sha));
};

function clearSequence(repo) {
  for (const k of ['merging', 'MERGE_HEAD', 'CHERRY_PICK_HEAD', 'REVERT_HEAD', 'MERGE_MSG', 'sequence', 'conflicted']) delete repo.state[k];
}

// ------------------------------------------------------------------ add, rm, mv
function add(ctx, args) {
  const repo = ctx.repo;
  const { flags, words, paths } = parse(args);
  known(flags, ['A', 'all', 'u', 'update', 'f', 'force'], 'add');
  const specs = [...words, ...(paths ?? [])];
  const all = flags.A || flags.all, update = flags.u || flags.update;
  if (!specs.length && !all && !update) return 'Nothing specified, nothing added.\nhint: Maybe you wanted to say \'git add .\'?\n';
  const tracked = [...Object.keys(repo.index), ...Object.keys(repo.unmerged)];
  const candidates = [...new Set([...tracked, ...(update ? [] : untracked(repo)), ...(flags.f || flags.force ? Object.keys(repo.work) : [])])];
  if (!flags.f && !flags.force) {
    const ignored = specs.filter((s) => s in repo.work && !(s in repo.index) && isIgnored(repo, s));
    if (ignored.length) fail(`The following paths are ignored by one of your .gitignore files:\n${ignored.join('\n')}\nhint: Use -f if you really want to add them.`);
  }
  for (const p of specs.length ? select(candidates, specs) : candidates) {
    if (p in repo.work) repo.index[p] = putBlob(repo, repo.work[p]);
    else delete repo.index[p];
    delete repo.unmerged[p];
  }
  return '';
}

function rm(ctx, args) {
  const repo = ctx.repo;
  const { flags, words, paths } = parse(args);
  known(flags, ['cached', 'r', 'f', 'force', 'q', 'quiet', 'ignore-unmatch'], 'rm');
  const specs = [...words, ...(paths ?? [])];
  if (!specs.length) die('No pathspec was given. Which files should I remove?');
  const tracked = [...new Set([...Object.keys(repo.index), ...Object.keys(repo.unmerged)])];
  const found = [];
  for (const spec of specs) {
    const hit = tracked.filter((p) => matches(p, spec));
    if (!hit.length && !flags['ignore-unmatch']) die(`pathspec '${spec}' did not match any files`);
    if (hit.length && !flags.r && !hit.includes(spec) && !spec.includes('*')) die(`not removing '${spec}' recursively without -r`);
    found.push(...hit);
  }
  const head = filesAt(repo, headSha(repo));
  if (!flags.f && !flags.force) {
    for (const p of found) {
      if (p in repo.unmerged) continue;
      const staged = repo.index[p] !== head[p];
      const local = p in repo.work && putBlob({ objects: repo.objects }, repo.work[p]) !== repo.index[p];
      if (staged && local) fail(`error: the following file has staged content different from both the\nfile and the HEAD:\n    ${p}\n(use -f to force removal)`);
      if (!flags.cached && staged) fail(`error: the following file has changes staged in the index:\n    ${p}\n(use --cached to keep the file, or -f to force removal)`);
      if (!flags.cached && local) fail(`error: the following file has local modifications:\n    ${p}\n(use --cached to keep the file, or -f to force removal)`);
    }
  }
  let out = '';
  for (const p of found.sort(bytewise)) {
    delete repo.index[p];
    delete repo.unmerged[p];
    if (!flags.cached) delete repo.work[p];
    out += `rm '${p}'\n`;
  }
  return flags.q || flags.quiet ? '' : out;
}

function mv(ctx, args) {
  const repo = ctx.repo;
  const [from, to] = parse(args).words;
  if (!from || !to) die('usage: git mv <source> <destination>');
  if (!(from in repo.index)) die(`not under version control, source=${from}, destination=${to}`);
  if (to in repo.work) die(`destination exists, source=${from}, destination=${to}`);
  repo.index[to] = repo.index[from];
  repo.work[to] = repo.work[from] ?? blobText(repo, repo.index[from]);
  delete repo.index[from];
  delete repo.work[from];
  return '';
}

// ------------------------------------------------------------------ commit
function commit(ctx, args) {
  const repo = ctx.repo;
  const { flags, words, paths: after } = parse(args, { values: ['m', 'message'] });
  known(flags, ['m', 'message', 'a', 'all', 'amend', 'no-edit', 'allow-empty', 'q', 'quiet'], 'commit');
  // "git commit <file>" commits just those files, whatever else is staged.
  const paths = [...words, ...(after ?? [])];
  let only = null;
  if (paths.length && !Object.keys(repo.unmerged).length) {
    if (flags.a || flags.all) die(`paths '${paths[0]} ...' with -a does not make sense`);
    if (repo.state.merging) die('cannot do a partial commit during a merge.');
    if (repo.state.CHERRY_PICK_HEAD) die('cannot do a partial commit during a cherry-pick.');
    const committed = filesAt(repo, headSha(repo));
    const known_ = [...new Set([...Object.keys(repo.index), ...Object.keys(committed)])];
    only = paths.flatMap((word) => {
      const dir = word === '.' ? '' : `${word.replace(/\/$/, '')}/`;
      const hits = known_.filter((p) => p === word || p.startsWith(dir));
      if (!hits.length) fail(`error: pathspec '${word}' did not match any file(s) known to git`);
      return hits;
    });
    for (const p of only) {
      if (p in repo.work) repo.index[p] = putBlob(repo, repo.work[p]);
      else delete repo.index[p];
    }
  }
  if (flags.a || flags.all) {
    for (const p of [...Object.keys(repo.index), ...Object.keys(repo.unmerged)]) {
      if (p in repo.work) repo.index[p] = putBlob(repo, repo.work[p]);
      else delete repo.index[p];
      delete repo.unmerged[p];
    }
  }
  if (Object.keys(repo.unmerged).length) {
    fail("error: Committing is not possible because you have unmerged files.\nhint: Fix them up in the work tree, and then use 'git add/rm <file>'\nhint: as appropriate to mark resolution and make a commit.\nfatal: Exiting because of an unresolved conflict.", 128);
  }
  const head = headSha(repo);
  const given = [...(flags.m ?? []), ...(flags.message ?? [])];
  const amend = !!flags.amend;
  const st = repo.state;
  if (amend && !head) die('You have nothing to amend.');
  if (amend && (st.merging || st.CHERRY_PICK_HEAD)) die(`You are in the middle of a ${st.merging ? 'merge' : 'cherry-pick'} -- cannot amend.`);
  const previous = amend ? commitOf(repo, head) : null;
  const picking = st.CHERRY_PICK_HEAD, reverting = st.REVERT_HEAD, merging = st.merging;
  let files = repo.index;
  if (only) {
    files = { ...filesAt(repo, head) };
    for (const p of only) {
      if (repo.index[p]) files[p] = repo.index[p];
      else delete files[p];
    }
  }
  const tree = writeTree(repo, files);
  const parents = amend ? previous.parents : [head, merging ? st.MERGE_HEAD : null].filter(Boolean);
  const before = parents.length ? commitOf(repo, parents[0]).tree : writeTree(repo, {});
  if (tree === before && parents.length < 2 && !flags['allow-empty']) {
    if (amend) fail('You asked to amend the most recent commit, but doing so would make\nit empty. You can repeat your command with --allow-empty, or you can\nremove the commit entirely with "git reset HEAD^".');
    fail(statusLong(repo).replace(/\n$/, ''), 1);
  }
  let message = given.length ? cleanMessage(given.join('\n\n')) : null;
  if (message === null) {
    const prepared = amend ? previous.message : st.MERGE_MSG;
    if (prepared && (flags['no-edit'] || ctx.acceptEditor)) {
      message = prepared;
      // With --no-edit no editor runs, so Git leaves the conflict note in.
      if (flags['no-edit'] && st.conflicted) message = `${prepared}\n# Conflicts:\n${st.conflicted.map((p) => `#\t${p}\n`).join('')}`;
    } else {
      const e = new GitError('Git would open your editor here for the commit message. Add -m "message".', 1);
      e.needsMessage = prepared ?? '';
      throw e;
    }
  }
  if (!message) fail('Aborting commit due to empty commit message.');
  if (!message.endsWith('\n')) message += '\n'; // a stash's one-line message has no line end
  const author = amend ? previous.author : picking ? commitOf(repo, picking).author : who(ctx);
  const sha = putCommit(repo, { tree, parents, author, committer: who(ctx), message });
  const kind = amend ? ' (amend)' : merging ? ' (merge)' : picking ? ' (cherry-pick)' : !head ? ' (initial)' : '';
  moveHead(repo, sha, `commit${kind}: ${subject(message)}`, who(ctx));
  if (amend) note(ctx, 'rewrote');
  if (st.sequence && !st.sequence.todo.length) delete st.sequence;
  if (merging) clearSequence(repo);
  else if (!st.rebase) {
    delete st.CHERRY_PICK_HEAD;
    delete st.REVERT_HEAD;
    delete st.MERGE_MSG;
  }
  if (reverting) delete st.REVERT_HEAD;
  return summaryLine(repo, sha) + commitStat(repo, sha);
}

// ------------------------------------------------------------------ log, show, diff
function parseRange(repo, words) {
  const include = [], exclude = [];
  for (const w of words) {
    if (w.includes('...')) {
      const [a, b] = w.split('...').map((x) => commitish(repo, x || 'HEAD'));
      include.push(a, b);
      exclude.push(...mergeBases(repo, a, b));
    } else if (w.includes('..')) {
      const [a, b] = w.split('..');
      exclude.push(commitish(repo, a || 'HEAD'));
      include.push(commitish(repo, b || 'HEAD'));
    } else if (w.startsWith('^')) exclude.push(commitish(repo, w.slice(1)));
    else include.push(commitish(repo, w));
  }
  return { include, exclude };
}

const touches = (repo, sha, paths) => {
  const c = commitOf(repo, sha);
  const now = filesAt(repo, sha);
  const differs = (parent) => {
    const then = filesAt(repo, parent);
    return [...new Set([...Object.keys(now), ...Object.keys(then)])].some((p) => now[p] !== then[p] && paths.some((s) => matches(p, s)));
  };
  return c.parents.length ? c.parents.every(differs) : differs(null);
};

function gitLog(ctx, args) {
  const repo = ctx.repo;
  const { flags, words, paths } = parse(args, { values: ['n', 'max-count'] });
  known(flags, ['oneline', 'all', 'graph', 'decorate', 'n', 'max-count', 'p', 'patch', 'stat', 'reverse', 'first-parent', 'no-decorate', 'abbrev-commit'], 'log');
  const revs = [], files = [...(paths ?? [])];
  for (const w of words) {
    if (w.includes('..') || w.startsWith('^') || revParse(repo, w)) revs.push(w);
    else if (w in repo.work || w in repo.index) files.push(w);
    else commitish(repo, w);
  }
  let { include, exclude } = parseRange(repo, revs);
  if (flags.all) include.push(...Object.values(repo.refs), headSha(repo));
  else if (!include.length) {
    if (!headSha(repo)) die(`your current branch '${currentBranch(repo)}' does not have any commits yet`);
    include = [headSha(repo)];
  }
  let list = walk(repo, include.filter(Boolean), exclude);
  if (flags['first-parent']) {
    const keep = new Set();
    for (const tip of include) for (let s = tip; s; s = commitOf(repo, s).parents[0]) keep.add(s);
    list = list.filter((s) => keep.has(s));
  }
  if (flags.graph) list = topoOrder(repo, list);
  if (files.length) list = list.filter((s) => touches(repo, s, files));
  const limit = Number(last(flags.n) ?? last(flags['max-count']) ?? Infinity);
  list = list.slice(0, limit);
  if (flags.reverse) list.reverse();
  const deco = flags['no-decorate'] ? null : decorations(repo);
  const extra = (s) => {
    if (flags.p || flags.patch) return commitPatch(repo, s) ? `\n${commitPatch(repo, s)}` : '';
    if (flags.stat) return commitStat(repo, s).replace(/ (create|delete) mode .*\n/g, '');
    return '';
  };
  if (flags.oneline) return list.map((s) => `${oneline(repo, s, deco)}\n${extra(s).replace(/^\n/, '')}`).join('');
  return list.map((s) => commitHeader(repo, s, deco) + extra(s)).join('\n');
}

function show(ctx, args) {
  const repo = ctx.repo;
  const { flags, words } = parse(args);
  known(flags, ['stat', 'name-only', 'oneline', 'decorate'], 'show');
  return (words.length ? words : ['HEAD']).map((rev) => {
    const colon = rev.indexOf(':');
    if (colon >= 0) {
      const at = commitish(repo, rev.slice(0, colon) || 'HEAD');
      const sha = filesAt(repo, at)[rev.slice(colon + 1)];
      if (!sha) die(`path '${rev.slice(colon + 1)}' does not exist in '${rev.slice(0, colon)}'`);
      return blobText(repo, sha);
    }
    const sha = commitish(repo, rev);
    const c = commitOf(repo, sha);
    const head = flags.oneline ? `${oneline(repo, sha, decorations(repo))}\n` : commitHeader(repo, sha, decorations(repo));
    if (flags.stat || flags['name-only']) {
      const files = filesAt(repo, sha), prev = filesAt(repo, c.parents[0]);
      const names = [...new Set([...Object.keys(files), ...Object.keys(prev)])].filter((p) => files[p] !== prev[p]).sort(bytewise);
      return `${head}\n${flags.stat ? shortStat(repo, prev, files, undefined, { modes: false }) : names.map((n) => `${n}\n`).join('')}`;
    }
    const body = commitPatch(repo, sha);
    if (body) return `${head}${flags.oneline ? '' : '\n'}${body}`;
    return c.parents.length > 1 && !flags.oneline ? `${head}\n` : head;
  }).join('\n');
}

function diff(ctx, args) {
  const repo = ctx.repo;
  const { flags, words, paths } = parse(args);
  known(flags, ['staged', 'cached', 'stat', 'name-only', 'name-status'], 'diff');
  const revs = [], files = [...(paths ?? [])];
  for (const w of words) {
    if (w.includes('..') || revParse(repo, w)) revs.push(w);
    else if (w in repo.work || w in repo.index) files.push(w);
    else commitish(repo, w);
  }
  // Working files become blobs in a throwaway view of the object store.
  const view = { ...repo, objects: Object.create(repo.objects) };
  const worktree = {};
  for (const [p, text] of Object.entries(repo.work)) worktree[p] = putBlob(view, text);
  const read = (sha) => blobText(view, sha);
  const only = (snap, keys) => Object.fromEntries(Object.entries(snap).filter(([p]) => keys.has(p)));
  let from, to, unmerged = [];
  if (revs.length === 1 && revs[0].includes('...')) {
    const [a, b] = revs[0].split('...').map((x) => commitish(repo, x || 'HEAD'));
    from = filesAt(repo, mergeBases(repo, a, b)[0]);
    to = filesAt(repo, b);
  } else if (revs.length === 2 || revs[0]?.includes('..')) {
    const [a, b] = revs.length === 2 ? revs : revs[0].split('..');
    from = filesAt(repo, commitish(repo, a || 'HEAD'));
    to = filesAt(repo, commitish(repo, b || 'HEAD'));
  } else if (flags.staged || flags.cached) {
    from = filesAt(repo, revs.length ? commitish(repo, revs[0]) : headSha(repo));
    to = { ...repo.index };
    unmerged = Object.keys(repo.unmerged);
    for (const p of unmerged) delete from[p];
  } else if (revs.length === 1) {
    from = filesAt(repo, commitish(repo, revs[0]));
    to = only(worktree, new Set(Object.keys(repo.index)));
  } else {
    from = { ...repo.index };
    to = only(worktree, new Set(Object.keys(repo.index)));
    unmerged = Object.keys(repo.unmerged);
  }
  if (flags['name-only'] || flags['name-status'] || flags.stat) {
    if (flags.stat) return shortStat(view, from, to, read, { modes: false });
    const names = [...new Set([...Object.keys(from), ...Object.keys(to)])]
      .filter((p) => from[p] !== to[p] && (!files.length || files.some((f) => matches(p, f)))).sort(bytewise);
    return names.map((p) => (flags['name-status'] ? `${!from[p] ? 'A' : !to[p] ? 'D' : 'M'}\t${p}\n` : `${p}\n`)).join('');
  }
  let out = '';
  for (const p of unmerged.sort(bytewise)) {
    out += flags.staged || flags.cached ? `* Unmerged path ${p}\n`
      : `diff --cc ${p}\n(unmerged: the working file, conflict markers included)\n${repo.work[p] ?? ''}`;
  }
  return out + patch(view, from, to, read, files);
}

// ------------------------------------------------------------------ branch, tag
const validName = (name) => {
  if (!/^(?![-./])(?!.*(\.\.|\/\/|@\{|\.lock$))[^\s~^:?*[\\]+(?<![./])$/.test(name) || name === 'HEAD') die(`'${name}' is not a valid branch name`);
};

function createBranch(ctx, name, start, force) {
  const repo = ctx.repo;
  validName(name);
  const ref = `refs/heads/${name}`;
  if (repo.refs[ref] && !force) die(`a branch named '${name}' already exists`);
  const startName = start ?? currentBranch(repo) ?? 'HEAD';
  const sha = start ? revParse(repo, start) : headSha(repo);
  if (!sha) die(`not a valid object name: '${startName}'`);
  if (force && repo.head.ref === ref) die(`cannot force update the branch '${name}' used by worktree at '.'`);
  setRef(repo, ref, sha, repo.refs[ref] ? `branch: Reset to ${startName}` : `branch: Created from ${startName}`, who(ctx));
  if (start && repo.refs[`refs/remotes/${start}`]) {
    repo.upstream[name] = start;
    return `branch '${name}' set up to track '${start}'.\n`;
  }
  return '';
}

function branchCmd(ctx, args) {
  const repo = ctx.repo;
  const { flags, words } = parse(args, { values: ['contains', 'u', 'set-upstream-to'] });
  known(flags, ['d', 'D', 'delete', 'm', 'M', 'f', 'force', 'v', 'vv', 'a', 'all', 'r', 'remotes', 'contains', 'u', 'set-upstream-to', 'show-current', 'unset-upstream', 'list'], 'branch');
  const current = currentBranch(repo);
  if (flags['show-current']) return current ? `${current}\n` : '';
  const up = last(flags.u ?? flags['set-upstream-to']);
  if (up) {
    const name = words[0] ?? current;
    if (!repo.refs[`refs/remotes/${up}`]) die(`the requested upstream branch '${up}' does not exist`);
    repo.upstream[name] = up;
    return `branch '${name}' set up to track '${up}'.\n`;
  }
  if (flags['unset-upstream']) { delete repo.upstream[words[0] ?? current]; return ''; }
  if (flags.d || flags.D || flags.delete) {
    if (!words.length) die('branch name required');
    let out = '';
    for (const name of words) {
      const remote = flags.r || flags.remotes;
      const ref = `refs/${remote ? 'remotes' : 'heads'}/${name}`;
      const sha = repo.refs[ref];
      if (!sha) fail(`error: ${remote ? 'remote-tracking ' : ''}branch '${name}' not found.`);
      if (!remote && name === current) fail(`error: Cannot delete branch '${name}' checked out at '.'`);
      const upstream = repo.upstream[name] && repo.refs[`refs/remotes/${repo.upstream[name]}`];
      if (!remote && !(flags.D || flags.f || flags.force) && !isAncestor(repo, sha, upstream || headSha(repo))) {
        fail(`error: the branch '${name}' is not fully merged.\nIf you are sure you want to delete it, run 'git branch -D ${name}'.`);
      }
      deleteRef(repo, ref);
      delete repo.upstream[name];
      out += `Deleted ${remote ? 'remote-tracking ' : ''}branch ${name} (was ${short(repo, sha)}).\n`;
      note(ctx, 'deletedBranch', name);
    }
    return out;
  }
  if (flags.m || flags.M) {
    const [from, to] = words.length > 1 ? words : [current, words[0]];
    validName(to);
    const ref = `refs/heads/${from}`, dest = `refs/heads/${to}`;
    if (!repo.refs[ref]) fail(`error: refname ${ref} not found\nfatal: Branch rename failed`, 128);
    if (repo.refs[dest] && !flags.M && from !== to) die(`a branch named '${to}' already exists`);
    const sha = repo.refs[ref];
    const history = repo.reflogs[ref] ?? [];
    deleteRef(repo, ref);
    repo.refs[dest] = sha;
    repo.reflogs[dest] = [...history, { old: sha, new: sha, msg: `Branch: renamed ${ref} to ${dest}`, who: who(ctx) }];
    if (repo.head.ref === ref) {
      repo.head = { ref: dest };
      // Git notes this twice, leaving then arriving. The first entry is never listed, but it uses up a number.
      log(repo, 'HEAD', sha, null, `Branch: renamed ${ref} to ${dest}`, who(ctx));
      log(repo, 'HEAD', null, sha, `Branch: renamed ${ref} to ${dest}`, who(ctx));
    }
    if (repo.upstream[from]) { repo.upstream[to] = repo.upstream[from]; delete repo.upstream[from]; }
    return '';
  }
  if (words.length && !flags.list && !flags.contains) return createBranch(ctx, words[0], words[1], flags.f || flags.force);
  const needle = flags.contains && commitish(repo, last(flags.contains));
  const wanted = (sha) => !needle || isAncestor(repo, needle, sha);
  const rows = [];
  const remoteOnly = flags.r || flags.remotes, both = flags.a || flags.all;
  if (!remoteOnly) {
    if (!current && headSha(repo) && wanted(headSha(repo)) && !repo.state.rebase) rows.push({ mark: '*', name: `(${detachedName(repo)})`, sha: headSha(repo) });
    if (repo.state.rebase && wanted(headSha(repo))) rows.push({ mark: '*', name: `(no branch, rebasing ${repo.state.rebase.branch})`, sha: headSha(repo) });
    for (const ref of Object.keys(repo.refs).filter((r) => r.startsWith('refs/heads/')).sort(bytewise)) {
      const name = ref.slice(11);
      if (wanted(repo.refs[ref])) rows.push({ mark: name === current ? '*' : ' ', name, sha: repo.refs[ref] });
    }
  }
  if (remoteOnly || both) {
    for (const ref of Object.keys(repo.refs).filter((r) => r.startsWith('refs/remotes/')).sort(bytewise)) {
      if (wanted(repo.refs[ref])) rows.push({ mark: ' ', name: ref.slice(remoteOnly ? 13 : 5), sha: repo.refs[ref] });
    }
  }
  const width = Math.max(0, ...rows.map((r) => r.name.length));
  const track = (name) => {
    const up = repo.upstream[name];
    if (!up) return '';
    const sha = repo.refs[`refs/remotes/${up}`];
    if (!sha) return '[gone] ';
    const mine = repo.refs[`refs/heads/${name}`];
    const ahead = walk(repo, [mine], [sha]).length, behind = walk(repo, [sha], [mine]).length;
    const parts = [ahead && `ahead ${ahead}`, behind && `behind ${behind}`].filter(Boolean);
    return parts.length ? `[${parts.join(', ')}] ` : '';
  };
  return rows.map((r) => (flags.v || flags.vv
    ? `${r.mark} ${r.name.padEnd(width)} ${short(repo, r.sha)} ${track(r.name)}${subjectOf(repo, r.sha)}\n`
    : `${r.mark} ${r.name}\n`)).join('');
}

function tag(ctx, args) {
  const repo = ctx.repo;
  const { flags, words } = parse(args, { values: ['m'] });
  known(flags, ['d', 'delete', 'f', 'force', 'l', 'list'], 'tag');
  if (flags.d || flags.delete) {
    return words.map((name) => {
      const sha = repo.refs[`refs/tags/${name}`];
      if (!sha) fail(`error: tag '${name}' not found.`);
      delete repo.refs[`refs/tags/${name}`];
      return `Deleted tag '${name}' (was ${short(repo, sha)})\n`;
    }).join('');
  }
  if (!words.length || flags.l || flags.list) {
    return Object.keys(repo.refs).filter((r) => r.startsWith('refs/tags/')).sort(bytewise).map((r) => `${r.slice(10)}\n`).join('');
  }
  const [name, at = 'HEAD'] = words;
  validName(name);
  if (repo.refs[`refs/tags/${name}`] && !(flags.f || flags.force)) die(`tag '${name}' already exists`);
  repo.refs[`refs/tags/${name}`] = commitish(repo, at);
  return '';
}

// ------------------------------------------------------------------ switch, checkout, restore
function leaving(repo, to) {
  if (repo.head.ref || !headSha(repo)) return '';
  const old = headSha(repo);
  if (old === to) return '';
  const lost = walk(repo, [old], [...Object.values(repo.refs), to]);
  if (!lost.length) return `Previous HEAD position was ${short(repo, old)} ${subjectOf(repo, old)}\n`;
  const lines = lost.slice(0, 4).map((s) => `  ${short(repo, s)} ${subjectOf(repo, s)}\n`).join('');
  return `Warning: you are leaving ${lost.length} commit${lost.length > 1 ? 's' : ''} behind, not connected to\nany of your branches:\n\n${lines}${lost.length > 4 ? ` ... and ${lost.length - 4} more.\n` : ''}\nIf you want to keep ${lost.length > 1 ? 'them' : 'it'} by creating a new branch, this may be a good time\nto do so with:\n\n git branch <new-branch-name> ${short(repo, old)}\n\n`;
}

const fromName = (repo) => currentBranch(repo) ?? headSha(repo);

/** Check out a branch name, or any commit detached. */
function goTo(ctx, target, { detach = false, force = false } = {}) {
  const repo = ctx.repo;
  const ref = `refs/heads/${target}`;
  const isBranch = !detach && !!repo.refs[ref];
  const sha = isBranch ? repo.refs[ref] : commitish(repo, target);
  if (!force) {
    if (Object.keys(repo.unmerged).length) fail(`${Object.keys(repo.unmerged).map((p) => `${p}: needs merge`).join('\n')}\nerror: you need to resolve your current index first`);
    if (repo.state.merging) die('cannot switch branch while merging\nConsider "git merge --quit" or "git worktree add".');
  }
  if (isBranch && repo.head.ref === ref) {
    log(repo, 'HEAD', sha, sha, `checkout: moving from ${target} to ${target}`, who(ctx));
    return `Already on '${target}'\n${trackingNote(repo, target)}`;
  }
  let out = '';
  const before = fromName(repo);
  const warning = leaving(repo, sha);
  if (force) forceFiles(repo, filesAt(repo, sha));
  else switchFiles(repo, filesAt(repo, headSha(repo)), filesAt(repo, sha));
  clearSequence(repo);
  out += warning;
  pointHead(repo, isBranch ? { ref } : { sha }, `checkout: moving from ${before} to ${target === '-' ? sha : target}`, who(ctx));
  if (isBranch) out += `Switched to branch '${target}'\n${trackingNote(repo, target)}`;
  else {
    if (!detach && !warning.startsWith('Previous')) {
      out += `Note: switching to '${target}'.\n\nYou are in 'detached HEAD' state: HEAD points at a commit, not a branch.\nCommits made here belong to no branch. To keep them, create one:\n\n  git switch -c <new-branch-name>\n\n`;
    }
    out += `HEAD is now at ${short(repo, sha)} ${subjectOf(repo, sha)}\n`;
  }
  return out;
}

function trackingNote(repo, name) {
  const up = repo.upstream[name], sha = up && repo.refs[`refs/remotes/${up}`];
  if (!sha) return '';
  const mine = repo.refs[`refs/heads/${name}`];
  const ahead = walk(repo, [mine], [sha]).length, behind = walk(repo, [sha], [mine]).length;
  if (ahead && behind) return `Your branch and '${up}' have diverged,\nand have ${ahead} and ${behind} different commits each, respectively.\n`;
  if (ahead) return `Your branch is ahead of '${up}' by ${ahead} commit${ahead > 1 ? 's' : ''}.\n`;
  if (behind) return `Your branch is behind '${up}' by ${behind} commit${behind > 1 ? 's' : ''}, and can be fast-forwarded.\n`;
  return `Your branch is up to date with '${up}'.\n`;
}

/** "git switch x" creates x from origin/x when only the remote has it. */
function guessRemote(ctx, name) {
  const repo = ctx.repo;
  if (repo.refs[`refs/heads/${name}`] || !repo.refs[`refs/remotes/origin/${name}`]) return false;
  createBranch(ctx, name, `refs/remotes/origin/${name}`);
  repo.upstream[name] = `origin/${name}`;
  return true;
}

function switchNew(ctx, name, start, force) {
  const repo = ctx.repo;
  const exists = !!repo.refs[`refs/heads/${name}`];
  validName(name);
  if (exists && !force) die(`a branch named '${name}' already exists`);
  if (!headSha(repo) && !start) { repo.head = { ref: `refs/heads/${name}` }; return `Switched to a new branch '${name}'\n`; }
  const sha = start ? commitish(repo, start) : headSha(repo);
  const before = fromName(repo);
  const warning = leaving(repo, sha);
  switchFiles(repo, filesAt(repo, headSha(repo)), filesAt(repo, sha));
  const same = repo.head.ref === `refs/heads/${name}`;
  if (same) setRef(repo, `refs/heads/${name}`, sha, `branch: Reset to ${start ?? 'HEAD'}`, who(ctx));
  else {
    createBranch(ctx, name, start ?? 'HEAD', force);
    pointHead(repo, { ref: `refs/heads/${name}` }, `checkout: moving from ${before} to ${name}`, who(ctx));
  }
  if (!repo.state.merging) clearSequence(repo);
  const tracked = start && repo.refs[`refs/remotes/${start}`] ? `branch '${name}' set up to track '${start}'.\n` : '';
  return `${warning}${tracked}${exists ? (same ? 'Reset branch' : 'Switched to and reset branch') : 'Switched to a new branch'} '${name}'\n`;
}

/** "git switch" will not walk away from a half-finished operation. */
function notBusy(repo) {
  const st = repo.state;
  const doing = st.merging ? ['merging', 'merge'] : st.rebase ? ['rebasing', 'rebase'] : st.CHERRY_PICK_HEAD || st.sequence?.kind === 'cherry-pick' ? ['cherry-picking', 'cherry-pick']
    : st.REVERT_HEAD || st.sequence?.kind === 'revert' ? ['reverting', 'revert'] : null;
  if (doing) die(`cannot switch branch while ${doing[0]}\nConsider "git ${doing[1]} --quit" or "git worktree add".`);
}

function switchCmd(ctx, args) {
  const repo = ctx.repo;
  const { flags, words } = parse(args, { values: ['c', 'C', 'create'] });
  known(flags, ['c', 'C', 'create', 'd', 'detach', 'f', 'force', 'discard-changes'], 'switch');
  if (words[0] || flags.c || flags.C || flags.create) notBusy(repo);
  const name = last(flags.c ?? flags.C ?? flags.create);
  if (name) return switchNew(ctx, name, words[0], !!flags.C);
  let target = words[0];
  if (!target) die('missing branch or commit argument');
  if (target === '-') target = previous(repo);
  const force = flags.f || flags.force || flags['discard-changes'];
  if (flags.d || flags.detach) return goTo(ctx, target, { detach: true, force });
  if (guessRemote(ctx, target)) return `branch '${target}' set up to track 'origin/${target}'.\n${goTo(ctx, target).replace(/^Switched to/, 'Switched to a new').replace(/\nYour branch.*\n$/s, '\n')}`;
  if (!repo.refs[`refs/heads/${target}`]) {
    if (revParse(repo, target)) die(`a branch is expected, got ${repo.refs[`refs/tags/${target}`] ? 'tag' : 'commit'} '${target}'\nhint: If you want to detach HEAD at the commit, try again with the --detach option.`);
    die(`invalid reference: ${target}`);
  }
  return goTo(ctx, target, { force });
}

function previous(repo) {
  const moves = (repo.reflogs.HEAD ?? []).filter((e) => e.msg.startsWith('checkout: moving from '));
  if (!moves.length) die('invalid reference: @{-1}');
  return moves[moves.length - 1].msg.split(' ')[3];
}

/** Restore files into the working tree and/or index from a snapshot. */
function restorePaths(ctx, specs, { source, staged, worktree, onlySource }) {
  const repo = ctx.repo;
  const from = source ?? (staged ? filesAt(repo, headSha(repo)) : repo.index);
  const tracked = onlySource ? Object.keys(from) : [...new Set([...Object.keys(repo.index), ...Object.keys(repo.unmerged), ...(source || staged ? Object.keys(from) : [])])];
  const paths = [];
  for (const spec of specs) {
    const hit = tracked.filter((p) => matches(p, spec));
    if (!hit.length && spec !== '.') fail(`error: pathspec '${spec}' did not match any file(s) known to git`);
    paths.push(...hit);
  }
  for (const p of new Set(paths)) {
    if (p in repo.unmerged && !source && !staged) fail(`error: path '${p}' is unmerged`);
    const sha = from[p];
    if (staged) {
      if (sha) repo.index[p] = sha; else delete repo.index[p];
      delete repo.unmerged[p];
    }
    if (worktree) {
      if (p in from) repo.work[p] = blobText(repo, sha);
      else delete repo.work[p];
    }
  }
}

function takeSide(ctx, specs, side) {
  const repo = ctx.repo;
  for (const p of select(Object.keys(repo.unmerged), specs)) {
    const sha = repo.unmerged[p][side];
    if (!sha) fail(`error: path '${p}' does not have ${side === 2 ? 'our' : 'their'} version`);
    repo.work[p] = blobText(repo, sha);
  }
}

function restore(ctx, args) {
  const repo = ctx.repo;
  const { flags, words, paths } = parse(args, { values: ['s', 'source'] });
  known(flags, ['s', 'source', 'S', 'staged', 'W', 'worktree', 'ours', 'theirs'], 'restore');
  const specs = [...words, ...(paths ?? [])];
  if (!specs.length) die('you must specify path(s) to restore');
  if (flags.ours || flags.theirs) { takeSide(ctx, specs, flags.ours ? 2 : 3); return ''; }
  const rev = last(flags.s ?? flags.source);
  const staged = !!(flags.S || flags.staged);
  const worktree = !!(flags.W || flags.worktree) || !staged;
  restorePaths(ctx, specs, { source: rev ? filesAt(repo, commitish(repo, rev)) : null, staged, worktree });
  return '';
}

function checkout(ctx, args) {
  const repo = ctx.repo;
  const { flags, words, paths } = parse(args, { values: ['b', 'B'] });
  known(flags, ['b', 'B', 'f', 'force', 'detach', 'ours', 'theirs', 'q', 'quiet'], 'checkout');
  const name = last(flags.b ?? flags.B);
  if (name) return switchNew(ctx, name, words[0], !!flags.B);
  if (flags.ours || flags.theirs) { takeSide(ctx, [...words, ...(paths ?? [])], flags.ours ? 2 : 3); return ''; }
  const force = flags.f || flags.force;
  let target = words[0], specs = paths ?? words.slice(1);
  if (target === '-') target = previous(repo);
  if (!paths && target && !revParse(repo, target) && !repo.refs[`refs/remotes/origin/${target}`]) { specs = words; target = undefined; }
  if (specs.length) {
    const source = target ? filesAt(repo, commitish(repo, target)) : null;
    const count = Object.keys(source ?? repo.index).filter((p) => specs.some((s) => matches(p, s))).length;
    restorePaths(ctx, specs, { source, staged: !!source, worktree: true, onlySource: !!source });
    return `Updated ${count} path${count === 1 ? '' : 's'} from ${target ? short(repo, commitish(repo, target)) : 'the index'}\n`;
  }
  if (!target) return '';
  if (guessRemote(ctx, target)) return `branch '${target}' set up to track 'origin/${target}'.\nSwitched to a new branch '${target}'\n${goTo(ctx, target) && ''}`;
  return goTo(ctx, target, { detach: !!flags.detach, force });
}

// ------------------------------------------------------------------ reset, revert, cherry-pick
/** reset --keep: move to `to`, carrying uncommitted work that doesn't collide. */
function resetKeep(repo, from, to, target) {
  if (Object.keys(repo.unmerged).length) die('Cannot do a keep reset in the middle of a merge.');
  const moved = [...new Set([...Object.keys(from), ...Object.keys(to)])].filter((p) => from[p] !== to[p]).sort(bytewise);
  for (const p of moved) {
    const work = p in repo.work ? putBlob({ objects: repo.objects }, repo.work[p]) : undefined;
    if ((repo.index[p] !== from[p] && repo.index[p] !== to[p]) || (work !== from[p] && work !== to[p] && work !== undefined)) {
      fail(`error: Entry '${p}' would be overwritten by merge. Cannot merge.\nfatal: Could not reset index file to revision '${target}'.`, 128);
    }
  }
  for (const p of moved) {
    if (to[p]) repo.work[p] = blobText(repo, to[p]);
    else delete repo.work[p];
  }
  repo.index = { ...to };
}

function reset(ctx, args) {
  const repo = ctx.repo;
  const { flags, words, paths } = parse(args);
  known(flags, ['soft', 'mixed', 'hard', 'keep', 'merge', 'q', 'quiet'], 'reset');
  const mode = ['soft', 'hard', 'keep', 'merge'].find((m) => flags[m]) ?? 'mixed';
  let target = words[0], specs = paths ?? words.slice(1);
  if (!paths && target && !revParse(repo, target)) {
    if (!(target in repo.work) && !(target in repo.index) && !Object.keys(repo.index).some((p) => matches(p, target))) commitish(repo, target);
    specs = words;
    target = undefined;
  }
  if (specs.length) {
    if (mode !== 'mixed') die(`Cannot do ${mode} reset with paths.`);
    const source = filesAt(repo, target ? commitish(repo, target) : headSha(repo));
    const known_ = [...new Set([...Object.keys(repo.index), ...Object.keys(repo.unmerged), ...Object.keys(source)])];
    for (const p of known_.filter((x) => specs.some((s) => matches(x, s)))) {
      if (source[p]) repo.index[p] = source[p]; else delete repo.index[p];
      delete repo.unmerged[p];
    }
    return unstagedNote(repo);
  }
  const sha = target ? commitish(repo, target) : headSha(repo);
  if (!sha) { repo.index = {}; return ''; }
  const old = headSha(repo);
  if (mode === 'soft' && (repo.state.merging || Object.keys(repo.unmerged).length)) die('Cannot do a soft reset in the middle of a merge.');
  if (mode === 'hard') forceFiles(repo, filesAt(repo, sha));
  else if (mode === 'keep') resetKeep(repo, filesAt(repo, old), filesAt(repo, sha), target);
  else if (mode === 'merge') resetMerge(repo, filesAt(repo, sha));
  else if (mode === 'mixed') {
    repo.index = { ...filesAt(repo, sha) };
    repo.unmerged = {};
  }
  repo.state.ORIG_HEAD = old;
  moveHead(repo, sha, `reset: moving to ${target ?? 'HEAD'}`, who(ctx));
  if (!repo.state.rebase) {
    if (mode === 'soft') { delete repo.state.CHERRY_PICK_HEAD; delete repo.state.REVERT_HEAD; delete repo.state.MERGE_MSG; delete repo.state.sequence; }
    else clearSequence(repo);
  }
  if (sha !== old) note(ctx, 'movedBack');
  if (mode === 'hard') return `HEAD is now at ${short(repo, sha)} ${subjectOf(repo, sha)}\n`;
  if (mode === 'mixed') return unstagedNote(repo);
  return '';
}

function unstagedNote(repo) {
  const s = status(repo);
  if (!s.unstaged.length) return '';
  return `Unstaged changes after reset:\n${s.unstaged.map((c) => `${c.kind === 'deleted' ? 'D' : 'M'}\t${c.path}\n`).join('')}`;
}

/** reset --merge: take back what differs from `to` in the index, keep other edits. */
function resetMerge(repo, to) {
  for (const [p, sha] of Object.entries(repo.index)) {
    if (sha !== to[p] && p in repo.work && putBlob({ objects: repo.objects }, repo.work[p]) !== sha) {
      fail(`error: Entry '${p}' not uptodate. Cannot merge.\nfatal: Could not reset index file to revision 'HEAD'.`, 128);
    }
  }
  for (const p of new Set([...Object.keys(repo.index), ...Object.keys(repo.unmerged), ...Object.keys(to)])) {
    if (!(p in repo.unmerged) && repo.index[p] === to[p]) continue;
    if (to[p]) { repo.index[p] = to[p]; repo.work[p] = blobText(repo, to[p]); }
    else { delete repo.index[p]; delete repo.work[p]; }
    delete repo.unmerged[p];
  }
}

/** Apply one commit (or its reverse) onto HEAD. Returns the merge result. */
function replay(ctx, sha, { reverse = false, mainline, verb } = {}) {
  const repo = ctx.repo;
  const c = commitOf(repo, sha);
  if (c.parents.length > 1 && !mainline) fail(`error: commit ${sha} is a merge but no -m option was given.\nfatal: ${verb} failed`, 128);
  if (mainline && c.parents.length < 2) fail(`error: mainline was specified but commit ${sha} is not a merge.\nfatal: ${verb} failed`, 128);
  if (mainline && !c.parents[mainline - 1]) fail(`error: commit ${sha} does not have parent ${mainline}\nfatal: ${verb} failed`, 128);
  const parent = c.parents[(mainline ?? 1) - 1];
  const mine = filesAt(repo, headSha(repo));
  const [base, theirs] = reverse ? [filesAt(repo, sha), filesAt(repo, parent)] : [filesAt(repo, parent), filesAt(repo, sha)];
  const name = `${reverse ? 'parent of ' : ''}${label(repo, sha)}`;
  return mergeTrees(repo, base, mine, theirs, { ours: 'HEAD', theirs: name });
}

function revertMessage(repo, sha, mainline) {
  const s = subjectOf(repo, sha);
  const title = s.startsWith('Revert "') && !s.startsWith('Revert "Revert "') ? `Reapply "${s.slice(8)}` : `Revert "${s}"`;
  let body = `This reverts commit ${sha}`;
  if (mainline) body += `, reversing\nchanges made to ${commitOf(repo, sha).parents[mainline - 1]}`;
  return `${title}\n\n${body}.\n`;
}

const pickMessage = (repo, sha, x) => {
  const m = commitOf(repo, sha).message;
  return x ? cleanMessage(`${m.replace(/\n$/, '')}${/\n\n\(cherry picked from/.test(m) ? '' : '\n'}\n(cherry picked from commit ${sha})`) : m;
};

/** Run a queue of picks or reverts, stopping at the first conflict. */
function sequence(ctx, seq) {
  const repo = ctx.repo;
  const picking = seq.kind === 'cherry-pick';
  const verb = seq.kind;
  let out = '';
  while (seq.todo.length) {
    const sha = seq.todo.shift();
    const result = replay(ctx, sha, { reverse: !picking, mainline: seq.mainline, verb });
    applyMerge(repo, result, verb);
    out += result.messages.map((m) => `${m}\n`).join('');
    const message = picking ? pickMessage(repo, sha, seq.x) : revertMessage(repo, sha, seq.mainline);
    if (!result.clean) {
      repo.state[picking ? 'CHERRY_PICK_HEAD' : 'REVERT_HEAD'] = sha;
      repo.state.MERGE_MSG = message;
      if (seq.todo.length) repo.state.sequence = seq; else delete repo.state.sequence;
      note(ctx, 'conflict');
      fail(`${out}error: could not ${picking ? 'apply' : 'revert'} ${short(repo, sha)}... ${subjectOf(repo, sha)}\nhint: After resolving the conflicts, mark them with\nhint: "git add/rm <pathspec>", then run\nhint: "git ${verb} --continue".\nhint: You can instead skip this commit with "git ${verb} --skip".\nhint: To abort and get back to the state before "git ${verb}",\nhint: run "git ${verb} --abort".`);
    }
    if (seq.noCommit) {
      if (!picking) repo.state.REVERT_HEAD = sha;
      continue;
    }
    const head = headSha(repo);
    const tree = writeTree(repo, repo.index);
    if (tree === commitOf(repo, head).tree) {
      if (!picking) { delete repo.state.sequence; fail(statusLong(repo).replace(/\n$/, '')); }
      repo.state[picking ? 'CHERRY_PICK_HEAD' : 'REVERT_HEAD'] = sha;
      repo.state.MERGE_MSG = message;
      if (seq.todo.length) repo.state.sequence = seq; else delete repo.state.sequence;
      fail(`${out}The previous ${verb} is now empty, possibly due to conflict resolution.\nIf you wish to commit it anyway, use:\n\n    git commit --allow-empty\n\nOtherwise, please use 'git ${verb} --skip'`);
    }
    // Cherry-picking onto the commit's own parent fast-forwards nothing here:
    // Git makes a new commit unless asked for --ff.
    const author = picking ? commitOf(repo, sha).author : who(ctx);
    const next = putCommit(repo, { tree, parents: [head], author, committer: who(ctx), message });
    moveHead(repo, next, `${verb}: ${subject(message)}`, who(ctx));
    out += summaryLine(repo, next) + commitStat(repo, next);
  }
  delete repo.state.sequence;
  return out;
}

function sequenceCmd(ctx, args, kind) {
  const repo = ctx.repo;
  const { flags, words } = parse(args, { values: ['m', 'mainline'] });
  known(flags, ['m', 'mainline', 'x', 'n', 'no-commit', 'no-edit', 'continue', 'abort', 'skip', 'quit'], kind);
  const headKey = kind === 'cherry-pick' ? 'CHERRY_PICK_HEAD' : 'REVERT_HEAD';
  const active = repo.state[headKey] || repo.state.sequence?.kind === kind;
  if (flags.continue || flags.abort || flags.skip || flags.quit) {
    if (!active) fail(`error: no cherry-pick or revert in progress\nfatal: ${kind} failed`, 128);
    const seq = repo.state.sequence ?? { kind, todo: [], start: headSha(repo) };
    if (flags.quit) { clearSequence(repo); return ''; }
    if (flags.abort) {
      resetMerge(repo, filesAt(repo, seq.start));
      moveHead(repo, seq.start, `reset: moving to ${seq.start}`, who(ctx));
      clearSequence(repo);
      return '';
    }
    if (flags.skip) {
      resetMerge(repo, filesAt(repo, headSha(repo)));
      moveHead(repo, headSha(repo), `reset: moving to ${headSha(repo)}`, who(ctx));
      delete repo.state[headKey];
      delete repo.state.MERGE_MSG;
      return sequence(ctx, seq);
    }
    let out = '';
    if (repo.state[headKey]) {
      if (Object.keys(repo.unmerged).length) fail(`error: Committing is not possible because you have unmerged files.\nhint: Fix them up in the work tree, and then use 'git add/rm <file>'\nhint: as appropriate to mark resolution and make a commit.\nfatal: Exiting because of an unresolved conflict.`, 128);
      out += commit(ctx, ['-m', repo.state.MERGE_MSG]);
      delete repo.state[headKey];
    }
    return out + sequence(ctx, seq);
  }
  if (repo.state.sequence || repo.state.CHERRY_PICK_HEAD || repo.state.REVERT_HEAD) {
    fail(`error: a ${repo.state.sequence?.kind ?? kind} is already in progress\nhint: try "git ${kind} (--continue | --abort | --quit)"\nfatal: ${kind} failed`, 128);
  }
  unmergedBlock(repo, kind === 'revert' ? 'Reverting' : 'Cherry-picking');
  if (!words.length) die(`empty commit set passed`);
  const todo = [];
  for (const w of words) {
    if (w.includes('..')) {
      const { include, exclude } = parseRange(repo, [w]);
      const list = topoOrder(repo, walk(repo, include, exclude));
      todo.push(...(kind === 'revert' ? list : list.reverse()));
    } else {
      const sha = revParse(repo, w);
      if (!sha) die(`bad revision '${w}'`);
      todo.push(sha);
    }
  }
  const head = filesAt(repo, headSha(repo));
  const paths = new Set([...Object.keys(head), ...Object.keys(repo.index)]);
  if ([...paths].some((p) => head[p] !== repo.index[p])) {
    fail(`error: your local changes would be overwritten by ${kind}.\nhint: commit your changes or stash them to proceed.\nfatal: ${kind} failed`, 128);
  }
  const mainline = last(flags.m ?? flags.mainline);
  return sequence(ctx, { kind, todo, start: headSha(repo), x: !!flags.x, noCommit: !!(flags.n || flags['no-commit']), mainline: mainline ? Number(mainline) : undefined });
}

// ------------------------------------------------------------------ merge
function mergeName(repo, word) {
  if (repo.refs[`refs/heads/${word}`]) return `branch '${word}'`;
  if (repo.refs[`refs/remotes/${word}`]) return `remote-tracking branch '${word}'`;
  if (repo.refs[`refs/tags/${word}`]) return `tag '${word}'`;
  return `commit '${word}'`;
}

function merge(ctx, args, pulled) {
  const repo = ctx.repo;
  const { flags, words } = parse(args, { values: ['m'] });
  known(flags, ['m', 'no-ff', 'ff', 'ff-only', 'squash', 'abort', 'continue', 'quit', 'no-edit', 'no-commit'], 'merge');
  if (flags.abort) {
    if (!repo.state.merging) die('There is no merge to abort (MERGE_HEAD missing).');
    resetMerge(repo, filesAt(repo, headSha(repo)));
    clearSequence(repo);
    moveHead(repo, headSha(repo), 'reset: moving to HEAD', who(ctx));
    return '';
  }
  if (flags.continue) {
    if (!repo.state.merging) die('There is no merge in progress (MERGE_HEAD missing).');
    return commit(ctx, ['-m', repo.state.MERGE_MSG]);
  }
  if (flags.quit) { clearSequence(repo); return ''; }
  if (repo.state.merging) fail('error: Merging is not possible because you have unmerged files.\nfatal: You have not concluded your merge (MERGE_HEAD exists).\nPlease, commit your changes before you merge.', 128);
  unmergedBlock(repo, 'Merging');
  if (repo.state.CHERRY_PICK_HEAD) die('You have not concluded your cherry-pick (CHERRY_PICK_HEAD exists).\nPlease, commit your changes before you merge.');
  const head = headSha(repo);
  let word = words[0];
  if (!word) {
    word = repo.upstream[currentBranch(repo)];
    if (!word) die('No commit specified and merge.defaultToUpstream not set.');
  }
  if (words.length > 1) fail('This simulator merges one branch at a time.', 129);
  const theirs = pulled?.sha ?? revParse(repo, word);
  if (!theirs) fail(`merge: ${word} - not something we can merge`);
  const action = pulled?.action ?? `merge ${word}`;
  if (isAncestor(repo, theirs, head)) return 'Already up to date.\n';
  const canFf = isAncestor(repo, head, theirs);
  if (flags['ff-only'] && !canFf) die('Not possible to fast-forward, aborting.');
  const result = mergeTrees(repo, baseSnapshot(repo, head, theirs), filesAt(repo, head), filesAt(repo, theirs),
    { ours: 'HEAD', theirs: pulled?.label ?? word });
  if (!mergeBases(repo, head, theirs).length) die('refusing to merge unrelated histories');

  if (flags.squash && flags['no-ff']) die('You cannot combine --squash with --no-ff.');
  const squashNote = () => {
    let text = 'Squashed commit of the following:\n\n';
    for (const s of walk(repo, [theirs], [head])) text += `${commitHeader(repo, s)}\n`;
    repo.state.MERGE_MSG = cleanMessage(text);
  };
  if (canFf && !flags['no-ff']) {
    switchFiles(repo, filesAt(repo, head), filesAt(repo, theirs), 'merge');
    repo.state.ORIG_HEAD = head;
    if (flags.squash) {
      // The files and staging area move forward; the branch stays put.
      squashNote();
      return `Updating ${short(repo, head)}..${short(repo, theirs)}\nFast-forward\nSquash commit -- not updating HEAD\n${shortStat(repo, filesAt(repo, head), filesAt(repo, theirs))}`;
    }
    moveHead(repo, theirs, `${action}: Fast-forward`, who(ctx));
    return `Updating ${short(repo, head)}..${short(repo, theirs)}\nFast-forward\n${shortStat(repo, filesAt(repo, head), filesAt(repo, theirs))}`;
  }
  // Git notes a refused merge in the reflog when staged changes are what stopped it.
  const refused = () => moveHead(repo, head, `${action}: updating HEAD`, who(ctx));
  const staged = filesAt(repo, head);
  if ([...new Set([...Object.keys(staged), ...Object.keys(repo.index)])].some((p) => staged[p] !== repo.index[p])) {
    refused();
    fail(`error: Your local changes to the following files would be overwritten by merge:\n${status(repo).staged.map((c) => `  ${c.path}\n`).join('')}Merge with strategy ort failed.`, 2);
  }
  applyMerge(repo, result, 'merge');
  repo.state.ORIG_HEAD = head;
  let out = result.messages.map((m) => `${m}\n`).join('');
  const into = currentBranch(repo);
  const suffix = into && !['main', 'master'].includes(into) ? ` into ${into}` : into ? '' : ' into HEAD';
  const custom = last(flags.m);
  const message = custom ? cleanMessage(custom) : `Merge ${pulled?.name ?? mergeName(repo, word)}${suffix}\n`;
  if (flags.squash) {
    squashNote();
    if (!result.clean) fail(`${out}Squash commit -- not updating HEAD\nAutomatic merge failed; fix conflicts and then commit the result.`);
    return `${out}Squash commit -- not updating HEAD\nAutomatic merge went well; stopped before committing as requested\n`;
  }
  if (!result.clean || flags['no-commit']) {
    repo.state.merging = true;
    repo.state.MERGE_HEAD = theirs;
    repo.state.MERGE_MSG = message;
    if (!result.clean) repo.state.conflicted = Object.keys(result.conflicts).sort(bytewise);
    if (result.clean) return `${out}Automatic merge went well; stopped before committing as requested\n`;
    note(ctx, 'conflict');
    fail(`${out}Automatic merge failed; fix conflicts and then commit the result.`);
  }
  const sha = putCommit(repo, { tree: writeTree(repo, repo.index), parents: [head, theirs], author: who(ctx), committer: who(ctx), message });
  moveHead(repo, sha, `${action}: Merge made by the 'ort' strategy.`, who(ctx));
  return `${out}Merge made by the 'ort' strategy.\n${shortStat(repo, filesAt(repo, head), filesAt(repo, sha))}`;
}

// ------------------------------------------------------------------ rebase
const patchId = (repo, sha) => commitPatch(repo, sha).replace(/^(index .*|@@.*)$/gm, '');

export function rebasePlan(repo, { upstream, onto }) {
  const head = headSha(repo);
  const range = topoOrder(repo, walk(repo, [head], [upstream])).reverse().filter((s) => commitOf(repo, s).parents.length < 2);
  const theirs = new Set(walk(repo, [upstream], [head]).filter((s) => commitOf(repo, s).parents.length < 2).map((s) => patchId(repo, s)));
  return { onto, todo: range.filter((s) => !theirs.has(patchId(repo, s))), skipped: range.filter((s) => theirs.has(patchId(repo, s))) };
}

function detachTo(ctx, sha, msg) {
  const repo = ctx.repo;
  switchFiles(repo, filesAt(repo, headSha(repo)), filesAt(repo, sha));
  pointHead(repo, { sha }, msg, who(ctx));
}

function finishRebase(ctx) {
  const repo = ctx.repo;
  const r = repo.state.rebase;
  const head = headSha(repo);
  delete repo.state.rebase;
  delete repo.state.MERGE_MSG;
  delete repo.state.REBASE_HEAD;
  if (r.branch) {
    const ref = `refs/heads/${r.branch}`;
    const before = repo.refs[ref];
    repo.refs[ref] = head;
    if (before !== head) log(repo, ref, before, head, `${ctx.rebaseName ?? 'rebase'} (finish): ${ref} onto ${r.onto}`, who(ctx));
    repo.head = { ref };
    log(repo, 'HEAD', head, head, `${ctx.rebaseName ?? 'rebase'} (finish): returning to ${ref}`, who(ctx));
    if (before !== head) note(ctx, 'rewrote');
    return `Successfully rebased and updated ${ref}.\n`;
  }
  note(ctx, 'rewrote');
  return 'Successfully rebased and updated detached HEAD.\n';
}

const chainMessage = (chain) => {
  let out = `# This is a combination of ${chain.length} commits.\n# This is the 1st commit message:\n\n${chain[0].message}`;
  chain.slice(1).forEach((x, i) => {
    out += x.action === 'squash'
      ? `\n# This is the commit message #${i + 2}:\n\n${x.message}`
      : `\n# The commit message #${i + 2} will be skipped:\n\n${x.message.replace(/\n$/, '').split('\n').map((l) => (l ? `# ${l}` : '#')).join('\n')}\n`;
  });
  return out;
};

/** Commit the index as the result of one todo item. */
function commitStep(ctx, item, message, kind) {
  const repo = ctx.repo;
  const c = commitOf(repo, item.sha);
  const head = headSha(repo);
  const tree = writeTree(repo, repo.index);
  if (item.action === 'squash' || item.action === 'fixup') {
    const prev = commitOf(repo, head);
    const r = repo.state.rebase;
    // While more squashes follow, Git keeps its commented working message.
    r.chain ??= [{ action: 'first', message: prev.message }];
    r.chain.push({ action: item.action, message: c.message });
    const more = ['squash', 'fixup'].includes(r.todo[0]?.action);
    const squashed = r.chain.some((x) => x.action === 'squash');
    let combined;
    if (more) combined = chainMessage(r.chain);
    else {
      combined = message ?? (squashed ? cleanMessage(r.chain.filter((x) => x.action !== 'fixup').map((x) => x.message).join('\n')) : r.chain[0].message);
      delete r.chain;
    }
    const sha = putCommit(repo, { tree, parents: prev.parents, author: prev.author, committer: who(ctx), message: combined });
    moveHead(repo, sha, `${ctx.rebaseName ?? 'rebase'} (${kind ?? item.action}): ${combined.split('\n')[0]}`, who(ctx));
    return sha;
  }
  const text = message ?? c.message;
  const sha = putCommit(repo, { tree, parents: [head], author: c.author, committer: who(ctx), message: text });
  moveHead(repo, sha, `${ctx.rebaseName ?? 'rebase'} (${kind ?? (item.action === 'edit' ? 'pick' : item.action)}): ${subject(text)}`, who(ctx));
  return sha;
}

function runRebase(ctx, out = '') {
  const repo = ctx.repo;
  const r = repo.state.rebase;
  while (r.todo.length) {
    const item = r.todo[0];
    const c = commitOf(repo, item.sha);
    const squashing = item.action === 'squash' || item.action === 'fixup';
    r.todo.shift();
    r.done.push(item);
    if (item.action === 'drop') continue;
    const head = headSha(repo);
    const reschedule = (move) => {
      try {
        move();
      } catch (error) {
        r.todo.unshift(item);
        r.stopped = 'edit';
        r.amend = head;
        error.message += `\nhint: Could not execute the todo command. It has been rescheduled:\nhint: move the file out of the way, then run "git rebase --continue".`;
        throw error;
      }
    };
    if (!squashing && c.parents[0] === head) {
      reschedule(() => switchFiles(repo, filesAt(repo, head), filesAt(repo, item.sha)));
      moveHead(repo, item.sha, `${ctx.rebaseName ?? 'rebase'}: fast-forward`, who(ctx));
      if (item.action === 'reword') {
        const message = item.message ? cleanMessage(item.message) : c.message;
        const sha = putCommit(repo, { tree: c.tree, parents: c.parents, author: c.author, committer: who(ctx), message });
        moveHead(repo, sha, `${ctx.rebaseName ?? 'rebase'} (reword): ${subject(message)}`, who(ctx));
      }
    } else {
      const result = replay(ctx, item.sha, { verb: 'rebase', mainline: undefined });
      reschedule(() => applyMerge(repo, result, 'merge'));
      out += result.messages.map((m) => `${m}\n`).join('');
      if (!result.clean) {
        r.stopped = 'conflict';
        r.current = item;
        repo.state.REBASE_HEAD = item.sha;
        note(ctx, 'conflict');
        fail(`${out}error: could not apply ${short(repo, item.sha)}... ${subjectOf(repo, item.sha)}\nhint: Resolve all conflicts manually, mark them as resolved with\nhint: "git add/rm <conflicted_files>", then run "git rebase --continue".\nhint: You can instead skip this commit: run "git rebase --skip".\nhint: To abort and get back to the state before "git rebase", run "git rebase --abort".\nCould not apply ${short(repo, item.sha)}... ${subjectOf(repo, item.sha)}`);
      }
      const tree = writeTree(repo, repo.index);
      const startedEmpty = !!c.parents.length && c.tree === commitOf(repo, c.parents[0]).tree;
      if (tree === commitOf(repo, head).tree && !startedEmpty && !squashing) {
        out += `dropping ${item.sha} ${subjectOf(repo, item.sha)} -- patch contents already upstream\n`;
        continue;
      }
      commitStep(ctx, item, item.message && (item.action === 'reword' || squashing) ? cleanMessage(item.message) : undefined);
    }
    if (item.action === 'edit') {
      r.stopped = 'edit';
      r.amend = headSha(repo);
      return `${out}Stopped at ${short(repo, item.sha)}...  ${subjectOf(repo, item.sha)}\nYou can amend the commit now, with\n\n  git commit --amend\n\nOnce you are satisfied with your changes, run\n\n  git rebase --continue\n`;
    }
  }
  return out + finishRebase(ctx);
}

const ACTIONS = { p: 'pick', pick: 'pick', r: 'reword', reword: 'reword', e: 'edit', edit: 'edit', s: 'squash', squash: 'squash', f: 'fixup', fixup: 'fixup', d: 'drop', drop: 'drop' };

function rebase(ctx, args) {
  const repo = ctx.repo;
  const { flags, words } = parse(args, { values: ['onto'] });
  known(flags, ['onto', 'i', 'interactive', 'continue', 'abort', 'skip', 'quit', 'autosquash', 'root'], 'rebase');
  const r = repo.state.rebase;
  if (flags.continue || flags.abort || flags.skip || flags.quit) {
    if (!r) die('no rebase in progress?');
    if (flags.quit) { delete repo.state.rebase; return ''; }
    if (flags.abort) {
      forceFiles(repo, filesAt(repo, r.orig));
      const head = r.branch ? { ref: `refs/heads/${r.branch}` } : { sha: r.orig };
      pointHead(repo, head, `${ctx.rebaseName ?? 'rebase'} (abort): returning to ${r.branch ? `refs/heads/${r.branch}` : r.orig}`, who(ctx));
      delete repo.state.rebase;
      delete repo.state.MERGE_MSG;
      delete repo.state.REBASE_HEAD;
      return '';
    }
    if (flags.skip) {
      forceFiles(repo, filesAt(repo, headSha(repo)));
      delete r.stopped;
      return runRebase(ctx);
    }
    if (Object.keys(repo.unmerged).length) {
      fail(`${Object.keys(repo.unmerged).map((p) => `${p}: needs merge`).join('\n')}\nYou must edit all merge conflicts and then\nmark them as resolved using git add`);
    }
    let out = '';
    const unstaged = status(repo).unstaged;
    if (unstaged.length) fail('error: cannot rebase: You have unstaged changes.\nerror: Please commit or stash them.');
    const tree = writeTree(repo, repo.index);
    if (r.stopped === 'conflict') {
      if (tree !== commitOf(repo, headSha(repo)).tree) {
        const squash = r.current.action === 'squash' || r.current.action === 'fixup';
        const sha = commitStep(ctx, r.current, r.current.message ? cleanMessage(r.current.message) : undefined, squash ? undefined : 'continue');
        out += summaryLine(repo, sha).replace('[detached HEAD', '[detached HEAD') + commitStat(repo, sha);
      }
    } else if (tree !== commitOf(repo, headSha(repo)).tree) {
      // Stopped at "edit" with something staged: fold it into that commit.
      if (headSha(repo) !== r.amend) fail('error: you have staged changes in your working tree\nIf these changes are meant to be squashed into the previous commit, run:\n\n  git commit --amend\n\nOnce you are satisfied, run:\n\n  git rebase --continue');
      const prev = commitOf(repo, headSha(repo));
      const sha = putCommit(repo, { ...prev, tree, committer: who(ctx) });
      moveHead(repo, sha, `${ctx.rebaseName ?? 'rebase'} (continue): ${subject(prev.message)}`, who(ctx));
    }
    delete r.stopped;
    delete repo.state.REBASE_HEAD;
    return runRebase(ctx, out);
  }
  if (r) die('It seems that there is already a rebase-merge directory, and\nI wonder if you are in the middle of another rebase.\nIf that is the case, please try\n\tgit rebase (--continue | --abort | --skip)');
  const interactive = !!(flags.i || flags.interactive);
  const ontoName = last(flags.onto);
  const [upstreamName = repo.upstream[currentBranch(repo)], branchName] = words;
  if (!upstreamName && !flags.root) fail('There is no tracking information for the current branch.\nPlease specify which branch you want to rebase against.\n\n    git rebase <branch>');
  if (branchName && branchName !== currentBranch(repo)) goTo(ctx, branchName);
  requireClean(repo, 'rebase');
  const upstream = revParse(repo, upstreamName);
  if (!upstream) die(`invalid upstream '${upstreamName}'`);
  const onto = ontoName ? commitish(repo, ontoName) : upstream;
  const head = headSha(repo);
  const plan = rebasePlan(repo, { upstream, onto });
  const branch = currentBranch(repo);
  let todo = plan.todo.map((sha) => ({ action: 'pick', sha }));

  if (interactive) {
    if (ctx.todo === undefined) {
      const e = new GitError('Git would open your editor with the list of commits.', 1);
      e.needsTodo = { todo, onto };
      throw e;
    }
    todo = ctx.todo.map((t) => {
      const action = ACTIONS[t.action];
      const sha = revParse(repo, t.sha);
      if (!action || !sha) die(`could not parse '${t.action} ${t.sha}'`);
      return { action, sha, message: t.message };
    });
    if (!todo.length || todo.every((t) => t.action === 'drop') && !ctx.todo.length) fail('error: nothing to do');
    if (todo.find((t) => t.action !== 'drop' && (t.action === 'squash' || t.action === 'fixup')) === todo.find((t) => t.action !== 'drop')) {
      fail("error: cannot 'fixup' without a previous commit", 1);
    }
  } else {
    const fork = mergeBases(repo, head, onto);
    const linear = plan.todo.every((s) => commitOf(repo, s).parents.length === 1);
    if (onto === upstream && fork.length === 1 && fork[0] === onto && linear && !plan.skipped.length
      && walk(repo, [head], [onto]).every((s) => commitOf(repo, s).parents.length === 1)) {
      return `Current branch ${branch ?? 'HEAD'} is up to date.\n`;
    }
    if (!plan.todo.length && !plan.skipped.length && isAncestor(repo, head, onto)) {
      // Nothing of our own: just fast-forward.
      repo.state.ORIG_HEAD = head;
      detachTo(ctx, onto, `${ctx.rebaseName ?? 'rebase'} (start): checkout ${ontoName ?? upstreamName}`);
      repo.state.rebase = { branch, onto, orig: head, todo: [], done: [] };
      return finishRebase(ctx);
    }
  }
  let out = '';
  if (!interactive) for (const s of plan.skipped) out += `warning: skipped previously applied commit ${short(repo, s)}\n`;
  repo.state.ORIG_HEAD = head;
  repo.state.rebase = { branch, onto, orig: head, todo, done: [], interactive };
  // Interactive rebases keep unchanged leading picks as they are.
  let start = onto;
  if (interactive) {
    const r2 = repo.state.rebase;
    while (r2.todo.length && r2.todo[0].action === 'pick' && commitOf(repo, r2.todo[0].sha).parents[0] === start) {
      start = r2.todo[0].sha;
      r2.done.push(r2.todo.shift());
    }
  }
  try {
    detachTo(ctx, start, `${ctx.rebaseName ?? 'rebase'} (start): checkout ${ontoName ?? upstreamName}`);
  } catch (error) {
    delete repo.state.rebase; // nothing has moved, so there is no rebase to continue
    error.message += '\nerror: could not detach HEAD';
    throw error;
  }
  return runRebase(ctx, out);
}

// ------------------------------------------------------------------ reflog, stash
function reflogCmd(ctx, args) {
  const repo = ctx.repo;
  const { flags, words } = parse(args, { values: ['n', 'expire', 'expire-unreachable'] });
  const sub = ['show', 'expire', 'delete', 'exists'].includes(words[0]) ? words.shift() : 'show';
  if (sub === 'expire') {
    const when = last(flags.expire ?? flags['expire-unreachable']);
    if (when !== 'now' && when !== 'all') return '';
    for (const name of Object.keys(repo.reflogs)) {
      if (name !== 'refs/stash') repo.reflogs[name] = [];
    }
    note(ctx, 'expired');
    return '';
  }
  if (sub !== 'show') fail(`This simulator doesn't support "git reflog ${sub}".`, 129);
  const want = words[0] ?? 'HEAD';
  const name = want === 'HEAD' ? 'HEAD' : want === 'stash' ? 'refs/stash' : fullRefName(repo, want);
  if (!name) commitish(repo, want);
  const shown = name.startsWith('refs/remotes/') ? name : want.replace(/^refs\/heads\//, '');
  const list = [...(repo.reflogs[name] ?? [])].reverse();
  const limit = Number(last(flags.n) ?? Infinity);
  return list.map((e, i) => [e, i]).filter(([e]) => e.new).slice(0, limit)
    .map(([e, i]) => `${short(repo, e.new)} ${shown}@{${i}}: ${e.msg}\n`).join('');
}

function stashPush(ctx, { message, includeUntracked }) {
  const repo = ctx.repo;
  const head = headSha(repo);
  if (!head) die('You do not have the initial commit yet');
  if (Object.keys(repo.unmerged).length) fail(`${Object.keys(repo.unmerged).map((p) => `${p}: needs merge`).join('\n')}\nerror: could not write index`);
  const s = status(repo);
  const extra = includeUntracked ? untracked(repo) : [];
  if (!s.staged.length && !s.unstaged.length && !extra.length) return 'No local changes to save\n';
  const branch = currentBranch(repo) ?? '(no branch)';
  const tip = `${short(repo, head)} ${subjectOf(repo, head)}`;
  const me = who(ctx);
  const indexCommit = putCommit(repo, { tree: writeTree(repo, repo.index), parents: [head], author: me, committer: me, message: `index on ${branch}: ${tip}\n` });
  const parents = [head, indexCommit];
  if (includeUntracked) {
    const files = Object.fromEntries(extra.map((p) => [p, putBlob(repo, repo.work[p])]));
    parents.push(putCommit(repo, { tree: writeTree(repo, files), parents: [], author: me, committer: me, message: `untracked files on ${branch}: ${tip}\n` }));
  }
  const files = {};
  // Git records the working copy of anything in the index or in HEAD. A file that was
  // only ever staged and then deleted from disk keeps its staged content.
  const committed = filesAt(repo, head);
  for (const p of new Set([...Object.keys(repo.index), ...Object.keys(committed)])) {
    if (p in repo.work) files[p] = putBlob(repo, repo.work[p]);
    else if (!(p in committed)) files[p] = repo.index[p];
  }
  const title = message ? `On ${branch}: ${message}` : `WIP on ${branch}: ${tip}`;
  const sha = putCommit(repo, { tree: writeTree(repo, files), parents, author: me, committer: me, message: title });
  setRef(repo, 'refs/stash', sha, title, me);
  for (const p of extra) delete repo.work[p];
  forceFiles(repo, filesAt(repo, head));
  moveHead(repo, head, 'reset: moving to HEAD', me);
  return `Saved working directory and index state ${title}\n`;
}

const stashList = (repo) => [...(repo.reflogs['refs/stash'] ?? [])].reverse();

function stashAt(repo, word) {
  const list = stashList(repo);
  if (!word) {
    if (!list.length) fail('No stash entries found.');
    return { sha: list[0].new, index: 0, name: 'refs/stash@{0}' };
  }
  const m = /^(?:stash@\{(\d+)\}|(\d+))$/.exec(word);
  if (m) {
    const i = Number(m[1] ?? m[2]);
    if (i >= list.length) die(`log for 'stash' only has ${list.length} entries`);
    return { sha: list[i].new, index: i, name: `stash@{${i}}` };
  }
  const sha = revParse(repo, word);
  if (!sha || commitOf(repo, sha).parents.length < 2) fail(`error: '${word}' is not a stash-like commit`);
  return { sha, index: -1, name: word };
}

function stashDrop(repo, at) {
  const log_ = repo.reflogs['refs/stash'];
  log_.splice(log_.length - 1 - at.index, 1);
  if (log_.length) repo.refs['refs/stash'] = log_[log_.length - 1].new;
  else deleteRef(repo, 'refs/stash');
  return `Dropped ${at.name} (${at.sha})\n`;
}

function stashApply(ctx, at) {
  const repo = ctx.repo;
  const w = commitOf(repo, at.sha);
  const [base, , extra] = w.parents;
  unmergedBlock(repo, 'Applying a stash');
  const ours = { ...repo.index };
  const result = mergeTrees(repo, filesAt(repo, base), ours, filesAt(repo, at.sha), { ours: 'Updated upstream', theirs: 'Stashed changes' });
  const touched = [...new Set([...Object.keys(ours), ...Object.keys(result.files), ...Object.keys(result.conflicts)])].filter((p) => result.conflicts[p] || ours[p] !== result.files[p]);
  const dirty = touched.filter((p) => (p in repo.work ? putBlob({ objects: repo.objects }, repo.work[p]) : undefined) !== ours[p]);
  // Git puts the untracked files back even when the merge is refused.
  const untrackedOnDisk = extra ? filesAt(repo, extra) : {};
  if (dirty.length) for (const [p, sha] of Object.entries(untrackedOnDisk)) repo.work[p] ??= blobText(repo, sha);
  if (dirty.length) fail(`error: Your local changes to the following files would be overwritten by merge:\n${dirty.map((p) => `\t${p}\n`).join('')}Please commit your changes or stash them before you merge.\nAborting`);
  for (const p of touched) {
    if (result.conflicts[p]) {
      delete repo.index[p];
      repo.unmerged[p] = result.conflicts[p];
      repo.work[p] = result.contents[p];
    } else if (result.files[p]) {
      repo.work[p] = blobText(repo, result.files[p]);
      if (!(p in ours)) repo.index[p] = result.files[p]; // newly added files stay staged
      else if (!result.clean) repo.index[p] = result.files[p];
    } else {
      delete repo.work[p];
      if (!result.clean) delete repo.index[p];
    }
  }
  // Untracked files come back last, so the rest is already applied if one is in the way.
  const blocked = Object.keys(untrackedOnDisk).filter((p) => p in repo.work);
  for (const [p, sha] of Object.entries(untrackedOnDisk)) repo.work[p] ??= blobText(repo, sha);
  if (blocked.length) fail(`${blocked.map((p) => `${p} already exists, no checkout`).join('\n')}\nerror: could not restore untracked files from stash`);
  const out = result.messages.map((m) => `${m}\n`).join('');
  if (!result.clean) note(ctx, 'conflict');
  return { out, clean: result.clean };
}

function stash(ctx, args) {
  const repo = ctx.repo;
  const subs = ['push', 'save', 'pop', 'apply', 'list', 'drop', 'show', 'clear', 'branch'];
  const sub = subs.includes(args[0]) ? args[0] : 'push';
  const rest = subs.includes(args[0]) ? args.slice(1) : args;
  const { flags, words } = parse(rest, { values: ['m', 'message'] });
  known(flags, ['m', 'message', 'u', 'include-untracked', 'p', 'patch', 'q', 'quiet'], 'stash');
  if (sub === 'push' || sub === 'save') {
    if (sub === 'push' && words.length) fail('This simulator stashes everything: leave the file names off.', 129);
    return stashPush(ctx, { message: last(flags.m ?? flags.message) ?? (words.join(' ') || null), includeUntracked: !!(flags.u || flags['include-untracked']) });
  }
  if (sub === 'list') return stashList(repo).map((e, i) => `stash@{${i}}: ${e.msg}\n`).join('');
  if (sub === 'clear') { deleteRef(repo, 'refs/stash'); return ''; }
  if (sub === 'show') {
    const at = stashAt(repo, words[0]);
    const base = commitOf(repo, at.sha).parents[0];
    const from = filesAt(repo, base), to = filesAt(repo, at.sha);
    return flags.p || flags.patch ? patch(repo, from, to) : shortStat(repo, from, to, undefined, { modes: false });
  }
  if (sub === 'drop') {
    const at = stashAt(repo, words[0]);
    if (at.index < 0) fail(`error: '${words[0]}' is not a stash reference`);
    return stashDrop(repo, at);
  }
  if (sub === 'branch') {
    const [name, word] = words;
    const at = stashAt(repo, word);
    let out = switchNew(ctx, name, commitOf(repo, at.sha).parents[0]);
    out += stashApply(ctx, at).out + statusLong(repo);
    return at.index >= 0 ? out + stashDrop(repo, at) : out;
  }
  const at = stashAt(repo, words[0]);
  if (sub === 'pop' && at.index < 0) fail(`error: '${words[0]}' is not a stash reference`);
  const applied = stashApply(ctx, at);
  let out = applied.out + statusLong(repo);
  if (!applied.clean) fail(`${out}${sub === 'pop' ? 'The stash entry is kept in case you need it again.' : ''}`);
  if (sub === 'pop') out += stashDrop(repo, at);
  return out;
}

// ------------------------------------------------------------------ bisect
function bisectPick(repo) {
  const b = repo.state.bisect;
  const list = topoOrder(repo, walk(repo, [b.bad], b.good)).reverse(); // oldest first
  const inList = new Set(list);
  const weigh = (sha) => {
    let n = 0;
    for (const a of ancestors(repo, sha)) if (inList.has(a)) n++;
    return n;
  };
  const all = list.length;
  const weights = list.map(weigh);
  let chosen = -1;
  for (let i = 0; i < all && chosen < 0; i++) {
    // Git does not take the shortcut on commits with no parent left in play.
    if (!commitOf(repo, list[i]).parents.some((p) => inList.has(p))) continue;
    const diff = 2 * weights[i] - all;
    if ((diff >= -1 && diff <= 1) || Math.abs(diff) < Math.floor(all / 1024)) chosen = i;
  }
  if (chosen < 0) {
    let bestDistance = -1;
    for (let i = 0; i < all; i++) {
      const d = Math.min(weights[i], all - weights[i]);
      if (d > bestDistance) { bestDistance = d; chosen = i; }
    }
  }
  return { sha: list[chosen], all, reaches: weights[chosen] };
}

const bisectSteps = (all) => {
  if (all < 3) return 0;
  const n = Math.floor(Math.log2(all));
  const e = 2 ** n;
  return e < 3 * (all - e) ? n : n - 1;
};

function bisectNext(ctx) {
  const repo = ctx.repo;
  const b = repo.state.bisect;
  if (!b.bad && !b.good.length) return 'status: waiting for both good and bad commits\n';
  if (!b.bad) return `status: waiting for bad commit, ${b.good.length} good commit${b.good.length > 1 ? 's' : ''} known\n`;
  if (!b.good.length) return 'status: waiting for good commit(s), bad commit known\n';
  for (const g of b.good) {
    if (g === b.bad) die(`bad revision: the commit ${g} was marked both good and bad`);
    if (!isAncestor(repo, g, b.bad)) die(`Some good revs are not ancestors of the bad rev.\ngit bisect cannot work properly in this case.\nMaybe you mistook good and bad revs?`);
  }
  const pick = bisectPick(repo);
  if (!pick.sha || pick.sha === b.bad) {
    b.found = b.bad;
    note(ctx, 'bisected', b.bad);
    return `${b.bad} is the first bad commit\n${commitHeader(repo, b.bad)}\n${shortStat(repo, filesAt(repo, commitOf(repo, b.bad).parents[0]), filesAt(repo, b.bad), undefined, { modes: false })}`;
  }
  const before = fromName(repo);
  switchFiles(repo, filesAt(repo, headSha(repo)), filesAt(repo, pick.sha));
  pointHead(repo, { sha: pick.sha }, `checkout: moving from ${before} to ${pick.sha}`, who(ctx));
  const left = pick.all - pick.reaches - 1;
  const steps = bisectSteps(pick.all);
  return `Bisecting: ${left} revision${left === 1 ? '' : 's'} left to test after this (roughly ${steps} step${steps === 1 ? '' : 's'})\n[${pick.sha}] ${subjectOf(repo, pick.sha)}\n`;
}

function bisect(ctx, args) {
  const repo = ctx.repo;
  const [sub, ...rest] = args;
  let b = repo.state.bisect;
  if (sub === 'start') {
    const [bad, ...good] = parse(rest).words;
    const start = b?.start ?? currentBranch(repo) ?? headSha(repo);
    b = repo.state.bisect = { start, bad: bad ? commitish(repo, bad) : null, good: good.map((g) => commitish(repo, g)), log: [`git bisect start${rest.length ? ` ${rest.join(' ')}` : ''}`] };
    return bisectNext(ctx);
  }
  if (sub === 'reset') {
    if (!b) return 'We are not bisecting.\n';
    delete repo.state.bisect;
    return goTo(ctx, rest[0] ?? b.start);
  }
  if (sub === 'good' || sub === 'bad' || sub === 'old' || sub === 'new') {
    if (!b) die('You need to start by "git bisect start"');
    const bad = sub === 'bad' || sub === 'new';
    const shas = (rest.length ? rest : ['HEAD']).map((r) => commitish(repo, r));
    for (const sha of shas) {
      if (bad) b.bad = sha;
      else if (!b.good.includes(sha)) b.good.push(sha);
      b.log.push(`git bisect ${bad ? 'bad' : 'good'} ${sha}`);
    }
    return bisectNext(ctx);
  }
  if (sub === 'log') {
    if (!b) die('We are not bisecting.');
    return `${b.log.join('\n')}\n`;
  }
  if (sub === 'run') {
    if (!b?.bad || !b.good.length) die('bisect run failed: you need to give a bad and a good commit first');
    if (rest.join(' ') !== 'run-tests' && rest.join(' ') !== './run-tests') fail('In this game the only test script is "run-tests".', 129);
    if (!ctx.test) fail('This repository has no tests to run.', 1);
    let out = '';
    for (let i = 0; i < 40 && !b.found; i++) {
      const ok = ctx.test(repo.work);
      out += `running 'run-tests'\n${bisect(ctx, [ok ? 'good' : 'bad'])}`;
    }
    return `${out}bisect found first bad commit\n`;
  }
  fail(`usage: git bisect (start|bad|good|reset|log|run)`, 129);
  return '';
}

// ------------------------------------------------------------------ clean, fsck, gc, inspection
function clean(ctx, args) {
  const repo = ctx.repo;
  const { flags } = parse(args);
  known(flags, ['f', 'force', 'd', 'n', 'dry-run', 'x', 'q'], 'clean');
  const dry = flags.n || flags['dry-run'];
  if (!dry && !flags.f && !flags.force) die('clean.requireForce defaults to true and neither -i, -n, nor -f given; refusing to clean');
  const tracked = new Set([...Object.keys(repo.index), ...Object.keys(repo.unmerged)]);
  const doomed = Object.keys(repo.work).filter((p) => !tracked.has(p) && (flags.x || !isIgnored(repo, p))).sort(bytewise);
  const shown = [], gone = [];
  for (const p of doomed) {
    const parts = p.split('/');
    let dir = null;
    for (let i = 1; i < parts.length && !dir; i++) {
      const d = `${parts.slice(0, i).join('/')}/`;
      if (![...tracked].some((t) => t.startsWith(d))) dir = d;
    }
    if (dir && !flags.d) continue;
    gone.push(p);
    const name = dir ?? p;
    if (!shown.includes(name)) shown.push(name);
  }
  if (!dry) for (const p of gone) delete repo.work[p];
  return shown.map((p) => `${dry ? 'Would remove' : 'Removing'} ${p}\n`).join('');
}

function fsck(ctx, args) {
  const repo = ctx.repo;
  const { flags } = parse(args);
  known(flags, ['unreachable', 'lost-found', 'no-reflogs', 'dangling', 'full'], 'fsck');
  const seen = reachable(repo, { reflogs: !flags['no-reflogs'] });
  seen.add('4b825dc642cb6eb9a060e54bf8d69288fbee4904'); // the empty tree is built into Git
  const lost = Object.keys(repo.objects).filter((s) => !seen.has(s));
  const referenced = new Set();
  for (const s of lost) {
    const o = repo.objects[s];
    if (o.type === 'commit') { referenced.add(o.tree); o.parents.forEach((p) => referenced.add(p)); }
    if (o.type === 'tree') o.entries.forEach((e) => referenced.add(e.sha));
  }
  const list = flags.unreachable ? lost : lost.filter((s) => !referenced.has(s));
  const word = flags.unreachable ? 'unreachable' : 'dangling';
  return list.sort().map((s) => `${word} ${repo.objects[s].type} ${s}\n`).join('');
}

function gc(ctx, args) {
  const repo = ctx.repo;
  const { flags } = parse(args);
  known(flags, ['prune', 'aggressive', 'quiet'], 'gc');
  if (flags.prune !== 'now') return '';
  const keep = reachable(repo);
  for (const s of Object.keys(repo.objects)) if (!keep.has(s)) delete repo.objects[s];
  note(ctx, 'pruned');
  return '';
}

function catFile(ctx, args) {
  const repo = ctx.repo;
  const { flags, words } = parse(args);
  const rev = words[0];
  if (!rev) die('usage: git cat-file (-t | -p) <object>');
  let sha;
  const colon = rev.indexOf(':');
  if (colon >= 0) sha = filesAt(repo, commitish(repo, rev.slice(0, colon)))[rev.slice(colon + 1)];
  else if (rev.endsWith('^{tree}')) sha = commitOf(repo, commitish(repo, rev.slice(0, -7))).tree;
  else sha = revParse(repo, rev);
  const o = sha && repo.objects[sha];
  if (!o) die(`Not a valid object name ${rev}`);
  if (flags.t) return `${o.type}\n`;
  if (o.type === 'blob') return o.data;
  if (o.type === 'tree') return o.entries.map((e) => `${e.dir ? '040000 tree' : '100644 blob'} ${e.sha}\t${e.name}\n`).join('');
  const id = (w) => `${w.name} <${w.email}> ${w.time} +0000`;
  return `tree ${o.tree}\n${o.parents.map((p) => `parent ${p}\n`).join('')}author ${id(o.author)}\ncommitter ${id(o.committer)}\n\n${o.message}`;
}

function revParseCmd(ctx, args) {
  const { flags, words } = parse(args);
  return words.map((w) => {
    if (flags['abbrev-ref']) return `${w === 'HEAD' ? currentBranch(ctx.repo) ?? 'HEAD' : w}\n`;
    const sha = revParse(ctx.repo, w);
    if (!sha) die(`ambiguous argument '${w}': unknown revision or path not in the working tree.`);
    return `${flags.short ? short(ctx.repo, sha) : sha}\n`;
  }).join('');
}

const lsFiles = (ctx, args) => {
  const { flags } = parse(args);
  const repo = ctx.repo;
  const paths = [...new Set([...Object.keys(repo.index), ...Object.keys(repo.unmerged)])].sort(bytewise);
  if (!flags.s && !flags.u) return paths.map((p) => `${p}\n`).join('');
  return paths.map((p) => {
    if (repo.unmerged[p]) return repo.unmerged[p].map((sha, i) => (sha ? `100644 ${sha} ${i}\t${p}\n` : '')).join('');
    return flags.u ? '' : `100644 ${repo.index[p]} 0\t${p}\n`;
  }).join('');
};

function blame(ctx, args) {
  const repo = ctx.repo;
  const { words, paths } = parse(args);
  const file = paths?.[0] ?? words[words.length - 1];
  const rev = words.length > 1 ? words[0] : 'HEAD';
  const tip = commitish(repo, rev);
  const textAt = (sha, name = file) => blobText(repo, filesAt(repo, sha)[name]);
  if (!filesAt(repo, tip)[file]) die(`no such path '${file}' in ${rev}`);
  const lines = splitLines(textAt(tip));
  const owner = new Array(lines.length).fill(null);
  // Each commit passes the lines it did not change up to its parents.
  const pending = new Map([[tip, lines.map((_, i) => [i, i])]]);
  const names = new Map([[tip, file]]); // the file may have had another name further back
  for (const sha of topoOrder(repo, walk(repo, [tip]))) {
    let mine = pending.get(sha);
    if (!mine) continue;
    const name = names.get(sha);
    const here = splitLines(textAt(sha, name));
    for (const parent of commitOf(repo, sha).parents) {
      if (!mine.length) continue;
      const files = filesAt(repo, parent);
      const old = files[name] ? name : changes(repo, files, filesAt(repo, sha)).find((c) => c.kind === 'renamed' && c.path === name)?.oldPath;
      if (!old) continue;
      names.set(parent, old);
      const before = splitLines(textAt(parent, old));
      const map = new Map();
      let i = 0, j = 0;
      for (const c of [...diffLines(before, here), { i1: before.length, n1: 0, i2: here.length, n2: 0 }]) {
        while (i < c.i1 && j < c.i2) map.set(j++, i++);
        i = c.i1 + c.n1;
        j = c.i2 + c.n2;
      }
      const passed = mine.filter(([, at]) => map.has(at)).map(([line, at]) => [line, map.get(at)]);
      mine = mine.filter(([, at]) => !map.has(at));
      if (passed.length) pending.set(parent, [...(pending.get(parent) ?? []), ...passed]);
    }
    for (const [line] of mine) owner[line] = sha;
  }
  const width = String(lines.length).length;
  return lines.map((text, i) => {
    const c = commitOf(repo, owner[i]);
    const root = !c.parents.length;
    const id = root ? `^${owner[i].slice(0, 7)}` : owner[i].slice(0, 8);
    return `${id} (${c.author.name} ${new Date(c.author.time * 1000).toISOString().slice(0, 10)} ${String(i + 1).padStart(width)}) ${text.replace(/\n$/, '')}\n`;
  }).join('');
}

export const COMMANDS = {
  add, rm, mv, commit, log: gitLog, show, diff, branch: branchCmd, tag, switch: switchCmd, checkout, restore, reset,
  revert: (ctx, args) => sequenceCmd(ctx, args, 'revert'),
  'cherry-pick': (ctx, args) => sequenceCmd(ctx, args, 'cherry-pick'),
  merge, rebase, reflog: reflogCmd, stash, bisect, clean, fsck, gc, 'cat-file': catFile, 'rev-parse': revParseCmd, 'ls-files': lsFiles, blame,
  status: (ctx, args) => {
    const { flags } = parse(args);
    known(flags, ['s', 'short', 'porcelain', 'long'], 'status');
    return flags.s || flags.short || flags.porcelain ? statusShort(ctx.repo) : statusLong(ctx.repo);
  },
};

export { merge, rebase, parse, known, last, who, note, goTo, filePatch, copyObjects };
