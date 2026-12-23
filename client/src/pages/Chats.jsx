import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useSelector } from "react-redux";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowLeft,
  MessageCircle,
  Phone,
  Search,
  Video,
  X,
} from "lucide-react";
import { Avatar, Busy, Empty } from "../components/common";
import { NotificationsDrawer } from "../components/NotificationsDrawer";
import { useCalls } from "../components/Calls";
import { useData, action } from "../hooks/useData";
import { emit, refresh, request, showError, socket, store, toast } from "../store";
import { ChatSidebar } from "../components/chat/ChatSidebar";
import { MessageTimeline } from "../components/chat/MessageTimeline";
import { MessageContextMenu } from "../components/chat/MessageBubble";
import { ChatComposer } from "../components/chat/ChatComposer";
import { DetailsDrawer } from "../components/chat/DetailsDrawer";
import { ChatModals } from "../components/chat/ChatModals";
import { ImageLightbox } from "../components/chat/ImageLightbox";
import {
  mergeMessage,
  mergeMessages,
  nameOf,
  newClientId,
} from "../components/chat/chatUtils";

export function Chats({ groupsOnly = false }) {
  const { id } = useParams();
  const user = useSelector((state) => state.user);
  const navigate = useNavigate();
  const calls = useCalls();
  const listings = useData("/chat/conversations");
  const connections = useData("/users/connections");
  const notifications = useData("/users/notifications", []);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const [messages, setMessages] = useState([]);
  const [callHistory, setCallHistory] = useState([]);
  const [cursor, setCursor] = useState(null);
  const [historyError, setHistoryError] = useState("");
  const [more, setMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [text, setText] = useState("");
  const [typingByConvo, setTypingByConvo] = useState({});
  const [reply, setReply] = useState(null);
  const [modal, setModal] = useState(null);
  const [contextMenu, setContextMenu] = useState(null);
  const [lightboxImage, setLightboxImage] = useState(null);
  const [actionPending, setActionPending] = useState(false);
  const [details, setDetails] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [file, setFile] = useState(null);
  const [progress, setProgress] = useState(0);
  const [uploading, setUploading] = useState(false);
  const [messageQuery, setMessageQuery] = useState("");
  const [selected, setSelected] = useState([]);
  const [emoji, setEmoji] = useState(false);
  const [showScrollBottom, setShowScrollBottom] = useState(false);
  const [unreadIncoming, setUnreadIncoming] = useState(0);
  const listRef = useRef(null);
  const innerRef = useRef(null);
  const fileRef = useRef(null);
  const composerInputRef = useRef(null);
  const searchInputRef = useRef(null);
  const highlightTimer = useRef(null);
  const [highlightedId, setHighlightedId] = useState(null);
  const abortRef = useRef(null);
  const typingTimers = useRef({});
  const searchTimer = useRef(null);
  const messageRef = useRef([]);
  const historyRequest = useRef(null);
  const appliedSearch = useRef("");
  const readIds = useRef(new Set());
  const outgoingTyping = useRef(0);
  const stickToBottomRef = useRef(true);
  const initialPositionedRef = useRef(false);
  const pendingScrollRef = useRef(null);
  const prependSnapshotRef = useRef(null);
  const lastScrollTopRef = useRef(0);
  const loadedIdRef = useRef(null);
  const current = useRef(id);
  current.current = id;

  const conversation = listings.data.find((row) => row._id === id);
  const peerRelation = conversation?.peer
    ? connections.data.find((row) => row.user?._id === conversation.peer._id)
    : null;
  const directDisconnected =
    conversation?.type === "direct" && conversation.connected === false;
  const groupMembers = useData(
    id && conversation?.type === "group" ? `/chat/${id}/members` : null,
  );
  const shared = useData(id && details ? `/chat/${id}/shared` : null, {
    attachments: [],
    links: [],
  });
  const unreadNotifications = notifications.data.filter(
    (row) => !row.readAt,
  ).length;

  const timeline = [
    ...messages.map((row) => ({ ...row, kind: "message" })),
    ...callHistory.map((row) => ({ ...row, kind: "call" })),
  ].sort(
    (a, b) =>
      new Date(a.createdAt) - new Date(b.createdAt) ||
      String(a._id).localeCompare(String(b._id)),
  );

  const updateMessages = (rows) => {
    setMessages((old) => {
      const next = rows(old);
      messageRef.current = next;
      return next;
    });
  };

  const scrollBottom = (behavior = "auto") => {
    const el = listRef.current;
    if (!el) return;
    if (
      behavior === "smooth" &&
      !window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
    } else {
      el.scrollTop = el.scrollHeight;
    }
    lastScrollTopRef.current = el.scrollTop;
  };

  const requestScroll = (behavior = "auto") => {
    pendingScrollRef.current =
      pendingScrollRef.current === "auto" ? "auto" : behavior;
  };

  function markRead(rows, conversationId = id) {
    if (document.hidden || !conversationId) return;
    const ids = rows
      .filter(
        (row) =>
          row.sender?._id &&
          row.sender._id !== user._id &&
          !row.state &&
          !readIds.current.has(row._id),
      )
      .map((row) => row._id);
    if (!ids.length) return;
    for (const messageId of ids) readIds.current.add(messageId);
    const marked = readIds.current;
    for (let offset = 0; offset < ids.length; offset += 100) {
      const batch = ids.slice(offset, offset + 100);
      request("post", `/chat/${conversationId}/read`, { messages: batch })
        .then(() => {
          listings.setData((rows) =>
            rows.map((row) =>
              row._id === conversationId
                ? {
                    ...row,
                    unreadCount: 0,
                    settings: { ...row.settings, unread: false },
                  }
                : row,
            ),
          );
        })
        .catch(() => batch.forEach((messageId) => marked.delete(messageId)));
    }
  }

  async function load(
    before,
    search = "",
    background = false,
    replace = false,
  ) {
    if (!id) return;
    const activeId = id;
    const key = `${id}:${before || "latest"}:${search}`;
    if (historyRequest.current?.key === key) return;
    historyRequest.current?.controller.abort();
    const ticket = { key, controller: new AbortController() };
    historyRequest.current = ticket;
    setHistoryError("");
    if (!background) setLoading(true);
    try {
      const data = await request("get", `/chat/${id}/messages`, null, {
        params: { before, q: search || undefined },
        signal: ticket.controller.signal,
      });
      if (current.current !== activeId || historyRequest.current !== ticket)
        return;
      if (before && listRef.current) {
        prependSnapshotRef.current = {
          prevHeight: listRef.current.scrollHeight,
          prevTop: listRef.current.scrollTop,
        };
      } else if (!background) {
        loadedIdRef.current = activeId;
        stickToBottomRef.current = true;
        initialPositionedRef.current = false;
        setShowScrollBottom(false);
        setUnreadIncoming(0);
        requestScroll("auto");
      } else if (
        stickToBottomRef.current &&
        (data.messages.length || data.calls?.length)
      ) {
        loadedIdRef.current = activeId;
        requestScroll("auto");
      } else {
        loadedIdRef.current = activeId;
      }
      updateMessages((old) =>
        mergeMessages(
          replace ? old.filter((row) => row.state) : old,
          data.messages,
        ),
      );
      setCallHistory((old) => [
        ...new Map(
          [...(replace ? [] : old), ...(data.calls || [])].map((call) => [
            call._id,
            call,
          ]),
        ).values(),
      ]);
      setCursor((old) =>
        background && old
          ? old
          : data.nextCursor || (data.hasMore ? data.messages[0]?._id : null),
      );
      setMore((old) => (background && old ? old : data.hasMore));
      markRead(data.messages, activeId);
    } catch (err) {
      if (!ticket.controller.signal.aborted && current.current === activeId) {
        setHistoryError("Unable to load messages. Try again.");
        if (!background) showError(err);
      }
    } finally {
      if (historyRequest.current === ticket) {
        historyRequest.current = null;
        setLoading(false);
      }
    }
  }

  useEffect(() => {
    setReply(null);
    setFile(null);
    setSelected([]);
    setMessageQuery("");
    setSearchOpen(false);
    setDetails(false);
    setMessages([]);
    setCallHistory([]);
    setCursor(null);
    setMore(false);
    setHistoryError("");
    setModal(null);
    setContextMenu(null);
    setShowScrollBottom(false);
    setUnreadIncoming(0);
    stickToBottomRef.current = true;
    initialPositionedRef.current = false;
    pendingScrollRef.current = null;
    prependSnapshotRef.current = null;
    lastScrollTopRef.current = 0;
    loadedIdRef.current = null;
    messageRef.current = [];
    readIds.current = new Set();
    appliedSearch.current = "";
    load();
    return () => {
      historyRequest.current?.controller.abort();
      historyRequest.current = null;
      clearTimeout(searchTimer.current);
    };
  }, [id]);

  useEffect(() => {
    if (searchOpen) {
      requestAnimationFrame(() => searchInputRef.current?.focus());
    }
  }, [searchOpen]);

  useEffect(() => {
    const visible = () => {
      if (!document.hidden && id) markRead(messageRef.current);
    };
    document.addEventListener("visibilitychange", visible);
    return () => document.removeEventListener("visibilitychange", visible);
  }, [id]);

  useLayoutEffect(() => {
    const el = listRef.current;
    if (!el) return;
    if (prependSnapshotRef.current) {
      const { prevHeight, prevTop } = prependSnapshotRef.current;
      prependSnapshotRef.current = null;
      el.scrollTop = prevTop + (el.scrollHeight - prevHeight);
      lastScrollTopRef.current = el.scrollTop;
      return;
    }
    if (!initialPositionedRef.current && !loading && loadedIdRef.current === id) {
      el.scrollTop = el.scrollHeight;
      lastScrollTopRef.current = el.scrollTop;
      initialPositionedRef.current = true;
      stickToBottomRef.current = true;
      pendingScrollRef.current = null;
      setShowScrollBottom(false);
      setUnreadIncoming(0);
      return;
    }
    if (pendingScrollRef.current) {
      const behavior = pendingScrollRef.current;
      pendingScrollRef.current = null;
      scrollBottom(behavior);
    }
  }, [id, conversation?._id, timeline.length, loading]);

  useEffect(() => {
    const el = listRef.current;
    const inner = innerRef.current;
    if (!el || !inner || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      if (
        initialPositionedRef.current &&
        stickToBottomRef.current &&
        !prependSnapshotRef.current
      ) {
        el.scrollTop = el.scrollHeight;
        lastScrollTopRef.current = el.scrollTop;
      }
    });
    observer.observe(inner);
    observer.observe(el);
    return () => observer.disconnect();
  }, [id, conversation?._id]);

  useEffect(() => {
    const receive = (message) => {
      listings.reload();
      if (message.conversation) {
        clearTimeout(typingTimers.current[message.conversation]);
        setTypingByConvo((prev) => {
          if (!prev[message.conversation]) return prev;
          const next = { ...prev };
          delete next[message.conversation];
          return next;
        });
      }
      if (message.conversation !== id) return;
      const own = message.sender?._id === user._id;
      if (own || stickToBottomRef.current) {
        stickToBottomRef.current = true;
        requestScroll("smooth");
      } else {
        setUnreadIncoming((count) => count + 1);
      }
      updateMessages((old) => mergeMessages(old, [message]));
      markRead([message]);
    };
    const changed = (message) => {
      listings.reload();
      if (message.conversation === id)
        updateMessages((old) =>
          old.map((row) =>
            row._id === message._id ? mergeMessage(row, message) : row,
          ),
        );
    };
    const receipt = (row) => {
      updateMessages((old) =>
        old.map((message) =>
          message._id === row.message
            ? mergeMessage(message, { receipts: [row] })
            : message,
        ),
      );
      listings.setData((rows) =>
        rows.map((item) =>
          item.last?._id === row.message
            ? { ...item, last: mergeMessage(item.last, { receipts: [row] }) }
            : item,
        ),
      );
    };
    const typingEvent = (row) => {
      if (!row?.conversation || row.user === user._id) return;
      clearTimeout(typingTimers.current[row.conversation]);
      if (row.typing) {
        setTypingByConvo((prev) => ({
          ...prev,
          [row.conversation]: { user: row.user, name: row.name },
        }));
        if (row.conversation === id && stickToBottomRef.current) {
          requestScroll("smooth");
        }
        typingTimers.current[row.conversation] = setTimeout(() => {
          setTypingByConvo((prev) => {
            if (!prev[row.conversation]) return prev;
            const next = { ...prev };
            delete next[row.conversation];
            return next;
          });
        }, 3500);
      } else {
        setTypingByConvo((prev) => {
          if (!prev[row.conversation]) return prev;
          const next = { ...prev };
          delete next[row.conversation];
          return next;
        });
      }
    };
    const sync = () => {
      listings.reload();
      if (!appliedSearch.current) load(undefined, "", true);
    };
    const hidden = (row) => {
      if (row.conversation === id)
        updateMessages((old) =>
          old.filter((message) => message._id !== row._id),
        );
      listings.reload();
    };
    const callChanged = (row) => {
      if (row.conversation === id && !appliedSearch.current) {
        if (stickToBottomRef.current) requestScroll("smooth");
        setCallHistory((old) => [
          ...new Map([...old, row].map((call) => [call._id, call])).values(),
        ]);
      }
      listings.reload();
    };
    const bindings = {
      message: receive,
      "message:update": changed,
      "message:hidden": hidden,
      "call:history": callChanged,
      receipt,
      typing: typingEvent,
      conversation: () => {
        listings.reload();
        connections.reload();
      },
      connect: sync,
      notification: () => {
        listings.reload();
        connections.reload();
        notifications.reload();
      },
      presence: (presence) => {
        listings.setData((rows) =>
          rows.map((row) =>
            row.peer?._id === presence.user
              ? {
                  ...row,
                  peer: {
                    ...row.peer,
                    online: presence.online,
                    lastSeen: presence.lastSeen,
                  },
                }
              : row,
          ),
        );
        connections.setData((rows) =>
          rows.map((row) =>
            row.user?._id === presence.user
              ? {
                  ...row,
                  user: {
                    ...row.user,
                    online: presence.online,
                    lastSeen: presence.lastSeen,
                  },
                }
              : row,
          ),
        );
      },
    };
    Object.entries(bindings).forEach(([event, fn]) => socket.on(event, fn));
    return () =>
      Object.entries(bindings).forEach(([event, fn]) => socket.off(event, fn));
  }, [id, user._id]);

  function type(value) {
    setText(value);
    if (id && (!value || Date.now() - outgoingTyping.current > 1500)) {
      outgoingTyping.current = Date.now();
      emit("typing", { conversation: id, typing: Boolean(value) }).catch(
        () => {},
      );
    }
  }

  function handleSearchChange(value) {
    setMessageQuery(value);
    clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(() => {
      const next = value.trim();
      if (next !== appliedSearch.current) {
        appliedSearch.current = next;
        load(undefined, next, false, true);
      }
    }, 280);
  }

  function clearSearch() {
    clearTimeout(searchTimer.current);
    setMessageQuery("");
    if (appliedSearch.current) {
      appliedSearch.current = "";
      load(undefined, "", false, true);
    }
  }

  async function sendPayload(payload) {
    if (!socket.connected) {
      if (store.getState().token) socket.connect();
      return request("post", "/chat/messages", payload);
    }
    try {
      return await emit("message:send", payload);
    } catch (err) {
      if (
        !["Connection unavailable", "Session expired", "Unauthorized"].includes(
          err?.message,
        )
      )
        throw err;
      if (err?.message !== "Connection unavailable")
        await refresh().catch(() => {});
      return request("post", "/chat/messages", payload);
    }
  }

  async function send(input, existing) {
    const payload = {
      conversation: id,
      clientId: existing?.clientId || newClientId(),
      text: input.text || "",
      ...(input.media && { media: input.media._id }),
      ...(input.replyTo && { replyTo: input.replyTo }),
      ...(input.forward && { forward: input.forward }),
    };
    const optimistic = {
      ...payload,
      _id: payload.clientId,
      sender: { _id: user._id, name: user.name },
      createdAt: new Date().toISOString(),
      media: input.media,
      state: "sending",
    };
    stickToBottomRef.current = true;
    setShowScrollBottom(false);
    setUnreadIncoming(0);
    requestScroll("smooth");
    updateMessages((old) =>
      existing
        ? old.map((row) => (row._id === existing._id ? optimistic : row))
        : [...old, optimistic],
    );
    try {
      const row = await sendPayload(payload);
      updateMessages((old) =>
        old.map((message) =>
          message.clientId === payload.clientId
            ? mergeMessage(message, { ...row, state: undefined })
            : message,
        ),
      );
      listings.reload();
    } catch (err) {
      updateMessages((old) =>
        old.map((message) =>
          message.clientId === payload.clientId && message.state === "sending"
            ? { ...message, state: "failed" }
            : message,
        ),
      );
      showError(err);
    }
  }

  async function upload(value, category = "attachment") {
    setUploading(true);
    setProgress(0);
    abortRef.current = new AbortController();
    try {
      const form = new FormData();
      form.append("conversation", id);
      form.append("category", category);
      form.append("file", value);
      const result = await request("post", "/media", form, {
        signal: abortRef.current.signal,
        onUploadProgress: (event) =>
          setProgress(Math.round((event.progress || 0) * 100)),
      });
      await send({ text: text.trim(), media: result, replyTo: reply?._id });
      setText("");
      setReply(null);
      setFile(null);
    } catch (err) {
      showError(err);
      throw err;
    } finally {
      setUploading(false);
    }
  }

  function submit(event) {
    event.preventDefault();
    if (uploading) return;
    composerInputRef.current?.focus({ preventScroll: true });
    if (file) {
      upload(file).catch(() => {});
      return;
    }
    if (!text.trim()) return;
    send({ text: text.trim(), replyTo: reply?._id });
    setText("");
    setReply(null);
    emit("typing", { conversation: id, typing: false }).catch(() => {});
  }

  const select = (messageId) =>
    setSelected((old) =>
      old.includes(messageId)
        ? old.filter((value) => value !== messageId)
        : [...old, messageId],
    );

  async function bulkDeleteForMe() {
    if (!selected.length) return;
    setActionPending(true);
    const ids = [...selected];
    const succeeded = [];
    const failed = [];
    for (const messageId of ids) {
      try {
        await request("patch", `/chat/messages/${messageId}`, {
          action: "hide",
        });
        succeeded.push(messageId);
      } catch {
        failed.push(messageId);
      }
    }
    if (succeeded.length) {
      updateMessages((old) =>
        old.filter((row) => !succeeded.includes(row._id)),
      );
      listings.reload();
    }
    setSelected(failed);
    setActionPending(false);
    if (failed.length) {
      store.dispatch(
        toast(`Deleted ${succeeded.length}; ${failed.length} failed`),
      );
    } else {
      store.dispatch(
        toast(
          succeeded.length === 1
            ? "Message deleted for you"
            : `${succeeded.length} messages deleted for you`,
        ),
      );
    }
  }

  async function messageAction(message, kind, value) {
    try {
      if (kind === "reply") {
        setReply(message);
        setModal(null);
        requestAnimationFrame(() => composerInputRef.current?.focus());
        return;
      }
      if (kind === "copy") {
        await navigator.clipboard.writeText(message.text);
        store.dispatch(toast("Message copied"));
        setModal(null);
        return;
      }
      if (kind === "select") {
        select(message._id);
        setModal(null);
        return;
      }
      if (kind === "forward") {
        setModal({ type: "forward", message });
        return;
      }
      if (kind === "retry") {
        await send(
          {
            text: message.text,
            media: message.media,
            replyTo: message.replyTo,
          },
          message,
        );
        setModal(null);
        return;
      }
      setActionPending(true);
      const result = await request("patch", `/chat/messages/${message._id}`, {
        action: kind,
        ...value,
      });
      if (kind === "hide")
        updateMessages((old) => old.filter((row) => row._id !== message._id));
      else
        updateMessages((old) =>
          old.map((row) =>
            row._id === message._id ? mergeMessage(row, result) : row,
          ),
        );
      setModal(null);
      listings.reload();
    } catch (err) {
      showError(err);
    } finally {
      setActionPending(false);
    }
  }

  async function toggleSetting(key) {
    try {
      await action(
        "patch",
        `/chat/${id}/settings`,
        { [key]: !conversation.settings[key] },
        listings.reload,
      );
    } catch {}
  }

  async function createGroup(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    try {
      const row = await action(
        "post",
        "/chat/groups",
        {
          name: form.get("name"),
          description: form.get("description"),
          members: form.getAll("members"),
        },
        listings.reload,
      );
      setModal(null);
      navigate(`/app/chats/${row._id}`);
    } catch {}
  }

  function startDirect(targetUserId) {
    action("post", "/chat/direct", { user: targetUserId }, listings.reload)
      .then((value) => {
        setModal(null);
        navigate(`/app/chats/${value._id}`);
      })
      .catch(() => {});
  }

  const archivedCount = listings.data.filter(
    (row) => (!groupsOnly || row.type === "group") && row.settings.archived,
  ).length;

  const filtered = listings.data.filter(
    (row) =>
      (!groupsOnly || row.type === "group") &&
      (filter === "archived"
        ? row.settings.archived
        : !row.settings.archived) &&
      (filter !== "unread" || row.unreadCount || row.settings.unread) &&
      nameOf(row).toLowerCase().includes(query.toLowerCase()),
  );

  const activeTyping = id ? typingByConvo[id] || null : null;

  useEffect(() => {
    if (activeTyping && stickToBottomRef.current) {
      requestAnimationFrame(() => scrollBottom("smooth"));
    }
  }, [activeTyping?.user]);

  const onlineStatus = conversation?.peer?.online
    ? "Online"
    : conversation?.peer?.availability
      ? conversation.peer.availability
      : conversation?.description || "Group conversation";

  function handleJumpToMessage(messageId) {
    if (!messageId) return;
    const node = listRef.current?.querySelector(
      `[data-message-id="${messageId}"]`,
    );
    if (!node) return;
    node.scrollIntoView({ behavior: "smooth", block: "center" });
    setHighlightedId(messageId);
    clearTimeout(highlightTimer.current);
    highlightTimer.current = setTimeout(() => setHighlightedId(null), 1500);
  }

  function handleQuickReply(message) {
    setReply(message);
    requestAnimationFrame(() => composerInputRef.current?.focus());
  }

  function handleContextCommand(message, kind, extra) {
    setContextMenu(null);
    if (kind === "info") {
      setModal({ type: "info", message });
      return;
    }
    if (kind === "open-edit") {
      setModal({ type: "edit", message });
      return;
    }
    if (kind === "open-delete") {
      setModal({ type: "delete", mode: extra?.mode || "hide", message });
      return;
    }
    if (kind === "open-report") {
      setModal({ type: "report", message });
      return;
    }
    messageAction(message, kind, extra);
  }

  return (
    <div className={`chat-layout ${id ? "has-conversation" : ""}`}>
      <ChatSidebar
        user={user}
        groupsOnly={groupsOnly}
        activeId={id}
        listings={listings}
        filtered={filtered}
        connections={connections.data}
        query={query}
        onQueryChange={setQuery}
        filter={filter}
        onFilterChange={setFilter}
        archivedCount={archivedCount}
        unreadNotifications={unreadNotifications}
        typingByConvo={typingByConvo}
        onOpenNotifications={() => setNotifOpen(true)}
        onNewChat={() => setModal({ type: groupsOnly ? "group" : "new" })}
        onNewGroup={() => setModal({ type: "group" })}
        onOpenDirect={startDirect}
      />

      <section className="active-chat">
        {!conversation ? (
          id && listings.loading ? (
            <Busy />
          ) : (
            <div className="empty-chat-panel">
              <div className="empty-chat-obsidian" aria-hidden="true" />
              <div className="empty-chat-sheet">
                <Empty title="Start a real conversation" Icon={MessageCircle}>
                  Select a chat on the left or tap an active friend above to
                  jump right in.
                </Empty>
                <button
                  type="button"
                  className="cream-pill-btn mt-3"
                  onClick={() => setModal({ type: "new" })}
                >
                  New conversation
                </button>
              </div>
            </div>
          )
        ) : (
          <>
            {/* Dark Obsidian Chat Header */}
            <header className="chat-header-obsidian">
              <div className="chat-header-row">
                <button
                  type="button"
                  className="dark-circle-btn mobile-back"
                  aria-label="Back to conversations"
                  onClick={() => navigate("/app/chats")}
                >
                  <ArrowLeft size={18} />
                </button>

                <button
                  type="button"
                  className="chat-header-trigger"
                  onClick={() => setDetails(!details)}
                  aria-label={`Open info for ${nameOf(conversation)}`}
                  title="Conversation info"
                >
                  <span className="chat-header-avatar-outer">
                    <span className="chat-header-avatar-ring">
                      <Avatar
                        person={conversation.peer || conversation}
                        size={38}
                      />
                    </span>
                    {conversation.peer?.online && (
                      <i className="header-online-dot" />
                    )}
                  </span>

                  <span className="chat-header-person">
                    <strong>{nameOf(conversation)}</strong>
                    <AnimatePresence mode="wait" initial={false}>
                      {activeTyping ? (
                        <motion.small
                          key="typing"
                          className="typing-text header-typing-indicator"
                          initial={{ opacity: 0, y: 3 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -3 }}
                          transition={{ duration: 0.16 }}
                        >
                          <span>
                            {conversation.type === "group" && activeTyping.name
                              ? `${activeTyping.name.split(" ")[0]} typing`
                              : "typing"}
                          </span>
                          <span className="mini-typing-dots" aria-hidden="true">
                            <i className="kit-typing-dot mini" />
                            <i className="kit-typing-dot mini" />
                            <i className="kit-typing-dot mini" />
                          </span>
                        </motion.small>
                      ) : (
                        <motion.small
                          key="status"
                          initial={{ opacity: 0, y: 3 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -3 }}
                          transition={{ duration: 0.16 }}
                        >
                          {onlineStatus}
                        </motion.small>
                      )}
                    </AnimatePresence>
                  </span>
                </button>

                <div className="chat-header-actions">
                  <button
                    type="button"
                    className={`dark-circle-btn ${searchOpen ? "is-active" : ""}`}
                    aria-label="Search messages"
                    title="Search messages"
                    onClick={() => {
                      if (searchOpen) {
                        clearSearch();
                        setSearchOpen(false);
                      } else {
                        setSearchOpen(true);
                      }
                    }}
                  >
                    <Search size={17} />
                  </button>
                  {conversation.type === "direct" && (
                    <>
                      <button
                        type="button"
                        className="dark-circle-btn"
                        disabled={directDisconnected}
                        onClick={() =>
                          calls.start(id, "voice", conversation.peer)
                        }
                        aria-label="Voice call"
                        title="Voice call"
                      >
                        <Phone size={17} />
                      </button>
                      <button
                        type="button"
                        className="dark-circle-btn"
                        disabled={directDisconnected}
                        onClick={() =>
                          calls.start(id, "video", conversation.peer)
                        }
                        aria-label="Video call"
                        title="Video call"
                      >
                        <Video size={17} />
                      </button>
                    </>
                  )}
                </div>
              </div>

              <AnimatePresence>
                {searchOpen && (
                  <motion.div
                    className="header-search-bar"
                    initial={{ opacity: 0, height: 0, marginTop: 0 }}
                    animate={{ opacity: 1, height: "auto", marginTop: 10 }}
                    exit={{ opacity: 0, height: 0, marginTop: 0 }}
                    transition={{ duration: 0.18 }}
                  >
                    <div className="header-search-inner">
                      <Search size={15} />
                      <input
                        ref={searchInputRef}
                        value={messageQuery}
                        onChange={(event) =>
                          handleSearchChange(event.target.value)
                        }
                        onKeyDown={(event) => {
                          if (event.key === "Escape") {
                            clearSearch();
                            setSearchOpen(false);
                          }
                        }}
                        placeholder="Search in this conversation…"
                        aria-label="Search messages in conversation"
                      />
                      {messageQuery && (
                        <button
                          type="button"
                          className="header-search-clear"
                          aria-label="Clear search"
                          onClick={clearSearch}
                        >
                          <X size={14} />
                        </button>
                      )}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </header>

            {/* Overlapping Rounded White Chat Sheet */}
            <div className="chat-sheet">
              <MessageTimeline
                timeline={timeline}
                messages={messages}
                user={user}
                conversation={conversation}
                listRef={listRef}
                innerRef={innerRef}
                onScroll={() => {
                  const el = listRef.current;
                  if (!el) return;
                  const distanceFromBottom =
                    el.scrollHeight - el.scrollTop - el.clientHeight;
                  const scrolledUp = el.scrollTop < lastScrollTopRef.current - 2;
                  lastScrollTopRef.current = el.scrollTop;
                  if (distanceFromBottom <= 80) {
                    stickToBottomRef.current = true;
                    setShowScrollBottom(false);
                    setUnreadIncoming(0);
                  } else if (scrolledUp) {
                    stickToBottomRef.current = false;
                    setShowScrollBottom(true);
                  }
                  if (
                    initialPositionedRef.current &&
                    el.scrollTop < 35 &&
                    more &&
                    !loading &&
                    cursor
                  )
                    load(cursor, appliedSearch.current);
                }}
                more={more}
                cursor={cursor}
                loading={loading}
                historyError={historyError}
                onLoadOlder={() => load(cursor, appliedSearch.current)}
                onRetryHistory={() => load(undefined, appliedSearch.current)}
                onAction={(message, anchorRect, own) =>
                  setContextMenu({ message, anchorRect, own })
                }
                onReply={handleQuickReply}
                onJumpToMessage={handleJumpToMessage}
                highlightedId={highlightedId}
                onOpenImage={(image) => setLightboxImage(image)}
                selected={selected}
                onSelect={select}
                onRedial={(type, peer) => calls.start(id, type, peer)}
                showScrollBottom={showScrollBottom}
                unreadIncoming={unreadIncoming}
                onScrollBottom={() => {
                  stickToBottomRef.current = true;
                  setShowScrollBottom(false);
                  setUnreadIncoming(0);
                  scrollBottom("smooth");
                }}
                searchQuery={appliedSearch.current}
                isGroup={conversation.type === "group"}
                typingUser={activeTyping}
              />

              <AnimatePresence>
                {selected.length > 0 && (
                  <motion.div
                    className="selection-bar"
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 8 }}
                  >
                    <span>
                      <strong>{selected.length}</strong> selected
                    </span>
                    <div className="selection-bar-actions">
                    <button
                      type="button"
                      className="cream-pill-btn btn-sm-pill"
                      disabled={actionPending}
                      onClick={bulkDeleteForMe}
                    >
                      Delete for me
                    </button>
                    <button
                      type="button"
                      className="icon-button"
                      onClick={() => setSelected([])}
                      aria-label="Clear selection"
                    >
                      <X size={17} />
                    </button>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              <ChatComposer
                text={text}
                textareaRef={composerInputRef}
                currentUserId={user._id}
                onType={type}
                onSubmit={submit}
                reply={reply}
                onClearReply={() => setReply(null)}
                file={file}
                fileRef={fileRef}
                onFileChange={(event) => {
                  setFile(event.target.files[0]);
                  event.target.value = "";
                }}
                onClearFile={() => setFile(null)}
                uploading={uploading}
                progress={progress}
                onCancelUpload={() => abortRef.current?.abort()}
                emoji={emoji}
                onToggleEmoji={() => setEmoji(!emoji)}
                onPickEmoji={(value) => {
                  type(text + value);
                  setEmoji(false);
                }}
                onUploadVoice={upload}
                directDisconnected={directDisconnected}
                peerRelation={peerRelation}
                conversationName={nameOf(conversation)}
                onAcceptRequest={() =>
                  action(
                    "patch",
                    `/users/connections/${peerRelation._id}`,
                    { action: "accept" },
                    () => Promise.all([connections.reload(), listings.reload()]),
                  ).catch(() => {})
                }
                onReconnect={() =>
                  action(
                    "post",
                    "/users/connections",
                    { user: conversation.peer._id },
                    () => Promise.all([connections.reload(), listings.reload()]),
                  )
                    .then(() =>
                      store.dispatch(toast("Connection request sent")),
                    )
                    .catch(() => {})
                }
              />
            </div>
          </>
        )}
      </section>

      <DetailsDrawer
        open={details && Boolean(conversation)}
        conversation={conversation}
        user={user}
        shared={shared}
        groupMembers={groupMembers}
        directDisconnected={directDisconnected}
        onClose={() => setDetails(false)}
        onOpenImage={(image) => setLightboxImage(image)}
        onStartCall={(type) => calls.start(id, type, conversation.peer)}
        onOpenSearch={() => setSearchOpen(true)}
        onToggleSetting={toggleSetting}
        onClearHistory={() => {
          if (confirm("Clear your conversation history?"))
            action("patch", `/chat/${id}/settings`, { clear: true }, () => {
              clearSearch();
              load(undefined, "", false, true);
              listings.reload();
            }).catch(() => {});
        }}
        onReport={() => setModal({ type: "report" })}
        onBlock={() => {
          if (confirm("Block this user?"))
            action(
              "post",
              "/users/blocks",
              { user: conversation.peer._id },
              listings.reload,
            )
              .then(() => navigate("/app/chats"))
              .catch(() => {});
        }}
        onChangeRole={(row) =>
          action(
            "patch",
            `/chat/${id}/members/${row.user._id}`,
            { role: row.role === "admin" ? "member" : "admin" },
            groupMembers.reload,
          ).catch(() => {})
        }
        onRemoveMember={(row) =>
          action(
            "delete",
            `/chat/${id}/members/${row.user._id}`,
            null,
            groupMembers.reload,
          ).catch(() => {})
        }
        onAddMember={() => setModal({ type: "addMember" })}
        onCopyInvite={async () => {
          try {
            const data = await request("post", "/users/invitations", {
              conversation: id,
            });
            await navigator.clipboard.writeText(data.url);
            store.dispatch(toast("Invitation link copied"));
          } catch (err) {
            showError(err);
          }
        }}
        onEditGroup={() => setModal({ type: "groupEdit" })}
        onLeaveGroup={() =>
          action(
            "delete",
            `/chat/${id}/members/${user._id}`,
            null,
            listings.reload,
          )
            .then(() => navigate("/app/chats"))
            .catch(() => {})
        }
      />

      <MessageContextMenu
        menuState={contextMenu}
        own={Boolean(contextMenu?.own)}
        onClose={() => setContextMenu(null)}
        onCommand={handleContextCommand}
      />

      <ImageLightbox
        image={lightboxImage}
        onClose={() => setLightboxImage(null)}
      />

      <NotificationsDrawer
        open={notifOpen}
        onClose={() => {
          setNotifOpen(false);
          notifications.reload();
        }}
      />

      <ChatModals
        modal={modal}
        onClose={() => setModal(null)}
        setModal={setModal}
        user={user}
        conversation={conversation}
        listings={listings.data}
        connections={connections.data}
        groupMembers={groupMembers.data}
        actionPending={actionPending}
        onStartDirect={startDirect}
        onCreateGroup={createGroup}
        onUpdateGroup={(event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          action(
            "patch",
            `/chat/${id}/group`,
            {
              name: form.get("name"),
              description: form.get("description"),
              ...(conversation.settings.role === "admin" && {
                permissions: Object.fromEntries(
                  ["send", "edit", "add", "invite"].map((key) => [
                    key,
                    form.get(key),
                  ]),
                ),
              }),
            },
            listings.reload,
          )
            .then(() => setModal(null))
            .catch(() => {});
        }}
        onUploadGroupAvatar={async (event) => {
          const value = event.target.files[0];
          if (!value) return;
          const form = new FormData();
          form.append("file", value);
          form.append("category", "group-avatar");
          form.append("conversation", id);
          try {
            await request("post", "/media", form);
            await listings.reload();
            store.dispatch(toast("Group photo updated"));
          } catch (error) {
            showError(error);
          }
        }}
        onAddMember={(userId) =>
          action(
            "post",
            `/chat/${id}/members`,
            { user: userId },
            groupMembers.reload,
          )
            .then(() => setModal(null))
            .catch(() => {})
        }
        onMessageAction={messageAction}
        onForward={(targetConversationId, messageId) =>
          sendPayload({
            conversation: targetConversationId,
            clientId: newClientId(),
            forward: messageId,
          })
            .then(() => {
              setModal(null);
              store.dispatch(toast("Message forwarded"));
            })
            .catch(showError)
        }
        onSubmitReport={(event) => {
          event.preventDefault();
          const data = Object.fromEntries(new FormData(event.currentTarget));
          action("post", "/users/reports", {
            ...data,
            conversation: id,
            ...(conversation.peer && { target: conversation.peer._id }),
            ...(modal.message && { message: modal.message._id }),
          })
            .then(() => {
              setModal(null);
              store.dispatch(toast("Report submitted"));
            })
            .catch(() => {});
        }}
      />
    </div>
  );
}
