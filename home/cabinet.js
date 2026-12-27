// Added to every app by the build. It notes that the app was opened or installed
// (for the library), and, when you arrive from the library's Install button,
// shows how to install this one app. It never touches the app's own data.
(() => {
  const { app, name } = document.currentScript.dataset;
  const key = (what) => `appshelf:${what}:${app}`;
  const note = (what, value) => {
    try { value === null ? localStorage.removeItem(key(what)) : localStorage.setItem(key(what), value); } catch { /* private mode */ }
  };
  const asked = new URLSearchParams(location.search).has('get');
  const own = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

  note('opened', String(Date.now()));
  // Started from its own home screen icon.
  if (own && !asked && !document.referrer) note('installed', '1');

  let prompt = null;
  let draw = () => {};
  // The browser only offers this when the app is not installed.
  addEventListener('beforeinstallprompt', (event) => {
    note('installed', null);
    if (!asked) return;
    event.preventDefault();
    prompt = event;
    draw();
  });
  addEventListener('appinstalled', () => { note('installed', '1'); prompt = null; draw(true); });
  if (!asked) return;

  addEventListener('DOMContentLoaded', () => {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(`
      #cabinet-bar { position: fixed; z-index: 2147483000; left: 10px; right: 10px; bottom: calc(10px + env(safe-area-inset-bottom));
        max-width: 28rem; margin: auto; display: grid; gap: 10px; padding: 14px; border-radius: 18px;
        background: #15161c; color: #f4f2ec; box-shadow: 0 10px 40px rgba(0,0,0,.45); font: 15px/1.4 system-ui, sans-serif; text-align: left; }
      #cabinet-bar p { margin: 0; color: inherit; }
      #cabinet-bar .row { display: flex; gap: 10px; align-items: center; }
      #cabinet-bar img { width: 40px; height: 40px; border-radius: 10px; }
      #cabinet-bar strong { flex: 1; }
      #cabinet-bar button, #cabinet-bar a { font: inherit; border: 0; border-radius: 12px; padding: 9px 14px; margin: 0; width: auto; min-height: 0;
        background: #2a2d35; color: #f4f2ec; text-decoration: none; text-align: center; box-shadow: none; }
      #cabinet-bar button.go { background: #ffd25e; color: #1b1400; font-weight: 700; }
      #cabinet-bar small { color: #b8bbc4; font-size: 13px; }`);
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];

    const bar = document.createElement('div');
    bar.id = 'cabinet-bar';
    bar.setAttribute('role', 'region');
    bar.setAttribute('aria-label', `Install ${name}`);
    const make = (tag, props, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
    let waited = false;

    draw = (done) => {
      const help = done ? `${name} is on your home screen.`
        : prompt ? 'It gets its own icon and works with no signal.'
          : !waited ? 'Getting it ready…'
            : 'Tap your browser’s ⋮ menu, then “Install app” or “Add to Home screen”. If you only see “Open in Chrome”, tap that first. On iPhone: Share, then Add to Home Screen.';
      const close = make('button', { type: 'button' }, done ? 'Done' : 'Not now');
      close.addEventListener('click', () => bar.remove());
      const actions = make('div', { className: 'row' }, make('a', { href: '../home/' }, 'Cabinet'), close);
      if (prompt && !done) {
        const go = make('button', { type: 'button', className: 'go' }, 'Install');
        go.addEventListener('click', () => { const p = prompt; prompt = null; p.prompt(); draw(); });
        actions.append(go);
      }
      bar.replaceChildren(
        make('div', { className: 'row' }, make('img', { src: './icons/icon-192.png', alt: '' }), make('strong', {}, `Install ${name}`)),
        make('p', {}, make('small', {}, help)),
        actions,
      );
    };
    draw();
    document.body.append(bar);
    setTimeout(() => { waited = true; if (bar.isConnected) draw(); }, 3000);
  });
})();
