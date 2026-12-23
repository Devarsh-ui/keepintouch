import React, { lazy, Suspense, useEffect, useRef, useState } from "react";
import { Navigate, Outlet, Route, Routes, useLocation } from "react-router-dom";
import { useDispatch, useSelector } from "react-redux";
import { MotionConfig } from "framer-motion";
import { useRegisterSW } from "virtual:pwa-register/react";
import { RefreshCw, X } from "lucide-react";
import { Busy, ThemeManager, Toast } from "./components/common";
import { CallsProvider } from "./components/Calls";
import {
  PublicLayout,
  Home,
  Features,
  About,
  Security,
  Contact,
  Help,
  Install,
  Status,
  PolicyPage,
  SystemPage,
  PublicProfile,
} from "./pages/Public";
import { AuthPage, Invite } from "./pages/Auth";
import {
  WorkspaceLayout,
  Connections,
  CallHistory,
  NotificationsPage,
  Profile,
  UserSettings,
} from "./pages/Workspace";
const Chats = lazy(() =>
  import("./pages/Chats").then((module) => ({ default: module.Chats })),
);
const AdminLayout = lazy(() =>
  import("./pages/Admin").then((module) => ({ default: module.AdminLayout })),
);
const AdminOverview = lazy(() =>
  import("./pages/Admin").then((module) => ({ default: module.AdminOverview })),
);
const AdminModule = lazy(() =>
  import("./pages/Admin").then((module) => ({ default: module.AdminModule })),
);
import {
  clearSession,
  isPwaStandalone,
  lastRefreshAt,
  profile,
  refresh,
  session,
  socket,
  toast,
  request,
  emit,
  store,
  settings as updateSettings,
} from "./store";
import {
  hasActivePushSubscription,
  isBrowserNotificationsEnabled,
  showLocalNotification,
  syncPushSubscription,
} from "./services/push";

