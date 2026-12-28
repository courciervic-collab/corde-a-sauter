// Garde l'appli sur le téléphone pour qu'elle s'ouvre sans réseau.
// Change APP à chaque mise à jour ; HEAVY seulement si un fichier de vendor/ change.
const APP = 'corde-app-4', HEAVY = 'corde-vision-1';
const SHELL = ['./', 'app.js', 'live.js', 'ui.js', 'modes.js', 'stats.js', 'coach.js', 'detector.js', 'store.js', 'style.css', 'manifest.webmanifest', 'fonts/archivo.woff2', 'icons/192.png'];
const VISION = ['vendor/vision_bundle.mjs', 'vendor/vision_wasm_internal.js', 'vendor/vision_wasm_internal.wasm', 'vendor/pose_landmarker_lite.task'];
self.addEventListener('install', e => e.waitUntil((async () => {
  await (await caches.open(APP)).addAll(SHELL.map(u => new Request(u, { cache: 'reload' })));
  self.skipWaiting();
})()));
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k !== APP && k !== HEAVY) await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  const heavy = VISION.some(v => url.pathname.endsWith(v));
  e.respondWith((async () => {
    const cache = await caches.open(heavy ? HEAVY : APP);
    const hit = await cache.match(e.request, { ignoreSearch: true });
    if (hit) return hit;
    const res = await fetch(e.request);
    if (res.ok && res.status === 200) e.waitUntil(cache.put(e.request, res.clone()));
    return res;
  })());
});
