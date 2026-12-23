import React, { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  AnimatePresence,
  motion,
  useMotionValue,
  animate,
} from "framer-motion";
import {
  Bell,
  ChevronDown,
  MessageCircle,
  MessageSquarePlus,
  MoreVertical,
  Pin,
  Plus,
  Search,
  Settings,
  Users,
} from "lucide-react";
import { Avatar, Empty } from "../common";
import { MessageReceipt } from "./MessageBubble";
import {
  avatarToneClass,
  callSummary,
  firstNameOf,
  nameOf,
  timeOf,
} from "./chatUtils";

const SHEET_SPRING = {
  type: "spring",
  stiffness: 260,
  damping: 28,
  mass: 0.85,
};

function SolidChatPlusIcon() {
  return (
    <svg
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M5 4.5H19C20.38 4.5 21.5 5.62 21.5 7V15.5C21.5 16.88 20.38 18 19 18H9.2L4.6 21.3C4.02 21.72 3.2 21.3 3.2 20.58V7C3.2 5.62 4.32 4.5 5.7 4.5H5Z"
        fill="#110B09"
      />
      <path
        d="M12.35 8.2V14.3M9.3 11.25H15.4"
        stroke="#FFF3D1"
        strokeWidth="2.3"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function ChatSidebar({
  user,
  groupsOnly,
  activeId,
  listings,
  filtered,
  connections,
  query,
  onQueryChange,
  filter,
  onFilterChange,
  unreadNotifications,
  typingByConvo = {},
  onOpenNotifications,
  onNewChat,
  onNewGroup,
  onOpenDirect,
}) {
  const navigate = useNavigate();
  const [activeOpen, setActiveOpen] = useState(false);
  const [fabOpen, setFabOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const scrollRef = useRef(null);
  const dragStartY = useRef(null);
  const dragStartX = useRef(null);
  const draggingRef = useRef(false);
  const fabWrapRef = useRef(null);
  const menuWrapRef = useRef(null);
  const sheetY = useMotionValue(0);

  const acceptedConnections = (connections || []).filter(
    (row) => row.state === "accepted" && row.user,
  );
  const activeStrip = [...acceptedConnections].sort(
    (a, b) => Number(Boolean(b.user?.online)) - Number(Boolean(a.user?.online)),
  );

  // Close header three-dots menu on outside click or Escape
  useEffect(() => {
    if (!menuOpen) return;
    const onDocDown = (event) => {
      if (!menuWrapRef.current?.contains(event.target)) setMenuOpen(false);
    };
    const onKey = (event) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("pointerdown", onDocDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDocDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [menuOpen]);

  // Close FAB popover on outside click or Escape
  useEffect(() => {
    if (!fabOpen) return;
    const onDocDown = (event) => {
      if (!fabWrapRef.current?.contains(event.target)) setFabOpen(false);
    };
    const onKey = (event) => {
      if (event.key === "Escape") setFabOpen(false);
    };
    document.addEventListener("pointerdown", onDocDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDocDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [fabOpen]);

  function settleSheet() {
    animate(sheetY, 0, SHEET_SPRING);
  }

  function startPull(clientY, clientX = 0, checkScrollTop = false) {
    if (checkScrollTop && (scrollRef.current?.scrollTop || 0) > 0) return;
    dragStartY.current = clientY;
    dragStartX.current = clientX;
    draggingRef.current = true;
  }

  function movePull(clientY, clientX = 0) {
    if (!draggingRef.current || dragStartY.current === null) return;
    const rawY = clientY - dragStartY.current;
    const rawX = clientX - (dragStartX.current ?? clientX);
    if (Math.abs(rawX) > Math.abs(rawY) && Math.abs(rawX) > 10) {
      cancelPull();
      return;
    }
    const threshold = 32;
    if (!activeOpen && rawY > 0) {
      const damped =
        rawY <= threshold
          ? rawY
          : threshold + Math.min((rawY - threshold) * 0.65, 58);
      sheetY.set(damped);
    } else if (activeOpen && rawY < 0) {
      const absY = Math.abs(rawY);
      const damped =
        absY <= threshold
          ? -absY
          : -(threshold + Math.min((absY - threshold) * 0.65, 42));
      sheetY.set(damped);
    }
  }

  function endPull(clientY) {
    if (!draggingRef.current || dragStartY.current === null) return;
    const delta = clientY - dragStartY.current;
    dragStartY.current = null;
    dragStartX.current = null;
    draggingRef.current = false;
    settleSheet();
    if (!activeOpen && delta > 44) setActiveOpen(true);
    else if (activeOpen && delta < -30) setActiveOpen(false);
  }

  function cancelPull() {
    if (!draggingRef.current) return;
    dragStartY.current = null;
    dragStartX.current = null;
    draggingRef.current = false;
    settleSheet();
  }

  return (
    <aside className="conversation-list">
      {/* Dark Obsidian Espresso Header */}
      <div className="sidebar-obsidian">
        <header className="sidebar-top-row">
          <div className="sidebar-greeting">
            <span className="greeting-eyebrow">
              Welcome {firstNameOf(user)}
            </span>
            <h1>{groupsOnly ? "Groups" : "Kit"}</h1>
          </div>
          <div className="sidebar-menu-wrap" ref={menuWrapRef}>
            <button
              type="button"
              className={`dark-circle-btn notif-trigger ${menuOpen ? "is-active" : ""}`}
              aria-label="More options"
              aria-expanded={menuOpen}
              aria-haspopup="menu"
              onClick={() => setMenuOpen((open) => !open)}
            >
              <MoreVertical size={18} />
              {unreadNotifications > 0 && !menuOpen && (
                <span className="notif-trigger-dot" />
              )}
            </button>
            <AnimatePresence>
              {menuOpen && (
                <motion.div
                  className="sidebar-dropdown"
                  role="menu"
                  aria-label="Chat options"
                  initial={{ opacity: 0, scale: 0.94, y: -6 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.94, y: -6 }}
                  transition={{ type: "spring", stiffness: 460, damping: 32 }}
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      onNewGroup();
                    }}
                  >
                    <Users size={16} />
                    <span>New group</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      onOpenNotifications();
                    }}
                  >
                    <Bell size={16} />
                    <span>Notifications</span>
                    {unreadNotifications > 0 && (
                      <span className="dropdown-lav-dot" aria-label={`${unreadNotifications} unread`} />
                    )}
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      navigate("/app/settings");
                    }}
                  >
                    <Settings size={16} />
                    <span>Settings</span>
                  </button>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </header>

        {/* Silky GPU-friendly grid-template-rows reveal for Active strip */}
        <div
          className={`story-collapse ${activeOpen ? "is-open" : ""}`}
          aria-hidden={!activeOpen}
        >
          <div className="story-collapse-inner">
            <motion.div
              className="story-strip-content"
              initial={false}
              animate={
                activeOpen
                  ? { opacity: 1, scale: 1, y: 0 }
                  : { opacity: 0, scale: 0.96, y: -12 }
              }
              transition={SHEET_SPRING}
            >
              <div className="story-strip-header">
                <span>Active</span>
                <Link to="/app/connections" tabIndex={activeOpen ? 0 : -1}>
                  See all
                </Link>
              </div>
              <div
                className="story-strip"
                role="list"
                aria-label="Active connections"
              >
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.94 }}
                  className="story-item story-add"
                  onClick={onNewChat}
                  role="listitem"
                  aria-label="New conversation"
                  tabIndex={activeOpen ? 0 : -1}
                >
                  <span className="story-ring story-ring-add">
                    <Plus size={20} />
                  </span>
                  <small>New</small>
                </motion.button>

                {activeStrip.slice(0, 12).map((row) => {
                  const person = row.user;
                  return (
                    <motion.button
                      key={row._id}
                      type="button"
                      whileTap={{ scale: 0.94 }}
                      className="story-item"
                      role="listitem"
                      tabIndex={activeOpen ? 0 : -1}
                      onClick={() => onOpenDirect(person._id)}
                      title={person.name}
                    >
                      <span
                        className={`story-ring ${avatarToneClass(person._id)} ${person.online ? "is-online" : ""}`}
                      >
                        <Avatar person={person} size={46} />
                        {person.online && <i className="story-online-dot" />}
                      </span>
                      <small>{person.name.split(" ")[0]}</small>
                    </motion.button>
                  );
                })}
              </div>
            </motion.div>
          </div>
        </div>
      </div>

      {/* Overlapping Rounded White Sheet */}
      <motion.div
        className="sidebar-sheet"
        style={{ y: sheetY }}
        onTouchStart={(event) =>
          startPull(event.touches[0].clientY, event.touches[0].clientX, true)
        }
        onTouchMove={(event) =>
          movePull(event.touches[0].clientY, event.touches[0].clientX)
        }
        onTouchEnd={(event) => endPull(event.changedTouches[0].clientY)}
        onTouchCancel={cancelPull}
      >
        {/* Subtle Drag Handle Pill (pull down or click to toggle Active strip) */}
        <div
          className="sheet-grab-area"
          onPointerDown={(event) => {
            if (event.button > 0) return;
            event.currentTarget.setPointerCapture?.(event.pointerId);
            startPull(event.clientY, event.clientX, false);
          }}
          onPointerMove={(event) => movePull(event.clientY, event.clientX)}
          onPointerUp={(event) => {
            const moved =
              dragStartY.current !== null &&
              Math.abs(event.clientY - dragStartY.current) > 8;
            endPull(event.clientY);
            if (!moved) setActiveOpen((open) => !open);
          }}
          onPointerCancel={cancelPull}
        >
          <button
            type="button"
            className="sheet-handle-btn"
            aria-expanded={activeOpen}
            aria-label={
              activeOpen ? "Hide active contacts" : "Show active contacts"
            }
            onClick={(event) => {
              // Keyboard click (detail === 0) toggles cleanly
              if (event.detail === 0) setActiveOpen((open) => !open);
            }}
          >
            <span className="sheet-handle-pill" />
            <motion.span
              className="sheet-handle-chevron-wrap"
              initial={false}
              animate={{ rotate: activeOpen ? 180 : 0 }}
              transition={SHEET_SPRING}
            >
              <ChevronDown size={13} className="sheet-handle-chevron" />
            </motion.span>
          </button>
        </div>

        <div className="sheet-header-row">
          <h2>
            {filter === "archived"
              ? "Archived"
              : groupsOnly
                ? "Your Groups"
                : "Recent Chat"}
          </h2>
        </div>

        <div className="search-box pill-search">
          <Search size={16} />
          <input
            value={query}
            onChange={(event) => onQueryChange(event.target.value)}
            placeholder="Search conversations…"
            aria-label="Search conversations"
          />
        </div>

        <div
          className="chat-filters pill-tabs"
          role="tablist"
          aria-label="Conversation filters"
        >
          {[
            ["all", "All"],
            ["unread", "Unread"],
            ["archived", "Archived"],
          ].map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={filter === key}
              className={filter === key ? "active" : ""}
              onClick={() => onFilterChange(key)}
            >
              {filter === key && (
                <motion.span
                  layoutId={groupsOnly ? "groupFilterPill" : "chatFilterPill"}
                  className="pill-tab-bg"
                  transition={{ type: "spring", stiffness: 450, damping: 34 }}
                />
              )}
              <span className="pill-tab-label">{label}</span>
            </button>
          ))}
        </div>

        <div
          ref={scrollRef}
          className="conversation-scroll chat-list-scroll"
          onScroll={() => {
            if (activeOpen && (scrollRef.current?.scrollTop || 0) > 16) {
              setActiveOpen(false);
            }
          }}
        >
          {listings.loading && !listings.data.length ? (
            <div className="skeleton-list">
              {[0, 1, 2, 3, 4].map((idx) => (
                <div className="skeleton-row" key={idx}>
                  <span className="skeleton-circle" />
                  <div className="skeleton-lines">
                    <span className="skeleton-bar w-60" />
                    <span className="skeleton-bar w-80" />
                  </div>
                </div>
              ))}
            </div>
          ) : listings.error && !listings.data.length ? (
            <div className="chat-history-error">
              Unable to load conversations.{" "}
              <button
                type="button"
                className="text-link"
                onClick={listings.reload}
              >
                Retry
              </button>
            </div>
          ) : filtered.length ? (
            filtered.map((row, idx) => {
              const lastCall =
                row.lastCall &&
                (!row.last ||
                  new Date(row.lastCall.createdAt) >
                    new Date(row.last.createdAt))
                  ? row.lastCall
                  : null;
              const tone = avatarToneClass(row.peer?._id || row._id);
              const unread = row.unreadCount || (row.settings.unread ? 1 : 0);
              return (
                <motion.div
                  key={row._id}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{
                    duration: 0.22,
                    delay: Math.min(idx * 0.025, 0.2),
                  }}
                >
                  <Link
                    to={`/app/chats/${row._id}`}
                    className={`conversation-item ${activeId === row._id ? "active" : ""}`}
                  >
                    <span className={`convo-avatar-wrap ${tone}`}>
                      <Avatar person={row.peer || row} size={46} />
                      {row.peer?.online && <i className="avatar-online-dot" />}
                    </span>
                    <div className="convo-body">
                      <div className="convo-top">
                        <strong>{nameOf(row)}</strong>
                        <small className="convo-time">
                          {timeOf(lastCall?.createdAt || row.last?.createdAt)}
                        </small>
                      </div>
                      <div className="convo-bottom">
                        {typingByConvo[row._id] ? (
                          <span className="sidebar-typing-preview">
                            <span>
                              {row.type === "group" &&
                              typingByConvo[row._id].name
                                ? `${typingByConvo[row._id].name.split(" ")[0]} typing`
                                : "typing"}
                            </span>
                            <span className="mini-typing-dots" aria-hidden="true">
                              <i className="kit-typing-dot mini" />
                              <i className="kit-typing-dot mini" />
                              <i className="kit-typing-dot mini" />
                            </span>
                          </span>
                        ) : (
                          <span className="conversation-preview">
                            {lastCall
                              ? `${callSummary(lastCall, user._id).name} · ${callSummary(lastCall, user._id).status}`
                              : row.last?.deletedAt
                                ? "Message deleted"
                                : row.last?.text ||
                                  row.last?.media?.filename ||
                                  "Start a conversation"}
                          </span>
                        )}
                        <span className="convo-indicators">
                          {row.settings.pinned && <Pin size={12} />}
                          {!lastCall &&
                            row.last?.sender?._id === user._id &&
                            !row.last.deletedAt && (
                              <MessageReceipt message={row.last} />
                            )}
                          {unread > 0 && (
                            <span className="unread-count">{unread}</span>
                          )}
                        </span>
                      </div>
                    </div>
                  </Link>
                </motion.div>
              );
            })
          ) : (
            <Empty title="No conversations yet" Icon={MessageCircle}>
              {filter === "archived"
                ? "Archived conversations will appear here."
                : "Tap the + button below to start a chat or create a group."}
            </Empty>
          )}
        </div>

        {/* Floating Circular New Chat / Group FAB */}
        <div className="chat-fab-wrap" ref={fabWrapRef}>
          <AnimatePresence>
            {fabOpen && (
              <motion.div
                className="chat-fab-menu"
                initial={{ opacity: 0, y: 10, scale: 0.94 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 8, scale: 0.94 }}
                transition={{ type: "spring", stiffness: 460, damping: 32 }}
              >
                <button
                  type="button"
                  onClick={() => {
                    setFabOpen(false);
                    onNewChat();
                  }}
                >
                  <MessageSquarePlus size={16} />
                  <span>New chat</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setFabOpen(false);
                    onNewGroup();
                  }}
                >
                  <Users size={16} />
                  <span>Create a group</span>
                </button>
              </motion.div>
            )}
          </AnimatePresence>
          <motion.button
            type="button"
            className={`chat-fab ${fabOpen ? "is-open" : ""}`}
            whileTap={{ scale: 0.92 }}
            aria-label="New conversation"
            aria-expanded={fabOpen}
            title="New chat or group"
            onClick={() => setFabOpen((open) => !open)}
          >
            <SolidChatPlusIcon />
          </motion.button>
        </div>
      </motion.div>
    </aside>
  );
}
