// The challenges: captured messages to open with whatever tools you like.
import { h, button, section, copy, block, letterChart, icGauge } from './dom.js';
import { against, LOCK_NAMES } from '../core/measures.js';
import { clean, groups } from '../core/letters.js';
import { decryptLayers, encryptLayers } from '../core/ciphers.js';
import { bench } from './bench.js';
import { twoTimeBench } from './twotime.js';
import { openCode, makeCode } from './share.js';

const stars = (n) => '★'.repeat(n) + '☆'.repeat(3 - n);

export const solvedMap = (ctx) => new Map(ctx.store.all('solved').map((r) => [r.id, r]));
export const nextUnsolved = (ctx, after = -1) => {
  const solved = solvedMap(ctx);
  const list = ctx.intercepts;
  return [...list.slice(after + 1), ...list.slice(0, after + 1)].find((c) => !solved.has(c.id));
};

export function interceptList(ctx) {
  const solved = solvedMap(ctx);
  const done = ctx.intercepts.filter((c) => solved.has(c.id)).length;
  const total = ctx.intercepts.reduce((n, c) => n + (solved.get(c.id)?.stars ?? 0), 0);
  const next = nextUnsolved(ctx);
  const spotted = ctx.intercepts.filter((c) => solved.get(c.id)?.spotted).length;
  const code = h('input', { type: 'text', 'aria-label': 'A challenge code from someone', placeholder: 'paste a challenge code', autocapitalize: 'off', spellcheck: 'false' });
  const study = h('textarea', { rows: 3, 'aria-label': 'Any cipher text', placeholder: 'paste any cipher text', spellcheck: 'false' });
  return [
    h('p', { class: 'intro' }, 'Each one is a locked message. Open it until you can read it.'),
    h('div', { class: 'progress-line' }, h('progress', { max: ctx.intercepts.length, value: done, 'aria-label': 'Challenges solved' }), h('p', { class: 'muted' }, `${done} of ${ctx.intercepts.length} solved, ${total} of ${ctx.intercepts.length * 3} stars, ${spotted} weakness${spotted === 1 ? '' : 'es'} spotted first time. A hint or a list of tries costs a star; letting the codebreaker run leaves one.`)),
    h('ol', { class: 'cards' }, ...ctx.intercepts.map((c) => h('li', {}, h('button', { type: 'button', class: `card ${solved.has(c.id) ? 'done' : ''} ${c === next ? 'next' : ''}`, onclick: () => ctx.go(`intercept/${c.id}`) },
      h('span', { class: 'when' }, `${c === next ? 'Next up · ' : ''}Level ${c.level}${c.real ? ' · from history' : ''}`),
      h('b', {}, c.title),
      h('span', { class: 'stars', 'aria-label': solved.has(c.id) ? `${solved.get(c.id).stars} of 3 stars` : 'not solved yet' }, solved.has(c.id) ? stars(solved.get(c.id).stars) : 'not solved yet'))))),
    h('div', { class: 'split' },
      section('From a friend', h('p', { class: 'muted' }, 'Someone sent you a code made in their Workshop?'), code, button('Open it', () => {
        try {
          ctx.remember('friend', () => ({})).challenge = openCode(code.value);
          ctx.memory.delete('intercept:friend');
          ctx.go('intercept/friend');
        } catch {
          ctx.toast('That is not a whole challenge code');
        }
      })),
      section('Crack any text', h('p', { class: 'muted' }, 'A puzzle from a book or a game? Put it on the bench.'), study, button('Put it on the bench', () => {
        const text = /\d\d/.test(study.value) ? (study.value.match(/\d\d/g) ?? []).join(' ') : clean(study.value);
        if (text.length < 4) return ctx.toast('Paste a longer message first');
        ctx.memory.set('study', { text });
        ctx.go('study');
      }))),
    h('p', { class: 'muted' }, 'Letter statistics are from the wordfreq project (CC BY-SA 4.0).'),
  ];
}

export function studyPage(ctx) {
  const state = ctx.memory.get('study');
  if (!state) return interceptList(ctx);
  state.bench ??= { more: true };
  return [bench({ cipher: state.text, state: state.bench, tools: [], layered: true, signal: ctx.signal, scorer: ctx.scorer, space: ctx.space })];
}

/** One tap to hand the same puzzle to someone else. */
const dare = (challenge, cipher, earned) => button('Dare someone to open it', () => copy(
  `I opened "${challenge.title}" in Cipher Room (${stars(earned)}). Your turn: paste this under Challenges, "From a friend".\n${makeCode(challenge.layers, cipher)}`,
  'Copied. Send it to someone.'));

