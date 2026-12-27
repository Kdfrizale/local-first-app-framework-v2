// Moving between snapshots: merging trees and updating the index and working
// files the way checkout, reset, merge and friends do.
import {
  fail, putBlob, blobText, filesAt, headSha, writeTree, changes, bytewise, mergeBases, putCommit,
} from './repo.js';
import { mergeText } from './merge.js';

/** Three-way merge of {path: sha} snapshots. */
export function mergeTrees(repo, base, ours, theirs, labels) {
  const files = { ...ours }, conflicts = {}, contents = {}, messages = [];
  const b = { ...base }, o = { ...ours }, t = { ...theirs };

  // A file renamed on one side carries the other side's edits with it.
  for (const [mine, other] of [[o, t], [t, o]]) {
    for (const c of changes(repo, b, mine)) {
      if (c.kind !== 'renamed' || !(c.oldPath in other) || c.path in other) continue;
      b[c.path] = b[c.oldPath];
      delete b[c.oldPath];
      other[c.path] = other[c.oldPath];
      delete other[c.oldPath];
      delete files[c.oldPath];
      if (other === o) files[c.path] = o[c.path];
    }
  }

  for (const path of [...new Set([...Object.keys(b), ...Object.keys(o), ...Object.keys(t)])].sort(bytewise)) {
    const x = b[path], y = o[path], z = t[path];
    if (y === z || z === x) {
      if (y) files[path] = y; else delete files[path];
      continue;
    }
    if (y === x) {
      if (z) files[path] = z; else delete files[path];
      continue;
    }
    if (y && z) {
      messages.push(`Auto-merging ${path}`);
      const merged = mergeText(blobText(repo, x), blobText(repo, y), blobText(repo, z), labels.ours, labels.theirs);
      if (!merged.conflicts) { files[path] = putBlob(repo, merged.text); continue; }
      messages.push(`CONFLICT (${x ? 'content' : 'add/add'}): Merge conflict in ${path}`);
      conflicts[path] = [null, x ?? null, y, z];
      contents[path] = merged.text;
      delete files[path];
    } else {
      const [gone, kept] = y ? [labels.theirs, labels.ours] : [labels.ours, labels.theirs];
      messages.push(`CONFLICT (modify/delete): ${path} deleted in ${gone} and modified in ${kept}.  Version ${kept} of ${path} left in tree.`);
      conflicts[path] = [null, x, y ?? null, z ?? null];
      contents[path] = blobText(repo, y ?? z);
      delete files[path];
    }
  }
  return { files, conflicts, contents, messages, clean: !Object.keys(conflicts).length };
}

/** The snapshot to merge from: the merge base, or a merge of them if there are several. */
export function baseSnapshot(repo, a, b) {
  const bases = mergeBases(repo, a, b);
  if (!bases.length) return {};
  let [first, ...rest] = bases;
  for (const next of rest) {
    const m = mergeTrees(repo, baseSnapshot(repo, first, next), filesAt(repo, first), filesAt(repo, next),
      { ours: 'Temporary merge branch 1', theirs: 'Temporary merge branch 2' });
    const files = { ...m.files };
    for (const [p, text] of Object.entries(m.contents)) files[p] = putBlob(repo, text);
    const who = repo.objects[next].committer;
    first = putCommit(repo, { tree: writeTree(repo, files), parents: [first, next], author: who, committer: who, message: 'virtual\n' });
    delete repo.objects[first].visible;
  }
  return filesAt(repo, first);
}

const workSha = (repo, path) => (path in repo.work ? putBlob({ objects: repo.objects }, repo.work[path]) : undefined);
const list = (paths) => paths.map((p) => `\t${p}`).join('\n');

/**
 * Take the index and working files from snapshot `from` to `to`, keeping local
 * changes to other files. Refuses, as Git does, if local work would be lost.
 */
