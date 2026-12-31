// Service Worker for Froyek Estimator PWA (Scoped to /)
const CACHE_NAME = 'froyek-estimator-v2';
// Artefak demo lama pernah tersaji di URL ini dan bisa tersimpan di cache perangkat.
const PURGED_PATHS = [
  '/app/finance-v2/bisnis/laporan',
  '/app/finance-v2/bisnis/laporan/',
  '/app/finance-v2/bisnis/laporan/index.html'
];

// Server bisa menerima bentuk ter-encode atau bergaris miring ganda untuk file yang sama.
function isPurged(href) {
  let path = new URL(href).pathname;
  try {
    path = decodeURIComponent(path);
  } catch {}
  return PURGED_PATHS.includes(path.replace(/\/{2,}/g, '/'));
}

function isLegacyCache(key) {
  return key !== CACHE_NAME && (key.startsWith('froyek-estimator') || key.startsWith('monefyi-estimator'));
}

async function cleanCaches() {
  // Hanya entri demo yang dibuang dari cache mana pun; cache aplikasi lain tetap utuh.
  // Kegagalan pada satu entri atau cache tidak boleh menghentikan yang lain.
  const keys = await caches.keys();
  for (const key of keys) {
    try {
      const cache = await caches.open(key);
      for (const request of await cache.keys()) {
        if (isPurged(request.url)) await cache.delete(request).catch(() => {});
      }
    } catch {}
  }

  // Pindahkan salinan offline versi lama. Cache lama hanya dihapus bila semua salinan berhasil.
  const current = await caches.open(CACHE_NAME);
  for (const key of keys.filter(isLegacyCache)) {
    try {
      const old = await caches.open(key);
      let complete = true;
      for (const request of await old.keys()) {
        if (isPurged(request.url)) continue;
        try {
          if (await current.match(request)) continue;
          const response = await old.match(request);
          if (response && !(response.url && isPurged(response.url))) await current.put(request, response);
        } catch {
          complete = false;
        }
      }
      if (complete) await caches.delete(key);
    } catch {}
  }
}

// Hanya cache estimator: versi saat ini dulu, lalu versi lama yang belum termigrasi.
async function matchOffline(request) {
  const keys = await caches.keys().catch(() => []);
  for (const key of [CACHE_NAME, ...keys.filter(isLegacyCache)]) {
    try {
      const cache = await caches.open(key);
      const response = await cache.match(request);
      if (response && !(response.url && isPurged(response.url))) return response;
    } catch {}
  }
  return Response.error();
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
    caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE_URLS)).catch(() => {})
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

  const url = new URL(event.request.url);

  // Artefak demo: hanya dari jaringan, tidak pernah dibaca dari atau ditulis ke cache.
  if (url.origin === self.location.origin && isPurged(url.href)) {
    event.respondWith(
      fetch(event.request, { cache: 'no-store' }).catch(
        () => new Response('Halaman tidak tersedia saat offline.', {
          status: 503,
          headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' }
        })
      )
    );
    return;
  }

  // JANGAN intercept rute /admin dari service worker Estimator
  if (url.pathname.startsWith('/admin')) {
    return;
  }

  // Network-first with cache fallback
  event.respondWith(
    fetch(event.request).then(
      (response) => {
        if (response && response.status === 200 && response.type === 'basic' &&
            !(response.url && isPurged(response.url))) {
          const clone = response.clone();
          event.waitUntil(
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone)).catch(() => {})
          );
        }
        return response;
      },
      () => matchOffline(event.request)
    )
  );
});
