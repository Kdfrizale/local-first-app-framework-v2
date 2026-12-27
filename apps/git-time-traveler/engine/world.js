// A small world: your clone, the shared remote and a teammate's clone, with a
// clock, plus the handful of shell commands the game needs around Git.
import {
  GitError, die, fail, newRepo, headSha, currentBranch, log, deleteRef, revParse, short, walk, isAncestor, copyObjects,
  filesAt, commitOf, putCommit, writeTree, subjectOf, bytewise, fullRefName, reachable, status,
} from './repo.js';
import { COMMANDS, merge, rebase, parse, known, last } from './git.js';
import { forceFiles } from './apply.js';
import { statusLong } from './show.js';

export const PEOPLE = {
  you: { name: 'You', email: 'you@example.com' },
  priya: { name: 'Priya', email: 'priya@example.com' },
  mirror: { name: 'Sync job', email: 'sync@example.com' },
};
export const REMOTE_URL = '../origin';
export const START_TIME = 1790000000;

export function newWorld() {
  return { repos: { you: newRepo() }, time: START_TIME, keyRotated: false };
}

export function addRemoteRepo(world) {
  return (world.repos.origin ??= { ...newRepo(), bare: true });
}

// ------------------------------------------------------------------ remotes
const remoteOf = (ctx, name = 'origin') => {
  if (!ctx.repo.remotes[name]) die(`'${name}' does not appear to be a git repository`);
  return addRemoteRepo(ctx.world);
};
const trackRef = (name) => `refs/remotes/origin/${name}`;
const who = (ctx) => ({ ...ctx.identity, time: ctx.time });

function setTracking(ctx, name, sha, msg) {
  const repo = ctx.repo;
  const ref = trackRef(name), before = repo.refs[ref] ?? null;
  if (before === sha) return;
  repo.refs[ref] = sha;
  log(repo, ref, before, sha, msg, who(ctx));
}

function fetch(ctx, args, action = ['fetch', ...args].join(' ')) {
  const repo = ctx.repo;
  const { flags, words } = parse(args);
  known(flags, ['prune', 'p', 'all', 'tags', 'q', 'quiet'], 'fetch');
  const origin = remoteOf(ctx, words[0] ?? 'origin');
  let lines = '';
  const branches = Object.keys(origin.refs).filter((r) => r.startsWith('refs/heads/')).sort(bytewise);
  for (const ref of branches) {
    const name = ref.slice(11), sha = origin.refs[ref], before = repo.refs[trackRef(name)];
    if (words[1] && words[1] !== name) continue;
    if (before === sha) continue;
    copyObjects(origin, repo, sha);
    if (!before) lines += ` * [new branch]      ${name.padEnd(10)} -> origin/${name}\n`;
    else if (isAncestor(repo, before, sha)) lines += `   ${short(repo, before)}..${short(repo, sha)}  ${name.padEnd(10)} -> origin/${name}\n`;
    else lines += ` + ${short(repo, before)}...${short(repo, sha)} ${name.padEnd(10)} -> origin/${name}  (forced update)\n`;
    setTracking(ctx, name, sha, `${action}: ${!before ? 'storing head' : isAncestor(repo, before, sha) ? 'fast-forward' : 'forced-update'}`);
  }
  for (const ref of Object.keys(origin.refs).filter((r) => r.startsWith('refs/tags/'))) {
    if (!repo.refs[ref] && repo.objects[origin.refs[ref]]) repo.refs[ref] = origin.refs[ref];
  }
  if (flags.prune || flags.p) {
    for (const ref of Object.keys(repo.refs).filter((r) => r.startsWith('refs/remotes/origin/'))) {
      if (!origin.refs[`refs/heads/${ref.slice(20)}`]) {
        deleteRef(repo, ref);
        lines += ` - [deleted]         (none)     -> ${ref.slice(13)}\n`;
      }
    }
  }
  const mine = currentBranch(repo);
  const up = mine && repo.upstream[mine];
  if (up) repo.state.FETCH_HEAD = repo.refs[`refs/remotes/${up}`];
  return lines ? `From ${REMOTE_URL}\n${lines}` : '';
}

