// Keeps Week working without internet. Newest version first, saved copy when offline or slow.
const CACHE = 'week-1';
const FILES = ['./', 'style.css', 'plan.js', 'sources.js', 'calendar.js', 'app.js', 'manifest.webmanifest', 'icon-180.png', 'google-script.txt'];
const DATA = ['/pantry-planner/meals.json', '/trophy-room/data/psn/titles.json'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('week-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url), scope = new URL(self.registration.scope);
  if (e.request.method !== 'GET' || u.origin !== scope.origin || !(u.pathname.startsWith(scope.pathname) || DATA.includes(u.pathname))) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE), key = u.origin + u.pathname;
    const fresh = fetch(e.request, { cache: 'no-cache' }).then((r) => { if (r.ok) e.waitUntil(cache.put(key, r.clone())); return r; });
    const saved = await cache.match(key);
    if (!saved) return fresh;
    fresh.catch(() => {});
    return Promise.race([fresh.catch(() => saved), new Promise((ok) => setTimeout(() => ok(saved), 2500))]);
  })());
});
