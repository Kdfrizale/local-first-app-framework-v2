// What the screen shows, worked out from the world with no DOM, so it can be
// tested: the commit graph's layout, the three-trees table, "what changed", and
// the words offered while you build a command.
import { headSha, currentBranch, walk, topoOrder, status, putBlob, filesAt, short, subjectOf, bytewise, reachable } from '../engine/repo.js';

/** Edits that existed only on disk and are now nowhere Git can give them back from. */
export function lostEdits(a, b) {
  const kept = reachable(b);
  const onDisk = new Set(Object.values(b.work));
  return Object.keys(a.work).filter((p) => b.work[p] !== a.work[p] && !a.unmerged[p] && !onDisk.has(a.work[p]) && !kept.has(blobId(a.work[p]))).sort(bytewise);
}

const blobId = (text) => putBlob({ objects: {} }, text);

/** Commits to draw, newest first, each with a lane, and the lines between them. */
export function layout(repo, { ghosts = false } = {}) {
  const tips = [...new Set([headSha(repo), ...Object.entries(repo.refs).filter(([r]) => r !== 'refs/stash').map(([, s]) => s)].filter(Boolean))];
  const live = walk(repo, tips);
  let shas = live;
  const lost = new Set();
  if (ghosts) {
    const seen = new Set(live);
    const all = Object.keys(repo.objects).filter((s) => repo.objects[s].type === 'commit' && !seen.has(s) && repo.objects[s].message !== 'virtual\n'
      && !/^(index|untracked files) on /.test(repo.objects[s].message));
    all.forEach((s) => lost.add(s));
    // Newest first, so that walking them keeps the date order Git uses.
    all.sort((a, b) => repo.objects[b].committer.time - repo.objects[a].committer.time);
    shas = walk(repo, [...tips, ...all]);
  }
  const order = topoOrder(repo, shas);
  const row = new Map(order.map((s, i) => [s, i]));
  const lanes = []; // the sha each lane is waiting for
  const nodes = order.map((sha) => {
    let lane = lanes.indexOf(sha);
    if (lane < 0) { lane = lanes.indexOf(null); if (lane < 0) lane = lanes.length; }
    for (let i = 0; i < lanes.length; i++) if (lanes[i] === sha) lanes[i] = null;
    const parents = repo.objects[sha].parents.filter((p) => row.has(p));
    lanes[lane] = null;
    parents.forEach((p, i) => {
      if (lanes.includes(p)) return;
      if (i === 0) lanes[lane] = p;
      else { let free = lanes.indexOf(null); if (free < 0) free = lanes.length; lanes[free] = p; }
    });
    return { sha, lane, parents, lost: lost.has(sha) };
  });
  const laneOf = new Map(nodes.map((n) => [n.sha, n.lane]));
  const edges = nodes.flatMap((n) => n.parents.map((p, i) => ({
    from: { row: row.get(n.sha), lane: n.lane }, to: { row: row.get(p), lane: laneOf.get(p) }, merge: i > 0, lost: n.lost,
  })));
  const labels = new Map();
  const tag = (sha, text, kind, name) => sha && (labels.get(sha) ?? labels.set(sha, []).get(sha)).push({ text, kind, name });
  const branch = currentBranch(repo);
  if (!branch) tag(headSha(repo), 'HEAD', 'head', 'HEAD');
  for (const ref of Object.keys(repo.refs).sort((a, b) => (a === repo.head.ref ? -1 : b === repo.head.ref ? 1 : bytewise(a, b)))) {
    if (ref.startsWith('refs/heads/')) tag(repo.refs[ref], ref.slice(11), ref === repo.head.ref ? 'head' : 'branch', ref.slice(11));
    else if (ref.startsWith('refs/remotes/')) tag(repo.refs[ref], ref.slice(13), 'remote', ref.slice(13));
    else if (ref.startsWith('refs/tags/')) tag(repo.refs[ref], ref.slice(10), 'tag', ref.slice(10));
  }
  return { nodes, edges, labels, width: Math.max(1, ...nodes.map((n) => n.lane + 1)) };
}