export function switchFiles(repo, from, to, verb = 'checkout') {
  const paths = [...new Set([...Object.keys(from), ...Object.keys(to)])].filter((p) => from[p] !== to[p]).sort(bytewise);
  const dirty = [], inTheWay = [], removed = [];
  for (const p of paths) {
    const idx = repo.index[p], wrk = workSha(repo, p);
    if (idx !== from[p] && idx !== to[p]) dirty.push(p);
    else if (idx === undefined && wrk !== undefined && wrk !== to[p]) (to[p] ? inTheWay : removed).push(p);
    else if (idx !== undefined && wrk !== idx && wrk !== to[p] && !(wrk === undefined && !to[p])) {
      if (idx !== to[p]) dirty.push(p);
    }
  }
  const hint = verb === 'merge' ? 'merge' : 'switch branches';
  let message = '';
  if (dirty.length) message += `error: Your local changes to the following files would be overwritten by ${verb}:\n${list(dirty)}\nPlease commit your changes or stash them before you ${hint}.\n`;
  if (inTheWay.length) message += `error: The following untracked working tree files would be overwritten by ${verb}:\n${list(inTheWay)}\nPlease move or remove them before you ${hint}.\n`;
  if (removed.length) message += `error: The following untracked working tree files would be removed by ${verb}:\n${list(removed)}\nPlease move or remove them before you ${hint}.\n`;
  if (message) fail(`${message}Aborting`);
  for (const p of paths) {
    const idx = repo.index[p];
    if (idx === to[p] && idx !== from[p]) continue; // already staged as wanted
    if (to[p]) {
      repo.index[p] = to[p];
      repo.work[p] = blobText(repo, to[p]);
    } else {
      delete repo.index[p];
      if (idx !== undefined) delete repo.work[p];
    }
  }
}

/** Throw away the index and tracked changes in favour of `to` (reset --hard). */
export function forceFiles(repo, to) {
  for (const p of new Set([...Object.keys(repo.index), ...Object.keys(repo.unmerged)])) if (!(p in to)) delete repo.work[p];
  for (const [p, sha] of Object.entries(to)) repo.work[p] = blobText(repo, sha);
  repo.index = { ...to };
  repo.unmerged = {};
}

/** Put a merge result into the index and working files, refusing to clobber edits. */
export function applyMerge(repo, result, verb = 'merge') {
  const head = filesAt(repo, headSha(repo));
  const touched = [...new Set([...Object.keys(head), ...Object.keys(result.files), ...Object.keys(result.conflicts)])]
    .filter((p) => result.conflicts[p] || head[p] !== result.files[p]).sort(bytewise);
  const dirty = [], inTheWay = [];
  // A conflict that leaves our version in place does not rewrite the file.
  const kept = (p) => result.conflicts[p] && head[p] !== undefined && result.contents[p] === blobText(repo, head[p]);
  for (const p of touched) {
    // (A file you deleted that the merge would delete anyway is no obstacle.)
    const gone = workSha(repo, p) === undefined && !result.files[p] && !result.conflicts[p];
    if (repo.index[p] !== head[p] || (!kept(p) && !gone && repo.index[p] !== undefined && workSha(repo, p) !== repo.index[p])) dirty.push(p);
    else if (head[p] === undefined && repo.work[p] !== undefined && workSha(repo, p) !== result.files[p]) inTheWay.push(p);
  }
  if (dirty.length) fail(`error: Your local changes to the following files would be overwritten by ${verb}:\n${list(dirty)}\nPlease commit your changes or stash them before you ${verb}.\nAborting`, 2);
  if (inTheWay.length) fail(`error: The following untracked working tree files would be overwritten by ${verb}:\n${list(inTheWay)}\nPlease move or remove them before you ${verb}.\nAborting`, 2);
  for (const p of touched) {
    if (result.conflicts[p]) {
      delete repo.index[p];
      repo.unmerged[p] = result.conflicts[p];
      if (!kept(p)) repo.work[p] = result.contents[p];
    } else if (result.files[p]) {
      repo.index[p] = result.files[p];
      repo.work[p] = blobText(repo, result.files[p]);
    } else {
      delete repo.index[p];
      delete repo.work[p];
    }
  }
}
