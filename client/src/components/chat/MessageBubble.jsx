import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  AnimatePresence,
  motion,
  useMotionValue,
  useTransform,
} from "framer-motion";
import {
  Check,
  CheckCheck,
  Copy,
  Download,
  Ellipsis,
  FileText,
  Flag,
  Forward,
  Info,
  Paperclip,
  Pencil,
  Phone,
  PhoneIncoming,
  PhoneOutgoing,
  Plus,
  Reply,
  RotateCcw,
  SmilePlus,
  SquareCheck,
  Trash2,
  Video,
} from "lucide-react";
import { request, showError } from "../../store";
import { QUICK_EMOJIS, callSummary, timeOf } from "./chatUtils";

const FLOAT_REACTIONS = ["👍", "❤️", "😂", "😮", "😢", "🙏"];

function ReplyThumb({ media }) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    if (!media?._id || !media?.mime?.startsWith("image/")) return;
    let alive = true;
    request("get", `/media/${media._id}`)
      .then((data) => {
        if (alive) setUrl(data.url);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [media?._id, media?.mime]);

  if (!url) return null;
  return <img className="reply-quote-thumb" src={url} alt="" />;
}

export function Attachment({ media, sender, createdAt, onOpenImage }) {
  const [url, setUrl] = useState("");
  const audio = useRef(null);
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

  if (media.mime?.startsWith("image/")) {
    return (
      <div className="attachment attachment-image-wrap">
        {url ? (
          <button
            type="button"
            className="attachment-image-btn"
            aria-label={`Open ${media.filename || "image"}`}
            onClick={() =>
              onOpenImage?.({
                url,
                mediaId: media._id,
                filename: media.filename,
                sender,
                createdAt,
              })
            }
          >
            <img src={url} alt={media.filename || "Shared image"} />
          </button>
        ) : (
          <div className="attachment-img-skeleton" aria-hidden="true" />
        )}
      </div>
    );
  }

  return (
    <div className="attachment">
      {url &&
      (media.mime?.startsWith("audio/") || media.category === "voice") ? (
        <div className="audio-attachment">
          <audio ref={audio} controls src={url} />
          <select
            aria-label="Playback speed"
            defaultValue="1"
            className="form-select form-select-sm"
            onChange={(event) => {
              audio.current.playbackRate = Number(event.target.value);
            }}
          >
            {[0.75, 1, 1.5, 2].map((speed) => (
              <option key={speed} value={speed}>
                {speed}×
              </option>
            ))}
          </select>
        </div>
      ) : url && media.mime?.startsWith("video/") ? (
        <video className="attachment-video" controls src={url} />
      ) : (
        <span className="attachment-file">
          <FileText size={20} />
          <span>{media.filename}</span>
        </span>
      )}
    </div>
  );
}

export function LocalAttachmentPreview({ file }) {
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

export function MessageReceipt({ message }) {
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
        "!"
      ) : status === "Sent" ? (
        <Check size={14} strokeWidth={2.3} />
      ) : (
        <CheckCheck size={15} strokeWidth={2.3} />
      )}
    </span>
  );
}

function HighlightedText({ text, query }) {
  if (!text) return null;
  const trimmed = query?.trim();
  if (!trimmed) return text;
  const escaped = trimmed.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const parts = text.split(new RegExp(`(${escaped})`, "gi"));
  return parts.map((part, idx) =>
    part.toLowerCase() === trimmed.toLowerCase() ? (
      <mark key={idx} className="msg-highlight">
        {part}
      </mark>
    ) : (
      part
    ),
  );
}

export function CallRow({ call, userId, redial }) {
  const { name, status, own } = callSummary(call, userId);
  const Icon = call.type === "video" ? Video : Phone;
  const Direction = own ? PhoneOutgoing : PhoneIncoming;
  const missed = call.status === "missed" || call.status === "rejected";
  return (
    <motion.div
      layout="position"
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22 }}
      className={`message-row call-row ${own ? "own" : ""}`}
    >
      <div className="message-bubble call-bubble">
        <span className={`call-record-icon ${missed ? "call-missed" : ""}`}>
          <Icon size={18} />
        </span>
        <div className="call-record-copy">
          <strong>{name}</strong>
          <small>
            <Direction size={12} /> {own ? "Outgoing" : "Incoming"} · {status}
          </small>
        </div>
        {!["ringing", "answered"].includes(call.status) && (
          <button
            type="button"
            className="icon-button"
            onClick={redial}
            aria-label={`Call again (${name.toLowerCase()})`}
            title="Call again"
          >
            <Icon size={16} />
          </button>
        )}
      </div>
      <span className="bubble-meta">{timeOf(call.createdAt)}</span>
    </motion.div>
  );
}

