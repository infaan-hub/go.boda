self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { body: event.data ? event.data.text() : "" };
  }

  const payload = {
    title: data.title || "Go.boda update",
    body: data.body || "You have a new notification.",
    url: data.url || "/admin/notifications",
    tag: data.tag || "goboda-admin",
    eventSubject: data.eventSubject,
  };

  event.waitUntil(
    (async () => {
      const clients = await self.clients.matchAll({
        type: "window",
        includeUncontrolled: true,
      });
      const visibleClients = clients.filter(
        (client) => client.visibilityState === "visible"
      );

      if (visibleClients.length > 0) {
        for (const client of visibleClients) {
          client.postMessage({ type: "GOBODA_PUSH_RECEIVED", payload });
        }
        return;
      }

      await self.registration.showNotification(payload.title, {
        body: payload.body,
        tag: payload.tag,
        data: { url: payload.url },
      });
    })()
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl =
    (event.notification.data && event.notification.data.url) ||
    "/admin/notifications";

  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then((clientList) => {
        for (const client of clientList) {
          if ("focus" in client) {
            client.navigate(targetUrl).catch(() => null);
            return client.focus();
          }
        }
        return self.clients.openWindow(targetUrl);
      })
  );
});
