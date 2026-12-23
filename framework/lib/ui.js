// UI helpers shared by the apps: element builder, toast, render batching, the
// live text box and the two-device conflict picker.

export function h(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else if (v !== false && v != null) node.setAttribute(k, v === true ? '' : v);
  }
  node.append(...children.filter((c) => c != null && c !== false));
  return node;
}

/** Call `render` once after a burst of store changes. */
export function onChange(store, render) {
  let queued = false;
  return store.subscribe((change) => {
    if (queued) return;
    queued = true;
    queueMicrotask(() => {
      queued = false;
      render(change);
    });
  });
}

let toastTimer;
export function toast(text, action, run, sticky = false) {
  let node = document.querySelector('.toast');
  if (!node) document.body.append((node = h('div', { class: 'toast', role: 'status' })));
  // A modal dialog sits above the page, so the toast has to live inside it.
  (document.querySelector('dialog[open]') ?? document.body).append(node);
  clearTimeout(toastTimer);
  node.replaceChildren(
    h('span', {}, text),
    action ? h('button', { type: 'button', onclick: () => { node.hidden = true; run(); } }, action) : '',
  );
  node.hidden = false;
  if (!sticky) toastTimer = setTimeout(() => (node.hidden = true), 6000);
}

/**
 * Bind a textarea to a 'text' field: saves as you type, and other devices'
 * typing appears around your caret. Returns { refresh, flush, close }.
 */
export function bindText(store, box, collection, id, field) {
  const session = store.openText(collection, id, field);
  const listen = new AbortController();
  const { signal } = listen;
  let composing = false;
  let timer;
  box.value = session.value;

  const flush = () => {
    clearTimeout(timer);
    session.save();
  };
  const typed = () => {
    session.edit(box.value, box.selectionStart);
    clearTimeout(timer);
    timer = setTimeout(flush, 300);
  };
  const refresh = () => {
    if (composing) return; // do not disturb a phone keyboard mid-word
    const next = session.pull(box.selectionStart, box.selectionEnd);
    if (!next) return;
    box.value = next.value;
    if (document.activeElement === box) box.setSelectionRange(next.start, next.end);
  };

  box.addEventListener('input', typed, { signal });
  box.addEventListener('compositionstart', () => (composing = true), { signal });
  box.addEventListener('compositionend', () => {
    composing = false;
    typed();
    refresh();
  }, { signal });
  document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && flush(), { signal });

  return {
    refresh,
    flush,
    close() {
      flush();
      listen.abort();
    },
  };
}

/** Show the choice when two devices set `field` without seeing each other. */
export function conflictPicker(store, box, collection, record, field, question, onPick) {
  const others = store.conflicts(collection, record.id)[field] ?? [];
  box.hidden = !others.length;
  if (!others.length) return box.replaceChildren();
  const keep = (value) => h('button', { type: 'button', onclick: () => {
    onPick?.(value);
    store.update(collection, record.id, { [field]: value });
  } }, String(value));
  box.replaceChildren(h('p', {}, question), keep(record[field]), ...others.map(keep));
}

/**
 * Keep a long list quick. Only the first `page` items are in the page, and more
 * are added as the end scrolls near. `render(item)` must return the same node for
 * an unchanged item. Returns show(items, view): a new `view` (another search or
 * filter) starts again from the top.
 */
export function pagedList(list, render, { page = 60 } = {}) {
  let items = [];
  let limit = page;
  let shownView;
  const end = h('div', { 'aria-hidden': 'true' });
  end.style.height = '1px';
  list.after(end);

  const draw = () => {
    const count = Math.min(limit, items.length);
    for (let i = 0; i < count; i++) {
      const node = render(items[i]);
      if (list.children[i] !== node) list.insertBefore(node, list.children[i] ?? null);
    }
    while (list.children.length > count) list.lastElementChild.remove();
  };
  // Observing again makes it report once more if the end is still in sight.
  const watch = () => {
    near.unobserve(end);
    near.observe(end);
  };
  const near = new IntersectionObserver((entries) => {
    if (!entries.at(-1).isIntersecting || limit >= items.length) return;
    limit += page;
    draw();
    watch();
  }, { rootMargin: '1200px' });

  return (next, view = '') => {
    if (view !== shownView) {
      shownView = view;
      limit = page;
      list.replaceChildren();
    }
    items = next;
    draw();
    watch();
  };
}
