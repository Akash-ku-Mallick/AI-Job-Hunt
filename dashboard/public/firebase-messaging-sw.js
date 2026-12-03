/* eslint-disable no-undef */
importScripts('https://www.gstatic.com/firebasejs/10.14.1/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/10.14.1/firebase-messaging-compat.js');

(function initSw() {
  try {
    const url = new URL(self.location.href);
    const rawCfg = url.searchParams.get('cfg');
    if (rawCfg) {
      const cfg = JSON.parse(rawCfg);
      if (cfg && cfg.apiKey && cfg.projectId && cfg.appId) {
        if (!firebase.apps.length) {
          firebase.initializeApp(cfg);
        }
        const messaging = firebase.messaging();
        messaging.onBackgroundMessage((payload) => {
          const n = (payload && payload.notification) || {};
          const title = n.title || 'AI Job Hunt Process Finished';
          const options = {
            body: n.body || 'Tap to view the run dashboard report.',
            data: (payload && payload.data) || {},
          };
          self.registration.showNotification(title, options);
        });
      }
    }
  } catch (err) {
    console.warn('FCM SW init warning:', err);
  }
})();

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl =
    (event.notification && event.notification.data && event.notification.data.url) || '/';
  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
      for (const client of windowClients) {
        if (client.url === targetUrl && 'focus' in client) {
          return client.focus();
        }
      }
      if (clients.openWindow) {
        return clients.openWindow(targetUrl);
      }
      return undefined;
    })
  );
});