function Protected({ admin = false }) {
  const { ready, user } = useSelector((state) => state);
  if (!ready) return <Busy />;
  if (!user && !navigator.onLine) return <Navigate to="/offline" replace />;
  if (!user) return <Navigate to="/login" replace />;
  if (admin && user.role !== "admin") return <Navigate to="/denied" replace />;
  return <Outlet />;
}
function ServiceWorker() {
  const regRef = useRef(null);
  const lastCheckRef = useRef(0);
  const [hasWaiting, setHasWaiting] = useState(false);
  const [updating, setUpdating] = useState(false);
  const {
    needRefresh: [needRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_url, reg) {
      if (!reg) return;
      regRef.current = reg;
      if (reg.waiting) {
        setHasWaiting(true);
        window.dispatchEvent(new Event("kit-sw-waiting"));
      }
      reg.addEventListener("updatefound", () => {
        const worker = reg.installing;
        if (!worker) return;
        worker.addEventListener("statechange", () => {
          if (
            worker.state === "installed" &&
            navigator.serviceWorker?.controller
          ) {
            setHasWaiting(true);
            window.dispatchEvent(new Event("kit-sw-waiting"));
          }
        });
      });
    },
  });
  const [online, setOnline] = useState(navigator.onLine);
  const [dismissed, setDismissed] = useState(false);
  const [pwa, setPwa] = useState(isPwaStandalone);
  const hasUpdate = needRefresh || hasWaiting;

  const applyUpdate = async () => {
    if (updating) return;
    setUpdating(true);
    let timer;
    const onControllerChange = () => {
      clearTimeout(timer);
      window.location.reload();
    };
    navigator.serviceWorker?.addEventListener?.(
      "controllerchange",
      onControllerChange,
      { once: true },
    );
    try {
      const reg =
        regRef.current || (await navigator.serviceWorker?.getRegistration?.());
      if (reg?.waiting) reg.waiting.postMessage({ type: "SKIP_WAITING" });
      await updateServiceWorker(true);
    } catch {
      window.location.reload();
    }
    timer = setTimeout(() => {
      window.location.reload();
    }, 1800);
  };

  useEffect(() => {
    const change = () => setOnline(navigator.onLine);
    const mode = window.matchMedia("(display-mode: standalone)");
    const modeChange = () => setPwa(isPwaStandalone());
    const showPrompt = () => {
      setDismissed(false);
      setHasWaiting(true);
    };
    const applyFromSettings = () => {
      applyUpdate();
    };
    window.addEventListener("online", change);
    window.addEventListener("offline", change);
    mode.addEventListener("change", modeChange);
    window.addEventListener("kit-sw-prompt", showPrompt);
    window.addEventListener("kit-sw-apply", applyFromSettings);
    return () => {
      window.removeEventListener("online", change);
      window.removeEventListener("offline", change);
      mode.removeEventListener("change", modeChange);
      window.removeEventListener("kit-sw-prompt", showPrompt);
      window.removeEventListener("kit-sw-apply", applyFromSettings);
    };
  }, [updating, updateServiceWorker]);

  useEffect(() => {
    const check = () => {
      if (
        !navigator.onLine ||
        document.visibilityState !== "visible" ||
        Date.now() - lastCheckRef.current < 60_000
      )
        return;
      lastCheckRef.current = Date.now();
      regRef.current?.update?.().catch(() => {});
    };
    const timer = setInterval(check, 15 * 60_000);
    document.addEventListener("visibilitychange", check);
    window.addEventListener("focus", check);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("focus", check);
    };
  }, []);
  useEffect(() => {
    document.documentElement.classList.toggle("is-pwa", pwa);
    const viewport = document.querySelector('meta[name="viewport"]');
    if (viewport) {
      viewport.setAttribute(
        "content",
        pwa
          ? "width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover, interactive-widget=resizes-content"
          : "width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content",
      );
    }
    const syncAppHeight = () => {
      const vv = window.visualViewport;
      const height = Math.round(vv?.height || window.innerHeight);
      document.documentElement.style.setProperty("--app-height", `${height}px`);
      if (vv?.offsetTop) window.scrollTo(0, 0);
    };
    syncAppHeight();
    window.addEventListener("resize", syncAppHeight);
    window.visualViewport?.addEventListener("resize", syncAppHeight);
    window.visualViewport?.addEventListener("scroll", syncAppHeight);
    if (!pwa) {
      return () => {
        window.removeEventListener("resize", syncAppHeight);
        window.visualViewport?.removeEventListener("resize", syncAppHeight);
        window.visualViewport?.removeEventListener("scroll", syncAppHeight);
      };
    }
    const isEditable = (target) =>
      Boolean(target?.closest?.("input, textarea, [contenteditable='true']"));
    const blockCopySelect = (event) => {
      if (!isEditable(event.target)) event.preventDefault();
    };
    const blockWheelZoom = (event) => {
      if (event.ctrlKey || event.metaKey) event.preventDefault();
    };
    const blockPinchZoom = (event) => {
      if (event.touches?.length > 1) event.preventDefault();
    };
    const blockGesture = (event) => event.preventDefault();
    const blockShortcut = (event) => {
      const key = event.key?.toLowerCase();
      const mod = event.ctrlKey || event.metaKey;
      if (mod && ["+", "=", "-", "_", "0"].includes(key)) {
        event.preventDefault();
        return;
      }
      if (
        key === "f12" ||
        (mod && event.shiftKey && ["i", "j", "c"].includes(key)) ||
        (mod && key === "u") ||
        (mod && key === "c" && !isEditable(event.target))
      ) {
        event.preventDefault();
      }
    };
    document.addEventListener("selectstart", blockCopySelect);
    document.addEventListener("copy", blockCopySelect);
    document.addEventListener("cut", blockCopySelect);
    document.addEventListener("contextmenu", blockCopySelect);
    document.addEventListener("keydown", blockShortcut);
    document.addEventListener("wheel", blockWheelZoom, { passive: false });
    document.addEventListener("touchmove", blockPinchZoom, { passive: false });
    document.addEventListener("gesturestart", blockGesture, { passive: false });
    document.addEventListener("gesturechange", blockGesture, { passive: false });
    return () => {
      window.removeEventListener("resize", syncAppHeight);
      window.visualViewport?.removeEventListener("resize", syncAppHeight);
      window.visualViewport?.removeEventListener("scroll", syncAppHeight);
      document.removeEventListener("selectstart", blockCopySelect);
      document.removeEventListener("copy", blockCopySelect);
      document.removeEventListener("cut", blockCopySelect);
      document.removeEventListener("contextmenu", blockCopySelect);
      document.removeEventListener("keydown", blockShortcut);
      document.removeEventListener("wheel", blockWheelZoom);
      document.removeEventListener("touchmove", blockPinchZoom);
      document.removeEventListener("gesturestart", blockGesture);
      document.removeEventListener("gesturechange", blockGesture);
    };
  }, [pwa]);
  useEffect(() => {
    if (hasUpdate) setDismissed(false);
  }, [hasUpdate]);
  useEffect(() => {
    if (hasUpdate && !pwa) applyUpdate();
  }, [hasUpdate, pwa]);
  return (
    <>
      {!online && (
        <div className="network-status" role="status">
          You’re offline. Messaging and calling need an internet connection.
        </div>
      )}
      {pwa && hasUpdate && !dismissed && (
        <div className="dynamic-island dynamic-island-update" role="status">
          <span className="dynamic-island-icon" aria-hidden="true">
            <RefreshCw size={15} className={updating ? "kit-spin" : ""} />
          </span>
          <span className="dynamic-island-copy">
            <strong>App update ready</strong>
            <small>
              {updating
                ? "Installing latest version…"
                : "Tap Update for the latest version"}
            </small>
          </span>
          <button
            type="button"
            className="dynamic-island-action"
            disabled={updating}
            onClick={applyUpdate}
          >
            {updating ? "Updating…" : "Update"}
          </button>
          <button
            type="button"
            className="dynamic-island-close"
            disabled={updating}
            onClick={() => setDismissed(true)}
            aria-label="Dismiss update notice"
          >
            <X size={14} />
          </button>
        </div>
      )}
    </>
  );
}
function Runtime() {
  const dispatch = useDispatch();
  const token = useSelector((state) => state.token);
  const user = useSelector((state) => state.user);
  const settings = useSelector((state) => state.settings);
  const audio = useRef(null);
  const location = useLocation();
  const locationPath = useRef(location.pathname);
  locationPath.current = location.pathname;
  useEffect(() => {
    refresh().catch(() => {});
    request("get", "/public/settings")
      .then((value) => dispatch(updateSettings(value)))
      .catch(() => {});
  }, []);
  useEffect(() => {
    if (user?._id && isBrowserNotificationsEnabled()) {
      syncPushSubscription(false).catch(() => {});
    }
  }, [user?._id]);
  useEffect(() => {
    const unlock = () => {
      if (!user || !window.AudioContext) return;
      audio.current ||= new AudioContext();
      if (audio.current.state === "suspended")
        audio.current.resume().catch(() => {});
    };
    document.addEventListener("pointerdown", unlock);
    return () => {
      document.removeEventListener("pointerdown", unlock);
      audio.current?.close().catch(() => {});
      audio.current = null;
    };
  }, [user?._id]);
  useEffect(() => {
    if (!token) {
      socket.disconnect();
      return;
    }
    if (socket.connected) socket.emit("auth:refresh", { token });
    else socket.connect();
    const timer = setInterval(
      () => refresh().catch(() => {}),
      (isPwaStandalone() ? 4 * 60 : 8) * 60000,
    );
    return () => clearInterval(timer);
  }, [token]);
  useEffect(() => {
    const reconnectIfReady = () => {
      const state = store.getState();
      if (!navigator.onLine || !state.user) return;
      if (!state.token || Date.now() - lastRefreshAt() > 4 * 60_000) {
        refresh()
          .then((data) => {
            if (data?.accessToken && !socket.connected) socket.connect();
          })
          .catch(() => {});
        return;
      }
      if (!socket.connected) socket.connect();
    };
    window.addEventListener("online", reconnectIfReady);
    window.addEventListener("focus", reconnectIfReady);
    document.addEventListener("visibilitychange", reconnectIfReady);
    return () => {
      window.removeEventListener("online", reconnectIfReady);
      window.removeEventListener("focus", reconnectIfReady);
      document.removeEventListener("visibilitychange", reconnectIfReady);
      socket.disconnect();
    };
  }, []);
  useEffect(() => {
    const changed = (value) => dispatch(profile(value));
    const revoked = () => {
      clearSession();
      dispatch(toast("Your session was revoked"));
    };
    const error = (error) => {
      if (error.message === "Unauthorized")
        refresh()
          .then((data) => {
            if (data?.accessToken && !socket.connected) socket.connect();
          })
          .catch(() => {});
    };
    const disconnected = (reason) => {
      if (reason === "io server disconnect" && store.getState().token)
        refresh()
          .then((data) => {
            if (data?.accessToken && !socket.connected) socket.connect();
          })
          .catch(() => {});
    };
    const notify = (notice) => {
      if (notice.kind === "calls") return;
      if (
        !document.hidden &&
        notice.link &&
        locationPath.current === notice.link
      )
        return;
      if (document.hidden && !hasActivePushSubscription()) {
        showLocalNotification(notice.title, {
          body: notice.body,
          tag: notice.link || "kit-notice",
          renotify: true,
          data: { link: notice.link || "/app/chats" },
        });
      }
      dispatch(
        toast({
          title: notice.title,
          body: notice.body,
          link: notice.link,
          kind: notice.kind,
        }),
      );
      const context = audio.current;
      if (
        store.getState().user?.notifications?.sounds &&
        context?.state === "running"
      ) {
        const tone = context.createOscillator();
        const volume = context.createGain();
        tone.frequency.value = 660;
        volume.gain.setValueAtTime(0.035, context.currentTime);
        volume.gain.exponentialRampToValueAtTime(
          0.001,
          context.currentTime + 0.18,
        );
        tone.connect(volume).connect(context.destination);
        tone.start();
        tone.stop(context.currentTime + 0.19);
      }
    };
    const delivered = (message) => {
      if (message.sender?._id !== user?._id)
        emit("message:delivered", { id: message._id }).catch(() => {});
    };
    const pending = (messages, acknowledge) => {
      if (Array.isArray(messages) && typeof acknowledge === "function")
        acknowledge(true);
    };
    socket.on("profile", changed);
    socket.on("session:revoked", revoked);
    socket.on("connect_error", error);
    socket.on("disconnect", disconnected);
    socket.on("notification", notify);
    if (user) socket.on("message", delivered);
    if (user) socket.on("message:pending", pending);
    return () => {
      socket.off("profile", changed);
      socket.off("session:revoked", revoked);
      socket.off("connect_error", error);
      socket.off("disconnect", disconnected);
      socket.off("notification", notify);
      socket.off("message", delivered);
      socket.off("message:pending", pending);
    };
  }, [user?._id]);
  useEffect(() => {
    const titles = {
      "/": "Stay close, no matter the distance",
      "/features": "Features",
      "/about": "About us",
      "/security": "Security & privacy",
      "/contact": "Contact us",
      "/help": "Help center",
      "/status": "System status",
      "/install": "Install application",
      "/login": "Login",
      "/register": "Create account",
      "/privacy": "Privacy policy",
      "/terms": "Terms and conditions",
    };
    const name =
      settings.brand?.name &&
      settings.brand.name !== "Keep in Touch" &&
      settings.brand.name !== "Kint"
        ? settings.brand.name
        : "Kit";
    const page = location.pathname.startsWith("/app/chats")
      ? "Messages"
      : location.pathname
          .split("/")
          .filter(Boolean)
          .at(-1)
          ?.replaceAll("-", " ");
    document.title = `${(location.pathname === "/" && settings.metadata?.title) || titles[location.pathname] || page || "Home"} | ${name}`;
    const description =
      settings.metadata?.description ||
      `${name} brings your conversations, calls and the people you care about together.`;
    for (const [attribute, key, content] of [
      ["name", "description", description],
      ["property", "og:title", document.title],
      ["property", "og:description", description],
      ["property", "og:url", window.location.origin + location.pathname],
      ["property", "og:type", "website"],
    ]) {
      let node = document.querySelector(`meta[${attribute}="${key}"]`);
      if (!node) {
        node = document.createElement("meta");
        node.setAttribute(attribute, key);
        document.head.append(node);
      }
      node.content = content;
    }
    let canonical = document.querySelector('link[rel="canonical"]');
    if (!canonical) {
      canonical = document.createElement("link");
      canonical.rel = "canonical";
      document.head.append(canonical);
    }
    canonical.href = window.location.origin + location.pathname;
    document.querySelector('link[rel="icon"]').href =
      settings.brand?.favicon || "/mark.svg";
    let robots = document.querySelector('meta[name="robots"]');
    if (!robots) {
      robots = document.createElement("meta");
      robots.name = "robots";
      document.head.append(robots);
    }
    robots.content =
      /^\/(app|admin|login|register|verify|forgot|reset|invite)/.test(
        location.pathname,
      )
        ? "noindex, nofollow"
        : "index, follow";
    if (location.hash)
      requestAnimationFrame(() =>
        document.querySelector(location.hash)?.scrollIntoView(),
      );
    else window.scrollTo(0, 0);
  }, [location.pathname, location.hash, settings]);
  return null;
}
export default function App() {
  const location = useLocation();
  const user = useSelector((state) => state.user);
  const maintenance = useSelector((state) => state.settings.maintenance);
  return (
    <MotionConfig reducedMotion="user">
      <Runtime />
      <ThemeManager />
      <Toast />
      <ServiceWorker />
      <CallsProvider>
        {maintenance?.enabled &&
          user?.role !== "admin" &&
          location.pathname.startsWith("/app") && (
            <Navigate to="/maintenance" replace />
          )}
        <Suspense fallback={<Busy />}>
          <Routes>
            <Route element={<PublicLayout />}>
              <Route index element={<Home />} />
              <Route path="features" element={<Features />} />
              <Route path="about" element={<About />} />
              <Route path="security" element={<Security />} />
              <Route path="help" element={<Help />} />
              <Route path="contact" element={<Contact />} />
              <Route path="install" element={<Install />} />
              <Route path="status" element={<Status />} />
              <Route path="u/:username" element={<PublicProfile />} />
              {["privacy", "terms", "guidelines", "cookies", "deletion"].map(
                (slug) => (
                  <Route
                    key={slug}
                    path={slug}
                    element={<PolicyPage slug={slug} />}
                  />
                ),
              )}
            </Route>
            {["login", "register", "verify", "forgot", "reset"].map((mode) => (
              <Route
                key={mode}
                path={mode}
                element={<AuthPage mode={mode} />}
              />
            ))}
            <Route path="invite/:token" element={<Invite />} />
            <Route element={<Protected />}>
              <Route path="app" element={<WorkspaceLayout />}>
                <Route index element={<Navigate to="chats" replace />} />
                <Route path="chats" element={<Chats />} />
                <Route path="chats/:id" element={<Chats />} />
                <Route path="groups" element={<Chats groupsOnly />} />
                <Route path="connections" element={<Connections />} />
                <Route path="calls" element={<CallHistory />} />
                <Route path="notifications" element={<NotificationsPage />} />
                <Route path="settings" element={<UserSettings />} />
                <Route path="profile" element={<Profile />} />
              </Route>
            </Route>
            <Route element={<Protected admin />}>
              <Route path="admin" element={<AdminLayout />}>
                <Route index element={<Navigate to="overview" replace />} />
                <Route path="overview" element={<AdminOverview />} />
                <Route path="profile" element={<Profile />} />
                <Route
                  path=":module"
                  element={<AdminModule key={location.pathname} />}
                />
              </Route>
            </Route>
            <Route
              path="denied"
              element={
                <SystemPage
                  title="Access denied"
                  message="Your account does not have permission to view this page."
                />
              }
            />
            <Route
              path="maintenance"
              element={
                <SystemPage
                  title="Maintenance"
                  message={
                    maintenance?.message ||
                    "Keep in Touch is undergoing scheduled maintenance."
                  }
                />
              }
            />
            <Route
              path="restricted"
              element={
                <SystemPage
                  title="Account restricted"
                  message="Contact support for help with your account."
                />
              }
            />
            <Route
              path="error"
              element={
                <SystemPage
                  title="Something went wrong"
                  message="Please try again shortly."
                />
              }
            />
            <Route
              path="offline"
              element={
                <SystemPage
                  title="You're offline"
                  message="Reconnect to the internet to resume conversations."
                />
              }
            />
            <Route path="*" element={<SystemPage />} />
          </Routes>
        </Suspense>
      </CallsProvider>
    </MotionConfig>
  );
}
