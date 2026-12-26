// Keeps the whole app on the phone so it opens with no signal. Bump VERSION on every release.
const VERSION = 'v1.7';
const CACHE = `moonshelf-${VERSION}`;
const FILES = ['./', 'app.css', 'art.css', 'manifest.webmanifest', 'js/app.js', 'js/db.js', 'js/books.js', 'js/lookup.js', 'js/covers.js', 'js/scanner.js', 'js/art.js', 'js/shelf.js', 'js/rewards.js', 'js/recap.js',
  'vendor/zxing-reader.js', 'vendor/zxing_reader.wasm', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png',
  'fonts/ibm-plex-sans-400.woff2', 'fonts/ibm-plex-sans-600.woff2', 'fonts/ibm-plex-sans-400-ext.woff2', 'fonts/ibm-plex-sans-600-ext.woff2', 'fonts/ibm-plex-mono-400.woff2',
  'gridiron/tokens.css', 'gridiron/components.css', 'gridiron/icons.svg', 'gridiron/panels.js', 'gridiron-phone.css'];

self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' }))))));
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('moonshelf-') && k !== CACHE) await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener('message', (e) => { if (e.data === 'update') self.skipWaiting(); });
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(e.request.mode === 'navigate' ? './' : e.request, { ignoreSearch: true });
    return hit || fetch(e.request);
  })());
});
