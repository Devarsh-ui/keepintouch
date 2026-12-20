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
  Users,
  UserRound,
  Megaphone,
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
  },
  home: {
    headline: "Life feels better when we stay close.",
    description:
      "Share moments, start conversations and be there for the people who matter.",
  },
  features: {
    title: "A better way to keep in touch",
    description: "Explore our communication tools.",
  },
  about: {
    description: "Keep in Touch is an independent communication platform.",
    mission: "Make meaningful communication accessible.",
    vision: "A connected world.",
  },
  footer: "",
  faq: [
    {
      question: "How can I invite a friend?",
      answer: "Open Connections to generate your invitation.",
    },
  ],
  announcement: "",
  metadata: { description: "Stay close, no matter the distance." },
  maintenance: { enabled: false, message: "" },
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
export function AdminModule() {
  const { module } = useParams();
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [verified, setVerified] = useState("");
  const [selected, setSelected] = useState(null);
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
              <button
                className="btn btn-primary"
                disabled={module === "users" && selected.role === "admin"}
              >
                Save changes
              </button>
            </form>
          )}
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
