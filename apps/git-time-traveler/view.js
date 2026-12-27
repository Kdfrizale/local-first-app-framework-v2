// The game screen. It needs only a store (the framework's, or the try-out's
// stand-in); everything about Git lives in engine/ and game/.
import { h, button, sheet, copy } from './ui/dom.js';
import { drawGraph, bisectMarks } from './ui/graph.js';
import { CASES, CHAPTERS, CHIPS, caseById } from './game/cases.js';
import { createSession, solutionActions, slips } from './game/session.js';
import { PRESETS, teammate } from './game/sandbox.js';
import { trees, explain, suggest, quote, layout, lostEdits } from './game/model.js';
import { headSha, currentBranch, filesAt, blobText, short, subjectOf, revParse, status } from './engine/repo.js';
import { commitPatch, commitHeader } from './engine/show.js';
import { hunks } from './engine/diff.js';

const stars = (n) => '★★★'.slice(0, n) + '☆☆☆'.slice(n);
/** Commands whose effect is worth guessing before you see it. */
const MOVERS = /^git\s+(reset|revert|merge|rebase|cherry-pick|pull|push)\b(?!.*\s--(abort|quit|continue|skip)\b)[^;&>]*$/;
const EARLY = ['start', 'places', 'labels'];

export function mountApp({ store, keepStorage = () => {} }) {
  const $ = (sel) => document.querySelector(sel);
  let c, session, entries, tab, view, preview, ghosts, hintsShown, betChoice, cursor, storyOpen;
  let sandbox = null; // {preset, seed} while in free play
  let guess = null; // a prediction being made
  let asked, called, spent, peeked, allWords, seen, lastWorld;

  const record = (id) => store.get('progress', id) ?? {};
  async function write(id, values) {
    if (store.has('progress', id)) await store.update('progress', id, values);
    else await store.insert('progress', { id, ...values });
    keepStorage();
  }
  const saveSession = () => {
    const id = sandbox ? 'sandbox' : c.id;
    const values = { actions: JSON.stringify(session.actions), ...(sandbox ? { preset: sandbox.preset, seed: sandbox.seed } : {}) };
    if (!sandbox) {
      const score = rated();
      const best = record(id).stars ?? 0;
      Object.assign(values, { spent, peeked, called: called ?? null });
      if (score.stars > best) Object.assign(values, { stars: score.stars, moves: score.moves });
      if (score.solved && called) values.everCalled = true;
    }
    write(id, values);
    write('last', { case: id });
  };

  /** The third star is for a clean go: within par, counting rewound moves, and no answer hint. */
  function rated() {
    const score = session.score();
    if (score.stars === 3 && (peeked || spent > c.par)) score.stars = 2;
    return score;
  }

  /** What to say about a move: goals it undid, and wrong turns this case recognises. */
  function coaching(before, after) {
    if (sandbox) return [];
    const was = judged(before), now = judged(after), first = judged(session.start);
    const undone = was.filter((g, i) => g.ok && !now[i].ok && !first[i].ok).map((g) => `That undid something you had: "${g.text}".`);
    const old = new Set(slips(c, before, session.start));
    const fresh = slips(c, after, session.start).filter((t) => !old.has(t));
    return (fresh.length ? fresh : undone).map((text) => ({ kind: 'coach', text }));
  }
  const judged = (world) => c.goals.map(([text, check]) => {
    let ok = false;
    try { ok = !!check(world, session.start); } catch { /* not true yet */ }
    return { text, ok, kind: 'goal' };
  });

  // ---------------------------------------------------------------- acting
  function step(action) {
    const before = structuredClone(session.world);
    const result = session.act(action);
    if (result.needsTodo || result.needsMessage !== undefined) return result;
    if (result.counted) spent++;
    const notes = [...coaching(before, session.world), ...explain(before, session.world, { edit: action.path !== undefined })];
    if (!sandbox && !result.ok && /no changes added to commit|nothing added to commit/.test(result.out)) {
      notes.unshift({ kind: 'coach', text: 'Nothing was saved: the staging area holds no change. "git add" chooses what the commit will take.' });
    }
    if (action.actor) entries.push({ line: action.line, who: 'Priya', out: result.out, ok: result.ok, notes });
    else if (action.path !== undefined) entries.push({ line: `edit ${action.path}`, edit: true, out: '', ok: true, notes });
    else entries.push({ line: action.line, out: result.out, ok: result.ok, notes });
    return result;
  }

  function load(id, { saved, preset, seed } = {}) {
    preview = null;
    guess = null;
    asked = false;
    called = null;
    allWords = false;
    seen = new Set();
    lastWorld = null;
    spent = 0;
    peeked = false;
    entries = [];
    tab = 'files';
    view = 'you';
    ghosts = false;
    hintsShown = 0;
    betChoice = null;
    storyOpen = false;
    cursor = 0;
    if (id === 'sandbox') {
      const kept = preset ? {} : record('sandbox');
      sandbox = { preset: preset ?? kept.preset ?? 'project', seed: seed ?? kept.seed ?? 7 };
      const p = PRESETS.find((x) => x.id === sandbox.preset) ?? PRESETS[1];
      c = { id: 'sandbox', title: `Sandbox: ${p.title}`, goals: [], safety: [], par: 0, setup: p.setup(sandbox.seed), team: p.team };
      saved = preset ? [] : JSON.parse(kept.actions ?? '[]');
    } else {
      sandbox = null;
      c = caseById(id) ?? CASES[0];
      saved ??= JSON.parse(record(c.id).actions ?? '[]');
    }
    session = createSession(c);
    try {
      for (const a of saved) step(a);
    } catch {
      session = createSession(c); // a save from an older version of the case
      entries = [];
    }
    if (!sandbox && session.actions.length) {
      const kept = record(c.id);
      spent = Math.max(kept.spent ?? 0, session.moves);
      peeked = !!kept.peeked;
      called = kept.called ?? null;
      asked = true;
    } else spent = session.moves;
    if (!sandbox) peeked = !!record(c.id).peeked;
    write('last', { case: sandbox ? 'sandbox' : c.id });
    try { history.replaceState(null, '', `#${sandbox ? 'sandbox' : c.id}`); } catch { /* sandboxed page */ }
    $('#line').value = '';
    render();
  }

  function after(wasSolved) {
    saveSession();
    if (entries.at(-1)?.notes.some((n) => n.kind === 'coach')) tab = 'output';
    render();
    if (!sandbox && !wasSolved && session.score().solved) toast(`Solved ${stars(rated().stars)}`, 'See why', recap);
  }

  /** What a prediction about this line would be checked against, or null. */
  function question(line) {
    if (sandbox || nextStep()?.do || !MOVERS.test(line) || session.score().solved) return null;
    if (c.bet && /^git\s+push\b/.test(line)) return null; // the case's own question already asks this
    const result = session.preview({ line });
    if (result.needsTodo || result.needsMessage !== undefined) return null;
    const a = session.world.repos.you, b = result.world.repos.you;
    if (/^git\s+push\b/.test(line)) {
      if (result.ok && JSON.stringify(result.world.repos.origin?.refs) === JSON.stringify(session.world.repos.origin?.refs)) return null;
      return { line, result, kind: 'push', answer: result.ok ? 'yes' : 'no' };
    }
    const conflict = Object.keys(b.unmerged).length > 0 && !Object.keys(a.unmerged).length;
    const from = headSha(a), to = headSha(b);
    if (!result.ok && !conflict && from === to) return null; // let Git's refusal speak for itself
    if (/^git\s+reset\b/.test(line) && status(a).unstaged.length) return { line, result, kind: 'edits', answer: lostEdits(a, b).length ? 'no' : 'yes' };
    const answer = conflict ? 'conflict' : from === to ? 'stay' : a.objects[to] ? to : session.world.repos.origin?.objects[to] ? 'theirs' : 'new';
    return { line, result, kind: 'move', answer };
  }

  function ask(q) {
    guess = q;
    asked = true;
    preview = null;
    view = 'you';
    render();
  }

  function answer(pick) {
    const { line, result, kind, answer: right } = guess;
    const repo = session.world.repos.you;
    const ok = pick === right;
    called ??= ok;
    const truth = kind === 'edits' ? (right === 'yes' ? 'Your uncommitted edits stay on disk.' : 'Your uncommitted edits are wiped.')
      : kind === 'push' ? (right === 'yes' ? 'The server takes it.' : 'The server refuses it.')
      : right === 'conflict' ? 'It stops on a conflict.' : right === 'stay' ? 'HEAD stays on the same commit.' : right === 'new' ? 'HEAD lands on a brand new commit.'
        : right === 'theirs' ? 'HEAD lands on a commit downloaded from the server.' : `HEAD lands on ${short(repo, right)} "${subjectOf(repo, right)}".`;
    guess = null;
    showPreview(line, result, { ok, text: `${ok ? 'You called it.' : 'Not quite.'} ${truth}` });
  }

  function showPreview(line, result, verdict) {
    preview = { line, result, verdict, notes: [...coaching(session.world, result.world), ...explain(session.world, result.world)] };
    tab = 'output';
    view = 'you';
    render();
  }

  function runLine(line, extra = {}) {
    line = line.trim();
    if (!line) return;
    preview = null;
    guess = null;
    if (line === 'clear') { entries = []; $('#line').value = ''; render(); return; }
    // The first time you move history in a case, say what you expect to happen.
    const q = asked ? null : question(line);
    if (q) { $('#line').value = line; return ask(q); }
    // An empty message box from the "commit -m" chip opens the message sheet instead of failing.
    const blank = /^(git\s+commit\b.*?)\s+-(a?)m\s+""$/.exec(line);
    if (blank) return messageSheet(blank[2] ? `${blank[1]} -a` : blank[1], '');
    lastWorld = structuredClone(session.world);
    const wasSolved = !sandbox && session.score().solved;
    const lostBefore = !sandbox && !session.score().safe;
    const result = step({ line, ...extra });
    if (result.needsTodo) return rebaseSheet(line, result.needsTodo);
    if (result.needsMessage !== undefined) return messageSheet(line, result.needsMessage);
    $('#line').value = '';
    cursor = 0;
    if (result.out || !result.ok) tab = 'output';
    else if (entries.at(-1)?.notes.some((n) => n.kind === 'warn')) tab = 'output';
    if (/\bgit (reflog|fsck)\b/.test(line)) ghosts = true;
    after(wasSolved);
    if (!sandbox && !lostBefore && !session.score().safe) {
      const broken = session.score().safety.find((s) => !s.ok);
      toast(`Careful: "${broken.text}" is no longer true.`, 'Rewind', undo);
    }
  }

  function doPreview(line) {
    line = line.trim();
    if (!line) return;
    const result = session.preview({ line });
    if (result.needsTodo) return rebaseSheet(line, result.needsTodo);
    if (result.needsMessage !== undefined) return messageSheet(line, result.needsMessage);
    guess = null;
    // Later chapters: a preview is earned by guessing first.
    const q = !sandbox && !EARLY.includes(c.chapter) ? question(line) : null;
    if (q) return ask(q);
    showPreview(line, result);
  }

  function undo() {
    if (!session.actions.length) return;
    preview = null;
    guess = null;
    lastWorld = null;
    const kept = session.actions.slice(0, -1);
    const before = spent;
    session = createSession(c, session.start);
    entries = [];
    for (const a of kept) step(a);
    spent = before; // rewinding is free to do, but the clean-go star remembers
    saveSession();
    render();
  }

  function restart() {
    preview = null;
    session = createSession(c, session.start);
    entries = [];
    ghosts = false;
    betChoice = null;
    guess = null;
    asked = false;
    called = null;
    spent = 0;
    hintsShown = 0;
    lastWorld = null;
    seen = new Set();
    saveSession();
    render();
  }

  // ---------------------------------------------------------------- toast
  let toastTimer;
  function toast(text, action, run) {
    let node = $('.toast');
    if (!node) document.body.append((node = h('div', { class: 'toast', role: 'status' })));
    clearTimeout(toastTimer);
    node.replaceChildren(h('span', {}, text), action ? button(action, () => { node.hidden = true; run(); }) : '');
    node.hidden = false;
    toastTimer = setTimeout(() => (node.hidden = true), 6000);
  }

  // ---------------------------------------------------------------- walkthrough
  /** The one thing to do next in a first-steps case, or null. */
  function nextStep() {
    if (sandbox || !c.guide || session.score().solved) return null;
    if (c.stuck?.[0](session.world, session.start)) return { say: c.stuck[1], rewind: true };
    const ran = session.actions.filter((a) => a.line && !a.actor).map((a) => a.line);
    const i = c.guide.findIndex((g) => !g.done(session.world, session.start, ran, seen));
    return i < 0 ? null : { ...c.guide[i], n: i + 1, of: c.guide.length };
  }

  function stepCard(g) {
    const onLine = g.do && $('#line').value === g.do;
    const act = g.do ? button(g.do, () => { $('#line').value = g.do; tab = 'files'; render(); }, { class: `chip act do${onLine ? '' : ' pulse'}` })
      : g.open ? button(`Open ${g.open}`, () => fileSheet(g.open), { class: 'primary pulse' })
        : g.view ? button('Look at the server', () => showView(g.view), { class: 'primary pulse' })
          : g.rewind ? button('Rewind one step', undo, { class: 'primary pulse' }) : null;
    return h('div', { class: 'step', role: 'status' },
      g.n ? h('p', { class: 'muted' }, `Step ${g.n} of ${g.of}`) : null,
      h('p', {}, g.say),
      g.warn?.[0](session.world) ? h('p', { class: 'verdict' }, g.warn[1]) : null,
      h('div', { class: 'row wrap' }, act, onLine ? h('span', { class: 'muted' }, 'Now tap Run.') : g.do ? h('span', { class: 'muted' }, 'Tap it.') : null));
  }

  function showView(k) {
    view = k;
    seen.add(k);
    render();
  }

  // ---------------------------------------------------------------- render
  function renderHeader() {
    $('#title').textContent = c.title;
    $('#kicker').textContent = sandbox ? 'Free play' : `${CHAPTERS.find((x) => x.id === c.chapter).title} · ${CASES.indexOf(c) + 1} of ${CASES.length}`;
    $('#undo').disabled = !session.actions.length;
    $('#restart').disabled = !session.actions.length;
  }

  /** Asked where the task normally sits, so the graph below stays in view to tap. */
  function guessCard() {
    const pick = (label, value) => button(label, () => answer(value), { class: 'chip' });
    const { line, kind } = guess;
    return h('div', { class: 'guess' },
      h('strong', {}, 'Call it first'),
      h('code', {}, line),
      h('p', {}, kind === 'push' ? 'Will the server take this push?' : kind === 'edits' ? 'You have edits that are not committed. Will they still be there afterwards?' : 'Where will HEAD (the filled label) end up? Tap a commit in the history below, or:'),
      h('div', { class: 'row wrap' }, kind === 'edits' ? [pick('Yes, they stay', 'yes'), pick('No, they are wiped', 'no')] : kind === 'push' ? [pick('Yes, it takes it', 'yes'), pick('No, it refuses', 'no')]
        : [pick('A brand new commit', 'new'), pick('Where it is now', 'stay'), pick('It stops on a conflict', 'conflict'), /^git\s+pull\b/.test(line) ? pick('One from the server', 'theirs') : null]),
      h('div', { class: 'row wrap' },
        button('Just run it', () => runLine(line), { class: 'chip' }),
        button('Cancel', () => { guess = null; render(); }, { class: 'chip' })));
  }

  function renderGoals() {
    const box = $('#goals');
    if (sandbox) {
      const world = session.world;
      box.replaceChildren(h('div', { class: 'tools' },
        ...PRESETS.map((p) => button(p.id === 'tangle' ? 'New tangle' : p.title, () => load('sandbox', { preset: p.id, seed: p.id === 'tangle' ? (sandbox.seed % 100000) + 1 : sandbox.seed }),
          { class: `chip${p.id === sandbox.preset ? ' on' : ''}` })),
        h('p', { class: 'muted dare' }, 'Try: make the same line differ on two branches and merge them. Lose a commit, then find it. Turn three commits into one.'),
        world.repos.priya ? button('Priya pushes work', () => {
          const n = session.actions.filter((a) => a.actor && a.line === 'git push').length + 1;
          for (const a of teammate(n)) {
            const r = step(a);
            if (!r.ok) { toast("Priya's clone ran into trouble. See the output."); step({ line: 'git rebase --abort', actor: 'priya' }); break; }
          }
          tab = 'output';
          saveSession();
          render();
        }, { class: 'chip act' }) : null));
      return;
    }
    const score = rated();
    const item = (g, kind) => h('li', { class: `${kind}${g.ok ? ' ok' : ''}` }, h('span', { class: 'tick', 'aria-hidden': 'true' }, kind === 'keep' ? (g.ok ? '◆' : '✕') : g.ok ? '✓' : '○'), h('span', {}, kind === 'keep' ? h('b', {}, 'Keep: ') : null, g.text));
    const done = score.goals.filter((g) => g.ok).length;
    const moved = session.actions.length > 0;
    if (guess) { box.replaceChildren(guessCard()); box.scrollTop = 0; return; }
    const walk_ = nextStep();
    if (walk_) {
      box.replaceChildren(h('div', { class: `brief${moved ? ' moved' : ''}` },
        h('p', { class: `story${storyOpen ? ' open' : ''}`, onclick: () => { storyOpen = !storyOpen; renderGoals(); } }, c.story),
        toolCard(moved),
        c.bet && (!moved || betChoice !== null) ? betCard() : null,
        stepCard(walk_),
        h('ul', { class: 'goallist' }, score.goals.map((g) => item(g, 'goal')), score.safety.map((g) => item(g, 'keep'))),
        walk_.do || walk_.open || walk_.view ? null : h('div', { class: 'row' }, h('span', { class: 'grow' }), button('Hint', hintSheet, { class: 'chip' }))));
      return;
    }
    box.replaceChildren(
      h('div', { class: `brief${moved ? ' moved' : ''}` },
        h('p', { class: `story${storyOpen ? ' open' : ''}`, onclick: () => { storyOpen = !storyOpen; renderGoals(); } }, c.story),
        c.source && !moved ? h('p', { class: 'muted source' }, 'It happened: ', h('a', { href: c.source.url, target: '_blank', rel: 'noreferrer' }, c.source.text)) : null,
        toolCard(moved),
        c.bet && (!moved || betChoice !== null) ? betCard() : null,
        h('ul', { class: 'goallist' }, score.goals.map((g) => item(g, 'goal')), score.safety.map((g) => item(g, 'keep'))),
        h('div', { class: 'row' },
          h('span', { class: 'count' }, score.solved ? `Solved ${stars(score.stars)}` : `${done} of ${score.goals.length} goals · ${score.moves} of ${c.par} par`),
          score.solved ? button('See why', recap, { class: 'chip act' }) : null,
          score.solved && !score.safe ? button('Rewind', undo, { class: 'primary' }) : null,
          score.solved && CASES[CASES.indexOf(c) + 1] ? button('Next case', () => load(CASES[CASES.indexOf(c) + 1].id), { class: score.safe ? 'primary' : 'chip' }) : null,
          c.noTarget ? null : button('Target', targetSheet, { class: 'chip' }),
          button(`Hint ${hintsShown ? `${hintsShown}/${c.hints.length}` : ''}`, hintSheet, { class: 'chip' }))));
  }

  const toolCard = (moved) => (c.tool && !moved ? h('p', { class: 'tool' }, h('strong', {}, 'New: '), h('code', {}, c.tool[0]), ` ${c.tool[1]}`) : null);

  /** Hints go from a question to the answer, one tap at a time. */
  function hintSheet() {
    hintsShown = Math.max(1, hintsShown);
    let s;
    const list = h('ol', { class: 'hints' });
    const more = button('', () => {
      hintsShown++;
      draw();
    }, { class: 'chip act' });
    const draw = () => {
      if (hintsShown >= c.hints.length && !session.score().solved) { peeked = true; saveSession(); }
      list.replaceChildren(...c.hints.slice(0, hintsShown).map((t) => h('li', {}, t)));
      const left = c.hints.length - hintsShown;
      more.hidden = !left;
      more.textContent = left === 1 ? 'Show the answer (gives up the third star)' : 'Next hint';
    };
    draw();
    s = sheet('Hints', [list, more], { onClose: render });
  }

  function betCard() {
    const solved = session.score().solved;
    const tried = session.actions.some((a) => a.line && c.bet.reveal.test(a.line));
    const show = betChoice !== null && (solved || tried);
    return h('div', { class: 'bet' },
      h('strong', {}, 'Guess first: '), c.bet.q,
      h('div', { class: 'row' }, c.bet.options.map((o, i) => button(o, () => { betChoice = i; render(); },
        { class: `chip${betChoice === i ? ' on' : ''}${show && i === c.bet.answer ? ' right' : ''}${show && betChoice === i && i !== c.bet.answer ? ' wrong' : ''}`, 'aria-pressed': String(betChoice === i), disabled: show }))),
      show ? h('p', { class: 'why' }, `${betChoice === c.bet.answer ? 'You called it. ' : 'Not quite. '}${c.bet.why}`)
        : betChoice !== null ? h('p', { class: 'why' }, 'Noted. Now try it and see.') : null);
  }

  function renderStage() {
    const world = preview ? preview.result.world : session.world;
    const repos = [['you', 'Your clone'], ['origin', 'Server'], ['priya', 'Priya']].filter(([k]) => world.repos[k]);
    if (!world.repos[view]) view = 'you';
    $('#views').replaceChildren(
      ...(repos.length > 1 ? repos.map(([k, label]) => button(label, () => showView(k), { class: `seg${view === k ? ' on' : ''}`, 'aria-pressed': String(view === k) })) : []),
      h('span', { class: 'grow' }),
      headBadge(world.repos[view], view),
      button(ghosts ? 'Hide lost' : 'Show lost', () => { ghosts = !ghosts; render(); }, { class: `seg${ghosts ? ' on' : ''}`, hidden: !(sandbox || ghosts || (!searching() && layout(world.repos.you, { ghosts: true }).nodes.some((n) => n.lost))) }));
    const guessing = guess?.kind === 'move' && view === 'you';
    const graph = drawGraph(world.repos[view], {
      ghosts: view === 'you' && ghosts,
      before: view !== 'you' ? undefined : preview ? session.world.repos.you : lastWorld?.repos.you,
      preview: !!preview,
      onCommit: (sha) => (guessing ? answer(sha === headSha(session.world.repos.you) ? 'stay' : sha) : commitSheet(view, sha)),
      onRef: (name) => {
        if (!guessing) return append(name);
        const at = revParse(session.world.repos.you, name);
        answer(at === headSha(session.world.repos.you) ? 'stay' : at);
      },
    });
    graph.classList.toggle('guessing', guessing);
    $('#stage').replaceChildren(graph);
  }

  function headBadge(repo, who) {
    if (who === 'origin') return h('span', { class: 'badge' }, 'the shared copy');
    const st = repo.state;
    const doing = st.rebase ? 'rebasing' : st.merging ? 'merging' : st.CHERRY_PICK_HEAD ? 'cherry-picking' : st.REVERT_HEAD ? 'reverting' : st.bisect ? 'bisecting' : '';
    const left = bisectMarks(repo)?.left;
    return h('span', { class: `badge${doing || !repo.head.ref ? ' warn' : ''}` }, repo.head.ref ? `on ${currentBranch(repo)}` : 'detached HEAD', doing ? ` · ${doing}` : '', left ? ` · ${left} suspect${left === 1 ? '' : 's'} left` : '');
  }

  function renderPanel() {
    const repo = session.world.repos.you;
    const rows = trees(repo);
    const changed = rows.filter((r) => r.changed);
    const stashed = (repo.reflogs['refs/stash'] ?? []).length;
    $('#tabs').replaceChildren(...[
      button(`Files${changed.length ? ` (${changed.length})` : ''}`, () => { tab = 'files'; render(); }, { class: `tab${tab === 'files' ? ' on' : ''}` }),
      button('Output', () => { tab = 'output'; render(); }, { class: `tab${tab === 'output' ? ' on' : ''}` }),
      h('span', { class: 'grow' }),
      stashed ? h('span', { class: 'badge' }, `${stashed} stash${stashed > 1 ? 'es' : ''}`) : null,
      tab === 'files' ? button('+ file', newFile, { class: 'chip' }) : null].filter(Boolean));
    const panel = $('#panel');
    if (tab === 'files') {
      panel.replaceChildren(
        ...fileTable(rows),
        rows.length ? '' : h('p', { class: 'empty' }, 'No files.'),
        !sandbox && ['start', 'places'].includes(c.chapter) ? h('p', { class: 'empty' }, 'commit: last saved. staged: what the next commit will take. on disk: your file now. Tap a file to see or edit it.') : '');
      return;
    }
    const note = (n) => h('li', { class: n.kind }, n.text);
    const entry = (e) => h('div', { class: `entry${e.ok ? '' : ' failed'}` },
      h('div', { class: 'cmd' }, e.who ? `${e.who} $ ` : e.edit ? '✎ ' : '$ ', e.line),
      e.notes.length ? h('ul', { class: 'notes' }, e.notes.map(note)) : null,
      e.out ? h('pre', {}, e.out) : null);
    panel.replaceChildren(...(preview ? [
      h('div', { class: 'preview' },
        preview.verdict ? h('p', { class: `verdict${preview.verdict.ok ? ' ok' : ''}`, role: 'status' }, preview.verdict.text) : null,
        h('div', { class: 'row' }, h('strong', {}, 'Preview. Nothing has changed yet.'), h('span', { class: 'grow' }),
          button('Run it', () => { asked = true; runLine(preview.line); }, { class: 'chip act' }), button('Cancel', () => { preview = null; render(); }, { class: 'chip' })),
        previewTable(),
        entry({ line: preview.line, out: preview.result.out, ok: preview.result.ok, notes: preview.notes.length ? preview.notes : [{ kind: 'quiet', text: 'Nothing would change.' }] })),
    ] : entries.length ? entries.slice(-40).map(entry) : [h('p', { class: 'empty' }, 'Type a command or tap one below. "Preview" shows what it would do first.')]));
    panel.scrollTop = preview ? 0 : panel.scrollHeight;
    if (!preview && panel.lastElementChild) {
      const top = panel.lastElementChild.offsetTop - panel.offsetTop;
      panel.scrollTop = Math.min(top, panel.scrollHeight);
    }
  }

  /** The three-column table. With `was`, cells that would change are outlined. */
  function fileTable(rows, was) {
    const cell = (present, mark, moved) => h('span', { class: `cell ${mark || (present ? 'same' : 'none')}${moved ? ' moved' : ''}` }, mark || (present ? '·' : ''));
    const row = (r) => {
      const o = was?.get(r.path);
      const moved = (at, mark) => !!was && (!o || o[at] !== r[at] || o[mark] !== r[mark]);
      return h(was ? 'div' : 'button', { type: was ? null : 'button', class: `file${r.changed ? ' changed' : ''}`, ...(was ? {} : { onclick: () => fileSheet(r.path) }) },
        h('span', { class: 'path' }, r.path), cell(r.inHead, '', moved('inHead', 'inHead')), cell(r.inIndex, r.staged, moved('inIndex', 'staged')), cell(r.inWork, r.work, moved('inWork', 'work')));
    };
    return [h('div', { class: 'file head' }, h('span', { class: 'path' }, 'file'), h('span', {}, 'commit'), h('span', {}, 'staged'), h('span', {}, 'on disk')),
      ...rows.filter((r) => r.changed).map(row), ...rows.filter((r) => !r.changed).map(row)];
  }

  function previewTable() {
    const now = trees(session.world.repos.you), then = trees(preview.result.world.repos.you);
    if (JSON.stringify(now) === JSON.stringify(then)) return null;
    const was = new Map(now.map((r) => [r.path, r]));
    const gone = now.filter((r) => !then.some((t) => t.path === r.path)).map((r) => ({ ...r, inHead: false, inIndex: false, inWork: false, staged: '', work: 'gone', changed: true }));
    return h('div', { class: 'would' }, fileTable([...then, ...gone], was));
  }

  /** In "Lost and found", finding it is the exercise: no shortcuts until you have looked. */
  const searching = () => !sandbox && c.chapter === 'lost' && !session.actions.some((a) => /reflog|fsck/.test(a.line ?? ''));

  /** Shortcut names for old commits are offered only once you have looked up where you were. */
  const held = () => (!sandbox && c.chapter === 'lost' && !session.actions.some((a) => /reflog/.test(a.line ?? '')) ? ['ORIG_HEAD', 'HEAD@{1}'] : []);

  function renderSuggestions() {
    const input = $('#line');
    const list = suggest(session.world, input.value, c.extra ?? (c.test ? ['run-tests'] : []), !allWords ? c.verbs ?? CHIPS[sandbox ? 'sandbox' : c.chapter] : null, held());
    $('#suggest').replaceChildren(...list.slice(0, 30).map((s) => button(s.label, () => {
      if (s.more) allWords = true;
      else if (s.set !== undefined) {
        if (s.run && !/""/.test(s.set)) { runLine(s.set); return; }
        input.value = s.set;
        if (s.set.endsWith('""')) { input.focus(); input.setSelectionRange(s.set.length - 1, s.set.length - 1); }
      } else append(s.add, true);
      renderSuggestions();
    }, { class: 'chip' })));
  }

  /** Add a word to the command line, replacing a half-typed one if it matches. */
  function append(word, completing = false) {
    const input = $('#line');
    let text = input.value;
    if (!text) text = 'git ';
    if (completing && !text.endsWith(' ')) {
      const last = text.split(/\s+/).pop();
      text = word.startsWith(last) ? text.slice(0, -last.length) : `${text} `;
    } else if (!text.endsWith(' ')) text += ' ';
    if (word === '-m ""') {
      input.value = `${text}-m ""`;
      input.focus();
      input.setSelectionRange(input.value.length - 1, input.value.length - 1);
    } else input.value = `${text}${word} `;
    renderSuggestions();
  }

  function render() {
    // In a walkthrough only the next step is offered: no chip row, no preview.
    const now = nextStep();
    const walking = !!(now?.do || now?.open || now?.view || now?.rewind);
    $('#suggest').hidden = walking || !!guess;
    $('#preview').hidden = walking;
    $('#run').classList.toggle('pulse', !!now?.do && $('#line').value === now.do);
    renderHeader();
    renderGoals();
    renderStage();
    renderPanel();
    renderSuggestions();
  }

  // ---------------------------------------------------------------- sheets
  function commitSheet(who, sha) {
    const repo = session.world.repos[who];
    if (!repo.objects[sha]) return;
    const id = short(repo, sha);
    let s;
    const use = (line) => button(line, () => { s.close(); view = 'you'; $('#line').value = line; renderSuggestions(); render(); }, { class: 'chip' });
    const patch = commitPatch(repo, sha);
    s = sheet(`Commit ${id}`, [
      h('pre', { class: 'head' }, commitHeader(repo, sha)),
      patch ? diffView(patch) : h('p', { class: 'muted' }, 'A merge commit, or no file changes.'),
      h('p', { class: 'muted' }, 'Put a command on the line (nothing runs yet):'),
      h('div', { class: 'row wrap' }, use(`git show ${id}`), use(`git checkout ${id}`), use(`git cherry-pick ${id}`), use(`git revert ${id}`), use(`git reset --hard ${id}`), use(`git branch rescue ${id}`),
        button('Add id to line', () => { s.close(); append(id); }, { class: 'chip act' })),
    ]);
  }

  function diffView(text) {
    return h('pre', { class: 'diff' }, text.replace(/\n$/, '').split('\n').map((line) => h('span', {
      class: line.startsWith('@@') ? 'hunk' : line.startsWith('+') && !line.startsWith('+++') ? 'add' : line.startsWith('-') && !line.startsWith('---') ? 'del' : /^(diff|index|\+\+\+|---|new file|deleted file)/.test(line) ? 'meta' : '',
    }, `${line}\n`)));
  }

  function fileSheet(path) {
    const repo = session.world.repos.you;
    const committed = filesAt(repo, headSha(repo))[path];
    const staged = repo.index[path];
    const exists = path in repo.work;
    let s;
    const box = h('textarea', { rows: '10', spellcheck: 'false', autocapitalize: 'off', 'aria-label': `${path} on disk` });
    box.value = repo.work[path] ?? '';
    const resolve = (keep) => {
      box.value = box.value.replace(/^<<<<<<<[^\n]*\n([\s\S]*?)^=======\n([\s\S]*?)^>>>>>>>[^\n]*\n/gm, (_, ours, theirs) => (keep === 'ours' ? ours : keep === 'theirs' ? theirs : ours + theirs));
    };
    const act = (action) => {
      const wasSolved = !sandbox && session.score().solved;
      s.close();
      preview = null;
      step(action);
      after(wasSolved);
    };
    const use = (line) => button(line, () => { s.close(); $('#line').value = line; renderSuggestions(); }, { class: 'chip' });
    const conflict = /^<<<<<<< /m.test(box.value);
    const unstagedDiff = staged !== undefined && exists ? hunks(blobText(repo, staged), repo.work[path]) : '';
    const stagedDiff = committed !== staged ? hunks(committed ? blobText(repo, committed) : '', staged ? blobText(repo, staged) : '') : '';
    s = sheet(path, [
      conflict ? h('div', { class: 'row wrap' }, h('span', { class: 'badge warn' }, 'Conflict'),
        button('Keep ours', () => resolve('ours'), { class: 'chip' }), button('Keep theirs', () => resolve('theirs'), { class: 'chip' }), button('Keep both', () => resolve('both'), { class: 'chip' })) : null,
      h('label', {}, exists ? 'On disk (edit, then save)' : 'Not on disk', box),
      h('div', { class: 'row wrap' },
        button('Save file', () => {
          const text = box.value && !box.value.endsWith('\n') ? `${box.value}\n` : box.value;
          if (text === repo.work[path]) toast('Nothing changed yet. Edit the text first.');
          else act({ path, text });
        }, { class: 'primary' }),
        exists ? button('Delete file', () => act({ path, text: null }), { class: 'chip' }) : null),
      unstagedDiff ? [h('h3', {}, 'On disk, not staged'), diffView(unstagedDiff)] : null,
      stagedDiff ? [h('h3', {}, 'Staged, not committed'), diffView(stagedDiff)] : null,
      committed ? h('details', {}, h('summary', {}, 'As last committed'), h('pre', {}, blobText(repo, committed))) : null,
      h('div', { class: 'row wrap' }, use(`git add ${path}`), use(`git restore ${path}`), use(`git restore --staged ${path}`)),
    ]);
  }

  function newFile() {
    const name = h('input', { placeholder: 'name, e.g. notes.txt', autocapitalize: 'off', autocomplete: 'off', 'aria-label': 'File name' });
    let s;
    s = sheet('New file', h('form', { onsubmit: (e) => {
      e.preventDefault();
      const path = name.value.trim();
      if (!/^[\w.-]+(\/[\w.-]+)*$/.test(path) || /(^|\/)\.git(\/|$)|(^|\/)\.\.?(\/|$)/.test(path)) { toast('Use a simple file name.'); return; }
      s.close();
      if (!(path in session.world.repos.you.work)) step({ path, text: '' });
      saveSession();
      render();
      fileSheet(path);
    } }, name, h('button', { type: 'submit', class: 'primary' }, 'Create')));
  }

  function messageSheet(line, prepared) {
    const box = h('textarea', { rows: '4', 'aria-label': 'Commit message' });
    box.value = prepared.replace(/\n$/, '');
    let s;
    s = sheet('Commit message', [
      h('p', { class: 'muted' }, 'Real Git would open an editor here.'), box,
      button('Commit', () => { if (!box.value.trim()) return; s.close(); runLine(`${line} -m ${quote(box.value)}`); }, { class: 'primary' }),
    ]);
  }

  function rebaseSheet(line, { todo }) {
    const repo = session.world.repos.you;
    const items = todo.map((t) => ({ action: 'pick', sha: t.sha, message: '' }));
    const list = h('ol', { class: 'todo' });
    const draw = () => list.replaceChildren(...items.map((item, i) => {
      const select = h('select', { 'aria-label': 'Action', onchange: () => { item.action = select.value; draw(); } },
        ['pick', 'reword', 'edit', 'squash', 'fixup', 'drop'].map((a) => h('option', { value: a, selected: a === item.action }, a)));
      const move = (d) => { const [x] = items.splice(i, 1); items.splice(i + d, 0, x); draw(); };
      const message = ['reword', 'squash'].includes(item.action)
        ? h('input', { placeholder: item.action === 'reword' ? 'New message' : 'Combined message (blank keeps both)', 'aria-label': 'Message', oninput: (e) => { item.message = e.target.value; } })
        : null;
      if (message) message.value = item.message;
      return h('li', {},
        h('div', { class: 'row' }, select, h('span', { class: 'msg' }, h('code', {}, short(repo, item.sha)), ` ${subjectOf(repo, item.sha)}`),
          button('↑', () => move(-1), { class: 'icon', disabled: i === 0, 'aria-label': 'Move up' }),
          button('↓', () => move(1), { class: 'icon', disabled: i === items.length - 1, 'aria-label': 'Move down' })),
        message);
    }));
    draw();
    let s;
    s = sheet('Interactive rebase', [
      h('p', { class: 'muted' }, 'Oldest first, the way Git lists them. squash and fixup fold a commit into the one above.'), list,
      button('Start rebase', () => {
        s.close();
        const wasSolved = !sandbox && session.score().solved;
        preview = null;
        step({ line, todo: items.map((x) => ({ action: x.action, sha: short(repo, x.sha), message: x.message.trim() || undefined })) });
        $('#line').value = '';
        tab = 'output';
        after(wasSolved);
      }, { class: 'primary' }),
    ]);
  }

  function targetSheet() {
    const actions = solutionActions(c, c.solutions[0], session.start);
    const end = createSession(c, session.start);
    for (const a of actions) end.act(a);
    const remote = !!end.world.repos.origin;
    sheet('One finished shape', [
      h('p', { class: 'muted' }, 'What the history looks like after one solution. Yours may differ and still count.'),
      h('h3', {}, 'Your clone'), drawGraph(end.world.repos.you),
      remote ? [h('h3', {}, 'Server'), drawGraph(end.world.repos.origin)] : null,
    ]);
  }

  function recap() {
    const score = rated();
    const i = CASES.indexOf(c);
    const next = CASES[i + 1];
    const mine = session.actions.filter((a) => a.counted).map((a) => a.line);
    // Different sets of commands count as different routes.
    const way = [...new Set(mine.map((l) => l.split(/\s+/).slice(0, 2).join(' ')))].sort().join(' + ') || 'edited by hand';
    const ways = [...new Set([...(record(c.id).ways ?? []), way])];
    write(c.id, { ways });
    const crit = (ok, text) => h('li', { class: ok ? 'ok' : '' }, h('span', { class: 'tick' }, ok ? '★' : '☆'), h('span', {}, text));
    const vars = c.vars?.(session.start) ?? {};
    const named = (l) => l.replace(/\{([a-z]+)\}/g, (_, k) => vars[k]?.slice(0, 7) ?? k);
    const routes = c.solutions.map((sol) => (sol.rebase ? [`git rebase -i ${sol.rebase}`, `(${sol.actions.join(', ')})`] : sol.map((l) => (l.startsWith('> ') ? `edit ${l.slice(2).split('\n')[0]}` : named(l)))));
    let s;
    s = sheet(`Solved ${stars(score.stars)}`, [
      h('ul', { class: 'goallist' },
        crit(score.solved, 'Goals met'),
        crit(score.safe, score.safe ? 'Nothing lost, nothing rewritten that should not be' : score.safety.filter((x) => !x.ok).map((x) => `Missed: ${x.text}`).join(' ')),
        crit(score.stars === 3, `Clean go: ${spent} changing command${spent === 1 ? '' : 's'} (par ${c.par}, rewound ones count, looking is free)${peeked ? ', answer hint used' : ''}`)),
      called ? h('p', {}, '◎ You called your first move before making it.') : null,
      ways.length > 1 ? h('p', {}, `You have now solved this ${ways.length} different ways: ${ways.join('; ')}.`) : c.solutions.length > 1 ? h('p', {}, 'There is more than one way. Can you find another?') : null,
      h('h3', {}, 'The idea'), h('p', {}, c.concept),
      c.source ? h('p', {}, h('a', { href: c.source.url, target: '_blank', rel: 'noreferrer' }, c.source.text)) : null,
      mine.length ? [h('h3', {}, 'Your route'), h('pre', {}, mine.join('\n'))] : null,
      h('details', {}, h('summary', {}, `${routes.length === 1 ? 'A route' : `${routes.length} routes`} tested in real Git`), routes.map((r) => h('pre', {}, r.join('\n')))),
      h('div', { class: 'row wrap' },
        score.safe ? null : button('Rewind that move', () => { s.close(); undo(); }, { class: 'primary' }),
        next ? button('Next case', () => { s.close(); load(next.id, { saved: undefined }); }, { class: score.safe ? 'primary' : 'chip' }) : null,
        c.solutions.length > 1 ? button('Try another way', () => { s.close(); restart(); }, { class: 'chip' }) : null,
        button('Keep looking', () => s.close(), { class: 'chip' }),
        button('Copy result', async () => {
          toast(await copy(`Git time traveler: "${c.title}" ${stars(score.stars)} in ${score.moves} command${score.moves === 1 ? '' : 's'}\n${mine.join('\n')}`) ? 'Copied.' : 'Copy is blocked here.');
        }, { class: 'chip' })),
    ]);
  }

  function menu() {
    let s;
    const total = CASES.reduce((n, x) => n + (record(x.id).stars ?? 0), 0);
    s = sheet('Cases', [
      h('p', { class: 'muted' }, `${total} of ${CASES.length * 3} stars. ◎ means you predicted your first move correctly.`),
      ...CHAPTERS.map((ch) => h('section', {},
        h('h3', {}, ch.title), h('p', { class: 'muted' }, ch.blurb),
        CASES.filter((x) => x.chapter === ch.id).map((x) => h('button', { type: 'button', class: `case${x === c ? ' on' : ''}`, onclick: () => { s.close(); load(x.id); } },
          h('span', {}, x.title), h('span', { class: 'stars' }, `${record(x.id).everCalled ? '◎ ' : ''}${stars(record(x.id).stars ?? 0)}`))))),
      h('section', {}, h('h3', {}, 'Free play'), button('Open the sandbox', () => { s.close(); load('sandbox'); }, { class: 'case' }),
        button('What is real and what is left out', about, { class: 'case' })),
    ]);
  }

  function about() {
    sheet('Real and left out', [
      h('h3', {}, 'Real'),
      h('p', {}, 'The repository here is modelled on Git itself: commit ids are true SHA-1 ids, and merges, rebases, reflogs and status text are tested by running the same commands in Git 2.43 and comparing the results.'),
      h('h3', {}, 'Left out'),
      h('p', {}, 'One remote only. No hooks, submodules, worktrees, file permissions, signed or annotated tags, "add -p" or partial stashes. filter-repo only removes paths. Summaries printed after commit, merge and push are close to Git\'s but not guaranteed identical. Rare cases outside the tested ground may differ.'),
      h('p', {}, '"rotate-key" and "run-tests" are stand-ins for real-world actions, not Git commands.'),
    ]);
  }

  // ---------------------------------------------------------------- wiring
  const input = $('#line');
  $('#run').addEventListener('click', () => runLine(input.value));
  $('#preview').addEventListener('click', () => doPreview(input.value));
  input.addEventListener('input', () => { if (preview || guess) { preview = null; guess = null; renderStage(); renderPanel(); } renderSuggestions(); });
  input.addEventListener('keydown', (e) => {
    const past = session.actions.filter((a) => a.line && !a.actor);
    if (e.key === 'Enter') { e.preventDefault(); runLine(input.value); } else if (e.key === 'ArrowUp' && past.length) {
      e.preventDefault();
      cursor = Math.min(past.length, cursor + 1);
      input.value = past[past.length - cursor].line;
    } else if (e.key === 'ArrowDown' && cursor) {
      e.preventDefault();
      cursor--;
      input.value = cursor ? past[past.length - cursor].line : '';
    }
  });
  $('#undo').addEventListener('click', undo);
  $('#restart').addEventListener('click', restart);
  $('#menu').addEventListener('click', menu);

  const wanted = location.hash.slice(1);
  const lastPlayed = store.get('progress', 'last')?.case;
  load(wanted === 'sandbox' || caseById(wanted) ? wanted : lastPlayed ?? CASES[0].id);
  return { load, runLine, get session() { return session; } };
}

