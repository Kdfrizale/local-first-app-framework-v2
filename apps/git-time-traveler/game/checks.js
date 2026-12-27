// The questions a case asks about the state of the world. Goals look at what is
// true afterwards, never at which commands were typed, so any route counts.
import { revParse, filesAt, blobText, walk, headSha, currentBranch, status, putBlob, isAncestor, subjectOf } from '../engine/repo.js';

export const you = (w) => w.repos.you;
export const origin = (w) => w.repos.origin;

export const sha = (w, rev, repo = 'you') => revParse(w.repos[repo], rev);
export const branchTip = (w, name, repo = 'you') => w.repos[repo].refs[`refs/heads/${name}`] ?? null;

/** A file's text at a commit, or undefined. */
export function fileAt(w, commit, path, repo = 'you') {
  const r = w.repos[repo];
  const blob = commit ? filesAt(r, commit)[path] : undefined;
  return blob === undefined ? undefined : blobText(r, blob);
}

export const workFile = (w, path) => you(w).work[path];
export const stagedFile = (w, path) => {
  const r = you(w);
  return r.index[path] === undefined ? undefined : blobText(r, r.index[path]);
};

export const commits = (w, to, from, repo = 'you') => (to ? walk(w.repos[repo], [to], from ? [from] : []) : []);
export const onTop = (w, to, from, repo = 'you') => commits(w, to, from, repo).length;
export const contains = (w, tip, commit, repo = 'you') => !!tip && !!commit && isAncestor(w.repos[repo], commit, tip);
export const merges = (w, tip, repo = 'you') => commits(w, tip, null, repo).filter((s) => w.repos[repo].objects[s].parents.length > 1);
export const subjects = (w, tip, from, repo = 'you') => commits(w, tip, from, repo).map((s) => subjectOf(w.repos[repo], s));

/** Nothing staged, changed or half-done (untracked files are fine). */
export function tidy(w) {
  const s = status(you(w));
  const st = you(w).state;
  return !s.staged.length && !s.unstaged.length && !s.unmerged.length && !st.merging && !st.rebase && !st.CHERRY_PICK_HEAD && !st.REVERT_HEAD && !st.bisect;
}
export const notBusy = (w) => {
  const st = you(w).state;
  return !st.merging && !st.rebase && !st.CHERRY_PICK_HEAD && !st.REVERT_HEAD && !st.bisect;
};
export const onBranch = (w, name) => currentBranch(you(w)) === name;
export const head = (w) => headSha(you(w));

/** Is this exact text still somewhere: a file, the index, or any commit a ref or stash can reach? */
export function survives(w, path, text) {
  const r = you(w);
  if (Object.values(r.work).some((t) => t === text)) return true;
  const want = putBlob({ objects: {} }, text);
  if (Object.values(r.index).includes(want)) return true;
  const tips = [...Object.values(r.refs), headSha(r), ...(r.reflogs['refs/stash'] ?? []).map((e) => e.new)].filter(Boolean);
  return walk(r, tips).some((c) => Object.values(filesAt(r, c)).includes(want));
}

/** Everything the shared branch had at the start is still in it. */
export const notRewritten = (w, start, branch = 'main') => {
  const before = branchTip(start, branch, 'origin');
  const after = branchTip(w, branch, 'origin');
  return !before || (!!after && !!w.repos.origin.objects[after] && isAncestor(w.repos.origin, before, after));
};

/** Every commit reachable on the remote, from any branch or tag. */
export const onRemote = (w) => walk(origin(w), Object.values(origin(w).refs));

/** Does some copy of the file (on disk, staged, stashed or committed) still have this line? */
export function mentions(w, path, part) {
  const r = you(w);
  if (r.work[path]?.includes(part) || (r.index[path] !== undefined && blobText(r, r.index[path]).includes(part))) return true;
  const tips = [...Object.values(r.refs), headSha(r), ...(r.reflogs['refs/stash'] ?? []).map((e) => e.new)].filter(Boolean);
  return walk(r, tips).some((c) => filesAt(r, c)[path] !== undefined && blobText(r, filesAt(r, c)[path]).includes(part));
}
