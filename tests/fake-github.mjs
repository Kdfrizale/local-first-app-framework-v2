// An in-memory stand-in for the parts of the GitHub API that sync uses, with the
// behaviours that matter: git blob SHAs, ETags, fast-forward-only ref updates,
// empty repositories and injectable failures.
import { createHash } from 'node:crypto';

const sha1 = (s) => createHash('sha1').update(s).digest('hex');
const blobSha = (text) => sha1(Buffer.concat([Buffer.from(`blob ${Buffer.byteLength(text)}\0`), Buffer.from(text)]));

export function fakeGitHub({ token = 'good-token', repo = 'me/data', isPrivate = true, empty = false } = {}) {
  const blobs = new Map();
  const trees = new Map(); // sha -> { path: blobSha }
  const commits = new Map(); // sha -> { tree, parent, message }
  let head = null;
  let n = 0;
  const log = [];
  const failures = []; // { match: /regex on "METHOD path"/, status, body, headers }

  const putBlob = (text) => (blobs.set(blobSha(text), text), blobSha(text));
  const putTree = (files) => {
    const sha = sha1(`tree ${JSON.stringify(Object.entries(files).sort())}`);
    trees.set(sha, files);
    return sha;
  };
  const putCommit = (tree, parent, message) => {
    const sha = sha1(`commit ${++n} ${tree} ${parent}`);
    commits.set(sha, { tree, parent, message });
    return sha;
  };
  if (!empty) head = putCommit(putTree({ 'README.md': putBlob('data\n') }), null, 'init');

  function route(method, path, headers, body) {
    const failure = failures.find((f) => f.match.test(`${method} ${path}`));
    if (failure) {
      if (--failure.times <= 0) failures.splice(failures.indexOf(failure), 1);
      return [failure.status, failure.body ?? { message: 'injected' }, failure.headers];
    }
    if (headers.authorization !== `Bearer ${token}`) return [401, { message: 'Bad credentials' }];
    const base = `/repos/${repo}`;
    if (!path.startsWith(base)) return [404, { message: 'Not Found' }];
    const rest = path.slice(base.length).split('?')[0];
    let m;
    if (method === 'GET' && rest === '') {
      return [200, { full_name: repo, private: isPrivate, default_branch: 'main', permissions: { push: true } }];
    }
    if (method === 'PUT' && rest === '/contents/README.md') {
      if (head) return [422, { message: 'Invalid request. "sha" wasn\'t supplied.' }];
      head = putCommit(putTree({ 'README.md': putBlob(Buffer.from(body.content, 'base64').toString()) }), null, body.message);
      return [201, {}];
    }
    if (!head) return [409, { message: 'Git Repository is empty.' }];
    if (method === 'GET' && rest === '/git/ref/heads/main') {
      const etag = `"${head}"`;
      if (headers['if-none-match'] === etag) return [304, null, { etag }];
      return [200, { object: { sha: head } }, { etag }];
    }
    if (method === 'GET' && (m = rest.match(/^\/git\/commits\/(\w+)$/))) {
      return [200, { tree: { sha: commits.get(m[1]).tree } }];
    }
    if (method === 'GET' && (m = rest.match(/^\/git\/trees\/(\w+)$/))) {
      const files = trees.get(m[1]);
      return [200, { truncated: false, tree: Object.entries(files).map(([p, sha]) => ({ path: p, sha, type: 'blob' })) }];
    }
    if (method === 'GET' && (m = rest.match(/^\/git\/blobs\/(\w+)$/))) {
      return [200, { encoding: 'base64', content: Buffer.from(blobs.get(m[1])).toString('base64') }];
    }
    if (method === 'POST' && rest === '/git/trees') {
      const files = { ...trees.get(body.base_tree) };
      for (const entry of body.tree) files[entry.path] = putBlob(entry.content);
      return [201, { sha: putTree(files) }];
    }
    if (method === 'POST' && rest === '/git/commits') {
      return [201, { sha: putCommit(body.tree, body.parents[0], body.message) }];
    }
    if (method === 'PATCH' && rest === '/git/refs/heads/main') {
      if (!body.force && commits.get(body.sha).parent !== head) return [422, { message: 'Update is not a fast forward' }];
      head = body.sha;
      return [200, {}];
    }
    return [404, { message: 'Not Found' }];
  }

  return {
    log,
    failures,
    handle(method, url, headers, body) {
      const { pathname } = new URL(url);
      const [status, data, extra] = route(method, pathname, headers, body ? JSON.parse(body) : undefined);
      log.push(`${method} ${pathname.replace(`/repos/${repo}`, '') || '/'} ${status}`);
      return { status, body: data == null ? '' : JSON.stringify(data), headers: extra ?? {} };
    },
    /** Every commit, oldest first, with the paths it added, changed or removed. */
    history() {
      const out = [];
      for (let c = head; c; c = commits.get(c).parent) {
        const { tree, parent, message } = commits.get(c);
        const now = trees.get(tree);
        const before = parent ? trees.get(commits.get(parent).tree) : {};
        const changed = [...new Set([...Object.keys(now), ...Object.keys(before)])].filter((p) => now[p] !== before[p]);
        out.unshift({ message, changed });
      }
      return out;
    },
    get commitCount() {
      let count = 0;
      for (let c = head; c; c = commits.get(c).parent) count++;
      return count;
    },
    files() {
      return head ? Object.fromEntries(Object.entries(trees.get(commits.get(head).tree)).map(([p, s]) => [p, blobs.get(s)])) : {};
    },
    /** Simulate someone editing the repository by hand. */
    handEdit(path, text) {
      const files = { ...trees.get(commits.get(head).tree) };
      if (text === null) delete files[path];
      else files[path] = putBlob(text);
      head = putCommit(putTree(files), head, 'hand edit');
    },
  };
}
