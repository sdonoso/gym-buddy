/* Gym Buddy service worker: offline app shell + rest-over push notifications. */
const CACHE = 'gymbuddy-v2';
const SHELL = ['/', '/manifest.webmanifest', '/icon-192.png', '/icon-512.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((c) => c.addAll(SHELL))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;
  // Live data is never cached.
  if (url.pathname.startsWith('/api') || url.pathname.startsWith('/socket.io')) return;

  // Pages: network first (always fresh), cached shell when offline.
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put('/', copy));
          return res;
        })
        .catch(() => caches.match('/')),
    );
    return;
  }

  // Hashed build assets never change: cache first.
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(req, copy));
            return res;
          }),
      ),
    );
  }
});

self.addEventListener('push', (event) => {
  const data = event.data ? event.data.json() : {};
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      // If the app is open on screen, it already beeps/vibrates itself.
      if (clients.some((c) => c.visibilityState === 'visible' && c.focused)) return;
      return self.registration.showNotification(data.title || 'Gym Buddy', {
        body: data.body || '',
        tag: data.tag || 'gymbuddy',
        renotify: true,
        icon: '/icon-192.png',
        badge: '/icon-192.png',
        vibrate: [300, 150, 300],
        data: { url: '/' },
      });
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      const open = clients.find((c) => new URL(c.url).origin === location.origin);
      // The rest alert belongs to the workout screen.
      return open ? open.navigate('/workout').then((c) => (c ?? open).focus()) : self.clients.openWindow('/workout');
    }),
  );
});