/** One question once it is open: what was the hole you got in through? */
function quiz(why, state, onSpotted) {
  if (!why) return null;
  const root = h('section', { class: 'panel quiz' });
  const draw = () => {
    const tried = state.quiz ?? [];
    const found = tried.includes(why.right);
    root.replaceChildren(
      h('h3', {}, why.ask),
      h('div', { class: 'options' }, ...why.options.map((text, i) => button(text, () => {
        state.quiz = [...tried, i];
        if (i === why.right && !tried.length) onSpotted?.();
        draw();
      }, { class: tried.includes(i) ? (i === why.right ? 'right' : 'wrong') : '', disabled: found || tried.includes(i) }))),
      h('p', { role: 'status' }, found ? `${tried.length === 1 ? 'Spotted. ' : ''}${why.because}` : tried.length ? why.not?.[tried.at(-1)] ?? 'Not that one.' : ''),
    );
  };
  draw();
  return root;
}

/** For an unmarked message: say what was done to it before any tool appears. */
function diagnose(challenge, cipher, state, onRight) {
  const said = h('p', { class: 'against', role: 'status' });
  return h('section', { class: 'panel quiz diagnose' },
    block(cipher, { class: 'small' }),
    letterChart(cipher),
    icGauge(cipher),
    h('h3', {}, 'Call the lock: what was done to it? A wrong call costs a star.'),
    h('div', { class: 'options' }, ...LOCK_NAMES.map(([id, name]) => button(name, (e) => {
      if (id === challenge.diagnose) return onRight();
      state.miscalled = true;
      e.currentTarget.classList.add('wrong');
      e.currentTarget.disabled = true;
      said.textContent = against(id, challenge.diagnose, cipher);
      e.currentTarget.after(said); // right under the call it answers
    }))));
}

/** The moment it opens: a card over the page, so nothing jumps under your finger. */
function celebrate(ctx, { earned, spaced, after, next, share, ask, last }) {
  const sheet = h('dialog', { class: 'sheet solved-sheet', 'aria-label': 'Solved' });
  const close = () => sheet.close();
  sheet.append(...[
    h('header', {}, h('h2', {}, 'Opened!'), button('Close', close, { class: 'quiet' })),
    h('p', { class: 'stars big', 'aria-label': `${earned} of 3 stars` }, stars(earned)),
    h('p', { class: 'plaintext' }, spaced),
    after ? h('p', {}, after) : null,
    last ? h('p', { class: 'lesson' }, 'That was the last and hardest lock. You broke it the way Bletchley Park did: a guessed phrase and a machine.') : null,
    ask?.(),
    share?.(),
    next ? button(`Next: ${next.title}`, () => { close(); ctx.go(`intercept/${next.id}`); }, { class: 'primary wide' }) : button('All challenges', () => { close(); ctx.go('intercepts'); }, { class: 'primary wide' }),
  ].filter(Boolean));
  sheet.addEventListener('close', () => sheet.remove());
  const signal = ctx.signal;
  // A short pause, so you see the words appear first.
  const timer = setTimeout(() => {
    document.body.append(sheet);
    sheet.showModal();
  }, 500);
  signal.addEventListener('abort', () => {
    clearTimeout(timer);
    sheet.remove();
  });
}

