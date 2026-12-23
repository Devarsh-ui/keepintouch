import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useSelector } from "react-redux";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowLeft,
  Check,
  CheckCheck,
  CheckSquare,
  ChevronDown,
  Copy,
  Download,
  Ellipsis,
  FileText,
  Flag,
  Forward,
  Info,
  MessageCircle,
  Mic,
  Paperclip,
  Phone,
  PhoneIncoming,
  PhoneOutgoing,
  Pencil,
  Pin,
  Play,
  Plus,
  Reply,
  Search,
  Send,
  Smile,
  Trash2,
  Users,
  Video,
  X,
} from "lucide-react";
import {
  Avatar,
  Busy,
  Empty,
  Field,
  Modal,
  dateText,
} from "../components/common";
import { VoiceRecorder } from "../components/VoiceRecorder";
import { VoicePlayer } from "../components/VoicePlayer";
import { useCalls } from "../components/Calls";
import { useData, action } from "../hooks/useData";
import {
  emit,
  isPwaStandalone,
  refresh,
  request,
  showError,
  socket,
  store,
  toast,
} from "../store";

const nameOf = (conversation) =>
  conversation?.peer?.name || conversation?.name || "Conversation";
function mediaPreviewLabel(media) {
  if (!media) return "";
  if (media.category === "voice" || media.mime?.startsWith("audio/"))
    return "Voice message";
  if (media.mime?.startsWith("image/")) return "Photo";
  if (media.mime?.startsWith("video/")) return "Video";
  return media.filename || "Attachment";
}
function newClientId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function")
    return crypto.randomUUID();
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
const timeOf = (value) =>
  value
    ? new Date(value).toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
      })
    : "";