export function MessageContextMenu({ menuState, own, onClose, onCommand }) {
  const menuRef = useRef(null);
  const [showMoreEmojis, setShowMoreEmojis] = useState(false);
  const [coords, setCoords] = useState({
    top: -9999,
    left: -9999,
    ready: false,
    flipped: false,
  });

  useEffect(() => {
    setShowMoreEmojis(false);
  }, [menuState?.message?._id]);

  useLayoutEffect(() => {
    if (!menuState?.anchorRect || !menuRef.current) return;
    const rect = menuState.anchorRect;
    const pop = menuRef.current.getBoundingClientRect();
    const pad = 12;
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    let left = own ? rect.right - pop.width : rect.left;
    if (left + pop.width > vw - pad) left = vw - pop.width - pad;
    if (left < pad) left = pad;

    const spaceBelow = vh - rect.bottom - pad;
    const spaceAbove = rect.top - pad;
    let top = rect.bottom + 8;
    let flipped = false;
    if (spaceBelow < pop.height && spaceAbove > spaceBelow) {
      top = rect.top - pop.height - 8;
      flipped = true;
    }
    if (top < pad) top = pad;
    if (top + pop.height > vh - pad) top = Math.max(pad, vh - pop.height - pad);

    setCoords({ top, left, ready: true, flipped });
  }, [menuState, own, showMoreEmojis]);

  useEffect(() => {
    if (!menuState) return;
    const onPointerDown = (event) => {
      if (!menuRef.current?.contains(event.target)) onClose();
    };
    const onKey = (event) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKey);
    window.addEventListener("resize", onClose);
    document.addEventListener("scroll", onClose, true);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onClose);
      document.removeEventListener("scroll", onClose, true);
    };
  }, [menuState, onClose]);

  if (!menuState) return null;
  const { message } = menuState;

  async function handleDownload() {
    onClose();
    if (!message.media?._id) return;
    try {
      const data = await request(
        "get",
        `/media/${message.media._id}?download=true`,
      );
      window.open(data.url, "_blank", "noopener");
    } catch (err) {
      showError(err);
    }
  }

  return createPortal(
    <AnimatePresence>
      <motion.div
        key={message._id}
        ref={menuRef}
        className="msg-float-menu"
        role="menu"
        aria-label="Message actions"
        style={{
          top: coords.top,
          left: coords.left,
          visibility: coords.ready ? "visible" : "hidden",
        }}
        initial={{
          opacity: 0,
          scale: 0.94,
          y: coords.flipped ? 8 : -8,
        }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.94, y: coords.flipped ? 6 : -6 }}
        transition={{ type: "spring", stiffness: 460, damping: 32 }}
      >
        {!message.deletedAt && !message.state && (
          <div className="msg-float-react-wrap">
            <div className="msg-float-react-pill">
              {FLOAT_REACTIONS.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => onCommand(message, "react", { emoji })}
                  aria-label={`React with ${emoji}`}
                >
                  {emoji}
                </button>
              ))}
              <button
                type="button"
                className="react-plus-btn"
                aria-label="More emojis"
                onClick={() => setShowMoreEmojis((prev) => !prev)}
              >
                <Plus size={15} />
              </button>
            </div>
            {showMoreEmojis && (
              <div className="msg-float-extra-emojis">
                {QUICK_EMOJIS.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    onClick={() => onCommand(message, "react", { emoji })}
                  >
                    {emoji}
                  </button>
                ))}
                <button
                  type="button"
                  className="react-clear-mini"
                  onClick={() => onCommand(message, "react", { emoji: "" })}
                >
                  Clear
                </button>
              </div>
            )}
          </div>
        )}

        <div className="msg-float-card">
          {message.state === "failed" ? (
            <button
              type="button"
              role="menuitem"
              onClick={() => onCommand(message, "retry")}
            >
              <RotateCcw size={15} />
              <span>Retry sending</span>
            </button>
          ) : (
            <>
              <button
                type="button"
                role="menuitem"
                onClick={() => onCommand(message, "info")}
              >
                <Info size={15} />
                <span>Message info</span>
              </button>
              {!message.deletedAt && (
                <>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => onCommand(message, "reply")}
                  >
                    <Reply size={15} />
                    <span>Reply</span>
                  </button>
                  {message.media && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={handleDownload}
                    >
                      <Download size={15} />
                      <span>Download</span>
                    </button>
                  )}
                  {message.text && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => onCommand(message, "copy")}
                    >
                      <Copy size={15} />
                      <span>Copy</span>
                    </button>
                  )}
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => setShowMoreEmojis((prev) => !prev)}
                  >
                    <SmilePlus size={15} />
                    <span>React</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => onCommand(message, "forward")}
                  >
                    <Forward size={15} />
                    <span>Forward</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => onCommand(message, "select")}
                  >
                    <SquareCheck size={15} />
                    <span>Select</span>
                  </button>
                  {own && message.text && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => onCommand(message, "open-edit")}
                    >
                      <Pencil size={15} />
                      <span>Edit</span>
                    </button>
                  )}
                </>
              )}
              <div className="msg-float-divider" />
              {own && !message.deletedAt && (
                <button
                  type="button"
                  role="menuitem"
                  className="is-danger"
                  onClick={() =>
                    onCommand(message, "open-delete", { mode: "delete" })
                  }
                >
                  <Trash2 size={15} />
                  <span>Delete for everyone</span>
                </button>
              )}
              <button
                type="button"
                role="menuitem"
                className="is-danger"
                onClick={() =>
                  onCommand(message, "open-delete", { mode: "hide" })
                }
              >
                <Trash2 size={15} />
                <span>Delete</span>
              </button>
              {!message.deletedAt && !own && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => onCommand(message, "open-report")}
                >
                  <Flag size={15} />
                  <span>Report</span>
                </button>
              )}
            </>
          )}
        </div>
      </motion.div>
    </AnimatePresence>,
    document.body,
  );
}

