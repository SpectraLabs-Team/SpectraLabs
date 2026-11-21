// SpectraLabs Web Push Service Worker (M27 Task 5)
self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { body: event.data ? event.data.text() : 'You have a new alert notification.' };
  }

  const title = data.title || 'SpectraLabs Notification';
  const options = {
    body: data.body || '',
    icon: data.icon || '/images/logo-icon.png',
    badge: '/images/logo-icon.png',
    data: {
      url: data.url || '/studio',
      id: data.id,
    },
    tag: data.id || 'spectralabs-alert',
    renotify: true,
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || '/studio';

  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
      for (const client of windowClients) {
        if (client.url.includes(targetUrl) && 'focus' in client) {
          return client.focus();
        }
      }
      if (clients.openWindow) {
        return clients.openWindow(targetUrl);
      }
    }),
  );
});
