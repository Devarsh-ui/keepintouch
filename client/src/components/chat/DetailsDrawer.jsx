import React, { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Archive,
  BellOff,
  Copy,
  ExternalLink,
  FileText,
  Flag,
  LogOut,
  MailCheck,
  Mic,
  Pencil,
  Phone,
  Pin,
  Search,
  ShieldBan,
  Trash2,
  UserPlus,
  Users,
  Video,
  X,
} from "lucide-react";
import { request } from "../../store";
import { Avatar } from "../common";
import { nameOf } from "./chatUtils";

function MediaThumb({ media, onOpenImage }) {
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

  const isImg = media.mime?.startsWith("image/");
  const isAudio = media.mime?.startsWith("audio/") || media.category === "voice";
  const isVideo = media.mime?.startsWith("video/");

  if (isImg && url) {
    return (
      <button
        type="button"
        className="media-thumb-tile"
        title={media.filename}
        onClick={() =>
          onOpenImage?.({
            url,
            mediaId: media._id,
            filename: media.filename,
          })
        }
      >
        <img src={url} alt={media.filename} />
      </button>
    );
  }

  return (
    <a
      href={url || undefined}
      target="_blank"
      rel="noopener noreferrer"
      className="media-thumb-tile"
      title={media.filename}
    >
      {isVideo && url ? (
        <video src={url} muted />
      ) : isAudio ? (
        <Mic size={20} />
      ) : (
        <FileText size={20} />
      )}
    </a>
  );
}

/**
 * Scroll-safe pill switch: ignores taps that were actually scroll gestures.
 */
function ScrollSafeSwitch({ checked, label, onToggle }) {
  const touchStartY = useRef(null);
  const movedRef = useRef(false);

  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      className={`kit-switch ${checked ? "is-on" : ""}`}
      onTouchStart={(event) => {
        touchStartY.current = event.touches[0].clientY;
        movedRef.current = false;
      }}
      onTouchMove={(event) => {
        if (
          touchStartY.current !== null &&
          Math.abs(event.touches[0].clientY - touchStartY.current) > 8
        ) {
          movedRef.current = true;
        }
      }}
      onTouchEnd={() => {
        touchStartY.current = null;
      }}
      onClick={() => {
        if (movedRef.current) {
          movedRef.current = false;
          return;
        }
        onToggle();
      }}
    >
      <span className="kit-switch-thumb" />
    </button>
  );
}

