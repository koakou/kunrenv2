// Service worker de Kunren : uniquement les notifications push (aucune mise en cache des pages).
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { body: e.data ? e.data.text() : '' }; }
  const title = d.title || 'Kunren';
  e.waitUntil(self.registration.showNotification(title, {
    body: d.body || '',
    icon: '/img/icon-192.png',
    badge: '/img/badge-96.png',
    tag: d.tag || undefined,
    renotify: !!d.tag,
    data: { link: typeof d.link === 'string' && d.link.startsWith('#/') ? d.link : '#/notifications' },
  }));
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const link = (e.notification.data && e.notification.data.link) || '#/notifications';
  e.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const win = wins.find((w) => new URL(w.url).origin === self.location.origin);
    if (win) {
      await win.focus();
      win.postMessage({ type: 'open', link });
      return;
    }
    await self.clients.openWindow('/' + link);
  })());
});
