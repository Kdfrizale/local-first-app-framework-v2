// One play-through of a case: the world, what you have done, and the score.
// Saving stores only the list of actions, because replaying them rebuilds the
// same repository, commit ids and all.
import { newWorld, play, run, tokenize } from '../engine/world.js';

export const clone = (world) => structuredClone(world);

export function buildCase(c) {
  return play(newWorld(), c.setup, { test: c.test });
}

const options = (c) => ({ test: c?.test, testText: c?.testText });

/** Everything that can change, used to tell whether a command did anything. */
const fingerprint = (world) => JSON.stringify([world.keyRotated, ...Object.values(world.repos).map((r) => [r.head, r.refs, r.index, r.unmerged, r.work, r.state, r.upstream, r.remotes])]);

export function createSession(c, start = buildCase(c)) {
  let world = clone(start);
  let actions = [];
  const session = {
    case: c,
    start,
    get world() { return world; },
    get actions() { return actions; },

    /** Do one action: {line, todo?, actor?} or {path, text} for the editor. */
    act(action) {
      if (action.path !== undefined) {
        world.time += 60;
        if (action.text === null) delete world.repos.you.work[action.path];
        else world.repos.you.work[action.path] = action.text;
        actions.push({ ...action });
        return { out: '', ok: true, events: {}, counted: false };
      }
      const before = fingerprint(world);
      const next = clone(world);
      const result = run(next, action.line, { ...options(c), todo: action.todo, actor: action.actor });
      if (result.needsTodo || result.needsMessage !== undefined) return result; // nothing happened yet
      world = next;
      const changed = before !== fingerprint(world);
      const counted = changed && !action.actor && /(^|&&|;)\s*(git|rotate-key)\b/.test(action.line) && !/^\s*git fetch\b/.test(action.line);
      actions.push({ ...action, counted });
      return { ...result, counted, changed };
    },

    /** What an action would do, without doing it. */
    preview(action) {
      const next = clone(world);
      const result = run(next, action.line, { ...options(c), todo: action.todo });
      return { ...result, world: next };
    },

    undo() {
      const kept = actions.slice(0, -1);
      session.restore(kept);
    },

    restore(saved) {
      world = clone(start);
      actions = [];
      for (const a of saved) session.act(a);
    },

    get moves() { return actions.filter((a) => a.counted).length; },

    score() {
      return judge(c, world, start, session.moves);
    },
  };
  return session;
}

export function judge(c, world, start, moves) {
  const test = ([text, check]) => {
    let ok = false;
    try { ok = !!check(world, start); } catch { ok = false; }
    return { text, ok };
  };
  const goals = c.goals.map(test);
  const safety = c.safety.map(test);
  const solved = goals.every((g) => g.ok);
  const safe = safety.every((g) => g.ok);
  const stars = !solved ? 0 : !safe ? 1 : moves <= c.par ? 3 : 2;
  return { goals, safety, solved, safe, moves, par: c.par, stars };
}

/** The usual wrong turns a case knows about that are true of this state. */
export function slips(c, world, start) {
  return (c.slips ?? []).filter(([when]) => {
    try { return !!when(world, start); } catch { return false; }
  }).map(([, text]) => text);
}

/** A worked solution as a list of actions, with {names} filled in from the start. */
export function solutionActions(c, solution, start) {
  const vars = c.vars?.(start) ?? {};
  const fill = (line) => line.replace(/\{([a-z]+)\}/g, (_, k) => vars[k]);
  const session = createSession(c, start);
  if (solution.rebase) {
    const line = `git rebase -i ${solution.rebase}`;
    const { needsTodo } = session.act({ line });
    const todo = needsTodo.todo.map((t, i) => ({ action: solution.actions[i], sha: t.sha.slice(0, 7), message: i === 0 ? solution.message : undefined }));
    return [{ line, todo }];
  }
  return solution.map((raw) => {
    const file = /^> (\S+)\n([\s\S]*)$/.exec(raw);
    if (file) return { path: file[1], text: file[2].split('\n').map((l) => `${l.replace(/^\s*\|?/, '')}\n`).join('') };
    return { line: fill(raw) };
  });
}

export { tokenize };
