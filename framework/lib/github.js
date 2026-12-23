// The few GitHub REST calls sync needs. Only headers GitHub's CORS policy allows
// (Authorization, Content-Type, If-None-Match) are sent from the browser.

export class GitHubError extends Error {
  constructor(kind, message, { status = 0, retryAt = 0, detail = '' } = {}) {
    super(message);
    this.name = 'GitHubError';
    this.kind = kind; // offline | auth | missing | empty | ratelimit | conflict | server | input | other
    this.detail = detail; // GitHub's own words, when it answered
    this.status = status;
    this.retryAt = retryAt;
  }
}

// What pasting on a phone drags along: spaces, line breaks and invisible marks.
const INVISIBLE = /[\s\u00ad\u200b-\u200f\u2028-\u202e\u2060-\u2064\ufeff]/g;

/** The token as GitHub issued it, or a reason it cannot be one. */
export function cleanToken(input) {
  const token = String(input ?? '').replace(INVISIBLE, '').replace(/^["'`\u201c\u2018]+|["'`\u201d\u2019]+$/g, '');
  if (!token) throw new GitHubError('input', 'Paste your token.');
  // Anything else would make the browser refuse to send the request at all.
  if (!/^[\x21-\x7e]+$/.test(token)) {
    throw new GitHubError('input', 'The token has a character no GitHub token contains. Copy it again with the copy button on GitHub.');
  }
  if (/^https?:/i.test(token)) throw new GitHubError('input', 'That is a web address, not a token.');
  return token;
}

/** "owner/name" from that, or from the repository's address in any of its forms. */
export function parseRepo(input) {
  const path = String(input ?? '')
    .replace(INVISIBLE, '')
    .replace(/^git@github\.com:/i, '')
    .replace(/^(https?:\/\/|ssh:\/\/git@)?(www\.)?github\.com\//i, '')
    .replace(/[?#].*$/, '');
  const [owner, name = '', ...rest] = path.split('/').filter(Boolean);
  const repo = name.replace(/\.git$/i, '');
  // Extra parts are fine after a full address (.../tree/main), not after owner/name.
  const fromAddress = /github\.com/i.test(String(input));
  if (!/^[A-Za-z0-9-]+$/.test(owner ?? '') || !/^[A-Za-z0-9._-]+$/.test(repo) || /^\.+$/.test(repo) || (rest.length && !fromAddress)) {
    throw new GitHubError('input', 'Enter the repository as owner/name, or paste its github.com address.');
  }
  return `${owner}/${repo}`;
}

/** Nothing that looks like a secret ever goes into a message. */
const scrub = (text, token) =>
  String(text).replaceAll(token || '\0', '[token]').replace(/(github_pat_|gh[pousr]_)\w+/g, '[token]').replace(/Bearer\s+\S+/g, 'Bearer [token]');

const decodeBase64 = (b64) =>
  new TextDecoder().decode(Uint8Array.from(atob(b64.replace(/\s/g, '')), (ch) => ch.charCodeAt(0)));

export function createGitHub({ token, repo, fetch = globalThis.fetch.bind(globalThis), api = 'https://api.github.com' }) {
  const [owner, name] = repo.split('/');
  const root = `${api}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}`;
  const refPath = (branch) => branch.split('/').map(encodeURIComponent).join('/');

  async function call(method, path, { body, etag } = {}) {
    const headers = { Authorization: `Bearer ${token}` };
    const payload = body && JSON.stringify(body);
    if (body) headers['Content-Type'] = 'application/json';
    if (etag) headers['If-None-Match'] = etag;
    let res;
    try {
      res = await fetch(root + path, {
        method,
        headers,
        body: payload,
        cache: 'no-store', // GitHub marks responses cacheable for 60s; never sync from a stale copy
        // A big library is a big upload: allow for a slow phone connection (25 KB a second).
        signal: AbortSignal.timeout(20_000 + (payload?.length ?? 0) / 25),
      });
    } catch (error) {
      throw unreachable(error);
    }
    if (res.status === 304) return { notModified: true };
    const data = await res.json().catch(() => null);
    if (res.ok) return { data, etag: res.headers.get('etag') };
    throw classify(res, data?.message ?? res.statusText);
  }

  /** fetch itself failed: keep the browser's own reason. */
  function unreachable(error) {
    if (error?.name === 'TimeoutError') return new GitHubError('offline', 'GitHub took too long to answer.');
    if (globalThis.navigator?.onLine === false) return new GitHubError('offline', 'This device is offline.');
    return new GitHubError('offline', `Could not reach GitHub (${scrub(`${error?.name}: ${error?.message}`, token)}).`);
  }

  function classify(res, raw) {
    const status = res.status;
    const message = scrub(raw, token);
    const info = { status, detail: `GitHub answered ${status}: ${message}` };
    const limited = res.headers.get('x-ratelimit-remaining') === '0' || /rate limit|abuse/i.test(message);
    if (status === 429 || (status === 403 && limited)) {
      const after = Number(res.headers.get('retry-after'));
      const reset = res.headers.get('x-ratelimit-remaining') === '0' && Number(res.headers.get('x-ratelimit-reset'));
      const retryAt = after ? Date.now() + after * 1000 : reset ? reset * 1000 : Date.now() + 60_000;
      return new GitHubError('ratelimit', 'GitHub asked us to slow down.', { status, retryAt });
    }
    if (status === 401) return new GitHubError('auth', 'GitHub rejected the token. It may have expired.', info);
    if (status === 403) return new GitHubError('auth', 'The token is not allowed to write to this repository.', info);
    if (status === 404) return new GitHubError('missing', 'Repository not found, or the token cannot see it.', info);
    if (status === 409 && /empty/i.test(message)) return new GitHubError('empty', message, info);
    if (status === 409 || (status === 422 && /fast.?forward/i.test(message))) return new GitHubError('conflict', message, info);
    if (status >= 500) return new GitHubError('server', 'GitHub is having trouble.', info);
    return new GitHubError('other', `GitHub error ${status}: ${message}`, info);
  }

  return {
    /** Can this device reach the API at all? A plain request: no token, no headers. */
    async reachable() {
      try {
        await fetch(`${api}/zen`, { cache: 'no-store', signal: AbortSignal.timeout(10_000) });
        return true;
      } catch {
        return false;
      }
    },
    async getRepo() {
      return (await call('GET', '')).data;
    },
    /** A 304 reply to this costs nothing against the hourly rate limit. */
    async getHead(branch, etag) {
      const res = await call('GET', `/git/ref/heads/${refPath(branch)}`, { etag });
      return res.notModified ? res : { sha: res.data.object.sha, etag: res.etag };
    },
    async getTreeSha(commit) {
      return (await call('GET', `/git/commits/${commit}`)).data.tree.sha;
    },
    async listTree(tree) {
      const { data } = await call('GET', `/git/trees/${tree}?recursive=1`);
      if (data.truncated) throw new GitHubError('other', 'The data repository is too large to list.');
      return data.tree.filter((e) => e.type === 'blob');
    },
    async getBlob(sha) {
      return decodeBase64((await call('GET', `/git/blobs/${sha}`)).data.content);
    },
    async createTree(base_tree, files) {
      const tree = files.map(({ path, content }) => ({ path, content, mode: '100644', type: 'blob' }));
      return (await call('POST', '/git/trees', { body: { base_tree, tree } })).data.sha;
    },
    async createCommit(message, tree, parent) {
      return (await call('POST', '/git/commits', { body: { message, tree, parents: [parent] } })).data.sha;
    },
    /** force:false is the compare-and-swap: it fails if another device pushed first. */
    async moveHead(branch, sha) {
      await call('PATCH', `/git/refs/heads/${refPath(branch)}`, { body: { sha, force: false } });
    },
    /** The git data API does not work on a repository with no commits. */
    async initialise() {
      await call('PUT', '/contents/README.md', {
        body: { message: 'Set up data repository', content: btoa('# App data\n\nWritten by the app. Do not edit by hand.\n') },
      });
    },
  };
}
