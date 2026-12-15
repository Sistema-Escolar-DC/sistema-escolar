// Service worker: guarda la aplicación para que abra sin internet. Nunca guarda llamadas al servidor.
const VERSION = '__VERSION__';
const CACHE = 'escuela-' + VERSION;
const ARCHIVOS = __ARCHIVOS__;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ARCHIVOS.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('escuela-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const r = e.request;
  const u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== location.origin) return;     // POST y dominios de Google: directo a la red
  if (u.pathname.endsWith('/config.json') || u.pathname.endsWith('/version.json')) return;
  e.respondWith(caches.match(r, { ignoreSearch: true }).then((c) => c || fetch(r).catch(() => caches.match('./'))));
});
