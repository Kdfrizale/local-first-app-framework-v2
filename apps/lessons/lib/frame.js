// Lessons run in a sandboxed frame with no access to the app, its storage or your
// token. This adds a small script to the page: it can show a single widget on its
// own, scroll to a part, keep in-page links inside the frame and report height.
// In the reader it also handles selecting and shows your marks.

import { readManifest, replaceManifest } from './lesson-format.js';
import { anchors } from './anchor.js';

// Selecting and marking, in the reader only. The page's own selection is off, so
// no system menu or lookup panel covers the words: hold a word (or drag with a
// mouse), then move either handle. Marks are painted with the CSS Custom
// Highlight API, which leaves the page's elements alone, so widgets never notice.
function marking(find) {
  const CONTROL = 'input,select,textarea,button,label,canvas,svg,video,audio,[contenteditable],[role=slider],[role=button]';
  const style = document.createElement('style');
  style.textContent = 'body{-webkit-user-select:none;user-select:none;-webkit-touch-callout:none}'
    + 'input,textarea,[contenteditable]{-webkit-user-select:text;user-select:text}'
    + '::highlight(lm-picking){background-color:rgba(60,120,255,.35)}'
    + 'lm-handle{position:absolute;z-index:2147483647;width:44px;height:44px;margin:0 0 0 -22px;padding:0;touch-action:none;cursor:grab}'
    + 'lm-handle[hidden]{display:none}'
    + 'lm-handle::after{content:"";position:absolute;left:12px;top:0;width:20px;height:20px;border-radius:50%;background:#2b6cf6}'
    + 'lm-handle[data-end=from]::after{border-top-right-radius:0;transform:translateX(-10px)}'
    + 'lm-handle[data-end=to]::after{border-top-left-radius:0;transform:translateX(10px)}';
  const painted = document.createElement('style');
  document.documentElement.append(style, painted);

  /** The page's words as one string, with where each text node begins. */
  const read = () => {
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const nodes = [];
    const starts = [];
    let text = '';
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (node.parentElement.closest('script,style,noscript,template')) continue;
      nodes.push(node);
      starts.push(text.length);
      text += node.nodeValue;
    }
    return { nodes, starts, text };
  };
  const rangeOf = (page, start, end) => {
    const range = document.createRange();
    for (let i = 0; i < page.nodes.length; i++) {
      const from = page.starts[i];
      const to = from + page.nodes[i].length;
      if (start >= from && start < to) range.setStart(page.nodes[i], start - from);
      if (end > from && end <= to) {
        range.setEnd(page.nodes[i], end - from);
        break;
      }
    }
    return range;
  };

  /** How far a point is from a box; a line away counts for far more than a word. */
  const away = (r, x, y) => Math.max(r.top - y, 0, y - r.bottom) * 1000 + Math.max(r.left - x, 0, x - r.right);
  const closest = (range, x, y) => Math.min(Infinity, ...[...range.getClientRects()].map((r) => away(r, x, y)));
  /** The word at or nearest a point: { start, end, away }, or null. */
  const wordAt = (page, x, y) => {
    let under = document.elementFromPoint?.(x, y);
    if (!under || under === document.documentElement || under.closest('lm-handle')) under = document.body;
    const range = document.createRange();
    let at = -1;
    let score = Infinity;
    for (const root of [under, document.body]) {
      for (let i = 0; i < page.nodes.length; i++) {
        if (!/\S/.test(page.nodes[i].nodeValue) || !root.contains(page.nodes[i])) continue;
        range.selectNodeContents(page.nodes[i]);
        const d = closest(range, x, y);
        if (d < score) [score, at] = [d, i];
      }
      if (at >= 0) break;
    }
    if (at < 0) return null;
    let best = null;
    for (const word of page.nodes[at].nodeValue.matchAll(/\S+/g)) {
      range.setStart(page.nodes[at], word.index);
      range.setEnd(page.nodes[at], word.index + word[0].length);
      const d = closest(range, x, y);
      if (!best || d < best.away) best = { start: page.starts[at] + word.index, end: page.starts[at] + word.index + word[0].length, away: d };
    }
    return best;
  };

  // ---- the selection ----
  let page = null;
  let sel = null; // { start, end } in page.text
  let ends = null; // the boxes of the first and last letter picked
  let handles = null;
  const box = ({ top, bottom, left, right }) => ({ top, bottom, left, right });
  const edge = (from) => rangeOf(page, from, from + 1).getClientRects()[0] ?? rangeOf(page, sel.start, sel.end).getBoundingClientRect();
  const draw = () => {
    ends = { first: box(edge(sel.start)), last: box(edge(sel.end - 1)) };
    if (window.Highlight && CSS.highlights) {
      const mine = new Highlight(rangeOf(page, sel.start, sel.end));
      mine.priority = 1;
      CSS.highlights.set('lm-picking', mine);
    }
    handles ??= ['from', 'to'].map(makeHandle);
    handles.forEach((handle, i) => {
      const at = i ? ends.last : ends.first;
      handle.hidden = false;
      handle.style.left = `${(i ? at.right : at.left) + scrollX}px`;
      handle.style.top = `${at.bottom + scrollY - 2}px`;
    });
  };
  const show = (a, b) => {
    sel = { start: Math.min(a.start, b.start), end: Math.max(a.end, b.end) };
    while (sel.start < sel.end - 1 && /\s/.test(page.text[sel.start])) sel.start++;
    draw();
  };
  const hideMenu = () => parent.postMessage({ picked: null }, '*');
  const clear = () => {
    if (!sel) return;
    sel = null;
    window.CSS?.highlights?.delete('lm-picking');
    handles?.forEach((handle) => { handle.hidden = true; });
    hideMenu();
  };
  /** The words as you would copy them. */
  const copied = () => page.text.slice(sel.start, sel.end).replace(/[ \t]*\n\s*/g, '\n').replace(/[ \t]+/g, ' ').trim().slice(0, 20000);
  const report = () => {
    const said = sel && find.describe(page.text, sel.start, sel.end);
    if (!said) return clear();
    const first = rangeOf(page, sel.start, sel.start + 1).startContainer;
    let heading = '';
    for (const h of document.querySelectorAll('h1,h2,h3,h4')) {
      if (!(h.compareDocumentPosition(first) & Node.DOCUMENT_POSITION_FOLLOWING)) break;
      heading = find.squash(h.textContent).text.trim();
    }
    parent.postMessage({
      picked: {
        ...said,
        heading,
        section: first.parentElement.closest('section[id],article[id],h1[id],h2[id],h3[id]')?.id ?? '',
        widget: first.parentElement.closest('[data-widget]')?.getAttribute('data-widget') ?? '',
        text: copied(),
        at: ends,
      },
    }, '*');
  };

  // ---- the finger or mouse ----
  let start = null; // where it went down
  let hold = null;
  let drag = null; // { anchor, lift, moved, x, y }
  let held = false; // the click that ends a hold or drag is not a tap
  let scrolling = 0;
  const cancelHold = () => {
    clearTimeout(hold);
    hold = null;
  };
  const begin = () => {
    cancelHold();
    const now = read();
    const word = wordAt(now, start.x, start.y);
    if (!word || word.away > 16) return;
    page = now;
    held = true;
    navigator.vibrate?.(15);
    drag = { anchor: word, lift: 0 };
    hideMenu();
    show(word, word);
  };
  const follow = () => {
    const word = wordAt(page, drag.x, drag.y - drag.lift);
    if (word) show(drag.anchor, word);
  };
  const autoScroll = () => {
    scrolling = 0;
    if (!drag?.moved) return;
    const speed = drag.y > innerHeight - 70 ? Math.min(18, (drag.y - innerHeight + 70) / 4) : drag.y < 60 ? -Math.min(18, (60 - drag.y) / 4) : 0;
    if (speed) {
      scrollBy(0, speed);
      follow();
    }
    scrolling = requestAnimationFrame(autoScroll);
  };
  const move = (x, y) => {
    if (hold && Math.hypot(x - start.x, y - start.y) > (start.mouse ? 4 : 10)) {
      // A mouse selects by dragging; a finger that moves this soon is scrolling.
      if (start.mouse) begin();
      else cancelHold();
    }
    if (!drag || (!drag.moved && Math.hypot(x - start.x, y - start.y) < 8)) return;
    if (!drag.moved) hideMenu();
    Object.assign(drag, { moved: true, x, y });
    follow();
    scrolling ||= requestAnimationFrame(autoScroll);
  };
  const release = () => {
    cancelHold();
    if (!drag) return;
    drag = null;
    cancelAnimationFrame(scrolling);
    scrolling = 0;
    report();
  };
  function makeHandle(end) {
    const handle = document.createElement('lm-handle');
    handle.dataset.end = end;
    handle.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      event.stopPropagation();
      const at = end === 'from' ? ends.first : ends.last;
      const fixed = end === 'from' ? sel.end : sel.start;
      start = { x: event.clientX, y: event.clientY };
      held = true;
      drag = { anchor: { start: fixed, end: fixed }, lift: event.clientY - (at.top + at.bottom) / 2 };
      try { handle.setPointerCapture(event.pointerId); } catch { /* the window still follows it */ }
    });
    document.documentElement.append(handle);
    return handle;
  }
  addEventListener('pointerdown', (event) => {
    held = false;
    if (event.button || event.target.closest?.(CONTROL)) return;
    start = { x: event.clientX, y: event.clientY, mouse: event.pointerType === 'mouse' };
    cancelHold();
    hold = setTimeout(begin, 420);
  });
  addEventListener('pointermove', (event) => move(event.clientX, event.clientY));
  // Once a hold has started, the finger selects instead of scrolling the page.
  document.addEventListener('touchmove', (event) => {
    if (!drag) return;
    event.preventDefault();
    move(event.touches[0].clientX, event.touches[0].clientY);
  }, { passive: false });
  for (const type of ['pointerup', 'pointercancel', 'touchend']) addEventListener(type, release);
  addEventListener('contextmenu', (event) => {
    if (!event.target.closest?.('input,textarea,[contenteditable]')) event.preventDefault();
  });
  document.addEventListener('copy', (event) => {
    if (!sel || !event.clipboardData) return;
    event.preventDefault();
    event.clipboardData.setData('text/plain', copied());
  });
  const moved = () => {
    if (!sel || drag) return;
    draw();
    parent.postMessage({ moved: ends }, '*');
  };
  addEventListener('scroll', moved, { passive: true });
  addEventListener('resize', moved);

  // ---- marks already made ----
  let list = [];
  let drawn = [];
  let used = [];
  const paint = () => {
    if (!window.Highlight || !CSS.highlights) return;
    const now = read();
    const sets = new Map();
    drawn = [];
    for (const mark of list) {
      const at = find.locate(now.text, mark);
      if (!at) continue;
      const range = rangeOf(now, at[0], at[1]);
      drawn.push({ id: mark.id, range });
      const color = /^#[0-9a-f]{6}$/i.test(mark.color) ? mark.color.slice(1) : '64748b';
      const key = `${color}-${mark.flag ? 'flag' : mark.note ? 'note' : 'plain'}`;
      sets.set(key, [...(sets.get(key) ?? []), range]);
    }
    used.forEach((name) => CSS.highlights.delete(name));
    let css = '';
    used = [...sets].map(([key, ranges]) => {
      const [color, kind] = key.split('-');
      CSS.highlights.set(`lm-${key}`, new Highlight(...ranges));
      const line = { flag: `;text-decoration:underline wavy #${color}`, note: ';text-decoration:underline dotted', plain: '' }[kind];
      css += `::highlight(lm-${key}){background-color:#${color}55${line}}`;
      return `lm-${key}`;
    });
    painted.textContent = css;
  };
  const reveal = (id) => {
    const found = drawn.find((x) => x.id === id);
    if (!found) return;
    const el = found.range.startContainer.parentElement;
    for (let fold = el.closest('details'); fold; fold = fold.parentElement.closest('details')) fold.open = true;
    el.scrollIntoView({ block: 'center' });
  };
  addEventListener('message', (event) => {
    if (event.source !== parent) return;
    if (Array.isArray(event.data?.marks)) {
      list = event.data.marks;
      paint();
      if (event.data.focus) reveal(event.data.focus);
    }
    if (event.data?.clearSelection) clear();
  });

  // A tap: stretches or drops the selection, or opens the mark under it. First in
  // line, so the tap that ends a hold never follows a link.
  addEventListener('click', (event) => {
    if (held) {
      held = false;
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    if (event.target.closest?.('lm-handle')) return;
    const control = event.target.closest?.(`${CONTROL},a[href],summary,[data-lesson]`);
    const { clientX: x, clientY: y } = event;
    if (sel) {
      const word = control ? null : wordAt(page, x, y);
      if (!word || word.away > 16) return clear();
      if (word.start < sel.start || word.end > sel.end) {
        show(sel, word);
        report();
      }
      return;
    }
    if (control) return;
    const hit = [...drawn].reverse().find(({ range }) => [...range.getClientRects()].some((r) => away(r, x, y) <= 2));
    if (hit) parent.postMessage({ openMark: hit.id }, '*');
  }, true);
  const ready = () => parent.postMessage({ marksReady: true }, '*');
  if (document.readyState === 'complete') ready();
  else addEventListener('load', ready);
}

