const CACHE_NAME = "eatscanai-static-v2";
const PRECACHE_URLS = [
  "/",
  "/plan",
  "/foods",
  "/recipes",
  "/scan",
  "/icons/icon-192.png",
  "/icons/apple-touch-icon.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE_URLS)),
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
            .filter((key) => key !== CACHE_NAME)
            .map((key) => caches.delete(key)),
        ),
      ),
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);

  // Ne jamais mettre en cache les routes API dynamiques
  if (url.pathname.startsWith("/api/")) return;

  event.respondWith(
    fetch(request).catch(() =>
      caches.match(request).then((cached) => cached || caches.match("/")),
    ),
  );
});

// Réception des notifications Web Push même lorsque l'app est fermée (PWA iPhone iOS 16.4+ & Android)
self.addEventListener("push", (event) => {
  let payload = {
    title: "EatScanAI",
    body: "Pense à vérifier ton hydratation et tes repas du jour !",
    url: "/",
  };
  try {
    if (event.data) {
      const parsed = event.data.json();
      payload = { ...payload, ...parsed };
    }
  } catch {
    if (event.data) {
      payload.body = event.data.text();
    }
  }

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: "/icons/icon-192.png",
      badge: "/icons/icon-192.png",
      tag: payload.tag || "eatscanai-live-reminder",
      requireInteraction: payload.requireInteraction ?? true,
      renotify: true,
      data: { url: payload.url || "/", quickWaterMl: payload.quickWaterMl },
    }),
  );
});

// Ouvre directement la bonne page ou ajoute +250 ml d'eau au clic sur la notification
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const isAddWater = event.action === "add-water";
  const quickWaterMl = Number(event.notification.data?.quickWaterMl) || 250;
  const baseUrl = event.notification.data?.url || "/";
  const targetUrl = isAddWater ? `/?quickWater=${quickWaterMl}` : baseUrl;

  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then((clientList) => {
        for (const client of clientList) {
          if ("focus" in client) {
            if (isAddWater) {
              client.postMessage({
                type: "EATSCAN_QUICK_WATER",
                ml: quickWaterMl,
              });
            } else {
              client.navigate?.(targetUrl);
            }
            return client.focus();
          }
        }
        return self.clients.openWindow(targetUrl);
      }),
  );
});