function mergeMessage(previous, next) {
  const receipts = new Map();
  for (const receipt of [
    ...(previous?.receipts || []),
    ...(next.receipts || []),
  ]) {
    const old = receipts.get(receipt.user);
    receipts.set(receipt.user, {
      ...old,
      ...receipt,
      deliveredAt: receipt.deliveredAt || old?.deliveredAt,
      readAt: receipt.readAt || old?.readAt,
    });
  }
  return { ...previous, ...next, receipts: [...receipts.values()] };
}
function mergeMessages(previous, incoming) {
  const rows = new Map(previous.map((row) => [row.clientId || row._id, row]));
  for (const row of incoming) {
    const key = row.clientId || row._id;
    rows.set(key, mergeMessage(rows.get(key), { ...row, state: undefined }));
  }
  return [...rows.values()].sort(
    (a, b) =>
      new Date(a.createdAt) - new Date(b.createdAt) ||
      String(a._id).localeCompare(String(b._id)),
  );
}
function callSummary(call, userId) {
  const own = call.caller === userId;
  const seconds =
    call.answeredAt && call.endedAt
      ? Math.max(
          0,
          Math.floor(
            (new Date(call.endedAt) - new Date(call.answeredAt)) / 1000,
          ),
        )
      : 0;
  const duration =
    seconds >= 60
      ? `${Math.floor(seconds / 60)} min ${seconds % 60} sec`
      : `${seconds} sec`;
  const name = call.group
    ? call.type === "video"
      ? "Group video call"
      : "Group voice call"
    : call.type === "video"
      ? "Video call"
      : "Voice call";
  const status =
    {
      ringing: own ? "Calling…" : "Incoming call",
      answered: "Call in progress",
      completed: duration,
      missed: own ? "No answer" : "Missed call",
      rejected: own ? "Declined" : "Call declined",
      cancelled: own ? "Cancelled" : "Call cancelled",
    }[call.status] || call.status;
  return { name, status, own };
}
function CallRow({ call, userId, redial }) {
  const { name, status, own } = callSummary(call, userId);
  const Icon = call.type === "video" ? Video : Phone;
  const Direction = own ? PhoneOutgoing : PhoneIncoming;
  return (
    <div className={`message-row call-row ${own ? "own" : ""}`}>
      <div className="message-bubble call-bubble">
        <span
          className={`call-record-icon ${call.status === "missed" || call.status === "rejected" ? "call-missed" : ""}`}
        >
          <Icon size={21} />
        </span>
        <div className="call-record-copy">
          <strong>{name}</strong>
          <small>
            <Direction size={13} /> {own ? "Outgoing" : "Incoming"} · {status}
          </small>
          <span className="message-time">{timeOf(call.createdAt)}</span>
        </div>
        {!["ringing", "answered"].includes(call.status) && (
          <button
            type="button"
            className="icon-button"
            onClick={redial}
            aria-label={`Call again (${name.toLowerCase()})`}
            title="Call again"
          >
            <Icon size={17} />
          </button>
        )}
      </div>
    </div>
  );
}
const DOWNLOADED_KEY = "kit-downloaded-media";
function readDownloadedIds() {
  try {
    const raw = localStorage.getItem(DOWNLOADED_KEY);
    return raw ? new Set(JSON.parse(raw)) : new Set();
  } catch {
    return new Set();
  }
}
function markMediaDownloaded(id) {
  if (!id) return;
  const set = readDownloadedIds();
  set.add(String(id));
  const list = [...set].slice(-500);
  try {
    localStorage.setItem(DOWNLOADED_KEY, JSON.stringify(list));
  } catch {}
  window.dispatchEvent(
    new CustomEvent("kit-media-downloaded", { detail: { id: String(id) } }),
  );
}
async function saveMediaFile(media) {
  const data = await request("get", `/media/${media._id}?download=true`);
  try {
    const response = await fetch(data.url);
    if (!response.ok) throw new Error();
    const blob = await response.blob();
    const blobUrl = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = blobUrl;
    link.download = media.filename || "media";
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(blobUrl), 1500);
  } catch {
    const link = document.createElement("a");
    link.href = data.url;
    link.download = media.filename || "media";
    document.body.appendChild(link);
    link.click();
    link.remove();
  }
  markMediaDownloaded(media._id);
}
function SharedMediaThumb({ media, onOpen }) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    let alive = true;
    request("get", `/media/${media._id}`)
      .then((data) => {
        if (alive) setUrl(data.url);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [media._id]);
  const isVideo = media.mime?.startsWith("video/");
  return (
    <button
      type="button"
      className="shared-thumb"
      onClick={() => url && onOpen?.({ media, url })}
      aria-label={`Open ${media.filename || (isVideo ? "video" : "photo")}`}
    >
      {url ? (
        isVideo ? (
          <>
            <video src={url} muted playsInline preload="metadata" />
            <span className="shared-thumb-play" aria-hidden="true">
              <Play size={16} />
            </span>
          </>
        ) : (
          <img src={url} alt={media.filename} />
        )
      ) : (
        <span className="shared-thumb-loading">…</span>
      )}
    </button>
  );
}
function Attachment({ media, onOpen }) {
  const [url, setUrl] = useState("");
  const [downloaded, setDownloaded] = useState(() =>
    readDownloadedIds().has(String(media._id)),
  );
  useEffect(() => {
    setDownloaded(readDownloadedIds().has(String(media._id)));
    const onDownloaded = (event) => {
      if (event.detail?.id === String(media._id)) setDownloaded(true);
    };
    window.addEventListener("kit-media-downloaded", onDownloaded);
    return () =>
      window.removeEventListener("kit-media-downloaded", onDownloaded);
  }, [media._id]);
  useEffect(() => {
    let alive = true;
    request("get", `/media/${media._id}`)
      .then((data) => {
        if (alive) setUrl(data.url);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [media._id]);
  async function download(event) {
    event?.stopPropagation?.();
    try {
      await saveMediaFile(media);
      setDownloaded(true);
    } catch (err) {
      showError(err);
    }
  }
  const isVoice =
    media.mime?.startsWith("audio/") || media.category === "voice";
  const isVideo = media.mime?.startsWith("video/");
  const isImage = media.mime?.startsWith("image/");

  if (isVoice) {
    return (
      <div className="attachment attachment-voice">
        <VoicePlayer src={url} onDownload={downloaded ? null : download} />
      </div>
    );
  }

  if (isVideo) {
    return (
      <div className="attachment attachment-media">
        <div
          className="video-attachment-card"
          onClick={() => url && onOpen?.({ media, url })}
          role="button"
          tabIndex={0}
          onKeyDown={(event) => {
            if ((event.key === "Enter" || event.key === " ") && url) {
              event.preventDefault();
              onOpen?.({ media, url });
            }
          }}
          aria-label="Open video"
        >
          {url ? (
            <video src={url} playsInline preload="metadata" muted />
          ) : (
            <div className="media-loading-box">Loading video…</div>
          )}
          {url && (
            <div className="media-center-actions">
              <button
                type="button"
                className="media-center-btn play"
                onClick={(event) => {
                  event.stopPropagation();
                  onOpen?.({ media, url });
                }}
                aria-label="Play video"
                title="Watch video"
              >
                <Play size={22} />
              </button>
              {!downloaded && (
                <button
                  type="button"
                  className="media-center-btn"
                  onClick={download}
                  aria-label="Download video"
                  title="Save video"
                >
                  <Download size={18} />
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    );
  }

  if (isImage) {
    return (
      <div className="attachment attachment-media">
        <div
          className="image-attachment-card"
          onClick={() => url && onOpen?.({ media, url })}
          role="button"
          tabIndex={0}
          onKeyDown={(event) => {
            if ((event.key === "Enter" || event.key === " ") && url) {
              event.preventDefault();
              onOpen?.({ media, url });
            }
          }}
          aria-label="Open image"
        >
          {url ? (
            <img src={url} alt={media.filename} />
          ) : (
            <div className="media-loading-box">Loading image…</div>
          )}
          {url && !downloaded && (
            <button
              type="button"
              className="media-center-btn image-center-download"
              onClick={download}
              aria-label="Download image"
              title="Save image"
            >
              <Download size={18} />
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="attachment">
      <span className="attachment-file">
        <FileText size={22} />
        {media.filename}
      </span>
      {!downloaded && (
        <button
          className="icon-button"
          onClick={download}
          title="Download attachment"
          aria-label="Download attachment"
        >
          <Download size={17} />
        </button>
      )}
    </div>
  );
}
function LocalAttachmentPreview({ file }) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    const value = URL.createObjectURL(file);
    setUrl(value);
    return () => URL.revokeObjectURL(value);
  }, [file]);
  if (file.type.startsWith("image/"))
    return <img className="file-preview" src={url} alt="Attachment preview" />;
  if (file.type.startsWith("video/"))
    return <video className="file-preview" src={url} controls />;
  return <Paperclip size={17} />;
}
function MessageReceipt({ message }) {
  const status =
    message.state === "sending"
      ? "Sending"
      : message.state === "failed"
        ? "Failed"
        : message.receipts?.some((row) => row.readAt)
          ? "Read"
          : message.receipts?.some((row) => row.deliveredAt)
            ? "Delivered"
            : "Sent";
  return (
    <span
      title={status === "Read" ? "Seen" : status}
      aria-label={status === "Read" ? "Seen" : status}
      role="img"
      className={`message-receipt ${status === "Read" ? "read-status" : ""}`}
    >
      {status === "Sending" ? (
        "…"
      ) : status === "Failed" ? (
        "Failed"
      ) : status === "Sent" ? (
        <Check size={17} strokeWidth={2.4} />
      ) : (
        <CheckCheck size={18} strokeWidth={2.4} />
      )}
    </span>
  );
}
function MessageRow({
  message,
  own,
  userId,
  reply,
  onAction,
  onHoldSelect,
  onReply,
  onReact,
  onOpenMedia,
  selectionActive,
  selected,
  onSelect,
}) {
  const sender = message.sender?.name || "You";
  const [swipeX, setSwipeX] = useState(0);
  const gestureRef = useRef(null);
  const suppressClickRef = useRef(false);

  useEffect(
    () => () => clearTimeout(gestureRef.current?.timer),
    [],
  );

  function startGesture(event) {
    if (message.state || selectionActive) return;
    if (
      event.target.closest(
        "button, a, input, select, textarea, .voice-player, .reactions",
      )
    )
      return;
    const isTouch = event.pointerType === "touch" || event.pointerType === "pen";
    if (!isTouch) return;
    clearTimeout(gestureRef.current?.timer);
    const timer = setTimeout(() => {
      if (!gestureRef.current) return;
      gestureRef.current.longPressed = true;
      suppressClickRef.current = true;
      navigator.vibrate?.(18);
      setSwipeX(0);
      if (onHoldSelect) onHoldSelect(message);
      else onAction(message);
    }, 420);
    gestureRef.current = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      dir: null,
      triggeredReply: false,
      longPressed: false,
      timer,
    };
  }

  function moveGesture(event) {
    const g = gestureRef.current;
    if (!g || g.id !== event.pointerId || g.longPressed) return;
    const dx = event.clientX - g.x;
    const dy = event.clientY - g.y;
    if (Math.abs(dx) > 8 || Math.abs(dy) > 8) {
      clearTimeout(g.timer);
    }
    if (message.deletedAt) return;
    if (!g.dir && (Math.abs(dx) > 10 || Math.abs(dy) > 10)) {
      g.dir = Math.abs(dy) > Math.abs(dx) * 1.1 ? "y" : "x";
    }
    if (g.dir === "x" && dx < 0) {
      const offset = Math.max(-72, dx * 0.85);
      setSwipeX(offset);
      if (offset <= -46 && !g.triggeredReply) {
        g.triggeredReply = true;
        navigator.vibrate?.(14);
      } else if (offset > -40 && g.triggeredReply) {
        g.triggeredReply = false;
      }
    }
  }

  function endGesture(event) {
    const g = gestureRef.current;
    if (!g || g.id !== event.pointerId) return;
    clearTimeout(g.timer);
    gestureRef.current = null;
    if (g.longPressed) {
      setSwipeX(0);
      return;
    }
    if (g.triggeredReply && !message.deletedAt) {
      suppressClickRef.current = true;
      onReply?.(message);
    }
    setSwipeX(0);
  }

  const groupedReactions = [];
  if (message.reactions?.length) {
    const byEmoji = new Map();
    for (const row of message.reactions) {
      if (!row.emoji) continue;
      const entry = byEmoji.get(row.emoji) || {
        emoji: row.emoji,
        count: 0,
        mine: false,
      };
      entry.count += 1;
      if (String(row.user) === String(userId)) entry.mine = true;
      byEmoji.set(row.emoji, entry);
    }
    groupedReactions.push(...byEmoji.values());
  }

  return (
    <div
      data-message-id={message._id}
      className={`message-row ${own ? "own" : ""} ${selected ? "message-selected" : ""} ${swipeX < 0 ? "is-swiping" : ""}`}
      onPointerDown={startGesture}
      onPointerMove={moveGesture}
      onPointerUp={endGesture}
      onPointerCancel={endGesture}
      onClickCapture={(event) => {
        if (suppressClickRef.current) {
          suppressClickRef.current = false;
          event.stopPropagation();
          event.preventDefault();
          return;
        }
        if (selectionActive && !message.state) {
          event.stopPropagation();
          event.preventDefault();
          onSelect(message._id);
        }
      }}
      onContextMenu={(event) => {
        if (
          message.state ||
          event.target.closest("input, textarea")
        )
          return;
        event.preventDefault();
        onAction(message);
      }}
    >
      <span className="message-author">{!own && sender}</span>
      <div
        className="bubble-wrap"
        style={
          swipeX
            ? { transform: `translateX(${swipeX}px)`, transition: "none" }
            : undefined
        }
      >
        <div className="message-bubble">
          {message.deletedAt ? (
            <i>Message deleted</i>
          ) : (
            <>
              {message.forwarded && <small className="muted">Forwarded</small>}
              {message.replyTo && (
                <div
                  className="reply-quote"
                  onClick={() => {
                    const target = document.querySelector(
                      `[data-message-id="${message.replyTo}"]`,
                    );
                    target?.scrollIntoView({
                      behavior: "smooth",
                      block: "center",
                    });
                  }}
                  role="button"
                  tabIndex={0}
                >
                  {reply?.sender?.name || "Reply"}
                  <br />
                  {reply?.text ||
                    mediaPreviewLabel(reply?.media) ||
                    "Earlier message"}
                </div>
              )}
              {message.media && (
                <Attachment media={message.media} onOpen={onOpenMedia} />
              )}
              <span className="message-text">{message.text}</span>
              {message.editedAt && <small className="muted">Edited</small>}
            </>
          )}
          <div className="message-time">
            {timeOf(message.createdAt)}{" "}
            {own && !message.deletedAt && <MessageReceipt message={message} />}
          </div>
          {groupedReactions.length > 0 && (
            <div className="reactions">
              {groupedReactions.map((item) => (
                <button
                  key={item.emoji}
                  type="button"
                  className={`reaction-pill ${item.mine ? "mine" : ""}`}
                  onClick={(event) => {
                    event.stopPropagation();
                    onReact?.(message, item.mine ? "" : item.emoji);
                  }}
                  aria-label={`React ${item.emoji}`}
                >
                  {item.emoji}
                  {item.count > 1 && <small>{item.count}</small>}
                </button>
              ))}
            </div>
          )}
        </div>
        {!message.state && !selectionActive && (
          <button
            className="message-menu icon-button"
            onClick={() => onAction(message)}
            aria-label="Message actions"
          >
            <Ellipsis size={18} />
          </button>
        )}
        {selectionActive && !message.state && (
          <button
            type="button"
            className={`message-select-box ${selected ? "checked" : ""}`}
            aria-pressed={selected}
            aria-label={selected ? "Deselect message" : "Select message"}
          >
            {selected && <Check size={14} strokeWidth={3} />}
          </button>
        )}
      </div>
      {swipeX < -6 && (
        <span
          className={`swipe-reply-badge ${swipeX <= -46 ? "ready" : ""}`}
          style={{ opacity: Math.min(1, Math.abs(swipeX) / 46) }}
          aria-hidden="true"
        >
          <Reply size={16} />
        </span>
      )}
      {message.state === "failed" && (
        <button className="text-link" onClick={() => onAction(message)}>
          Retry
        </button>
      )}
    </div>
  );
}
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
  const [voiceActive, setVoiceActive] = useState(false);
  const voiceRef = useRef(null);
  const composerRef = useRef(null);
  const focusComposer = () => setTimeout(() => composerRef.current?.focus(), 40);
  const [mediaViewer, setMediaViewer] = useState(null);
  const [viewerDownloaded, setViewerDownloaded] = useState(false);

  useEffect(() => {
    setMediaViewer(null);
    setVoiceActive(false);
    setSelected([]);
    setDetails(false);
    setSharedTab("media");
    setChatSearchOpen(false);
  }, [id]);

  useEffect(() => {
    if (!mediaViewer?.media?._id) return;
    setViewerDownloaded(readDownloadedIds().has(String(mediaViewer.media._id)));
    const onKeyDown = (event) => {
      if (event.key === "Escape") setMediaViewer(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mediaViewer]);
  const [actionPending, setActionPending] = useState(false);
  const [details, setDetails] = useState(false);
  const [sharedTab, setSharedTab] = useState("media");
  const [chatSearchOpen, setChatSearchOpen] = useState(false);
  const detailsSearchRef = useRef(null);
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
    setChatSearchOpen(false);
    setDetails(false);
    setMessages([]);
    setCallHistory([]);
    setCursor(null);
    setMore(false);
    setHistoryError("");
    setModal(null);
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
    if (chatSearchOpen) {
      requestAnimationFrame(() => searchInputRef.current?.focus());
    }
  }, [chatSearchOpen]);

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
  useEffect(() => {
    window.dispatchEvent(
      new CustomEvent("kit-conversations-updated", { detail: listings.data }),
    );
  }, [listings.data]);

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
    if (!file && !text.trim()) {
      voiceRef.current?.start();
      return;
    }
    if (file) {
      upload(file).catch(() => {});
      return;
    }
    send({ text: text.trim(), replyTo: reply?._id });
    setText("");
    setReply(null);
    emit("typing", { conversation: id, typing: false }).catch(() => {});
    requestAnimationFrame(() =>
      composerRef.current?.focus({ preventScroll: true }),
    );
  }

  const select = (messageId) =>
    setSelected((old) =>
      old.includes(messageId)
        ? old.filter((value) => value !== messageId)
        : [...old, messageId],
    );

  async function bulkDeleteForMe() {
    if (!selected.length) return;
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
        focusComposer();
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
      <aside className="conversation-list">
        <header className="panel-heading">
          <div>
            <span className="eyebrow">YOUR SPACE</span>
            <h1>{groupsOnly ? "Groups" : "Messages"}</h1>
          </div>
          <button
            className="icon-button primary-icon"
            aria-label="New conversation"
            onClick={() => setModal({ type: groupsOnly ? "group" : "new" })}
          >
            <Plus size={24} />
          </button>
        </header>
        <div className="search-box">
          <Search size={18} />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search or start new chat"
            aria-label="Search conversations"
          />
          {query && (
            <button
              type="button"
              className="icon-button"
              onClick={() => setQuery("")}
              aria-label="Clear conversation search"
            >
              <X size={16} />
            </button>
          )}
        </div>
        <div className="chat-filters">
          {[
            ["all", "All"],
            ["unread", "Unread"],
            ["archived", "Archived"],
          ].map(([key, label]) => (
            <button
              className={filter === key ? "active" : ""}
              key={key}
              onClick={() => setFilter(key)}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="conversation-list-scroll">
        {listings.loading && !listings.data.length ? (
          <Busy />
        ) : listings.error && !listings.data.length ? (
          <div className="chat-history-error">
            Unable to load conversations.{" "}
            <button className="text-link" onClick={listings.reload}>
              Retry
            </button>
          </div>
        ) : filtered.length ? (
          filtered.map((row) => {
            const lastCall =
              row.lastCall &&
              (!row.last ||
                new Date(row.lastCall.createdAt) > new Date(row.last.createdAt))
                ? row.lastCall
                : null;
            return (
              <Link
                to={`/app/chats/${row._id}`}
                className={`conversation-item ${id === row._id ? "active" : ""}`}
                key={row._id}
              >
                <div className="avatar-presence-wrap">
                  <Avatar person={row.peer || row} />
                  {row.peer?.online && <span className="presence-dot" />}
                </div>
                <div>
                  <strong>{nameOf(row)}</strong>
                  <span className="conversation-preview">
                    {!lastCall &&
                      row.last?.sender?._id === user._id &&
                      !row.last.deletedAt && (
                        <MessageReceipt message={row.last} />
                      )}
                    {lastCall
                      ? `${callSummary(lastCall, user._id).name} · ${callSummary(lastCall, user._id).status}`
                      : row.last?.deletedAt
                        ? "Message deleted"
                        : row.last?.text ||
                          mediaPreviewLabel(row.last?.media) ||
                          "Start a conversation"}
                  </span>
                </div>
                <div className="conversation-meta">
                  <small>
                    {timeOf(lastCall?.createdAt || row.last?.createdAt)}
                  </small>
                  {row.settings.pinned && <Pin size={13} />}{" "}
                  {Boolean(row.unreadCount || row.settings.unread) && (
                    <span className="unread-count">{row.unreadCount || 1}</span>
                  )}
                </div>
              </Link>
            );
          })
        ) : (
          <Empty title="No conversations yet" Icon={MessageCircle}>
            Connect with someone or create a group to begin.
          </Empty>
        )}
        </div>
        <div className="list-bottom">
          <button
            className="text-link"
            onClick={() => setModal({ type: "group" })}
          >
            <Users size={18} /> Create a group
          </button>
        </div>
      </aside>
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
            {selected.length > 0 ? (() => {
              const selectedMessages = messages.filter((row) =>
                selected.includes(row._id),
              );
              const single =
                selectedMessages.length === 1 ? selectedMessages[0] : null;
              const allOwnActive =
                selectedMessages.length > 0 &&
                selectedMessages.every(
                  (row) => row.sender?._id === user._id && !row.deletedAt,
                );
              return (
                <div className="chat-header selection-header">
                  <button
                    type="button"
                    className="icon-button"
                    onClick={() => setSelected([])}
                    aria-label="Cancel selection"
                  >
                    <X size={21} />
                  </button>
                  <strong className="selection-count">{selected.length}</strong>
                  <div className="selection-actions">
                    {single && !single.deletedAt && (
                      <>
                        <button
                          type="button"
                          className="icon-button"
                          onClick={() => {
                            messageAction(single, "reply");
                            setSelected([]);
                          }}
                          aria-label="Reply"
                          title="Reply"
                        >
                          <Reply size={20} />
                        </button>
                        <button
                          type="button"
                          className="icon-button"
                          onClick={() => {
                            setModal({ type: "forward", message: single });
                            setSelected([]);
                          }}
                          aria-label="Forward"
                          title="Forward"
                        >
                          <Forward size={20} />
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      className="icon-button"
                      onClick={() =>
                        setModal({
                          type: "deleteSelected",
                          ids: [...selected],
                          allOwn: allOwnActive,
                        })
                      }
                      aria-label="Delete selected messages"
                      title="Delete"
                    >
                      <Trash2 size={20} />
                    </button>
                    {single && (
                      <button
                        type="button"
                        className="icon-button"
                        onClick={() => {
                          setModal({ type: "message", message: single });
                          setSelected([]);
                        }}
                        aria-label="More message actions"
                        title="More"
                      >
                        <Ellipsis size={20} />
                      </button>
                    )}
                  </div>
                </div>
              );
            })() : (
            <div className="chat-header">
              <button
                className="icon-button mobile-back"
                aria-label="Back to conversations"
                onClick={() => navigate("/app/chats")}
              >
                <ArrowLeft />
              </button>
              <button
                type="button"
                className="chat-header-trigger"
                onClick={() => setDetails(!details)}
                aria-label="Open contact information"
                title="Contact info"
              >
                <div className="avatar-presence-wrap">
                  <Avatar person={conversation.peer || conversation} />
                  {conversation.peer?.online && (
                    <span className="presence-dot" />
                  )}
                </div>
                <div className="chat-header-person">
                  <strong>{nameOf(conversation)}</strong>
                  <small>
                    {(activeTyping && `${activeTyping.name || "Someone"} is typing…`) ||
                      (conversation.peer?.online
                        ? "Online"
                        : conversation.peer?.lastSeen
                          ? `Last seen ${dateText(conversation.peer.lastSeen)}`
                          : conversation.peer?.availability) ||
                      conversation.description ||
                      (conversation.type === "group"
                        ? `${groupMembers.data.length || ""} members · Tap for info`.trim()
                        : "Tap here for contact info")}
                  </small>
                </div>
              </button>
              {(conversation.type === "direct" || conversation.type === "group") && (
                <>
                  <button
                    className="icon-button"
                    disabled={
                      directDisconnected ||
                      (conversation.type === "group" &&
                        conversation.permissions?.send === "admins" &&
                        conversation.settings?.role !== "admin")
                    }
                    onClick={() =>
                      calls.start(
                        id,
                        "voice",
                        conversation.peer || {
                          _id: conversation._id,
                          name: conversation.name,
                          avatar: conversation.avatar,
                        },
                      )
                    }
                    aria-label="Voice call"
                  >
                    <Search size={17} />
                  </button>
                  <button
                    className="icon-button"
                    disabled={
                      directDisconnected ||
                      (conversation.type === "group" &&
                        conversation.permissions?.send === "admins" &&
                        conversation.settings?.role !== "admin")
                    }
                    onClick={() =>
                      calls.start(
                        id,
                        "video",
                        conversation.peer || {
                          _id: conversation._id,
                          name: conversation.name,
                          avatar: conversation.avatar,
                        },
                      )
                    }
                    aria-label="Video call"
                  >
                    <Video size={23} />
                  </button>
                </>
              )}
              <button
                type="button"
                className="icon-button"
                aria-label="Search messages in chat"
                onClick={() => setChatSearchOpen((prev) => !prev)}
                title="Search messages"
              >
                <Search size={20} />
              </button>
              <button
                className="icon-button"
                aria-label="Conversation information"
                onClick={() => setDetails(!details)}
              >
                <Info size={21} />
              </button>
            </div>
            )}
            {(chatSearchOpen || appliedSearch.current) && (
              <div className="chat-inline-search">
                <Search size={16} />
                <input
                  value={messageQuery}
                  onChange={(event) => setMessageQuery(event.target.value)}
                  placeholder="Search messages in this chat…"
                  aria-label="Search messages in chat"
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      appliedSearch.current = messageQuery.trim();
                      load(undefined, appliedSearch.current, false, true);
                    }
                  }}
                />
                <button
                  type="button"
                  className="btn btn-sm btn-outline"
                  onClick={() => {
                    appliedSearch.current = messageQuery.trim();
                    load(undefined, appliedSearch.current, false, true);
                  }}
                >
                  Search
                </button>
                {(messageQuery || appliedSearch.current) && (
                  <button
                    type="button"
                    className="icon-button"
                    aria-label="Clear message search"
                    onClick={() => {
                      setMessageQuery("");
                      appliedSearch.current = "";
                      setChatSearchOpen(false);
                      load(undefined, "", false, true);
                    }}
                  >
                    <X size={16} />
                  </button>
                )}
              </div>
            )}
            <div className="chat-thread">
              <div
                className="chat-messages"
                ref={listRef}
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
              >
                <div className="chat-messages-inner" ref={innerRef}>
                  {more && cursor && (
                    <button
                      className="text-link load-older"
                      disabled={loading}
                      onClick={() => load(cursor, appliedSearch.current)}
                    >
                      {loading
                        ? "Loading earlier messages…"
                        : "Load earlier messages"}
                    </button>
                  )}
                  {loading && !timeline.length && <Busy />}
                  {historyError && (
                    <div className="chat-history-error">
                      {historyError}{" "}
                      <button
                        className="text-link"
                        onClick={() => load(undefined, appliedSearch.current)}
                      >
                        Retry
                      </button>
                    </div>
                  )}
                  {!timeline.length && !loading && !historyError && (
                    <Empty title="Start something meaningful" Icon={MessageCircle}>
                      Send your first message.
                    </Empty>
                  )}
                  {timeline.map((row, index) => (
                    <React.Fragment key={row.clientId || row._id}>
                      {(index === 0 ||
                        new Date(row.createdAt).toDateString() !==
                          new Date(
                            timeline[index - 1].createdAt,
                          ).toDateString()) && (
                        <div className="date-separator">
                          {new Date(row.createdAt).toLocaleDateString([], {
                            month: "short",
                            day: "numeric",
                            year: "numeric",
                          })}
                        </div>
                      )}
                      {row.kind === "call" ? (
                        <CallRow
                          call={row}
                          userId={user._id}
                          redial={() =>
                            calls.start(
                              id,
                              row.type,
                              conversation.peer || {
                                _id: conversation._id,
                                name: conversation.name,
                                avatar: conversation.avatar,
                              },
                            )
                          }
                        />
                      ) : (
                        <MessageRow
                          message={row}
                          own={row.sender?._id === user._id}
                          userId={user._id}
                          reply={messages.find((item) => item._id === row.replyTo)}
                          onAction={(message) =>
                            setModal({ type: "message", message })
                          }
                          onHoldSelect={(message) =>
                            setSelected((old) =>
                              old.includes(message._id)
                                ? old
                                : [...old, message._id],
                            )
                          }
                          onReply={(message) => {
                            setReply(message);
                            focusComposer();
                          }}
                          onReact={(message, emoji) =>
                            messageAction(message, "react", { emoji })
                          }
                          onOpenMedia={setMediaViewer}
                          selectionActive={selected.length > 0}
                          selected={selected.includes(row._id)}
                          onSelect={select}
                        />
                      )}
                    </React.Fragment>
                  ))}
                </div>
              </div>
              {showScrollBottom && (
                <button
                  type="button"
                  className="scroll-bottom-btn"
                  aria-label="Scroll to latest messages"
                  title="Scroll to bottom"
                  onClick={() => {
                    stickToBottomRef.current = true;
                    setShowScrollBottom(false);
                    setUnreadIncoming(0);
                    scrollBottom("smooth");
                  }}
                >
                  <ChevronDown size={20} />
                  {unreadIncoming > 0 && (
                    <span className="scroll-bottom-badge">{unreadIncoming}</span>
                  )}
                </button>
              )}
            </div>
            {directDisconnected ? (
              <div className="composer disconnected-banner">
                <span>
                  {peerRelation?.state === "pending"
                    ? peerRelation.incoming
                      ? `${nameOf(conversation)} sent a connection request.`
                      : `Connection request sent to ${nameOf(conversation)}.`
                    : `You aren’t connected with ${nameOf(conversation)}. Reconnect to message and call.`}
                </span>
                {peerRelation?.state === "pending" && peerRelation.incoming ? (
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() =>
                      action(
                        "patch",
                        `/users/connections/${peerRelation._id}`,
                        { action: "accept" },
                        () => Promise.all([connections.reload(), listings.reload()]),
                      ).catch(() => {})
                    }
                  >
                    Accept request
                  </button>
                ) : peerRelation?.state !== "pending" ? (
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() =>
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
                  >
                    Reconnect
                  </button>
                ) : null}
              </div>
            ) : (
            <form className="composer" onSubmit={submit}>
              {reply && (
                <div className="composer-preview">
                  <Reply size={17} />
                  <span>
                    Reply to {reply.sender?.name}:{" "}
                    {reply.text || mediaPreviewLabel(reply.media) || "Attachment"}
                  </span>
                  <button
                    type="button"
                    className="icon-button"
                    onClick={() => setReply(null)}
                    aria-label="Cancel reply"
                  >
                    <X size={17} />
                  </button>
                </div>
              )}
              {file && (
                <div className="composer-preview">
                  <LocalAttachmentPreview file={file} />
                  <span>{file.name}</span>
                  {uploading ? (
                    <>
                      <progress value={progress} max="100" />
                      <button
                        type="button"
                        onClick={() => abortRef.current?.abort()}
                        className="icon-button"
                        aria-label="Cancel upload"
                      >
                        <X />
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      className="icon-button"
                      onClick={() => setFile(null)}
                      aria-label="Remove attachment"
                    >
                      <X />
                    </button>
                  )}
                </div>
              )}
              <div className="composer-row">
                {!voiceActive && (
                  <>
                    <input
                      ref={fileRef}
                      type="file"
                      hidden
                      onChange={(event) => {
                        setFile(event.target.files[0]);
                        event.target.value = "";
                      }}
                    />
                    <button
                      type="button"
                      className="icon-button"
                      onClick={() => fileRef.current.click()}
                      aria-label="Attach file"
                    >
                      <Paperclip size={23} />
                    </button>
                    <div className="emoji-wrap">
                      <button
                        type="button"
                        className="icon-button"
                        onPointerDown={(e) => e.preventDefault()}
                        onClick={() => setEmoji(!emoji)}
                        aria-label="Emoji selector"
                      >
                        <Smile size={22} />
                      </button>
                      {emoji && (
                        <div className="emoji-popover">
                          {[
                            "😊",
                            "❤️",
                            "😂",
                            "👍",
                            "🎉",
                            "🙌",
                            "✨",
                            "👋",
                            "😢",
                            "😍",
                            "🙏",
                            "🔥",
                          ].map((value) => (
                            <button
                              type="button"
                              key={value}
                              onPointerDown={(e) => e.preventDefault()}
                              onClick={() => {
                                type(text + value);
                                setEmoji(false);
                                requestAnimationFrame(() =>
                                  composerRef.current?.focus({
                                    preventScroll: true,
                                  }),
                                );
                              }}
                            >
                              {value}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                    <textarea
                      ref={composerRef}
                      value={text}
                      onChange={(event) => type(event.target.value)}
                      placeholder="Write a message…"
                      rows={1}
                      aria-label="Message"
                      onKeyDown={(event) => {
                        if (event.key === "Enter" && !event.shiftKey) {
                          event.preventDefault();
                          submit(event);
                        }
                      }}
                    />
                  </>
                )}
                {!voiceActive && (
                  <button
                    type="submit"
                    className="send-button"
                    disabled={uploading}
                    onPointerDown={(event) => event.preventDefault()}
                    onMouseDown={(event) => event.preventDefault()}
                    aria-label={
                      text.trim() || file
                        ? "Send message"
                        : "Record voice message"
                    }
                    title={
                      text.trim() || file ? "Send message" : "Voice message"
                    }
                  >
                    {text.trim() || file ? (
                      <Send size={20} />
                    ) : (
                      <Mic size={20} />
                    )}
                  </button>
                )}
                <VoiceRecorder
                  ref={voiceRef}
                  key={id}
                  disabled={uploading}
                  send={upload}
                  onActiveChange={setVoiceActive}
                />
              </div>
            </form>
            )}
          </>
        )}
      </section>
      {details && conversation && (() => {
        const mediaItems = shared.data.attachments.filter(
          (item) =>
            item.mime?.startsWith("image/") || item.mime?.startsWith("video/"),
        );
        const docItems = shared.data.attachments.filter(
          (item) =>
            !item.mime?.startsWith("image/") && !item.mime?.startsWith("video/"),
        );
        return (
          <aside
            className="details-panel"
            aria-label={
              conversation.type === "group" ? "Group info" : "Contact info"
            }
          >
            <header>
              <button
                type="button"
                className="icon-button"
                onClick={() => setDetails(false)}
                aria-label="Back to chat"
              >
                <ArrowLeft size={20} />
              </button>
              <h2>
                {conversation.type === "group" ? "Group info" : "Contact info"}
              </h2>
              <button
                type="button"
                className="icon-button details-close-desktop"
                onClick={() => setDetails(false)}
                aria-label="Close details"
              >
                <X size={19} />
              </button>
            </header>
            <div className="details-profile">
              <Avatar person={conversation.peer || conversation} size={88} />
              <h3>{nameOf(conversation)}</h3>
              {conversation.peer?.username && (
                <small className="muted">@{conversation.peer.username}</small>
              )}
              <p>
                {conversation.peer?.about ||
                  conversation.description ||
                  (conversation.type === "group"
                    ? `${groupMembers.data.length} participants`
                    : "")}
              </p>
              <div className="details-quick-actions">
                <button
                  type="button"
                  disabled={directDisconnected}
                  onClick={() =>
                    calls.start(
                      id,
                      "voice",
                      conversation.peer || {
                        _id: conversation._id,
                        name: conversation.name,
                        avatar: conversation.avatar,
                      },
                    )
                  }
                >
                  <Phone size={18} />
                  <span>Audio</span>
                </button>
                <button
                  type="button"
                  disabled={directDisconnected}
                  onClick={() =>
                    calls.start(
                      id,
                      "video",
                      conversation.peer || {
                        _id: conversation._id,
                        name: conversation.name,
                        avatar: conversation.avatar,
                      },
                    )
                  }
                >
                  <Video size={18} />
                  <span>Video</span>
                </button>
                <button
                  type="button"
                  onClick={() => detailsSearchRef.current?.focus()}
                >
                  <Search size={18} />
                  <span>Search</span>
                </button>
              </div>
            </div>
            <div className="search-box">
              <Search size={17} />
              <input
                ref={detailsSearchRef}
                placeholder="Search messages"
                aria-label="Search messages"
                value={messageQuery}
                onChange={(event) => setMessageQuery(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    appliedSearch.current = messageQuery.trim();
                    load(undefined, appliedSearch.current, false, true);
                    if (window.innerWidth <= 900) setDetails(false);
                  }
                }}
              />
              {(messageQuery || appliedSearch.current) && (
                <button
                  type="button"
                  className="icon-button"
                  aria-label="Clear search"
                  onClick={() => {
                    setMessageQuery("");
                    appliedSearch.current = "";
                    load(undefined, "", false, true);
                  }}
                >
                  <X size={16} />
                </button>
              )}
            </div>
            <div className="shared-section">
              <div className="shared-tabs" role="tablist">
                {[
                  ["media", `Media (${mediaItems.length})`],
                  ["docs", `Docs (${docItems.length})`],
                  ["links", `Links (${shared.data.links.length})`],
                ].map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    role="tab"
                    aria-selected={sharedTab === key}
                    className={sharedTab === key ? "active" : ""}
                    onClick={() => setSharedTab(key)}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {sharedTab === "media" &&
                (mediaItems.length ? (
                  <div className="shared-media-grid">
                    {mediaItems.map((media, index) => (
                      <SharedMediaThumb
                        key={`${media._id}-${index}`}
                        media={media}
                        onOpen={setMediaViewer}
                      />
                    ))}
                  </div>
                ) : (
                  <p className="shared-empty">No photos or videos yet</p>
                ))}
              {sharedTab === "docs" &&
                (docItems.length ? (
                  <div className="shared-docs-list">
                    {docItems.map((media, index) => (
                      <Attachment
                        key={`${media._id}-${index}`}
                        media={media}
                        onOpen={setMediaViewer}
                      />
                    ))}
                  </div>
                ) : (
                  <p className="shared-empty">No voice notes or documents yet</p>
                ))}
              {sharedTab === "links" &&
                (shared.data.links.length ? (
                  <div className="shared-links-list">
                    {shared.data.links.map((link) => (
                      <a
                        className="shared-link"
                        key={link}
                        href={link}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        {link}
                      </a>
                    ))}
                  </div>
                ) : (
                  <p className="shared-empty">No links shared yet</p>
                ))}
            </div>
            <div className="detail-actions">
              {[
                ["pinned", "Pin conversation"],
                ["archived", "Archive conversation"],
                ["muted", "Mute notifications"],
                ["unread", "Mark as unread"],
              ].map(([key, label]) => (
                <label className="setting-row" key={key}>
                  {label}
                  <input
                    type="checkbox"
                    checked={Boolean(conversation.settings[key])}
                    onChange={() => toggleSetting(key)}
                  />
                </label>
              ))}
              <button
                onClick={() => {
                  if (confirm("Clear your conversation history?"))
                    action(
                      "patch",
                      `/chat/${id}/settings`,
                      { clear: true },
                      () => {
                        appliedSearch.current = "";
                        setMessageQuery("");
                        load(undefined, "", false, true);
                        listings.reload();
                      },
                    ).catch(() => {});
                }}
              >
                Clear chat
              </button>
              <button
                className="danger-action"
                onClick={() => setModal({ type: "report" })}
              >
                <Flag size={16} /> Report {conversation.peer ? "contact" : "group"}
              </button>
              {conversation.peer && (
                <button
                  className="danger-action"
                  onClick={() => {
                    if (confirm(`Block ${conversation.peer.name}?`))
                      action(
                        "post",
                        "/users/blocks",
                        { user: conversation.peer._id },
                        () => Promise.all([connections.reload(), listings.reload()]),
                      )
                        .then(() => {
                          store.dispatch(toast(`${conversation.peer.name} blocked`));
                          navigate("/app/chats");
                        })
                        .catch(() => {});
                  }}
                >
                  Block {conversation.peer.name}
                </button>
              )}
            </div>
            {conversation.type === "group" && (
              <>
                <h3>Members ({groupMembers.data.length})</h3>
                {groupMembers.data.map((row) => (
                  <div className="mini-person" key={row.user._id}>
                    <Avatar person={row.user} size={32} />
                    <span>
                      {row.user.name}
                      <small>{row.role}</small>
                    </span>
                    {conversation.settings.role === "admin" &&
                      row.user._id !== user._id && (
                        <button
                          className="icon-button"
                          onClick={() =>
                            action(
                              "patch",
                              `/chat/${id}/members/${row.user._id}`,
                              { role: row.role === "admin" ? "member" : "admin" },
                              groupMembers.reload,
                            ).catch(() => {})
                          }
                          title="Change role"
                        >
                          <Users size={16} />
                        </button>
                      )}
                    {conversation.settings.role === "admin" &&
                      row.user._id !== user._id && (
                        <button
                          className="icon-button"
                          onClick={() =>
                            action(
                              "delete",
                              `/chat/${id}/members/${row.user._id}`,
                              null,
                              groupMembers.reload,
                            ).catch(() => {})
                          }
                          aria-label="Remove member"
                        >
                          <X size={15} />
                        </button>
                      )}
                  </div>
                ))}
                <button
                  className="btn btn-outline"
                  onClick={() => setModal({ type: "addMember" })}
                >
                  Add members
                </button>
                <button
                  className="btn btn-outline"
                  onClick={async () => {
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
                >
                  Copy group invitation
                </button>
                <button
                  className="btn btn-outline"
                  onClick={() => setModal({ type: "groupEdit" })}
                >
                  Group information
                </button>
                <button
                  className="btn btn-outline danger-action"
                  onClick={() =>
                    action(
                      "delete",
                      `/chat/${id}/members/${user._id}`,
                      null,
                      listings.reload,
                    )
                      .then(() => navigate("/app/chats"))
                      .catch(() => {})
                  }
                >
                  Leave group
                </button>
              </>
            )}
          </aside>
        );
      })()}
      {modal && (
        <Modal
          title={
            modal.type === "message"
              ? "Message actions"
              : modal.type === "edit"
                ? "Edit message"
                : modal.type === "delete" || modal.type === "deleteSelected"
                  ? modal.ids?.length > 1
                    ? `Delete ${modal.ids.length} messages?`
                    : "Delete message?"
                  : modal.type === "group"
                    ? "Create a group"
                    : modal.type === "new"
                      ? "New conversation"
                      : modal.type === "forward"
                        ? "Forward message"
                        : modal.type === "report"
                          ? "Report conversation"
                          : modal.type === "groupEdit"
                            ? "Group information"
                            : "Add members"
          }
          close={() => setModal(null)}
        >
          {modal.type === "new" && (
            <>
              <button
                className="btn btn-outline w-100"
                onClick={() => setModal({ type: "group" })}
              >
                <Users size={18} /> Create a group
              </button>
              {connections.data
                .filter((row) => row.state === "accepted")
                .map((row) => (
                  <button
                    className="person-button"
                    key={row._id}
                    onClick={() =>
                      action(
                        "post",
                        "/chat/direct",
                        { user: row.user._id },
                        listings.reload,
                      )
                        .then((value) => {
                          setModal(null);
                          navigate(`/app/chats/${value._id}`);
                        })
                        .catch(() => {})
                    }
                  >
                    <Avatar person={row.user} />
                    {row.user.name}
                  </button>
                ))}
              <Link to="/app/connections" onClick={() => setModal(null)}>
                Find connections
              </Link>
            </>
          )}
          {modal.type === "group" && (
            <form onSubmit={createGroup}>
              <Field label="Group name" name="name" required />
              <Field label="Description" name="description" />
              <h4>Add connections</h4>
              {connections.data
                .filter((row) => row.state === "accepted")
                .map((row) => (
                  <label className="setting-row" key={row._id}>
                    {row.user.name}
                    <input
                      name="members"
                      type="checkbox"
                      value={row.user._id}
                    />
                  </label>
                ))}
              <button className="btn btn-primary">Create group</button>
            </form>
          )}
          {modal.type === "groupEdit" && (
            <form
              onSubmit={(event) => {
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
            >
              <Field
                name="name"
                label="Name"
                defaultValue={conversation.name}
                required
              />
              <Field
                name="description"
                label="Description"
                defaultValue={conversation.description}
              />
              <Field label="Group photograph">
                <input
                  type="file"
                  className="form-control"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={async (event) => {
                    const value = event.target.files[0];
                    if (!value) return;
                    const form = new FormData();
                    form.append("file", value);
                    form.append("category", "group-avatar");
                    form.append("conversation", id);
                    try {
                      await request("post", "/media", form);
                      await listings.reload();
                    } catch (error) {
                      showError(error);
                    }
                  }}
                />
              </Field>
              {conversation.settings.role === "admin" &&
                [
                  ["send", "Send messages"],
                  ["edit", "Edit group information"],
                  ["add", "Add members"],
                  ["invite", "Manage invitation links"],
                ].map(([key, label]) => (
                  <Field label={label} key={key}>
                    <select
                      className="form-select"
                      name={key}
                      defaultValue={conversation.permissions[key]}
                    >
                      <option value="members">All members</option>
                      <option value="admins">Administrators</option>
                    </select>
                  </Field>
                ))}
              <button className="btn btn-primary">Save</button>
            </form>
          )}
          {modal.type === "addMember" &&
            connections.data
              .filter((row) => row.state === "accepted")
              .map((row) => (
                <button
                  className="person-button"
                  key={row._id}
                  onClick={() =>
                    action(
                      "post",
                      `/chat/${id}/members`,
                      { user: row.user._id },
                      groupMembers.reload,
                    )
                      .then(() => setModal(null))
                      .catch(() => {})
                  }
                >
                  <Avatar person={row.user} />
                  {row.user.name}
                </button>
              ))}
          {modal.type === "edit" && (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                const text = new FormData(event.currentTarget)
                  .get("text")
                  .trim();
                if (text) messageAction(modal.message, "edit", { text });
              }}
            >
              <Field label="Message">
                <textarea
                  name="text"
                  className="form-control"
                  rows={4}
                  defaultValue={modal.message.text}
                  required
                  maxLength={8000}
                  autoFocus
                />
              </Field>
              <div className="d-flex justify-content-end gap-2">
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={() =>
                    setModal({ type: "message", message: modal.message })
                  }
                >
                  Cancel
                </button>
                <button className="btn btn-primary" disabled={actionPending}>
                  {actionPending ? "Saving…" : "Save changes"}
                </button>
              </div>
            </form>
          )}
          {modal.type === "delete" && (
            <div>
              <p>
                {modal.mode === "delete"
                  ? "Remove this message from the conversation for all participants?"
                  : "Remove this message from your conversation?"}
              </p>
              <div className="d-flex flex-wrap justify-content-end gap-2">
                <button
                  className="btn btn-outline"
                  onClick={() =>
                    setModal({ type: "message", message: modal.message })
                  }
                >
                  Cancel
                </button>
                <button
                  className="btn btn-primary"
                  disabled={actionPending}
                  onClick={() => messageAction(modal.message, modal.mode)}
                >
                  {actionPending
                    ? "Deleting…"
                    : modal.mode === "delete"
                      ? "Delete for everyone"
                      : "Delete for me"}
                </button>
              </div>
            </div>
          )}
          {modal.type === "deleteSelected" && (
            <div>
              <p>
                {modal.allOwn
                  ? `Delete ${modal.ids.length} selected message${modal.ids.length > 1 ? "s" : ""} for everyone or just for yourself?`
                  : `Remove ${modal.ids.length} selected message${modal.ids.length > 1 ? "s" : ""} from your conversation?`}
              </p>
              <div className="d-flex flex-wrap justify-content-end gap-2">
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={() => setModal(null)}
                >
                  Cancel
                </button>
                {modal.allOwn && (
                  <button
                    type="button"
                    className="btn btn-outline"
                    disabled={actionPending}
                    onClick={async () => {
                      setActionPending(true);
                      try {
                        for (const messageId of modal.ids) {
                          await request("patch", `/chat/messages/${messageId}`, {
                            action: "delete",
                          });
                        }
                        updateMessages((old) =>
                          old.map((row) =>
                            modal.ids.includes(row._id)
                              ? {
                                  ...row,
                                  deletedAt: new Date().toISOString(),
                                  text: "",
                                  media: null,
                                }
                              : row,
                          ),
                        );
                        setSelected([]);
                        setModal(null);
                      } catch (err) {
                        showError(err);
                      } finally {
                        setActionPending(false);
                      }
                    }}
                  >
                    Delete for everyone
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={actionPending}
                  onClick={async () => {
                    setActionPending(true);
                    try {
                      for (const messageId of modal.ids) {
                        await request("patch", `/chat/messages/${messageId}`, {
                          action: "hide",
                        });
                      }
                      updateMessages((old) =>
                        old.filter((row) => !modal.ids.includes(row._id)),
                      );
                      setSelected([]);
                      setModal(null);
                    } catch (err) {
                      showError(err);
                    } finally {
                      setActionPending(false);
                    }
                  }}
                >
                  Delete for me
                </button>
              </div>
            </div>
          )}
          {modal.type === "message" && (
            <div className="message-action-list">
              {modal.message.state === "failed" ? (
                <button onClick={() => messageAction(modal.message, "retry")}>
                  Retry sending
                </button>
              ) : (
                <>
                  {!modal.message.deletedAt && (
                    <div className="emoji-reactions">
                      {["❤️", "👍", "😂", "😮", "😢", "🙏"].map((value) => {
                        const myReaction = modal.message.reactions?.some(
                          (row) =>
                            String(row.user) === String(user._id) &&
                            row.emoji === value,
                        );
                        return (
                          <button
                            key={value}
                            type="button"
                            className={myReaction ? "active" : ""}
                            onClick={() =>
                              messageAction(modal.message, "react", {
                                emoji: myReaction ? "" : value,
                              })
                            }
                          >
                            {value}
                          </button>
                        );
                      })}
                    </div>
                  )}
                  {!modal.message.deletedAt && (
                    <>
                      <button
                        onClick={() => messageAction(modal.message, "reply")}
                      >
                        <Reply size={16} /> Reply
                      </button>
                      {modal.message.text && !isPwaStandalone() && (
                        <button
                          onClick={() => messageAction(modal.message, "copy")}
                        >
                          <Copy size={16} /> Copy text
                        </button>
                      )}
                      <button
                        onClick={() => messageAction(modal.message, "forward")}
                      >
                        <Forward size={16} /> Forward
                      </button>
                      <button
                        onClick={() => messageAction(modal.message, "select")}
                      >
                        <CheckSquare size={16} /> Select messages
                      </button>
                      {modal.message.sender?._id === user._id && (
                        <>
                          {modal.message.text && (
                            <button
                              onClick={() =>
                                setModal({
                                  type: "edit",
                                  message: modal.message,
                                })
                              }
                            >
                              <Pencil size={16} /> Edit message
                            </button>
                          )}
                          <button
                            onClick={() =>
                              setModal({
                                type: "delete",
                                mode: "delete",
                                message: modal.message,
                              })
                            }
                          >
                            <Trash2 size={16} /> Delete for everyone
                          </button>
                        </>
                      )}
                    </>
                  )}
                  <button
                    onClick={() =>
                      setModal({
                        type: "delete",
                        mode: "hide",
                        message: modal.message,
                      })
                    }
                  >
                    <Trash2 size={16} /> Delete for me
                  </button>
                  {!modal.message.deletedAt && (
                    <button
                      onClick={() =>
                        setModal({ type: "report", message: modal.message })
                      }
                    >
                      <Flag size={16} /> Report message
                    </button>
                  )}
                </>
              )}
            </div>
          )}
          {modal.type === "forward" &&
            listings.data.map((row) => (
              <button
                className="person-button"
                key={row._id}
                onClick={() =>
                  sendPayload({
                    conversation: row._id,
                    clientId: newClientId(),
                    forward: modal.message._id,
                  })
                    .then(() => {
                      setModal(null);
                      store.dispatch(toast("Message forwarded"));
                    })
                    .catch(showError)
                }
              >
                {nameOf(row)}
              </button>
            ))}
          {modal.type === "report" && (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                const data = Object.fromEntries(
                  new FormData(event.currentTarget),
                );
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
            >
              {modal.message && (
                <p>
                  The selected message will be submitted as evidence for
                  administrator review.
                </p>
              )}
              <Field label="Reason">
                <select className="form-select" name="reason">
                  {[
                    "Spam",
                    "Harassment",
                    "Inappropriate content",
                    "Impersonation",
                    "Suspicious account",
                    "Other",
                  ].map((value) => (
                    <option key={value}>{value}</option>
                  ))}
                </select>
              </Field>
              <Field label="Details">
                <textarea name="detail" className="form-control" />
              </Field>
              <button className="btn btn-primary">Submit report</button>
            </form>
          )}
        </Modal>
      )}
      {mediaViewer && (
        <div
          className="media-lightbox"
          role="dialog"
          aria-modal="true"
          aria-label={mediaViewer.media?.filename || "Media preview"}
          onClick={() => setMediaViewer(null)}
        >
          <div
            className="media-lightbox-bar"
            onClick={(event) => event.stopPropagation()}
          >
            <button
              type="button"
              className="media-lightbox-btn"
              onClick={() => setMediaViewer(null)}
              aria-label="Back to chat"
            >
              <ArrowLeft size={20} />
              <span>Back</span>
            </button>
            <strong className="media-lightbox-title">
              {mediaViewer.media?.filename || "Media"}
            </strong>
            {!viewerDownloaded ? (
              <button
                type="button"
                className="media-lightbox-btn"
                onClick={async () => {
                  try {
                    await saveMediaFile(mediaViewer.media);
                    setViewerDownloaded(true);
                  } catch (err) {
                    showError(err);
                  }
                }}
                aria-label="Download media"
              >
                <Download size={18} />
                <span>Save</span>
              </button>
            ) : (
              <span className="media-lightbox-spacer" />
            )}
          </div>
          <div
            className="media-lightbox-stage"
            onClick={(event) => event.stopPropagation()}
          >
            {mediaViewer.media?.mime?.startsWith("video/") ? (
              <video
                src={mediaViewer.url}
                controls
                autoPlay
                playsInline
              />
            ) : (
              <img
                src={mediaViewer.url}
                alt={mediaViewer.media?.filename || "Preview"}
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
}