export function interceptPage(ctx, id) {
  const challenge = id === 'friend' ? ctx.memory.get('friend')?.challenge : ctx.intercepts.find((c) => c.id === id);
  if (!challenge) return interceptList(ctx);
  const state = ctx.remember(`intercept:${id}`, () => ({ hints: 0 }));
  const win = h('section', { class: 'panel win', hidden: true });
  const record = () => ctx.store.get('solved', id);
  let shownOnce = state.opened;

  const solved = () => {
    const earned = state.auto || state.told ? 1 : state.hints || state.peeked || state.miscalled ? 2 : 3;
    const best = Math.max(earned, record()?.stars ?? 0);
    const keep = () => (id === 'friend' ? null : ctx.save('solved', id, { stars: best, spotted: !!(state.spotted || record()?.spotted) }));
    keep();
    const ask = challenge.why ? () => quiz(challenge.why, state, () => { state.spotted = true; keep(); }) : null;
    const index = ctx.intercepts.findIndex((c) => c.id === id);
    // The last level ends the run; it does not send you back to an early one.
    const last = index === ctx.intercepts.length - 1;
    const next = index >= 0 && !last ? nextUnsolved(ctx, index) : null;
    const read = challenge.plain ?? (challenge.layers ? decryptLayers(challenge.cipher, challenge.layers) : '');
    const spaced = (challenge.plain ?? (challenge.german ? groups(read, 5) : ctx.space(read))).toLowerCase();
    const following = next && next.id !== id ? next : null;
    const share = challenge.layers ? () => dare(challenge, challenge.cipher ?? encryptLayers(challenge.plain, challenge.layers), earned) : null;
    win.replaceChildren(...[
      h('h2', {}, 'Solved'),
      h('p', { class: 'stars big', 'aria-label': `${earned} of 3 stars` }, stars(earned)),
      h('p', { class: 'plaintext' }, spaced),
      challenge.after ? h('p', {}, challenge.after) : null,
      // The card over the page asks first; this copy is for coming back.
      shownOnce ? ask?.() : null,
      share?.(),
      following ? button(`Next: ${following.title}`, () => ctx.go(`intercept/${following.id}`), { class: 'primary' }) : null,
    ].filter(Boolean));
    win.hidden = false;
    // Coming back to a page already solved should not open the card again.
    if (!shownOnce) celebrate(ctx, { earned, spaced, after: challenge.after, next: following, share, ask, last });
    shownOnce = state.opened = true;
  };

  const hints = h('div', { class: 'hints' });
  const drawHints = () => {
    const left = (challenge.hints?.length ?? 0) - state.hints;
    hints.replaceChildren(
      ...(challenge.hints ?? []).slice(0, state.hints).map((text, i) => h('p', { class: 'hint' }, h('b', {}, `Hint ${i + 1}. `), text)),
      left ? button(state.hints ? `Another hint (${left} left)` : state.stuck ? 'Want a nudge? Show a hint (costs a star)' : 'Stuck? Show a hint (costs a star)', () => { state.hints++; drawHints(); }, { class: state.stuck && !state.hints ? 'hint-button nudge' : 'quiet hint-button' }) : '',
      // After the last hint, and only on asking, the key itself.
      !left && challenge.answer ? (state.told ? h('p', { class: 'hint' }, h('b', {}, 'The key. '), challenge.answer) : button('Show me the key (leaves one star)', () => { state.told = true; drawHints(); }, { class: 'quiet hint-button' })) : '',
    );
  };
  drawHints();

  let table;
  const gate = challenge.diagnose && !state.diagnosed && !record();
  if (gate) {
    table = diagnose(challenge, encryptLayers(challenge.plain, challenge.layers), state, () => {
      state.diagnosed = true;
      ctx.render();
    });
  } else if (challenge.kind === 'twotime') {
    table = twoTimeBench({ challenge, state, scorer: ctx.scorer, onSolved: solved });
  } else {
    const cipher = challenge.cipher ?? encryptLayers(challenge.plain, challenge.layers);
    // Where a clerk left the spaces in, the letter board shows the word breaks.
    let at = 0;
    const breaks = challenge.gaps ? new Set(challenge.plain.split(' ').map((word) => (at += clean(word).length) - 1)) : undefined;
    table = bench({
      breaks, plain: challenge.plain, stars: true, counts: challenge.counts,
      cipher, truth: decryptLayers(cipher, challenge.layers), tools: challenge.tools, crib: challenge.crib, enough: challenge.enough,
      layered: challenge.layers.length > 1, simple: challenge.level === 1, state,
      // Many tries that got nowhere: make the hint easy to see.
      onStuck: () => {
        state.stuck = true;
        drawHints();
        ctx.toast('A hint is waiting at the top if you want one');
      },
      signal: ctx.signal, scorer: ctx.scorer, space: challenge.german ? null : ctx.space, onSolved: solved,
    });
  }

  return [
    h('p', { class: 'when' }, `Level ${challenge.level ?? '?'}${challenge.real ? ' · from history' : ''}${record() ? ` · your best ${stars(record().stars)}` : ''}`),
    h('p', { class: 'story' }, challenge.story),
    challenge.sheet ? h('div', { class: 'sheetkey' }, h('b', {}, 'Captured key sheet'), h('ul', {}, ...challenge.sheet.map((line) => h('li', {}, line)))) : '',
    hints,
    challenge.diagnose && state.diagnosed ? h('p', { class: 'call right' }, `Right call: ${LOCK_NAMES.find(([k]) => k === challenge.diagnose)[1].toLowerCase()}. Now open it.`) : '',
    win,
    table,
    h('div', { class: 'row wrap' }, button('Start this one again', () => { ctx.memory.delete(`intercept:${id}`); ctx.render(); }, { class: 'quiet' }), id === 'friend' ? button('Copy the message', () => copy(challenge.cipher), { class: 'quiet' }) : ''),
  ];
}
