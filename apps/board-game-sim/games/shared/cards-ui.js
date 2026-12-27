// Cards, bars and the card chooser, used by every card game's screen.
import { h } from '../../lib/ui.js';
import { RANKS, SUITS, card, rankOf, suitOf } from '../cribbage/cards.js';

export const pct = (v, d = 1) => (v > 0 && v < 0.0005 && d === 1 ? '<0.1%' : v < 1 && v > 0.9995 && d === 1 ? '>99.9%' : `${(v * 100).toFixed(d)}%`);
export const num = (v, d = 1) => (Math.abs(v) < 0.05 && d === 1 ? '0.0' : v.toFixed(d)).replace('-', '−');
export const signed = (v, d = 1) => `${v > 0 ? '+' : ''}${num(v, d)}`;
export const many = (n) => n.toLocaleString();
export const byRank = (a, b) => rankOf(a) - rankOf(b) || suitOf(a) - suitOf(b);

export function chip(c, { small = false } = {}) {
  const red = suitOf(c) === 1 || suitOf(c) === 2;
  return h('span', { class: `card${red ? ' red' : ''}${small ? ' small' : ''}`, 'data-card': c },
    h('b', {}, RANKS[rankOf(c)]), h('i', {}, SUITS[suitOf(c)]));
}
export const chips = (cards, opts) => h('span', { class: 'cards' }, ...[...cards].sort(byRank).map((c) => chip(c, opts)));

/** A bar `share` of the way across (0..1). Sizes are set from code, as the page's security rules require. */
export function bar(className, share, left = 0) {
  const node = h('span', { class: className });
  node.style.width = `${Math.max(0, Math.min(1, share)) * 100}%`;
  node.style.left = `${left * 100}%`;
  return node;
}

/** Upright columns with a label under each: [{ label, value, text, tone }] */
export function columns(items, { max, label }) {
  const top = max ?? Math.max(1e-9, ...items.map((i) => i.value));
  return h('div', { class: 'columns', role: 'img', 'aria-label': `${label}: ${items.map((i) => `${i.label} ${i.text}`).join(', ')}` },
    ...items.map((i) => {
      const fill = h('span', { class: `fill ${i.tone ?? ''}` });
      fill.style.height = `${Math.max(0, i.value / top) * 100}%`;
      return h('div', { class: 'column', title: `${i.label}: ${i.text}` },
        h('small', {}, i.show === false ? '' : i.short ?? i.text), h('span', { class: 'track' }, fill), h('b', {}, i.label));
    }));
}

export function pickCards({ title, max, min = max, picked = [], blocked = [], onDone }) {
  const chosen = new Set(picked);
  const note = h('p', { class: 'muted', role: 'status' });
  const done = h('button', { type: 'button', class: 'primary', onclick: () => finish() }, 'Done');
  const buttons = new Map();
  const paint = () => {
    note.textContent = min === max ? `${chosen.size} of ${max} chosen` : `${chosen.size} chosen, ${min} to ${max}`;
    done.disabled = chosen.size < min || chosen.size > max;
    for (const [c, b] of buttons) b.setAttribute('aria-pressed', String(chosen.has(c)));
  };
  const grid = h('div', { class: 'deck' });
  for (let r = 0; r < 13; r++) {
    for (let s = 0; s < 4; s++) {
      const c = card(r, s);
      const b = h('button', {
        type: 'button', 'data-pick': c, disabled: blocked.includes(c), 'aria-label': `${RANKS[r]}${SUITS[s]}`,
        class: s === 1 || s === 2 ? 'red' : false,
        onclick: () => {
          if (!chosen.delete(c)) {
            if (max === 1) chosen.clear();
            if (chosen.size >= max) return;
            chosen.add(c);
          }
          paint();
          if (chosen.size === max) finish();
        },
      }, `${RANKS[r]}${SUITS[s]}`);
      buttons.set(c, b);
      grid.append(b);
    }
  }
  const sheet = h('dialog', { class: 'sheet picker', 'aria-label': title },
    h('header', {}, h('div', {}, h('h2', {}, title), note),
      h('div', {},
        h('button', { type: 'button', class: 'quiet', onclick: () => { chosen.clear(); paint(); } }, 'Clear'),
        h('button', { type: 'button', class: 'quiet', onclick: () => sheet.close() }, 'Cancel'),
        done)),
    grid);
  function finish() {
    sheet.close();
    onDone([...chosen]);
  }
  sheet.addEventListener('close', () => sheet.remove());
  document.body.append(sheet);
  paint();
  sheet.showModal();
}