function pull(ctx, args) {
  const repo = ctx.repo;
  const { flags, words } = parse(args);
  known(flags, ['rebase', 'r', 'no-rebase', 'ff-only', 'ff', 'no-ff', 'no-edit', 'q', 'quiet'], 'pull');
  if (repo.state.merging || Object.keys(repo.unmerged).length) fail('error: Pulling is not possible because you have unmerged files.\nfatal: Exiting because of an unresolved conflict.', 128);
  if (repo.state.CHERRY_PICK_HEAD) die('You have not concluded your cherry-pick (CHERRY_PICK_HEAD exists).\nPlease, commit your changes before you merge.');
  const action = `pull${args.length ? ` ${args.join(' ')}` : ''}`;
  const branch = currentBranch(repo);
  const remote = words[0] ?? 'origin';
  if (flags.rebase || flags.r || (repo.config['pull.rebase'] === 'true' && !flags['no-rebase'])) {
    const s = status(repo);
    if (s.unstaged.length) fail(`error: cannot pull with rebase: You have unstaged changes.\n${s.staged.length ? 'error: additionally, your index contains uncommitted changes.\n' : ''}error: Please commit or stash them.`, 128);
    if (s.staged.length) fail('error: cannot pull with rebase: Your index contains uncommitted changes.\nerror: Please commit or stash them.', 128);
  }
  const name = words[1] ?? (branch && repo.upstream[branch]?.slice('origin/'.length));
  const fetched = fetch(ctx, [remote], action);
  if (!branch) die('You are not currently on a branch.');
  if (!name) fail('There is no tracking information for the current branch.\nPlease specify which branch you want to merge with.\n\n    git pull <remote> <branch>');
  const theirs = repo.refs[trackRef(name)];
  if (!theirs) die(`couldn't find remote ref ${name}`);
  repo.state.FETCH_HEAD = theirs;
  const head = headSha(repo);
  if (isAncestor(repo, theirs, head)) return `${fetched}Already up to date.\n`;
  const rebasing = flags.rebase || flags.r || (repo.config['pull.rebase'] === 'true' && !flags['no-rebase']);
  // Nothing of your own to replay: Git just fast-forwards, even with --rebase.
  if (rebasing && !isAncestor(repo, head, theirs)) {
    ctx.rebaseName = `pull${args.length ? ` ${args.join(' ')}` : ''}`;
    const out = rebase(ctx, [theirs]);
    return fetched + out;
  }
  const diverged = !isAncestor(repo, head, theirs);
  if (diverged && !flags['no-rebase'] && !flags['no-ff'] && repo.config['pull.rebase'] === undefined) {
    if (flags['ff-only']) die('Not possible to fast-forward, aborting.');
    fail(`${fetched}hint: You have divergent branches and need to specify how to reconcile them.\nhint: You can do so by running one of the following commands sometime before\nhint: your next pull:\nhint: \nhint:   git config pull.rebase false  # merge\nhint:   git config pull.rebase true   # rebase\nhint:   git config pull.ff only       # fast-forward only\nfatal: Need to specify how to reconcile divergent branches.`, 128);
  }
  const mergeArgs = [theirs];
  if (flags['ff-only']) mergeArgs.unshift('--ff-only');
  if (flags['no-ff']) mergeArgs.unshift('--no-ff');
  const out = merge(ctx, mergeArgs, { sha: theirs, action, label: theirs, name: `branch '${name}' of ${REMOTE_URL}` });
  return fetched + out;
}

