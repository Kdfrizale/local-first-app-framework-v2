// Lessons run in a sandboxed frame with no access to the app, its storage or your
// token. This adds a small script to the page: it can show a single widget on its
// own, scroll to a part, keep in-page links inside the frame and report height.
// In the reader it also tells the app what is selected and shows your marks.

import { readManifest, replaceManifest } from './lesson-format.js';
import { anchors } from './anchor.js';

// Highlights are painted with the CSS Custom Highlight API, which leaves the
// page's elements alone, so widgets never notice.
function marking(find) {
  const COLOURS = { highlight: '255,196,0', wrong: '232,64,64', confusing: '240,130,10', deeper: '60,120,255' };
  const style = document.createElement('style');
  style.textContent = Object.entries(COLOURS)
    .map(([kind, rgb]) => `::highlight(lm-${kind}){background-color:rgba(${rgb},.34)${kind === 'highlight' ? '' : `;text-decoration:underline wavy rgb(${rgb})`}}`)
    .join('') + '::highlight(lm-note){text-decoration:underline dotted}';
  document.documentElement.append(style);
  let list = [];
  let drawn = [];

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

  const selection = () => {
    const chosen = getSelection();
    if (!chosen || chosen.isCollapsed || !chosen.rangeCount) return null;
    const range = chosen.getRangeAt(0);
    const page = read();
    const hit = page.nodes.map((node, i) => i).filter((i) => range.intersectsNode(page.nodes[i]));
    if (!hit.length) return null;
    const a = hit[0];
    const b = hit[hit.length - 1];
    const start = page.starts[a] + (page.nodes[a] === range.startContainer ? range.startOffset : 0);
    const end = page.starts[b] + (page.nodes[b] === range.endContainer ? range.endOffset : page.nodes[b].length);
    const said = find.describe(page.text, start, end);
    if (!said) return null;
    const first = page.nodes[a];
    let heading = '';
    for (const h of document.querySelectorAll('h1,h2,h3,h4')) {
      if (!(h.compareDocumentPosition(first) & Node.DOCUMENT_POSITION_FOLLOWING)) break;
      heading = find.squash(h.textContent).text.trim();
    }
    return {
      ...said,
      heading,
      section: first.parentElement.closest('section[id],article[id],h1[id],h2[id],h3[id]')?.id ?? '',
      widget: first.parentElement.closest('[data-widget]')?.getAttribute('data-widget') ?? '',
    };
  };
  let timer;
  let told = false;
  document.addEventListener('selectionchange', () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      const picked = selection();
      if (picked || told) parent.postMessage({ picked }, '*');
      told = !!picked;
    }, 200);
  });

  const paint = () => {
    if (!window.Highlight || !CSS.highlights) return;
    const page = read();
    const sets = {};
    drawn = [];
    for (const mark of list) {
      const at = find.locate(page.text, mark);
      if (!at) continue;
      const range = rangeOf(page, at[0], at[1]);
      drawn.push({ id: mark.id, range });
      (sets[mark.kind] ??= []).push(range);
      if (mark.note && mark.kind === 'highlight') (sets.note ??= []).push(range);
    }
    for (const name of [...Object.keys(COLOURS), 'note']) {
      if (sets[name]) CSS.highlights.set(`lm-${name}`, new Highlight(...sets[name]));
      else CSS.highlights.delete(`lm-${name}`);
    }
  };
  const show = (id) => {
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
      if (event.data.focus) show(event.data.focus);
    }
    if (event.data?.clearSelection) getSelection().removeAllRanges();
  });
  // A tap on marked words opens the mark.
  document.addEventListener('click', (event) => {
    if (event.target.closest?.('a[href],button,input,select,textarea,label,summary,[data-lesson]') || !getSelection().isCollapsed) return;
    const { clientX: x, clientY: y } = event;
    const hit = [...drawn].reverse().find(({ range }) => [...range.getClientRects()].some((r) => x >= r.left - 2 && x <= r.right + 2 && y >= r.top - 2 && y <= r.bottom + 2));
    if (hit) parent.postMessage({ openMark: hit.id }, '*');
  });
  const ready = () => parent.postMessage({ marksReady: true }, '*');
  if (document.readyState === 'complete') ready();
  else addEventListener('load', ready);
}

function bridge({ widget, anchor, auto, y }) {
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
    }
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
