import React, { useState } from "react";
import {
  Link,
  NavLink,
  Outlet,
  useNavigate,
  useParams,
} from "react-router-dom";
import { useSelector } from "react-redux";
import {
  Activity,
  BarChart3,
  BookOpen,
  Database,
  FileText,
  Flag,
  Globe2,
  HardDrive,
  LayoutDashboard,
  LogOut,
  Mail,
  MessageCircle,
  Search,
  Settings,
  ShieldCheck,
  Trash2,
  Upload,
  Users,
  UserRound,
  Megaphone,
  Plus,
  X,
} from "lucide-react";
import {
  Brand,
  Avatar,
  Busy,
  Field,
  Modal,
  ThemeSelect,
  dateText,
} from "../components/common";
import { useData, action } from "../hooks/useData";
import {
  clearSession,
  request,
  showError,
  store,
  toast,
  settings as updateSettings,
} from "../store";

const modules = [
  ["overview", "Overview", LayoutDashboard],
  ["users", "Users", Users],
  ["groups", "Groups", MessageCircle],
  ["reports", "Reports", Flag],
  ["media", "Media & storage", HardDrive],
  ["emails", "Email activity", Mail],
  ["inquiries", "Contact inquiries", Mail],
  ["articles", "Help center", BookOpen],
  ["policies", "Legal pages", FileText],
  ["incidents", "System status", Activity],
  ["settings", "Platform settings", Settings],
  ["audit", "Audit logs", ShieldCheck],
];
export function AdminLayout() {
  const user = useSelector((state) => state.user);
  const navigate = useNavigate();
  return (
    <div className="admin-layout">
      <aside className="admin-sidebar">
        <Brand link={false} />
        <p>Administration</p>
        <nav>
          {modules.map(([url, label, Icon]) => (
            <NavLink key={url} to={`/admin/${url}`}>
              <Icon size={19} />
              {label}
            </NavLink>
          ))}
        </nav>
        <Link to="/admin/profile" className="admin-profile">
          <Avatar person={user} />
          <div>
            <strong>{user.name}</strong>
            <small>Super administrator</small>
          </div>
        </Link>
        <button
          className="btn btn-outline"
          onClick={() =>
            request("post", "/auth/logout")
              .then(() => {
                clearSession();
                navigate("/");
              })
              .catch(showError)
          }
        >
          <LogOut size={16} /> Log out
        </button>
      </aside>
      <main className="admin-main">
        <header className="admin-header">
          <span>
            <ShieldCheck size={18} /> Admin console
          </span>
          <ThemeSelect />
          <Link to="/app/chats">Open workspace ↗</Link>
        </header>
        <Outlet />
      </main>
    </div>
  );
}
function Chart({ title, rows, field = "count" }) {
  const maximum = Math.max(1, ...(rows || []).map((row) => row[field]));
  return (
    <article className="workspace-card chart">
      <h3>{title}</h3>
      {rows?.length ? (
        <div className="chart-rows">
          {rows.map((row) => (
            <div key={row._id}>
              <span>{row._id}</span>
              <div className="chart-track">
                <span style={{ width: `${(row[field] / maximum) * 100}%` }} />
              </div>
              <strong>
                {field === "bytes"
                  ? (row[field] / 1048576).toFixed(1) + " MB"
                  : row[field]}
              </strong>
            </div>
          ))}
        </div>
      ) : (
        <p className="muted">No recorded activity.</p>
      )}
    </article>
  );
}
export function AdminOverview() {
  const { data, loading, error } = useData("/admin/overview", {});
  const metrics = [
    ["users", "Registered users"],
    ["verified", "Verified users"],
    ["pendingVerification", "Pending verification"],
    ["active", "Recently active"],
    ["suspended", "Suspended"],
    ["banned", "Banned"],
    ["conversations", "Conversations"],
    ["groups", "Groups"],
    ["messages", "Messages"],
    ["voice", "Voice calls"],
    ["video", "Video calls"],
    ["reports", "Reports"],
    ["pendingReports", "Pending reports"],
    ["files", "Uploaded files"],
    ["failedUploads", "Failed uploads"],
    ["bytes", "Storage (MB)"],
  ];
  return (
    <div className="admin-page">
      <div className="section-heading">
        <div>
          <h1>Platform overview</h1>
          <p>Activity and health across Keep in Touch.</p>
        </div>
      </div>
      {loading ? (
        <Busy />
      ) : error ? (
        <p className="form-error">{error}</p>
      ) : (
        <>
          <div className="metrics-grid">
            {metrics.map(([key, label]) => (
              <article key={key} className="metric">
                <span>{label}</span>
                <strong>
                  {key === "bytes"
                    ? (data[key] / 1048576).toFixed(2)
                    : data[key]?.toLocaleString()}
                </strong>
              </article>
            ))}
          </div>
          <div className="charts-grid">
            <Chart title="User registrations" rows={data.registrations} />
            <Chart title="Daily activity" rows={data.activity} />
            <Chart title="Messages" rows={data.messageActivity} />
            <Chart title="Calls" rows={data.callActivity} />
            <Chart
              title="Storage distribution"
              rows={data.storage}
              field="bytes"
            />
          </div>
        </>
      )}
    </div>
  );
}
const fields = {
  users: ["name", "username", "email", "status", "emailVerified", "createdAt"],
  groups: ["name", "creator", "members", "reports", "restricted", "createdAt"],
  reports: ["reason", "reporter", "target", "status", "createdAt"],
  media: ["filename", "resourceType", "category", "bytes", "createdAt"],
  emails: ["type", "recipient", "status", "providerId", "createdAt"],
  inquiries: ["name", "email", "subject", "category", "status", "createdAt"],
  articles: ["title", "category", "published", "order"],
  policies: ["title", "slug", "version", "effectiveAt"],
  incidents: ["service", "title", "status", "updatedAt"],
  audit: ["action", "actor", "target", "reason", "createdAt"],
  settings: ["key", "value"],
};
const labels = {
  createdAt: "Created",
  updatedAt: "Updated",
  emailVerified: "Verified",
  resourceType: "Type",
  providerId: "Provider ID",
  effectiveAt: "Effective date",
};
const format = (key, value) =>
  value == null
    ? "—"
    : typeof value === "boolean"
      ? value
        ? "Yes"
        : "No"
      : key.endsWith("At")
        ? dateText(value)
        : typeof value === "object"
          ? JSON.stringify(value)
          : String(value);