export function MessageBubble({
  message,
  own,
  currentUserId,
  reply,
  onAction,
  onReply,
  onJumpToMessage,
  onOpenImage,
  selected,
  selectionActive,
  onSelect,
  showAuthor = true,
  showMeta = true,
  isGrouped = false,
  isHighlighted = false,
  searchQuery = "",
}) {
  const sender = message.sender?.name || "You";
  const hold = useRef(null);
  const holdPoint = useRef(null);
  const heldAt = useRef(0);
  const clearHold = () => {
    clearTimeout(hold.current);
    hold.current = null;
    holdPoint.current = null;
  };
  useEffect(() => () => clearTimeout(hold.current), []);
  const openActions = (element) => {
    if (message.state) return;
    heldAt.current = Date.now();
    navigator.vibrate?.(10);
    if (selectionActive) {
      onSelect(message._id);
      return;
    }
    onAction(message, element.getBoundingClientRect(), own);
  };
  const canSwipeReply = !message.deletedAt && !message.state && Boolean(onReply);
  const swipeX = useMotionValue(0);
  const [armed, setArmed] = useState(false);
  const armedRef = useRef(false);
  const replyOpacity = useTransform(swipeX, [6, 36, 52], [0, 0.85, 1]);
  const replyScale = useTransform(swipeX, [6, 48, 64], [0.65, 1, 1.08]);

  const isImageOnly =
    !message.deletedAt &&
    message.media?.mime?.startsWith("image/") &&
    !message.text &&
    !message.forwarded;

  const replyTargetName = reply?.sender?.name || "";
  const replySenderId =
    reply?.sender?._id || reply?.sender?.id || reply?.sender || "";
  const msgSenderId =
    message.sender?._id || message.sender?.id || message.sender || "";
  const replyToCurrentUser =
    Boolean(currentUserId) &&
    Boolean(replySenderId) &&
    String(replySenderId) === String(currentUserId);
  const replyToSelf =
    Boolean(replySenderId) &&
    Boolean(msgSenderId) &&
    String(replySenderId) === String(msgSenderId);

  const replyCaption = message.replyTo
    ? own
      ? replyToCurrentUser || replyToSelf
        ? "You replied to yourself"
        : replyTargetName
          ? `You replied to ${replyTargetName}`
          : "You replied"
      : replyToCurrentUser
        ? "Replied to you"
        : replyToSelf
          ? "Replied to themselves"
          : replyTargetName
            ? `Replied to ${replyTargetName}`
            : "Replied"
    : "";

  return (
    <motion.div
      layout="position"
      data-message-id={message._id}
      initial={{ opacity: 0, y: 10, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
      className={`message-row ${own ? "own" : ""} ${isGrouped ? "is-grouped" : ""} ${selected ? "message-selected" : ""} ${isHighlighted ? "is-jump-highlight" : ""}`}
    >
      {!own && showAuthor && sender && !message.replyTo && (
        <span className="message-author">{sender}</span>
      )}
      {!message.deletedAt && message.replyTo && (
        <div className={`ig-reply-stack ${own ? "own" : ""}`}>
          <span className="ig-reply-caption">{replyCaption}</span>
          <button
            type="button"
            className="ig-reply-pill"
            onClick={() => onJumpToMessage?.(message.replyTo)}
            title="Jump to original message"
          >
            {reply?.media?.mime?.startsWith("image/") && (
              <ReplyThumb media={reply.media} />
            )}
            <span>
              {reply?.text ||
                reply?.media?.filename ||
                "Attachment or earlier message"}
            </span>
          </button>
        </div>
      )}
      <div className="msg-swipe-stage">
        {canSwipeReply && (
          <motion.span
            className={`msg-swipe-reply-icon ${armed ? "is-armed" : ""}`}
            style={{ opacity: replyOpacity, scale: replyScale }}
            aria-hidden="true"
          >
            <Reply size={16} />
          </motion.span>
        )}
        <motion.div
          className="bubble-wrap"
          style={canSwipeReply ? { x: swipeX, touchAction: "pan-y" } : undefined}
          drag={canSwipeReply ? "x" : false}
          dragDirectionLock
          dragConstraints={{ left: 0, right: 64 }}
          dragElastic={{ left: 0, right: 0.25 }}
          dragSnapToOrigin
          onDrag={(_, info) => {
            const nextArmed = info.offset.x >= 48;
            if (nextArmed !== armedRef.current) {
              armedRef.current = nextArmed;
              setArmed(nextArmed);
            }
          }}
          onDragEnd={(_, info) => {
            const shouldReply = info.offset.x >= 48;
            armedRef.current = false;
            setArmed(false);
            if (shouldReply) {
              navigator.vibrate?.(12);
              onReply(message);
            }
          }}
        >
          <div
            className={`message-bubble ${isImageOnly ? "has-image-only" : ""} ${!message.deletedAt && message.media?.mime?.startsWith("image/") && !isImageOnly ? "has-image-with-text" : ""}`}
            onClickCapture={(event) => {
              if (Date.now() - heldAt.current < 700) {
                event.preventDefault();
                event.stopPropagation();
                return;
              }
              if (selectionActive && !message.state) {
                event.preventDefault();
                event.stopPropagation();
                onSelect(message._id);
              }
            }}
            onPointerDown={(event) => {
              if (event.button !== 0 || message.state) return;
              clearHold();
              const element = event.currentTarget;
              holdPoint.current = { x: event.clientX, y: event.clientY };
              hold.current = setTimeout(() => openActions(element), 500);
            }}
            onPointerMove={(event) => {
              const point = holdPoint.current;
              if (point && Math.hypot(event.clientX - point.x, event.clientY - point.y) > 10) clearHold();
            }}
            onPointerUp={clearHold}
            onPointerCancel={clearHold}
            onPointerLeave={clearHold}
            onContextMenu={(event) => {
              event.preventDefault();
              clearHold();
              if (Date.now() - heldAt.current > 800) openActions(event.currentTarget);
            }}
          >
            {message.deletedAt ? (
              <i className="muted">Message deleted</i>
            ) : (
              <>
                {message.forwarded && (
                  <small className="bubble-flag">Forwarded</small>
                )}
                {message.media && (
                  <Attachment
                    media={message.media}
                    sender={sender}
                    createdAt={message.createdAt}
                    onOpenImage={onOpenImage}
                  />
                )}
                {message.text && (
                  <span className="message-text">
                    <HighlightedText text={message.text} query={searchQuery} />
                  </span>
                )}
                {message.editedAt && (
                  <small className="bubble-flag">Edited</small>
                )}
              </>
            )}
            {message.reactions?.length > 0 && (
              <div className="reactions">
                {message.reactions.map((row, i) => (
                  <span key={i}>{row.emoji}</span>
                ))}
              </div>
            )}
          </div>
          {!message.state && (
            <button
              type="button"
              className="message-menu icon-button"
              onClick={(event) => {
                const anchorRect = event.currentTarget.getBoundingClientRect();
                onAction(message, anchorRect, own);
              }}
              aria-label="Message actions"
            >
              <Ellipsis size={17} />
            </button>
          )}
          {selected && (
            <input
              aria-label="Selected message"
              className="select-check"
              type="checkbox"
              checked
              onChange={() => onSelect(message._id)}
            />
          )}
        </motion.div>
      </div>
      {(showMeta || (own && !message.deletedAt) || message.state === "failed") && (
        <div className="bubble-meta">
          <span>{timeOf(message.createdAt)}</span>
          {own && !message.deletedAt && <MessageReceipt message={message} />}
          {message.state === "failed" && (
            <button
              type="button"
              className="text-link retry-link"
              onClick={(event) =>
                onAction(
                  message,
                  event.currentTarget.getBoundingClientRect(),
                  own,
                )
              }
            >
              Retry
            </button>
          )}
        </div>
      )}
    </motion.div>
  );
}
