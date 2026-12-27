// The library: draws the catalog the build made from apps.json.
import catalog from './catalog.js';
import { registerServiceWorker, watchInstallPrompt, isInstalled } from './pwa.js';

const $ = (id) => document.getElementById(id);
const { apps, sections } = catalog;
const byId = new Map(apps.map((app) => [app.id, app]));

// Notes shared with the apps (they sit on the same site). Nothing here is app data.
const read = (key) => { try { return localStorage.getItem(`appshelf:${key}`); } catch { return null; } };
const write = (key, value) => { try { localStorage.setItem(`appshelf:${key}`, value); } catch { /* private mode */ } };

const seen = new Set(JSON.parse(read('seen') ?? 'null') ?? apps.map((a) => a.id));
const remember = () => write('seen', JSON.stringify([...seen]));
remember();

const installed = (app) => read(`installed:${app.id}`) === '1';
const openedAt = (app) => Number(read(`opened:${app.id}`)) || 0;
const saved = new Set(); // apps whose offline copy is on this device

let filter = 'all';
let query = '';

function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children.filter((c) => c !== null && c !== false));
  return node;
}

function art(app) {
  const box = el('span', { className: app.cover ? 'art' : 'art plain' });
  box.style.setProperty('--c', app.color);
  box.append(el('img', { src: app.cover ?? app.icon, alt: '', loading: 'lazy', decoding: 'async' }));
  return box;
}

const badge = (app) => (!seen.has(app.id) ? el('span', { className: 'badge new' }, 'New')
  : installed(app) ? el('span', { className: 'badge' }, 'Installed') : null);

function tile(app) {
  const picture = art(app);
  const mark = badge(app);
  if (mark) picture.append(mark);
  const link = el('a', { href: `#app/${app.id}`, className: 'tile' }, picture,
    el('strong', {}, app.name), el('small', {}, app.hook));
  link.dataset.id = app.id;
  if (!navigator.onLine && !saved.has(app.id) && !catalog.preview) link.classList.add('away');
  return link;
}

const matches = (app) => {
  if (filter !== 'all' && app.section !== filter) return false;
  const words = `${app.name} ${app.hook} ${app.about} ${app.tags.join(' ')}`.toLowerCase();
  return query.split(/\s+/).every((w) => words.includes(w));
};

function draw() {
  const found = apps.filter(matches);
  const browsing = filter === 'all' && !query;

  const recent = browsing ? apps.filter(openedAt).sort((a, b) => openedAt(b) - openedAt(a)).slice(0, 4) : [];
  $('recent').hidden = !recent.length;
  $('recent-row').replaceChildren(...recent.map((app) => el('a', { href: `#app/${app.id}` },
    el('img', { src: app.icon, alt: '', width: 56, height: 56 }), el('span', {}, app.name))));

  // One big card: something not looked at yet, else the latest addition.
  const star = browsing ? apps.find((a) => !seen.has(a.id)) ?? [...apps].sort((a, b) => b.added.localeCompare(a.added))[0] : null;
  const feature = $('feature');
  feature.hidden = !star;
  if (star) {
    feature.href = `#app/${star.id}`;
    feature.dataset.id = star.id;
    feature.replaceChildren(art(star), el('span', { className: 'caption' },
      el('em', {}, seen.has(star.id) ? 'Latest addition' : 'New'), el('strong', {}, star.name), el('small', {}, star.hook)));
  }

  $('shelves').replaceChildren(...sections.map((section) => {
    const mine = found.filter((a) => a.section === section.id);
    if (!mine.length) return el('span');
    return el('section', { className: `shelf ${section.id}` },
      el('h2', {}, section.title, el('span', {}, String(mine.length))),
      el('p', {}, section.note),
      el('div', { className: 'grid' }, ...mine.map(tile)));
  }));
  $('none').hidden = found.length > 0;
  $('none').textContent = `Nothing here matches “${query}” yet.`;
}

