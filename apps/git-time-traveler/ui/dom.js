// Small element builders. No HTML strings, so nothing typed can become markup.
export function h(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else if (v !== false && v != null) node.setAttribute(k, v === true ? '' : v);
  }
  node.append(...children.flat(Infinity).filter((c) => c != null && c !== false));
  return node;
}

export function svg(tag, attrs = {}, ...children) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) if (v !== false && v != null) node.setAttribute(k, v);
  node.append(...children.flat(Infinity).filter(Boolean));
  return node;
}

export const button = (label, onclick, attrs = {}) => h('button', { type: 'button', onclick, ...attrs }, label);

/** A sheet that slides up, built on <dialog>. Returns {node, close}. */
export function sheet(title, body, { onClose } = {}) {
  const node = h('dialog', { class: 'sheet', 'aria-label': title });
  const close = () => {
    if (!node.isConnected) return;
    if (node.open) node.close?.();
    node.remove();
    onClose?.();
  };
  node.append(h('header', {}, h('h2', {}, title), button('✕', close, { class: 'icon', 'aria-label': 'Close' })), h('div', { class: 'sheet-body' }, body));
  node.addEventListener('cancel', (e) => { e.preventDefault(); close(); });
  node.addEventListener('click', (e) => { if (e.target === node) close(); });
  document.body.append(node);
  if (node.showModal) node.showModal(); else node.setAttribute('open', '');
  return { node, close };
}

export async function copy(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