function bridge({ widget, anchor, auto, y, at, track }) {
  const body = document.body;
  // A mention of another lesson is plain text in the file. Inside the app it
  // becomes a link; a shared widget file has no app to ask, so it stays text.
  const linked = () => {
    if (parent === window) return;
    for (const el of document.querySelectorAll('[data-lesson]')) {
      el.setAttribute('role', 'link');
      el.tabIndex = 0;
      el.style.cssText += ';text-decoration:underline;text-underline-offset:3px;cursor:pointer';
    }
  };
  const openLesson = (event) => {
    const el = event.target.closest?.('[data-lesson]');
    if (!el || parent === window) return false;
    event.preventDefault();
    parent.postMessage({ openLesson: el.getAttribute('data-lesson'), y: Math.round(scrollY) }, '*');
    return true;
  };
  document.addEventListener('keydown', (event) => { if (event.key === 'Enter') openLesson(event); });
  const isolate = () => {
    let node = document.querySelector(`[data-widget="${CSS.escape(widget)}"]`);
    if (!node) return;
    node.style.setProperty('margin', '0', 'important');
    while (node && node !== body) {
      const parent = node.parentElement;
      for (const other of parent.children) {
        if (other !== node && !['SCRIPT', 'STYLE'].includes(other.tagName) && !other.hasAttribute('data-from')) other.style.setProperty('display', 'none', 'important');
      }
      if (parent !== body) parent.style.cssText += ';display:block!important;margin:0!important;padding:0!important;max-width:none!important;min-height:0!important';
      node = parent;
    }
    body.style.cssText += ';margin:0!important;padding:12px!important;min-height:0!important';
    document.documentElement.style.minHeight = '0';
  };
  // Now, so the widget's script measures its real width; and again once the rest
  // of the page has been read.
  if (widget) {
    isolate();
    document.addEventListener('DOMContentLoaded', isolate);
  }
  const go = (id) => document.getElementById(id)?.scrollIntoView();
  const room = () => document.documentElement.scrollHeight - innerHeight;
  // In the reader: say how far down you are, and when you have reached the end.
  const watch = () => {
    let byHand = false; // only your own scrolling can finish a lesson, not a jump to a part
    for (const type of ['touchstart', 'wheel', 'keydown', 'pointerdown']) addEventListener(type, () => { byHand = true; }, { capture: true, passive: true });
    let waiting = 0;
    const tell = () => {
      waiting = 0;
      const most = room();
      if (most < 40) return; // nothing to scroll: Done is yours to tap
      parent.postMessage({ progress: { at: Math.min(1, Math.max(0, scrollY / most)), end: byHand && scrollY >= most - 200 } }, '*');
    };
    addEventListener('scroll', () => { waiting ||= setTimeout(tell, 250); }, { passive: true });
    addEventListener('message', (event) => { if (event.source === parent && event.data?.toTop) scrollTo(0, 0); });
  };
  document.addEventListener('click', (event) => {
    if (openLesson(event)) return;
    const link = event.target.closest?.('a[href]');
    if (!link) return;
    const href = link.getAttribute('href');
    if (href.startsWith('#')) {
      event.preventDefault();
      go(href.slice(1));
    } else {
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
    }
  });
  const ready = () => {
    linked();
    if (y) scrollTo(0, y);
    else if (anchor) {
      const el = document.querySelector(`[data-widget="${CSS.escape(anchor)}"]`) ?? document.getElementById(anchor);
      el?.scrollIntoView();
    } else if (at) scrollTo(0, at * room());
    if (track) watch();
    if (auto && window.ResizeObserver) {
      let last = 0;
      const tell = () => {
        const h = Math.ceil(body.getBoundingClientRect().height);
        if (Math.abs(h - last) > 1) parent.postMessage({ lessonHeight: (last = h) }, '*');
      };
      new ResizeObserver(tell).observe(body);
      tell();
    }
  };
  if (document.readyState === 'complete') ready();
  else addEventListener('load', ready);
}

