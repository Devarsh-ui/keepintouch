import React, { useEffect } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import { Download, X } from "lucide-react";
import { request, showError } from "../../store";
import { dateText } from "../common";

export function ImageLightbox({ image, onClose }) {
  useEffect(() => {
    if (!image) return;
    const onKey = (event) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [image, onClose]);

  async function download() {
    if (!image) return;
    try {
      if (image.mediaId) {
        const data = await request(
          "get",
          `/media/${image.mediaId}?download=true`,
        );
        window.open(data.url, "_blank", "noopener");
      } else if (image.url) {
        window.open(image.url, "_blank", "noopener");
      }
    } catch (err) {
      showError(err);
    }
  }

  return createPortal(
    <AnimatePresence>
      {image && (
        <motion.div
          className="lightbox-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={image.filename || "Image preview"}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          onClick={(event) => {
            if (event.target === event.currentTarget) onClose();
          }}
        >
          <div className="lightbox-top-bar">
            <div className="lightbox-meta">
              <strong>{image.sender || image.filename || "Photo"}</strong>
              {image.createdAt && <small>{dateText(image.createdAt)}</small>}
            </div>
            <div className="lightbox-actions">
              <button
                type="button"
                className="lightbox-pill-btn"
                aria-label="Download image"
                title="Download"
                onClick={download}
              >
                <Download size={18} />
              </button>
              <button
                type="button"
                className="lightbox-pill-btn"
                aria-label="Close image preview"
                title="Close"
                onClick={onClose}
              >
                <X size={20} />
              </button>
            </div>
          </div>

          <motion.div
            className="lightbox-stage"
            initial={{ opacity: 0, scale: 0.94 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.95 }}
            transition={{ type: "spring", stiffness: 360, damping: 32 }}
            onClick={(event) => {
              if (event.target === event.currentTarget) onClose();
            }}
          >
            <img
              src={image.url}
              alt={image.filename || "Full size image"}
              className="lightbox-img"
            />
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
