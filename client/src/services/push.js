import { request } from "../store";

const DISABLED_KEY = "kit-push-disabled";

export function pushSupported() {
  return (
    typeof window !== "undefined" &&
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window
  );
}

export function notificationSupported() {
  return typeof window !== "undefined" && "Notification" in window;
}

export function isBrowserNotificationsEnabled() {
  return (
    notificationSupported() &&
    Notification.permission === "granted" &&
    localStorage.getItem(DISABLED_KEY) !== "1"
  );
}

let activePushSubscription = null;

export function hasActivePushSubscription() {
  return Boolean(activePushSubscription) && isBrowserNotificationsEnabled();
}

export async function showLocalNotification(title, options = {}) {
  if (!isBrowserNotificationsEnabled()) return;
  try {
    if ("serviceWorker" in navigator) {
      const registration = await navigator.serviceWorker.getRegistration();
      if (registration?.active) {
        await registration.showNotification(title, {
          icon: "/icon-192.png",
          badge: "/icon-192.png",
          ...options,
        });
        return;
      }
    }
    const note = new Notification(title, {
      icon: "/icon-192.png",
      ...options,
    });
    if (options.data?.link) {
      note.onclick = () => {
        window.focus();
        note.close();
      };
    }
  } catch {}
}

export async function disablePushSubscription() {
  localStorage.setItem(DISABLED_KEY, "1");
  let endpoint;
  if ("serviceWorker" in navigator && "PushManager" in window) {
    const registration = await navigator.serviceWorker
      .getRegistration()
      .catch(() => null);
    const subscription = await registration?.pushManager
      ?.getSubscription()
      .catch(() => null);
    if (subscription) {
      endpoint = subscription.endpoint;
      await subscription.unsubscribe().catch(() => {});
    }
  }
  activePushSubscription = null;
  await request("delete", "/users/push", endpoint ? { endpoint } : {});
}

export async function syncPushSubscription(askPermission = false) {
  if (!notificationSupported())
    throw new Error("Notifications are unavailable in this browser");
  let permission = Notification.permission;
  if (permission === "default" && askPermission)
    permission = await Notification.requestPermission();
  if (permission !== "granted")
    throw new Error("Notification permission was not granted");
  localStorage.removeItem(DISABLED_KEY);
  if (!pushSupported()) return { mode: "local", subscription: null };
  const { key } = await request("get", "/users/push-key");
  const cleanKey = (key || "").trim().replace(/^["']|["']$/g, "");
  if (!cleanKey) return { mode: "local", subscription: null };
  const bytes = Uint8Array.from(
    atob(
      cleanKey.replace(/-/g, "+").replace(/_/g, "/") +
        "=".repeat((4 - (cleanKey.length % 4)) % 4),
    ),
    (value) => value.charCodeAt(0),
  );
  const registration = await navigator.serviceWorker.ready;
  let subscription = await registration.pushManager.getSubscription();
  if (subscription) {
    const existingKey = subscription.options?.applicationServerKey
      ? new Uint8Array(subscription.options.applicationServerKey)
      : null;
    const mismatch =
      existingKey &&
      (existingKey.length !== bytes.length ||
        existingKey.some((byte, index) => byte !== bytes[index]));
    if (mismatch) {
      await subscription.unsubscribe().catch(() => {});
      subscription = null;
    }
  }
  if (!subscription) {
    try {
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: bytes,
      });
    } catch (err) {
      if (
        err?.name === "AbortError" ||
        /push service error/i.test(err?.message || "")
      ) {
        activePushSubscription = null;
        return {
          mode: "local",
          subscription: null,
          reason:
            "Browser notifications are enabled while the app is open or in a background tab. Closed-app Web Push was blocked by this browser or network (for example Incognito mode, Brave without Google push services enabled, or blocked FCM).",
        };
      }
      throw err;
    }
  }
  await request("post", "/users/push", subscription.toJSON());
  activePushSubscription = subscription;
  return { mode: "push", subscription };
}
