// Free play: stack any locks on a message, look at what it gives away, then
// send the codebreakers in and see whether your design holds.
import { h, button, section, field, block, letterChart, icGauge, choose, drive, copy, count } from './dom.js';
import { clean, recovered } from '../core/letters.js';
import { CIPHERS, encryptLayers, decryptLayers } from '../core/ciphers.js';
import { plan, keyBits } from '../core/codebreakers.js';
import { costs, GOAL, better } from '../core/measures.js';
import { keyEditor } from './keys.js';
import { makeCode } from './share.js';
import { PRACTICE } from './rooms.js';

const layer = (type, key) => ({ type, key: key ?? CIPHERS[type].fresh() });

const PRESETS = [
  ['Field cipher, 1918', () => [layer('polybius', { key: 'PAINVIN' }), layer('columnar', { word: 'CARGO' })]],
  ['Two repeating keys', () => [layer('vigenere', { key: 'TIDE' }), layer('vigenere', { key: 'BELLS' })]],
  ['Swap it twice', () => [layer('substitution'), layer('caesar', { shift: 9 })]],
  ['Enigma', () => [layer('enigma')]],
  ['Unbreakable', () => [layer('otp', { pad: 'WMCEQZKRTYPLAHXNDVOJFBGSIUQPWMZNXBCVLKAJHSGDFYTRQOPEIWUEMZNXGHTR' })]],
];

/** "3 minutes", "4 billion years": how long trying every key would take. */
export function forever(bits) {
  const seconds = 2 ** Math.min(bits, 1000) / 1e9;
  const units = [[31557600e9, 'billion years'], [31557600e6, 'million years'], [31557600, 'years'], [86400, 'days'], [3600, 'hours'], [60, 'minutes'], [1, 'seconds']];
  for (const [size, name] of units) {
    if (seconds >= size) {
      const n = seconds / size;
      return n > 1e6 ? `about 10^${Math.round(Math.log10(n))} ${name}` : `${count(n)} ${name}`;
    }
  }
  return 'less than a second';
}

