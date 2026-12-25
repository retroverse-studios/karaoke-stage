/*
 * Service worker: keeps the app's own files so it opens with no internet.
 * The build (vite.config.ts) fills in the file list and a version made from
 * the files' contents, then writes this out as sw.js. Songs are not handled
 * here; they live in IndexedDB.
 */
const PREFIX = 'karaoke-stage-app-';
const CACHE = PREFIX + '__VERSION__';
const FILES = __FILES__;

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    // Past the HTTP cache, or a new version could be stored with an old page
    await cache.addAll(FILES.map((file) => new Request(file, { cache: 'reload' })));
    // The next reload then gets the new version, without closing every tab
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names
      .filter((name) => name.startsWith(PREFIX) && name !== CACHE)
      .map((name) => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    // The names of these files change with their contents, so a server's Vary
    // header can't mean a different version; heeding it would break offline use
    const stored = await cache.match(
      request.mode === 'navigate' ? './' : request,
      { ignoreSearch: true, ignoreVary: true }
    );
    return stored ?? fetch(request);
  })());
});
