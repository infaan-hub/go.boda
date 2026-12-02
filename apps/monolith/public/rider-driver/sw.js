const CACHE_NAME = "goboda-rider-driver-v3";
const OFFLINE_URL = "/rider-driver/offline";
const PRECACHE_URLS = [OFFLINE_URL, "/rider-driver/manifest.webmanifest", "/rider-driver/icons/icon-192.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE_URLS))
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith("goboda-rider-driver-") && key !== CACHE_NAME)
            .map((key) => caches.delete(key))
        )
      )
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  // Cache-First for immutable Next.js static chunks & icons (fast 3G resume)
  if (
    url.pathname.startsWith("/rider-driver-static/_next/static/") ||
    url.pathname.startsWith("/rider-driver/icons/")
  ) {
    event.respondWith(
      caches.open(CACHE_NAME).then(async (cache) => {
        const cached = await cache.match(event.request);
        if (cached) return cached;
        const response = await fetch(event.request);
        if (response.ok) cache.put(event.request, response.clone());
        return response;
      })
    );
    return;
  }

  if (event.request.mode === "navigate") {
    event.respondWith(
      fetch(event.request).catch(async () => {
        const cached = await caches.match(OFFLINE_URL);
        return cached || Response.error();
      })
    );
  }
});

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { body: event.data ? event.data.text() : "" };
  }
  const title = data.title || "Go.Boda — Live Update";
  const body = data.body || "Open Go.Boda Rider-Driver for live details.";
  const targetUrl = data.url || "/rider-driver/notifications";
  const tag = data.tag || data.eventSubject || "goboda-rider-driver";

  event.waitUntil(
    (async () => {
      const clients = await self.clients.matchAll({
        type: "window",
        includeUncontrolled: true,
      });
      const payload = {
        title,
        body,
        url: targetUrl,
        tag,
        eventSubject: data.eventSubject,
      };
      const visibleClients = clients.filter(
        (client) => client.visibilityState === "visible"
      );
      if (visibleClients.length > 0) {
        for (const client of visibleClients) {
          client.postMessage({ type: "GOBODA_PUSH_RECEIVED", payload });
        }
        return;
      }

      await self.registration.showNotification(title, {
        body,
        icon: "/rider-driver/icons/icon-192.png",
        badge: "/rider-driver/icons/icon-192.png",
        tag,
        renotify: true,
        vibrate: [220, 100, 220, 100, 320],
        requireInteraction: data.eventSubject === "dispatch.offer_sent",
        data: { url: targetUrl, eventSubject: data.eventSubject || "rider-driver.push" },
      });
    })()
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl =
    (event.notification.data && event.notification.data.url) || "/rider-driver/shift";
  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then((clientList) => {
        for (const client of clientList) {
          if (client.url.includes("/rider-driver/") && "focus" in client) {
            client.navigate(targetUrl).catch(() => null);
            return client.focus();
          }
        }
        return self.clients.openWindow(targetUrl);
      })
  );
});
