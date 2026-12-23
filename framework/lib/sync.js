// One sync cycle: pull (merge what changed remotely), then push (one commit with
// only the shards that differ). Every step is safe to repeat.

import { createGitHub, GitHubError, cleanToken, parseRepo } from './github.js';
import { gitBlobSha, parseShard, serializeShard, CorruptShardError } from './merge.js';

export class UpdateRequiredError extends Error {
  constructor() {
    super('Your data was saved by a newer version of this app. Update the app to resume sync.');
    this.name = 'UpdateRequiredError';
  }
}

// GitHub asks clients to go easy on parallel requests; this stays far below its limit.
const PARALLEL_READS = 4;

const emptyState = (repo) => ({ repo, head: null, tree: null, etag: null, shards: {}, metaSha: null, remoteSchema: 0 });

export function createSyncEngine(store, { makeClient = createGitHub, sleep = (ms) => new Promise((r) => setTimeout(r, ms)) } = {}) {
  const { config } = store;
  const prefix = `${config.id}/`; // several apps can share one data repository
  const metaPath = `${prefix}meta.json`;
  const pathOf = (shard) => `${prefix}data/${shard}.json`;
  const shardFrom = (path) => {
    const m = path.startsWith(`${prefix}data/`) && path.slice(prefix.length + 5).match(/^([^/]+)\/([0-9a-f]{2})\.json$/);
    return m && config.collections[m[1]] ? `${m[1]}/${m[2]}` : null;
  };

  async function pull(gh, state, head) {
    const tree = await gh.getTreeSha(head.sha);
    const files = await gh.listTree(tree);
    const meta = files.find((f) => f.path === metaPath);
    let { remoteSchema, metaSha } = state;
    if (meta && meta.sha !== metaSha) {
      remoteSchema = JSON.parse(await gh.getBlob(meta.sha)).schema;
      metaSha = meta.sha;
    }
    if (remoteSchema > config.schemaVersion) throw new UpdateRequiredError();

    const shards = { ...state.shards };
    const seen = new Set();
    const wanted = [];
    for (const file of files) {
      const shard = shardFrom(file.path);
      if (!shard) continue;
      seen.add(file.path);
      if (shards[file.path] !== file.sha) wanted.push({ ...file, shard });
    }
    // Download a few files at a time (a new device needs them all), then merge in order.
    for (let at = 0; at < wanted.length; at += PARALLEL_READS) {
      const group = wanted.slice(at, at + PARALLEL_READS);
      const texts = await Promise.all(group.map((file) => gh.getBlob(file.sha)));
      for (const [i, { path, sha, shard }] of group.entries()) {
        const text = texts[i];
        const { schema, records } = parseShard(text, path);
        if (schema > config.schemaVersion) throw new UpdateRequiredError();
        const collection = shard.split('/')[0];
        const upgraded = Object.fromEntries(
          Object.entries(records).map(([id, f]) => [id, store.migrate(collection, f, schema)]),
        );
        await store.mergeShard(shard, upgraded, text);
        shards[path] = sha;
      }
    }
    // A file we knew about has vanished (hand edit, history reset): restore it.
    for (const path of Object.keys(shards)) {
      if (seen.has(path)) continue;
      delete shards[path];
      if (shardFrom(path)) await store.touch(shardFrom(path));
    }
    return { ...state, head: head.sha, tree, etag: head.etag, shards, metaSha, remoteSchema };
  }

  async function push(gh, state, branch) {
    const files = [];
    const sent = [];
    for (const { shard } of await store.dirtyShards()) {
      const { records, gen } = await store.snapshot(shard);
      const path = pathOf(shard);
      const content = serializeShard(records, config.schemaVersion);
      const sha = await gitBlobSha(content);
      if (state.shards[path] === sha || (!Object.keys(records).length && !state.shards[path])) {
        await store.clearDirty(shard, gen);
        continue;
      }
      files.push({ path, content });
      sent.push({ shard, gen, path, sha });
    }
    if (!files.length) return { state, commits: 0 };

    let metaSha = state.metaSha;
    if (state.remoteSchema < config.schemaVersion || !metaSha) {
      const content = `${JSON.stringify({ app: config.id, schema: config.schemaVersion })}\n`;
      metaSha = await gitBlobSha(content);
      files.push({ path: metaPath, content });
    }
    const tree = await gh.createTree(state.tree, files);
    const commit = await gh.createCommit(`sync: ${config.id} from ${store.device}`, tree, state.head);
    await gh.moveHead(branch, commit);

    const next = {
      ...state,
      head: commit,
      tree,
      etag: null,
      metaSha,
      remoteSchema: config.schemaVersion,
      shards: { ...state.shards, ...Object.fromEntries(sent.map((s) => [s.path, s.sha])) },
    };
    // Order matters: remember the commit, then clear the outbox. A crash in
    // between only causes a harmless re-merge next time.
    await store.setMeta('sync', next);
    for (const { shard, gen } of sent) await store.clearDirty(shard, gen);
    return { state: next, commits: 1 };
  }

  async function cycle() {
    const settings = await store.getMeta('settings');
    if (!settings) return { connected: false, commits: 0 };
    const gh = makeClient(settings);
    let state = await store.getMeta('sync');
    if (state?.repo !== settings.repo) {
      state = emptyState(settings.repo);
      await store.markAllDirty(); // new destination: everything local must go there
      await store.setMeta('sync', state);
    }

    for (let attempt = 1; ; attempt++) {
      try {
        const head = await gh.getHead(settings.branch, state.etag);
        if (!head.notModified) {
          state = head.sha === state.head ? { ...state, etag: head.etag } : await pull(gh, state, head);
          await store.setMeta('sync', state);
        }
        const pushed = await push(gh, state, settings.branch);
        return { connected: true, commits: pushed.commits };
      } catch (error) {
        if (attempt >= 5) throw error;
        if (error.kind === 'empty') {
          // Another app sharing this repository may set it up at the same moment.
          await gh.initialise().catch((e) => {
            if (e.status !== 409 && e.status !== 422) throw e;
          });
          await sleep(500 * attempt); // GitHub can take a moment to show the new branch
        } else if (error.kind === 'conflict') {
          // Another device pushed first: merge its commit, then try again.
          state = { ...state, etag: null };
          await sleep(200 * attempt + Math.random() * 300);
        } else {
          throw error;
        }
      }
    }
  }

  /** Why connecting failed, in words that say what to do. */
  async function explain(error, gh, repo) {
    if (error.kind === 'missing') {
      return `GitHub cannot find ${repo} with this token (404). Check the spelling, and that the token’s “Only select repositories” includes it.`;
    }
    if (error.kind === 'offline' && globalThis.navigator?.onLine !== false) {
      const hint = (await gh.reachable?.())
        ? 'api.github.com does answer from here, so this request itself was blocked.'
        : 'api.github.com cannot be reached from this device or network. An ad blocker, VPN or private DNS can cause that.';
      return `${error.message} ${hint}`;
    }
    return [error.message, error.detail].filter(Boolean).join(' ');
  }

  return {
    /** Run one cycle. Only one tab of the app syncs at a time. */
    run: () => navigator.locks.request(`lf-sync-${config.id}`, cycle),

    /** Check a token and repository before saving them. */
    async connect(input) {
      const token = cleanToken(input.token);
      const repo = parseRepo(input.repo);
      const gh = makeClient({ token, repo });
      let info;
      try {
        info = await gh.getRepo();
      } catch (error) {
        throw new GitHubError(error.kind ?? 'other', await explain(error, gh, repo), error);
      }
      if (!info.private) {
        throw new GitHubError('other', 'That repository is public. Use a private one so your data stays yours.');
      }
      if (info.permissions && !info.permissions.push) {
        throw new GitHubError('auth', 'The token can read this repository but not write to it.');
      }
      await store.setMeta('settings', { token, repo: info.full_name, branch: info.default_branch });
    },
    async disconnect() {
      await store.setMeta('settings', undefined);
      await store.setMeta('sync', undefined);
    },
  };
}

export { CorruptShardError };
