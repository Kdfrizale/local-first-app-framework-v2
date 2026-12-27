// The text Git prints: status, log, diff and friends.
import {
  headSha, currentBranch, status, short, subjectOf, walk, filesAt, blobText, changes, countLines, bytewise,
} from './repo.js';
import { hunks } from './diff.js';

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

export function tracking(repo, branch) {
  const up = repo.upstream[branch];
  if (!up) return null;
  const sha = repo.refs[`refs/remotes/${up}`];
  const mine = repo.refs[`refs/heads/${branch}`];
  if (!sha) return { up, gone: true, ahead: 0, behind: 0 };
  return { up, ahead: walk(repo, [mine], [sha]).length, behind: walk(repo, [sha], [mine]).length };
}

export function detachedName(repo) {
  const entries = repo.reflogs.HEAD ?? [];
  for (let i = entries.length - 1; i >= 0; i--) {
    const m = /^checkout: moving from \S+ to (\S+)$/.exec(entries[i].msg);
    if (!m) continue;
    const to = m[1];
    const name = repo.refs[`refs/heads/${to}`] ? `refs/heads/${to}` : repo.refs[`refs/tags/${to}`] || repo.refs[`refs/remotes/${to}`] ? to : /^[0-9a-f]{40}$/.test(to) || to.includes('~') || to.includes('^') || to.startsWith('HEAD') ? short(repo, entries[i].new) : to;
    return `HEAD detached ${headSha(repo) === entries[i].new ? 'at' : 'from'} ${name}`;
  }
  return 'Not currently on any branch.';
}

const pad = (kind, width) => `${kind}:`.padEnd(width);

export function statusLong(repo) {
  const s = status(repo);
  const st = repo.state;
  const head = headSha(repo);
  let out = '';
  const rebase = st.rebase;
  const branch = currentBranch(repo);
  if (rebase) out += `interactive rebase in progress; onto ${short(repo, rebase.onto)}\n`;
  else if (branch) out += `On branch ${branch}\n`;
  else out += `${detachedName(repo)}\n`;

  if (!rebase && branch && head) {
    const t = tracking(repo, branch);
    if (t) {
      if (t.gone) out += `Your branch is based on '${t.up}', but the upstream is gone.\n  (use "git branch --unset-upstream" to fixup)\n\n`;
      else if (t.ahead && t.behind) out += `Your branch and '${t.up}' have diverged,\nand have ${t.ahead} and ${t.behind} different commits each, respectively.\n  (use "git pull" if you want to integrate the remote branch with yours)\n\n`;
      else if (t.ahead) out += `Your branch is ahead of '${t.up}' by ${plural(t.ahead, 'commit')}.\n  (use "git push" to publish your local commits)\n\n`;
      else if (t.behind) out += `Your branch is behind '${t.up}' by ${plural(t.behind, 'commit')}, and can be fast-forwarded.\n  (use "git pull" to update your local branch)\n\n`;
      else out += `Your branch is up to date with '${t.up}'.\n\n`;
    }
  }

  const conflicted = s.unmerged.length > 0;
  if (st.merging) {
    out += conflicted
      ? 'You have unmerged paths.\n  (fix conflicts and run "git commit")\n  (use "git merge --abort" to abort the merge)\n'
      : 'All conflicts fixed but you are still merging.\n  (use "git commit" to conclude merge)\n';
    out += '\n';
  } else if (rebase) {
    const line = (t) => `   ${t.action} ${short(repo, t.sha)} ${subjectOf(repo, t.sha)}\n`;
    const done = rebase.done, todo = rebase.todo;
    if (done.length) {
      out += `Last command${done.length === 1 ? '' : 's'} done (${plural(done.length, 'command')} done):\n${done.slice(-2).map(line).join('')}`;
      if (done.length > 2) out += '  (see more in file .git/rebase-merge/done)\n';
    } else out += 'No commands done.\n';
    if (todo.length) {
      out += `Next command${todo.length === 1 ? '' : 's'} to do (${plural(todo.length, 'remaining command')}):\n${todo.slice(0, 2).map(line).join('')}  (use "git rebase --edit-todo" to view and edit)\n`;
    } else out += 'No commands remaining.\n';
    const where = rebase.branch ? ` branch '${rebase.branch}' on '${short(repo, rebase.onto)}'` : '';
    if (conflicted) {
      out += `You are currently rebasing${where}.\n  (fix conflicts and then run "git rebase --continue")\n  (use "git rebase --skip" to skip this patch)\n  (use "git rebase --abort" to check out the original branch)\n`;
    } else if (rebase.stopped === 'edit' && head !== rebase.amend && (s.staged.length || s.unstaged.length)) {
      out += `You are currently splitting a commit while rebasing${where}.\n  (Once your working directory is clean, run "git rebase --continue")\n`;
    } else if (rebase.stopped === 'edit') {
      out += `You are currently editing a commit while rebasing${where}.\n  (use "git commit --amend" to amend the current commit)\n  (use "git rebase --continue" once you are satisfied with your changes)\n`;
    } else {
      out += `You are currently rebasing${where}.\n  (all conflicts fixed: run "git rebase --continue")\n`;
    }
    out += '\n';
  } else if (st.CHERRY_PICK_HEAD) {
    out += `You are currently cherry-picking commit ${short(repo, st.CHERRY_PICK_HEAD)}.\n`;
    out += conflicted ? '  (fix conflicts and run "git cherry-pick --continue")\n' : '  (all conflicts fixed: run "git cherry-pick --continue")\n';
    out += '  (use "git cherry-pick --skip" to skip this patch)\n  (use "git cherry-pick --abort" to cancel the cherry-pick operation)\n\n';
  } else if (st.REVERT_HEAD) {
    out += `You are currently reverting commit ${short(repo, st.REVERT_HEAD)}.\n`;
    out += conflicted ? '  (fix conflicts and run "git revert --continue")\n' : '  (all conflicts fixed: run "git revert --continue")\n';
    out += '  (use "git revert --skip" to skip this patch)\n  (use "git revert --abort" to cancel the revert operation)\n\n';
  }
  if (st.bisect) out += `You are currently bisecting, started from branch '${st.bisect.start}'.\n  (use "git bisect reset" to get back to the original branch)\n\n`;
  if (!head) out += '\nNo commits yet\n\n';

  const unstageHint = st.merging || st.CHERRY_PICK_HEAD ? '' : head ? '  (use "git restore --staged <file>..." to unstage)\n' : '  (use "git rm --cached <file>..." to unstage)\n';
  if (s.staged.length) {
    out += `Changes to be committed:\n${unstageHint}`;
    for (const c of s.staged) out += `\t${pad(c.kind, 12)}${c.oldPath ? `${c.oldPath} -> ` : ''}${c.path}\n`;
    out += '\n';
  }
  if (conflicted) {
    const gone = s.unmerged.some((u) => u.kind.startsWith('deleted') || u.kind === 'both deleted');
    out += `Unmerged paths:\n${unstageHint}  (use "git ${gone ? 'add/rm' : 'add'} <file>..." ${gone ? 'as appropriate ' : ''}to mark resolution)\n`;
    for (const u of s.unmerged) out += `\t${pad(u.kind, 17)}${u.path}\n`;
    out += '\n';
  }
  if (s.unstaged.length) {
    const gone = s.unstaged.some((c) => c.kind === 'deleted');
    out += `Changes not staged for commit:\n  (use "git ${gone ? 'add/rm' : 'add'} <file>..." to update what will be committed)\n  (use "git restore <file>..." to discard changes in working directory)\n`;
    for (const c of s.unstaged) out += `\t${pad(c.kind, 12)}${c.path}\n`;
    out += '\n';
  }
  if (s.untracked.length) {
    out += 'Untracked files:\n  (use "git add <file>..." to include in what will be committed)\n';
    for (const p of s.untracked) out += `\t${p}\n`;
    out += '\n';
  }
  if (!s.staged.length) {
    if (s.unstaged.length || conflicted) out += 'no changes added to commit (use "git add" and/or "git commit -a")\n';
    else if (s.untracked.length) out += 'nothing added to commit but untracked files present (use "git add" to track)\n';
    else if (!head) out += 'nothing to commit (create/copy files and use "git add" to track)\n';
    else if (!st.merging && !rebase && !st.CHERRY_PICK_HEAD && !st.REVERT_HEAD) out += 'nothing to commit, working tree clean\n';
    else out += 'nothing to commit, working tree clean\n';
  }
  return out;
}

