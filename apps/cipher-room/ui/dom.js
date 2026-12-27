// Small shared pieces: SVG, charts, cipher text blocks and the runner that lets
// a codebreaker work without freezing the screen.
import { h, toast } from '../lib/ui.js';
import { ALPHA, ENGLISH, counts, coincidence, groups } from '../core/letters.js';

export { h, toast };

export function s(tag, attrs = {}, ...children) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else if (v !== false && v != null) node.setAttribute(k, v);
  }
  node.append(...children.filter((c) => c != null && c !== false));
  return node;
}

export const button = (label, onclick, attrs = {}) => h('button', { type: 'button', ...attrs, onclick }, label);

export const section = (title, ...children) => h('section', { class: 'panel' }, title ? h('h2', {}, title) : null, ...children);

export function field(label, control) {
  if (!control.hasAttribute('aria-label')) control.setAttribute('aria-label', label);
  return h('label', { class: 'field' }, h('span', {}, label), control);
}

/** A select; `onpick` gets the chosen value. */
export function choose(options, value, onpick, attrs = {}) {
  const node = h('select', { ...attrs, onchange: () => onpick(node.value) }, ...options.map((o) => {
    const [v, label] = Array.isArray(o) ? o : [o, o];
    return h('option', { value: v, selected: String(v) === String(value) }, String(label));
  }));
  return node;
}

export const textBox = (value, oninput, attrs = {}) => {
  const node = h('input', { type: 'text', autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', ...attrs, oninput: () => oninput(node.value) });
  node.value = value;
  return node;
};

/** Cipher text in fives, the way operators sent it. Long ones scroll. */
export function block(text, attrs = {}) {
  const shown = /^\d\d( \d\d)*$/.test(text) ? text : groups(text);
  return h('p', { ...attrs, class: `cipher ${attrs.class ?? ''}` }, shown || '·····');
}

/** Letter counts, with a dot marking where ordinary English would be. */
export function letterChart(text, { caption = 'Letter counts. Dots show ordinary English.' } = {}) {
  const seen = counts(text);
  const total = seen.reduce((a, b) => a + b, 0) || 1;
  const top = Math.max(0.13, ...seen.map((n) => n / total));
  const bars = seen.map((n, i) => {
    const x = i * 13;
    const height = (n / total / top) * 70;
    return s('g', {},
      s('rect', { class: 'bar', x: x + 2, y: 72 - height, width: 9, height, rx: 2 }, s('title', {}, `${ALPHA[i]}: ${n}`)),
      s('circle', { class: 'mark', cx: x + 6.5, cy: 72 - (ENGLISH[i] / top) * 70, r: 2.2 }),
      s('text', { class: 'tick', x: x + 6.5, y: 86, 'text-anchor': 'middle' }, ALPHA[i]));
  });
  return h('figure', { class: 'chart' }, s('svg', { viewBox: '0 0 338 90', role: 'img', 'aria-label': caption }, ...bars), h('figcaption', {}, caption));
}

/** Where the text's "unevenness" sits between random letters and English. */
export function icGauge(text) {
  const symbols = /^[\d ]+$/.test(text) ? (text.match(/\d\d/g) ?? []) : [...text];
  const ic = coincidence(symbols);
  const at = (v) => Math.max(0, Math.min(1, (v - 0.03) / 0.05)) * 300 + 10;
  return h('figure', { class: 'chart' },
    s('svg', { viewBox: '0 0 320 46', role: 'img', 'aria-label': `Index of coincidence ${ic.toFixed(3)}` },
      s('line', { class: 'rail', x1: 10, x2: 310, y1: 24, y2: 24 }),
      ...[[0.0385, 'random'], [0.0667, 'English']].flatMap(([v, label]) => [
        s('line', { class: 'notch', x1: at(v), x2: at(v), y1: 17, y2: 31 }),
        s('text', { class: 'tick', x: at(v), y: 43, 'text-anchor': 'middle' }, label),
      ]),
      s('circle', { class: 'dotmark', cx: at(ic), cy: 24, r: 7 }),
      s('text', { class: 'tick strong', x: at(ic), y: 11, 'text-anchor': 'middle' }, ic.toFixed(3))),
    h('figcaption', {}, 'Index of coincidence: the chance that two letters picked from the text match.'));
}

/** 0 to 100: how much a text reads like English to the four-letter statistics. */
export const englishness = (scorer, text) => (text.length > 3 && /^[A-Z]+$/.test(text) ? Math.round(Math.max(0, Math.min(1, (scorer.mean(text) + 6.6) / 2.4)) * 100) : 0);

export function meter(percent, label) {
  const fill = h('i');
  fill.style.setProperty('width', `${percent}%`);
  return h('div', { class: 'meter', role: 'img', 'aria-label': `${label} ${percent} out of 100` }, h('span', {}, label), h('b', {}, fill), h('em', {}, String(percent)));
}

export async function copy(text, done = 'Copied') {
  try {
    await navigator.clipboard.writeText(text);
    toast(done);
  } catch {
    toast('Copying is blocked here. Press and hold the text instead.');
  }
}

const nextTask = () => new Promise((resolve) => {
  const channel = new MessageChannel();
  channel.port1.onmessage = () => {
    channel.port1.close();
    resolve();
  };
  channel.port2.postMessage(0);
});

/**
 * Run a codebreaker in slices. `onStep` sees its latest state a few times a
 * second. Resolves with its answer, or with the last state if stopped.
 */
export async function drive(gen, { onStep, signal, seconds = 45 }) {
  const started = performance.now();
  let last = null;
  let shown = 0;
  for (;;) {
    const slice = performance.now() + 30;
    do {
      const { value, done } = gen.next();
      if (done) return { ...value, finished: true, seconds: (performance.now() - started) / 1000 };
      last = value;
    } while (performance.now() < slice);
    const now = performance.now();
    if (now - shown > 180) {
      shown = now;
      onStep?.(last, (now - started) / 1000);
    }
    if (signal?.aborted || (now - started) / 1000 > seconds) return { ...last, finished: false, seconds: (now - started) / 1000 };
    await nextTask();
  }
}

export const count = (n) => Math.round(n).toLocaleString('en-US');