/** The goal drawn above the workshop, with what you have managed so far. */
export function workshop(ctx) {
  const state = ctx.remember('workshop', () => ({ message: PRACTICE.toLowerCase(), layers: [layer('vigenere', { key: 'HARBOUR' })], crib: false }));
  const stack = h('ol', { class: 'layers' });
  let go = null;
  let drawGo = null;
  const result = h('div');
  const verdict = h('div', { role: 'status' });
  let controller = null;

  const sent = () => (state.layers.length ? encryptLayers(state.message, state.layers) : clean(state.message));

  function drawResult() {
    const text = sent();
    const numbers = /\d/.test(text);
    const bits = keyBits(state.layers, clean(state.message).length);
    result.replaceChildren(
      h('h3', {}, 'What goes out'),
      block(text, { class: 'sent' }),
      h('div', { class: 'row wrap' },
        button('Copy it', () => copy(text)),
        button('Copy as a challenge for someone', () => copy(makeCode(state.layers, text), 'Code copied. They paste it on their Challenges tab.'), { disabled: !state.layers.length || !text })),
      h('details', { class: 'analysis' }, h('summary', {}, 'What it gives away'),
        numbers ? h('p', { class: 'muted' }, `${new Set(text.match(/\d\d/g)).size} different numbers.`) : letterChart(text),
        icGauge(text)),
      h('p', {}, h('b', {}, `${Math.round(bits)} bits of key. `), `Trying every key at a billion a second: ${forever(bits)}.`),
      costBox(),
    );
    verdict.replaceChildren();
    controller?.abort();
    controller = null;
    drawGo?.(false);
  }

  function costBox() {
    const length = clean(state.message).length;
    const c = costs(state.layers, length);
    const item = (value, label) => h('div', {}, h('b', {}, String(value)), h('span', {}, label));
    return h('div', { class: 'costs', role: 'group', 'aria-label': 'What this design costs to use' },
      item(c.secret, 'letters of secret to share'),
      item(c.machine ? 'machine' : c.work, c.machine ? 'needed to work it' : 'hand steps a letter, roughly'),
      item(`×${c.growth}`, 'longer to send'));
  }

  function drawStack() {
    let text = clean(state.message);
    stack.replaceChildren(...state.layers.map((l, i) => {
      text = CIPHERS[l.type].encrypt(text, l.key);
      const after = h('p', { class: 'cipher small' }, text.slice(0, 70) + (text.length > 70 ? '…' : ''));
      const summary = h('summary', {}, CIPHERS[l.type].describe(l.key));
      const details = h('details', {}, summary, keyEditor(l.type, l.key, (key) => {
        l.key = key;
        summary.textContent = CIPHERS[l.type].describe(key);
        // Refresh the text under every lock without closing this one.
        let t = clean(state.message);
        [...stack.children].forEach((node, j) => {
          t = CIPHERS[state.layers[j].type].encrypt(t, state.layers[j].key);
          node.querySelector(':scope > p.cipher').textContent = t.slice(0, 70) + (t.length > 70 ? '…' : '');
        });
        drawResult();
      }));
      details.open = l === state.open;
      details.addEventListener('toggle', () => details.open && (state.open = l));
      const move = (d) => {
        const to = i + d;
        const next = [...state.layers];
        [next[i], next[to]] = [next[to], next[i]];
        if (next.slice(0, -1).some((x) => CIPHERS[x.type].numbers)) return ctx.toast('Homophones turns letters into numbers, so it has to be last');
        state.layers = next;
        draw();
      };
      return h('li', {},
        h('div', { class: 'row' }, h('b', {}, `${i + 1}. ${CIPHERS[l.type].name}`), h('span', { class: 'grow' }),
          button('↑', () => move(-1), { disabled: i === 0, 'aria-label': 'Move up' }),
          button('↓', () => move(1), { disabled: i === state.layers.length - 1, 'aria-label': 'Move down' }),
          button('✕', () => { state.layers.splice(i, 1); draw(); }, { 'aria-label': 'Remove' })),
        details, after);
    }));
  }

  const add = () => choose([['', '+ Add a lock'], ...Object.entries(CIPHERS).map(([type, c]) => [type, c.name])], '', (type) => {
    if (!type) return;
    if (state.layers.some((l) => CIPHERS[l.type].numbers)) {
      ctx.toast('Nothing can follow Homophones: it makes numbers');
    } else if (state.layers.length >= 4) {
      ctx.toast('Four locks is the limit');
    } else {
      const next = layer(type, type === 'otp' ? { pad: 'QJXKVBWNDMHRPLTGSFYCOAEIUQJZKXWVBY' } : undefined);
      state.layers.push(next);
      state.open = next;
    }
    draw();
  }, { 'aria-label': 'Add a lock' });
  const addBox = h('div');

  function draw() {
    drawStack();
    addBox.replaceChildren(add());
    drawResult();
  }

  async function attackNow(bet) {
    if (controller) return controller.abort();
    const text = sent();
    const plain = clean(state.message);
    if (!state.layers.length) return ctx.toast('Add a lock first');
    if (plain.length < 20) return ctx.toast('Write a longer message first');
    const truth = decryptLayers(text, state.layers);
    const crib = state.crib ? truth.slice(0, 20) : '';
    const chosen = plan(state.layers, text, ctx.scorer, { crib });
    const head = [h('h3', {}, chosen.how), h('p', {}, chosen.why), chosen.note ? h('p', { class: 'muted' }, chosen.note) : ''];
    if (!chosen.run) {
      verdict.replaceChildren(h('div', { class: 'verdict held' }, h('b', {}, 'They cannot start'), ...head));
      // Enigma with no phrase to work from has not really been tested, so it does not count.
      if (!state.layers.some((l) => l.type === 'enigma')) settle(bet, true, plain.length, verdict.firstChild);
      else verdict.firstChild.append(h('p', { class: 'muted' }, 'Not counted: tick the box below to test it properly.'));
      return;
    }
    controller = new AbortController();
    const mine = controller;
    ctx.signal.addEventListener('abort', () => mine.abort());
    drawGo(true);
    const bar = h('progress', { max: 1, value: 0 });
    const tries = h('p', { class: 'muted' });
    const guess = h('div');
    verdict.replaceChildren(h('div', { class: 'verdict' }, ...head, bar, tries, guess));
    const paint = (v) => {
      if (!v) return;
      bar.value = v.progress ?? 0;
      tries.textContent = `${count(v.tried ?? 0)} keys tried${v.stops != null ? `, ${v.stops} stops` : ''}`;
      if (v.text) guess.replaceChildren(h('p', { class: 'muted' }, 'Their best guess so far:'), block(v.text.slice(0, 140), { class: 'small' }));
    };
    const found = await drive(chosen.run, { signal: mine.signal, seconds: 40, onStep: paint });
    if (controller !== mine && controller !== null) return; // a newer attack has taken over
    controller = null;
    drawGo(false);
    if (ctx.signal.aborted) return;
    if (mine.signal.aborted && sent() !== text) return void verdict.replaceChildren();
    const share = recovered(found.text ?? '', truth);
    if (mine.signal.aborted && share <= 0.6) {
      verdict.replaceChildren(h('div', { class: 'verdict' }, h('b', {}, 'Called off'), h('p', {}, `They had tried ${count(found.tried ?? 0)} keys.`), ...head));
      return;
    }
    const [label, cls] = share > 0.95 ? ['Broken', 'broken'] : share > 0.6 ? ['Mostly read', 'partly'] : ['Held out', 'held'];
    const whole = Math.round(found.seconds);
    const time = found.seconds < 1 ? 'in under a second' : `in ${whole} second${whole === 1 ? '' : 's'}`;
    const summary = share > 0.6
      ? `${Math.round(share * 100)}% of your message, ${time}, after ${count(found.tried)} keys.`
      : `${count(found.tried)} keys ${time} and no luck. That is not proof it is safe: a longer message, a known phrase or a better idea might do it.`;
    verdict.replaceChildren(h('div', { class: `verdict ${cls}` },
      h('b', {}, label), h('p', {}, summary), ...head,
      found.text ? block(found.text.slice(0, 200), { class: 'small' }) : ''));
    state.last = { label, share: Math.round(share * 100) };
    settle(bet, share <= 0.6, plain.length, verdict.firstChild);
    drawSaved();
  }

  const goBox = h('div', { class: 'bets' });
  drawGo = (running) => goBox.replaceChildren(...(running
    ? [button('Call them off', () => controller?.abort(), { class: 'wide' })]
    : [h('p', { class: 'bet-ask' }, 'Place your bet:'),
      button('It will hold', () => attackNow('held'), { class: 'primary' }),
      button('They will read it', () => attackNow('read'), { class: 'primary' })]));
  drawGo(false);

  // The goal, your calls and your bests, kept with your stars.
  const goal = h('div', { class: 'start goal', role: 'status' });
  const best = () => ctx.store.get('record', 'best') ?? {};
  function drawGoal() {
    const r = best();
    goal.replaceChildren(
      h('p', {}, h('b', {}, r.length ? `✓ Goal met. ` : 'Goal: '), r.length ? 'Now do it with a smaller secret or less work.' : `get a message of ${GOAL} letters or more past the codebreakers.`),
      r.length ? h('p', { class: 'muted' }, `Your bests: secret ${r.secret} letters · work ${r.work} · longest kept ${r.length}`) : '',
      r.calls ? h('p', { class: 'muted' }, `You have called ${r.right ?? 0} of ${r.calls} bets right.`) : '',
    );
  }
  function settle(bet, held, length, box) {
    const record = best();
    const right = (bet === 'held') === held;
    const c = costs(state.layers, length);
    const outcome = held && !c.machine ? better(record, { length, secret: c.secret, work: c.work }) : { record, news: [] };
    ctx.save('record', 'best', { ...outcome.record, calls: (record.calls ?? 0) + 1, right: (record.right ?? 0) + (right ? 1 : 0) }).then(drawGoal);
    const lines = [right ? 'You called it.' : 'Your bet lost this time.', ...outcome.news.map((n) => `New best: ${n}.`)];
    if (held && length < GOAL) lines.push(`It held, but the goal needs ${GOAL} letters. Short messages give little away.`);
    if (!held) lines.push('Change one lock or add one, and bet again.');
    box.append(h('p', { class: right ? 'call right' : 'call' }, lines.join(' ')));
  }
  drawGoal();
  const cribBox = h('input', { type: 'checkbox', class: 'check', onchange: (e) => (state.crib = e.target.checked) });
  cribBox.checked = state.crib;

  const saved = h('div');
  const name = h('input', { type: 'text', 'aria-label': 'Name for this design', placeholder: 'name this design', maxlength: 40, autocapitalize: 'sentences' });
  function drawSaved() {
    const rows = ctx.store.all('designs').sort((a, b) => (b.saved ?? 0) - (a.saved ?? 0));
    saved.replaceChildren(rows.length ? h('ul', { class: 'list' }, ...rows.map((d) => h('li', {},
      h('button', { type: 'button', class: 'body', onclick: () => {
        state.layers = structuredClone(d.layers).filter((l) => CIPHERS[l.type]);
        draw();
        ctx.toast(`Loaded ${d.name}`);
      } }, h('span', { class: 'title' }, d.name), h('span', { class: 'note' }, `${d.layers.map((l) => CIPHERS[l.type]?.name).join(' + ')}${d.verdict ? ` · ${d.verdict}` : ''}`)),
      button('✕', async () => {
        await ctx.store.remove('designs', d.id);
        drawSaved();
        ctx.toast('Removed', 'Undo', async () => { await ctx.store.restore('designs', d.id); drawSaved(); });
      }, { class: 'quiet', 'aria-label': `Remove ${d.name}` })))) : h('p', { class: 'muted' }, 'Nothing saved yet.'));
  }

  const message = h('textarea', { rows: 4, 'aria-label': 'Your message' });
  message.value = state.message;
  message.addEventListener('input', () => {
    state.message = message.value;
    let t = clean(state.message);
    [...stack.children].forEach((node, j) => {
      t = CIPHERS[state.layers[j].type].encrypt(t, state.layers[j].key);
      node.querySelector(':scope > p.cipher').textContent = t.slice(0, 70) + (t.length > 70 ? '…' : '');
    });
    drawResult();
  });

  draw();
  drawSaved();
  return [
    goal,
    h('div', { class: 'split' }, h('div', { class: 'column' },
    section('1. Your message', message),
    section('2. Locks, applied top to bottom', h('p', { class: 'muted' }, 'Start from a ready-made design, or add your own locks.'), h('div', { class: 'chips' }, ...PRESETS.map(([label, make]) => button(label, () => { state.layers = make(); draw(); }))), stack, addBox),
    ), h('div', { class: 'column' },
    section(null, result),
    section('3. Attack it',
      h('p', { class: 'muted' }, 'The codebreakers know which locks you used, never the keys. Real ciphers have to survive that.'),
      h('label', { class: 'tick-row' }, cribBox, h('span', {}, 'They also know how the message starts (the matrix and Enigma attacks use this)')),
      goBox, verdict,
      h('details', {}, h('summary', {}, 'What these codebreakers are, and are not'),
        h('p', { class: 'muted' }, 'A few classic computer methods, each stopped after 40 seconds, so a slow phone tries fewer keys. They work from one message. The bombe assumes ring settings 01 01 01 and is told which three wheels were used. Real codebreakers had many messages, captured equipment and other people’s mistakes, so holding out here is not proof of safety.'))),
    section('Saved designs', h('form', { class: 'inline', onsubmit: async (e) => {
      e.preventDefault();
      if (!state.layers.length) return ctx.toast('Add a lock first');
      await ctx.save('designs', undefined, { name: name.value.trim() || state.layers.map((l) => CIPHERS[l.type].name).join(' + '), layers: state.layers, verdict: state.last ? `${state.last.label.toLowerCase()} (${state.last.share}%)` : '', saved: Date.now() });
      name.value = '';
      drawSaved();
    } }, name, h('button', { type: 'submit' }, 'Save')), saved),
    )),
  ];
}
