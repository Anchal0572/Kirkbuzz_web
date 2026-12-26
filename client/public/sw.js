const CACHE_NAME = 'krikbuzz-shell-v1';
const APP_SHELL = ['/', '/index.html', '/manifest.webmanifest', '/icon.svg'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL)).catch(() => {}),
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))),
    ),
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || req.url.includes('/api/') || req.url.includes('/socket.io/')) {
    return;
  }

  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res && res.ok) {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, clone)).catch(() => {});
        }
        return res;
      })
      .catch(() => caches.match(req).then((cached) => cached || caches.match('/index.html'))),
  );
});

self.addEventListener('push', (event) => {
  let payload = { title: 'Krikbuzz Live — WICKET!', body: 'A wicket just fell!' };
  try {
    if (event.data) {
      payload = event.data.json();
    }
  } catch {
    // Use default wicket notification payload
  }

  event.waitUntil(
    self.registration.showNotification(payload.title || 'Krikbuzz Live', {
      body: payload.body || 'Match alert!',
      icon: '/icon.svg',
      badge: '/icon.svg',
      data: { url: payload.url || '/match/demo' },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || '/match/demo';
  event.waitUntil(self.clients.openWindow(targetUrl));
});