function push(ctx, args) {
  const repo = ctx.repo;
  const { flags, words } = parse(args);
  known(flags, ['f', 'force', 'force-with-lease', 'u', 'set-upstream', 'delete', 'd', 'tags', 'all', 'q', 'quiet', 'mirror'], 'push');
  const origin = remoteOf(ctx, words[0] ?? 'origin');
  const branch = currentBranch(repo);
  let specs = words.slice(1);
  const force = flags.f || flags.force || flags.mirror;
  const lease = flags['force-with-lease'];
  const remove = flags.delete || flags.d;
  if (flags.all || flags.mirror) specs = Object.keys(repo.refs).filter((r) => r.startsWith('refs/heads/')).map((r) => r.slice(11));
  if (flags.tags || flags.mirror) specs = [...specs, ...Object.keys(repo.refs).filter((r) => r.startsWith('refs/tags/'))];
  if (!specs.length) {
    if (!branch) die('You are not currently on a branch.\nTo push the history leading to the current (detached HEAD)\nstate now, use\n\n    git push origin HEAD:<name-of-remote-branch>\n');
    const up = repo.upstream[branch];
    if (!up && !(flags.u || flags['set-upstream'])) die(`The current branch ${branch} has no upstream branch.\nTo push the current branch and set the remote as upstream, use\n\n    git push --set-upstream origin ${branch}\n`);
    specs = [branch];
  }
  const rows = [], rejected = [];
  let hint = '';
  for (let spec of specs) {
    let forced = !!force;
    if (spec.startsWith('+')) { forced = true; spec = spec.slice(1); }
    let [src, dst] = spec.includes(':') ? spec.split(':') : [spec, null];
    if (remove) { dst = src; src = ''; }
    const isTag = src.startsWith('refs/tags/') || (!!src && !repo.refs[`refs/heads/${src}`] && !!repo.refs[`refs/tags/${src}`]);
    const local = src ? (isTag ? repo.refs[fullRefName(repo, src)] : revParse(repo, src)) : null;
    if (src && !local) fail(`error: src refspec ${src} does not match any\nerror: failed to push some refs to '${REMOTE_URL}'`);
    let name = dst ?? (src === 'HEAD' ? branch : src);
    if (name === null) fail(`error: The destination you provided is not a full refname (i.e.,\nstarting with "refs/").\nhint: HEAD is detached, so there is no branch name to push to.\nhint: Name one, as in: git push origin HEAD:my-branch\nerror: failed to push some refs to '${REMOTE_URL}'`);
    name = name.replace(/^refs\/(heads|tags)\//, '');
    const ref = `refs/${isTag || (!src && origin.refs[`refs/tags/${name}`]) ? 'tags' : 'heads'}/${name}`;
    const old = origin.refs[ref] ?? null;
    if (!src) {
      if (!old) fail(`error: unable to delete '${name}': remote ref does not exist\nerror: failed to push some refs to '${REMOTE_URL}'`);
      delete origin.refs[ref];
      delete repo.refs[trackRef(name)];
      delete repo.reflogs[trackRef(name)];
      rows.push(` - [deleted]         ${name}`);
      ctx.events.pushed = true;
      continue;
    }
    if (old === local) continue;
    const fast = !old || (ref.startsWith('refs/heads/') && !!repo.objects[old] && isAncestor(repo, old, local));
    const seen = repo.refs[trackRef(name)] ?? null;
    if (lease && !fast && !forced && old !== seen) {
      rejected.push(` ! [rejected]        ${src} -> ${name} (stale info)`);
      continue;
    }
    if (!fast && !forced && !lease) {
      const reason = ref.startsWith('refs/tags/') ? 'already exists' : repo.objects[old] ? 'non-fast-forward' : 'fetch first';
      rejected.push(` ! [rejected]        ${src} -> ${name} (${reason})`);
      hint = reason === 'fetch first'
        ? 'hint: Updates were rejected because the remote contains work that you do\nhint: not have locally. This is usually caused by another repository pushing\nhint: to the same ref. You may want to first integrate the remote changes\nhint: (e.g., \'git pull ...\') before pushing again.\n'
        : 'hint: Updates were rejected because the tip of your current branch is behind\nhint: its remote counterpart. If you want to integrate the remote changes,\nhint: use \'git pull\' before pushing again.\n';
      continue;
    }
    copyObjects(repo, origin, local);
    origin.refs[ref] = local;
    if (ref.startsWith('refs/heads/')) {
      setTracking(ctx, name, local, 'update by push');
      if (!old) rows.push(` * [new branch]      ${src} -> ${name}`);
      else if (fast) rows.push(`   ${old.slice(0, 7)}..${short(repo, local)}  ${src} -> ${name}`);
      else {
        rows.push(` + ${old.slice(0, 7)}...${short(repo, local)} ${src} -> ${name} (forced update)`);
        ctx.events.forced = true;
      }
    } else rows.push(` * [new tag]         ${name} -> ${name}`);
    ctx.events.pushed = true;
  }
  let out = rows.length || rejected.length ? `To ${REMOTE_URL}\n${[...rows, ...rejected].map((r) => `${r}\n`).join('')}` : '';
  if (rejected.length) fail(`${out}error: failed to push some refs to '${REMOTE_URL}'\n${hint}`.replace(/\n$/, ''));
  if (flags.u || flags['set-upstream']) {
    for (const spec of specs) {
      let name = spec.split(':')[0];
      if (name === 'HEAD') name = branch;
      if (repo.refs[`refs/heads/${name}`]) {
        repo.upstream[name] = `origin/${spec.split(':')[1] ?? name}`;
        out += `branch '${name}' set up to track '${repo.upstream[name]}'.\n`;
      }
    }
  }
  return out || 'Everything up-to-date\n';
}

function remoteCmd(ctx, args) {
  const repo = ctx.repo;
  const [sub, name, url] = args;
  if (!sub) return Object.keys(repo.remotes).map((r) => `${r}\n`).join('');
  if (sub === '-v') return Object.entries(repo.remotes).map(([r, u]) => `${r}\t${u} (fetch)\n${r}\t${u} (push)\n`).join('');
  if (sub === 'add') {
    if (repo.remotes[name]) fail(`error: remote ${name} already exists.`, 3);
    if (name !== 'origin') fail('This simulator has one remote, called "origin".', 129);
    repo.remotes[name] = url ?? REMOTE_URL;
    return '';
  }
  if (sub === 'remove' || sub === 'rm') {
    if (!repo.remotes[name]) fail(`error: No such remote: '${name}'`, 2);
    delete repo.remotes[name];
    for (const ref of Object.keys(repo.refs)) if (ref.startsWith(`refs/remotes/${name}/`)) deleteRef(repo, ref);
    for (const [b, up] of Object.entries(repo.upstream)) if (up.startsWith(`${name}/`)) delete repo.upstream[b];
    return '';
  }
  fail(`This simulator doesn't support "git remote ${sub}".`, 129);
  return '';
}

function config(ctx, args) {
  const words = args.filter((a) => a !== '--global' && a !== '--local');
  if (words.length === 2) {
    if (!['pull.rebase', 'pull.ff'].includes(words[0])) fail('This simulator only has the pull.rebase setting.', 129);
    ctx.repo.config[words[0]] = words[1];
    return '';
  }
  const v = ctx.repo.config[words[0]];
  if (v === undefined) fail('', 1);
  return `${v}\n`;
}

/** The part of git-filter-repo this game needs: delete paths from all history. */
function filterRepo(ctx, args) {
  const repo = ctx.repo;
  const { flags } = parse(args, { values: ['path'] });
  known(flags, ['path', 'invert-paths', 'force', 'sensitive-data-removal'], 'filter-repo');
  const doomed = flags.path ?? [];
  if (!doomed.length || !flags['invert-paths']) fail('This simulator supports: git filter-repo --invert-paths --path <file>', 129);
  if (!flags.force) die('Refusing to destructively overwrite repo history since\nthis does not look like a fresh clone.\nPlease operate on a fresh clone instead.  If you want to proceed\nanyway, use --force.', 1);
  const hit = (p) => doomed.some((d) => p === d || p.startsWith(`${d.replace(/\/$/, '')}/`));
  // Remote-tracking branches with no local twin become local, then origin goes.
  for (const ref of Object.keys(repo.refs).filter((r) => r.startsWith('refs/remotes/origin/'))) {
    const local = `refs/heads/${ref.slice(20)}`;
    repo.refs[local] ??= repo.refs[ref];
  }
  if (repo.remotes.origin) remoteCmd(ctx, ['remove', 'origin']);
  const tips = Object.entries(repo.refs).map(([, sha]) => sha);
  const order = walk(repo, [...tips]).reverse();
  const done = new Map();
  const visit = (sha) => {
    if (done.has(sha)) return done.get(sha);
    const c = commitOf(repo, sha);
    let parents = c.parents.map(visit);
    parents = [...new Set(parents.filter(Boolean))];
    const files = filesAt(repo, sha);
    for (const p of Object.keys(files)) if (hit(p)) delete files[p];
    const tree = writeTree(repo, files);
    const wasEmpty = c.parents.length === 1 && c.tree === commitOf(repo, c.parents[0]).tree;
    const nowEmpty = parents.length === 1 ? tree === commitOf(repo, parents[0]).tree : !parents.length && !Object.keys(files).length;
    let out;
    if (nowEmpty && !wasEmpty && c.parents.length < 2) out = parents[0] ?? null;
    else {
      const message = c.message.replace(/\b[0-9a-f]{7,40}\b/g, (word) => {
        for (const [from, to] of done) if (to && from.startsWith(word)) return to.slice(0, word.length);
        return word;
      });
      out = putCommit(repo, { tree, parents, author: c.author, committer: c.committer, message });
    }
    done.set(sha, out);
    return out;
  };
  order.forEach(visit);
  for (const [ref, sha] of Object.entries(repo.refs)) {
    const to = done.get(sha);
    if (to) repo.refs[ref] = to; else deleteRef(repo, ref);
  }
  if (!repo.head.ref) repo.head = { sha: done.get(repo.head.sha) };
  repo.reflogs = {};
  repo.state = {};
  forceFiles(repo, filesAt(repo, headSha(repo)));
  const keep = reachable(repo);
  for (const s of Object.keys(repo.objects)) if (!keep.has(s)) delete repo.objects[s];
  ctx.events.rewrote = true;
  ctx.events.pruned = true;
  return `Parsed ${order.length} commits\nNew history written.\nRemoved the "origin" remote, so this can't be pushed by accident.\nRefs and old objects have been cleaned up.\n`;
}

const ALL = { ...COMMANDS, fetch: (ctx, args) => fetch(ctx, args), pull, push, remote: remoteCmd, config, 'filter-repo': filterRepo };
export const GIT_COMMANDS = Object.keys(ALL);

// ------------------------------------------------------------------ the shell
/** Words, quotes and the operators && ; > >> */
export function tokenize(line) {
  const out = [];
  let word = null;
  const flush = () => { if (word !== null) out.push({ w: word }); word = null; };
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"' || c === "'") {
      let s = '';
      for (i++; i < line.length && line[i] !== c; i++) {
        if (c === '"' && line[i] === '\\' && /["\\$`]/.test(line[i + 1] ?? '')) i++;
        s += line[i];
      }
      if (i >= line.length) fail('The quote is not closed.', 2);
      word = (word ?? '') + s;
    } else if (c === '\\' && i + 1 < line.length) word = (word ?? '') + line[++i];
    else if (/\s/.test(c)) flush();
    else if (c === '&' && line[i + 1] === '&') { flush(); out.push({ op: '&&' }); i++; }
    else if (c === ';') { flush(); out.push({ op: ';' }); }
    else if (c === '>') {
      flush();
      if (line[i + 1] === '>') { out.push({ op: '>>' }); i++; } else out.push({ op: '>' });
    } else word = (word ?? '') + c;
  }
  flush();
  return out;
}

const HELP = `Git: status add commit log show diff branch switch checkout restore reset revert
cherry-pick merge rebase reflog stash bisect clean tag rm mv fetch pull push
remote fsck gc blame cat-file rev-parse ls-files filter-repo
Shell: ls, cat FILE, echo "text" > FILE (or >>), rm FILE, touch FILE, mv, clear
`;

function shell(ctx, [name, ...args]) {
  const repo = ctx.repo;
  const need = (p) => { if (!(p in repo.work)) fail(`${name}: ${p}: No such file or directory`); return p; };
  switch (name) {
    case 'ls': return Object.keys(repo.work).filter((p) => args.includes('-a') || !p.split('/').some((s) => s.startsWith('.'))).sort(bytewise).map((p) => `${p}\n`).join('');
    case 'cat': return args.map((p) => repo.work[need(p)]).join('');
    case 'echo': return `${args.join(' ')}\n`;
    case 'touch': args.forEach((p) => { repo.work[p] ??= ''; }); return '';
    case 'rm': args.filter((a) => !a.startsWith('-')).forEach((p) => { delete repo.work[need(p)]; }); return '';
    case 'mv': { const [a, b] = args; repo.work[b] = repo.work[need(a)]; delete repo.work[a]; return ''; }
    case 'help': return HELP;
    case 'run-tests': case './run-tests': {
      if (!ctx.test) return 'There are no tests in this repository.\n';
      const ok = ctx.test(repo.work);
      if (!ok) fail(ctx.testText?.[1] ?? 'FAIL', 1);
      return `${ctx.testText?.[0] ?? 'PASS'}\n`;
    }
    case 'rotate-key':
      ctx.world.keyRotated = true;
      return 'Old key revoked and a new one issued. The leaked copy no longer opens anything.\n';
    default: fail(`${name}: command not found (try "help")`, 127);
  }
  return '';
}

/**
 * Run one line as `actor`. Returns {out, ok, events, needsMessage?, needsTodo?}.
 * The world is changed in place.
 */
export function run(world, line, { actor = 'you', test, testText, todo, acceptEditor } = {}) {
  const repo = world.repos[actor];
  world.time += 60;
  const events = {};
  const ctx = { world, repo, identity: PEOPLE[actor], time: world.time, events, test, testText, todo, acceptEditor };
  let out = '', ok = true;
  try {
    const tokens = tokenize(line.trim().replace(/^\$\s*/, ''));
    let skip = false;
    for (let i = 0; i < tokens.length;) {
      const words = [];
      let redirect = null, joiner = null;
      for (; i < tokens.length; i++) {
        const t = tokens[i];
        if (t.op === '&&' || t.op === ';') { joiner = t.op; i++; break; }
        if (t.op) {
          if (!tokens[i + 1]?.w) fail('syntax error: a file name must follow > ', 2);
          redirect = { append: t.op === '>>', path: tokens[++i].w };
        } else words.push(t.w);
      }
      if (!words.length) continue;
      if (!skip) {
        try {
          let text;
          if (words[0] === 'git') {
            const sub = words[1];
            if (!sub || sub === 'help' || sub === '--help') text = HELP;
            else {
              const command = ALL[sub];
              if (!command) fail(`git: '${sub}' is not a command this simulator has. Type "help" for the list.`, 1);
              text = command(ctx, words.slice(2));
            }
          } else text = shell(ctx, words);
          if (redirect) repo.work[redirect.path] = (redirect.append ? repo.work[redirect.path] ?? '' : '') + text;
          else out += text;
        } catch (e) {
          if (!(e instanceof GitError)) throw e;
          out += e.message ? `${e.message.replace(/\n$/, '')}\n` : '';
          ok = false;
          if (e.needsMessage !== undefined) return { out, ok, events, needsMessage: e.needsMessage };
          if (e.needsTodo) return { out, ok, events, needsTodo: e.needsTodo };
          if (joiner === '&&') skip = true;
        }
      }
      if (joiner === ';') skip = false;
    }
  } catch (e) {
    ok = false;
    out += e instanceof GitError ? `${e.message}\n` : `The simulator hit a bug: ${e.message}\n`;
    if (!(e instanceof GitError)) events.bug = e.stack;
  }
  return { out, ok, events };
}

/** A fresh clone of the shared remote for a teammate (or you). */
export function clone(world, actor) {
  const origin = addRemoteRepo(world);
  const repo = (world.repos[actor] = newRepo());
  repo.remotes.origin = REMOTE_URL;
  const me = { ...PEOPLE[actor], time: world.time };
  const branch = origin.head.ref.slice(11);
  for (const [ref, sha] of Object.entries(origin.refs)) {
    copyObjects(origin, repo, sha);
    if (ref.startsWith('refs/heads/')) repo.refs[`refs/remotes/origin/${ref.slice(11)}`] = sha;
    else repo.refs[ref] = sha;
  }
  const sha = origin.refs[origin.head.ref];
  if (!sha) return repo;
  repo.refs[`refs/heads/${branch}`] = sha;
  repo.upstream[branch] = `origin/${branch}`;
  repo.head = { ref: `refs/heads/${branch}` };
  log(repo, `refs/heads/${branch}`, null, sha, `clone: from ${REMOTE_URL}`, me);
  log(repo, 'HEAD', null, sha, `clone: from ${REMOTE_URL}`, me);
  forceFiles(repo, filesAt(repo, sha));
  return repo;
}

/**
 * Build a repository from a script. Lines are ordinary commands, plus:
 *   "> path" followed by indented lines writes a file,
 *   "@origin" creates the remote, "@clone priya" clones it,
 *   "@priya <command>" runs as the teammate.
 */
export function play(world, script, options = {}) {
  const lines = script.split('\n');
  for (let i = 0; i < lines.length; i++) {
    let line = lines[i].trim();
    if (!line || line.startsWith('#')) continue;
    let actor = 'you';
    const as = /^@(priya|mirror|you)\s+(.*)$/.exec(line);
    if (as) [, actor, line] = as;
    if (line === '@origin') { addRemoteRepo(world); continue; }
    if (line.startsWith('@clone ')) { clone(world, line.slice(7)); continue; }
    const file = /^>\s*(\S+)$/.exec(line);
    if (file) {
      const body = [];
      while (i + 1 < lines.length && /^ {2}|^\s*\|/.test(lines[i + 1])) body.push(lines[++i].replace(/^\s*\|?/, ''));
      world.repos[actor].work[file[1]] = body.map((l) => `${l}\n`).join('');
      continue;
    }
    const result = run(world, line, { ...options, actor });
    if (!result.ok && !options.allowFailure?.(line)) throw new Error(`setup failed: ${line}\n${result.out}`);
  }
  return world;
}

export { statusLong, headSha, currentBranch, subjectOf };
