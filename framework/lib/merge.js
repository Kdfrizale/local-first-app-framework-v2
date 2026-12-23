// Merging records and reading and writing the shard files. Pure, no I/O.
//
// A record is { field: cell } and merges field by field (cell types: crdt.js).
// Deletion is the `_deleted` field (a tombstone), so an older copy cannot undo a
// delete, and edits made to a deleted record are still there if it is restored.

import { mergeCell, isValidCell, stableStringify, valueOf } from './crdt.js';

export { mergeCell, stableStringify };
export const SHARD_FORMAT = 1;

export class CorruptShardError extends Error {
  constructor(path, why) {
    super(`The data file ${path} could not be read (${why}). Sync is paused so it is not overwritten.`);
    this.name = 'CorruptShardError';
    this.path = path;
  }
}

/** Returns { record, changed } where `changed` means `local` needs rewriting. */
export function mergeRecord(local, incoming) {
  const record = { ...local };
  let changed = false;
  for (const [field, cell] of Object.entries(incoming)) {
    const mine = record[field];
    const merged = mine ? mergeCell(mine, cell) : cell;
    if (!mine || stableStringify(merged) !== stableStringify(mine)) {
      record[field] = merged;
      changed = true;
    }
  }
  return { record, changed };
}

export function latestTs(record) {
  let max = '';
  for (const [, ts] of Object.values(record)) if (ts > max) max = ts;
  return max;
}

/** FNV-1a hash of the record id, so records spread evenly over shard files. */
export function shardOf(id, shards) {
  let h = 0x811c9dc5;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 0x01000193) >>> 0;
  // Mix the high bits in. FNV's low bit is only the parity of the characters, which
  // is the same for every valid ISBN, so books would fill just half the files.
  return (((h ^ (h >>> 16)) >>> 0) % shards).toString(16).padStart(2, '0');
}

// A text cell is stored with its plain words as a fourth item, so your data stays
// readable on GitHub without this app. It is rebuilt from the CRDT every time.
const forFile = (record) =>
  Object.fromEntries(Object.entries(record).map(([k, c]) => [k, c[2] === 'text' ? [c[0], c[1], 'text', valueOf(c)] : c]));

/** One record per line, so diffs in GitHub are readable. */
export function serializeShard(records, schema) {
  const lines = Object.keys(records)
    .sort()
    .map((id) => `${JSON.stringify(id)}:${stableStringify(forFile(records[id]))}`);
  return `{"format":${SHARD_FORMAT},"schema":${schema},"records":{\n${lines.join(',\n')}\n}}\n`;
}

export function parseShard(text, path) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new CorruptShardError(path, 'not valid JSON');
  }
  if (data?.format !== SHARD_FORMAT || typeof data.records !== 'object' || data.records === null) {
    throw new CorruptShardError(path, 'unexpected shape');
  }
  for (const record of Object.values(data.records)) {
    for (const [field, cell] of Object.entries(record ?? {})) {
      if (!isValidCell(cell)) throw new CorruptShardError(path, 'a record has a bad field');
      if (cell[2] === 'text') record[field] = cell.slice(0, 3);
    }
  }
  return { schema: data.schema ?? 1, records: data.records };
}

/** The SHA git will give this file, so unchanged shards are never re-uploaded. */
export async function gitBlobSha(text) {
  const body = new TextEncoder().encode(text);
  const head = new TextEncoder().encode(`blob ${body.length}\0`);
  const all = new Uint8Array(head.length + body.length);
  all.set(head);
  all.set(body, head.length);
  const digest = await crypto.subtle.digest('SHA-1', all);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
