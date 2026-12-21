import React, { useEffect, useRef, useState } from "react";
import { Link, NavLink, Outlet, useNavigate } from "react-router-dom";
import { useDispatch, useSelector } from "react-redux";
import {
  Check,
  ChevronRight,
  Copy,
  LogOut,
  MessageCircle,
  Moon,
  Phone,
  Play,
  Plus,
  Search,
  Settings,
  Share2,
  ShieldCheck,
  UserRound,
  UserRoundPlus,
  Users,
  Video,
  X,
} from "lucide-react";
import {
  Avatar,
  Brand,
  Busy,
  Empty,
  Field,
  Modal,
  ThemeSelect,
  InstallButton,
  useInstalledApp,
  dateText,
} from "../components/common";
import { PasswordField } from "./Auth";
import { useData, action } from "../hooks/useData";
import { useCalls } from "../components/Calls";
import { playCallTone, ringtones } from "../services/callAudio";
import {
  disablePushSubscription,
  isBrowserNotificationsEnabled,
  notificationSupported,
  syncPushSubscription,
} from "../services/push";
import {
  clearSession,
  isPwaStandalone,
  profile,
  request,
  showError,
  socket,
  store,
  toast,
} from "../store";

const items = [
  ["chats", "Chats", MessageCircle],
  ["connections", "Connections", Users],
  ["groups", "Groups", UserRoundPlus],
  ["calls", "Calls", Phone],
  ["settings", "Settings", Settings],
];
export function WorkspaceLayout() {
  const user = useSelector((state) => state.user);
  const navigate = useNavigate();
  const conversations = useData("/chat/conversations");
  const [askPush, setAskPush] = useState(
    () =>
      notificationSupported() &&
      Notification.permission === "default" &&
      !localStorage.getItem("kit-push-dismissed"),
  );
  useEffect(() => {
    const onUpdated = (event) => {
      if (Array.isArray(event.detail)) conversations.setData(event.detail);
    };
    const reload = () => conversations.reload();
    window.addEventListener("kit-conversations-updated", onUpdated);
    socket.on("message", reload);
    socket.on("conversation", reload);
    socket.on("notification", reload);
    socket.on("connect", reload);
    return () => {
      window.removeEventListener("kit-conversations-updated", onUpdated);
      socket.off("message", reload);
      socket.off("conversation", reload);
      socket.off("notification", reload);
      socket.off("connect", reload);
    };
  }, []);
  const unreadChats = conversations.data.filter(
    (row) => !row.settings?.archived && (row.unreadCount > 0 || row.settings?.unread),
  ).length;
  const unreadGroups = conversations.data.filter(
    (row) =>
      row.type === "group" &&
      !row.settings?.archived &&
      (row.unreadCount > 0 || row.settings?.unread),
  ).length;
  useEffect(() => {
    if (unreadChats > 0) navigator.setAppBadge?.(unreadChats).catch?.(() => {});
    else navigator.clearAppBadge?.().catch?.(() => {});
  }, [unreadChats]);
  async function turnOnPush() {
    try {
      const result = await syncPushSubscription(true);
      setAskPush(false);
      store.dispatch(
        toast(
          result.mode === "push"
            ? "Push notifications enabled for messages and calls"
            : "Browser notifications enabled",
        ),
      );
    } catch (err) {
      if (Notification.permission === "denied") setAskPush(false);
      showError(err);
    }
  }
  return (
    <div className="workspace">
      <aside className="app-rail">
        <Brand small link={false} />
        <nav aria-label="Workspace navigation">
          {items.map(([url, label, Icon]) => {
            const count =
              url === "chats" ? unreadChats : url === "groups" ? unreadGroups : 0;
            return (
              <NavLink key={url} to={`/app/${url}`} title={label}>
                <Icon size={22} />
                <span>{label}</span>
                {count > 0 && (
                  <span className="rail-badge" aria-label={`${count} unread`}>
                    {count > 99 ? "99+" : count}
                  </span>
                )}
              </NavLink>
            );
          })}
        </nav>
        <div className="rail-bottom">
          <InstallButton compact className="rail-install" />
          <Link to="/app/profile" title="Profile">
            <Avatar person={user} size={37} />
          </Link>
          <button
            className="icon-button"
            aria-label="Log out"
            onClick={async () => {
              try {
                await request("post", "/auth/logout");
                clearSession();
                navigate("/");
              } catch (err) {
                showError(err);
              }
            }}
          >
            <LogOut size={21} />
          </button>
        </div>
      </aside>
      <header className="mobile-app-header">
        <Brand link={false} />
        <InstallButton compact className="mobile-install" />
        <Link to="/app/profile">
          <Avatar person={user} size={34} />
        </Link>
      </header>
      <main className="workspace-main">
        {askPush && (
          <div className="push-prompt" role="region" aria-label="Notifications">
            <span>
              Turn on notifications for incoming messages and calls even when
              the app is closed.
            </span>
            <div className="push-prompt-actions">
              <button
                type="button"
                className="btn btn-primary"
                onClick={turnOnPush}
              >
                Enable
              </button>
              <button
                type="button"
                className="icon-button"
                aria-label="Dismiss notification prompt"
                onClick={() => {
                  localStorage.setItem("kit-push-dismissed", "1");
                  setAskPush(false);
                }}
              >
                <X size={16} />
              </button>
            </div>
          </div>
        )}
        <Outlet />
      </main>
    </div>
  );
}
function SectionHeading({ title, description, children }) {
  return (
    <header className="section-heading">
      <div>
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
      {children}
    </header>
  );
}
export function Connections() {
  const data = useData("/users/connections");
  const [query, setQuery] = useState("");
  const [results, setResults] = useState([]);
  const [searched, setSearched] = useState(false);
  const [invitation, setInvitation] = useState("");
  const [tab, setTab] = useState("all");
  const navigate = useNavigate();
  useEffect(() => {
    const handler = () => data.reload();
    socket.on("notification", handler);
    return () => socket.off("notification", handler);
  }, []);
  async function search(event) {
    event.preventDefault();
    try {
      setResults(
        await request("get", "/users/search", null, { params: { q: query } }),
      );
      setSearched(true);
    } catch (err) {
      showError(err);
    }
  }
  async function invite() {
    try {
      const result = await request("post", "/users/invitations", {});
      setInvitation(result.url);
    } catch (err) {
      showError(err);
    }
  }
  return (
    <div className="workspace-page">
      <SectionHeading
        title="Connections"
        description="Find the people you want to stay close to."
      >
        <button className="btn btn-primary" onClick={invite}>
          <UserRoundPlus size={18} /> Invite a friend
        </button>
      </SectionHeading>
      {invitation && (
        <div className="form-card invitation-card">
          <h3>Share your personal invitation</h3>
          <input
            aria-label="Invitation link"
            className="form-control"
            value={invitation}
            readOnly
          />
          <div className="button-row">
            <button
              className="btn btn-outline"
              onClick={() =>
                navigator.clipboard
                  .writeText(invitation)
                  .then(() => store.dispatch(toast("Link copied")))
                  .catch(showError)
              }
            >
              <Copy size={17} /> Copy
            </button>
            {navigator.share && (
              <button
                className="btn btn-outline"
                onClick={() =>
                  navigator
                    .share({ title: "Keep in Touch", url: invitation })
                    .catch(() => {})
                }
              >
                <Share2 size={17} /> Share
              </button>
            )}
            <button
              className="btn btn-outline"
              onClick={() =>
                action("delete", "/users/invitations")
                  .then(() => setInvitation(""))
                  .catch(() => {})
              }
            >
              Revoke links
            </button>
          </div>
        </div>
      )}
      <form className="discovery-search" onSubmit={search}>
        <div className="search-box">
          <Search size={20} />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search username"
            aria-label="Search username"
            minLength={2}
            required
          />
        </div>
        <button className="btn btn-primary">Search</button>
      </form>
      {searched && (
        <section className="workspace-card">
          <h2>Search results</h2>
          {results.length ? (
            results.map((row) => (
              <div className="people-row" key={row._id}>
                <Avatar person={row} />
                <div>
                  <strong>{row.name}</strong>
                  <small>@{row.username}</small>
                </div>
                <button
                  className="btn btn-outline"
                  onClick={() =>
                    action(
                      "post",
                      "/users/connections",
                      { user: row._id },
                      data.reload,
                    )
                      .then(() =>
                        store.dispatch(toast("Connection request sent")),
                      )
                      .catch(() => {})
                  }
                >
                  Connect
                </button>
              </div>
            ))
          ) : (
            <p>No users found.</p>
          )}
        </section>
      )}
      <div className="chat-filters">
        {[
          ["all", "Connections"],
          ["incoming", "Requests"],
          ["outgoing", "Sent"],
        ].map(([key, label]) => (
          <button
            key={key}
            className={tab === key ? "active" : ""}
            onClick={() => setTab(key)}
          >
            {label}
          </button>
        ))}
      </div>
      <section className="workspace-card">
        {data.loading ? (
          <Busy />
        ) : (
          data.data
            .filter((row) =>
              tab === "all"
                ? row.state === "accepted"
                : row.state === "pending" &&
                  row.incoming === (tab === "incoming"),
            )
            .map((row) => (
              <div className="people-row" key={row._id}>
                <Avatar person={row.user} />
                <div>
                  <strong>{row.user.name}</strong>
                  <small>@{row.user.username}</small>
                </div>
                {row.state === "accepted" ? (
                  <>
                    <button
                      className="btn btn-primary"
                      onClick={() =>
                        action("post", "/chat/direct", { user: row.user._id })
                          .then((value) => navigate(`/app/chats/${value._id}`))
                          .catch(() => {})
                      }
                    >
                      <MessageCircle size={17} /> Message
                    </button>
                    <button
                      className="btn btn-outline"
                      onClick={() => {
                        if (confirm("Remove connection?"))
                          action(
                            "delete",
                            `/users/connections/${row._id}`,
                            null,
                            data.reload,
                          ).catch(() => {});
                      }}
                    >
                      Remove
                    </button>
                  </>
                ) : row.incoming ? (
                  <>
                    <button
                      className="btn btn-primary"
                      onClick={() =>
                        action(
                          "patch",
                          `/users/connections/${row._id}`,
                          { action: "accept" },
                          data.reload,
                        ).catch(() => {})
                      }
                    >
                      Accept
                    </button>
                    <button
                      className="btn btn-outline"
                      onClick={() =>
                        action(
                          "patch",
                          `/users/connections/${row._id}`,
                          { action: "reject" },
                          data.reload,
                        ).catch(() => {})
                      }
                    >
                      Reject
                    </button>
                  </>
                ) : (
                  <button
                    className="btn btn-outline"
                    onClick={() =>
                      action(
                        "delete",
                        `/users/connections/${row._id}`,
                        null,
                        data.reload,
                      ).catch(() => {})
                    }
                  >
                    Cancel
                  </button>
                )}
              </div>
            ))
        )}
        {!data.data.some((row) =>
          tab === "all"
            ? row.state === "accepted"
            : row.state === "pending" && row.incoming === (tab === "incoming"),
        ) &&
          !data.loading && (
            <Empty
              title={
                tab === "all"
                  ? "Your people will appear here"
                  : "No pending requests"
              }
              Icon={Users}
            >
              Search usernames or share an invitation to connect.
            </Empty>
          )}
      </section>
    </div>
  );
}
export function CallHistory() {
  const data = useData("/calls");
  const calls = useCalls();
  useEffect(() => {
    const reload = () => data.reload();
    socket.on("call:end", reload);
    socket.on("call:accepted", reload);
    socket.on("call:history", reload);
    return () => {
      socket.off("call:end", reload);
      socket.off("call:accepted", reload);
      socket.off("call:history", reload);
    };
  }, []);
  return (
    <div className="workspace-page">
      <SectionHeading
        title="Calls"
        description="Every conversation starts somewhere."
      />
      <section className="workspace-card">
        {data.loading ? (
          <Busy />
        ) : data.data.length ? (
          data.data.map((row) => (
            <div className="people-row" key={row._id}>
              <Avatar
                person={
                  row.group
                    ? { name: row.conversationName || "Conference call" }
                    : row.peer
                }
              />
              <div>
                <strong>
                  {row.group
                    ? row.conversationName ||
                      `Conference (${row.participants?.length || 2} people)`
                    : row.peer?.name || "Unavailable user"}
                </strong>
                <small>
                  {row.type} · {row.direction} · {row.status} ·{" "}
                  {dateText(row.createdAt)}
                  {row.answeredAt && row.endedAt
                    ? ` · ${Math.floor((new Date(row.endedAt) - new Date(row.answeredAt)) / 1000)}s`
                    : ""}
                </small>
              </div>
              {(row.peer || row.group) && (
                <button
                  className="icon-button"
                  onClick={() =>
                    calls.start(
                      row.conversation,
                      row.type,
                      row.peer || { name: row.conversationName || "Conference" },
                    )
                  }
                  aria-label="Call again"
                >
                  {row.type === "video" ? <Video /> : <Phone />}
                </button>
              )}
            </div>
          ))
        ) : (
          <Empty title="No calls yet" Icon={Phone}>
            Your voice and video call history will appear here.
          </Empty>
        )}
      </section>
    </div>
  );
}
export function Profile() {
  const user = useSelector((state) => state.user);
  const dispatch = useDispatch();
  const [uploading, setUploading] = useState(false);
  async function submit(event) {
    event.preventDefault();
    try {
      dispatch(
        profile(
          await request(
            "patch",
            "/users/me",
            Object.fromEntries(new FormData(event.currentTarget)),
          ),
        ),
      );
      store.dispatch(toast("Profile saved"));
    } catch (err) {
      showError(err);
    }
  }
  async function upload(event) {
    const file = event.target.files[0];
    if (!file) return;
    setUploading(true);
    try {
      const form = new FormData();
      form.append("category", "avatar");
      form.append("file", file);
      await request("post", "/media", form);
      dispatch(profile(await request("get", "/users/me")));
    } catch (err) {
      showError(err);
    } finally {
      setUploading(false);
    }
  }
  return (
    <div className="workspace-page">
      <SectionHeading
        title="Your profile"
        description="Make Keep in Touch feel like you."
      />
      <section className="form-card profile-card">
        <div className="profile-picture">
          <Avatar person={user} size={90} />
          <label className="btn btn-outline">
            {uploading ? "Uploading…" : "Change photo"}
            <input
              type="file"
              hidden
              accept="image/jpeg,image/png,image/webp"
              disabled={uploading}
              onChange={upload}
            />
          </label>
        </div>
        <form onSubmit={submit}>
          <Field
            label="Full name"
            name="name"
            defaultValue={user.name}
            required
          />
          <Field
            label="Username"
            name="username"
            defaultValue={user.username}
            required
          />
          <Field label="About">
            <textarea
              className="form-control"
              name="about"
              defaultValue={user.about}
              maxLength={300}
            />
          </Field>
          <Field label="Availability">
            <select
              className="form-select"
              name="availability"
              defaultValue={user.availability}
            >
              {["available", "away", "busy"].map((value) => (
                <option key={value}>{value}</option>
              ))}
            </select>
          </Field>
          <button className="btn btn-primary">Save profile</button>
        </form>
        <button
          className="btn btn-outline mt-3"
          onClick={() =>
            navigator.clipboard
              .writeText(`${window.location.origin}/u/${user.username}`)
              .then(() => store.dispatch(toast("Public profile link copied")))
              .catch(showError)
          }
        >
          <Copy size={17} /> Copy public profile link
        </button>
        <p className="muted mt-3">
          Email: {user.email} · {user.emailVerified ? "Verified" : "Unverified"}
        </p>
        <p className="muted">
          Phone: {user.phone} · {user.phoneVerified ? "Verified" : "Unverified"}
        </p>
        <Link to="/app/settings">Manage account settings</Link>
      </section>
    </div>
  );
}
export function UserSettings() {
  const user = useSelector((state) => state.user);
  const dispatch = useDispatch();
  const sessions = useData("/users/sessions");
  const blocks = useData("/users/blocks");
  const [tab, setTab] = useState("appearance");
  const installed = useInstalledApp();
  const [pwa, setPwa] = useState(isPwaStandalone);
  const [updateReady, setUpdateReady] = useState(false);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [ringVolume, setRingVolume] = useState(user.notifications.ringtoneVolume ?? 65);
  const preview = useRef(null);
  useEffect(() => { setRingVolume(user.notifications.ringtoneVolume ?? 65); }, [user.notifications.ringtoneVolume]);
  useEffect(() => () => preview.current?.(), [tab]);
  useEffect(() => {
    const mode = window.matchMedia?.("(display-mode: standalone)");
    const syncPwa = () => setPwa(isPwaStandalone());
    const syncWaiting = () => {
      if (!isPwaStandalone() || !("serviceWorker" in navigator)) return;
      navigator.serviceWorker
        .getRegistration()
        .then((reg) => setUpdateReady(Boolean(reg?.waiting)))
        .catch(() => {});
    };
    syncWaiting();
    mode?.addEventListener?.("change", syncPwa);
    window.addEventListener("kit-sw-waiting", syncWaiting);
    return () => {
      mode?.removeEventListener?.("change", syncPwa);
      window.removeEventListener("kit-sw-waiting", syncWaiting);
    };
  }, []);
  const [modal, setModal] = useState("");
  const [emailStep, setEmailStep] = useState(false);
  const navigate = useNavigate();
  async function save(data) {
    try {
      dispatch(profile(await request("patch", "/users/me", data)));
      store.dispatch(toast("Preferences saved"));
    } catch (err) {
      showError(err);
    }
  }
  async function reauth(value) {
    await request("post", "/auth/reauthenticate", { password: value });
  }
  async function securitySubmit(event) {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    try {
      await reauth(data.current);
      if (modal === "password")
        await request("post", "/users/password", { password: data.password });
      if (modal === "phone") await save({ phone: data.phone });
      if (modal === "email") {
        await request("post", "/users/email", { email: data.email });
        setEmailStep(true);
        return;
      }
      if (modal === "delete") {
        await request("delete", "/users/me", {
          confirmation: data.confirmation,
        });
        clearSession();
        navigate("/");
      }
      setModal("");
      store.dispatch(toast("Account updated"));
    } catch (err) {
      showError(err);
    }
  }
  const [pushNotice, setPushNotice] = useState("");
  const [pushEnabled, setPushEnabled] = useState(isBrowserNotificationsEnabled);
  async function enablePush() {
    try {
      const result = await syncPushSubscription(true);
      setPushEnabled(isBrowserNotificationsEnabled());
      setPushNotice(result.reason || "");
      store.dispatch(
        toast(
          result.mode === "push"
            ? "Push notifications enabled"
            : "Browser notifications enabled",
        ),
      );
    } catch (err) {
      setPushEnabled(isBrowserNotificationsEnabled());
      showError(err);
    }
  }
  async function disablePush() {
    try {
      await disablePushSubscription();
      setPushEnabled(false);
      setPushNotice("");
      store.dispatch(toast("Browser notifications disabled"));
    } catch (err) {
      showError(err);
    }
  }
  return (
    <div className="workspace-page settings-page">
      <SectionHeading
        title="Settings"
        description="Make your experience work the way you want."
      />
      <div className="settings-layout">
        <nav className="settings-nav">
          {[
            "appearance",
            "privacy",
            "notifications",
            "security",
            "sessions",
            "blocked",
            "about",
          ].map((value) => (
            <button
              key={value}
              className={tab === value ? "active" : ""}
              onClick={() => setTab(value)}
            >
              {value}
              <ChevronRight size={17} />
            </button>
          ))}
        </nav>
        <section className="workspace-card settings-card">
          <h2>{tab[0].toUpperCase() + tab.slice(1)}</h2>
          {tab === "appearance" && (<>
            <div className="setting-row">
              <div>
                <strong>Color theme</strong>
                <p>Choose light, dark or system default.</p>
              </div>
              <ThemeSelect />
            </div>
            {!installed && (
              <div className="setting-row">
                <div>
                  <strong>Install Keep in Touch</strong>
                  <p>Open the app directly from your desktop or home screen.</p>
                </div>
                <InstallButton />
              </div>
            )}
          </>)}
          {tab === "privacy" && (
            <>
              <label className="setting-row"><div><strong>Read receipts</strong><p>Allow people to see blue checkmarks when you read their messages.</p></div><span className="form-check form-switch"><input className="form-check-input" role="switch" type="checkbox" checked={user.privacy.receipts} onChange={event => save({ privacy: { receipts: event.target.checked } })} /></span></label>
              {[
                ["avatar", "Profile photo"],
                ["about", "About"],
                ["online", "Online status"],
                ["lastSeen", "Last seen"],
                ["requests", "Connection requests"],
                ["calls", "Who can call you"],
                ["groups", "Who can add you to groups"],
              ].map(([key, label]) => (
                <label className="setting-row" key={key}>
                  {label}
                  <select
                    className="form-select"
                    value={user.privacy[key]}
                    onChange={(event) =>
                      save({ privacy: { [key]: event.target.value } })
                    }
                  >
                    {["everyone", "connections", "nobody"].map((value) => (
                      <option key={value}>{value}</option>
                    ))}
                  </select>
                </label>
              ))}
            </>
          )}
          {tab === "notifications" && (
            <>
              {[
                ["personal", "Personal messages"],
                ["group", "Group messages"],
                ["calls", "Calls"],
                ["requests", "Connection requests"],
                ["sounds", "Notification sounds"],
                ["previews", "Message previews"],
              ].map(([key, label]) => (
                <label className="setting-row" key={key}>
                  {label}
                  <input
                    type="checkbox"
                    checked={user.notifications[key]}
                    onChange={(event) =>
                      save({ notifications: { [key]: event.target.checked } })
                    }
                  />
                </label>
              ))}
              <div className="setting-row">
                <div><strong>Incoming call ringtone</strong><p>Choose the sound played when someone calls you.</p></div>
                <div className="ringtone-picker"><select className="form-select" aria-label="Ringtone" value={user.notifications.ringtone || "classic"} onChange={event=>save({ notifications: { ringtone: event.target.value } })}>{ringtones.map(([value,label])=><option key={value} value={value}>{label}</option>)}</select><button type="button" className="btn btn-outline" disabled={user.notifications.ringtone === "silent" || ringVolume === 0} onClick={()=>{preview.current?.();preview.current=playCallTone("incoming",{...user.notifications,ringtoneVolume:ringVolume});}}><Play size={15}/> Preview</button></div>
              </div>
              <label className="setting-row"><div><strong>Call sound volume</strong><p>{ringVolume}%</p></div><input aria-label="Call sound volume" type="range" min="0" max="100" step="5" value={ringVolume} onChange={event=>setRingVolume(Number(event.target.value))} onPointerUp={()=>save({notifications:{ringtoneVolume:ringVolume}})} onKeyUp={()=>save({notifications:{ringtoneVolume:ringVolume}})} onBlur={()=>{if(ringVolume !== (user.notifications.ringtoneVolume ?? 65))save({notifications:{ringtoneVolume:ringVolume}});}}/></label>
              <label className="setting-row"><div><strong>Outgoing and connection sounds</strong><p>Ringback, waiting for a connection, and the answer chime.</p></div><span className="form-check form-switch"><input className="form-check-input" type="checkbox" role="switch" checked={user.notifications.callTones !== false} onChange={event=>save({notifications:{callTones:event.target.checked}})} /></span></label>
              {pushEnabled ? (
                <button className="btn btn-outline mt-3" onClick={disablePush}>
                  Disable browser notifications
                </button>
              ) : (
                <button className="btn btn-primary mt-3" onClick={enablePush}>
                  Enable browser notifications
                </button>
              )}
              {pushNotice && <p className="muted mt-2">{pushNotice}</p>}
            </>
          )}
          {tab === "security" && (
            <>
              {[
                ["password", "Change password"],
                ["email", "Change email address"],
                ["phone", "Change phone number"],
                ["delete", "Delete account"],
              ].map(([key, label]) => (
                <button
                  key={key}
                  className={`setting-row security-button ${key === "delete" ? "danger-text" : ""}`}
                  onClick={() => {
                    setEmailStep(false);
                    setModal(key);
                  }}
                >
                  {label}
                  <ChevronRight size={18} />
                </button>
              ))}
            </>
          )}
          {tab === "sessions" && (
            <>
              {sessions.data.map((row) => (
                <div className="setting-row" key={row._id}>
                  <div>
                    <strong>
                      {row.current ? "Current device" : "Device session"}
                      {row.pwa ? " · App (stays signed in)" : ""}
                    </strong>
                    <p>{row.device}</p>
                    <small>{dateText(row.createdAt)}</small>
                  </div>
                  <button
                    className="btn btn-outline"
                    disabled={row.current}
                    onClick={() =>
                      action(
                        "delete",
                        `/users/sessions/${row._id}`,
                        null,
                        sessions.reload,
                      ).catch(() => {})
                    }
                  >
                    Revoke
                  </button>
                </div>
              ))}
              <button
                className="btn btn-outline mt-3 me-2"
                onClick={() =>
                  action("post", "/auth/logout")
                    .then(() => {
                      clearSession();
                      navigate("/login");
                    })
                    .catch(() => {})
                }
              >
                Log out this device
              </button>
              <button
                className="btn btn-outline danger-text mt-3"
                onClick={() =>
                  action("post", "/auth/logout-all")
                    .then(() => {
                      clearSession();
                      navigate("/login");
                    })
                    .catch(() => {})
                }
              >
                Log out all devices
              </button>
            </>
          )}
          {tab === "blocked" && (
            <>
              {blocks.data.map((row) => (
                <div className="people-row" key={row._id}>
                  <Avatar person={row.target} />
                  <div>
                    <strong>{row.target?.name}</strong>
                    <small>@{row.target?.username}</small>
                  </div>
                  <button
                    className="btn btn-outline"
                    onClick={() =>
                      action(
                        "delete",
                        `/users/blocks/${row.target._id}`,
                        null,
                        blocks.reload,
                      ).catch(() => {})
                    }
                  >
                    Unblock
                  </button>
                </div>
              ))}
              {!blocks.data.length && (
                <Empty Icon={ShieldCheck} title="No blocked users">
                  Manage blocked accounts here.
                </Empty>
              )}
            </>
          )}
          {tab === "about" && (
            <>
              <div className="setting-row">
                <div>
                  <strong>Application version</strong>
                  <p>Keep in Touch release running on this device.</p>
                </div>
                <span className="badge text-bg-secondary">
                  v{typeof __APP_VERSION__ !== "undefined" ? __APP_VERSION__ : "1.0.0"}
                </span>
              </div>
              <div className="setting-row">
                <div>
                  <strong>App mode</strong>
                  <p>
                    {pwa ? "Installed PWA application" : "Web browser"}
                  </p>
                </div>
              </div>
              {pwa && "serviceWorker" in navigator && (
                <div className="setting-row">
                  <div>
                    <strong>App updates</strong>
                    <p>
                      {updateReady
                        ? "A new PWA version is ready to install."
                        : "Check for the latest PWA version."}
                    </p>
                  </div>
                  <button
                    type="button"
                    className={updateReady ? "btn btn-primary" : "btn btn-outline"}
                    disabled={checkingUpdate}
                    onClick={async () => {
                      if (checkingUpdate) return;
                      setCheckingUpdate(true);
                      try {
                        const reg =
                          await navigator.serviceWorker.getRegistration();
                        if (reg?.waiting) {
                          window.dispatchEvent(new Event("kit-sw-apply"));
                          return;
                        }
                        await reg?.update();
                        const hasNew = await new Promise((resolve) => {
                          if (reg?.waiting) return resolve(true);
                          const worker = reg?.installing;
                          if (!worker) return resolve(false);
                          const timer = setTimeout(() => {
                            worker.removeEventListener("statechange", onState);
                            resolve(Boolean(reg.waiting));
                          }, 10000);
                          const onState = () => {
                            if (
                              worker.state === "installed" ||
                              worker.state === "redundant"
                            ) {
                              clearTimeout(timer);
                              worker.removeEventListener("statechange", onState);
                              resolve(Boolean(reg.waiting));
                            }
                          };
                          worker.addEventListener("statechange", onState);
                        });
                        if (hasNew) {
                          setUpdateReady(true);
                          window.dispatchEvent(new Event("kit-sw-prompt"));
                          store.dispatch(
                            toast("Update ready — tap Update in the top bar."),
                          );
                        } else {
                          store.dispatch(toast("You’re on the latest version."));
                        }
                      } catch (err) {
                        showError(err);
                      } finally {
                        setCheckingUpdate(false);
                      }
                    }}
                  >
                    {checkingUpdate
                      ? "Checking…"
                      : updateReady
                        ? "Update now"
                        : "Check for updates"}
                  </button>
                </div>
              )}
            </>
          )}
        </section>
      </div>
      {modal && (
        <Modal
          title={modal === "delete" ? "Delete account" : `Change ${modal}`}
          close={() => setModal("")}
        >
          {emailStep ? (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                request("post", "/users/email/verify", {
                  code: new FormData(event.currentTarget).get("code"),
                })
                  .then((value) => {
                    dispatch(profile(value));
                    setModal("");
                  })
                  .catch(showError);
              }}
            >
              <Field
                label="Verification code"
                name="code"
                pattern="[0-9]{6}"
                required
              />
              <button className="btn btn-primary">Verify email</button>
            </form>
          ) : (
            <form onSubmit={securitySubmit}>
              <PasswordField label="Current password" name="current" />
              {modal === "password" && <PasswordField label="New password" />}
              {modal === "phone" && (
                <Field
                  label="International phone number"
                  name="phone"
                  placeholder="+91…"
                  required
                />
              )}
              {modal === "email" && (
                <Field label="New email" name="email" type="email" required />
              )}
              {modal === "delete" && (
                <>
                  <p>
                    Deletion removes your profile information and revokes
                    access. Shared messages may remain. Type DELETE to confirm.
                  </p>
                  <Field label="Confirmation" name="confirmation" required />
                </>
              )}
              <button
                className={`btn ${modal === "delete" ? "btn-danger" : "btn-primary"}`}
              >
                Confirm
              </button>
            </form>
          )}
        </Modal>
      )}
    </div>
  );
}
