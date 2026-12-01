// Service Worker for Froyek Admin CRM PWA (Scoped to /admin)
const CACHE_NAME = 'froyek-admin-crm-v2';
const PRECACHE_URLS = [
  '/brand/admin/icon-192.png',
  '/brand/admin/icon-512.png',
  '/brand/admin/icon-maskable-512.png',
  '/brand/admin/apple-touch-icon.png',
  '/admin-manifest.webmanifest',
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
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME && (key.startsWith('froyek-admin') || key.startsWith('monefyi-admin')))
          .map((key) => caches.delete(key))
      );
    }).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || !req.url.startsWith('http')) {
    return;
  }

  const url = new URL(req.url);

  // Abaikan request cross-origin, API, HMR, atau yang membawa Authorization header
  if (
    url.origin !== self.location.origin ||
    url.pathname.startsWith('/api/') ||
    url.pathname.startsWith('/_next/webpack-hmr') ||
    req.headers.has('authorization')
  ) {
    return;
  }

  // Untuk navigasi halaman: network-first, fallback ke offline page jika gagal total
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req).catch(async () => {
        const cached = await caches.match(req);
        if (cached) return cached;
        return new Response(
          '<!doctype html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Offline - Froyek Admin</title></head><body style="font-family:system-ui,sans-serif;padding:24px;text-align:center;background:#0f172a;color:#f8fafc;"><h2>Koneksi Terputus</h2><p>Periksa internet HP Anda lalu muat ulang halaman Admin Froyek.</p><button onclick="location.reload()" style="margin-top:12px;padding:10px 18px;border-radius:10px;border:none;background:#10b981;color:#022c22;font-weight:700;">Muat Ulang</button></body></html>',
          {
            status: 503,
            headers: { 'Content-Type': 'text/html; charset=utf-8' },
          }
        );
      })
    );
    return;
  }

  // Cache hanya aset statis aman (/brand/, /admin-manifest.webmanifest, /_next/static/)
  const isStaticAsset =
    url.pathname.startsWith('/brand/') ||
    url.pathname === '/admin-manifest.webmanifest' ||
    url.pathname.startsWith('/_next/static/');

  if (!isStaticAsset) {
    return;
  }

  event.respondWith(
    fetch(req)
      .then((response) => {
        if (response && response.status === 200 && response.type === 'basic') {
          const clone = response.clone();
          caches.open(CACHE_NAME).then((cache) => {
            cache.put(req, clone);
          });
        }
        return response;
      })
      .catch(async () => {
        const cached = await caches.match(req);
        return cached || Response.error();
      })
  );
});

// Push notification event listener (for remote push & background sync)
self.addEventListener('push', (event) => {
  let data = {};
  if (event.data) {
    try {
      data = event.data.json();
    } catch {
      data = { title: 'Froyek Admin', body: event.data.text() };
    }
  }

  const title = data.title || 'Froyek Admin Notifikasi';
  const options = {
    body: data.body || 'Pemberitahuan baru dari sistem Froyek Admin.',
    icon: data.icon || '/brand/admin/icon-192.png',
    badge: '/brand/admin/icon-192.png',
    vibrate: [200, 100, 200, 100, 200],
    tag: data.tag || 'monefyi-admin-alert',
    renotify: true,
    data: {
      url: data.url || '/admin',
      dateOfArrival: Date.now(),
    },
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

// Handle notification click: bring PWA/tab to focus or navigate to target URL
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || '/admin';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if (client.url && client.url.includes('/admin') && 'focus' in client) {
          if ('navigate' in client) {
            client.navigate(targetUrl);
          }
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
    })
  );
});
