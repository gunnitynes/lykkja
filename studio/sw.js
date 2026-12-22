// Tinna's offline copy. Every file of the app is kept on her computer, so
// Tinna opens with no internet. When she is online, a new version is fetched
// in the background as one complete set and used the next time she opens it.
// VERSION and FILES are written by tools/stamp.py — run it before every publish.
const VERSION = '5066f759487a';
const FILES = ["./", "index.html", "manifest.webmanifest", "css/app.css", "css/fonts.css", "js/app.js", "js/chart.js", "js/export.js", "js/fabric.js", "js/gate.js", "js/image.js", "js/lens.js", "js/link.js", "js/model.js", "js/photo.js", "js/poly.js", "js/seed.js", "js/store.js", "js/studio.js", "js/written.js", "fonts/fraunces-latin-ext.woff2", "fonts/fraunces-latin.woff2", "fonts/inter-latin-ext.woff2", "fonts/inter-latin.woff2", "fonts/jetbrains-mono-latin-ext.woff2", "fonts/jetbrains-mono-latin.woff2", "icons/apple-180.png", "icons/icon-192.png", "icons/icon-512.png", "icons/logo.png", "icons/maskable-512.png"];
const CACHE = 'tinna-' + VERSION;

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE)
    .then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith('tinna-') && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    const hit = await c.match(req, { ignoreSearch: true })
      || (req.mode === 'navigate' ? await c.match('./', { ignoreSearch: true }) : null);
    if (hit) return hit;
    try { return await fetch(req); }
    catch { return (req.mode === 'navigate' && await c.match('index.html')) || Response.error(); }
  })());
});
