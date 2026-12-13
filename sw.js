// The studio moved to studio/. A browser that set up the offline copy here
// before the move fetches this file, lets go of the old copy and reloads,
// so the front page shows. (The studio's own copy lives in studio/sw.js.)
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil((async () => {
  await self.registration.unregister();
  for (const c of await self.clients.matchAll({ type: 'window' })) c.navigate(c.url);
})()));