function chips() {
  const all = [{ id: 'all', title: 'All' }, ...sections.filter((s) => apps.some((a) => a.section === s.id))];
  $('chips').replaceChildren(...all.map((s) => {
    const chip = el('button', { type: 'button' }, s.title);
    chip.setAttribute('aria-pressed', String(filter === s.id));
    chip.addEventListener('click', () => { filter = s.id; chips(); draw(); });
    return chip;
  }));
}

// The detail sheet follows the address (#app/<id>), so Back closes it.
let pushed = false;
const sheet = $('sheet');
const fromHash = () => byId.get(location.hash.replace(/^#app\//, ''));

function fill(app) {
  $('sheet-art').replaceChildren(...art(app).childNodes);
  $('sheet-art').className = app.cover ? 'sheet-art art' : 'sheet-art art plain';
  $('sheet-art').style.setProperty('--c', app.color);
  $('sheet-icon').src = app.icon;
  $('sheet-name').textContent = app.name;
  $('sheet-hook').textContent = app.hook;
  $('sheet-about').textContent = app.about;
  $('sheet-tags').replaceChildren(...app.tags.map((t) => el('li', {}, t)));
  const have = installed(app);
  $('sheet-state').textContent = catalog.preview ? 'Preview: this opens the copy that is online today.'
    : have ? 'On your home screen.'
      : saved.has(app.id) ? 'Saved on this device, so it opens with no signal.'
        : navigator.onLine ? 'Open it once and it works with no signal.' : 'Needs a connection the first time.';
  const open = $('sheet-open');
  open.href = app.url;
  open.textContent = app.section === 'games' ? 'Play' : 'Open';
  open.classList.toggle('primary', Boolean(have || catalog.preview));
  const get = $('sheet-install');
  get.hidden = Boolean(have || catalog.preview);
  get.href = `${app.url}?get=1`;
  for (const a of [open, get]) if (catalog.preview) a.target = '_blank';
}

function route() {
  const app = fromHash();
  if (app) {
    fill(app);
    if (!sheet.open) sheet.showModal();
    sheet.scrollTop = 0;
    if (!seen.has(app.id)) { seen.add(app.id); remember(); }
  } else if (sheet.open) {
    sheet.close();
  }
  draw();
}

function leave() {
  if (pushed) return history.back();
  history.replaceState(null, '', location.pathname + location.search);
  route();
}

addEventListener('hashchange', () => { pushed = Boolean(fromHash()); route(); });
$('close').addEventListener('click', leave);
sheet.addEventListener('cancel', (e) => { e.preventDefault(); leave(); });
sheet.addEventListener('click', (e) => e.target === sheet && leave());
$('search').addEventListener('input', (e) => { query = e.target.value.trim().toLowerCase(); draw(); });

// Which apps already have an offline copy here (they share this site's cache storage).
async function checkSaved() {
  if (!('caches' in window)) return;
  const names = await caches.keys();
  await Promise.all(apps.map(async (app) => {
    for (const name of names.filter((n) => n.startsWith(app.cachePrefix) && /^[0-9a-f]{12}$/.test(n.slice(app.cachePrefix.length)))) {
      const cache = await caches.open(name);
      if (await cache.match(new URL(`${app.url}index.html`, location.href), { ignoreSearch: true })) saved.add(app.id);
    }
  }));
}
const refreshState = () => checkSaved().catch(() => {}).then(() => { const app = fromHash(); if (app) fill(app); draw(); });
for (const event of ['online', 'offline', 'pageshow', 'focus']) addEventListener(event, refreshState);
addEventListener('storage', refreshState);

if (!catalog.preview) {
  registerServiceWorker((apply) => {
    $('toast').hidden = false;
    $('refresh').addEventListener('click', apply, { once: true });
  });
  if (!isInstalled()) {
    watchInstallPrompt((prompt) => {
      $('install').hidden = false;
      $('install').addEventListener('click', () => { prompt(); $('install').hidden = true; }, { once: true });
    });
  }
  addEventListener('appinstalled', () => { $('install').hidden = true; });
}

const games = apps.filter((a) => a.section === 'games').length;
$('count').textContent = `${apps.length} apps, ${games} of them for play`;
chips();
route();
refreshState();
