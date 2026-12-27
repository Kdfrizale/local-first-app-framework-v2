// The Proof screen: runs the checks here and now.
import { CHECKS, runCheck } from '../core/proofs.js';
import { h } from './parts.js';

export function mountProof(root) {
  const list = h('ul', { class: 'proofs' });
  const summary = h('p', { class: 'brief', role: 'status' }, 'Checking on this device…');
  root.replaceChildren(h('div', { class: 'proof' }, summary,
    h('p', { class: 'muted' }, 'Each check compares the yard with an answer worked out another way. They also run in the code’s own tests.'), list,
    h('h2', {}, 'What the yard leaves out'),
    h('ul', { class: 'facts' },
      h('li', {}, 'Cost here is weighings, moves and label reads. Real speed also depends on a computer’s memory caches, so two methods with similar counts can differ a lot.'),
      h('li', {}, 'Timsort is without its “galloping” shortcut, and library sorts have more tuning than these.'),
      h('li', {}, '“A million containers” is an estimate stretched from smaller measured runs.'),
      h('li', {}, 'Nobody has yet tested that playing this teaches sorting.'))));
  let k = 0;
  let passed = 0;
  const step = () => {
    if (!list.isConnected) return;
    const r = runCheck(CHECKS[k]);
    if (r.ok) passed++;
    list.append(h('li', { class: r.ok ? 'good' : 'bad' }, h('b', {}, `${r.ok ? '✓' : '✗'} ${r.name}`), h('span', {}, r.detail), h('p', { class: 'muted small' }, r.how)));
    if (++k < CHECKS.length) setTimeout(step, 30);
    else summary.textContent = `${passed} of ${CHECKS.length} checks passed.`;
  };
  setTimeout(step, 60);
}
