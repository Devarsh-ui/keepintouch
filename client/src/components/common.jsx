import React, { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useDispatch, useSelector } from "react-redux";
import {
  Bell,
  Check,
  Moon,
  Monitor,
  Sun,
  X,
  MessageCircle,
  Download,
  LoaderCircle,
} from "lucide-react";
import { api, profile, theme, showError, toast } from "../store";

export function Brand({ small = false, link = true }) {
  const brand = useSelector((state) => state.settings.brand);
  const content = (
    <>
      <img src={brand?.logo || "/mark.svg"} alt="" />
      {!small &&
        (brand?.name && brand.name !== "Keep in Touch" ? (
          <span>{brand.name}</span>
        ) : (
          <span>
            Keep<span className="brand-accent"> in Touch</span>
          </span>
        ))}
    </>
  );
  if (!link)
    return (
      <div
        className="brand brand-static"
        aria-label={brand?.name || "Keep in Touch"}
      >
        {content}
      </div>
    );
  return (
    <Link className="brand" to="/" aria-label={brand?.name || "Keep in Touch"}>
      {content}
    </Link>
  );
}
export function ThemeSelect() {
  const value = useSelector((state) => state.theme);
  const user = useSelector((state) => state.user);
  const dispatch = useDispatch();
  async function change(next) {
    dispatch(theme(next));
    if (user)
      try {
        const { data } = await api.patch("/users/me", { theme: next });
        dispatch(profile(data));
      } catch (error) {
        showError(error);
      }
  }
  return (
    <div className="theme-select" aria-label="Color theme">
      {[
        ["light", Sun],
        ["dark", Moon],
        ["system", Monitor],
      ].map(([key, Icon]) => (
        <button
          key={key}
          type="button"
          className={value === key ? "selected" : ""}
          aria-pressed={value === key}
          title={key === "system" ? "System default" : `${key} mode`}
          aria-label={`${key} theme`}
          onClick={() => change(key)}
        >
          <Icon size={16} />
        </button>
      ))}
    </div>
  );
}
export function ThemeManager() {
  const value = useSelector((state) => state.theme);
  useEffect(() => {
    const media = matchMedia("(prefers-color-scheme: dark)");
    const apply = () => {
      const dark = value === "dark" || (value === "system" && media.matches);
      document.documentElement.dataset.bsTheme = dark ? "dark" : "light";
      document.querySelector('meta[name="theme-color"]').content = dark
        ? "#151521"
        : "#f6f5f2";
    };
    localStorage.setItem("kit-theme", value);
    apply();
    media.addEventListener("change", apply);
    return () => media.removeEventListener("change", apply);
  }, [value]);
  return null;
}
export function Toast() {
  const message = useSelector((state) => state.toast);
  const dispatch = useDispatch();
  const navigate = useNavigate();
  useEffect(() => {
    if (!message) return;
    const id = setTimeout(() => dispatch(toast(null)), 4500);
    return () => clearTimeout(id);
  }, [message, dispatch]);
  if (!message) return null;
  if (message.link) {
    return (
      <div className="dynamic-island" role="status">
        <button
          type="button"
          className="dynamic-island-main"
          onClick={() => {
            const target = message.link;
            dispatch(toast(null));
            navigate(target);
          }}
        >
          <span className="dynamic-island-icon" aria-hidden="true">
            <Bell size={15} />
          </span>
          <span className="dynamic-island-copy">
            <strong>{message.title}</strong>
            {message.body && <small>{message.body}</small>}
          </span>
        </button>
        <button
          type="button"
          className="dynamic-island-close"
          onClick={() => dispatch(toast(null))}
          aria-label="Dismiss"
        >
          <X size={15} />
        </button>
      </div>
    );
  }
  return (
    <div className="app-toast" role="status">
      <span>{message.title}</span>
      <button
        className="icon-button"
        onClick={() => dispatch(toast(null))}
        aria-label="Dismiss"
      >
        <X size={16} />
      </button>
    </div>
  );
}
export function Avatar({ person, size = 44 }) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    let current = true;
    if (person?.avatar)
      api
        .get(`/media/${person.avatar}`)
        .then(({ data }) => {
          if (current) setUrl(data.url);
        })
        .catch(() => {});
    else setUrl("");
    return () => {
      current = false;
    };
  }, [person?.avatar]);
  const name = person?.name || "Conversation";
  return (
    <span
      className="avatar"
      style={{ width: size, height: size, fontSize: size * 0.34 }}
    >
      {url ? (
        <img src={url} alt="" />
      ) : (
        name
          .trim()
          .split(/\s+/)
          .slice(0, 2)
          .map((word) => word[0])
          .join("")
          .toUpperCase()
      )}
    </span>
  );
}
export function Empty({ title, children, Icon = MessageCircle }) {
  return (
    <div className="empty-state">
      <div className="empty-icon">
        <Icon size={32} />
      </div>
      <h3>{title}</h3>
      <p>{children}</p>
    </div>
  );
}
export function Busy({ label = "Loading" }) {
  return (
    <div role="status" className="loading">
      <LoaderCircle className="spin" size={22} />
      {label}
    </div>
  );
}
export function Field({ label, children, ...props }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children || <input className="form-control" {...props} />}
    </label>
  );
}
export function Modal({ title, children, close }) {
  useEffect(() => {
    const handle = (event) => {
      if (event.key === "Escape") close();
    };
    document.addEventListener("keydown", handle);
    return () => document.removeEventListener("keydown", handle);
  }, [close]);
  return (
    <div
      className="modal-backdrop-kit"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) close();
      }}
    >
      <section
        className="kit-modal"
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <header>
          <h3>{title}</h3>
          <button className="icon-button" aria-label="Close" onClick={close}>
            <X size={20} />
          </button>
        </header>
        {children}
      </section>
    </div>
  );
}
let installEvent;
let installedThisSession = false;
const standalone = () => window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  installEvent = event;
  window.dispatchEvent(new Event("kit-install"));
});
window.addEventListener("appinstalled", () => {
  installedThisSession = true;
  installEvent = null;
  window.dispatchEvent(new Event("kit-install"));
});
export function useInstalledApp() {
  const [installed, setInstalled] = useState(
    () => standalone() || installedThisSession,
  );
  useEffect(() => {
    const mode = window.matchMedia("(display-mode: standalone)");
    const update = () => setInstalled(standalone() || installedThisSession);
    window.addEventListener("kit-install", update);
    mode.addEventListener("change", update);
    return () => {
      window.removeEventListener("kit-install", update);
      mode.removeEventListener("change", update);
    };
  }, []);
  return installed;
}
export function InstallButton({ instructions = false, compact = false, className = "" }) {
  const [available, setAvailable] = useState(Boolean(installEvent));
  const installed = useInstalledApp();
  useEffect(() => {
    const update = () => setAvailable(Boolean(installEvent));
    window.addEventListener("kit-install", update);
    return () => window.removeEventListener("kit-install", update);
  }, []);
  const classes = compact ? `install-compact ${className}` : `btn btn-outline install-app-button ${className}`;
  const label = compact ? "Install" : "Install app";
  const iconSize = compact ? 14 : 16;
  if (installed) return instructions ? <p className="success-text">Keep in Touch is installed.</p> : null;
  return available ? (
    <button
      type="button" className={classes} aria-label="Install Keep in Touch" title="Install app"
      onClick={async () => {
        const event = installEvent;
        if (!event) return;
        installEvent = null;
        window.dispatchEvent(new Event("kit-install"));
        try {
          await event.prompt();
          const result = await event.userChoice;
          if (result?.outcome === "accepted") { installedThisSession = true; window.dispatchEvent(new Event("kit-install")); }
        } catch { showError(new Error("Open the browser menu to install Keep in Touch.")); }
      }}
    >
      <Download size={iconSize} /> <span>{label}</span>
    </button>
  ) : instructions ? (
    <p className="muted">
      Use the installation instructions for your device below.
    </p>
  ) : (
    <Link className={classes} to="/install" aria-label="Install Keep in Touch" title="Install app">
      <Download size={iconSize} /> <span>{label}</span>
    </Link>
  );
}
export const dateText = (value) =>
  value
    ? new Date(value).toLocaleString([], {
        dateStyle: "medium",
        timeStyle: "short",
      })
    : "—";
