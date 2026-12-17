const CACHE = 'ventas-mv-v37';
const CORE = ['./manifest.json', './icon-192.png', './icon-512.png', './logo.jpg',
  './assets/hero-1.jpg', './assets/hero-2.jpg', './assets/hero-3.jpg'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(CORE)));
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then(keys =>
    Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))
  ));
  self.clients.claim();
});

// Network-first para index.html (evita quedar pegado a una SW vieja cuando desplegamos)
// Cache-first para íconos y assets estáticos
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  // No interceptar peticiones a otros orígenes (Supabase, CDNs): van siempre a la
  // red y NO las cachea el SW. Antes se cacheaban cache-first y servían datos
  // viejos (nombres/precios desactualizados respecto al admin).
  if (url.origin !== self.location.origin) return;
  // Network-first para las páginas HTML (tienda y admin): evita quedar pegado
  // a una versión vieja tras un deploy.
  // Incluye las direcciones sin extensión (ej. /admin): antes caían en
  // cache-first y el panel quedaba pegado a una versión vieja.
  const isPage = e.request.mode === 'navigate'
    || (e.request.headers.get('accept') || '').includes('text/html')
    || url.pathname.endsWith('/') || url.pathname.endsWith('.html');
  if (isPage) {
    // cache: 'no-cache' = siempre pregunta al servidor si hay versión nueva (GitHub Pages
    // deja guardar la página 10 min; sin esto, tras un deploy se veía la versión anterior).
    e.respondWith(
      fetch(e.request, { cache: 'no-cache' }).then(res => {
        const copy = res.clone();
        caches.open(CACHE).then(c => c.put(e.request, copy));
        return res;
      }).catch(() => caches.match(e.request))
    );
    return;
  }
  e.respondWith(
    caches.match(e.request).then(cached =>
      cached || fetch(e.request).then(res => {
        const copy = res.clone();
        caches.open(CACHE).then(c => c.put(e.request, copy));
        return res;
      }).catch(() => cached)
    )
  );
});

// Push: muestra notificación nativa, excepto si la app está abierta y focused (dedupe con realtime)
self.addEventListener('push', (e) => {
  const data = (() => {
    try { return e.data ? e.data.json() : {}; } catch { return {}; }
  })();
  e.waitUntil((async () => {
    const list = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const focused = list.some(c => c.focused);
    if (focused) return; // el realtime ya mostró el toast in-app
    await self.registration.showNotification(data.t || 'MV Leather', {
      body: data.b || 'Nueva venta',
      icon: './icon-192.png',
      badge: './icon-192.png',
      data: { id: data.v || '' },
      tag: data.v ? 'venta-' + data.v : 'venta',
      renotify: false,
    });
  })());
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    // Las notificaciones son para las socias -> preferir el panel admin.
    const target = all.find(c => c.url.includes('admin.html'))
      || all.find(c => c.url.includes(self.registration.scope) || c.url.includes('/Ventas-MV/'));
    if (target) { await target.focus(); return; }
    const base = (self.registration.scope || './').replace(/\/$/, '/');
    await self.clients.openWindow(base + 'admin.html');
  })());
});
