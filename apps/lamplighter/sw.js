// The template's offline shell, plus partial responses for the narration.
// Offline app shell. scripts/build.mjs fills in the three values below.
const APP = '__APP__';
const BUILD = '__BUILD__';
const FILES = __FILES__;

// Every project site on <you>.github.io shares one cache storage, so only ever
// touch caches carrying this app's own prefix.
const PREFIX = `lf-${APP}-`;
const CACHE = PREFIX + BUILD;

self.addEventListener('install', (event) => {
  event.waitUntil(
    // The ?v= makes sure neither the browser nor the Pages CDN hands us a mix of versions.
    caches.open(CACHE).then((cache) => cache.addAll(FILES.map((f) => new Request(`${f}?v=${BUILD}`, { cache: 'reload' })))),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      // Old builds of this app only. The exact shape matters: the app "book" must
      // not mistake the cache of an app called "book-club" for its own.
      const oldBuild = name.startsWith(PREFIX) && /^[0-9a-f]{12}$/.test(name.slice(PREFIX.length));
      if (oldBuild && name !== CACHE) await caches.delete(name);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => event.data === 'activate' && self.skipWaiting());

// Safari asks for sound a slice at a time, and will not play the narration if handed the whole file.
async function part(response, range) {
  const data = await response.arrayBuffer();
  const [, from, to] = /bytes=(\d*)-(\d*)/.exec(range) || [null, '0', ''];
  const start = from === '' ? Math.max(0, data.byteLength - Number(to)) : Number(from);
  const end = from !== '' && to !== '' ? Math.min(Number(to), data.byteLength - 1) : data.byteLength - 1;
  return new Response(data.slice(start, end + 1), {
    status: 206,
    headers: {
      'Content-Type': response.headers.get('Content-Type') || 'audio/mpeg',
      'Content-Range': `bytes ${start}-${end}/${data.byteLength}`,
      'Content-Length': String(end - start + 1),
      'Accept-Ranges': 'bytes',
    },
  });
}

// Third-party images (book covers) are kept for offline use, but only when the
// host allows CORS: an opaque copy would cost megabytes of quota each.
const IMAGE_HOSTS = ['covers.openlibrary.org'];
const IMAGES = `${PREFIX}images`;

async function keptImage(request) {
  const cache = await caches.open(IMAGES);
  const hit = await cache.match(request.url);
  if (hit) return hit;
  try {
    const res = await fetch(request.url, { mode: 'cors' });
    if (res.ok) await cache.put(request.url, res.clone());
    return res;
  } catch {
    return fetch(request);
  }
}

// Cache first: instant start, identical offline. GitHub API calls pass straight through.
self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (IMAGE_HOSTS.includes(url.hostname) && request.destination === 'image') {
    return event.respondWith(keptImage(request));
  }
  if (url.origin !== location.origin) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(request.mode === 'navigate' ? './index.html' : request, { ignoreSearch: true });
    if (!hit) return fetch(request);
    const range = request.headers.get('range');
    return range ? part(hit, range) : hit;
  })());
});
