// The first thing you see: a sealed message and the wheel that opens it.
import { h, button, block, englishness, meter } from './dom.js';
import { decryptLayers, encryptLayers, CIPHERS } from '../core/ciphers.js';
import { recovered } from '../core/letters.js';
import { wheel } from './wheel.js';
import { reading } from './bench.js';

export function opener(ctx, challenge) {
  const sent = encryptLayers(challenge.plain, challenge.layers);
  const truth = decryptLayers(sent, challenge.layers);
  const out = h('div', { class: 'output', role: 'status' });
  const after = h('div', { class: 'row wrap' });
  let done = false;

  function show(shift) {
    const text = CIPHERS.caesar.decrypt(sent, { shift });
    const read = reading(text, ctx.space);
    const solved = recovered(text, truth) >= 0.97;
    const bar = meter(englishness(ctx.scorer, text), 'Reads like English');
    bar.classList.add('has-goal');
    out.classList.toggle('solved', solved);
    out.replaceChildren(h('h3', {}, solved ? '✓ You read it' : 'Goal: make it read'), read.node, bar);
    if (solved && !done) {
      done = true;
      ctx.save('solved', challenge.id, { stars: 3 });
      after.replaceChildren(
        h('p', {}, h('b', {}, '★★★ '), 'That is how Julius Caesar hid his messages.'),
        button('Next locked message', () => ctx.go(`intercept/${ctx.intercepts[1].id}`), { class: 'primary' }),
        button('See how it works', () => ctx.go('room/caesar')),
      );
    }
  }
  const dial = wheel(0, show, { letter: sent[0] });
  show(0);
  return h('section', { class: 'panel opener' },
    h('h2', {}, 'A sealed message'),
    block(sent, { class: 'small' }),
    h('div', { class: 'opener-play' }, dial, h('div', { class: 'opener-read' }, out, after)));
}
