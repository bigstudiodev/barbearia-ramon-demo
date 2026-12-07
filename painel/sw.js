'use strict';
/* Service worker do painel (escopo /painel/): só recebe avisos (novos pedidos e pagamento). Não guarda nada em cache. */
self.addEventListener('install', function () { self.skipWaiting(); });
self.addEventListener('activate', function (e) { e.waitUntil(self.clients.claim()); });

self.addEventListener('push', function (e) {
  var d = {};
  try { d = e.data ? e.data.json() : {}; } catch (err) { d = {}; }
  var url = typeof d.url === 'string' && d.url.indexOf('/painel/') === 0 ? d.url : '/painel/';
  e.waitUntil(self.registration.showNotification(d.titulo || 'Barbearia do Ramon', {
    body: d.corpo || 'Há um novo pedido no painel.', icon: '/assets/logo/barbearia-ramon-logo.png', tag: typeof d.tag === 'string' ? d.tag : 'pedido-novo', renotify: true, data: { url: url }
  }));
});

self.addEventListener('notificationclick', function (e) {
  e.notification.close();
  var url = (e.notification.data && e.notification.data.url) || '/painel/';
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (janelas) {
    for (var i = 0; i < janelas.length; i++) {
      if (janelas[i].url.indexOf('/painel/') >= 0 && 'focus' in janelas[i]) {
        if ('navigate' in janelas[i]) janelas[i].navigate(url);
        return janelas[i].focus();
      }
    }
    return self.clients.openWindow(url);
  }));
});
