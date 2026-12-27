// A bottom sheet that removes itself when closed.
import { h } from '../lib/ui.js';

export function sheet(label, ...content) {
  const d = h('dialog', { class: 'sheet', 'aria-label': label }, ...content);
  d.addEventListener('close', () => d.remove());
  document.body.append(d);
  d.showModal();
  d.querySelector('h2')?.focus();
  return d;
}

export async function share(text, toast) {
  if (navigator.share) {
    try {
      return await navigator.share({ text });
    } catch (error) {
      if (error?.name === 'AbortError') return; // they closed the share list
    } // some pages may not share: copy instead
  }
  try {
    await navigator.clipboard.writeText(text);
    toast('Copied');
  } catch {
    toast('Could not copy. Press and hold the code to select it.');
  }
}
