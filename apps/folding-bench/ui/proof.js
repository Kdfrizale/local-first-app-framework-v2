// The "Is it accurate?" page: runs every check on this device and shows how each
// pattern did.

import { h } from '../lib/ui.js';
import { PROOFS, prove } from '../engine/proofs.js';
import { normalize, outlineOf } from '../engine/pattern.js';
import { icon, thumbnail } from './icons.js';

/** Results last as long as the page does; they are worked out again, never stored. */
const results = new Map();

/** Runs one check, off the main thread where the browser allows it. */
function runner(signal) {
  let worker = null;
  let broken = typeof Worker === 'undefined';
  signal.addEventListener('abort', () => worker?.terminate());
  const here = (id) => new Promise((done) => setTimeout(() => {
    try {
      done(prove(id));
    } catch (error) {
      done({ id, error: String(error?.message ?? error) });
    }
  }, 30));
  return (id) => {
    if (!broken && !worker) {
      try {
        worker = new Worker(new URL('../engine/prove.worker.js', import.meta.url), { type: 'module' });
      } catch {
        broken = true;
      }
    }
    if (broken) return here(id);
    return new Promise((done) => {
      worker.onmessage = ({ data }) => done(data);
      worker.onerror = () => {
        // Could not start a worker after all: do the work on the page.
        broken = true;
        worker.terminate();
        worker = null;
        here(id).then(done);
      };
      worker.postMessage({ id });
    });
  };
}

const passed = (r) => r && !r.error && r.checks.every((c) => c.ok);

export function proofPage({ dialog, watch, signal }) {
  const run = runner(signal);
  let running = null; // the id being checked
  let queue = [];
  let limitsOpen = false;

  async function work() {
    if (running) return;
    while (queue.length && !signal.aborted) {
      running = queue.shift();
      paint();
      results.set(running, await run(running));
      running = null;
      paint();
    }
  }

  function add(ids) {
    for (const id of ids) {
      if (id !== running && !queue.includes(id)) queue.push(id);
      results.delete(id);
    }
    paint();
    work();
  }

  function summary() {
    const core = PROOFS.filter((p) => !p.limit);
    const done = PROOFS.filter((p) => results.has(p.id)).length;
    if (running) return `Checking… ${done} of ${PROOFS.length} done`;
    if (done < PROOFS.length) return done ? `${done} of ${PROOFS.length} checked` : 'Nothing checked yet on this device';
    const good = core.filter((p) => passed(results.get(p.id))).length;
    const limits = PROOFS.filter((p) => p.limit && !passed(results.get(p.id))).length;
    return `${good} of ${core.length} pass every check${limits ? `, and the ${limits === 1 ? 'one known limit still fails' : 'known limits still fail'}` : ''}`;
  }

  /** Each pattern's picture, drawn once. */
  const made = new Map();
  function picture(p) {
    if (!p.make) return null;
    if (!made.has(p.id)) made.set(p.id, normalize(p.make(), outlineOf('square')));
    return thumbnail(made.get(p.id), outlineOf('square'));
  }

  function entry(p) {
    const r = results.get(p.id);
    const state = p.id === running ? '…' : !r ? (queue.includes(p.id) ? '·' : '') : passed(r) ? '✓' : '✗';
    return h('li', { class: `proof ${r ? (passed(r) ? 'good' : 'bad') : ''}`, 'data-proof': p.id },
      picture(p),
      h('div', { class: 'what' },
        h('b', {}, p.name, p.limit ? h('em', {}, ' known limit') : ''),
        h('small', {}, p.expect),
        r && h('ul', { class: 'checks' }, ...(r.error ? [h('li', { class: 'no' }, h('span', {}, `Could not run: ${r.error}`))] : r.checks.map((c) => h('li', { class: c.ok ? 'yes' : 'no' },
          h('span', {}, c.label, h('small', {}, c.detail)))))),
        h('div', { class: 'row' },
          h('button', { type: 'button', class: 'chip', 'data-check': p.id, onclick: () => add([p.id]) }, r ? 'Check again' : 'Check'),
          p.make && h('button', { type: 'button', class: 'chip', 'data-watch': p.id, onclick: () => { dialog.close(); watch(p); } }, 'Watch it fold'))),
      h('span', { class: passed(r) ? 'tick done state' : 'tick state' }, state));
  }

  function paint() {
    if (!dialog.open || signal.aborted) return;
    const top = dialog.scrollTop;
    const meter = h('div', { class: 'meter', 'aria-hidden': 'true' }, h('i', {}));
    meter.style?.setProperty('--p', `${(PROOFS.filter((p) => results.has(p.id)).length / PROOFS.length) * 100}%`);
    dialog.replaceChildren(
      h('header', {}, h('h2', {}, 'Is it accurate?'), h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Close', onclick: () => dialog.close() }, icon('close'))),
      h('p', {}, 'Known patterns are folded now, on this device, and judged by maths the simulator knows nothing about.'),
      h('button', { type: 'button', class: 'primary', id: 'run-all', onclick: () => add(PROOFS.map((p) => p.id)) }, running ? 'Start again' : 'Run all checks'),
      meter,
      h('p', { class: 'muted', id: 'proof-summary', role: 'status' }, summary()),
      h('ul', { class: 'proofs' }, ...PROOFS.map(entry)),
      h('details', {},
        h('summary', {}, 'What is checked, and what is not'),
        h('p', { class: 'muted' }, 'Checked: the flat-folding theorems, the exact shape found by reflecting the paper over each crease, published formulas for how folds move, and a separate test for paper passing through paper.'),
        h('ul', { class: 'limits' }, ...[
          'It shows these patterns fold correctly, not every pattern you could draw. For yours, nothing can cross, and you are told when creases cannot reach their angle.',
          'Some real models need hands to open a layer and close it again, like the crane’s petal folds. The bench has no hands.',
          'Paper is a little stiffer than a hinge and has grain, memory and friction. None of that is modelled, and nothing here was measured against real paper.',
          'Folds stop about 4° short of dead flat. Lengths are judged on the computer’s triangles, so bends finer than a triangle are smoothed.',
        ].map((t) => h('li', {}, t)))));
    if (limitsOpen) dialog.querySelector('details')?.setAttribute('open', '');
    dialog.querySelector('details')?.addEventListener('toggle', (e) => { limitsOpen = e.target.open; });
    dialog.scrollTop = top;
  }

  return {
    show() {
      dialog.showModal();
      paint();
    },
  };
}