export function DetailsDrawer({
  open,
  conversation,
  user,
  shared,
  groupMembers,
  directDisconnected,
  onClose,
  onOpenImage,
  onStartCall,
  onOpenSearch,
  onToggleSetting,
  onClearHistory,
  onReport,
  onBlock,
  onChangeRole,
  onRemoveMember,
  onAddMember,
  onCopyInvite,
  onEditGroup,
  onLeaveGroup,
}) {
  const [showAllMedia, setShowAllMedia] = useState(false);

  useEffect(() => {
    setShowAllMedia(false);
  }, [conversation?._id, open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const attachments = shared?.data?.attachments || [];
  const links = shared?.data?.links || [];
  const visibleMedia = showAllMedia ? attachments : attachments.slice(0, 6);

  return (
    <AnimatePresence>
      {open && conversation && (
        <>
          {/* Translucent blurred backdrop (visible on mobile/compact overlay) */}
          <motion.div
            className="drawer-backdrop info-drawer-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={onClose}
          />
          <motion.aside
            className="details-panel"
            role="dialog"
            aria-label="Conversation info"
            initial={{ x: "100%", opacity: 0.92 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: "100%", opacity: 0.92 }}
            transition={{ type: "spring", stiffness: 360, damping: 34 }}
          >
            {/* Sticky Clean Top Bar */}
            <header className="info-drawer-bar">
              <h2>Info</h2>
              <button
                type="button"
                className="dark-circle-btn"
                onClick={onClose}
                aria-label="Close info"
              >
                <X size={18} />
              </button>
            </header>

            <div className="info-drawer-scroll">
              {/* Profile Hero Card */}
              <section className="info-hero-card">
                <div className="info-hero-avatar">
                  <Avatar
                    person={conversation.peer || conversation}
                    size={80}
                  />
                </div>
                <h3>{nameOf(conversation)}</h3>
                {conversation.peer?.username && (
                  <span className="info-handle-pill">
                    @{conversation.peer.username}
                  </span>
                )}
                {(conversation.peer?.about || conversation.description) && (
                  <p className="info-hero-bio">
                    {conversation.peer?.about || conversation.description}
                  </p>
                )}

                <div className="info-quick-actions">
                  {conversation.type === "direct" && (
                    <>
                      <button
                        type="button"
                        className="info-action-pill"
                        disabled={directDisconnected}
                        onClick={() => onStartCall("voice")}
                      >
                        <span className="info-action-circle">
                          <Phone size={18} />
                        </span>
                        <small>Voice</small>
                      </button>
                      <button
                        type="button"
                        className="info-action-pill"
                        disabled={directDisconnected}
                        onClick={() => onStartCall("video")}
                      >
                        <span className="info-action-circle">
                          <Video size={18} />
                        </span>
                        <small>Video</small>
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    className="info-action-pill"
                    onClick={() => {
                      onClose();
                      onOpenSearch();
                    }}
                  >
                    <span className="info-action-circle">
                      <Search size={18} />
                    </span>
                    <small>Search</small>
                  </button>
                </div>
              </section>

              {/* Grouped Settings Card — plain div rows so scrolling never triggers nested button */}
              <section className="info-card">
                {[
                  ["pinned", "Pin conversation", Pin],
                  ["archived", "Archive conversation", Archive],
                  ["muted", "Mute notifications", BellOff],
                  ["unread", "Mark as unread", MailCheck],
                ].map(([key, label, Icon]) => {
                  const checked = Boolean(conversation.settings[key]);
                  return (
                    <div className="info-toggle-row" key={key}>
                      <span className="info-toggle-label">
                        <span className="info-row-icon">
                          <Icon size={16} />
                        </span>
                        <span>{label}</span>
                      </span>
                      <ScrollSafeSwitch
                        checked={checked}
                        label={label}
                        onToggle={() => onToggleSetting(key)}
                      />
                    </div>
                  );
                })}
              </section>

              {/* Shared Media & Links Card */}
              {(attachments.length > 0 || links.length > 0) && (
                <section className="info-card">
                  <div className="info-card-head">
                    <h4>Shared media & links</h4>
                    {attachments.length > 6 && (
                      <button
                        type="button"
                        className="text-link info-see-all"
                        onClick={() => setShowAllMedia((v) => !v)}
                      >
                        {showAllMedia ? "Show less" : "See all"}
                      </button>
                    )}
                  </div>

                  {attachments.length > 0 && (
                    <div className="info-media-grid">
                      {visibleMedia.map((media, index) => (
                        <MediaThumb
                          key={`${media._id}-${index}`}
                          media={media}
                          onOpenImage={onOpenImage}
                        />
                      ))}
                    </div>
                  )}

                  {links.length > 0 && (
                    <div className="info-links-list">
                      {links
                        .slice(0, showAllMedia ? links.length : 4)
                        .map((link) => (
                          <a
                            className="info-link-row"
                            key={link}
                            href={link}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            <ExternalLink size={14} />
                            <span>{link}</span>
                          </a>
                        ))}
                    </div>
                  )}
                </section>
              )}

              {/* Group Members Card */}
              {conversation.type === "group" && (
                <section className="info-card">
                  <div className="info-card-head">
                    <h4>Members ({groupMembers.data.length})</h4>
                  </div>
                  <div className="detail-members">
                    {groupMembers.data.map((row) => (
                      <div className="mini-person" key={row.user._id}>
                        <Avatar person={row.user} size={36} />
                        <span>
                          <strong>{row.user.name}</strong>
                          <small>{row.role}</small>
                        </span>
                        {conversation.settings.role === "admin" &&
                          row.user._id !== user._id && (
                            <>
                              <button
                                type="button"
                                className="icon-button"
                                onClick={() => onChangeRole(row)}
                                title="Change role"
                              >
                                <Users size={15} />
                              </button>
                              <button
                                type="button"
                                className="icon-button"
                                onClick={() => onRemoveMember(row)}
                                aria-label="Remove member"
                              >
                                <X size={15} />
                              </button>
                            </>
                          )}
                      </div>
                    ))}
                  </div>
                  <div className="detail-group-buttons">
                    <button
                      type="button"
                      className="cream-pill-btn w-100"
                      onClick={onAddMember}
                    >
                      <UserPlus size={15} /> Add members
                    </button>
                    <button
                      type="button"
                      className="btn btn-outline w-100"
                      onClick={onCopyInvite}
                    >
                      <Copy size={15} /> Copy invite link
                    </button>
                    <button
                      type="button"
                      className="btn btn-outline w-100"
                      onClick={onEditGroup}
                    >
                      <Pencil size={15} /> Group info & permissions
                    </button>
                    <button
                      type="button"
                      className="btn btn-outline danger-text w-100"
                      onClick={onLeaveGroup}
                    >
                      <LogOut size={15} /> Leave group
                    </button>
                  </div>
                </section>
              )}

              {/* Danger / Safety Card */}
              <section className="info-card info-danger-card">
                <button
                  type="button"
                  className="info-danger-row"
                  onClick={onClearHistory}
                >
                  <Trash2 size={16} />
                  <span>Clear history</span>
                </button>
                <button
                  type="button"
                  className="info-danger-row"
                  onClick={onReport}
                >
                  <Flag size={16} />
                  <span>Report conversation</span>
                </button>
                {conversation.peer && (
                  <button
                    type="button"
                    className="info-danger-row is-critical"
                    onClick={onBlock}
                  >
                    <ShieldBan size={16} />
                    <span>Block user</span>
                  </button>
                )}
              </section>
            </div>
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
}
