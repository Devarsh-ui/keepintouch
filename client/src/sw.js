import { precacheAndRoute, createHandlerBoundToURL } from "workbox-precaching";
import { NavigationRoute, registerRoute } from "workbox-routing";
const assets = self.__WB_MANIFEST;
if (assets.length) {
  precacheAndRoute(assets);
  registerRoute(
    new NavigationRoute(createHandlerBoundToURL("/index.html"), {
      denylist: [/^\/api/, /^\/socket\.io/],
    }),
  );
} else {
  // Development modules must stay fresh while Vite is running.
  self.addEventListener("install", () => self.skipWaiting());
  self.addEventListener("activate", event => event.waitUntil(self.clients.claim()));
  self.addEventListener("fetch", event => {
    const url = new URL(event.request.url);
    if (event.request.mode !== "navigate" || url.origin !== self.location.origin || url.pathname.startsWith("/api")) return;
    event.respondWith(fetch(event.request).catch(() => new Response("<!doctype html><meta name='viewport' content='width=device-width'><title>Keep in Touch</title><h1>You're offline</h1><p>Reconnect to use Keep in Touch.</p>", { headers: { "Content-Type": "text/html; charset=utf-8" }, status: 503 })));
  });
}
self.addEventListener("message", (event) => {
  if (event.data?.type === "SKIP_WAITING") self.skipWaiting();
});
self.addEventListener("push", (event) => {
  const { title, body, link } = event.data?.json() || {};
  event.waitUntil(
    self.registration.showNotification(title || "Keep in Touch", {
      body,
      icon: "/icon-192.png",
      data: {
        link:
          typeof link === "string" && link.startsWith("/app/")
            ? link
            : "/app/chats",
      },
    }),
  );
});
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(self.clients.openWindow(event.notification.data.link));
});