/** One row per file, saying how it differs across commit, staging area and disk. */
export function trees(repo) {
  const head = filesAt(repo, headSha(repo));
  const s = status(repo);
  const unmerged = new Set(s.unmerged.map((u) => u.path));
  const paths = [...new Set([...Object.keys(head), ...Object.keys(repo.index), ...Object.keys(repo.work), ...unmerged])].sort(bytewise);
  return paths.map((path) => {
    const h = head[path], i = repo.index[path], w = path in repo.work ? blobId(repo.work[path]) : undefined;
    const mark = (from, to) => (from === to ? '' : from === undefined ? 'new' : to === undefined ? 'gone' : 'edited');
    const staged = unmerged.has(path) ? 'conflict' : mark(h, i);
    let work = unmerged.has(path) ? 'conflict' : mark(i, w);
    if (i === undefined && w !== undefined && !unmerged.has(path)) work = 'untracked';
    return { path, inHead: h !== undefined, inIndex: i !== undefined, inWork: w !== undefined, staged, work, changed: !!(staged || work) };
  });
}

const reachableCommits = (repo) => new Set(walk(repo, [headSha(repo), ...Object.entries(repo.refs).filter(([r]) => r !== 'refs/stash').map(([, s]) => s)].filter(Boolean)));
const name = (ref) => ref.replace(/^refs\/(heads\/|tags\/|remotes\/)?/, '');
const list = (items) => (items.length > 3 ? `${items.slice(0, 3).join(', ')} and ${items.length - 3} more` : items.join(', '));

/** Plain sentences on what one action did. The heart of the lesson. */
export function explain(before, after, { edit = false } = {}) {
  const out = [];
  const a = before.repos.you, b = after.repos.you;
  const say = (kind, text) => out.push({ kind, text });
  const id = (repo, sha) => (sha ? short(repo, sha) : 'nothing');

  const arrived = Object.keys(b.objects).filter((s) => b.objects[s].type === 'commit' && !a.objects[s] && reachableCommits(b).has(s));
  // Commits someone else already had were downloaded, not written.
  const elsewhere = (s) => ['origin', 'priya', 'mirror'].some((k) => before.repos[k]?.objects[s]);
  const downloaded = arrived.filter(elsewhere);
  const newCommits = arrived.filter((s) => !elsewhere(s));
  if (downloaded.length) say('server', `Downloaded from the server: ${list(downloaded.map((s) => `${short(b, s)} "${subjectOf(b, s)}"`))}.`);
  if (newCommits.length) say('new', `${newCommits.length === 1 ? 'A new commit was written' : `${newCommits.length} new commits were written`}: ${list(newCommits.map((s) => `${short(b, s)} "${subjectOf(b, s)}"`))}.`);

  const ab = currentBranch(a), bb = currentBranch(b);
  if (ab !== bb) say('head', bb ? `HEAD now follows the branch ${bb}.` : `HEAD is detached: it points straight at ${id(b, headSha(b))}, on no branch.`);
  for (const ref of new Set([...Object.keys(a.refs), ...Object.keys(b.refs)])) {
    const x = a.refs[ref], y = b.refs[ref];
    if (x === y || ref === 'refs/stash') continue;
    const what = ref.startsWith('refs/remotes/') ? `${name(ref)} (your memory of the server)` : ref.startsWith('refs/tags/') ? `tag ${name(ref)}` : `branch ${name(ref)}`;
    if (!x) say('ref', `The ${what.replace(/^tag /, 'tag ')} label was put on ${id(b, y)}.`);
    else if (!y) say('warn', `The ${what} label was removed. It pointed at ${id(a, x)}.`);
    else say('ref', `The ${what} label moved ${id(a, x)} → ${id(b, y)}.`);
  }
  if (ab === bb && !bb && headSha(a) !== headSha(b)) say('head', `HEAD moved ${id(a, headSha(a))} → ${id(b, headSha(b))}.`);

  const was = reachableCommits(a), now = reachableCommits(b);
  const stranded = [...was].filter((s) => !now.has(s));
  if (stranded.length) {
    const kept = reachable(b);
    say('warn', `${stranded.length === 1 ? '1 commit is' : `${stranded.length} commits are`} now on no branch or tag. ${stranded.every((s) => kept.has(s)) ? 'The reflog still remembers, so they can be brought back.' : 'Nothing remembers them any more.'}`);
  }
  const found = [...now].filter((s) => !was.has(s) && a.objects[s]);
  if (found.length) say('new', `${found.length === 1 ? '1 commit is' : `${found.length} commits are`} on a branch again.`);

  const diff = (x, y) => [...new Set([...Object.keys(x), ...Object.keys(y)])].filter((p) => x[p] !== y[p]).sort(bytewise);
  const headMoved = headSha(a) !== headSha(b);
  const staged = diff(a.index, b.index);
  if (staged.length && !headMoved) say('index', `Staging area changed: ${list(staged)}.`);
  const gone = edit ? [] : lostEdits(a, b);
  if (gone.length) say('warn', `Edits to ${list(gone)} that no commit holds are wiped off your disk. In real Git there is no undo for that.`);
  const files = diff(a.work, b.work);
  if (files.length) say('work', `Files on disk changed: ${list(files)}.`);
  else if (headMoved) say('quiet', 'Files on disk stayed as they were.');
  const stashes = (r) => (r.reflogs['refs/stash'] ?? []).length;
  if (stashes(b) > stashes(a)) say('new', 'Your changes were set aside in a stash.');
  if (stashes(b) < stashes(a)) say('ref', 'A stash entry was dropped.');
  if (Object.keys(b.unmerged).length && !Object.keys(a.unmerged).length) say('warn', `Stopped on a conflict in ${list(Object.keys(b.unmerged))}. You decide what the file should say.`);

  const x = before.repos.origin, y = after.repos.origin;
  if (x && y) {
    for (const ref of new Set([...Object.keys(x.refs), ...Object.keys(y.refs)])) {
      const p = x.refs[ref], n = y.refs[ref];
      if (p === n) continue;
      if (!n) say('warn', `Server: ${name(ref)} was deleted.`);
      else if (!p) say('server', `Server: ${name(ref)} now exists, at ${id(y, n)}.`);
      else {
        const forward = walk(y, [p], [n]).length === 0;
        say(forward ? 'server' : 'warn', `Server: ${name(ref)} moved ${id(y, p)} → ${id(y, n)}${forward ? '' : ', and was rewritten: history that others may have is no longer on it'}.`);
      }
    }
  }
  if (!before.keyRotated && after.keyRotated) say('new', 'The leaked key no longer works.');
  return out;
}

