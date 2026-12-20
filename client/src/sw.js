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
  const { title, body, link, kind } = event.data?.json() || {};
  const target =
    typeof link === "string" && link.startsWith("/app/") ? link : "/app/chats";
  event.waitUntil(
    (async () => {
      const clients = await self.clients.matchAll({
        type: "window",
        includeUncontrolled: true,
      });
      if (
        kind !== "calls" &&
        clients.some(
          (client) =>
            client.visibilityState === "visible" &&
            new URL(client.url).pathname === target,
        )
      )
        return;
      await self.registration.showNotification(title || "Keep in Touch", {
        body,
        icon: "/icon-192.png",
        badge: "/icon-192.png",
        tag: kind === "calls" ? "kit-call" : target,
        renotify: true,
        requireInteraction: kind === "calls",
        vibrate:
          kind === "calls" ? [300, 150, 300, 150, 300] : [120, 60, 120],
        data: { link: target },
      });
    })(),
  );
});
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = event.notification.data?.link || "/app/chats";
  event.waitUntil(
    (async () => {
      const clients = await self.clients.matchAll({
        type: "window",
        includeUncontrolled: true,
      });
      for (const client of clients) {
        if (new URL(client.url).origin === self.location.origin) {
          if (client.navigate) await client.navigate(target).catch(() => {});
          return client.focus();
        }
      }
      return self.clients.openWindow(target);
    })(),
  );
});
