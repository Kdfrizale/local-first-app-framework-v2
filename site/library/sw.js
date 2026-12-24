// The app that was here moved to ../lessons/. This replaces its offline worker:
// drop the old cached files, step aside, and reload so the redirect is seen.
// Stored data is left alone; the app at the new address reads it.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) if (/^lf-library-/.test(name)) await caches.delete(name);
    await self.registration.unregister();
    for (const client of await self.clients.matchAll({ type: 'window' })) client.navigate(client.url).catch(() => {});
  })());
});
