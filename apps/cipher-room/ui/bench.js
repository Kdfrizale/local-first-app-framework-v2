// The codebreaker's bench. You peel a message one lock at a time: pick a tool,
// set its key, keep the layer when the text underneath looks right.
import { h, button, block, letterChart, icGauge, englishness, meter, copy, toast } from './dom.js';
import { recovered, mirrorRead } from '../core/letters.js';
import { CIPHERS } from '../core/ciphers.js';
import { repeats, pairSymbols } from '../core/attacks.js';
import { readWords, readPartial, evidence } from '../core/measures.js';
import { keyEditor } from './keys.js';
import { aidsFor, boardRead } from './aids.js';

export const TOOLS = {
  caesar: 'Shift', mirror: 'Mirror', affine: 'Affine', board: 'Alphabet', vigenere: 'Vigenère', autokey: 'Autokey', columnar: 'Columns',
  rail: 'Rails', playfair: 'Playfair', pairs: 'Pairs', hill: 'Matrix', enigma: 'Enigma', bombe: 'Bombe',
};
const toolName = (t) => ({ substitution: 'board', homophonic: 'board', polybius: 'pairs' }[t] ?? t);

const startKey = (tool) => ({
  caesar: { shift: 0 }, mirror: { flip: false, at: 0 }, affine: { a: 1, b: 0 }, board: { map: {} }, vigenere: { key: 'A' }, autokey: { key: 'A' },
  columnar: { order: [0, 1, 2, 3, 4] }, rail: { rails: 2 }, playfair: { key: '' }, pairs: {}, hill: { m: [1, 0, 0, 1] },
  enigma: { rotors: ['I', 'II', 'III'], reflector: 'B', rings: [1, 1, 1], start: 'AAA', plugs: '' },
  bombe: { rotors: ['I', 'II', 'III'], reflector: 'B', rings: [1, 1, 1], start: 'AAA', plugs: '' },
}[tool]);

/** What one tool with one key makes of a text. */
export function apply(tool, key, text) {
  if (tool === 'board') return boardRead(text, key.map);
  if (tool === 'pairs') return /^[ADFGX]+$/.test(text) ? pairSymbols(text) : text;
  if (tool === 'bombe') return CIPHERS.enigma.decrypt(text, key);
  if (/[^A-Z]/.test(text)) return text; // numbers and gaps go to the Alphabet tool first
  if (tool === 'mirror') return mirrorRead(text, key);
  return CIPHERS[tool].decrypt(text, key);
}

const lit = (parts, join) => h('p', { class: 'plaintext' }, ...parts.flatMap(([w, real]) => [h('span', { class: real ? 'real' : '' }, w.toLowerCase()), join]));

/** The reading, with real words lit. The count is always the number lit. */
export function reading(text, space, gapped = false) {
  // The sender's own word breaks are showing: add none of our own.
  if (gapped && space) {
    const parts = text.split(/( )/).map((w) => [w, /^[A-Z]{2,}$/.test(w) && space.rank(w) !== undefined]);
    return { node: lit(parts, ''), count: parts.filter(([, real]) => real).length, text };
  }
  if (space && /[· ]/.test(text) && /[A-Z]/.test(text)) {
    const parts = readPartial(text, space);
    return { node: lit(parts, ''), count: parts.filter(([, real]) => real).length, text };
  }
  if (!space || !/^[A-Z]+$/.test(text)) return { node: block(text), count: 0, text };
  const { words, count, share } = readWords(text, space);
  // A few lucky words in a sea of noise would mislead, so light none of them.
  if (share < 0.3) return { node: block(text), count: 0, text };
  return { node: lit(words, ' '), count, text: words.map(([w]) => w.toLowerCase()).join(' ') };
}

/** For a half-filled alphabet: what speaks for the guesses, and against them. */
function proof(found) {
  const times = (n) => `${n} time${n === 1 ? '' : 's'}`;
  const good = [found.the ? `THE shows ${times(found.the)}` : '', found.and ? `AND shows ${times(found.and)}` : ''].filter(Boolean).join(', ');
  return [
    h('p', { class: 'muted' }, `${found.filled} of ${found.total} letters filled in.${good ? ` For you: ${good}.` : ''}`),
    found.doubt ? h('p', { class: 'against' }, `Against you: ${found.odd.map(([four, n]) => `${four} (${times(n)})`).join(', ')} hardly ever happens in English. Check those letters.`) : null,
  ];
}

