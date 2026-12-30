// Lessons run in a sandboxed frame with no access to the app, its storage or your
// token. This adds a small script to the page: it can show a single widget on its
// own, scroll to a part, keep in-page links inside the frame and report height.

import { readManifest, replaceManifest } from './lesson-format.js';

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

const script = (options) =>
  `<script>(${bridge.toString()})(${JSON.stringify(options).replaceAll('<', '\\u003c')})</script>`;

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
