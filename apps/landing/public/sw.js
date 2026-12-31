// Service Worker for Froyek Estimator PWA (Scoped to /)
const CACHE_NAME = 'froyek-estimator-v2';
// Artefak demo lama pernah tersaji di URL ini dan bisa tersimpan di cache perangkat.
const PURGED_PATHS = [
  '/app/finance-v2/bisnis/laporan',
  '/app/finance-v2/bisnis/laporan/',
  '/app/finance-v2/bisnis/laporan/index.html'
];

async function cleanCaches() {
  // caches.match() mencari di semua cache, jadi entri demo dibuang dari mana pun.
  // Hanya entri itu yang dihapus; cache aplikasi lain tetap utuh.
  for (const key of await caches.keys()) {
    const cache = await caches.open(key);
    for (const request of await cache.keys()) {
      if (PURGED_PATHS.includes(new URL(request.url).pathname)) await cache.delete(request);
    }
  }

  // Pindahkan salinan offline versi lama ke cache baru sebelum cache lama dihapus.
  const current = await caches.open(CACHE_NAME);
  for (const key of await caches.keys()) {
    if (key === CACHE_NAME || !(key.startsWith('froyek-estimator') || key.startsWith('monefyi-estimator'))) continue;
    const old = await caches.open(key);
    for (const request of await old.keys()) {
      if (await current.match(request)) continue;
      const response = await old.match(request);
      if (response) await current.put(request, response);
    }
    await caches.delete(key);
  }
}
const PRECACHE_URLS = [
  '/',
  '/manifest.webmanifest',
  '/brand/estimator/icon-192.png',
  '/brand/estimator/icon-512.png'
];

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(PRECACHE_URLS).catch(() => {});
    })
  );
});

self.addEventListener('activate', (event) => {
  // Kegagalan pembersihan (mis. kuota penuh) tidak boleh menahan pengambilalihan klien.
  event.waitUntil(cleanCaches().catch(() => {}).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET' || !event.request.url.startsWith('http')) {
    return;
  }

  // JANGAN intercept rute /admin dari service worker Estimator
  const url = new URL(event.request.url);
  if (url.pathname.startsWith('/admin')) {
    return;
  }

  // Network-first with cache fallback
  event.respondWith(
    fetch(event.request)
      .then((response) => {
        if (response && response.status === 200 && response.type === 'basic') {
          const clone = response.clone();
          caches.open(CACHE_NAME).then((cache) => {
            cache.put(event.request, clone);
          });
        }
        return response;
      })
      .catch(() => caches.match(event.request))
  );
});
