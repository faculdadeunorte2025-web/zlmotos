// Service worker da ZL Motos: só cuida das notificações (do app e do servidor).
// Não guarda nada em cache (assim o app sempre abre a versão mais nova).
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));

// Notificação vinda do servidor (lembretes/enviar.mjs), mesmo com o app fechado
self.addEventListener('push', e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (err) { d = { corpo: e.data ? e.data.text() : '' }; }
  e.waitUntil(self.registration.showNotification(d.titulo || 'ZL Motos', {
    body: d.corpo || '', tag: d.tag || 'zl', renotify: true, icon: 'icone.png', badge: 'icone.png',
    vibrate: [200, 100, 200], data: { url: d.url || './#agenda' },
  }));
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = (e.notification.data && e.notification.data.url) || './#agenda';
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(lista => {
    for (const c of lista) {
      if ('focus' in c) { c.postMessage({ ir: 'agenda' }); return c.focus(); }
    }
    return self.clients.openWindow ? self.clients.openWindow(url) : null;
  }));
});
