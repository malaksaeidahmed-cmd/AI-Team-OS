/* eslint-disable no-restricted-globals */
// TEAM OS Service Worker Notification & Web Push Extension
// Imported into the Workbox-generated SW via vite.config.ts (workbox.importScripts)

self.addEventListener('push', (event) => {
  let payload = {
    title: 'إسلام سعيد | TEAM OS',
    body: 'لديك تنبيه جديد داخل نظام إدارة الفريق.',
    route: '/admin',
    taskId: '',
    tag: 'teamos-push',
    urgent: false,
  };

  if (event.data) {
    try {
      const parsed = event.data.json();
      const notif = parsed.notification || parsed;
      const data = parsed.data || {};
      payload = {
        title: notif.title || payload.title,
        body: notif.body || notif.message || payload.body,
        route: data.route || notif.route || payload.route,
        taskId: data.taskId || '',
        tag: data.tag || notif.tag || `teamos-${Date.now()}`,
        urgent: data.priority === 'urgent' || Boolean(data.urgent),
      };
    } catch {
      payload.body = event.data.text() || payload.body;
    }
  }

  const options = {
    body: payload.body,
    icon: './pwa-192x192.png',
    badge: './pwa-192x192.png',
    dir: 'rtl',
    lang: 'ar',
    tag: payload.tag,
    renotify: true,
    requireInteraction: payload.urgent,
    vibrate: payload.urgent ? [180, 70, 180, 70, 180] : [100, 50, 100],
    data: {
      route: payload.route,
      taskId: payload.taskId,
    },
    actions: [
      { action: 'open', title: 'فتح في TEAM OS' },
      { action: 'dismiss', title: 'إغلاق' },
    ],
  };

  event.waitUntil(self.registration.showNotification(payload.title, options));
});

self.addEventListener('message', (event) => {
  const msg = event.data;
  if (!msg || typeof msg !== 'object') return;

  if (msg.type === 'SHOW_LOCAL_NOTIFICATION' && msg.payload) {
    const p = msg.payload;
    const options = {
      body: p.body || '',
      icon: './pwa-192x192.png',
      badge: './pwa-192x192.png',
      dir: 'rtl',
      lang: 'ar',
      tag: p.tag || `teamos-${Date.now()}`,
      renotify: true,
      requireInteraction: Boolean(p.urgent),
      vibrate: p.urgent ? [180, 70, 180, 70, 180] : [100, 50, 100],
      data: {
        route: p.route || '/',
        taskId: p.taskId || '',
        notificationId: p.notificationId || '',
      },
    };
    event.waitUntil(self.registration.showNotification(p.title || 'TEAM OS', options));
  }
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  if (event.action === 'dismiss') return;

  const data = event.notification.data || {};
  const route = typeof data.route === 'string' && data.route.startsWith('/') ? data.route : '/';
  const targetHashUrl = `${self.registration.scope}#${route}`;

  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((clientList) => {
        for (const client of clientList) {
          if ('focus' in client) {
            client.postMessage({
              type: 'TEAMOS_NOTIFICATION_CLICK',
              route,
              taskId: data.taskId || '',
              notificationId: data.notificationId || '',
            });
            return client.focus();
          }
        }
        if (self.clients.openWindow) {
          return self.clients.openWindow(targetHashUrl);
        }
        return undefined;
      })
  );
});
