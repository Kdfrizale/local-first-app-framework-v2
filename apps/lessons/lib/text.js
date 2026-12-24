// The words on a lesson page, for search. Parsing runs no scripts.

export function pageText(html) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  doc.querySelectorAll('script,style,svg,nav,button,input,select,textarea,label,[hidden]').forEach((n) => n.remove());
  const out = [];
  doc.body.querySelectorAll('h1,h2,h3,h4,p,li,pre,td,th').forEach((n) => {
    if (n.tagName === 'P' && n.closest('li,td')) return;
    const text = n.textContent.replace(/\s+/g, ' ').trim();
    if (text) out.push(text);
  });
  return out.join(' ');
}
