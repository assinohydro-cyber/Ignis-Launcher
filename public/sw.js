const CACHE_NAME = 'ignis-launcher-v1.0.19';
const OFFLINE_MAP_CACHE = 'ignis-offline-maps-v1';
const BYPASS_PATHS = ['/version.json', '/api/'];

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) =>
        cache
          .addAll(['/', './offline-maps/qatar-3d.json', './assets/aistudio/1798618970872_b09cfb84.jpg'])
          .catch(() => {})
      )
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter(
            (key) =>
              key !== CACHE_NAME &&
              key !== OFFLINE_MAP_CACHE &&
              key.startsWith('ignis-launcher-')
          )
          .map((key) => caches.delete(key))
      );
      await self.clients.claim();
      const clients = await self.clients.matchAll({ type: 'window' });
      for (const client of clients) {
        client.postMessage({ type: 'IGNIS_SW_ACTIVATED', cache: CACHE_NAME });
      }
    })()
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'IGNIS_CLEAR_AND_RELOAD') {
    event.waitUntil(
      (async () => {
        const keys = await caches.keys();
        await Promise.all(
          keys
            .filter((key) => key !== OFFLINE_MAP_CACHE)
            .map((key) => caches.delete(key))
        );
      })()
    );
  }
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);

  // Offline-first map tiles & bundled Qatar 3D map data
  if (
    url.hostname.includes('tiles.openfreemap.org') ||
    url.pathname.includes('offline-maps/')
  ) {
    event.respondWith(
      (async () => {
        const mapCache = await caches.open(OFFLINE_MAP_CACHE);
        const cached = await mapCache.match(req);
        if (cached) return cached;
        try {
          const fresh = await fetch(req);
          if (fresh && fresh.ok) {
            mapCache.put(req, fresh.clone()).catch(() => {});
          }
          return fresh;
        } catch {
          return cached || new Response('', { status: 504 });
        }
      })()
    );
    return;
  }

  if (url.origin !== self.location.origin) return;

  // Never serve stale version manifest or API responses
  if (BYPASS_PATHS.some((p) => url.pathname.startsWith(p))) {
    event.respondWith(
      fetch(req, { cache: 'no-store' }).catch(() => caches.match(req))
    );
    return;
  }

  // Network-first for HTML navigations so new GitHub releases land immediately
  if (req.mode === 'navigate' || url.pathname === '/' || url.pathname.endsWith('.html')) {
    event.respondWith(
      fetch(req, { cache: 'no-cache' })
        .then((res) => {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, clone)).catch(() => {});
          return res;
        })
        .catch(() => caches.match(req).then((cached) => cached || caches.match('/')))
    );
    return;
  }

  // Stale-while-revalidate for JS/CSS/images so startup is instant and stays fresh
  event.respondWith(
    caches.open(CACHE_NAME).then(async (cache) => {
      const cached = await cache.match(req);
      const networkFetch = fetch(req)
        .then((res) => {
          if (res && res.status === 200) {
            cache.put(req, res.clone()).catch(() => {});
          }
          return res;
        })
        .catch(() => cached);
      return cached || networkFetch;
    })
  );
});