/**
 * state: { peels: [{tool,key}], tool, keys: {tool: key}, views: {tool: {}}, hints, auto }
 * `truth` (letters) makes it a challenge; `onSolved(state)` fires once.
 * `layered` says more than one lock may need to come off. `simple` hides what a
 * first level does not need. `onStuck` fires after many tries that got nowhere.
 */
export function bench({ cipher, truth, tools, crib, enough = 0.97, layered = false, simple = false, breaks, plain: truthSpaced, stars = false, counts = false, state, signal, scorer, space, onSolved, onStuck, onChange = () => {} }) {
  const all = Object.keys(TOOLS);
  const offered = [...new Set((tools ?? []).map(toolName))];
  state.peels ??= [];
  state.keys ??= {};
  state.views ??= {};
  state.history ??= [];
  state.tool ??= offered[0] ?? 'caesar';
  const plain = () => simple && !state.more;
  const root = h('div', { class: 'bench' });
  // A careless sender's word breaks, kept on screen.
  const gapped = (text) => (breaks && !state.peels.length ? [...text].map((c, i) => (breaks.has(i) ? `${c} ` : c)).join('') : text);
  const working = () => state.peels.reduce((t, p) => apply(p.tool, p.key, t), cipher);
  const keyOf = (tool) => (state.keys[tool] ??= startKey(tool));
  let preview = '';
  let solvedShown = false;
  const output = h('div', { class: 'output' });
  const aidBox = h('div', { class: 'aids' });
  const keyBox = h('div', { class: 'keybox' });
  const peelBox = h('div', { class: 'peels' });
  const analysis = h('details', { class: 'analysis' });
  analysis.open = state.analysis ?? counts;

  // A running codebreaker belongs to one tool on one layer. Leaving either stops it.
  const runs = new Map();
  let working_on = new AbortController();
  const stopRuns = () => {
    working_on.abort();
    working_on = new AbortController();
    runs.clear();
    state.note = '';
  };
  signal.addEventListener('abort', () => working_on.abort());

  // Undo steps back through keys and locks. Quick runs of changes count as one.
  let remembered = 0;
  const remember = (always) => {
    const now = performance.now();
    if (always || now - remembered > 700) {
      state.history.push(structuredClone({ tool: state.tool, keys: state.keys, peels: state.peels }));
      if (state.history.length > 60) state.history.shift();
    }
    remembered = now;
  };
  const restore = (snapshot) => {
    stopRuns();
    Object.assign(state, structuredClone(snapshot));
    remembered = 0;
    draw();
  };

  const ctx = () => {
    const tool = state.tool;
    return {
      input: working(),
      key: keyOf(tool),
      view: (state.views[tool] ??= {}),
      crib,
      scorer,
      signal: working_on.signal,
      runs,
      preview: () => preview,
      note: (text) => (state.note = text),
      breaks: state.peels.length ? null : breaks,
      stars,
      peek: () => {
        state.peeked = true;
        onChange();
      },
      usedAuto: () => {
        state.auto = true;
        onChange();
      },
      setKey(key) {
        if (state.tool === tool) remember();
        state.keys[tool] = structuredClone(key);
        if (state.tool === tool) drawTool();
      },
      redraw: () => drawAids(),
    };
  };

  // On a phone the reading scrolls out of sight while you work a tool, so a strip
  // at the top keeps showing it.
  const peekText = h('span', { class: 'mono' });
  const peekScore = h('b');
  const peek = h('button', { type: 'button', class: 'peek', hidden: true, 'aria-label': 'Show what it reads now', onclick: () => output.scrollIntoView({ block: 'center', behavior: 'smooth' }) }, h('em', {}, 'Now reads'), peekText, peekScore);
  // Only once the page header has scrolled away, so the strip never covers it.
  const place = () => {
    const whole = root.getBoundingClientRect();
    const read = output.getBoundingClientRect();
    peek.hidden = !(whole.top < 0 && whole.bottom > 200 && (read.bottom < 60 || read.top > innerHeight - 90));
  };
  addEventListener('scroll', place, { passive: true, signal });

  // "Warmer" and "colder", and noticing when someone is stuck.
  let lastShown = '';
  let lastScore = null;
  let best = 0;
  let fruitless = 0;
  let triedAt = 0;
  function drawOutput() {
    preview = apply(state.tool, keyOf(state.tool), working());
    const partial = preview.includes('·');
    const found = partial ? evidence(preview, scorer) : null;
    const score = partial ? (found.mean === null ? 0 : Math.round(Math.max(0, Math.min(1, (found.mean + 6.6) / 2.4)) * 100)) : englishness(scorer, preview);
    const solved = !!truth && recovered(preview, truth) >= enough;
    // Once it is open, show the sender's own words rather than a guess at them.
    const read = solved && truthSpaced
      ? { node: lit(truthSpaced.split(' ').map((w) => [w, true]), ' '), count: truthSpaced.split(' ').length, text: truthSpaced.toLowerCase() }
      : reading(gapped(preview), space, !!breaks && !state.peels.length);
    let warmth = '';
    if (preview !== lastShown) {
      if (lastScore !== null && score > lastScore + 2) warmth = '▲ warmer';
      else if (lastScore !== null && score < lastScore - 2) warmth = '▼ colder';
      if (score > best + 2) [best, fruitless] = [score, 0];
      // One sweep of a dial is one try, so only count tries with a pause between.
      else if (lastShown && !solved && performance.now() - triedAt > 900 && ++fruitless === 12) onStuck?.();
      triedAt = performance.now();
      [lastShown, lastScore] = [preview, score];
      state.warmth = warmth;
    }
    output.classList.toggle('solved', solved);
    const bar = meter(score, partial ? 'Filled parts read like English' : 'Reads like English');
    if (truth) bar.classList.add('has-goal');
    output.replaceChildren(
      h('div', { class: 'output-head' },
        h('h3', {}, solved ? '✓ You read it' : truth ? 'Goal: make it read' : 'What it reads now'),
        truth ? h('span', { class: 'muted' }, `${working().replace(/ /g, '').length} ${/\d/.test(working()) ? 'digits' : 'letters'}`) : '',
        button('↶ Undo', () => restore(state.history.pop()), { class: 'quiet', disabled: !state.history.length }),
        button('Restart', () => {
          remember(true);
          restore({ tool: offered[0] ?? 'caesar', keys: {}, peels: [] });
        }, { class: 'quiet', disabled: !state.history.length })),
      read.node,
      found && found.mean === null ? h('p', { class: 'muted' }, 'Not enough filled in yet to judge how it reads.') : bar,
      ...(found ? proof(found).filter(Boolean) : []),
      h('p', { class: 'muted', role: 'status' }, [read.count ? `${read.count} real word${read.count === 1 ? '' : 's'} lit` : 'No real words yet', solved ? '' : state.warmth].filter(Boolean).join(' · ')),
      ...[
        state.note ? h('p', { class: 'muted' }, state.note) : null,
        truth ? null : h('div', { class: 'row' }, button('Copy this', () => copy(read.text), { class: 'quiet' })),
      ].filter(Boolean),
    );
    peekText.textContent = read.text.slice(0, 70) || '…';
    peekScore.textContent = solved ? '✓' : found && found.mean === null ? '' : `${score}%`;
    peek.classList.toggle('solved', solved);
    if (root.isConnected) requestAnimationFrame(place);
    if (solved && !solvedShown) {
      solvedShown = true;
      onSolved?.(state);
    }
  }

  function drawAids() {
    aidBox.replaceChildren(...aidsFor(state.tool, ctx()).filter(Boolean));
  }

  function drawTool() {
    keyBox.replaceChildren(
      state.tool === 'board' || state.tool === 'bombe' ? '' : keyEditor(state.tool, keyOf(state.tool), (key) => {
        remember();
        state.keys[state.tool] = key;
        state.note = '';
        drawOutput();
        // Tools that show the text under this key follow along.
        if (['columnar', 'vigenere', 'enigma'].includes(state.tool)) drawAids();
      }, { letter: /^[A-Z]/.test(working()) ? working()[0] : 'A', puzzle: !!truth }),
    );
    drawOutput();
    drawAids();
    // The reading is the message changing in place, so the original only shows
    // where the reading cannot (a half-filled alphabet) or once a lock is off.
    peelBox.hidden = !!truth && !state.peels.length && state.tool !== 'board' && state.tool !== 'bombe';
    keep.hidden = !(layered || state.peels.length || state.tool === 'pairs');
    // Where the work happens in the aids (the letter board, the bombe), they come first.
    root.classList.toggle('aids-first', ['board', 'bombe', 'rail', 'columnar'].includes(state.tool));
  }

  function drawPeels() {
    const text = working();
    peelBox.replaceChildren(
      h('h3', {}, state.peels.length ? 'Under the locks you removed' : 'The message as sent'),
      breaks && !state.peels.length ? h('p', { class: 'cipher sent' }, gapped(text)) : block(text, { class: 'sent' }),
      state.peels.length
        ? h('div', { class: 'row wrap' }, h('span', { class: 'muted' }, 'Removed:'), ...state.peels.map((p) => h('span', { class: 'tag' }, TOOLS[p.tool])), button('Put the last one back', () => {
          stopRuns();
          remember(true);
          const last = state.peels.pop();
          state.tool = last.tool;
          state.keys[last.tool] = last.key;
          draw();
        }))
        : h('div', { class: 'row' }, button('Copy', () => copy(text), { class: 'quiet' }), h('span', { class: 'muted' }, `${text.replace(/ /g, '').length} ${/\d/.test(text) ? 'digits' : 'letters'}`)),
    );
  }

  function drawAnalysis() {
    const text = working();
    const numbers = /\d/.test(text);
    const found = numbers ? [] : repeats(text).found.slice(0, 4);
    analysis.hidden = plain() && !counts;
    analysis.replaceChildren(
      h('summary', {}, 'Count the letters (clues)'),
      numbers ? h('p', { class: 'muted' }, `${new Set(text.match(/\d\d/g)).size} different numbers.`) : letterChart(text),
      icGauge(text),
      found.length ? h('p', { class: 'muted' }, `Repeats: ${found.map((r) => `${r.piece} ×${r.at.length}`).join(', ')}`) : '',
    );
  }
  analysis.addEventListener('toggle', () => (state.analysis = analysis.open));

  const toolRow = h('div', { class: 'tools', role: 'tablist', 'aria-label': 'Tools' });
  const toolHead = h('div', { class: 'toolhead' });
  function drawTools() {
    const shown = state.more || !offered.length ? all : [...new Set([...offered, state.tool])];
    const one = plain() && shown.length === 1;
    toolRow.hidden = one;
    toolHead.replaceChildren(...[
      one ? null : h('h3', {}, 'Tools'),
      layered ? h('p', { class: 'muted' }, 'There may be more than one lock. Take one off, keep it, work on what is left.') : null,
      plain() ? button('More tools', () => { state.more = true; drawAnalysis(); drawTools(); }, { class: 'quiet more-tools' }) : null,
    ].filter(Boolean));
    toolRow.replaceChildren(
      ...shown.map((t) => button(TOOLS[t], () => {
        if (t === state.tool) return;
        stopRuns();
        state.tool = t;
        drawTools();
        drawTool();
      }, { class: t === state.tool ? 'on' : '', role: 'tab', 'aria-selected': String(t === state.tool) })),
      !plain() && shown.length < all.length ? button('All tools', () => { state.more = true; drawTools(); }, { class: 'quiet' }) : '',
    );
  }

  const keep = button('Lock is off: keep it and go on', () => {
    stopRuns();
    remember(true);
    state.peels.push({ tool: state.tool, key: structuredClone(keyOf(state.tool)) });
    delete state.keys[state.tool];
    // After turning pairs or numbers into letters, the alphabet is next.
    state.tool = state.tool === 'pairs' ? 'board' : state.tool;
    draw();
    toast('Lock removed. Now work on what is left.');
  }, { class: 'keep' });

  function draw() {
    drawPeels();
    drawAnalysis();
    drawTools();
    drawTool();
  }

  // On a narrow screen the two sides dissolve into one column (see styles.css).
  root.append(
    peek,
    h('div', { class: 'side-read' }, peelBox, analysis, output, keep),
    h('div', { class: 'side-work' }, toolHead, toolRow, keyBox, aidBox),
  );
  draw();
  return h('div', { class: 'bench-wrap' }, root);
}