export function statusShort(repo) {
  const s = status(repo);
  const rows = new Map();
  const set = (path, x, y, label) => {
    const r = rows.get(path) ?? { x: ' ', y: ' ', label: path };
    if (x) r.x = x;
    if (y) r.y = y;
    if (label) r.label = label;
    rows.set(path, r);
  };
  const code = { 'new file': 'A', modified: 'M', deleted: 'D', renamed: 'R' };
  for (const c of s.staged) set(c.path, code[c.kind], null, c.oldPath ? `${c.oldPath} -> ${c.path}` : null);
  for (const c of s.unstaged) set(c.path, null, code[c.kind]);
  const both = { 'both modified': 'UU', 'both added': 'AA', 'deleted by them': 'UD', 'deleted by us': 'DU', 'added by us': 'AU', 'added by them': 'UA', 'both deleted': 'DD' };
  for (const u of s.unmerged) set(u.path, both[u.kind][0], both[u.kind][1]);
  let out = [...rows.keys()].sort(bytewise).map((p) => `${rows.get(p).x}${rows.get(p).y} ${rows.get(p).label}\n`).join('');
  for (const p of s.untracked) out += `?? ${p}\n`;
  return out;
}

// ------------------------------------------------------------------ log
export function decorations(repo) {
  const map = new Map();
  const add = (sha, label, ref) => {
    if (!sha) return;
    if (!map.has(sha)) map.set(sha, []);
    map.get(sha).unshift({ label, ref });
  };
  for (const ref of Object.keys(repo.refs).sort()) {
    if (ref === 'refs/stash') add(repo.refs[ref], 'refs/stash', ref);
    else if (ref.startsWith('refs/tags/')) add(repo.refs[ref], `tag: ${ref.slice(10)}`, ref);
    else add(repo.refs[ref], ref.replace(/^refs\/(heads|remotes)\//, ''), ref);
  }
  const head = headSha(repo);
  if (head) {
    const list = map.get(head) ?? [];
    if (repo.head.ref) {
      const i = list.findIndex((d) => d.ref === repo.head.ref);
      const [mine] = i < 0 ? [{ label: currentBranch(repo), ref: repo.head.ref }] : list.splice(i, 1);
      list.unshift({ label: `HEAD -> ${mine.label}`, ref: repo.head.ref });
    } else list.unshift({ label: 'HEAD', ref: 'HEAD' });
    map.set(head, list);
  }
  return map;
}

export const gitDate = (time) => {
  const d = new Date(time * 1000);
  const p = (n) => String(n).padStart(2, '0');
  const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${days[d.getUTCDay()]} ${months[d.getUTCMonth()]} ${d.getUTCDate()} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}:${p(d.getUTCSeconds())} ${d.getUTCFullYear()} +0000`;
};

const expandTabs = (line) => line.split('\t').reduce((out, part) => out + ' '.repeat(8 - (out.length % 8)) + part);

export function commitHeader(repo, sha, deco) {
  const c = repo.objects[sha];
  const d = deco?.get(sha);
  let out = `commit ${sha}${d ? ` (${d.map((x) => x.label).join(', ')})` : ''}\n`;
  if (c.parents.length > 1) out += `Merge: ${c.parents.map((p) => short(repo, p)).join(' ')}\n`;
  out += `Author: ${c.author.name} <${c.author.email}>\nDate:   ${gitDate(c.author.time)}\n\n`;
  out += `${c.message.replace(/\n$/, '').split('\n').map((l) => `    ${expandTabs(l)}`).join('\n')}\n`;
  return out;
}

export const oneline = (repo, sha, deco) => {
  const d = deco?.get(sha);
  return `${short(repo, sha)}${d ? ` (${d.map((x) => x.label).join(', ')})` : ''} ${subjectOf(repo, sha)}`;
};

// ------------------------------------------------------------------ diff
const id7 = (sha) => (sha ? sha.slice(0, 7) : '0000000');

export function filePatch(path, before, after, ids, oldPath = path) {
  let out = `diff --git a/${oldPath} b/${path}\n`;
  if (ids.from === undefined) out += `new file mode 100644\nindex 0000000..${id7(ids.to)}\n`;
  else if (ids.to === undefined) out += `deleted file mode 100644\nindex ${id7(ids.from)}..0000000\n`;
  else if (oldPath !== path) {
    const same = ids.from === ids.to;
    out += `similarity index ${Math.floor(ids.score === 2 ? 100 : ids.score * 100)}%\nrename from ${oldPath}\nrename to ${path}\n`;
    if (!same) out += `index ${id7(ids.from)}..${id7(ids.to)} 100644\n`;
    else return out;
  } else out += `index ${id7(ids.from)}..${id7(ids.to)} 100644\n`;
  const body = hunks(before, after);
  if (!body) return out;
  out += `--- ${ids.from === undefined ? '/dev/null' : `a/${oldPath}`}\n+++ ${ids.to === undefined ? '/dev/null' : `b/${path}`}\n`;
  return out + body;
}

export function patch(repo, from, to, textOf = (sha) => blobText(repo, sha), paths = []) {
  return changes(repo, from, to)
    .filter((c) => !paths.length || paths.some((p) => c.path === p || c.path.startsWith(`${p}/`)))
    .map((c) => filePatch(c.path, c.from ? textOf(c.from, c.oldPath ?? c.path) : '', c.to ? textOf(c.to, c.path) : '',
      { from: c.from, to: c.to, score: c.score }, c.oldPath ?? c.path))
    .join('');
}

export const commitPatch = (repo, sha) => {
  const c = repo.objects[sha];
  if (c.parents.length > 1) return '';
  return patch(repo, filesAt(repo, c.parents[0]), filesAt(repo, sha));
};

/** The "1 file changed, 2 insertions(+)" summary. */
export function shortStat(repo, from, to, textOf = (sha) => blobText(repo, sha), { modes = true } = {}) {
  const list = changes(repo, from, to);
  if (!list.length) return '';
  let added = 0, removed = 0, extra = '';
  for (const c of list) {
    const n = countLines(c.from ? textOf(c.from) : '', c.to ? textOf(c.to) : '');
    added += n.added;
    removed += n.removed;
    if (!modes) continue;
    if (c.kind === 'new file') extra += ` create mode 100644 ${c.path}\n`;
    if (c.kind === 'deleted') extra += ` delete mode 100644 ${c.path}\n`;
    if (c.kind === 'renamed') extra += ` rename ${c.oldPath} => ${c.path} (${c.score === 2 ? 100 : Math.floor(c.score * 100)}%)\n`;
  }
  let line = ` ${plural(list.length, 'file')} changed`;
  if (added || !removed) line += `, ${plural(added, 'insertion')}(+)`;
  if (removed || !added) line += `, ${plural(removed, 'deletion')}(-)`;
  return `${line}\n${extra}`;
}
