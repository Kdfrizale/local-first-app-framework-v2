/* Offline copy of the game. build.js fills in the version and the file list.
   Saved progress lives in localStorage, which nothing here touches, so an update keeps it. */
const BUILD = "49cec5dbefe4";
const FILES = ["./","./achievements.js","./app.css","./core.js","./data.js","./fonts.css","./fonts/barlow-400.woff2","./fonts/barlow-600.woff2","./fonts/barlow-condensed-600.woff2","./fonts/barlow-condensed-700.woff2","./fonts/barlow-condensed-800.woff2","./fx.js","./game.css","./icons/apple-touch-icon.png","./icons/favicon-64.png","./icons/icon-192.png","./icons/icon-512.png","./icons/maskable-512.png","./index.html","./manifest.webmanifest","./music.js","./pwa.js","./sound.js","./style.css","./ui.js"];
/* every project on one github.io address shares cache storage, so only ever touch our own */
const PREFIX = "zerobound-";
const CACHE = PREFIX + BUILD;

self.addEventListener("install", event => {
  /* ?v= keeps the browser and the host's cache from handing over a mix of versions */
  event.waitUntil(caches.open(CACHE).then(cache => Promise.all(FILES.map(f =>
    fetch(new Request(f + "?v=" + BUILD, { cache: "reload" })).then(res => {
      if (!res.ok) throw new Error(f + " " + res.status);
      return cache.put(new URL(f, self.location).href, res);
    })))));
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name !== CACHE && name.startsWith(PREFIX) && /^[0-9a-f]{12}$/.test(name.slice(PREFIX.length))) await caches.delete(name);
    }
    await self.clients.claim();
  })());
});

/* a new version waits until you tap Update */
self.addEventListener("message", event => { if (event.data === "activate") self.skipWaiting(); });

self.addEventListener("fetch", event => {
  const { request } = event;
  if (request.method !== "GET" || new URL(request.url).origin !== self.location.origin) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const key = request.mode === "navigate" ? new URL("./index.html", self.location).href : request;
    return (await cache.match(key, { ignoreSearch: true })) || fetch(request);
  })());
});