// ------------------------------------------------------------------ suggestions
const VERBS = ['git status', 'git log --oneline', 'git add', 'git commit -m', 'git switch', 'git restore', 'git reset', 'git revert', 'git branch', 'git merge', 'git rebase', 'git cherry-pick', 'git reflog', 'git stash', 'git diff', 'git fetch', 'git pull', 'git push'];
const MORE = ['git log', 'git show', 'git checkout', 'git tag', 'git bisect', 'git rm', 'git clean', 'git fsck --unreachable', 'git cat-file -p', 'git filter-repo', 'git remote', 'ls', 'cat', 'help'];

/**
 * Words that could come next. Each is {label, add} to append, or {label, set}
 * to replace the line.
 */
export function suggest(world, line, extra = [], only = null, held = []) {
  const repo = world.repos.you;
  const words = line.trim().split(/\s+/).filter(Boolean);
  const open = line !== '' && !line.endsWith(' ');
  const done = open ? words.slice(0, -1) : words;
  const partial = open ? words[words.length - 1] : '';
  const item = (label) => ({ label, add: label });
  const branches = Object.keys(repo.refs).filter((r) => r.startsWith('refs/heads/')).map((r) => r.slice(11)).sort(bytewise);
  const others = branches.filter((b) => b !== currentBranch(repo));
  const remotes = Object.keys(repo.refs).filter((r) => r.startsWith('refs/remotes/')).map((r) => r.slice(13));
  const tags = Object.keys(repo.refs).filter((r) => r.startsWith('refs/tags/')).map((r) => r.slice(10));
  const rows = trees(repo);
  const changed = rows.filter((r) => r.work).map((r) => r.path);
  const staged = rows.filter((r) => r.staged).map((r) => r.path);
  const revs = ['HEAD~1', ...others, ...remotes, ...tags];
  const st = repo.state;
  const filter = (list) => list.filter((s) => !partial || s.label.startsWith(partial));

  if (done.length < 2 && !(done.length === 1 && done[0] !== 'git')) {
    const busy = st.rebase ? ['git rebase --continue', 'git rebase --abort', 'git rebase --skip'] : st.merging ? ['git merge --abort', 'git commit -m "Merge"']
      : st.CHERRY_PICK_HEAD ? ['git cherry-pick --continue', 'git cherry-pick --abort'] : st.REVERT_HEAD ? ['git revert --continue', 'git revert --abort']
        : st.bisect ? ['git bisect good', 'git bisect bad', 'git bisect reset'] : [];
    const typed = line.trim();
    // Early cases offer only the words they teach; typing still finds everything.
    const short_ = only && !typed;
    const all = [...new Set([...busy, ...extra, ...(short_ ? only : [...VERBS, ...MORE])])];
    const words_ = all.filter((v) => !typed || v.startsWith(typed)).map((v) => ({ label: v.replace(/^git /, ''), set: v === 'git commit -m' ? 'git commit -m ""' : `${v} `, run: busy.includes(v) || extra.includes(v) }));
    return short_ ? [...words_, { label: 'more…', more: true }] : words_;
  }
  if (done[0] === 'cat') return filter(Object.keys(repo.work).sort(bytewise).map(item));
  if (done[0] !== 'git') return [];
  const verb = done[1];
  const has = (w) => done.includes(w);
  const sets = {
    status: ['-s'],
    log: ['--oneline', '--all', '-p', '--stat', ...others, ...remotes],
    diff: ['--staged', 'HEAD', ...revs, ...changed],
    show: ['HEAD', ...revs],
    add: [...changed, '.', '-A'],
    restore: has('--staged') ? [...staged, '.'] : [...changed, '--staged', '--source=HEAD~1', '--ours', '--theirs', ...(has('--source=HEAD~1') ? rows.map((r) => r.path) : [])],
    commit: ['-m ""', '--amend', '--no-edit', '-a'],
    switch: has('-c') ? ['new-branch', ...remotes] : [...others, '-c', '--detach', '-'],
    checkout: [...others, '-b', 'HEAD~1', '--', '--ours', '--theirs', ...(has('--') ? rows.map((r) => r.path) : [])],
    reset: has('--hard') || has('--soft') || has('--keep') || has('--mixed') ? ['HEAD~1', 'ORIG_HEAD', 'HEAD@{1}', ...others, ...remotes] : ['--soft', '--mixed', '--hard', '--keep', 'HEAD~1', ...staged],
    revert: ['HEAD', 'HEAD~1', '-m 1', '-n', '--no-edit', '--continue', '--abort'],
    branch: has('-d') || has('-D') ? others : has('-f') ? [...others, 'HEAD~1', ...remotes] : ['-a', '-v', '-d', '-D', '-f', '-m', ...others],
    merge: [...others, ...remotes, '--no-ff', '--squash', '--abort'],
    rebase: has('--onto') ? [...others, 'main', 'HEAD~2'] : [...others, ...remotes, '-i', '--onto', 'HEAD~3', '--continue', '--abort'],
    'cherry-pick': [...others, ...remotes, 'ORIG_HEAD', '-n', '--continue', '--abort'],
    reflog: [...branches, ...remotes],
    stash: has('apply') || has('pop') || has('drop') || has('show') ? ['stash@{0}', 'stash@{1}'] : ['push', 'pop', 'apply', 'list', 'show', 'drop', '-u'],
    fetch: ['--prune', 'origin'],
    pull: ['--rebase', '--no-rebase', '--ff-only'],
    push: has('origin') ? [...branches, ...tags, ':main', '--force', '--force-with-lease'] : ['origin', '--force-with-lease', '--force', '-u', '--tags'],
    tag: ['-d', 'v1', ...tags],
    bisect: ['start', 'good', 'bad', 'reset', 'log', ...(has('start') ? ['HEAD', ...tags] : []), ...(has('run') ? ['run-tests'] : ['run'])],
    rm: ['--cached', ...rows.filter((r) => r.inIndex).map((r) => r.path)],
    clean: ['-n', '-f', '-d'],
    'filter-repo': ['--invert-paths', '--path', '--force', ...rows.map((r) => r.path)],
    remote: ['-v', 'add origin ../origin'],
    fsck: ['--unreachable', '--no-reflogs', '--lost-found'],
    'cat-file': ['-p', 'HEAD', 'HEAD^{tree}'],
    blame: rows.filter((r) => r.inIndex).map((r) => r.path),
  };
  return filter([...new Set(sets[verb] ?? [])].filter((w) => !done.includes(w) && !held.includes(w)).map(item));
}

export const quote = (text) => `"${text.replace(/[\\"$`]/g, '\\$&')}"`;