const script = ({ marks, ...options }) =>
  `<script>(${bridge.toString()})(${JSON.stringify(options).replaceAll('<', '\\u003c')})</script>`
  + (marks ? `<script>if (parent !== window) (${marking.toString()})((${anchors.toString()})())</script>` : '');

/** The page to put in the frame. */
export function frameDoc(html, options = {}) {
  const tag = script(options);
  // Before the lesson's own first script, so a lone widget measures its real width.
  const first = html.search(/<script(?![^>]*application\/(ld\+)?json)[^>]*>/i);
  if (first >= 0) return html.slice(0, first) + tag + html.slice(first);
  const end = html.lastIndexOf('</body>');
  return end >= 0 ? html.slice(0, end) + tag + html.slice(end) : html + tag;
}

/**
 * One widget as a file you can send to someone. It keeps the lesson page inside it
 * (hidden) so the widget's code still works, but leaves out cards and questions.
 */
export function widgetFile(html, widgetId) {
  const manifest = readManifest(html);
  const widget = manifest.widgets.find((w) => w.id === widgetId);
  const slim = { ...manifest, cards: [], questions: [], drill: [], widgets: [widget] };
  const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
  const note = `<p data-from style="font:14px/1.5 system-ui,sans-serif;opacity:.75;margin:16px 4px 4px">${esc(widget.title)}. From the lesson “${esc(manifest.title)}” (${esc(manifest.course)}).</p>`;
  let page = frameDoc(replaceManifest(html, slim), { widget: widgetId });
  const end = page.lastIndexOf('</body>');
  page = end >= 0 ? page.slice(0, end) + note + page.slice(end) : page + note;
  return page;
}