const editTypes = new Set(["articles", "policies", "incidents", "settings"]);
const settingDefaults = {
  brand: {
    name: "Keep in Touch",
    tagline: "Stay close, no matter the distance.",
    support: "",
    logo: "",
    favicon: "",
  },
  home: {
    headline: "Life feels better when we stay close.",
    description:
      "Share moments, start conversations and be there for the people who matter.",
    callToAction: "Don't let distance get in the way.",
  },
  features: {
    title: "A better way to keep in touch",
    description: "Explore our communication tools.",
  },
  about: {
    description: "Keep in Touch is an independent communication platform.",
    mission: "Make meaningful communication accessible.",
    vision: "A connected world.",
    future: "Keep building on a dependable communication foundation.",
  },
  footer: "",
  faq: [
    {
      question: "How can I invite a friend?",
      answer: "Open Connections to generate your invitation.",
    },
  ],
  announcement: "",
  metadata: {
    title: "Stay close, no matter the distance",
    description: "Stay close, no matter the distance.",
  },
  maintenance: { enabled: false, message: "" },
  registration: true,
  calling: true,
  invitation: true,
  reporting: true,
  uploads: {
    maxMB: 50,
    types: [
      "jpg",
      "jpeg",
      "png",
      "webp",
      "gif",
      "mp4",
      "webm",
      "mp3",
      "wav",
      "ogg",
      "opus",
      "m4a",
      "pdf",
      "docx",
      "xlsx",
      "pptx",
      "txt",
    ],
  },
};
function PlatformSettings() {
  const settingsData = useData("/admin/settings", {});
  const [form, setForm] = useState(null);
  const [saving, setSaving] = useState("");
  const [uploadingAsset, setUploadingAsset] = useState("");
  const merged = {
    ...settingDefaults,
    ...settingsData.data,
    brand: { ...settingDefaults.brand, ...(settingsData.data?.brand || {}) },
    home: { ...settingDefaults.home, ...(settingsData.data?.home || {}) },
    features: {
      ...settingDefaults.features,
      ...(settingsData.data?.features || {}),
    },
    about: { ...settingDefaults.about, ...(settingsData.data?.about || {}) },
    metadata: {
      ...settingDefaults.metadata,
      ...(settingsData.data?.metadata || {}),
    },
    maintenance: {
      ...settingDefaults.maintenance,
      ...(settingsData.data?.maintenance || {}),
    },
    uploads: {
      ...settingDefaults.uploads,
      ...(settingsData.data?.uploads || {}),
    },
    faq: Array.isArray(settingsData.data?.faq)
      ? settingsData.data.faq
      : settingDefaults.faq,
  };
  const state = form || merged;
  const setSection = (key, patch) =>
    setForm((old) => ({
      ...(old || merged),
      [key]:
        typeof patch === "object" && patch !== null && !Array.isArray(patch)
          ? { ...(old || merged)[key], ...patch }
          : patch,
    }));
  async function saveKey(key, overrideValue) {
    setSaving(key);
    try {
      const value = overrideValue !== undefined ? overrideValue : state[key];
      await request("put", `/admin/settings/${key}`, { value });
      store.dispatch(updateSettings(await request("get", "/public/settings")));
      await settingsData.reload();
      setForm(null);
      store.dispatch(toast(`Saved ${key} settings`));
    } catch (err) {
      showError(err);
    } finally {
      setSaving("");
    }
  }
  async function uploadBrandAsset(kind, file) {
    if (!file) return;
    setUploadingAsset(kind);
    try {
      const body = new FormData();
      body.append("kind", kind);
      body.append("file", file);
      const res = await request("post", "/admin/brand/asset", body);
      setSection("brand", res.brand);
      store.dispatch(updateSettings(await request("get", "/public/settings")));
      await settingsData.reload();
      store.dispatch(toast(`Updated ${kind}`));
    } catch (err) {
      showError(err);
    } finally {
      setUploadingAsset("");
    }
  }
  if (settingsData.loading && !Object.keys(settingsData.data || {}).length)
    return <Busy />;
  return (
    <div className="admin-page">
      <header className="section-heading">
        <div>
          <h1>Platform & website settings</h1>
          <p>
            Customize your brand, logo, maintenance mode, homepage copy, and
            platform controls.
          </p>
        </div>
      </header>
      <div className="admin-settings-grid">
        <section className="workspace-card">
          <h2>Brand & logo</h2>
          <div className="brand-asset-row">
            <div className="brand-preview-box">
              <img src={state.brand.logo || "/mark.svg"} alt="Brand logo" />
            </div>
            <div className="flex-grow-1">
              <strong>Website logo</strong>
              <p className="muted mb-2">PNG, JPG, WebP, or GIF (max 2 MB).</p>
              <div className="button-row mt-0">
                <label className="btn btn-outline btn-sm">
                  <Upload size={14} />{" "}
                  {uploadingAsset === "logo" ? "Uploading…" : "Upload logo"}
                  <input
                    type="file"
                    hidden
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    disabled={Boolean(uploadingAsset)}
                    onChange={(event) => {
                      uploadBrandAsset("logo", event.target.files[0]);
                      event.target.value = "";
                    }}
                  />
                </label>
                {state.brand.logo && (
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    onClick={() =>
                      saveKey("brand", { ...state.brand, logo: "" })
                    }
                  >
                    Reset default
                  </button>
                )}
              </div>
            </div>
          </div>
          <div className="brand-asset-row">
            <div className="brand-preview-box small">
              <img
                src={state.brand.favicon || "/mark.svg"}
                alt="Brand favicon"
              />
            </div>
            <div className="flex-grow-1">
              <strong>Browser tab favicon</strong>
              <div className="button-row mt-1">
                <label className="btn btn-outline btn-sm">
                  <Upload size={14} />{" "}
                  {uploadingAsset === "favicon"
                    ? "Uploading…"
                    : "Upload favicon"}
                  <input
                    type="file"
                    hidden
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    disabled={Boolean(uploadingAsset)}
                    onChange={(event) => {
                      uploadBrandAsset("favicon", event.target.files[0]);
                      event.target.value = "";
                    }}
                  />
                </label>
                {state.brand.favicon && (
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    onClick={() =>
                      saveKey("brand", { ...state.brand, favicon: "" })
                    }
                  >
                    Reset default
                  </button>
                )}
              </div>
            </div>
          </div>
          <Field
            label="Platform / website name"
            value={state.brand.name}
            onChange={(event) =>
              setSection("brand", { name: event.target.value })
            }
          />
          <Field
            label="Tagline"
            value={state.brand.tagline}
            onChange={(event) =>
              setSection("brand", { tagline: event.target.value })
            }
          />
          <Field
            label="Support email"
            type="email"
            value={state.brand.support}
            onChange={(event) =>
              setSection("brand", { support: event.target.value })
            }
          />
          <Field
            label="Logo image URL (optional)"
            value={state.brand.logo || ""}
            placeholder="/mark.svg or https://..."
            onChange={(event) =>
              setSection("brand", { logo: event.target.value })
            }
          />
          <button
            type="button"
            className="btn btn-primary"
            disabled={saving === "brand"}
            onClick={() => saveKey("brand")}
          >
            {saving === "brand" ? "Saving…" : "Save brand"}
          </button>
        </section>

        <section className="workspace-card">
          <h2>Maintenance & feature switches</h2>
          <label className="setting-row">
            <div>
              <strong>Maintenance mode</strong>
              <p>
                Temporarily lock the workspace for non-admin users and show a
                notice.
              </p>
            </div>
            <span className="form-check form-switch">
              <input
                className="form-check-input"
                type="checkbox"
                role="switch"
                checked={Boolean(state.maintenance.enabled)}
                onChange={(event) =>
                  setSection("maintenance", { enabled: event.target.checked })
                }
              />
            </span>
          </label>
          <Field label="Maintenance notice message">
            <textarea
              className="form-control"
              rows={2}
              value={state.maintenance.message}
              placeholder="Keep in Touch is undergoing scheduled maintenance."
              onChange={(event) =>
                setSection("maintenance", { message: event.target.value })
              }
            />
          </Field>
          <button
            type="button"
            className="btn btn-primary mb-3"
            disabled={saving === "maintenance"}
            onClick={() => saveKey("maintenance")}
          >
            {saving === "maintenance" ? "Saving…" : "Save maintenance"}
          </button>

          {[
            [
              "registration",
              "User registration",
              "Allow new accounts to register.",
            ],
            [
              "calling",
              "Voice & video calling",
              "Allow users to place 1-to-1 calls.",
            ],
            [
              "invitation",
              "Invitation links",
              "Allow creating friend and group invite links.",
            ],
            [
              "reporting",
              "Abuse reporting",
              "Allow users to submit message and user reports.",
            ],
          ].map(([settingKey, label, hint]) => (
            <label className="setting-row" key={settingKey}>
              <div>
                <strong>{label}</strong>
                <p>{hint}</p>
              </div>
              <span className="form-check form-switch">
                <input
                  className="form-check-input"
                  type="checkbox"
                  role="switch"
                  checked={state[settingKey] !== false}
                  disabled={saving === settingKey}
                  onChange={(event) =>
                    saveKey(settingKey, event.target.checked)
                  }
                />
              </span>
            </label>
          ))}
        </section>

        <section className="workspace-card">
          <h2>Announcement banner & SEO</h2>
          <Field label="Public site announcement (leave blank to hide)">
            <textarea
              className="form-control"
              rows={2}
              value={state.announcement || ""}
              onChange={(event) =>
                setSection("announcement", event.target.value)
              }
            />
          </Field>
          <div className="button-row mb-3">
            <button
              type="button"
              className="btn btn-primary"
              disabled={saving === "announcement"}
              onClick={() => saveKey("announcement")}
            >
              {saving === "announcement" ? "Publishing…" : "Save announcement"}
            </button>
            {state.announcement && (
              <button
                type="button"
                className="btn btn-outline"
                onClick={() => saveKey("announcement", "")}
              >
                Clear banner
              </button>
            )}
          </div>
          <Field
            label="Homepage browser title"
            value={state.metadata.title || ""}
            onChange={(event) =>
              setSection("metadata", { title: event.target.value })
            }
          />
          <Field label="SEO meta description">
            <textarea
              className="form-control"
              rows={2}
              value={state.metadata.description || ""}
              onChange={(event) =>
                setSection("metadata", { description: event.target.value })
              }
            />
          </Field>
          <button
            type="button"
            className="btn btn-primary"
            disabled={saving === "metadata"}
            onClick={() => saveKey("metadata")}
          >
            {saving === "metadata" ? "Saving…" : "Save SEO"}
          </button>
        </section>

        <section className="workspace-card">
          <h2>Homepage & public pages</h2>
          <Field
            label="Hero headline"
            value={state.home.headline}
            onChange={(event) =>
              setSection("home", { headline: event.target.value })
            }
          />
          <Field label="Hero description">
            <textarea
              className="form-control"
              rows={2}
              value={state.home.description}
              onChange={(event) =>
                setSection("home", { description: event.target.value })
              }
            />
          </Field>
          <Field
            label="Bottom CTA headline"
            value={state.home.callToAction || ""}
            onChange={(event) =>
              setSection("home", { callToAction: event.target.value })
            }
          />
          <button
            type="button"
            className="btn btn-primary mb-3"
            disabled={saving === "home"}
            onClick={() => saveKey("home")}
          >
            {saving === "home" ? "Saving…" : "Save homepage"}
          </button>
          <Field
            label="Features page title"
            value={state.features.title}
            onChange={(event) =>
              setSection("features", { title: event.target.value })
            }
          />
          <Field label="Features page description">
            <textarea
              className="form-control"
              rows={2}
              value={state.features.description}
              onChange={(event) =>
                setSection("features", { description: event.target.value })
              }
            />
          </Field>
          <button
            type="button"
            className="btn btn-outline mb-3"
            disabled={saving === "features"}
            onClick={() => saveKey("features")}
          >
            Save features copy
          </button>
          <Field label="Footer extra note">
            <textarea
              className="form-control"
              rows={2}
              value={state.footer || ""}
              onChange={(event) => setSection("footer", event.target.value)}
            />
          </Field>
          <button
            type="button"
            className="btn btn-outline"
            disabled={saving === "footer"}
            onClick={() => saveKey("footer")}
          >
            Save footer
          </button>
        </section>

        <section className="workspace-card">
          <h2>About page</h2>
          <Field label="Overview">
            <textarea
              className="form-control"
              rows={2}
              value={state.about.description}
              onChange={(event) =>
                setSection("about", { description: event.target.value })
              }
            />
          </Field>
          <Field label="Our mission">
            <textarea
              className="form-control"
              rows={2}
              value={state.about.mission}
              onChange={(event) =>
                setSection("about", { mission: event.target.value })
              }
            />
          </Field>
          <Field label="Our vision">
            <textarea
              className="form-control"
              rows={2}
              value={state.about.vision}
              onChange={(event) =>
                setSection("about", { vision: event.target.value })
              }
            />
          </Field>
          <Field label="Future direction">
            <textarea
              className="form-control"
              rows={2}
              value={state.about.future || ""}
              onChange={(event) =>
                setSection("about", { future: event.target.value })
              }
            />
          </Field>
          <button
            type="button"
            className="btn btn-primary"
            disabled={saving === "about"}
            onClick={() => saveKey("about")}
          >
            {saving === "about" ? "Saving…" : "Save about page"}
          </button>
        </section>

        <section className="workspace-card">
          <h2>FAQ & upload limits</h2>
          <div className="admin-faq-list">
            {state.faq.map((item, idx) => (
              <div className="admin-faq-item" key={idx}>
                <div className="d-flex justify-content-between align-items-center mb-1">
                  <strong>Question {idx + 1}</strong>
                  <button
                    type="button"
                    className="icon-button"
                    aria-label="Remove FAQ"
                    onClick={() =>
                      setSection(
                        "faq",
                        state.faq.filter((_, i) => i !== idx),
                      )
                    }
                  >
                    <X size={15} />
                  </button>
                </div>
                <input
                  className="form-control mb-2"
                  placeholder="Question"
                  value={item.question}
                  onChange={(event) =>
                    setSection(
                      "faq",
                      state.faq.map((row, i) =>
                        i === idx
                          ? { ...row, question: event.target.value }
                          : row,
                      ),
                    )
                  }
                />
                <textarea
                  className="form-control"
                  rows={2}
                  placeholder="Answer"
                  value={item.answer}
                  onChange={(event) =>
                    setSection(
                      "faq",
                      state.faq.map((row, i) =>
                        i === idx
                          ? { ...row, answer: event.target.value }
                          : row,
                      ),
                    )
                  }
                />
              </div>
            ))}
          </div>
          <div className="button-row mb-3">
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={() =>
                setSection("faq", [...state.faq, { question: "", answer: "" }])
              }
            >
              <Plus size={14} /> Add question
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={saving === "faq"}
              onClick={() => saveKey("faq")}
            >
              {saving === "faq" ? "Saving…" : "Save FAQ"}
            </button>
          </div>
          <Field
            label="Max upload size (MB)"
            type="number"
            min={1}
            max={100}
            value={state.uploads.maxMB}
            onChange={(event) =>
              setSection("uploads", {
                maxMB: Math.max(1, Math.min(100, Number(event.target.value))),
              })
            }
          />
          <Field label="Allowed file extensions (comma-separated)">
            <input
              className="form-control"
              value={state.uploads.types.join(", ")}
              onChange={(event) =>
                setSection("uploads", {
                  types: event.target.value
                    .split(",")
                    .map((item) => item.trim().toLowerCase())
                    .filter(Boolean)
                    .slice(0, 25),
                })
              }
            />
          </Field>
          <button
            type="button"
            className="btn btn-primary"
            disabled={saving === "uploads"}
            onClick={() => saveKey("uploads")}
          >
            {saving === "uploads" ? "Saving…" : "Save upload limits"}
          </button>
        </section>
      </div>
    </div>
  );
}
export function AdminModule() {
  const { module } = useParams();
  if (module === "settings") return <PlatformSettings />;
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [verified, setVerified] = useState("");
  const [selected, setSelected] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [editor, setEditor] = useState(null);
  const [key, setKey] = useState("brand");
  const path =
    module === "users"
      ? `/admin/users?${new URLSearchParams({ ...(search && { q: search }), ...(status && { status }), ...(verified && { verified }) })}`
      : `/admin/list/${module}`;
  const data = useData(fields[module] ? path : null);
  const title = modules.find((row) => row[0] === module)?.[1];
  const rows = data.data.filter(
    (row) =>
      module === "users" ||
      JSON.stringify(row).toLowerCase().includes(search.toLowerCase()),
  );
  async function update(event) {
    event.preventDefault();
    const form = Object.fromEntries(new FormData(event.currentTarget));
    try {
      if (module === "users")
        await action(
          "patch",
          `/admin/users/${selected._id}`,
          { action: form.action, reason: form.reason },
          data.reload,
        );
      if (module === "groups")
        await action(
          "patch",
          `/admin/groups/${selected._id}`,
          { restricted: form.restricted === "true", reason: form.reason },
          data.reload,
        );
      if (module === "reports")
        await action(
          "patch",
          `/admin/reports/${selected._id}`,
          { status: form.status, note: form.note, warning: form.warning },
          data.reload,
        );
      if (module === "inquiries")
        await action(
          "patch",
          `/admin/inquiries/${selected._id}`,
          { status: form.status, reply: form.reply },
          data.reload,
        );
      setSelected(null);
    } catch {}
  }
  async function save(event) {
    event.preventDefault();
    const form = Object.fromEntries(new FormData(event.currentTarget));
    try {
      if (module === "settings") {
        let value;
        try {
          value = JSON.parse(form.value);
        } catch {
          value = form.value;
        }
        await action(
          "put",
          `/admin/settings/${form.key}`,
          { value },
          data.reload,
        );
        store.dispatch(
          updateSettings(await request("get", "/public/settings")),
        );
      }
      if (module === "articles")
        await action(
          "post",
          "/admin/articles",
          {
            ...form,
            published: form.published === "on",
            order: Number(form.order || 0),
            ...(editor._id && { id: editor._id }),
          },
          data.reload,
        );
      if (module === "policies")
        await action("post", "/admin/policies", form, data.reload);
      if (module === "incidents")
        await action(
          "post",
          "/admin/incidents",
          { ...form, ...(editor._id && { id: editor._id }) },
          data.reload,
        );
      setEditor(null);
    } catch {}
  }
  if (!fields[module])
    return (
      <div className="admin-page">
        <h1>Page unavailable</h1>
      </div>
    );
  return (
    <div className="admin-page">
      <header className="section-heading">
        <div>
          <h1>{title}</h1>
          <p>Manage {title.toLowerCase()} for Keep in Touch.</p>
        </div>
        {editTypes.has(module) && (
          <button
            className="btn btn-primary"
            onClick={() => {
              setKey("brand");
              setEditor({});
            }}
          >
            {" "}
            {module === "settings" ? "Edit configuration" : "Create new"}
          </button>
        )}
        {module === "media" && (
          <button
            className="btn btn-outline"
            onClick={() => {
              if (confirm("Clean expired orphaned media?"))
                action("post", "/admin/media/cleanup", {}, data.reload)
                  .then(() => store.dispatch(toast("Cleanup finished")))
                  .catch(() => {});
            }}
          >
            Clean orphaned media
          </button>
        )}
      </header>
      <div className="admin-filters">
        <div className="search-box">
          <Search size={18} />
          <input
            placeholder={`Search ${title.toLowerCase()}`}
            aria-label="Search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
        {module === "users" && (
          <select
            className="form-select"
            value={status}
            onChange={(event) => setStatus(event.target.value)}
          >
            <option value="">All statuses</option>
            {["active", "suspended", "banned", "deleted"].map((value) => (
              <option key={value}>{value}</option>
            ))}
          </select>
        )}
        {module === "users" && (
          <select
            aria-label="Verification status"
            className="form-select"
            value={verified}
            onChange={(event) => setVerified(event.target.value)}
          >
            <option value="">All verification statuses</option>
            <option value="true">Verified</option>
            <option value="false">Unverified</option>
          </select>
        )}
      </div>
      <div className="workspace-card admin-table-wrap">
        {data.loading ? (
          <Busy />
        ) : data.error ? (
          <p className="form-error">{data.error}</p>
        ) : (
          <table className="admin-table">
            <thead>
              <tr>
                {fields[module].map((field) => (
                  <th key={field}>{labels[field] || field}</th>
                ))}
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row._id}>
                  {fields[module].map((field) => (
                    <td key={field}>{format(field, row[field])}</td>
                  ))}
                  <td>
                    <div className="d-flex gap-2">
                      <button
                        className="btn btn-outline btn-sm"
                        onClick={() => {
                          if (editTypes.has(module)) {
                            setKey(row.key || "brand");
                            setEditor(row);
                          } else if (module === "users")
                            request("get", `/admin/users/${row._id}`)
                              .then((details) =>
                                setSelected({
                                  ...details.user,
                                  messages: details.messages,
                                  calls: details.calls,
                                }),
                              )
                              .catch(showError);
                          else setSelected(row);
                        }}
                      >
                        {" "}
                        {editTypes.has(module) ? "Edit" : "View"}
                      </button>
                      {module === "users" && row.role !== "admin" && (
                        <button
                          type="button"
                          className="btn btn-outline btn-sm danger-text"
                          onClick={() => setDeleteTarget(row)}
                        >
                          <Trash2 size={14} /> Delete
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {!data.loading && !rows.length && (
          <p className="muted p-3">No records found.</p>
        )}
      </div>
      {selected && (
        <Modal title={`${title} details`} close={() => setSelected(null)}>
          <dl className="admin-detail">
            {Object.entries(selected)
              .filter(([name]) => !["__v", "_id"].includes(name))
              .map(([name, value]) => (
                <React.Fragment key={name}>
                  <dt>{labels[name] || name}</dt>
                  <dd>{format(name, value)}</dd>
                </React.Fragment>
              ))}
          </dl>
          {["users", "groups", "reports", "inquiries"].includes(module) && (
            <form onSubmit={update}>
              {module === "users" && (
                <>
                  <Field label="Action">
                    <select className="form-select" name="action">
                      {[
                        ["suspended", "Suspend"],
                        ["banned", "Ban"],
                        ["active", "Restore"],
                        ["revoke", "Revoke sessions"],
                        ["delete", "Delete account"],
                      ].map(([value, label]) => (
                        <option key={value} value={value}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Reason" name="reason" required minLength={3} />
                </>
              )}
              {module === "groups" && (
                <>
                  <Field label="Status">
                    <select
                      name="restricted"
                      className="form-select"
                      defaultValue={String(selected.restricted)}
                    >
                      <option value="false">Available</option>
                      <option value="true">Restricted</option>
                    </select>
                  </Field>
                  <Field label="Reason" name="reason" required minLength={3} />
                </>
              )}
              {module === "reports" && (
                <>
                  <Field label="Status">
                    <select
                      name="status"
                      className="form-select"
                      defaultValue={selected.status}
                    >
                      {["pending", "reviewed", "resolved", "dismissed"].map(
                        (value) => (
                          <option key={value}>{value}</option>
                        ),
                      )}
                    </select>
                  </Field>
                  <Field label="Internal note">
                    <textarea
                      className="form-control"
                      name="note"
                      defaultValue={selected.note}
                    />
                  </Field>
                  {selected.target && (
                    <Field label="Optional account warning">
                      <textarea
                        name="warning"
                        className="form-control"
                        rows={3}
                      />
                    </Field>
                  )}
                </>
              )}
              {module === "inquiries" && (
                <>
                  <Field label="Status">
                    <select
                      className="form-select"
                      name="status"
                      defaultValue={selected.status}
                    >
                      {["pending", "in progress", "resolved", "archived"].map(
                        (value) => (
                          <option key={value}>{value}</option>
                        ),
                      )}
                    </select>
                  </Field>
                  <Field label="Reply via email">
                    <textarea className="form-control" name="reply" rows={4} />
                  </Field>
                </>
              )}
              <div className="button-row">
                <button
                  className="btn btn-primary"
                  disabled={module === "users" && selected.role === "admin"}
                >
                  Save changes
                </button>
                {module === "users" && selected.role !== "admin" && (
                  <button
                    type="button"
                    className="btn btn-outline danger-text"
                    onClick={() => {
                      const target = selected;
                      setSelected(null);
                      setDeleteTarget(target);
                    }}
                  >
                    <Trash2 size={15} /> Permanently delete user
                  </button>
                )}
              </div>
            </form>
          )}
        </Modal>
      )}
      {deleteTarget && (
        <Modal title="Delete user" close={() => setDeleteTarget(null)}>
          <form
            onSubmit={async (event) => {
              event.preventDefault();
              const reason = new FormData(event.currentTarget)
                .get("reason")
                ?.trim();
              try {
                await request("delete", `/admin/users/${deleteTarget._id}`, {
                  reason: reason || "Removed by administrator",
                });
                await data.reload();
                setDeleteTarget(null);
                store.dispatch(toast("User deleted"));
              } catch (err) {
                showError(err);
              }
            }}
          >
            <p>
              Permanently delete <strong>{deleteTarget.name}</strong> (@
              {deleteTarget.username})? Their sessions, connections, and account
              record will be removed immediately.
            </p>
            <Field
              label="Reason"
              name="reason"
              defaultValue="Removed by administrator"
              required
              minLength={3}
            />
            <div className="button-row">
              <button
                type="button"
                className="btn btn-outline"
                onClick={() => setDeleteTarget(null)}
              >
                Cancel
              </button>
              <button className="btn btn-danger">Permanently delete</button>
            </div>
          </form>
        </Modal>
      )}
      {editor && (
        <Modal
          title={`Edit ${title.toLowerCase()}`}
          close={() => setEditor(null)}
        >
          <form onSubmit={save}>
            {module === "settings" && (
              <>
                <Field label="Setting">
                  <select
                    className="form-select"
                    name="key"
                    value={key}
                    onChange={(event) => setKey(event.target.value)}
                  >
                    {[
                      "brand",
                      "home",
                      "features",
                      "about",
                      "footer",
                      "faq",
                      "announcement",
                      "maintenance",
                      "metadata",
                      "registration",
                      "uploads",
                      "calling",
                      "reporting",
                      "invitation",
                    ].map((value) => (
                      <option key={value}>{value}</option>
                    ))}
                  </select>
                </Field>
                <Field label="Value (JSON for structured settings)">
                  <textarea
                    key={key}
                    className="form-control"
                    name="value"
                    rows={6}
                    defaultValue={
                      typeof data.data.find((row) => row.key === key)?.value ===
                      "string"
                        ? data.data.find((row) => row.key === key).value
                        : JSON.stringify(
                            data.data.find((row) => row.key === key)?.value ??
                              settingDefaults[key] ??
                              true,
                            null,
                            2,
                          )
                    }
                    required
                  />
                </Field>
              </>
            )}
            {module === "articles" && (
              <>
                <Field
                  label="Title"
                  name="title"
                  defaultValue={editor.title}
                  required
                />
                <Field
                  label="Category"
                  name="category"
                  defaultValue={editor.category}
                  required
                />
                <Field label="Article">
                  <textarea
                    name="body"
                    className="form-control"
                    defaultValue={editor.body}
                    rows={7}
                    required
                  />
                </Field>
                <Field
                  label="Order"
                  name="order"
                  type="number"
                  defaultValue={editor.order || 0}
                />
                <label className="checkbox-row">
                  <input
                    name="published"
                    type="checkbox"
                    defaultChecked={editor.published}
                  />{" "}
                  Published
                </label>
              </>
            )}
            {module === "policies" && (
              <>
                <Field label="Policy">
                  <select
                    name="slug"
                    className="form-select"
                    defaultValue={editor.slug}
                  >
                    {["privacy", "terms", "guidelines", "cookies"].map(
                      (value) => (
                        <option key={value}>{value}</option>
                      ),
                    )}
                  </select>
                </Field>
                <Field
                  label="Title"
                  name="title"
                  defaultValue={editor.title}
                  required
                />
                <Field label="Content">
                  <textarea
                    name="body"
                    className="form-control"
                    rows={8}
                    defaultValue={editor.body}
                    required
                  />
                </Field>
                <Field
                  label="Effective date"
                  name="effectiveAt"
                  type="date"
                  defaultValue={editor.effectiveAt?.slice(0, 10)}
                  required
                />
              </>
            )}
            {module === "incidents" && (
              <>
                <Field
                  label="Service"
                  name="service"
                  defaultValue={editor.service}
                  required
                />
                <Field
                  label="Title"
                  name="title"
                  defaultValue={editor.title}
                  required
                />
                <Field label="Details">
                  <textarea
                    className="form-control"
                    name="detail"
                    defaultValue={editor.detail}
                    required
                  />
                </Field>
                <Field label="Status">
                  <select
                    className="form-select"
                    name="status"
                    defaultValue={editor.status}
                  >
                    {[
                      "investigating",
                      "maintenance",
                      "monitoring",
                      "resolved",
                    ].map((value) => (
                      <option key={value}>{value}</option>
                    ))}
                  </select>
                </Field>
              </>
            )}
            <div className="button-row">
              <button className="btn btn-primary">Save</button>
              {module === "articles" && editor._id && (
                <button
                  type="button"
                  className="btn btn-outline danger-text"
                  onClick={() => {
                    if (confirm("Delete this article?"))
                      action(
                        "delete",
                        `/admin/articles/${editor._id}`,
                        null,
                        data.reload,
                      )
                        .then(() => setEditor(null))
                        .catch(() => {});
                  }}
                >
                  Delete
                </button>
              )}
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
